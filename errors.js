// Registro errori locale: resta sul dispositivo, si legge in Setup.
(function () {
  const KEY = "hub:errors";
  const load = () => { try { const l = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(l) ? l : []; } catch (e) { return []; } };
  // toglie eventuali token e chiavi prima di salvare
  const clean = (s) => String(s).replace(/(Bearer\s+|[?&](?:key|token|access_token)=)[^\s&"']+/gi, "$1***").slice(0, 300);
  function add(where, msg) {
    try {
      const list = load(), text = clean(where + ": " + msg), last = list[list.length - 1];
      if (last && last.text === text) { last.n = (last.n || 1) + 1; last.t = Date.now(); }
      else list.push({ t: Date.now(), text });
      localStorage.setItem(KEY, JSON.stringify(list.slice(-50)));
      render();
    } catch (e) {}
  }
  function format() {
    return load().slice().reverse().map((x) => new Date(x.t).toLocaleString("it-IT") + " · " + x.text + (x.n ? " (x" + x.n + ")" : "")).join("\n");
  }
  function render() {
    const box = document.getElementById("err-log");
    if (box) box.textContent = format() || "Nessun errore registrato.";
  }
  window.JarvisErrors = { add, format, clear() { try { localStorage.removeItem(KEY); } catch (e) {} render(); } };
  window.addEventListener("error", (e) => add("app", e.message + (e.lineno ? " (riga " + e.lineno + ")" : "")));
  window.addEventListener("unhandledrejection", (e) => add("promise", (e.reason && e.reason.message) || e.reason));
  const original = console.error.bind(console);
  console.error = (...a) => { add("console", a.map((x) => (x && x.message) || x).join(" ")); original(...a); };
  document.addEventListener("DOMContentLoaded", () => {
    render();
    document.getElementById("err-clear")?.addEventListener("click", () => window.JarvisErrors.clear());
    document.getElementById("err-copy")?.addEventListener("click", (ev) => {
      navigator.clipboard?.writeText(format()).then(() => { ev.target.textContent = "Copiato"; }).catch(() => { ev.target.textContent = "Copia non riuscita"; });
    });
  });
})();
