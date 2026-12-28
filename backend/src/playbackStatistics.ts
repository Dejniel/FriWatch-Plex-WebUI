import axios from 'axios';
import express from 'express';
import { createWriteStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import type {
    PlaybackReportRange,
    PlaybackStatisticsStatus,
} from '@friwatch/contracts';
import {
    plexManagement,
    sendPlexManagementError,
    type PlexManagementOptions,
} from './common/plexManagement.js';
import type { PlaybackStatisticsStore } from './playbackStatisticsStore.js';

const MAX_ARCHIVE_BYTES = 1024 ** 3;
const IMPORT_TIMEOUT = 300_000;

function importWorker(data: Record<string, unknown>, signal: AbortSignal) {
    signal.throwIfAborted();
    return new Promise<void>((resolve, reject) => {
        const worker = new Worker(
            new URL('./playbackStatisticsImport.js', import.meta.url),
            { workerData: data },
        );
        const abort = () => {
            void worker.terminate();
        };
        signal.addEventListener('abort', abort, { once: true });
        let success = false;
        worker.once('message', (message) => {
            success = message?.ok === true;
        });
        worker.once('error', reject);
        worker.once('exit', (code) => {
            signal.removeEventListener('abort', abort);
            if (code === 0 && success && !signal.aborted) resolve();
            else
                reject(
                    new Error(
                        'Plex returned an unreadable statistics database. The previous copy was kept.',
                    ),
                );
        });
    });
}

export function createPlaybackStatisticsService(
    options: PlexManagementOptions & { store: PlaybackStatisticsStore },
) {
    const router = express.Router();
    const { authenticate, requestConfig } = plexManagement(options);
    const jobs = new Map<string, PlaybackStatisticsStatus['import']>();
    const imports = new Map<
        string,
        { controller: AbortController; done: Promise<void> }
    >();

    async function identity(token: string, signal?: AbortSignal) {
        const response = await axios.get(`${options.plexServer}/identity`, {
            ...requestConfig(token),
            signal,
        });
        const id: unknown = response.data?.MediaContainer?.machineIdentifier;
        if (typeof id !== 'string' || !id)
            throw new Error('Plex server identity is unavailable');
        return id;
    }
    async function authorize(req: express.Request, res: express.Response) {
        const token = await authenticate(req, res);
        if (!token) return null;
        try {
            const serverId = await identity(token);
            if (serverId !== req.params.serverId) {
                res.status(409).send({
                    error: 'The active Plex server changed. Reload the page.',
                });
                return null;
            }
            return { token, serverId };
        } catch (error) {
            sendPlexManagementError(res, error);
            return null;
        }
    }
    function status(serverId: string): PlaybackStatisticsStatus {
        return {
            snapshot: options.store.metadata(serverId),
            import: jobs.get(serverId) ?? { state: 'idle' },
        };
    }
    async function importSnapshot(
        token: string,
        serverId: string,
        cancellation: AbortSignal,
    ) {
        let directory: string | undefined;
        let importedAt = 0;
        let outcome: PlaybackStatisticsStatus['import'] = { state: 'idle' };
        try {
            const signal = AbortSignal.any([
                cancellation,
                AbortSignal.timeout(IMPORT_TIMEOUT),
            ]);
            directory = await mkdtemp(join(tmpdir(), 'friwatch-statistics-'));
            const archive = join(directory, 'export.zip');
            const response = await axios.get(
                `${options.plexServer}/diagnostics/databases`,
                {
                    ...requestConfig(token),
                    timeout: IMPORT_TIMEOUT,
                    maxRedirects: 0,
                    responseType: 'stream',
                    signal,
                },
            );
            let bytes = 0;
            const limit = new Transform({
                transform(chunk: Buffer, _encoding, callback) {
                    bytes += chunk.length;
                    callback(
                        bytes > MAX_ARCHIVE_BYTES
                            ? new Error(
                                  'Plex database export exceeds the import limit',
                              )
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
            // A reconfigured address must never replace another server's saved reports.
            if ((await identity(token, signal)) !== serverId)
                throw new Error('The active Plex server changed');
            importedAt = Date.now();
            await importWorker(
                {
                    archive,
                    directory,
                    destinationFilename: options.store.filename,
                    serverId,
                    importedAt,
                },
                signal,
            );
        } catch (error) {
            const denied =
                axios.isAxiosError(error) &&
                [401, 403].includes(error.response?.status ?? 0);
            outcome = {
                state: 'failed',
                error: denied
                    ? 'Plex denied access to its database export. Use the server owner account. The previous copy was kept.'
                    : 'The Plex statistics import failed. The previous copy was kept. Please try again.',
            };
            // A shutdown/deadline can arrive just after the worker's atomic commit.
            if (
                importedAt &&
                options.store.metadata(serverId)?.importedAt === importedAt
            )
                outcome = { state: 'idle' };
        } finally {
            if (directory)
                await rm(directory, { recursive: true, force: true }).catch(
                    () => {
                        console.error(
                            'Could not remove temporary Plex statistics export',
                        );
                    },
                );
            jobs.set(serverId, outcome);
        }
    }

    router.get('/:serverId', async (req, res) => {
        const context = await authorize(req, res);
        if (context) res.send(status(context.serverId));
    });
    router.get('/:serverId/rows', async (req, res) => {
        const { from, until, timespan } = req.query;
        const values = [from, until, timespan].map((value) =>
            typeof value === 'string' && /^\d+$/.test(value)
                ? Number(value)
                : NaN,
        );
        if (
            values.some((value) => !Number.isSafeInteger(value)) ||
            values[0] >= values[1] ||
            ![0, 1, 3].includes(values[2])
        ) {
            res.status(400).send({ error: 'Invalid playback report range' });
            return;
        }
        const context = await authorize(req, res);
        if (!context) return;
        const range = {
            from: values[0],
            until: values[1],
            timespan: values[2],
        } as PlaybackReportRange;
        // Header and rows must be from the same atomic import, even with a worker writer.
        res.send(options.store.report(context.serverId, range));
    });
    router.post('/:serverId/import', async (req, res) => {
        const context = await authorize(req, res);
        if (!context) return;
        if (!imports.has(context.serverId)) {
            jobs.set(context.serverId, { state: 'running' });
            // The authorized import survives navigation; credentials live only in this task.
            const controller = new AbortController();
            const done = importSnapshot(
                context.token,
                context.serverId,
                controller.signal,
            ).finally(() => imports.delete(context.serverId));
            imports.set(context.serverId, { controller, done });
        }
        res.status(202).send(status(context.serverId));
    });
    return {
        router,
        async close() {
            for (const task of imports.values()) task.controller.abort();
            await Promise.allSettled(
                [...imports.values()].map((task) => task.done),
            );
        },
    };
}
