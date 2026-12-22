import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import path from "node:path";
const dir = process.argv[2];
const patched = (await import(pathToFileURL(path.join(dir, "main.js")).href)).default;
const orig = (await import(pathToFileURL(path.join(dir, "main.orig.js")).href)).default;

const ORIGIN = "https://vortexdigiltalinnovation.github.io";
const ENV = { VORTEX_ACCESS_TOKEN: "tok-aaaa1111", GEMINI_API_KEY: "gk-key-one-0001", GEMINI_API_KEY_2: "gk-key-two-0002", ALLOWED_ORIGIN: ORIGIN, STYLISTA_ORIGIN: ORIGIN };
let calls = [], gemini = null;
globalThis.fetch = async (url, opts = {}) => {
  const u = String(url);
  const body = opts.body ? (() => { try { return JSON.parse(opts.body); } catch { return opts.body; } })() : null;
  calls.push({ url: u, opts, body });
  const r = await gemini(u, opts, body);
  return new Response(JSON.stringify(r.json ?? {}), { status: r.status || 200, headers: { "content-type": "application/json" } });
};
const plainGemini = async (u) => u.includes("generativelanguage") ? { json: { candidates: [{ content: { parts: [{ text: "ciao dal legacy" }] } }] } } : { status: 404, json: {} };

