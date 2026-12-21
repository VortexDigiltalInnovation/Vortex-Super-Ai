/* hub-bridge.js v3 — ponte tra le app e il Super AI Hub (Jarvis).
   Copia questo file in ogni app (stessa origine) e includilo con:
     <script src="hub-bridge.js"></script>

   Uso:
     HubBridge.register("bio", {
       version: "4.2.0",
       snapshot: () => ({ aderenza: "12/21", energia: 7 }),
       actions: {
         open_plan: (p) => apriPiano(p),
         // Azioni che modificano dati: restituire { needsConfirm: true } oppure
         // gestire la conferma dentro l'app. Jarvis non forza mai scritture silenziose.
         log_checkin: (p) => precompilaCheckin(p),
       },
       // v3: capacità dichiarate (opzionale)
       capabilities: ["read_snapshot", "open_screens", "prefill"]
     });

   Novità v3:
   - capability flags nel manifest (read_snapshot, open_screens, prefill, write_with_confirm)
   - postMessage verso il parent/opener (hub può ascoltare hub:bridge)
   - last_action arricchita (duration_ms, result summary)
   - queue azioni se l'app non è ancora registrata (oltre al retry URL)
   - heartbeat più leggero + touch immediato su snapshot()
   - API: HubBridge.listActions(), HubBridge.getManifest(), HubBridge.ping()

   Sicurezza: da URL/link solo aperture e precompilazioni.
   Scrivere/cancellare dati richiede sempre conferma utente nell'app. */
