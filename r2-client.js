/* Backup della memoria di Jarvis sul Worker jarvis-google (database D1, cifrato).
   Il nome "R2" resta solo per compatibilità con i comandi esistenti. Non salva mai token o password. */
(function () {
  const KEYS = ["hub:memory:v1", "hub:memory:facts:v1", "hub:memory:pending:v1", "hub:persona", "hub:routines:v1", "hub:rules:v1", "hub:custom_cmds:v1", "hub:sched:v1"];
  async function call(path, body) {
    const base = String((window.HUB_CONFIG || {}).googleWorkerUrl || "").replace(/\/+$/, "");
    const token = (document.getElementById("g-token")?.value || "").trim();
    if (!base) throw new Error("googleWorkerUrl mancante in config.js");
    if (!token) throw new Error("Inserisci il Token Google in Setup");
    const r = await fetch(base + path, {
      method: body ? "POST" : "GET",
      headers: Object.assign({ Authorization: "Bearer " + token }, body ? { "Content-Type": "application/json" } : {}),
      body: body ? JSON.stringify(body) : undefined
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error === "unauthorized" ? "Token Google errato" : j.error || "HTTP " + r.status);
    return j;
  }
  window.JarvisR2 = {
    saveBrain(brain) {
      const store = {};
      KEYS.forEach((k) => { const v = localStorage.getItem(k); if (v !== null) store[k] = v; });
      return call("/backup", Object.assign({}, brain, { store }));
    },
    async loadBrain() {
      const j = await call("/backup");
      const store = (j.brain && j.brain.store) || {};
      KEYS.forEach((k) => { if (typeof store[k] === "string") localStorage.setItem(k, store[k]); });
      return j;
    },
    list: () => call("/backup/list")
  };
})();