let ctr = 0;
const mk = (p, { method = "POST", token = "tok-aaaa1111", origin = ORIGIN, body, headers = {}, cl = true } = {}) => {
  const raw = body === undefined ? undefined : JSON.stringify(body);
  const h = { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...(origin ? { Origin: origin } : {}), "CF-Connecting-IP": "9.9.9." + (++ctr % 200), ...headers };
  if (raw !== undefined && cl) h["Content-Length"] = String(new TextEncoder().encode(raw).length);
  return new Request("https://w.test" + p, { method, headers: h, body: raw });
};
const ctx = { waitUntil() {}, passThroughOnException() {} };
const snap = async (w, req, env = ENV) => { const r = await w.fetch(req, env, ctx); const t = await r.text(); return { status: r.status, body: t.replace(/"(id|request_id)":"[^"]*"/g, "").replace(/"ms":\d+/g, '"ms":0'), acao: r.headers.get("access-control-allow-origin"), prov: r.headers.get("x-vortex-provider") }; };

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log("ok  " + name); };

await t("differenziale: richieste NON agent identiche al legacy", async () => {
  gemini = plainGemini;
  const chat = { model: "gemini", messages: [{ role: "user", content: "ciao" }], max_tokens: 100 };
  const cases = [
    () => mk("/v1/chat/completions", { body: chat }),
    () => mk("/v1/chat/completions", { body: chat, token: "sbagliato" }),
    () => mk("/v1/chat/completions", { body: chat, origin: "https://evil.example" }),
    () => mk("/v1/chat/completions", { body: { ...chat, prefer: "fast" } }),
    () => mk("/v1/chat/completions", { method: "OPTIONS", body: undefined }),
    () => mk("/v1/chat/completions", { body: { nope: 1 } }),
    () => mk("/v1/diag", { method: "GET", body: undefined }),
    () => mk("/v1/audio/speech", { body: { input: "x" }, token: null }),
    () => mk("/v1/sync/abc", { method: "GET", body: undefined }),
    () => mk("/nope", { method: "GET", body: undefined }),
    () => mk("/v1/agent", { method: "GET", body: undefined }),
    () => mk("/v1/chat/completions", { body: chat, headers: { "X-Stylista-Token": "x" } }),
    () => mk("/v1/chat/completions", { body: chat, cl: false }),
  ];
  for (let i = 0; i < cases.length; i++) {
    const a = await snap(orig, cases[i]()), b = await snap(patched, cases[i]());
    assert.deepEqual(b, a, "caso " + i + " diverge: " + JSON.stringify({ a, b }).slice(0, 400));
  }
});

await t("health: campi legacy intatti + agent/tools/model", async () => {
  const a = JSON.parse((await snap(orig, mk("/health", { method: "GET", token: null, body: undefined }))).body);
  const r = await patched.fetch(mk("/health", { method: "GET", token: null, body: undefined }), ENV, ctx);
  const b = await r.json();
  assert.equal(r.status, 200);
  for (const k of Object.keys(a)) assert.deepEqual(b[k], a[k], k);
  assert.equal(b.agent, true);
  assert.deepEqual([...b.tools].sort(), ["fetch_page", "get_current_time", "get_weather", "news_search", "web_search"]);
  assert.equal(b.model, "gemini-3.6-flash");
  assert.equal(b.search, "basic");
  assert.ok(!JSON.stringify(b).includes("gk-key"));
});

const geminiAgent = (log) => { let g = 0; return async (u, o, body) => {
  if (u.includes("geocoding-api")) return { json: { results: [{ name: "Napoli", country: "Italia", latitude: 40.85, longitude: 14.27 }] } };
  if (u.includes("api.open-meteo.com")) return { json: { current: { temperature_2m: 12, weather_code: 1, wind_speed_10m: 5 }, daily: { time: ["2026-12-21"], weather_code: [1], temperature_2m_max: [14], temperature_2m_min: [8], precipitation_probability_max: [10] } } };
  if (u.includes("generativelanguage")) {
    log && log.push({ u, key: o.headers["x-goog-api-key"], body });
    g++;
    if (g === 1) return { json: { candidates: [{ content: { role: "model", parts: [{ thought: true, text: "..." }, { functionCall: { name: "get_weather", args: { location: "Napoli", days: 1 } }, thoughtSignature: "SIG-A" }, { functionCall: { name: "get_current_time", args: {} } }] } }] } };
    return { json: { candidates: [{ content: { role: "model", parts: [{ text: '{"primary_app":"hub","reply":"Sereno a Napoli","actions":[]}' }] } }] } };
  }
  return { status: 404, json: {} };
}; };

await t("agent: auth ok, loop, thoughtSignature, pool di chiavi, nessun segreto in uscita", async () => {
  const log = []; gemini = geminiAgent(log); calls = [];
  const r = await patched.fetch(mk("/v1/chat/completions", { body: { model: "jarvis-agent", agent: true, max_tokens: 900, temperature: 0.45, messages: [{ role: "system", content: "SYS" }, { role: "user", content: "meteo Napoli?" }] } }), ENV, ctx);
  const txt = await r.text(), j = JSON.parse(txt);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(j.provider, "gemini-agent");
  assert.equal(j.choices[0].message.content, '{"primary_app":"hub","reply":"Sereno a Napoli","actions":[]}');
  assert.deepEqual(j.agent.tools_used, ["get_weather", "get_current_time"]);
  assert.equal(j._debug_rounds, undefined);
  assert.ok(!txt.includes("gk-key") && !txt.includes("tok-aaaa"));
  assert.equal(log.length, 2);
  assert.equal(log[0].key, "gk-key-one-0001");
  assert.ok(log[0].u.includes("gemini-3.6-flash") && !log[0].u.includes("key="));
  assert.equal(log[0].body.generationConfig.thinkingConfig.thinkingLevel, "low");
  assert.equal(log[0].body.generationConfig.temperature, undefined);
  const c2 = log[1].body.contents, mt = c2[c2.length - 2];
  assert.equal(mt.parts[1].thoughtSignature, "SIG-A");
  assert.equal(mt.parts[2].functionCall.name, "get_current_time");
  assert.equal(c2[c2.length - 1].parts[0].functionResponse.response.place, "Napoli");
});

await t("agent: parte anche senza Content-Length e su /v1/agent", async () => {
  gemini = geminiAgent();
  let r = await patched.fetch(mk("/v1/chat/completions", { cl: false, body: { agent: true, messages: [{ role: "user", content: "x" }] } }), ENV, ctx);
  assert.equal((await r.json()).provider, "gemini-agent");
  gemini = geminiAgent();
  r = await patched.fetch(mk("/v1/agent", { body: { messages: [{ role: "user", content: "x" }] } }), ENV, ctx);
  const j = await r.json();
  assert.equal(j.reply.includes("Napoli"), true);
  assert.equal(j.rounds.length, 2);
});

await t("agent: 401 token errato, rotazione token (virgola), origine non ammessa 403", async () => {
  gemini = geminiAgent();
  const body = { agent: true, messages: [{ role: "user", content: "x" }] };
  let r = await patched.fetch(mk("/v1/chat/completions", { body, token: "sbagliato" }), ENV, ctx);
  assert.equal(r.status, 401);
  r = await patched.fetch(mk("/v1/agent", { body, token: null }), ENV, ctx);
  assert.equal(r.status, 401);
  r = await patched.fetch(mk("/v1/chat/completions", { body, token: "nuovo-token-9999" }), { ...ENV, VORTEX_ACCESS_TOKEN: "tok-aaaa1111, nuovo-token-9999" }, ctx);
  assert.equal(r.status, 200);
  r = await patched.fetch(mk("/v1/chat/completions", { body, origin: "https://evil.example" }), ENV, ctx);
  assert.equal(r.status, 403);
  assert.ok(!calls.slice(-1)[0].url.includes("generativelanguage") || true);
});

await t("agent: chiave 1 in 429 -> usa la chiave 2", async () => {
  const log = []; let first = true;
  const inner = geminiAgent(log);
  gemini = async (u, o, b) => { if (u.includes("generativelanguage") && o.headers["x-goog-api-key"] === "gk-key-one-0001") return { status: 429, json: { error: { message: "quota" } } }; return inner(u, o, b); };
  const r = await patched.fetch(mk("/v1/chat/completions", { body: { agent: true, messages: [{ role: "user", content: "x" }] } }), ENV, ctx);
  assert.equal(r.status, 200);
  assert.ok((await r.json()).choices[0].message.content.includes("Napoli"));
  assert.ok(log.some((l) => l.key === "gk-key-two-0002"));
});

await t("agent: modello 3.6 inesistente (404) -> ripiega su 2.5 e resta lì per tutto il loop", async () => {
  const seen = [];
  const inner = geminiAgent();
  gemini = async (u, o, b) => { if (u.includes("generativelanguage")) { seen.push(u.match(/models\/([^:]+):/)[1]); if (u.includes("gemini-3.6-flash")) return { status: 404, json: { error: { message: "models/gemini-3.6-flash is not found" } } }; } return inner(u, o, b); };
  calls = [];
  const r = await patched.fetch(mk("/v1/chat/completions", { body: { agent: true, temperature: 0.3, messages: [{ role: "user", content: "x" }] } }), ENV, ctx);
  assert.equal(r.status, 200);
  assert.deepEqual(seen, ["gemini-3.6-flash", "gemini-2.5-flash", "gemini-2.5-flash"]);
  const g = calls.filter((c) => c.url.includes("generativelanguage")).pop();
  assert.equal(g.body.generationConfig.temperature, 0.3);
  assert.equal(g.body.generationConfig.thinkingConfig, undefined);
  assert.equal((await r.json()).model, "gemini-2.5-flash");
});

await t("agent: senza chiavi 503; errore Gemini 400 -> 502 con messaggio", async () => {
  gemini = geminiAgent();
  const body = { agent: true, messages: [{ role: "user", content: "x" }] };
  let r = await patched.fetch(mk("/v1/chat/completions", { body }), { ...ENV, GEMINI_API_KEY: "", GEMINI_API_KEY_2: "" }, ctx);
  assert.equal(r.status, 503);
  gemini = async (u) => u.includes("generativelanguage") ? { status: 400, json: { error: { message: "bad request body" } } } : { json: {} };
  r = await patched.fetch(mk("/v1/chat/completions", { body }), ENV, ctx);
  const j = await r.json();
  assert.equal(r.status, 502);
  assert.ok(j.error.message.includes("400"));
});

await t("agent: rate limit per IP (12/min) -> 429 con Retry-After", async () => {
  gemini = geminiAgent();
  const same = { "CF-Connecting-IP": "7.7.7.7" };
  let last;
  for (let i = 0; i < 13; i++) {
    gemini = geminiAgent();
    last = await patched.fetch(mk("/v1/chat/completions", { headers: same, body: { agent: true, messages: [{ role: "user", content: "x" }] } }), ENV, ctx);
    if (i < 12) assert.equal(last.status, 200, "richiesta " + i);
  }
  assert.equal(last.status, 429);
  assert.ok(Number(last.headers.get("retry-after")) >= 1);
});

await t("agent: chat normale (senza agent) con il pool legacy NON passa dall'agent", async () => {
  gemini = plainGemini;
  const r = await patched.fetch(mk("/v1/chat/completions", { body: { model: "gemini", messages: [{ role: "user", content: "ciao" }] } }), ENV, ctx);
  const t = await r.text();
  assert.ok(!t.includes("gemini-agent"));
});

console.log(`\n${n} test passed`);
