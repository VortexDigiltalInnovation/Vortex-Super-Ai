/* Super AI Hub — configurazione del Worker (come nelle altre app).
   Incolla il token tra le virgolette di workerToken: l'app userà il Worker in automatico. */
window.HUB_CONFIG = {
  workerUrl: "https://bitter-lab-755f.vortexdigitalinnovation.workers.dev",
  workerToken: "86?!MFMGBN.43",
  model: "jarvis-agent", /* "jarvis-agent" = tool server-side (meteo di qualsiasi città, ricerca web, orario) */
  googleClientId: "" /* Client ID OAuth di Google (facoltativo: si può inserire anche da Setup) */
};
