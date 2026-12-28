import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import axios, { type AxiosRequestConfig } from 'axios';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { Transform } from 'node:stream';

const MAX_ARCHIVE_BYTES = 1024 ** 3;
const IMPORT_TIMEOUT = 300_000;
type ImportFailure =
    | 'archive'
    | 'database'
    | 'limit'
    | 'server'
    | 'timeout'
    | 'cancelled'
    | 'denied'
    | 'failed';
const failures: Record<ImportFailure, string> = {
    archive: 'The Plex export contains no readable library database.',
    database: 'The Plex database contains invalid statistics.',
    limit: 'The Plex export exceeds the import size limit.',
    server: 'The active Plex server changed during the import.',
    timeout: 'The Plex statistics import timed out.',
    cancelled: 'The Plex statistics import was cancelled.',
    denied: 'Plex denied its database export. Use the server owner account.',
    failed: 'The Plex statistics import failed. Please try again.',
};
export class StatisticsImportError extends Error {
    constructor(readonly reason: ImportFailure) {
        super(`${failures[reason]} Saved statistics were not replaced.`);
    }
}
export interface StatisticsWorkerInput {
    archive: string;
    directory: string;
    destinationFilename: string;
    serverId: string;
    importedAt: number;
}
export type StatisticsWorkerResult =
    | { ok: true }
    | { ok: false; reason: ImportFailure };

function importWorker(input: StatisticsWorkerInput, signal: AbortSignal) {
    signal.throwIfAborted();
    return new Promise<void>((resolve, reject) => {
        const worker = new Worker(
            new URL('./playbackStatisticsWorker.js', import.meta.url),
            { workerData: input },
        );
        const abort = () => {
            void worker.terminate();
        };
        signal.addEventListener('abort', abort, { once: true });
        let result: StatisticsWorkerResult | undefined;
        worker.once('message', (message: StatisticsWorkerResult) => {
            result = message;
        });
        worker.once('error', () => {
            result = { ok: false, reason: 'failed' };
        });
        // Settle only after exit: temporary files and SQLite handles must be closed.
        worker.once('exit', (code) => {
            signal.removeEventListener('abort', abort);
            if (code === 0 && result?.ok && !signal.aborted) resolve();
            else
                reject(
                    new StatisticsImportError(
                        result?.ok === false ? result.reason : 'failed',
                    ),
                );
        });
    });
}

export async function importPlaybackStatistics(
    options: Omit<StatisticsWorkerInput, 'archive' | 'directory'> & {
        plexServer: string;
        requestConfig: AxiosRequestConfig;
        signal: AbortSignal;
        assertServer: (signal: AbortSignal) => Promise<void>;
    },
) {
    const signal = AbortSignal.any([
        options.signal,
        AbortSignal.timeout(IMPORT_TIMEOUT),
    ]);
    const directory = await mkdtemp(join(tmpdir(), 'friwatch-statistics-'));
    try {
        const archive = join(directory, 'export.zip');
        const response = await axios.get(
            `${options.plexServer}/diagnostics/databases`,
            {
                ...options.requestConfig,
                timeout: 0,
                maxRedirects: 0,
                responseType: 'stream',
                validateStatus: () => true,
                signal,
            },
        );
        if (response.status !== 200) {
            response.data.destroy();
            throw new StatisticsImportError(
                [401, 403].includes(response.status) ? 'denied' : 'failed',
            );
        }
        let bytes = 0;
        const limit = new Transform({
            transform(chunk: Buffer, _encoding, callback) {
                bytes += chunk.length;
                callback(
                    bytes > MAX_ARCHIVE_BYTES
                        ? new StatisticsImportError('limit')
                        : null,
                    chunk,
                );
            },
        });
        await pipeline(
            response.data,
            limit,
            createWriteStream(archive, { flags: 'wx', mode: 0o600 }),
            { signal },
        );
        await options.assertServer(signal);
        await importWorker(
            {
                archive,
                directory,
                destinationFilename: options.destinationFilename,
                serverId: options.serverId,
                importedAt: options.importedAt,
            },
            signal,
        );
    } catch (error) {
        if (signal.aborted)
            throw new StatisticsImportError(
                options.signal.aborted ? 'cancelled' : 'timeout',
            );
        if (error instanceof StatisticsImportError) throw error;
        if (
            axios.isAxiosError(error) &&
            [401, 403].includes(error.response?.status ?? 0)
        )
            throw new StatisticsImportError('denied');
        throw new StatisticsImportError('failed');
    } finally {
        await rm(directory, { recursive: true, force: true }).catch(() => {
            console.error('Could not remove temporary Plex statistics export');
        });
    }
}
