# worker/ — le due modifiche a bitter-lab-755f

- `agent.js` — nuovo modulo. Va aggiunto al worker accanto a `main.js`, `groq.js`, `stylista.js`, `vortex.js`.
- `main.js` — `main.js` di produzione con la patch (1 import + 2 righe in `handleGroqAware`). Diff rispetto all'originale: 5 righe aggiunte, nessuna tolta.

Questi due file sono già in produzione (versione 48). Se modifichi il worker dalla dashboard o con wrangler, riparti dai file che sono in produzione
e conserva `agent.js` e le righe di `main.js` che contengono `maybeAgent` e `augmentHealth`.

Endpoint: `POST /v1/agent`, `POST /v1/chat/completions` con `agent:true` o `model:"jarvis-agent"`, `GET /health` (con `agent`, `tools`, `model`, `search`).
Aggiungi `"debug": true` al corpo per avere anche `_debug_rounds` (argomenti e risultati dei tool).


## Agent v1.1
Tool aggiuntivi: `news_search`, `fetch_page`. Consigliato `SERPER_API_KEY` per notizie reali.