(function () {
  "use strict";
  if (window.HubBridge && window.HubBridge.v >= 3) return;
  var NS = "hub:", MAX_SNAP = 8000, HEARTBEAT = 60000, DEBOUNCE = 1500, RETRIES = 10, RETRY_MS = 400;
  var has = Object.prototype.hasOwnProperty;
  var pendingQueue = [];

  function clean(v, d) {
    d = d || 0;
    var t = typeof v;
    if (v == null) return null;
    if (t === "string") return v.slice(0, 240);
    if (t === "boolean") return v;
    if (t === "number") return isFinite(v) ? v : null;
    if (d >= 2) return null;
    if (Array.isArray(v)) return v.slice(0, 24).map(function (x) { return clean(x, d + 1); });
    if (t === "object") {
      var o = {};
      Object.keys(v).slice(0, 24).forEach(function (k) {
        if (k === "__proto__" || k === "constructor" || k === "prototype") return;
        o[k.slice(0, 48)] = clean(v[k], d + 1);
      });
      return o;
    }
    return null;
  }

  function put(key, obj) {
    try { localStorage.setItem(NS + HB.app + ":" + key, JSON.stringify(obj)); } catch (e) {}
  }

  function emit(name, detail) {
    try { window.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch (e) {}
    try {
      var msg = { source: "hub-bridge", event: name, app: HB.app, detail: detail || {} };
      if (window.parent && window.parent !== window) window.parent.postMessage(msg, "*");
      if (window.opener && !window.opener.closed) window.opener.postMessage(msg, "*");
    } catch (e) {}
  }

  var HB = (window.HubBridge = {
    v: 3,
    app: null,
    appVersion: null,
    handlers: {},
    capabilities: [],
    _hooked: false,
    _timer: null,

    register: function (app, opts) {
      opts = opts || {};
      HB.app = String(app || "").slice(0, 32);
      HB.appVersion = opts.version ? String(opts.version).slice(0, 32) : null;
      HB.handlers = opts.actions || {};
      HB.capabilities = Array.isArray(opts.capabilities) ? opts.capabilities.slice(0, 12) : [];
      if (typeof opts.snapshot === "function") HB.snapshotFn = opts.snapshot;
      HB.publishManifest();
      HB.touch();
      HB.hookStorage();
      HB.runFromURL();
      HB.flushQueue();
      if (HB._timer) clearInterval(HB._timer);
      HB._timer = setInterval(function () { HB.touch(); }, HEARTBEAT);
      emit("hub:registered", { app: HB.app, version: HB.appVersion, actions: Object.keys(HB.handlers) });
      return HB;
    },

    snapshotFn: null,

    publishManifest: function () {
      if (!HB.app) return;
      var actions = Object.keys(HB.handlers).filter(function (k) {
        return k && k !== "constructor" && typeof HB.handlers[k] === "function";
      });
      put("manifest", {
        t: Date.now(),
        app: HB.app,
        appVersion: HB.appVersion,
        actions: actions,
        capabilities: HB.capabilities,
        bridge: 3
      });
    },

    touch: function () {
      if (!HB.app) return;
      var data = null;
      try {
        if (typeof HB.snapshotFn === "function") data = clean(HB.snapshotFn());
      } catch (e) { data = null; }
      if (data) {
        var raw = JSON.stringify(data);
        if (raw.length > MAX_SNAP) data = { _truncated: true, size: raw.length };
      }
      put("snapshot", { t: Date.now(), data: data });
      emit("hub:snapshot", { app: HB.app, data: data });
    },

    debounceTouch: function () {
      if (HB._deb) clearTimeout(HB._deb);
      HB._deb = setTimeout(function () { HB.touch(); }, DEBOUNCE);
    },

    hookStorage: function () {
      if (HB._hooked) return;
      HB._hooked = true;
      try {
        var P = Storage.prototype, setI = P.setItem, remI = P.removeItem;
        P.setItem = function (k) {
          var r = setI.apply(this, arguments);
          if (this === window.localStorage && String(k).indexOf(NS) !== 0) HB.debounceTouch();
          return r;
        };
        P.removeItem = function (k) {
          var r = remI.apply(this, arguments);
          if (this === window.localStorage && String(k).indexOf(NS) !== 0) HB.debounceTouch();
          return r;
        };
      } catch (e) {}
    },

    report: function (a, p, ok, err, extra) {
      var rec = {
        t: Date.now(),
        action: a,
        params: p,
        ok: !!ok,
        error: err || null
      };
      if (extra && typeof extra === "object") {
        if (extra.duration_ms != null) rec.duration_ms = extra.duration_ms;
        if (extra.result != null) rec.result = clean(extra.result);
      }
      put("last_action", rec);
      emit("hub:action", rec);
      if (!ok) console.warn("[hub-bridge]", a, err);
    },

    dispatch: function (a, p, done) {
      var n = 0;
      var t0 = Date.now();
      var fin = function () { if (typeof done === "function") { try { done(); } catch (e) {} } };
      (function attempt() {
        var h = has.call(HB.handlers, a) ? HB.handlers[a] : null;
        if (typeof h !== "function") {
          if (!HB.app && pendingQueue.length < 20) {
            pendingQueue.push({ a: a, p: p, done: done });
            return;
          }
          HB.report(a, p, false, "azione sconosciuta");
          return fin();
        }
        var res;
        try { res = h(p); }
        catch (e) {
          if (++n < RETRIES) return setTimeout(attempt, RETRY_MS);
          HB.report(a, p, false, String((e && e.message) || e), { duration_ms: Date.now() - t0 });
          return fin();
        }
        // Promise support
        if (res && typeof res.then === "function") {
          res.then(function (r) {
            if (r === false) {
              if (++n < RETRIES) return setTimeout(attempt, RETRY_MS);
              HB.report(a, p, false, "app non pronta", { duration_ms: Date.now() - t0 });
              return fin();
            }
            HB.report(a, p, true, null, { duration_ms: Date.now() - t0, result: r && r !== true ? r : null });
            fin();
          }).catch(function (e) {
            if (++n < RETRIES) return setTimeout(attempt, RETRY_MS);
            HB.report(a, p, false, String((e && e.message) || e), { duration_ms: Date.now() - t0 });
            fin();
          });
          return;
        }
        if (res === false) {
          if (++n < RETRIES) return setTimeout(attempt, RETRY_MS);
          HB.report(a, p, false, "app non pronta", { duration_ms: Date.now() - t0 });
          return fin();
        }
        HB.report(a, p, true, null, { duration_ms: Date.now() - t0, result: res && res !== true ? res : null });
        fin();
      })();
    },

    flushQueue: function () {
      if (!pendingQueue.length) return;
      var q = pendingQueue.slice();
      pendingQueue = [];
      q.forEach(function (item) { HB.dispatch(item.a, item.p, item.done); });
    },

    runFromURL: function () {
      var q = new URLSearchParams(location.search), a = q.get("hub_action");
      if (!a) return;
      var raw = q.get("hub_params") || "{}", p = {};
      if (raw.length <= 3000) { try { p = clean(JSON.parse(raw)) || {}; } catch (e) {} }
      var strip = function () {
        try {
          var u = new URL(location.href);
          u.searchParams.delete("hub_action");
          u.searchParams.delete("hub_params");
          history.replaceState(null, "", u.pathname + u.search + u.hash);
        } catch (e) {}
      };
      var run = function () { HB.dispatch(a, p, strip); };
      if (document.readyState === "complete") setTimeout(run, 250);
      else window.addEventListener("load", function () { setTimeout(run, 250); });
    },

    listActions: function () { return Object.keys(HB.handlers); },
    getManifest: function () {
      return {
        app: HB.app,
        version: HB.appVersion,
        actions: HB.listActions(),
        capabilities: HB.capabilities.slice(),
        bridge: 3
      };
    },
    ping: function () {
      HB.publishManifest();
      HB.touch();
      return HB.getManifest();
    }
  });

  // Auto-run URL actions even before register (queued)
  try {
    var q0 = new URLSearchParams(location.search);
    if (q0.get("hub_action")) {
      // will be handled on register via runFromURL; also try early queue
      setTimeout(function () {
        if (!HB.app) {
          var a = q0.get("hub_action");
          var raw = q0.get("hub_params") || "{}";
          var p = {};
          try { p = clean(JSON.parse(raw)) || {}; } catch (e) {}
          pendingQueue.push({ a: a, p: p, done: null });
        }
      }, 0);
    }
  } catch (e) {}
})();
