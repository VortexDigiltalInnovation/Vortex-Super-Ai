/* Super AI Hub — Intelligent Hybrid Config (OpenJarvis + Cloudflare Worker)
   Priorità intelligente:
   1. OpenJarvis locale (se in esecuzione) → privacy, zero costo, bassa latenza
   2. Worker jarvis-agent (Gemini + tool server-side) → fallback potente e sempre disponibile
   3. Mock locale → ultima risorsa offline
*/
window.HUB_CONFIG = {
  appVersion: "3.3.0",
  appBuild: "v40",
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
    /* Memoria OpenJarvis (API ufficiale del server) */
    memoryStorePath: "/v1/memory/store",
    memorySearchPath: "/v1/memory/search",
    memoryStatsPath: "/v1/memory/stats",
    memorySync: true,                       // push automatico note/promemoria + ricerca in contesto
    preferredAgent: "orchestrator",
    timeoutMs: 12000,
    preferLocalFor: [
      /ragion\w*|spiega|analizza|confronta|sintesi|riassumi|piano|strategia|perché|come funziona/i,
      /codice|programma|debug|refactor|algoritmo|python|javascript/i,
      /memoria|ricorda|preferenze|contesto lungo/i
    ]
  },

  googleClientId: ""
};
