// jarvis-google: OAuth Google permanente, briefing e Web Push per Super AI Hub.
// Uso personale (un solo proprietario). Ogni rotta, salvo il callback di Google, richiede Bearer HUB_TOKEN.
const SCOPES = 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const PUSH_HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const cat = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
const sha = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const validDevice = (d) => typeof d === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(d);
const origins = (env) => String(env.ALLOWED_ORIGIN || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const fail = (status, error) => Object.assign(new Error(error), { status });

async function authorized(request, env) {
  const m = /^Bearer (.+)$/.exec(request.headers.get('Authorization') || '');
  if (!m || !env.HUB_TOKEN) return false;
  const [a, b] = await Promise.all([sha(m[1]), sha(env.HUB_TOKEN)]);
  let diff = 0; for (let i = 0; i < 32; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// ---- cifratura del refresh token a riposo ----
const aesKey = async (env) => crypto.subtle.importKey('raw', await sha(env.ENC_KEY), 'AES-GCM', false, ['encrypt', 'decrypt']);
async function seal(env, text, device) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(device) }, await aesKey(env), enc.encode(text));
  return b64u(cat(iv, new Uint8Array(ct)));
}
async function open(env, blob, device) {
  const raw = unb64u(blob);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12), additionalData: enc.encode(device) }, await aesKey(env), raw.slice(12)));
}

// ---- Google ----
const redirectUri = (url) => url.origin + '/auth/google/callback';
async function google(env, params) {
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...params }) });
  return { ok: r.ok, data: await r.json().catch(() => ({})) };
}
async function accessToken(env, device) {
  const row = await env.DB.prepare('SELECT refresh, email FROM google WHERE device = ?').bind(device).first();
  if (!row) throw fail(401, 'not_connected');
  const { ok, data } = await google(env, { grant_type: 'refresh_token', refresh_token: await open(env, row.refresh, device) });
  if (!ok) {
    if (data.error === 'invalid_grant') { await env.DB.prepare('DELETE FROM google WHERE device = ?').bind(device).run(); throw fail(401, 'not_connected'); }
    throw fail(502, 'google_token');
  }
  return { access_token: data.access_token, expires_in: data.expires_in, email: row.email };
}
async function gget(token, url) {
  const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) throw fail(502, 'google_api_' + r.status);
  return r.json();
}
async function briefing(env, device) {
  const { access_token } = await accessToken(env, device);
  const tz = env.TIMEZONE || 'Europe/Rome';
  const day = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d);
  const now = new Date(), today = day(now);
  const cal = await gget(access_token, 'https://www.googleapis.com/calendar/v3/calendars/primary/events?' + new URLSearchParams({
    timeMin: now.toISOString(), timeMax: new Date(+now + 36 * 3600e3).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '20' }));
  const events = (cal.items || []).filter((e) => (e.start.date ? e.start.date <= today : day(new Date(e.start.dateTime)) === today));
  const list = await gget(access_token, 'https://gmail.googleapis.com/gmail/v1/users/me/messages?q=is%3Aunread+in%3Ainbox&maxResults=5');
  const mails = await Promise.all((list.messages || []).map((m) => gget(access_token,
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)));
  const head = (m, n) => (m.payload?.headers || []).find((h) => h.name === n)?.value || '';
  const hm = (e) => e.start.dateTime ? new Intl.DateTimeFormat('it-IT', { timeZone: tz, hour: '2-digit', minute: '2-digit' }).format(new Date(e.start.dateTime)) : 'tutto il giorno';
  const lines = [
    events.length ? 'Agenda di oggi: ' + events.map((e) => `${hm(e)} ${e.summary || '(senza titolo)'}`).join('; ') + '.' : 'Nessun altro impegno oggi.',
    mails.length ? 'Email non lette: ' + mails.map((m) => `${head(m, 'From').replace(/\s*<.*>/, '')}: ${head(m, 'Subject')}`).join('; ') + '.' : 'Nessuna email non letta.'
  ];
  return { ok: true, text: lines.join('\n'), events: events.length, unread: mails.length };
}

