/* Super AI Hub — Config pensata per profili AI GRATUITI
   Priorità (zero costo):
   1. Logica locale (briefing, HA, Android, regex) — sempre gratis
   2. Worker jarvis-agent se usi Gemini/Groq free sul Worker
   3. OpenJarvis locale (se lo hai in esecuzione)
   4. AI opzionale OpenAI-compatible free (Groq / Gemini)
   5. Mock locale se tutto offline
*/
window.HUB_CONFIG = {
  appVersion: "3.9.0",
  appBuild: "v90",

  freeTierOnly: true,

  sentry: {
    enabled: false,
    dsn: "",
    environment: "production",
    tracesSampleRate: 0,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    sendDefaultPii: false
  },

  workerUrl: "https://bitter-lab-755f.vortexdigitalinnovation.workers.dev",
  workerToken: "", // NON inserire: config.js è pubblico. Il token si digita in Setup.
  googleWorkerUrl: "https://jarvis-google.vortexdigitalinnovation.workers.dev",

  model: "auto",
  chatTimeoutMs: 20000,
  preferLocalBrain: true,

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
    timeoutMs: 10000,
    preferLocalFor: [
      /ragion\w*|spiega|analizza|confronta|sintesi|riassumi|piano|strategia|perché|come funziona/i,
      /codice|programma|debug|refactor|algoritmo|python|javascript/i,
      /memoria|ricorda|preferenze|contesto lungo/i
    ]
  },

  freeAiPresets: {
    groq: {
      label: "Groq (free tier)",
      ai_base: "https://api.groq.com/openai/v1",
      ai_model: "llama-3.1-8b-instant",
      note: "Chiave gratis su console.groq.com"
    },
    gemini_openai: {
      label: "Gemini (OpenAI-compatible, free AI Studio)",
      ai_base: "https://generativelanguage.googleapis.com/v1beta/openai",
      ai_model: "gemini-3.8-flash",
      note: "API key da aistudio.google.com — limiti giornalieri"
    }
  },

  googleClientId: "331743161733-6s5fg1d8obd4piosef9gnu3aei1l769n.apps.googleusercontent.com"
};
