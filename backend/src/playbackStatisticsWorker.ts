import Sqlite from 'better-sqlite3';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { openPromise } from 'yauzl';
import {
    decodePlaybackSnapshot,
    decodePlaybackStatistic,
    type PlaybackStatistic,
} from '@friwatch/contracts';
import { createDatabase } from './database.js';
import { parentPort, workerData } from 'node:worker_threads';
import {
    StatisticsImportError,
    type StatisticsWorkerInput,
    type StatisticsWorkerResult,
} from './playbackStatisticsImport.js';

const MAX_DATABASE_BYTES = 4 * 1024 ** 3;

function isLibraryDatabase(filename: string) {
    const source = new Sqlite(filename, {
        readonly: true,
        fileMustExist: true,
    });
    try {
        return (
            (
                source
                    .prepare(
                        `SELECT COUNT(*) AS count FROM sqlite_master
            WHERE type = 'table' AND name IN ('accounts','statistics_media','metadata_item_views')`,
                    )
                    .get() as { count: number }
            ).count === 3
        );
    } finally {
        source.close();
    }
}

/** PMS gives exports a random suffix. Select by SQLite contents, never extract ZIP paths. */
export async function extractStatisticsDatabase(
    archive: string,
    directory: string,
) {
    const zip = await openPromise(archive);
    try {
        let entries = 0,
            extractedBytes = 0;
        for await (const entry of zip.eachEntry()) {
            if (++entries > 32) throw new StatisticsImportError('archive');
            if (entry.fileName.endsWith('/')) continue;
            if (entry.uncompressedSize > MAX_DATABASE_BYTES)
                throw new StatisticsImportError('limit');
            // Read only a signature before extracting a candidate. The ZIP library
            // validates paths, compression and the declared decompressed size.
            const probe = await zip.openReadStreamPromise(entry);
            let signature = Buffer.alloc(0);
            try {
                for await (const chunk of probe) {
                    signature = Buffer.concat([signature, chunk]).subarray(
                        0,
                        16,
                    );
                    if (signature.length >= 16) break;
                }
            } finally {
                probe.destroy();
            }
            if (!signature.equals(Buffer.from('SQLite format 3\0'))) continue;
            extractedBytes += entry.uncompressedSize;
            if (extractedBytes > MAX_DATABASE_BYTES)
                throw new StatisticsImportError('limit');
            const filename = join(directory, `source-${entries}.sqlite`);
            await pipeline(
                await zip.openReadStreamPromise(entry),
                createWriteStream(filename, { flags: 'wx', mode: 0o600 }),
            );
            try {
                if (isLibraryDatabase(filename)) return filename;
            } catch {
                /* Another SQLite file may precede the Plex library database. */
            }
        }
        throw new StatisticsImportError('archive');
    } finally {
        zip.close();
    }
}

export function copyPlaybackStatistics(
    sourceFilename: string,
    destinationFilename: string,
    serverId: string,
    importedAt: number,
) {
    // The exported database is isolated in a private temporary directory. SQLite
    // may create temporary WAL sidecars there; the source itself remains read-only.
    const source = new Sqlite(sourceFilename, {
        readonly: true,
        fileMustExist: true,
    });
    try {
        const destination = createDatabase(destinationFilename);
        try {
            source.pragma('query_only = ON');
            const accounts = (
                source
                    .prepare('SELECT id, name FROM accounts ORDER BY id')
                    .all() as Record<string, unknown>[]
            ).map((row) => ({ id: row.id, name: row.name ?? undefined }));
            const history = source
                .prepare(
                    `SELECT COALESCE(MAX(id), 0) AS id,
                COALESCE(MAX(viewed_at), 0) AS at FROM metadata_item_views`,
                )
                .get() as Record<string, unknown>;
            const snapshot = decodePlaybackSnapshot(
                {
                    serverId,
                    importedAt,
                    accounts,
                    rowCount: 0,
                    historyId: history.id,
                    historyAt: history.at,
                },
                serverId,
            )!;
            const statement = source.prepare(`
            SELECT account_id, device_id, at, timespan, metadata_type, count, duration FROM statistics_media
        `);
            function* rows(): Generator<PlaybackStatistic> {
                for (const value of statement.iterate()) {
                    const row = value as Record<string, unknown>;
                    yield decodePlaybackStatistic({
                        accountId: row.account_id,
                        deviceId: row.device_id,
                        at: row.at,
                        timespan: row.timespan,
                        type: row.metadata_type,
                        plays: row.count,
                        seconds: row.duration,
                    });
                }
            }
            destination.playbackStatistics.replace(snapshot, rows());
        } finally {
            destination.close();
        }
    } finally {
        source.close();
    }
}

if (import.meta.main && parentPort) {
    const input = workerData as StatisticsWorkerInput;
    let reason: 'archive' | 'database' = 'archive';
    try {
        const source = await extractStatisticsDatabase(
            input.archive,
            input.directory,
        );
        reason = 'database';
        copyPlaybackStatistics(
            source,
            input.destinationFilename,
            input.serverId,
            input.importedAt,
        );
        parentPort.postMessage({ ok: true } satisfies StatisticsWorkerResult);
    } catch (error) {
        parentPort.postMessage({
            ok: false,
            reason:
                error instanceof StatisticsImportError ? error.reason : reason,
        } satisfies StatisticsWorkerResult);
    }
}
