/* Home JARVIS: scadenze, briefing con orb, modalità, meteo ed email con skeleton. */
(function () {
  "use strict";
  var b = document.body, stage = document.querySelector("main.stage"), card = document.getElementById("stage-card");
  if (!stage || !card) return;
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  var input = document.getElementById("prompt-input");
  if (input) input.placeholder = "Chiedi a JARVIS…";

  var state = el("span", "jv-state", "Pronto");
  document.querySelector(".brand-wrap").appendChild(state);
  var home = el("div"); home.id = "jv-home";
  home.innerHTML = '<button type="button" class="jv-card" data-go="scad"></button>' +
    '<button type="button" class="jv-card jv-hero" data-go="brief"><div><strong>Briefing di oggi</strong><span class="jv-wx">Riassunto, priorità e meteo</span><em>Avvia briefing ▶</em></div><div class="jv-orb" aria-hidden="true"><i></i><i></i><i></i></div></button>' +
    '<h2>A tavola</h2><div class="jv-days" role="group" aria-label="Giorno"></div><div class="jv-card jv-food"></div><h2>Lista della spesa</h2><div class="jv-card jv-shop"></div>' +
    '<h2>Le tue app</h2><div class="jv-apps"></div>' +
    '<h2>Modalità</h2><div class="jv-modes"></div><h2>Email</h2><div class="jv-list" aria-live="polite" style="display:grid;gap:10px"></div>';
  stage.insertBefore(home, card);

  [["Lavoro", "#7a4bc0", "Cosa ho di lavoro oggi? Mostrami le priorità", "M4 8h16v11H4zM9 8V5h6v3M4 13h16"],
   ["Studio", "#2f7fd0", "Cosa devo studiare oggi?", "M3 5h6a3 3 0 013 3v11a2 2 0 00-2-2H3zM21 5h-6a3 3 0 00-3 3v11a2 2 0 012-2h7z"],
   ["Email", "#7f8f35", "Riassumi le email non lette", "M3 6h18v12H3zM3 7l9 7 9-7"],
   ["Meteo", "#d2545a", "Che tempo fa oggi?", "M7 18h10a4 4 0 000-8 6 6 0 00-11.5 1.5A3.3 3.3 0 007 18z"]].forEach(function (m) {
    var x = el("button"); x.type = "button"; x.style.setProperty("--c", m[1]); x.dataset.ask = m[2];
    x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + m[3] + '"/></svg>' + m[0];
    home.querySelector(".jv-modes").appendChild(x);
  });

  home.addEventListener("click", function (e) {
    var x = e.target.closest("button"); if (!x) return;
    if (x.dataset.day) { picked = x.dataset.day; all = false; bio(); }
    else if (x.dataset.go === "day" || x.dataset.go === "week") { week = x.dataset.go === "week"; all = false; bio(); }
    else if (x.dataset.go === "more") { all = !all; bio(); }
    else if (x.dataset.ask) { input.value = x.dataset.ask; document.getElementById("composer").requestSubmit(); }
    else if (x.dataset.go === "brief") { var w = document.getElementById("wow-open"); if (w) w.click(); }
    else if (x.dataset.go === "setup") setTab("settings");
    else if (x.dataset.go === "scad") {
      if (gWas()) window.open("https://calendar.google.com/", "_blank", "noopener"); else setTab("settings");
    }
  });

  /* Le due variabili dell'orb. Carico: 0 presenza, 1 analisi. */
  var dark = matchMedia("(prefers-color-scheme:dark)"), busy = 0;
  function orb(load) {
    b.style.setProperty("--cognitive_load", load);
    b.style.setProperty("--presence_index", 1 - load);
    home.classList.toggle("jv-mid", load > .4 && load < .6);
  }
  function rest() { if (!busy) orb(dark.matches ? .75 : .15); }
  dark.addEventListener("change", rest);
  input.addEventListener("input", function () { if (!busy) input.value ? orb(.5) : rest(); });
  var run = window.runOrchestrator;
  window.runOrchestrator = async function () {
    b.classList.add("jv-asked", "jv-busy"); busy++; orb(1); state.textContent = "Analizzo…";
    try { return await run.apply(this, arguments); }
    finally { if (!--busy) { b.classList.remove("jv-busy"); state.textContent = "Pronto"; rest(); } }
  };

  /* Piatti e spesa pubblicati da Bio (stesso dominio, sola lettura) */
  var all = false, week = false, picked = "", lastBio = "";
  var DAYS = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
  function bio() {
    var d = ((readSnapshots().bio || {}).data) || {}, today = DAYS[(new Date().getDay() + 6) % 7], day = picked || today;
    var sig = JSON.stringify([today, day, week, all, d.piatti_settimana, d.lista_spesa, d.spesa_giorni]);
    if (sig === lastBio) return; lastBio = sig;
    var food = home.querySelector(".jv-food"), shop = home.querySelector(".jv-shop");
    food.textContent = ""; shop.textContent = "";
    var chips = home.querySelector(".jv-days"); chips.textContent = "";
    DAYS.forEach(function (x) {
      var c = chips.appendChild(el("button", x === today ? "jv-today" : "", x));
      c.type = "button"; c.dataset.day = x; c.setAttribute("aria-pressed", String(x === day));
    });
    var meals = d.piatti_settimana && d.piatti_settimana[day];
    if (!meals) food.textContent = "Apri Bio una volta per vedere qui i piatti.";
    else meals.forEach(function (m) {
      var p = food.appendChild(el("p"));
      p.appendChild(el("small", "", m[0].charAt(0).toUpperCase() + m[0].slice(1) + (m[2] === 1 ? " · fatto ✓" : m[2] === -1 ? " · saltato" : "")));
      p.appendChild(el("span", "", m[1]));
    });
    var tabs = shop.appendChild(el("div", "jv-seg"));
    [["day", "Solo " + day], ["week", "Settimana"]].forEach(function (t) {
      var x = tabs.appendChild(el("button", "", t[1]));
      x.type = "button"; x.dataset.go = t[0]; x.setAttribute("aria-pressed", String((t[0] === "week") === week));
    });
    var list = week ? d.lista_spesa : d.spesa_giorni && d.spesa_giorni[day];
    if (!list) { shop.appendChild(el("p", "", "Apri Bio aggiornata una volta per vedere la spesa.")); return; }
    if (!list.length) { shop.appendChild(el("p", "", week ? "Hai comprato tutto." : "Nessun ingrediente calcolato per " + day + ".")); return; }
    shop.appendChild(el("b", "", week ? d.spesa_totale + " da comprare" : list.length + " ingredienti (✓ già presi)"));
    var ul = shop.appendChild(el("ul"));
    (all ? list : list.slice(0, 6)).forEach(function (v) { ul.appendChild(el("li", "", v)); });
    if (list.length > 6) {
      var more = shop.appendChild(el("button", "jv-more", all ? "Mostra meno" : "Mostra tutte"));
      more.type = "button"; more.dataset.go = "more";
    }
  }
  window.addEventListener("storage", bio);

  /* Vortex Study, NEURA e Stylista: dati in sola lettura e ingresso diretto */
  var lastApps = "";
  function apps() {
    var snap = readSnapshots(), v = (snap.vortex || {}).data, n = (snap.neura || {}).data, s = (snap.stylista || {}).data;
    var sig = JSON.stringify([v, n, s]);
    if (sig === lastApps) return; lastApps = sig;
    var box = home.querySelector(".jv-apps"); box.textContent = "";
    var num = function (x) { return x == null ? "–" : x; };
    function card(app, name, lines, buttons) {
      var c = box.appendChild(el("div", "jv-card"));
      c.appendChild(el("b", "", name));
      lines.forEach(function (t) { c.appendChild(el("p", "", t)); });
      var row = c.appendChild(el("div", "jv-links"));
      buttons.forEach(function (x) { var a = row.appendChild(el("a", "", x[0])); a.href = actionLink(app, x[1], {}); });
    }
    card("vortex", "Vortex Study", v ? [num(v.carte_da_ripassare) + " carte da ripassare", "Oggi " + num(v.minuti_oggi) + " min · serie " + num(v.serie_giorni) + " giorni"] : ["Apri l’app una volta per vedere i dati."],
      [["Ripassa", "open_review"], ["Concentrati", "open_focus"]]);
    card("neura", "NEURA", n ? [n.carte_da_ripassare == null ? "Apri NEURA aggiornata per vedere il ripasso" : n.carte_da_ripassare + " da ripassare · serie " + num(n.serie_giorni) + " giorni", "Livello " + num(n.livello) + " · " + num(n.parole_salvate) + " parole"] : ["Apri l’app una volta per vedere i dati."],
      [["Ripassa", "open_review"], ["Lezioni", "open_lessons"]]);
    var o = s && s.outfit_elenco && s.outfit_elenco[0];
    card("stylista", "Stylista", s ? [num(s.capi_in_armadio) + " capi · " + num(s.outfit_salvati) + " outfit salvati"].concat(o ? [o.titolo + (o.capi ? ": " + o.capi : "")] : []) : ["Apri l’app una volta per vedere i dati."],
      [["Consiglia outfit", "suggest_outfit"], ["Armadio", "open_wardrobe"]]);
  }

  var start = Date.now(), last = "";
  function paint() {
    var soon = window.Scadenze ? Scadenze.soon() : [], google = gWas(), wx = null;
    try { wx = wxBrief(); } catch (e) {}
    var mail = google && gMail ? gMail.slice(0, 3) : null, waiting = Date.now() - start < 12000;
    var sig = JSON.stringify([soon, google, wx, mail, waiting]);
    if (sig === last) return; last = sig;
    var s = home.querySelector('[data-go="scad"]'); s.textContent = "";
    s.appendChild(el("b", "", "Scadenze"));
    s.appendChild(el("span", "", !google ? " · collega Google" : soon.length ? " · " + soon.length + " in arrivo" : " · nessuna vicina"));
    if (soon[0]) s.appendChild(el("small", "", "Prossima: " + soon[0]));
    home.querySelector(".jv-wx").textContent = wx ? wx.text + (wx.umbrella ? " · porta l'ombrello" : "") : "Riassunto, priorità e meteo";
    var list = home.querySelector(".jv-list"); list.textContent = "";
    if (google && !mail && waiting) { for (var i = 0; i < 3; i++) list.appendChild(el("span", "jv-sk")); return; }
    if (!mail || !mail.length) {
      var n = el("button", "jv-card", !google ? "Collega Google in Setup per vedere le email" : mail ? "Nessuna email recente" : "Email non caricate. Controlla Google in Setup");
      n.type = "button"; n.dataset.go = "setup"; list.appendChild(n); return;
    }
    mail.forEach(function (m) {
      var from = String(m.from || "").replace(/<.*>/, "").replace(/"/g, "").trim() || "Mittente";
      var row = el("div", "jv-card jv-mail"), t = el("div");
      row.appendChild(el("i", "", from.split(/\s+/).slice(0, 2).map(function (p) { return p[0]; }).join("").toUpperCase()));
      t.appendChild(el("span", "", (m.unread ? "● " : "") + from));
      t.appendChild(el("small", "", m.subject || "(senza oggetto)"));
      row.appendChild(t); list.appendChild(row);
    });
  }
  rest(); paint(); bio(); apps(); setInterval(function () { paint(); bio(); apps(); }, 2000);
})();
