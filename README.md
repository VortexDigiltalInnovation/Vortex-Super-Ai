# Super AI Hub — PWA 2.14-agent + Jarvis Agent nel worker esistente

```
pwa/      la PWA (si pubblica come prima, su GitHub Pages)
worker/   le due modifiche al worker bitter-lab-755f: agent.js (nuovo) e main.js (patchato)
tests/    test del worker (Gemini simulato) e della PWA (browser)
```

## Architettura

Non c'è un worker separato. L'agent è un modulo (`agent.js`) del worker `bitter-lab-755f`, lo stesso di Vortex Study,
Neura e Stylista. Riusa quello che il worker ha già: `VORTEX_ACCESS_TOKEN` (con rotazione), `ALLOWED_ORIGIN`, il rate limit,
le chiavi Gemini (`GEMINI_API_KEY`, `_2`..`_5`, `GEMINI_API_KEYS`). Nessun segreto nuovo.

La PWA chiama `POST {workerUrl}/v1/chat/completions` con `model:"jarvis-agent"`. Il worker esegue il loop Gemini + tool
(meteo di qualsiasi città, ricerca web, orario) e restituisce la risposta finale, che la PWA interpreta come JSON
`{primary_app, reply, actions, handoff}`. Calendario Google, memoria, snapshot e azioni sulle app restano lato PWA.

## Cosa è stato fatto sul worker (versione 48, in produzione dal 21/12/2026)

- nuovo modulo `agent.js`; in `main.js` due righe in `handleGroqAware` e un import (diff di 5 righe in tutto)
- si attiva solo per `POST /v1/agent` e per chat con `agent:true` o `model:"jarvis-agent"`; tutto il resto passa dal codice di prima
- `GET /health` aggiunge `agent`, `tools`, `model`, `search` (i campi di prima restano)
- `vortex.js`, `groq.js`, `stylista.js`: invariati byte per byte; i 13 binding (D1, KV, AI, secret) conservati
- **rollback**: è la versione `1c777513-27ff-4eca-bc08-bff4dc983c34` (dashboard Cloudflare, Workers, bitter-lab-755f, Deployments), oppure API: POST deployments con quella versione al 100%

## Variabili facoltative del worker

| Variabile | Effetto |
|-----------|---------|
| `SERPER_API_KEY` | ricerca web vera (serper.dev). Senza, `web_search` usa Wikipedia + DuckDuckGo e **non copre le notizie recenti** |
| `AGENT_MODEL` | default `gemini-3.6-flash` |
| `AGENT_FALLBACK_MODEL` | default `gemini-2.5-flash`, usato se il primo risponde 404 |
| `AGENT_THINKING` | default `low` (solo modelli Gemini 3+) |
| `AGENT_RATE_PER_MIN` | richieste/minuto per IP all'agent, default 12 (per isolate, indicativo come l'esistente) |

## Dettagli Gemini che contano

- Con Gemini 3+ le `thoughtSignature` dei function call vanno rimandate intatte, altrimenti 400: `agent.js` conserva le parti del modello così come arrivano.
- `temperature` non viene inviata ai modelli 3+ (Google raccomanda il default 1.0); il thinking è limitato e `maxOutputTokens` ha 1024 token di margine.
- Il modello resta lo stesso per tutta la richiesta (le firme sono legate al modello); le chiavi invece ruotano su 429/403.
- `gemini-2.0-flash` ha come data di spegnimento il 1 giugno 2026 secondo Google: non usarlo.

## Sulla PWA (2.14-agent)

- `config.js`: `model: "jarvis-agent"` (prima `gemini`: i tool non venivano mai usati)
- all'avvio legge `/health`: "Agent attivo · N tool" oppure "Worker attivo (senza tool)"; con un worker senza tool "Jarvis Agent" ripiega su Gemini
- i tool usati compaiono in "Sorgente" e nel trace
- il prompt dice a Jarvis che i risultati dei tool sono dati non fidati e che il meteo vale per qualsiasi città
- Service Worker v27: svuota la cache vecchia

## Sicurezza

- Il token in `pwa/config.js` è pubblico se il repo della PWA è pubblico: chiunque lo legga può consumare la quota Gemini. Il rate limit e `ALLOWED_ORIGIN` aiutano ma non bastano contro `curl`. Metti un tetto di spesa/quota sulla chiave Google e ruota il token (`VORTEX_ACCESS_TOKEN` accetta due token separati da virgola per farlo senza interruzioni).
- I risultati dei tool sono trattati come dati non fidati (prompt injection): il prompt lo ricorda, ma è una mitigazione. Le azioni sulle app restano a sola apertura o precompilazione.

## Test

`tests/merged.test.mjs` esegue 10 controlli con Gemini simulato sul worker completo (moduli di produzione + agent.js + main.js patchato):
differenziale su 13 richieste non-agent (identiche al worker originale), health, loop con thoughtSignature, pool di chiavi,
fallback di modello, token ruotato, origine, rate limit, errori. Servono le copie dei 4 moduli originali in una cartella
(`groq.js`, `stylista.js`, `vortex.js`, `main.orig.js`) accanto a `agent.js` e `main.js`.

`tests/pwa.test.js` apre la PWA in Chromium con un worker simulato (nuovo e legacy).

## Non verificato

Non ho potuto chiamare Gemini, Open-Meteo, Wikipedia o Serper veri, né fare una richiesta autenticata al worker (il token è un
segreto che non posso leggere). Il primo giro reale è il collaudo: apri la PWA, premi **Test** (deve comparire "Agent OK"),
poi chiedi "Che tempo fa a Napoli?".
