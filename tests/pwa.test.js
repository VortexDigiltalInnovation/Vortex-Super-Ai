const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path");
const root = process.argv[2];
const mime = { ".html": "text/html", ".js": "text/javascript", ".png": "image/png", ".jpg": "image/jpeg", ".webmanifest": "application/manifest+json" };
const srv = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split("?")[0]); if (p.endsWith("/")) p += "index.html";
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": mime[path.extname(f)] || "application/octet-stream" }); r.end(fs.readFileSync(f));
}).listen(0);
const port = srv.address().port;

async function scenario(name, health, expect) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ serviceWorkers: "block" });
  const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push(e.message));
  let chatBody = null;
  await page.route("**/*workers.dev/**", async (route) => {
    const u = route.request().url();
    const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (u.endsWith("/health")) return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify(health) });
    if (u.endsWith("/v1/chat/completions")) {
      chatBody = JSON.parse(route.request().postData());
      const agent = chatBody.agent;
      return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({
        choices: [{ message: { content: JSON.stringify({ primary_app: "hub", reply: "Risposta di prova", actions: [] }) } }],
        ...(agent ? { agent: { rounds: 1, tools_used: ["web_search", "get_weather"] } } : {}),
      }) });
    }
    route.fulfill({ status: 404, headers: cors, body: "{}" });
  });
  await page.route(/open-meteo|googleapis|accounts\.google/, (r) => r.abort());
  await page.goto(`http://localhost:${port}/index.html`);
  await page.waitForTimeout(800);
  const status = await page.textContent("#worker-status");
  await page.fill("#prompt-input", "Chi ha vinto l'ultimo scudetto?");
  await page.press("#prompt-input", "Enter");
  await page.waitForTimeout(1200);
  const statusAfter = await page.textContent("#worker-status");
  const stage = await page.evaluate(() => document.body.innerText);
  const res = { status, statusAfter, model: chatBody && chatBody.model, agent: chatBody && chatBody.agent,
    sysHasTools: !!(chatBody && /Hai strumenti server-side/.test(chatBody.messages[0].content)),
    toolsShown: /tool: web_search, get_weather/.test(stage), replyShown: /Risposta di prova/.test(stage), errors };
  console.log(name, JSON.stringify(res));
  await page.screenshot({ path: `${process.argv[3]}/${name}.png` });
  await browser.close();
  return res;
}
(async () => {
  const a = await scenario("new-worker", { ok: true, service: "Super AI Hub Agent", version: "2.0.0", model: "gemini-3.6-flash", tools: ["get_weather", "web_search", "get_current_time"], search: "basic", agent: true }, {});
  const b = await scenario("legacy-worker", { ok: true, version: "1.0" }, {});
  const c = await scenario("forbidden", { error: "x" }, {});
  srv.close();
  const fails = [];
  if (!/Agent/.test(a.status) || a.model !== "jarvis-agent" || a.agent !== true || !a.sysHasTools || !a.toolsShown || !a.replyShown || /^Fallback/.test(a.statusAfter)) fails.push("new-worker");
  if (b.model !== "gemini" || b.agent !== false || b.sysHasTools || b.toolsShown || !b.replyShown) fails.push("legacy-worker");
  if (a.errors.length || b.errors.length || c.errors.length) fails.push("js-errors");
  console.log(fails.length ? "FAIL: " + fails : "ALL OK");
  process.exit(fails.length ? 1 : 0);
})();
