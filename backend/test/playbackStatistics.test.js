import { Worker } from 'node:worker_threads';
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { crc32, deflateRawSync } from 'node:zlib';
import axios from 'axios';
import express from 'express';
import Sqlite from 'better-sqlite3';
import { createDatabase } from '../dist/database.js';
import {
    copyPlaybackStatistics,
    extractStatisticsDatabase,
} from '../dist/playbackStatisticsWorker.js';
import { createPlaybackStatisticsService } from '../dist/playbackStatistics.js';

const range = { from: 0, until: 2000000000, timespan: 0 };
const headers = { 'X-Plex-Token': 'owner-fixture' };

function fixture(t) {
    const directory = mkdtempSync(join(tmpdir(), 'friwatch-statistics-test-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const source = join(directory, 'Plex source.db');
    const db = new Sqlite(source);
    db.pragma('journal_mode=WAL');
    db.exec(`
        CREATE TABLE accounts (id INTEGER, name TEXT);
        CREATE TABLE metadata_item_views (id INTEGER, viewed_at INTEGER);
        CREATE TABLE statistics_media (account_id INTEGER, device_id INTEGER, at INTEGER, timespan INTEGER, metadata_type INTEGER, count INTEGER, duration INTEGER);
        INSERT INTO accounts VALUES (1,'Owner'),(42,'Outside Home'),(3,''),(4,NULL);
        INSERT INTO metadata_item_views VALUES (9,1700000000);
        INSERT INTO statistics_media VALUES (42,2,1700000000,0,1,0,68),(42,2,1700000000,1,1,0,68),(42,2,1700000000,3,1,0,68);
    `);
    db.close();
    return { directory, source, destination: join(directory, 'saved.db') };
}

// Small, deterministic ZIP fixture; production uses yauzl's validated reader.
function zipFile(name, bytes) {
    const entries = Array.isArray(name) ? name : [[name, bytes]];
    const localParts = [],
        directoryParts = [];
    let offset = 0;
    for (const [name, bytes] of entries) {
        const filename = Buffer.from(name),
            compressed = deflateRawSync(bytes),
            checksum = crc32(bytes);
        const local = Buffer.alloc(30),
            central = Buffer.alloc(46);
        local.writeUInt32LE(0x04034b50);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(8, 8);
        local.writeUInt32LE(checksum, 14);
        local.writeUInt32LE(compressed.length, 18);
        local.writeUInt32LE(bytes.length, 22);
        local.writeUInt16LE(filename.length, 26);
        central.writeUInt32LE(0x02014b50);
        central.writeUInt16LE(20, 4);
        central.writeUInt16LE(20, 6);
        central.writeUInt16LE(8, 10);
        central.writeUInt32LE(checksum, 16);
        central.writeUInt32LE(compressed.length, 20);
        central.writeUInt32LE(bytes.length, 24);
        central.writeUInt16LE(filename.length, 28);
        central.writeUInt32LE(offset, 42);
        localParts.push(local, filename, compressed);
        directoryParts.push(central, filename);
        offset += local.length + filename.length + compressed.length;
    }
    const directory = Buffer.concat(directoryParts),
        end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(entries.length, 8);
    end.writeUInt16LE(entries.length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...localParts, directory, end]);
}

test('imports named non-Home accounts and measured partial viewing; retains no media metadata', (t) => {
    const files = fixture(t),
        before = readFileSync(files.source);
    copyPlaybackStatistics(files.source, files.destination, 'server-a', 1234);
    assert.deepEqual(readFileSync(files.source), before);
    const app = createDatabase(files.destination);
    try {
        const report = app.playbackStatistics.report('server-a', range);
        assert.equal(report.snapshot.importedAt, 1234);
        assert.equal(report.snapshot.historyId, 9);
        assert.equal(report.snapshot.historyAt, 1700000000);
        assert.equal(report.snapshot.rowCount, 3);
        assert.deepEqual(
            report.snapshot.accounts.find((a) => a.id === '42'),
            { id: '42', name: 'Outside Home' },
        );
        assert.deepEqual(report.rows, [
            {
                accountId: '42',
                deviceId: '2',
                at: 1700000000,
                timespan: 0,
                type: 1,
                plays: 0,
                seconds: 68,
            },
        ]);
        assert.equal(
            app.playbackStatistics.report('server-b', range).snapshot,
            null,
        );
        assert.equal(
            app.playbackStatistics.report('server-a', {
                ...range,
                from: 1700000001,
            }).rows.length,
            0,
        );
        const saved = new Sqlite(files.destination, { readonly: true });
        assert.deepEqual(
            saved
                .prepare(
                    "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name",
                )
                .all(),
            [
                { name: 'PlaybackStatistic' },
                { name: 'PlaybackStatisticsSnapshot' },
                { name: 'UserOption' },
            ],
        );
        saved.close();
    } finally {
        app.close();
    }
});

test('invalid replacement rolls back header and rows and preserves another server', (t) => {
    const files = fixture(t);
    copyPlaybackStatistics(files.source, files.destination, 'server-a', 1);
    copyPlaybackStatistics(files.source, files.destination, 'server-b', 2);
    const source = new Sqlite(files.source);
    source.exec(
        'INSERT INTO statistics_media VALUES (42,2,1700000001,0,1,1,-1)',
    );
    source.close();
    assert.throws(
        () =>
            copyPlaybackStatistics(
                files.source,
                files.destination,
                'server-a',
                3,
            ),
        /invalid playback report/,
    );
    const app = createDatabase(files.destination);
    try {
        assert.equal(app.playbackStatistics.metadata('server-a').importedAt, 1);
        assert.equal(app.playbackStatistics.metadata('server-b').importedAt, 2);
        assert.equal(
            app.playbackStatistics.report('server-a', range).rows[0].seconds,
            68,
        );
    } finally {
        app.close();
    }
});

test('extracts SQLite by contents with a random export name and rejects malformed archives', async (t) => {
    const files = fixture(t),
        archive = join(files.directory, 'export.zip');
    writeFileSync(
        archive,
        zipFile('databaseBackup.db-random-uuid', readFileSync(files.source)),
    );
    const extracted = await extractStatisticsDatabase(archive, files.directory);
    assert.deepEqual(readFileSync(extracted), readFileSync(files.source));
    rmSync(extracted);
    writeFileSync(
        archive,
        zipFile('error.txt', Buffer.from('Plex could not export')),
    );
    await assert.rejects(
        extractStatisticsDatabase(archive, files.directory),
        /no readable library database/,
    );
    writeFileSync(
        archive,
        zipFile('../source.sqlite', readFileSync(files.source)),
    );
    await assert.rejects(extractStatisticsDatabase(archive, files.directory));
    writeFileSync(archive, 'not a zip');
    await assert.rejects(extractStatisticsDatabase(archive, files.directory));
});

async function setup(
    t,
    { restricted = false, manage = true, exportStatus = 200 } = {},
) {
    const files = fixture(t),
        database = createDatabase(files.destination),
        original = axios.get;
    let exports = 0,
        release;
    let currentServer = 'server-a',
        pauseAuthorization;
    let notifyAuthorization, lastExport, notifyGuard;
    const guardRead = new Promise((resolve) => {
        notifyGuard = resolve;
    });
    const authorizationStarted = new Promise((resolve) => {
        notifyAuthorization = resolve;
    });
    const waiting = new Promise((resolve) => {
        release = resolve;
    });
    let archive = zipFile(
        'databaseBackup.db-fixture',
        readFileSync(files.source),
    );
    axios.get = async (url, config) => {
        assert.equal(config.headers['X-Plex-Token'], 'owner-fixture');
        if (url.endsWith('/api/v2/user')) {
            notifyAuthorization();
            if (pauseAuthorization) await pauseAuthorization;
            return { data: { restricted } };
        }
        if (url.endsWith('/media/providers'))
            return {
                data: { Feature: [{ type: manage ? 'manage' : 'search' }] },
            };
        if (url.endsWith('/identity')) {
            if (config.signal) notifyGuard();
            return {
                data: { MediaContainer: { machineIdentifier: currentServer } },
            };
        }
        if (url.endsWith('/diagnostics/databases')) {
            exports++;
            lastExport = new PassThrough();
            void waiting.then(() => lastExport.end(archive));
            return { status: exportStatus, data: lastExport };
        }
        assert.fail('Unexpected upstream request');
    };
    const app = express();
    const reports = createPlaybackStatisticsService({
        plexServer: 'http://fixture',
        store: database.playbackStatistics,
    });
    app.use('/playback-statistics', reports.router);
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://127.0.0.1:${server.address().port}/playback-statistics/server-a`;
    t.after(async () => {
        release();
        await reports.close();
        axios.get = original;
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
        database.close();
    });
    async function finished() {
        for (let i = 0; i < 200; i++) {
            const state = await (await fetch(url, { headers })).json();
            if (state.import.state !== 'running') return state;
            await new Promise((resolve) => setTimeout(resolve, 10));
        }
        assert.fail('Import did not finish');
    }
    return {
        url,
        database,
        release,
        finished,
        exports: () => exports,
        breakArchive: () => {
            archive = Buffer.from('broken');
        },
        close: () => reports.close(),
        authorizationStarted,
        guardRead,
        exportStream: () => lastExport,
        setServer: (id) => {
            currentServer = id;
        },
        pauseAuthorization: () => {
            let resume;
            pauseAuthorization = new Promise((resolve) => {
                resume = resolve;
            });
            return resume;
        },
    };
}

test('manual import runs once in a worker, survives the starting request and persists across reopening', async (t) => {
    const env = await setup(t);
    assert.equal((await fetch(env.url)).status, 401);
    assert.equal(
        (await fetch(env.url.replace('server-a', 'server-b'), { headers }))
            .status,
        409,
    );
    const first = await fetch(env.url + '/import', { method: 'POST', headers });
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.equal(first.status, 202);
    assert.equal((await first.json()).import.state, 'running');
    await fetch(env.url + '/import', { method: 'POST', headers });
    assert.equal(env.exports(), 1);
    env.release();
    const state = await env.finished();
    assert.equal(state.import.state, 'idle');
    assert.equal(state.snapshot.rowCount, 3);
    const query = new URLSearchParams(
        Object.entries(range).map(([k, v]) => [k, String(v)]),
    );
    const report = await (
        await fetch(env.url + '/rows?' + query, { headers })
    ).json();
    assert.equal(report.rows.length, 1);
    assert.equal(report.rows[0].seconds, 68);
    assert.equal(
        (await fetch(env.url + '/rows?from=-1&until=2&timespan=0', { headers }))
            .status,
        400,
    );
    const reopened = createDatabase(env.database.playbackStatistics.filename);
    assert.equal(reopened.playbackStatistics.metadata('server-a').rowCount, 3);
    reopened.close();
    env.breakArchive();
    await fetch(env.url + '/import', { method: 'POST', headers });
    const failed = await env.finished();
    assert.equal(failed.import.state, 'failed');
    assert.equal(failed.snapshot.importedAt, state.snapshot.importedAt);
    assert.match(failed.import.error, /not replaced/);
});

test('shutdown cancels an unfinished export without replacing the saved copy', async (t) => {
    const env = await setup(t);
    const response = await fetch(env.url + '/import', {
        method: 'POST',
        headers,
    });
    assert.equal(response.status, 202);
    await env.close();
    assert.equal(env.database.playbackStatistics.metadata('server-a'), null);
    assert.equal((await env.finished()).import.state, 'failed');
});

for (const options of [{ restricted: true }, { manage: false }]) {
    test(
        'rejects unauthorized report reads and exports: ' +
            JSON.stringify(options),
        async (t) => {
            const env = await setup(t, options);
            assert.equal((await fetch(env.url, { headers })).status, 403);
            assert.equal(
                (await fetch(env.url + '/import', { method: 'POST', headers }))
                    .status,
                403,
            );
            assert.equal(env.exports(), 0);
        },
    );
}

test('selects the library database when another SQLite database comes first', async (t) => {
    const files = fixture(t),
        other = join(files.directory, 'other.db'),
        archive = join(files.directory, 'multiple.zip');
    const db = new Sqlite(other);
    db.exec('CREATE TABLE other (id INTEGER)');
    db.close();
    writeFileSync(
        archive,
        zipFile([
            ['blobs.db', readFileSync(other)],
            ['databaseBackup.db-random', readFileSync(files.source)],
        ]),
    );
    const selected = await extractStatisticsDatabase(archive, files.directory);
    assert.deepEqual(readFileSync(selected), readFileSync(files.source));
});

test('rejects new imports after shutdown and requests already awaiting authorization', async (t) => {
    const env = await setup(t),
        resume = env.pauseAuthorization();
    const pending = fetch(env.url + '/import', { method: 'POST', headers });
    await env.authorizationStarted;
    await env.close();
    resume();
    assert.equal((await pending).status, 503);
    assert.equal(
        (await fetch(env.url + '/import', { method: 'POST', headers })).status,
        503,
    );
    assert.equal(env.exports(), 0);
});

test('does not publish an export from an address whose server identity changed', async (t) => {
    const env = await setup(t);
    await fetch(env.url + '/import', { method: 'POST', headers });
    env.setServer('server-b');
    env.release();
    await env.guardRead;
    // The guard captured B; restore A to inspect the outcome of that job.
    env.setServer('server-a');
    const status = await env.finished();
    assert.match(status.import.error, /server changed/);
    assert.equal(env.database.playbackStatistics.metadata('server-a'), null);
});

test('a failed refresh cannot be mistaken for an earlier import when the clock is unchanged', async (t) => {
    const env = await setup(t),
        original = Date.now;
    Date.now = () => 1700000000000;
    t.after(() => {
        Date.now = original;
    });
    await fetch(env.url + '/import', { method: 'POST', headers });
    env.release();
    const saved = await env.finished();
    assert.equal(saved.import.state, 'idle');
    env.breakArchive();
    await fetch(env.url + '/import', { method: 'POST', headers });
    const failed = await env.finished();
    assert.equal(failed.import.state, 'failed');
    assert.equal(failed.snapshot.importedAt, saved.snapshot.importedAt);
});

test('closes a rejected export response without leaving an open network read', async (t) => {
    const env = await setup(t, { exportStatus: 403 });
    await fetch(env.url + '/import', { method: 'POST', headers });
    const status = await env.finished();
    assert.equal(status.import.state, 'failed');
    assert.match(status.import.error, /denied/);
    assert.equal(env.exportStream().destroyed, true);
    assert.equal(status.snapshot, null);
});

test('importing worker readers from another worker does not start an import', async () => {
    const url = new URL('../dist/playbackStatisticsWorker.js', import.meta.url)
        .href;
    await new Promise((resolve, reject) => {
        const worker = new Worker(
            `const {parentPort}=require('node:worker_threads'); import(${JSON.stringify(url)}).then(()=>parentPort.postMessage('loaded'));`,
            { eval: true, execArgv: [] },
        );
        let loaded = false;
        worker.once('message', (message) => {
            loaded = message === 'loaded';
        });
        worker.once('error', reject);
        worker.once('exit', (code) => {
            try {
                assert.equal(code, 0);
                assert.equal(loaded, true);
                resolve();
            } catch (error) {
                reject(error);
            }
        });
    });
});
