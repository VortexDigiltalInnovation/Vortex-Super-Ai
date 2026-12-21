import vortex, { matchToken } from './vortex.js';
import stylista from './stylista.js';
import { hasGroq, groqChat, groqDiag, transcribe, speak, corsHeaders, originOk, isOpen } from './groq.js';
import { maybeAgent, augmentHealth } from './agent.js';

const isStylista = request => {
  if (request.headers.get('X-Stylista-Token') !== null) return true;
  if (request.method === 'OPTIONS') return /x-stylista/i.test(request.headers.get('Access-Control-Request-Headers') || '');
  return false;
};
// Vortex: /v1/diag interroga i provider uno dopo l'altro; un provider bloccato poteva tenere la richiesta per minuti e il telefono vedeva "server non raggiungibile".
// Ora la diagnostica ha un tempo massimo complessivo di 20 s (i provider lenti risultano in timeout) e ogni errore imprevisto risponde con le intestazioni CORS.
const DIAG_MAX_MS = 20000;
const norm = s => { try { return new URL(String(s).trim()).origin.toLowerCase(); } catch (e) { return String(s).trim().replace(/\/+$/, '').toLowerCase(); } };
function errorCors(request, env) {
  const origin = request.headers.get('Origin') || '';
  const list = String(env.ALLOWED_ORIGIN || '*').split(',').map(norm).filter(Boolean);
  const ok = list.includes('*') || list.includes(norm(origin));
  return { 'Access-Control-Allow-Origin': list.includes('*') ? '*' : (ok ? origin : 'null'), 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,Authorization', 'Vary': 'Origin' };
}

// ---------- Groq (19.0) ----------
// Tre novita' per Vortex Study e Neura, tutte con lo stesso token Bearer (VORTEX_ACCESS_TOKEN):
//  1) POST /v1/chat/completions con "prefer":"fast" -> prima Groq (risposte in frazioni di secondo), poi la catena di sempre.
//  2) Rete di sicurezza: se la catena di sempre fallisce (502/503/504/422), si prova Groq (anche con immagini) prima di arrendersi.
//  3) POST /v1/audio/transcriptions (Whisper) e POST /v1/audio/speech (Orpheus); GET /v1/diag mostra anche Groq.
// Qualunque errore imprevisto nel codice Groq riporta alla strada di prima: il comportamento esistente non puo' peggiorare.
const AUDIO_PATHS = new Set(['/v1/audio/transcriptions', '/v1/audio/speech']);
const FALLBACK_STATUS = new Set([422, 502, 503, 504]);
const numOr = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
const hasImages = msgs => msgs.some(m => Array.isArray(m && m.content) && m.content.some(p => p && p.type === 'image_url'));
const chatReply = (out, request, env) => Response.json(
  { choices: [{ message: { role: 'assistant', content: out.text } }], provider: 'groq', model: out.model },
  { status: 200, headers: { ...corsHeaders(request, env), 'X-Vortex-Provider': 'groq', 'X-Request-Id': crypto.randomUUID().slice(0, 8) } });

async function groqChatFor(body, env, fast) {
  const msgs = Array.isArray(body.messages) ? body.messages.filter(m => m && typeof m === 'object') : [];
  if (!msgs.length || msgs.length > 200) return null;
  const images = hasImages(msgs);
  const out = await groqChat(env, {
    messages: msgs, temperature: body.temperature, json: !!(body.response_format && body.response_format.type === 'json_object'),
    maxTokens: Math.min(fast ? 4096 : 16384, numOr(body.max_tokens, 4096)), images, profile: fast ? 'fast' : 'smart',
    timeoutMs: fast ? 20000 : 45000, deadline: Date.now() + (fast ? 25000 : 50000)
  });
  return out;
}

async function handleGroqAware(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;

  // Jarvis Agent (agent.js): solo POST /v1/agent o chat con agent:true / model:"jarvis-agent"; per tutto il resto restituisce null
  if ((path === '/v1/agent' || path === '/v1/chat/completions') && originOk(request, env)) { const ag = await maybeAgent(request, env); if (ag) return ag; }
  if (path === '/health' && request.method === 'GET') return augmentHealth(await vortex.fetch(request, env, ctx), env);

  if (AUDIO_PATHS.has(path)) {
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return Response.json({ error: { message: 'Metodo non consentito' } }, { status: 405, headers: cors });
    if (!originOk(request, env)) return Response.json({ error: { message: 'Origine non autorizzata' } }, { status: 403, headers: cors });
    if ((await matchToken(request.headers.get('Authorization'), env)) < 0) return Response.json({ error: { message: 'Accesso non autorizzato' } }, { status: 401, headers: cors });
    if (Number(request.headers.get('Content-Length') || 0) > 14 * 1024 * 1024) return Response.json({ error: { message: 'Richiesta troppo grande' } }, { status: 413, headers: cors });
    return path === '/v1/audio/speech' ? speak(request, env, cors) : transcribe(request, env, cors);
  }

  if (path === '/v1/chat/completions' && request.method === 'POST' && hasGroq(env) && originOk(request, env)) {
    const authed = (await matchToken(request.headers.get('Authorization'), env)) >= 0;
    if (authed) {
      const original = request.clone();
      let body = null;
      try { body = JSON.parse(await request.text()); } catch (e) { body = null; }
      if (body && typeof body === 'object') {
        const fast = body.prefer === 'fast' && !hasImages(Array.isArray(body.messages) ? body.messages : []);
        if (fast) {
          try { const out = await groqChatFor(body, env, true); if (out) return chatReply(out, request, env); } catch (e) { /* Groq non risponde: strada di sempre */ }
        }
        const res = await vortex.fetch(original, env, ctx);
        if (!FALLBACK_STATUS.has(res.status) || fast) return res;
        try { const out = await groqChatFor(body, env, false); if (out) return chatReply(out, request, env); } catch (e) { /* si restituisce l'errore originale */ }
        return res;
      }
      return vortex.fetch(original, env, ctx);
    }
  }

  if (path === '/v1/diag' && request.method === 'GET') {
    const res = await vortex.fetch(request, env, ctx);
    if (!res.ok) return res;
    try {
      const j = await res.json();
      const row = await groqDiag(env, url.searchParams.get('ping') !== '0');
      if (Array.isArray(j.providers)) { j.providers.push(row); if (row.configured && Array.isArray(j.order) && !j.order.includes('groq')) j.order.push('groq'); }
      const h = new Headers(res.headers); h.delete('content-length');
      return Response.json(j, { status: 200, headers: h });
    } catch (e) { return res; }
  }
  return null;
}

export default {
  async fetch(request, env, ctx) {
    if (isStylista(request)) return stylista.fetch(request, { ...env, ALLOWED_ORIGIN: env.STYLISTA_ORIGIN || '' }, ctx);
    try {
      let special = null;
      try { special = await handleGroqAware(request, env, ctx); } catch (e) { special = null; }
      if (special) return special;
      const url = new URL(request.url);
      const e2 = (url.pathname === '/v1/diag' && request.method === 'GET') ? env : env;
      return await vortex.fetch(request, e2, ctx);
    } catch (e) {
      return Response.json({ error: { message: 'Errore interno del server' } }, { status: 500, headers: errorCors(request, env) });
    }
  }
};
