const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const root = process.argv[2], shots = process.argv[3] || "/tmp";
const mime = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => { let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html"; const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": mime[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f)); }).listen(0);
const port = srv.address().port;
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };

const THERAPY = { doc_type: "therapy", summary: "Terapia antibiotica", legibility: "partial", prescriber: "Dr. Rossi",
  medications: [
    { name: "Amoxicillina", strength: "1 g", dose: "1 compressa", frequency_text: "1 cp x 2 volte al dì dopo i pasti", times_per_day: 2, times: [], day_parts: [], meal_relation: "dopo i pasti", duration_days: 7, uncertain: [] },
    { name: "Ibuprofene", strength: "400 mg", dose: "1 bustina", frequency_text: "ogni 8 ore se dolore", interval_hours: 8, as_needed: true, duration_days: null, uncertain: ["durata"] },
    { name: "Fermenti lattici", dose: "1 fiala", times: ["09:00"], duration_days: null, uncertain: ["dose"] }
  ], events: [{ title: "Controllo dal medico", date: "2027-01-12", time: "10:00", location: "Ambulatorio" }], text: "testo letto" };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 420, height: 900 } });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  const fails = []; const check = (c, m) => { if (!c) fails.push(m); console.log((c ? "ok   " : "FAIL ") + m); };
  let chat = null, workerHits = 0; const posts = [], dels = [];
  await page.addInitScript(() => { sessionStorage.setItem("hub:gtok", JSON.stringify({ tok: "FAKE", exp: Date.now() + 3600000 })); localStorage.setItem("hub:gconnected", "1"); });
  await page.route("**/*workers.dev/**", async (route) => {
    const req = route.request(), u = req.url();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (u.endsWith("/health")) return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ ok: true }) });
    if (u.endsWith("/v1/chat/completions")) { workerHits++; chat = { body: JSON.parse(req.postData()), auth: req.headers()["authorization"] };
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(THERAPY) } }] }) }); }
    route.fulfill({ status: 404, headers: cors, body: "{}" });
  });
  await page.route("https://www.googleapis.com/calendar/**", async (route) => {
    const req = route.request();
    if (req.method() === "POST") { const b = JSON.parse(req.postData()); posts.push(b); return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ id: "ev" + posts.length }) }); }
    if (req.method() === "DELETE") { dels.push(req.url()); return route.fulfill({ status: 204, headers: cors, body: "" }); }
    route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ items: [] }) });
  });
  await page.route(/open-meteo|accounts\.google/, (r) => r.abort());
  await page.goto(`http://localhost:${port}/index.html`); await page.waitForTimeout(600);

  const b64 = await page.evaluate(() => { const c = document.createElement("canvas"); c.width = 3000; c.height = 2000; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 3000, 2000); x.fillStyle = "#000"; x.font = "80px sans-serif"; x.fillText("Amoxicillina 1g 2 volte al di", 100, 300); return c.toDataURL("image/jpeg", 0.9).split(",")[1]; });
  const buf = Buffer.from(b64, "base64");

  await page.click("#photo-btn");
  check(await page.isVisible(".ph-sheet"), "si apre il selettore Scatta/Galleria");
  check((await page.getAttribute(".ph-sheet input[capture]", "capture")) === "environment", "input fotocamera posteriore");
  const fileP = page.setInputFiles(".ph-sheet input[multiple]", [{ name: "foglio.jpg", mimeType: "image/jpeg", buffer: buf }]);
  await page.waitForSelector("#confirm-modal.open", { timeout: 5000 });
  const ctext = await page.textContent("#confirm-text");
  check(/dati sensibili/.test(ctext) && /Gemini/.test(ctext), "consenso privacy mostrato alla prima foto");
  check(workerHits === 0, "nessun invio prima del consenso");
  await page.click("#confirm-yes"); await fileP;
  await page.waitForSelector(".ph-card", { timeout: 15000 });
  check(workerHits === 1 && chat.auth && chat.auth.startsWith("Bearer "), "una sola chiamata al worker con Bearer");
  const bd = chat.body, img = bd.messages[1].content.find((c) => c.type === "image_url");
  check(bd.model === "gemini" && !bd.agent && bd.response_format && bd.response_format.type === "json_object", "chiamata chat+JSON, non agente");
  check(img && img.image_url.url.startsWith("data:image/jpeg;base64,"), "immagine inviata come JPEG data URL");
  const dim = await page.evaluate((u) => new Promise((r) => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = u; }), img.image_url.url);
  check(Math.max(...dim) === 1800, "immagine ridimensionata a 1800 px (" + dim.join("x") + ")");
  check(bd.messages[1].content[0].text.includes("Data odierna"), "data odierna fornita al modello");

  const txt = await page.innerText(".ph-sheet");
  check(/Lettura parziale/.test(txt), "avviso lettura parziale");
  check(/orari suggeriti/.test(txt), "orari suggeriti segnalati");
  check(/da verificare: durata/.test(txt) && /da verificare: dose/.test(txt), "campi incerti evidenziati");
  check(/al bisogno: nessun promemoria/.test(txt), "farmaco al bisogno senza promemoria");
  check(/Sul foglio: «1 cp x 2 volte/.test(txt), "testo originale mostrato accanto ai campi");
  check(await page.isDisabled("text=Aggiungi a Google Calendar") && await page.isDisabled("text=Scarica .ics"), "pulsanti disabilitati finché non spunti la verifica");
  await page.screenshot({ path: shots + "/photo-review.png" });

  await page.check(".ph-sheet >> text=Ho controllato");
  await page.click("text=Aggiungi a Google Calendar");
  let st = await page.innerText(".ph-sheet");
  check(/durata mancante per Fermenti/.test(st) && posts.length === 0, "durata mancante blocca la creazione (nessun POST)");
  const cards = page.locator(".ph-card");
  await cards.nth(2).locator("input[type=number]").fill("10");
  await page.click("text=Aggiungi a Google Calendar");
  await page.waitForSelector("#confirm-modal.open"); const t2 = await page.textContent("#confirm-text");
  check(/Creo 4 evento/.test(t2), "conferma finale: 4 eventi -> " + t2.slice(0, 40));
  await page.click("#confirm-yes"); await page.waitForSelector("text=Annulla inserimento", { timeout: 10000 });
  const amox = posts.filter((p) => /Amoxicillina/.test(p.summary));
  check(posts.length === 4, "4 POST a Calendar, ricevuti " + posts.length);
  check(amox.length === 2 && amox.every((p) => p.recurrence[0] === "RRULE:FREQ=DAILY;COUNT=7"), "Amoxicillina: 2 orari x COUNT=7");
  check(amox.map((p) => p.start.dateTime.slice(11)).sort().join() === "08:00:00,20:00:00", "orari 08:00 e 20:00");
  check(posts.some((p) => /Fermenti/.test(p.summary) && p.recurrence[0] === "RRULE:FREQ=DAILY;COUNT=10" && p.start.dateTime.endsWith("T09:00:00")), "Fermenti: 09:00 COUNT=10");
  check(!posts.some((p) => /Ibuprofene/.test(p.summary)), "Ibuprofene (al bisogno) escluso");
  const ctrl = posts.find((p) => /Controllo/.test(p.summary));
  check(ctrl && ctrl.start.dateTime === "2027-01-12T10:00:00" && ctrl.location === "Ambulatorio" && !ctrl.recurrence, "evento visita: data/ora/luogo corretti");
  check(posts.every((p) => p.start.timeZone && /verifica sul foglio originale/.test(p.description)), "timeZone e nota di verifica in ogni evento");
  await page.screenshot({ path: shots + "/photo-done.png" });
  await page.click("text=Annulla inserimento"); await page.waitForSelector("text=Inserimento annullato", { timeout: 10000 });
  check(dels.length === 4 && dels.every((u) => /\/events\/ev\d$/.test(u)), "undo: 4 DELETE (204 gestito)");

  await page.click(".ph-act >> text=Chiudi"); await page.click("#photo-btn");
  await page.setInputFiles(".ph-sheet input[multiple]", [{ name: "foglio.jpg", mimeType: "image/jpeg", buffer: buf }]);
  await page.waitForSelector(".ph-card", { timeout: 15000 });
  check(!(await page.isVisible("#confirm-modal.open")), "consenso non richiesto la seconda volta");
  await page.check(".ph-sheet >> text=Ho controllato");
  await page.locator(".ph-card").nth(2).locator("input[type=number]").fill("10");
  const dl = page.waitForEvent("download", { timeout: 8000 }).catch(() => null);
  await page.click("text=Scarica .ics"); const d = await dl;
  if (d) { const f = await d.path(); const ics = fs.readFileSync(f, "utf8"); fs.writeFileSync(shots + "/out.ics", ics);
    check(d.suggestedFilename().endsWith(".ics") && ics.includes("BEGIN:VCALENDAR") && (ics.match(/BEGIN:VEVENT/g) || []).length === 4, "download .ics con 4 VEVENT"); }
  else check(false, "download .ics non partito");
  check(errors.length === 0, "nessun errore JS " + errors.join("|"));
  await browser.close(); srv.close();
  console.log(fails.length ? "FAIL: " + fails.length : "ALL OK"); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
