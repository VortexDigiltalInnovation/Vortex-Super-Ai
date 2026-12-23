/* Modalità Jarvis: il briefing a tutto schermo, raccontato scena per scena */
(function () {
  "use strict";
  var css = "#wow-open{position:fixed;right:14px;bottom:calc(166px + env(safe-area-inset-bottom,0px));z-index:40;width:58px;height:58px;border:0;border-radius:50%;cursor:pointer;background:radial-gradient(circle at 35% 30%,#bff6ff,#19b5e8 40%,#4b2bd6 80%);box-shadow:0 0 24px #19b5e8aa;color:#fff;font:700 18px system-ui}" +
    "#wow{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;padding:0;background:radial-gradient(circle at 50% 30%,#0d1b3d,#03050c 70%);color:#eaf6ff;font-family:system-ui,sans-serif}" +
    "#wow canvas{position:absolute;inset:0;width:100%;height:100%}" +
    "#wow .scene{position:absolute;left:20px;right:20px;top:52%;bottom:80px;overflow:auto;text-align:center;animation:wowin .6s ease both}" +
    "#wow h2{margin:0 0 14px;font-size:13px;letter-spacing:.3em;text-transform:uppercase;color:#6fdcff}" +
    "#wow p{margin:0 auto 10px;max-width:520px;font-size:19px;line-height:1.4}" +
    "#wow button{position:absolute;bottom:calc(22px + env(safe-area-inset-bottom,0px));left:50%;transform:translateX(-50%);padding:10px 28px;border-radius:99px;border:1px solid #6fdcff66;background:#ffffff10;color:inherit;font:inherit}" +
    "@keyframes wowin{from{opacity:0;transform:translateY(24px);filter:blur(8px)}to{opacity:1;transform:none;filter:none}}" +
    "@media (prefers-reduced-motion:reduce){#wow .scene{animation:none}}";
  document.head.appendChild(document.createElement("style")).textContent = css;

  function scenes() {
    var b = buildBriefing(), now = new Date(), list = [];
    list.push([greeting(), [now.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }), "Sono le " + now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })]]);
    if (b.wx) list.push(["Meteo", [b.wx.text, b.wx.umbrella ? "Porta l'ombrello." : ""]]);
    var ev = (b.ev || []).slice(0, 4);
    list.push(["Agenda", ev.length ? ev.map(function (e) { return evTime(e) + ", " + e.title; }) : ["Nessun appuntamento da mostrare."]]);
    var sc = window.Scadenze ? Scadenze.soon() : [];
    if (sc.length) list.push(["Scadenze", sc]);
    var mail = (gMail || []).filter(function (m) { return m.unread; });
    list.push(["Email", mail.length ? [mail.length + " da leggere"].concat(mail.slice(0, 3).map(function (m) { return m.from.replace(/<.*>/, "").replace(/"/g, "").trim() + ": " + m.subject; })) : ["Nessuna email non letta da mostrare."]]);
    if (b.rems && b.rems.length) list.push(["Promemoria", b.rems.slice(0, 4).map(function (r) { return r.text; })]);
    list.push(["Pronto", ["Buona giornata."]]);
    return list;
  }

  function open() {
    var d = document.createElement("dialog"); d.id = "wow";
    var cv = d.appendChild(document.createElement("canvas")), box = d.appendChild(document.createElement("div"));
    var close = d.appendChild(document.createElement("button")); close.textContent = "Chiudi";
    document.body.appendChild(d); d.showModal();
    var all = scenes(), i = -1, timer, raf, energy = 0, alive = true;
    function next() {
      clearTimeout(timer); if (window.speechSynthesis) speechSynthesis.cancel();
      if (++i >= all.length) return d.close();
      var s = all[i], me = i;
      box.textContent = "";
      var sc = box.appendChild(document.createElement("div")); sc.className = "scene";
      sc.appendChild(document.createElement("h2")).textContent = s[0];
      s[1].filter(Boolean).forEach(function (t) { sc.appendChild(document.createElement("p")).textContent = t; });
      energy = 1;
      var text = s[0] + ". " + s[1].join(". "), done = function () { if (alive && me === i) { clearTimeout(timer); timer = setTimeout(next, 700); } };
      // riserva se la voce non c'è o non avvisa della fine
      timer = setTimeout(next, 3000 + text.length * 90);
      if (window.speechSynthesis) {
        var u = new SpeechSynthesisUtterance(text); u.lang = "it-IT"; u.onend = done; u.onboundary = function () { energy = 1; };
        speechSynthesis.speak(u);
      }
    }
    var ctx = cv.getContext("2d"), N = 520, pts = [], still = matchMedia("(prefers-reduced-motion:reduce)").matches;
    for (var k = 0; k < N; k++) { var y = 1 - (k / (N - 1)) * 2, r = Math.sqrt(1 - y * y), a = k * 2.39996; pts.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    function draw(t) {
      var W = cv.clientWidth, H = cv.clientHeight, q = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(W * q)) { cv.width = Math.round(W * q); cv.height = Math.round(H * q); }
      ctx.setTransform(q, 0, 0, q, 0, 0); ctx.clearRect(0, 0, W, H);
      var R = Math.min(W * 0.34, H * 0.2), rot = still ? 0 : t / 2600, c = Math.cos(rot), sn = Math.sin(rot);
      energy *= 0.95;
      pts.forEach(function (p, n) {
        var wave = still ? 1 : 1 + Math.sin(t / 240 + p[1] * 7 + n % 5) * (0.03 + energy * 0.14);
        var x = p[0] * c - p[2] * sn, z = p[0] * sn + p[2] * c;
        ctx.fillStyle = "hsla(" + (190 + (p[1] + 1) * 40) + ",95%," + (60 + energy * 15) + "%," + (0.25 + (z + 1) * 0.37) + ")";
        ctx.beginPath(); ctx.arc(W / 2 + x * R * wave, H * 0.28 + p[1] * R * wave, 0.7 + (z + 1) * 1.1, 0, 6.283); ctx.fill();
      });
      raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    close.onclick = function (e) { e.stopPropagation(); d.close(); };
    d.onclick = next;
    d.addEventListener("close", function () { alive = false; clearTimeout(timer); cancelAnimationFrame(raf); if (window.speechSynthesis) speechSynthesis.cancel(); d.remove(); });
    next();
  }

  var btn = document.createElement("button");
  btn.id = "wow-open"; btn.type = "button"; btn.textContent = "J"; btn.setAttribute("aria-label", "Modalità Jarvis");
  btn.onclick = open; document.body.appendChild(btn);
})();
