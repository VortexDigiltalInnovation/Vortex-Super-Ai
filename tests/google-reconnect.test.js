const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const root = process.argv[2];
const srv = http.createServer((q, r) => { let p = q.url.split("?")[0]; if (p === "/") p = "/index.html"; const f = path.join(root, p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { "Content-Type": p.endsWith(".js") ? "text/javascript" : p.endsWith(".html") ? "text/html" : "application/octet-stream" }); r.end(fs.readFileSync(f)); }).listen(0);
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };
const msgs = { m1: { id: "m1", threadId: "t1", snippet: "Conferma visita", labelIds: ["UNREAD", "INBOX"], payload: { headers: [{ name: "From", value: "Studio Rossi <info@studiorossi.it>" }, { name: "Subject", value: "Conferma visita martedì" }, { name: "Date", value: "Tue, 22 Dec 2026 08:00:00 +0100" }] } },
  m2: { id: "m2", threadId: "t2", snippet: "Fattura", labelIds: ["INBOX"], payload: { headers: [{ name: "From", value: "Enel <no-reply@enel.it>" }, { name: "Subject", value: "La tua fattura" }, { name: "Date", value: "Mon, 21 Dec 2026 09:00:00 +0100" }] } } };

async function scenario(label, connected, gis) {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 420, height: 900 }, serviceWorkers: "block" }); const page = await ctx.newPage();
  const errs = []; page.on("pageerror", (e) => errs.push(e.message)); page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text().slice(0, 120)); });
  const calls = { chat: 0, gmail: [], cal: 0 };
  await page.addInitScript((c) => { localStorage.setItem("hub:gconnected", "1"); if (c) sessionStorage.setItem("hub:gtok", JSON.stringify({ tok: "FAKE", exp: Date.now() + 3600000 })); }, connected);
  if (gis) await page.addInitScript((mode) => { window.__gis = 0; window.google = { accounts: { oauth2: { initTokenClient: (cfg) => ({ requestAccessToken: (o) => { window.__gis++; window.__prompt = o && o.prompt; setTimeout(() => mode === "ok" ? cfg.callback({ access_token: "NEW", expires_in: 3600 }) : cfg.error_callback({ type: "popup_failed_to_open" }), 40); } }) } } }; }, gis);
  await page.route("**/*workers.dev/**", (r) => { const u = r.request().url(); if (r.request().method() === "OPTIONS") return r.fulfill({ status: 204, headers: cors });
    if (u.endsWith("/health")) return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ ok: true, agent: true, tools: ["get_weather"] }) });
    calls.chat++; return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ choices: [{ message: { content: "RISPOSTA DAL WORKER" } }] }) }); });
  await page.route("https://gmail.googleapis.com/**", (r) => { const u = r.request().url(); calls.gmail.push(u.replace("https://gmail.googleapis.com/gmail/v1", "").slice(0, 60));
    if (/\/messages\?/.test(u)) return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ messages: [{ id: "m1" }, { id: "m2" }] }) });
    const id = /\/messages\/(m\d)/.exec(u); if (id) return r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(msgs[id[1]]) });
    r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: "{}" }); });
  await page.route("https://www.googleapis.com/calendar/**", (r) => { calls.cal++; r.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ items: [] }) }); });
  await page.route(/open-meteo|accounts\.google|sentry|fonts\.g/, (r) => r.abort());
  await page.goto(`http://localhost:${srv.address().port}/index.html`); await page.waitForTimeout(1200);
  const ask = async (text) => { await page.fill("#prompt-input", text); await page.click("#composer button[type=submit]"); await page.waitForTimeout(2500); return page.evaluate(() => { const els = [...document.querySelectorAll("#reply-text, .reply-text, #out, .answer, [id*=reply], [class*=reply]")]; return els.map(e => e.innerText).filter(Boolean).slice(-2).join(" | ").slice(0, 600); }); };
  console.log("=== " + label);
  console.log("BRIEFING ->", await ask("Briefing di oggi"));
  console.log("EMAIL    ->", await ask("Leggi le mie email"));
  console.log("chiamate: worker=" + calls.chat + " gmail=" + JSON.stringify(calls.gmail) + " calendar=" + calls.cal);
  console.log("GIS richieste: " + (await page.evaluate(() => window.__gis || 0)) + ", prompt=" + JSON.stringify(await page.evaluate(() => window.__prompt)));
  console.log("errori JS:", errs.length ? errs.slice(0, 4).join(" || ") : "nessuno");
  await b.close();
}
(async () => { await scenario("3.4.3: sessione scaduta, Google concede il token", false, "ok"); await scenario("3.4.3: sessione scaduta, finestra bloccata dal browser", false, "blocked"); srv.close(); })();
