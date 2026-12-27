import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import express from 'express';
import axios from 'axios';
import { createPlexSharingRouter } from '../dist/plexSharing.js';

const cloudLibraries = `<MediaContainer><Server machineIdentifier="server">
    <Section id="910002" key="2" title="Movies" type="movie"/>
    <Section id="910001" key="1" title="Movies" type="movie"/>
</Server></MediaContainer>`;

async function setup(t, { restricted = false, libraries = cloudLibraries } = {}) {
    const original = { get: axios.get, post: axios.post, delete: axios.delete };
    const writes = [];
    const cloudReads = [];
    const cloud = { data: libraries, error: null };
    axios.get = async (url, config) => {
        if (url.endsWith('/api/v2/user')) return { data: { id: 1, restricted } };
        if (url.endsWith('/media/providers')) return { data: { Feature: [{ type: 'manage' }] } };
        if (url.endsWith('/identity')) return { data: { MediaContainer: { machineIdentifier: 'server' } } };
        if (url.endsWith('/library/sections')) return { data: { MediaContainer: { Directory: [{ key: '1', title: 'Movies', type: 'movie' }, { key: '2', title: 'Movies', type: 'movie' }] } } };
        if (url === 'https://plex.tv/api/servers/server') {
            cloudReads.push(config);
            if (cloud.error) throw cloud.error;
            return cloud;
        }
        if (url.endsWith('/owned/accepted')) return { data: [{ id: 42, invitedId: 2, machineIdentifier: 'server', accepted: true, invited: { id: 2, title: 'Child', home: true }, libraries: [{ key: 1 }], sharingSettings: { allowSync: false, filterMovies: 'contentRating=PG', allowTuners: 1 } }] };
        if (url.endsWith('/owned/pending')) return { data: [] };
        assert.fail(`Unexpected read: ${url}`);
    };
    axios.post = async (...args) => { writes.push(args); return { data: {} }; };
    axios.delete = async (...args) => { writes.push(args); return { data: {} }; };
    const app = express();
    app.use(express.json());
    app.use('/sharing', createPlexSharingRouter({ plexServer: 'http://fixture-plex' }));
    const server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(async () => {
        Object.assign(axios, original);
        server.closeAllConnections();
        await new Promise(resolve => server.close(resolve));
    });
    return { url: `http://127.0.0.1:${server.address().port}/sharing`, writes, cloudReads, cloud };
}
const headers = { 'X-Plex-Token': 'active-account-fixture', 'Content-Type': 'application/json' };

test('Home library access identifies members by their Plex ID', async t => {
    const { url, writes } = await setup(t);
    const overview = await (await fetch(url, { headers })).json();
    assert.equal(overview.shares[0].userId, 2);
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ invitedId: 2, librarySectionIds: ['1'], allowDownloads: false }) });
    assert.equal(response.status, 201);
    assert.equal(writes[0][1].invitedId, 2);
    assert.equal(writes[0][1].invitedEmail, undefined);
    assert.deepEqual(writes[0][1].librarySectionIds, [910001]);
    assert.equal(writes[0][2].headers['X-Plex-Token'], 'active-account-fixture');
});

test('invalid Home IDs and unavailable libraries fail before a cloud write', async t => {
    const { url, writes } = await setup(t);
    for (const invitedId of [0, -1, '2', null, 1.5]) {
        const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ invitedId, librarySectionIds: ['1'], allowDownloads: false }) });
        assert.equal(response.status, 400);
    }
    const missingLibrary = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ invitedId: 2, librarySectionIds: ['99'], allowDownloads: false }) });
    assert.equal(missingLibrary.status, 400);
    assert.equal(writes.length, 0);
});

test('a managed profile cannot change library access even with a forged recipient', async t => {
    const { url, writes } = await setup(t, { restricted: true });
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({ invitedId: 2, librarySectionIds: ['1'], allowDownloads: false }) });
    assert.equal(response.status, 403);
    assert.equal(writes.length, 0);
});

test('changing library access preserves existing rating, label and tuner restrictions', async t => {
    const { url, writes } = await setup(t);
    const response = await fetch(url + '/42', { method: 'PUT', headers, body: JSON.stringify({ librarySectionIds: ['1'], allowDownloads: true }) });
    assert.equal(response.status, 200);
    assert.equal(writes[0][1].settings.filterMovies, 'contentRating=PG');
    assert.equal(writes[0][1].settings.allowTuners, 1);
    assert.equal(writes[0][1].settings.allowSync, true);
    assert.deepEqual(writes[0][1].librarySectionIds, [910001]);
});

