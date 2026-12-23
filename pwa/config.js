/* Super AI Hub — Intelligent Hybrid Config (OpenJarvis + Cloudflare Worker)
   Priorità intelligente:
   1. OpenJarvis locale (se in esecuzione) → privacy, zero costo, bassa latenza
   2. Worker jarvis-agent (Gemini + tool server-side) → fallback potente e sempre disponibile
   3. Mock locale → ultima risorsa offline
*/
window.HUB_CONFIG = {
  appVersion: "3.4.3",
  appBuild: "v46",

  /* --- Sentry (monitoraggio errori) ---
     1. Crea un progetto "Browser" su https://sentry.io
     2. Incolla il DSN qui sotto
     3. Lascia dsn vuoto per disattivare (nessuno script caricato) */
  sentry: {
    enabled: true,
    dsn: "", // es. "https://xxxx@o0.ingest.sentry.io/0"
    environment: "production", // "production" | "staging" | "development"
    tracesSampleRate: 0.1,    // performance tracing (0–1); 0 = solo errori
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    sendDefaultPii: false
  },

  /* --- Cloudflare Worker (sempre disponibile) --- */
  workerUrl: "https://bitter-lab-755f.vortexdigitalinnovation.workers.dev",
  workerToken: "86?!MFMGBN.43",
  model: "auto", /* "auto" | "jarvis-agent" | "gemini" | "local-openjarvis" */

  /* --- OpenJarvis locale (opzionale ma prioritario) --- */
  openJarvis: {
    enabled: true,
    baseUrl: "http://localhost:8000",
    healthPath: "/health",
    modelsPath: "/v1/models",
    chatPath: "/v1/chat/completions",
    memoryStorePath: "/v1/memory/store",
    memorySearchPath: "/v1/memory/search",
    memoryStatsPath: "/v1/memory/stats",
    memorySync: true,
    preferredAgent: "orchestrator",
    timeoutMs: 12000,
    preferLocalFor: [
      /ragion\w*|spiega|analizza|confronta|sintesi|riassumi|piano|strategia|perché|come funziona/i,
      /codice|programma|debug|refactor|algoritmo|python|javascript/i,
      /memoria|ricorda|preferenze|contesto lungo/i
    ]
  },

  googleClientId: "331743161733-6s5fg1d8obd4piosef9gnu3aei1l769n.apps.googleusercontent.com"
};
