import Sqlite from 'better-sqlite3';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { openPromise } from 'yauzl';
import type { PlaybackAccount, PlaybackStatistic } from '@friwatch/contracts';
import { createDatabase } from './database.js';

const MAX_DATABASE_BYTES = 4 * 1024 ** 3;
function integer(value: unknown): number {
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
        throw new Error('Invalid Plex statistics database');
    return value;
}
function identity(value: unknown) {
    return String(integer(value));
}

/** PMS gives exports a random suffix. Select by SQLite contents, never extract ZIP paths. */
export async function extractStatisticsDatabase(
    archive: string,
    directory: string,
) {
    const zip = await openPromise(archive);
    const filename = join(directory, 'source.sqlite');
    try {
        let entries = 0;
        for await (const entry of zip.eachEntry()) {
            if (++entries > 32)
                throw new Error('Invalid Plex database archive');
            if (entry.fileName.endsWith('/')) continue;
            if (entry.uncompressedSize > MAX_DATABASE_BYTES)
                throw new Error(
                    'Plex database export exceeds the import limit',
                );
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
            await pipeline(
                await zip.openReadStreamPromise(entry),
                createWriteStream(filename, { flags: 'wx', mode: 0o600 }),
            );
            return filename;
        }
        throw new Error('Plex export contains no SQLite database');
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
    const destination = createDatabase(destinationFilename);
    try {
        source.pragma('query_only = ON');
        const accountIds = new Set<string>();
        const accounts = source
            .prepare('SELECT id, name FROM accounts ORDER BY id')
            .all()
            .map((value) => {
                const row = value as { id: unknown; name: unknown };
                if (row.name !== null && typeof row.name !== 'string')
                    throw new Error('Invalid Plex account');
                const id = identity(row.id);
                if (accountIds.has(id))
                    throw new Error('Duplicate Plex account');
                accountIds.add(id);
                return {
                    id,
                    ...(row.name?.trim() ? { name: row.name.trim() } : {}),
                } satisfies PlaybackAccount;
            });
        const history = source
            .prepare(
                `
            SELECT COALESCE(MAX(id), 0) AS id, COALESCE(MAX(viewed_at), 0) AS at FROM metadata_item_views
        `,
            )
            .get() as { id: unknown; at: unknown };
        const statement = source.prepare(`
            SELECT account_id, device_id, at, timespan, metadata_type, count, duration FROM statistics_media
        `);
        function* rows(): Generator<PlaybackStatistic> {
            for (const value of statement.iterate()) {
                const row = value as Record<string, unknown>;
                const timespan = integer(row.timespan);
                if (timespan > 4)
                    throw new Error('Unsupported Plex statistics resolution');
                yield {
                    accountId: identity(row.account_id),
                    deviceId: identity(row.device_id),
                    at: integer(row.at),
                    timespan,
                    type: integer(row.metadata_type),
                    plays: integer(row.count),
                    seconds: integer(row.duration),
                };
            }
        }
        destination.playbackStatistics.replace(
            {
                serverId,
                importedAt,
                accounts,
                historyId: integer(history.id),
                historyAt: integer(history.at),
            },
            rows(),
        );
    } finally {
        source.close();
        destination.close();
    }
}

if (!isMainThread) {
    const { archive, directory, destinationFilename, serverId, importedAt } =
        workerData;
    try {
        const filename = await extractStatisticsDatabase(archive, directory);
        copyPlaybackStatistics(
            filename,
            destinationFilename,
            serverId,
            importedAt,
        );
        parentPort!.postMessage({ ok: true });
    } catch {
        parentPort!.postMessage({ ok: false });
    }
}
