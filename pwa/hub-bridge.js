/* hub-bridge.js v2 — ponte tra le app e il Super AI Hub (Jarvis).
   Va copiato in ogni app (stessa origine github.io) e incluso con <script src="hub-bridge.js"></script>.

   Uso, dopo che l'app è pronta:
     HubBridge.register("bio", {
       version: "4.1.4",                                                  // versione dell'app (facoltativa)
       snapshot: () => ({ aderenza: "12/21" }),                           // riepilogo SOLO LETTURA, piccolo (max 8 KB)
       actions: {                                                         // azioni che Jarvis può richiedere
         open_plan: (p) => apriPiano(p),                                  // p = parametri ripuliti; restituire false = "non sono pronta, riprova"
       },
     });

   Novità v2: il riepilogo si aggiorna da solo (con un attimo di ritardo) quando l'app salva dati, senza aspettare 30 s;
   l'elenco delle azioni è pubblicato in hub:<app>:manifest; l'esito dell'ultima azione in hub:<app>:last_action;
   le azioni da link vengono rieseguite finché l'app non è pronta e sopravvivono a un ricaricamento della pagina; parametri ripuliti (testo max 200 caratteri, 2 livelli);
   si eseguono solo azioni registrate (niente nomi come "constructor"); riepilogo scartato se supera 8 KB.

   Regole di sicurezza: le azioni da link devono solo aprire schermate o precompilare campi.
   Salvare, modificare o cancellare dati va sempre confermato dall'utente dentro l'app. */
(function () {
  "use strict";
  if (window.HubBridge && window.HubBridge.v >= 2) return;
  var NS = "hub:", MAX_SNAP = 8000, HEARTBEAT = 60000, DEBOUNCE = 2000, RETRIES = 8, RETRY_MS = 500;
  var has = Object.prototype.hasOwnProperty;
  function clean(v, d) {
    d = d || 0;
    var t = typeof v;
    if (v == null) return null;
    if (t === "string") return v.slice(0, 200);
    if (t === "boolean") return v;
    if (t === "number") return isFinite(v) ? v : null;
    if (d >= 2) return null;
    if (Array.isArray(v)) return v.slice(0, 20).map(function (x) { return clean(x, d + 1); });
    if (t === "object") {
      var o = {};
      Object.keys(v).slice(0, 20).forEach(function (k) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") return;
        o[k.slice(0, 40)] = clean(v[k], d + 1);
      });
      return o;
    }
    return null;
  }
  function put(key, obj) { try { localStorage.setItem(NS + HB.app + ":" + key, JSON.stringify(obj)); } catch (e) {} }
  var HB = (window.HubBridge = {
    v: 2, app: null, appVersion: null, handlers: {}, snap: null, _last: "", _lastT: 0, _timer: 0, _hooked: false,
    register: function (app, opts) {
      opts = opts || {};
      HB.app = app; HB.appVersion = opts.version || null;
      HB.handlers = opts.actions || {}; HB.snap = opts.snapshot || null;
      put("manifest", { v: 2, t: Date.now(), app: app, appVersion: HB.appVersion, actions: Object.keys(HB.handlers) });
      HB.publish(true);
      HB.hook();
      document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") HB.publish(true); });
      window.addEventListener("pagehide", function () { HB.publish(true); });
      setInterval(function () { HB.publish(false); }, 15000);
      HB.runFromURL();
    },
    publish: function (force) {
      try {
        if (!HB.app || typeof HB.snap !== "function") return;
        var data = HB.snap(), s = JSON.stringify(data), now = Date.now();
        if (s.length > MAX_SNAP) { console.warn("[hub-bridge] riepilogo troppo grande (" + s.length + " B): non pubblicato"); return; }
        if (!force && s === HB._last && now - HB._lastT < HEARTBEAT) return;
        HB._last = s; HB._lastT = now;
        put("snapshot", { v: 2, t: now, app: HB.app, appVersion: HB.appVersion, data: data });
      } catch (e) {}
    },
    touch: function () { clearTimeout(HB._timer); HB._timer = setTimeout(function () { HB.publish(false); }, DEBOUNCE); },
    hook: function () {
      if (HB._hooked) return; HB._hooked = true;
      try {
        var P = Storage.prototype, setI = P.setItem, remI = P.removeItem;
        P.setItem = function (k) { var r = setI.apply(this, arguments); if (this === window.localStorage && String(k).indexOf(NS) !== 0) HB.touch(); return r; };
        P.removeItem = function (k) { var r = remI.apply(this, arguments); if (this === window.localStorage && String(k).indexOf(NS) !== 0) HB.touch(); return r; };
      } catch (e) {}
    },
    report: function (a, p, ok, err) {
      put("last_action", { t: Date.now(), action: a, params: p, ok: !!ok, error: err || null });
      try { window.dispatchEvent(new CustomEvent("hub:action", { detail: { action: a, params: p, ok: !!ok, error: err || null } })); } catch (e) {}
      if (!ok) console.warn("[hub-bridge]", a, err);
    },
    dispatch: function (a, p, done) {
      var n = 0, fin = function () { if (typeof done === "function") { try { done(); } catch (e) {} } };
      (function attempt() {
        var h = has.call(HB.handlers, a) ? HB.handlers[a] : null;
        if (typeof h !== "function") { HB.report(a, p, false, "azione sconosciuta"); return fin(); }
        var res;
        try { res = h(p); }
        catch (e) { if (++n < RETRIES) return setTimeout(attempt, RETRY_MS); HB.report(a, p, false, String((e && e.message) || e)); return fin(); }
        if (res === false) { if (++n < RETRIES) return setTimeout(attempt, RETRY_MS); HB.report(a, p, false, "app non pronta"); return fin(); }
        HB.report(a, p, true); fin();
      })();
    },
    runFromURL: function () {
      var q = new URLSearchParams(location.search), a = q.get("hub_action");
      if (!a) return;
      var raw = q.get("hub_params") || "{}", p = {};
      if (raw.length <= 2000) { try { p = clean(JSON.parse(raw)) || {}; } catch (e) {} }
      // i parametri si tolgono dall'URL solo a azione conclusa: se l'app si ricarica prima (es. il service worker prende il controllo), l'azione riparte
      var strip = function () {
        try {
          var u = new URL(location.href);
          u.searchParams.delete("hub_action"); u.searchParams.delete("hub_params");
          history.replaceState(null, "", u.pathname + u.search + u.hash);
        } catch (e) {}
      };
      var run = function () { HB.dispatch(a, p, strip); };
      if (document.readyState === "complete") setTimeout(run, 300);
      else window.addEventListener("load", function () { setTimeout(run, 300); });
    }
  });
})();