test('email invitations map local keys to cloud IDs despite duplicate titles and a different order', async t => {
    const { url, writes, cloudReads } = await setup(t);
    const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({
        invitedAccount: '  friend@example.test  ', librarySectionIds: ['2', '1', '2'], allowDownloads: false,
    }) });
    assert.equal(response.status, 201);
    assert.equal(writes.length, 1);
    assert.equal(writes[0][0], 'https://plex.tv/api/v2/shared_servers');
    assert.equal(writes[0][1].invitedEmail, 'friend@example.test');
    assert.equal(writes[0][1].invitedId, undefined);
    assert.equal(writes[0][1].machineIdentifier, 'server');
    assert.deepEqual(writes[0][1].librarySectionIds, [910002, 910001]);
    assert.equal(cloudReads.length, 1);
    assert.equal(cloudReads[0].headers['X-Plex-Token'], 'active-account-fixture');
    assert.equal(cloudReads[0].httpsAgent, undefined);
    assert.ok(cloudReads[0].timeout > 0);
});

test('sharing overview keeps local keys for the existing editor and Home access controls', async t => {
    const { url, cloudReads } = await setup(t);
    const response = await fetch(url, { headers });
    const overview = await response.json();
    assert.equal(response.status, 200);
    assert.deepEqual(overview.libraries.map(library => library.id), ['1', '2']);
    assert.deepEqual(overview.shares[0].librarySectionIds, ['1']);
    assert.deepEqual(cloudReads, []);
});

test('each write resolves fresh cloud IDs rather than retaining an obsolete mapping', async t => {
    const { url, writes, cloudReads, cloud } = await setup(t);
    const input = { invitedId: 2, librarySectionIds: ['1'], allowDownloads: false };
    assert.equal((await fetch(url, { method: 'POST', headers, body: JSON.stringify(input) })).status, 201);
    cloud.data = cloudLibraries.replace('910001', '920001');
    assert.equal((await fetch(url + '/42', { method: 'PUT', headers, body: JSON.stringify(input) })).status, 200);
    assert.deepEqual(writes.map(([, body]) => body.librarySectionIds), [[910001], [920001]]);
    assert.equal(cloudReads.length, 2);
});

test('a selected library missing from Plex.tv blocks both create and update before a write', async t => {
    const { url, writes } = await setup(t, { libraries: '<MediaContainer><Server machineIdentifier="server"/></MediaContainer>' });
    for (const [method, suffix] of [['POST', ''], ['PUT', '/42']]) {
        const response = await fetch(url + suffix, { method, headers, body: JSON.stringify({
            invitedId: 2, librarySectionIds: ['1'], allowDownloads: false,
        }) });
        assert.equal(response.status, 409);
        assert.match((await response.json()).error, /Plex.tv.*registered/i);
    }
    assert.deepEqual(writes, []);
});

test('malformed, ambiguous or mismatched cloud library responses cannot cause a share write', async t => {
    const { url, writes, cloud } = await setup(t);
    for (const libraries of [
        '<MediaContainer><Server',
        '<html>Unavailable</html>',
        { MediaContainer: { Server: [] } },
        cloudLibraries.replace('machineIdentifier="server"', 'machineIdentifier="another-server"'),
        cloudLibraries.replace('key="2"', 'key="1"'),
        cloudLibraries.replace('910002', '910001'),
        cloudLibraries.replace('910001', 'bad-id'),
        cloudLibraries.replace('910001', '-1'),
        cloudLibraries.replace('910001', '9007199254740992'),
    ]) {
        cloud.data = libraries;
        const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({
            invitedAccount: 'friend@example.test', librarySectionIds: ['1'], allowDownloads: false,
        }) });
        assert.equal(response.status, 502);
        assert.match((await response.json()).error, /Plex.*(invalid|server)/i);
    }
    assert.deepEqual(writes, []);
});

test('a failed cloud lookup keeps Plex errors and never falls back to local IDs', async t => {
    const { url, writes, cloud } = await setup(t);
    for (const status of [401, 503]) {
        cloud.error = { isAxiosError: true, response: { status, data: { errors: [{ message: 'Cloud lookup failed' }] } } };
        const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify({
            invitedId: 2, librarySectionIds: ['1'], allowDownloads: false,
        }) });
        assert.equal(response.status, status === 401 ? 401 : 502);
        assert.equal((await response.json()).error, 'Cloud lookup failed');
    }
    assert.deepEqual(writes, []);
});

test('revoking access does not require the cloud library directory', async t => {
    const { url, writes, cloudReads } = await setup(t, { libraries: '' });
    const response = await fetch(url + '/42', { method: 'DELETE', headers });
    assert.equal(response.status, 200);
    assert.equal(writes[0][0], 'https://plex.tv/api/v2/shared_servers/42');
    assert.deepEqual(cloudReads, []);
});
