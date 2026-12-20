/* hub-bridge.js v1 — ponte tra le app e il Super AI Hub (Jarvis).
   Va copiato in ogni app (stessa origine github.io) e incluso con <script src="hub-bridge.js"></script>.

   Uso, dopo che l'app è pronta:
     HubBridge.register("bio", {
       snapshot: () => ({ aderenza: "12/21", protocollo: "if_16_8" }),   // riepilogo SOLO LETTURA, piccolo
       actions: {                                                         // azioni che Jarvis può richiedere
         open_checkin: (p) => apriCheckin(p),                             // solo aprire viste / precompilare
       },
     });

   Regole di sicurezza: le azioni da link devono solo aprire schermate o precompilare campi.
   Salvare, modificare o cancellare dati va sempre confermato dall'utente dentro l'app. */
(function () {
  "use strict";
  var NS = "hub:";
  var HB = (window.HubBridge = {
    app: null, handlers: {}, snap: null,
    register: function (app, opts) {
      opts = opts || {};
      HB.app = app; HB.handlers = opts.actions || {}; HB.snap = opts.snapshot || null;
      HB.publish();
      document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") HB.publish(); });
      window.addEventListener("pagehide", HB.publish);
      setInterval(HB.publish, 30000);
      HB.runFromURL();
    },
    publish: function () {
      try {
        if (!HB.app || typeof HB.snap !== "function") return;
        localStorage.setItem(NS + HB.app + ":snapshot", JSON.stringify({ t: Date.now(), data: HB.snap() }));
      } catch (e) {}
    },
    runFromURL: function () {
      var q = new URLSearchParams(location.search), a = q.get("hub_action");
      if (!a) return;
      var p = {};
      try { p = JSON.parse(q.get("hub_params") || "{}"); } catch (e) {}
      try {
        var u = new URL(location.href);
        u.searchParams.delete("hub_action"); u.searchParams.delete("hub_params");
        history.replaceState(null, "", u.pathname + u.search + u.hash);
      } catch (e) {}
      var run = function () {
        var h = HB.handlers[a];
        if (typeof h === "function") { try { h(p); } catch (e) { console.warn("[hub-bridge]", e); } }
        else console.warn("[hub-bridge] azione sconosciuta:", a);
      };
      if (document.readyState === "complete") setTimeout(run, 300);
      else window.addEventListener("load", function () { setTimeout(run, 300); });
    }
  });
})();
