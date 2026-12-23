// Prova end-to-end in locale (miniflare), con Google e il servizio push simulati.
import { Miniflare, createFetchMock } from 'miniflare';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const b = (x) => Buffer.from(x).toString("base64url");
const vk = await globalThis.crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const mock = createFetchMock(); mock.disableNetConnect();
const idt = 'x.' + b(JSON.stringify({ email: 'me@example.com' })) + '.y';
const other = 'x.' + b(JSON.stringify({ email: 'intruso@example.com' })) + '.y';
let idToken = idt;
mock.get('https://oauth2.googleapis.com').intercept({ path: '/token', method: 'POST' }).reply(200, () => ({ access_token: 'AT', refresh_token: 'RT', expires_in: 3600, id_token: idToken })).persist();
mock.get('https://www.googleapis.com').intercept({ path: /calendar/ }).reply(200, { items: [{ summary: 'Dentista', start: { dateTime: new Date(Date.now() + 1000).toISOString() } }] });
const g = mock.get('https://gmail.googleapis.com');
g.intercept({ path: (p) => p.startsWith("/gmail/v1/users/me/messages?") }).reply(200, { messages: [{ id: '1' }] });
g.intercept({ path: (p) => p.includes("/messages/1?") }).reply(200, { payload: { headers: [{ name: 'From', value: 'Anna <a@x.it>' }, { name: 'Subject', value: 'Ciao' }] } });
let pushed;
mock.get('https://fcm.googleapis.com').intercept({ path: '/send/abc', method: 'POST' }).reply(201, (o) => { pushed = o; return ''; });

const mf = new Miniflare({ modules: true, scriptPath: 'src/index.js', compatibilityDate: '2026-08-01', d1Databases: ['DB'], fetchMock: mock,
  bindings: { HUB_TOKEN: 'segreto', ENC_KEY: 'k', GOOGLE_CLIENT_ID: 'c', GOOGLE_CLIENT_SECRET: 's', OWNER_EMAIL: 'me@example.com', ALLOWED_ORIGIN: 'https://app.test',
    VAPID_PUBLIC_KEY: b(await globalThis.crypto.subtle.exportKey('raw', vk.publicKey)), VAPID_PRIVATE_KEY: (await globalThis.crypto.subtle.exportKey('jwk', vk.privateKey)).d, VAPID_SUBJECT: 'mailto:me@example.com' } });
const db = await mf.getD1Database('DB');
for (const q of readFileSync('schema.sql', 'utf8').split(';').filter((x) => x.trim())) await db.prepare(q).run();
const dev = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const call = (path, body, auth = 'segreto') => mf.dispatchFetch('https://w.test' + path, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: auth ? { Authorization: 'Bearer ' + auth } : {}, body: body && JSON.stringify(body) });

assert.equal((await call('/auth/google/token?device_id=' + dev, null, '')).status, 401);
assert.equal((await call('/auth/google/token?device_id=' + dev, null, 'sbagliato')).status, 401);
assert.equal((await call('/auth/google/start', { device_id: dev, return: 'https://evil.test/' })).status, 400);
const start = async () => new URL((await (await call('/auth/google/start', { device_id: dev, return: 'https://app.test/hub/' })).json()).url).searchParams.get('state');
idToken = other;
let r = await call('/auth/google/callback?code=1&state=' + await start(), null, '');
assert.match(r.headers.get('location'), /google=denied/);
idToken = idt;
const state = await start();
r = await call('/auth/google/callback?code=1&state=' + state, null, '');
assert.match(r.headers.get('location'), /google=ok/);
assert.equal((await call('/auth/google/callback?code=1&state=' + state, null, '')).status, 400);
assert.notEqual((await db.prepare('SELECT refresh FROM google').first()).refresh, 'RT');
assert.equal((await (await call('/auth/google/token?device_id=' + dev)).json()).access_token, 'AT');
const br = await (await call('/google/briefing/text?device_id=' + dev)).json();
assert.match(br.text, /Dentista/); assert.match(br.text, /Anna: Ciao/);

// push: decifra come farebbe il browser (RFC 8291)
const ua = crypto.createECDH('prime256v1'); ua.generateKeys(); const auth = crypto.randomBytes(16);
assert.equal((await call('/push/subscribe', { device_id: dev, subscription: { endpoint: 'https://evil.test/x', keys: { p256dh: 'a', auth: 'b' } } })).status, 400);
assert.equal((await call('/push/subscribe', { device_id: dev, subscription: { endpoint: 'https://fcm.googleapis.com/send/abc', keys: { p256dh: b(ua.getPublicKey()), auth: b(auth) } } })).status, 200);
assert.equal((await call('/push/send', { device_id: dev, title: 'T', body: 'ciao' })).status, 200);
const chunks = []; for await (const c of pushed.body) chunks.push(Buffer.from(c));
const raw = Buffer.concat(chunks); const salt = raw.subarray(0, 16), len = raw[20], asPub = raw.subarray(21, 21 + len), ct = raw.subarray(21 + len);
const h = (s, i, info, n) => Buffer.from(crypto.hkdfSync('sha256', i, s, info, n));
const ikm = h(auth, ua.computeSecret(asPub), Buffer.concat([Buffer.from('WebPush: info\0'), ua.getPublicKey(), asPub]), 32);
const d = crypto.createDecipheriv('aes-128-gcm', h(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), h(salt, ikm, 'Content-Encoding: nonce\0', 12));
d.setAuthTag(ct.subarray(-16)); const plain = Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]);
assert.equal(JSON.parse(plain.subarray(0, -1)).body, 'ciao');
await mf.dispose(); console.log('TUTTI I TEST PASSATI');