// ---- Web Push (RFC 8291 aes128gcm + VAPID RFC 8292) ----
async function hkdf(salt, ikm, info, len) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, len * 8));
}
export async function encryptPush(sub, payload) {
  const ua = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), ua, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(payload), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, asPub.length]), asPub, ct);
}
async function vapidHeader(env, endpoint) {
  const pub = unb64u(env.VAPID_PUBLIC_KEY);
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: env.VAPID_PRIVATE_KEY }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (o) => b64u(enc.encode(JSON.stringify(o)));
  const unsigned = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${env.VAPID_PUBLIC_KEY}`;
}
function checkSubscription(s) {
  let u; try { u = new URL(s.endpoint); } catch { throw fail(400, 'subscription'); }
  if (u.protocol !== 'https:' || !PUSH_HOSTS.some((r) => r.test(u.hostname)) || !s.keys?.p256dh || !s.keys?.auth) throw fail(400, 'subscription');
}

async function route(request, env, url) {
  const path = url.pathname, method = request.method;

  // Ritorno da Google: protetto dallo "state" monouso creato da una richiesta autenticata
  if (path === '/auth/google/callback' && method === 'GET') {
    const st = await env.DB.prepare('DELETE FROM state WHERE id = ? AND expires > ? RETURNING device, ret').bind(url.searchParams.get('state') || '', Date.now()).first();
    if (!st) throw fail(400, 'state non valido o scaduto');
    const back = new URL(st.ret);
    const code = url.searchParams.get('code');
    let result = 'denied';
    if (code) {
      const { ok, data } = await google(env, { grant_type: 'authorization_code', code, redirect_uri: redirectUri(url) });
      if (ok && data.refresh_token && data.id_token) {
        // id_token ricevuto direttamente da Google via TLS: basta leggerne il contenuto
        const email = String(JSON.parse(new TextDecoder().decode(unb64u(data.id_token.split('.')[1]))).email || '').toLowerCase();
        if (email && email === String(env.OWNER_EMAIL || '').toLowerCase()) {
          await env.DB.prepare('INSERT OR REPLACE INTO google (device, refresh, email) VALUES (?, ?, ?)').bind(st.device, await seal(env, data.refresh_token, st.device), email).run();
          result = 'ok';
        }
      }
    }
    back.searchParams.set('google', result);
    return Response.redirect(back.toString(), 302);
  }

  if (!(await authorized(request, env))) throw fail(401, 'unauthorized');
  if (path === '/push/vapid-key' && method === 'GET') return { publicKey: env.VAPID_PUBLIC_KEY || null };

  const body = method === 'POST' ? await request.json().catch(() => ({})) : {};
  const device = method === 'POST' ? body.device_id : url.searchParams.get('device_id');
  if (!validDevice(device)) throw fail(400, 'device_id');

  if (path === '/auth/google/start' && method === 'POST') {
    let ret; try { ret = new URL(body.return); } catch { throw fail(400, 'return'); }
    if (!origins(env).includes(ret.origin.toLowerCase())) throw fail(400, 'return non autorizzato');
    const state = b64u(crypto.getRandomValues(new Uint8Array(24)));
    await env.DB.batch([
      env.DB.prepare('DELETE FROM state WHERE expires < ?').bind(Date.now()),
      env.DB.prepare('INSERT INTO state (id, device, ret, expires) VALUES (?, ?, ?, ?)').bind(state, device, ret.toString(), Date.now() + 600e3)
    ]);
    return { url: 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectUri(url), response_type: 'code', scope: SCOPES, access_type: 'offline', prompt: 'consent', state }) };
  }
  if (path === '/auth/google/status' && method === 'GET') {
    const row = await env.DB.prepare('SELECT email FROM google WHERE device = ?').bind(device).first();
    return { connected: !!row, email: row?.email || null };
  }
  if (path === '/auth/google/token' && method === 'GET') return accessToken(env, device);
  if (path === '/auth/google/logout' && method === 'POST') { await env.DB.prepare('DELETE FROM google WHERE device = ?').bind(device).run(); return { ok: true }; }
  if (path === '/google/briefing/text' && method === 'GET') return briefing(env, device);

  if (path === '/push/subscribe' && method === 'POST') {
    checkSubscription(body.subscription || {});
    await env.DB.prepare('INSERT OR REPLACE INTO push (device, sub) VALUES (?, ?)').bind(device, JSON.stringify(body.subscription)).run();
    return { ok: true };
  }
  if (path === '/push/unsubscribe' && method === 'POST') { await env.DB.prepare('DELETE FROM push WHERE device = ?').bind(device).run(); return { ok: true }; }
  if (path === '/push/send' && method === 'POST') {
    const row = await env.DB.prepare('SELECT sub FROM push WHERE device = ?').bind(device).first();
    if (!row) throw fail(404, 'not_subscribed');
    const sub = JSON.parse(row.sub);
    const payload = JSON.stringify({ title: String(body.title || 'Jarvis').slice(0, 80), body: String(body.body || '').slice(0, 500), tag: String(body.tag || 'jarvis').slice(0, 40) });
    const r = await fetch(sub.endpoint, { method: 'POST', redirect: 'manual', headers: { Authorization: await vapidHeader(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', TTL: '3600', Urgency: body.urgency === 'high' ? 'high' : 'normal' }, body: await encryptPush(sub, payload) });
    if (r.status === 404 || r.status === 410) await env.DB.prepare('DELETE FROM push WHERE device = ?').bind(device).run();
    if (!r.ok) throw fail(502, 'push_' + r.status);
    return { ok: true };
  }
  throw fail(404, 'not_found');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const headers = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (origins(env).includes(origin.toLowerCase())) Object.assign(headers, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Authorization,Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      const out = await route(request, env, url);
      return out instanceof Response ? out : Response.json(out, { headers });
    } catch (e) {
      if (!e.status) console.error(e);
      return Response.json({ ok: false, error: e.status ? e.message : 'internal' }, { status: e.status || 500, headers });
    }
  }
};
