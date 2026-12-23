/* Scadenze dei prossimi 60 giorni, lette da Google Calendar */
(function () {
  "use strict";
  var KEY = "hub:scadenze", RE = /scad|bollo|bollett|\brat[ae]\b|assicuraz|polizza|revisione|tagliando|\btass[ae]\b|\btari\b|\bimu\b|f24|rinnov|pagament|pagare|abbonament|affitto|mutuo|canone|multa|730/i;
  var data = null, at = 0, busy = false;
  try { var c = JSON.parse(localStorage.getItem(KEY)); if (c) data = c.list; } catch (e) {}

  function days(d) { var p = d.split("-"), t = new Date(); return Math.round((Date.UTC(+p[0], p[1] - 1, +p[2]) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5); }
  function when(n) { return n === 0 ? "oggi" : n === 1 ? "domani" : "tra " + n + " giorni"; }
  function upcoming() { return gWas() ? (data || []).filter(function (x) { return days(x.date) >= 0; }) : []; }
  function line(x) { return x.title + ", " + when(days(x.date)); }

  function render() {
    var host = document.getElementById("briefing"), box = document.getElementById("scadenze");
    if (!host) return;
    if (!box) { box = document.createElement("section"); box.id = "scadenze"; box.className = "briefing"; host.after(box); }
    var list = upcoming();
    var sig = JSON.stringify([list, gWas(), data === null, new Date().toDateString()]);
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig; box.hidden = !gWas(); box.textContent = "";
    box.appendChild(document.createElement("div")).className = "brief-head";
    box.firstChild.appendChild(document.createElement("strong")).textContent = "Scadenze";
    if (!list.length) { var p = box.appendChild(document.createElement("p")); p.className = "brief-note"; p.textContent = data === null ? "Caricamento…" : "Nessuna scadenza nei prossimi 60 giorni."; return; }
    list.slice(0, 8).forEach(function (x) {
      var n = days(x.date), a = box.appendChild(document.createElement("a"));
      a.className = "brief-row"; a.href = "https://calendar.google.com/"; a.target = "_blank"; a.rel = "noopener";
      var s = a.appendChild(document.createElement("small")); s.textContent = when(n); if (n <= 3) s.style.color = "#d9480f";
      a.appendChild(document.createElement("span")).textContent = x.title + " · " + x.date.split("-").reverse().slice(0, 2).join("/");
    });
  }

  async function load() {
    if (busy || Date.now() - at < 10 * 60000) return;
    busy = true;
    try {
      if (gWas() && (gValid() || await gEnsure(12000))) {
        var q = "/calendars/primary/events?singleEvents=true&orderBy=startTime&maxResults=2500&timeMin=" + encodeURIComponent(new Date(new Date().setHours(0, 0, 0, 0)).toISOString()) + "&timeMax=" + encodeURIComponent(new Date(Date.now() + 60 * 864e5).toISOString());
        var items = [], token = "";
        do { var j = await gApi(q + (token ? "&pageToken=" + encodeURIComponent(token) : "")); items = items.concat(j.items || []); token = j.nextPageToken; } while (token);
        data = items.filter(function (e) { return RE.test(e.summary || ""); }).map(function (e) {
          var s = e.start || {}, d = s.date || new Date(s.dateTime).toLocaleDateString("sv-SE");
          return { title: e.summary, date: d };
        });
        at = Date.now();
        localStorage.setItem(KEY, JSON.stringify({ list: data }));
        render();
      }
    } catch (e) {} finally { busy = false; }
  }

  window.Scadenze = { soon: function () { return upcoming().filter(function (x) { return days(x.date) <= 14; }).slice(0, 4).map(line); } };
  new MutationObserver(render).observe(document.querySelector(".shell"), { childList: true, subtree: true });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") { load(); render(); } });
  render(); load();
})();
