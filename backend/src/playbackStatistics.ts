import axios from 'axios';
import express from 'express';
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
import {
    importPlaybackStatistics,
    StatisticsImportError,
} from './playbackStatisticsImport.js';

type RunningImport = {
    state: 'running';
    controller: AbortController;
    done: Promise<void>;
};
type ImportState =
    | RunningImport
    | Extract<PlaybackStatisticsStatus['import'], { state: 'failed' }>;

export function createPlaybackStatisticsService(
    options: PlexManagementOptions & { store: PlaybackStatisticsStore },
) {
    const router = express.Router();
    router.use((_req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });
    const { authenticate, requestConfig } = plexManagement(options);
    const imports = new Map<string, ImportState>();
    let closing = false;

    async function identity(token: string, signal?: AbortSignal) {
        const response = await axios.get(`${options.plexServer}/identity`, {
            ...requestConfig(token),
            signal,
            maxRedirects: 0,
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
        const job = imports.get(serverId);
        return {
            snapshot: options.store.metadata(serverId),
            import:
                job?.state === 'running'
                    ? { state: 'running' }
                    : (job ?? { state: 'idle' }),
        };
    }
    function startImport(token: string, serverId: string) {
        if (imports.get(serverId)?.state === 'running') return;
        const controller = new AbortController();
        // This timestamp also identifies the commit after a worker acknowledgement is lost.
        const importedAt = Math.max(
            Date.now(),
            (options.store.metadata(serverId)?.importedAt ?? 0) + 1,
        );
        const done = importPlaybackStatistics({
            plexServer: options.plexServer,
            requestConfig: requestConfig(token),
            serverId,
            importedAt,
            destinationFilename: options.store.filename,
            signal: controller.signal,
            async assertServer(signal) {
                if ((await identity(token, signal)) !== serverId)
                    throw new StatisticsImportError('server');
            },
        }).then(
            () => {
                imports.delete(serverId);
            },
            (error: unknown) => {
                // Commit acknowledgement can race shutdown; the database decides the outcome.
                if (options.store.metadata(serverId)?.importedAt === importedAt)
                    imports.delete(serverId);
                else
                    imports.set(serverId, {
                        state: 'failed',
                        error:
                            error instanceof StatisticsImportError
                                ? error.message
                                : 'The Plex statistics import failed. Saved statistics were not replaced.',
                    });
            },
        );
        imports.set(serverId, { state: 'running', controller, done });
    }
    function rejectClosing(res: express.Response) {
        if (!closing) return false;
        res.status(503).send({
            error: 'Statistics imports are stopping. Try again after restart.',
        });
        return true;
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
        if (rejectClosing(res)) return;
        const context = await authorize(req, res);
        if (!context || rejectClosing(res)) return;
        startImport(context.token, context.serverId);
        res.status(202).send(status(context.serverId));
    });
    return {
        router,
        async close() {
            closing = true;
            const active = [...imports.values()].filter(
                (job): job is RunningImport => job.state === 'running',
            );
            for (const job of active) job.controller.abort();
            await Promise.allSettled(active.map((job) => job.done));
        },
    };
}
