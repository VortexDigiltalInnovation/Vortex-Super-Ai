/**
 * Jarvis Hub — Integrations MAX (v3.7.0)
 * Tutto opzionale: funziona solo se configurato (URL/token) o se è un servizio pubblico.
 */
(function () {
  "use strict";
  const KEY = "hub:integrations:v1";

  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
  }
  function save(cfg) {
    try { localStorage.setItem(KEY, JSON.stringify(Object.assign(load(), cfg || {}))); } catch (e) {}
  }
  function get(k) { return (load()[k] || "").trim(); }

  async function jfetch(url, opts) {
    const r = await fetch(url, opts);
    const t = await r.text();
    if (!r.ok) throw new Error("HTTP " + r.status + " " + t.slice(0, 120));
    try { return JSON.parse(t); } catch { return { raw: t }; }
  }

  function localPayload(text, tool, params) {
    if (window.localPayload) return window.localPayload(text, tool, params);
    return {
      trace_id: "int_" + Date.now().toString().slice(-6),
      primary_app: "hub",
      reply: { text: String(text || ""), language: "it" },
      actions: [],
      handoff: { target_app: "hub", route: "/", context_keys: [] },
      source: "integrations-max",
      tool: tool || "int",
      params: params || {}
    };
  }

  /* ---------- AI (OpenAI-compatible) ---------- */
  async function aiChat(prompt) {
    const base = get("ai_base") || "https://api.groq.com/openai/v1";
    const key = get("ai_key");
    const model = get("ai_model") || "llama-3.1-8b-instant";
    if (!key) throw new Error("Manca AI API key (Setup → Integrazioni → AI)");
    const j = await jfetch(base.replace(/\/+$/, "") + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({
        model: model,
        messages: [
          { role: "system", content: "Sei Jarvis, assistente personale conciso in italiano." },
          { role: "user", content: prompt }
        ],
        temperature: 0.5,
        max_tokens: 600
      })
    });
    return (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || JSON.stringify(j).slice(0, 400);
  }

  /* ---------- Wikipedia ---------- */
  async function wiki(q) {
    const url = "https://it.wikipedia.org/api/rest_v1/page/summary/" + encodeURIComponent(q.trim());
    const j = await jfetch(url);
    if (j.type === "disambiguation") return "Troppi risultati per «" + q + "». Sii più specifico.";
    return (j.extract || j.description || "Nessuna voce.") + (j.content_urls && j.content_urls.desktop ? "\n" + j.content_urls.desktop.page : "");
  }

  /* ---------- News (RSS → via rss2json public or direct) ---------- */
  async function news(topic) {
    const feed = get("news_rss") || "https://www.ansa.it/sito/ansait_rss.xml";
    // AllOrigins proxy for CORS
    const proxy = "https://api.allorigins.win/raw?url=" + encodeURIComponent(feed);
    const xml = await (await fetch(proxy)).text();
    const items = [];
    const re = /<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>[\s\S]*?<\/item>/gi;
    let m, n = 0;
    while ((m = re.exec(xml)) && n < 6) {
      items.push(m[1].replace(/<[^>]+>/g, "").trim());
      n++;
    }
    if (!items.length) return "Non riesco a leggere il feed notizie.";
    const head = topic ? ("Notizie (filtro «" + topic + "»):\n") : "Ultime notizie:\n";
    const filtered = topic
      ? items.filter(t => t.toLowerCase().includes(topic.toLowerCase()))
      : items;
    return head + (filtered.length ? filtered : items).map((t, i) => (i + 1) + ". " + t).join("\n");
  }

  /* ---------- FX / crypto ---------- */
  async function fx(base, quote) {
    base = (base || "EUR").toUpperCase();
    quote = (quote || "USD").toUpperCase();
    const j = await jfetch("https://api.frankfurter.dev/v1/latest?from=" + base + "&to=" + quote);
    const rate = j && j.rates && j.rates[quote];
    if (!rate) throw new Error("Tasso non disponibile");
    return "1 " + base + " = " + rate + " " + quote;
  }
  async function crypto(sym) {
    sym = (sym || "bitcoin").toLowerCase();
    const id = ({ btc: "bitcoin", eth: "ethereum", sol: "solana", ada: "cardano", doge: "dogecoin" })[sym] || sym;
    const j = await jfetch("https://api.coingecko.com/api/v3/simple/price?ids=" + encodeURIComponent(id) + "&vs_currencies=eur,usd");
    const row = j[id];
    if (!row) throw new Error("Crypto non trovata: " + sym);
    return id + ": " + row.eur + " EUR · " + row.usd + " USD";
  }

  /* ---------- Telegram bot ---------- */
  async function telegramSend(text, chatId) {
    const token = get("telegram_token");
    const chat = chatId || get("telegram_chat");
    if (!token || !chat) throw new Error("Configura telegram_token e telegram_chat");
    const j = await jfetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: String(text).slice(0, 3500) })
    });
    return j.ok ? "Messaggio inviato su Telegram." : JSON.stringify(j);
  }

  /* ---------- Discord (webhook + bot) ---------- */
  function discordCfg() {
    return {
      webhook: get("discord_webhook"),
      webhook2: get("discord_webhook_2"),
      username: get("discord_username") || "Jarvis",
      avatar: get("discord_avatar") || "",
      botToken: get("discord_bot_token"),
      channelId: get("discord_channel_id"),
      guildId: get("discord_guild_id")
    };
  }
  function discordPickWebhook(name) {
    const c = discordCfg();
    if (name && String(name).toLowerCase().match(/2|alt|second/)) return c.webhook2 || c.webhook;
    return c.webhook || c.webhook2;
  }
  async function discordSend(text, opts) {
    opts = opts || {};
    const c = discordCfg();
    const content = String(text || "").slice(0, 1900);
    if (!content && !opts.embed) throw new Error("Messaggio vuoto");

    // Prefer bot API if token + channel
    if (c.botToken && (opts.channelId || c.channelId) && !opts.forceWebhook) {
      const ch = opts.channelId || c.channelId;
      const body = { content: content || undefined };
      if (opts.embed) body.embeds = [opts.embed];
      const j = await jfetch("https://discord.com/api/v10/channels/" + ch + "/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bot " + c.botToken
        },
        body: JSON.stringify(body)
      });
      return "Inviato su Discord (bot)" + (j.id ? " · msg " + j.id : "") + ".";
    }

    const url = discordPickWebhook(opts.webhook);
    if (!url) throw new Error("Configura discord_webhook (o bot token + channel id) in Setup → Discord");

    const payload = {
      content: content || undefined,
      username: opts.username || c.username || "Jarvis",
      avatar_url: opts.avatar || c.avatar || undefined
    };
    if (opts.embed) payload.embeds = [opts.embed];
    // Discord rejects empty content without embeds
    if (!payload.content && !payload.embeds) payload.content = "—";

    await jfetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    return "Inviato su Discord" + (payload.username ? " come " + payload.username : "") + ".";
  }
  async function discordEmbed(title, description, color) {
    return discordSend("", {
      embed: {
        title: String(title || "Jarvis").slice(0, 250),
        description: String(description || "").slice(0, 4000),
        color: color != null ? color : 0x7C5CFF,
        timestamp: new Date().toISOString(),
        footer: { text: "Jarvis Hub" }
      }
    });
  }
  async function discordStatus() {
    const c = discordCfg();
    const bits = [];
    bits.push(c.webhook ? "webhook ✓" : "webhook ✗");
    bits.push(c.webhook2 ? "webhook2 ✓" : "webhook2 ✗");
    bits.push(c.botToken ? "bot ✓" : "bot ✗");
    bits.push(c.channelId ? "channel ✓" : "channel ✗");
    if (c.botToken) {
      try {
        const me = await jfetch("https://discord.com/api/v10/users/@me", {
          headers: { Authorization: "Bot " + c.botToken }
        });
        bits.push("bot user: " + (me.username || me.id));
      } catch (e) {
        bits.push("bot errore: " + e.message);
      }
    }
    return "Discord: " + bits.join(" · ");
  }
  async function discordChannelMessage(channelId, text) {
    return discordSend(text, { channelId: channelId, forceWebhook: false });
  }

  /* ---------- Slack webhook ---------- */
  async function slackSend(text) {
    const url = get("slack_webhook");
    if (!url) throw new Error("Manca slack_webhook");
    await jfetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: String(text).slice(0, 2900) })
    });
    return "Inviato su Slack.";
  }

  /* ---------- Todoist ---------- */
  async function todoistAdd(content) {
    const token = get("todoist_token");
    if (!token) throw new Error("Manca todoist_token");
    await jfetch("https://api.todoist.com/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ content: String(content).slice(0, 500) })
    });
    return "Task Todoist creato: «" + content.slice(0, 80) + "».";
  }
  async function todoistList() {
    const token = get("todoist_token");
    if (!token) throw new Error("Manca todoist_token");
    const page = await jfetch("https://api.todoist.com/api/v1/tasks", {
      headers: { Authorization: "Bearer " + token }
    });
    const tasks = (page && page.results) || [];
    if (!tasks.length) return "Nessun task aperto su Todoist.";
    return "Todoist:\n" + tasks.slice(0, 8).map((t, i) => (i + 1) + ". " + t.content).join("\n");
  }

  /* ---------- Notion (append to page) ---------- */
  async function notionAppend(text) {
    const token = get("notion_token");
    const page = get("notion_page");
    if (!token || !page) throw new Error("Manca notion_token o notion_page");
    await jfetch("https://api.notion.com/v1/blocks/" + page + "/children", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        "Notion-Version": "2022-06-28"
      },
      body: JSON.stringify({
        children: [{
          object: "block",
          type: "paragraph",
          paragraph: { rich_text: [{ type: "text", text: { content: String(text).slice(0, 1900) } }] }
        }]
      })
    });
    return "Nota aggiunta su Notion.";
  }

  /* ---------- GitHub issue ---------- */
  async function githubIssue(title, body) {
    const token = get("github_token");
    const repo = get("github_repo"); // owner/name
    if (!token || !repo) throw new Error("Manca github_token o github_repo (owner/name)");
    const j = await jfetch("https://api.github.com/repos/" + repo + "/issues", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json"
      },
      body: JSON.stringify({ title: String(title).slice(0, 200), body: String(body || "").slice(0, 5000) })
    });
    return "Issue creata: " + (j.html_url || j.url);
  }

  /* ---------- IFTTT webhook ---------- */
  async function ifttt(event, value1) {
    const key = get("ifttt_key");
    if (!key) throw new Error("Manca ifttt_key");
    const url = "https://maker.ifttt.com/trigger/" + encodeURIComponent(event) + "/with/key/" + key;
    await jfetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value1: value1 || "", value2: "", value3: "" })
    });
    return "IFTTT «" + event + "» attivato.";
  }

  /* ---------- Translate (LibreTranslate public or self) ---------- */
  async function translate(text, target) {
    target = (target || "en").slice(0, 5);
    const endpoint = get("translate_url") || "https://libretranslate.com/translate";
    try {
      const j = await jfetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ q: text, source: "auto", target: target, format: "text" })
      });
      return j.translatedText || JSON.stringify(j);
    } catch (e) {
      // fallback: open Google Translate link handled by caller
      throw e;
    }
  }

  /* ---------- Joke / trivia / number ---------- */
  async function joke() {
    const j = await jfetch("https://official-joke-api.appspot.com/random_joke");
    return (j.setup || "") + " — " + (j.punchline || "");
  }
  async function trivia() {
    const j = await jfetch("https://opentdb.com/api.php?amount=1&type=multiple");
    const r = j.results && j.results[0];
    if (!r) return "Nessuna domanda.";
    return r.category + ": " + decodeHTML(r.question) + " (risposta: " + decodeHTML(r.correct_answer) + ")";
  }
  function decodeHTML(s) {
    const el = document.createElement("textarea");
    el.innerHTML = s || "";
    return el.value;
  }

  /* ---------- IP / where am I network ---------- */
  async function ipInfo() {
    const j = await jfetch("https://ipapi.co/json/");
    return [j.ip, j.city, j.region, j.country_name, j.org].filter(Boolean).join(" · ");
  }

  /* ---------- Calendar ICS URL ---------- */
  async function icsNext() {
    const url = get("ics_url");
    if (!url) throw new Error("Manca ics_url");
    const proxy = "https://api.allorigins.win/raw?url=" + encodeURIComponent(url);
    const text = await (await fetch(proxy)).text();
    const events = [];
    const blocks = text.split("BEGIN:VEVENT").slice(1);
    const now = new Date();
    for (const b of blocks) {
      const sum = (b.match(/SUMMARY[^:]*:(.*)/) || [])[1];
      const dt = (b.match(/DTSTART[^:]*:(\d{8}T\d{6})/) || b.match(/DTSTART[^:]*:(\d{8})/) || [])[1];
      if (!sum || !dt) continue;
      let d;
      if (dt.length === 8) d = new Date(dt.slice(0, 4) + "-" + dt.slice(4, 6) + "-" + dt.slice(6, 8));
      else d = new Date(dt.slice(0, 4) + "-" + dt.slice(4, 6) + "-" + dt.slice(6, 8) + "T" + dt.slice(9, 11) + ":" + dt.slice(11, 13) + ":" + dt.slice(13, 15));
      if (d >= now) events.push({ sum: sum.trim(), d: d });
    }
    events.sort((a, b) => a.d - b.d);
    if (!events.length) return "Nessun evento futuro nel calendario ICS.";
    return "Prossimi eventi ICS:\n" + events.slice(0, 5).map(e => e.d.toLocaleString("it-IT") + " — " + e.sum).join("\n");
  }

  /* ---------- Router ---------- */
  async function handle(raw) {
    const q = String(raw || "").trim();
    let m;

    // catalog
    if (/\b(integrazioni|quali integrazioni|servizi collegati|cosa puoi integrare)\b/i.test(q)) {
      const c = load();
      const on = Object.keys(c).filter(k => c[k]);
      return localPayload(
        "Integrazioni disponibili: AI, Wikipedia, notizie RSS, cambi/crypto, Telegram, Discord, Slack, Todoist, Notion, GitHub, IFTTT, traduzione, ICS, barzellette/trivia, IP.\n" +
        "Configurate ora: " + (on.length ? on.join(", ") : "nessuna chiave salvata") + ".\n" +
        "Setup → Collegamenti → Integrazioni MAX per i token.",
        "int.catalog"
      );
    }

    // AI
    if ((m = q.match(/^(?:chiedi all['']?ai|domanda ai|gpt|openai|llm)[:\s]+(.+)$/i)) ||
        (m = q.match(/^(?:pensa|ragiona|spiega)\s+(.+)$/i) && get("ai_key"))) {
      const prompt = m[1];
      if (get("ai_key")) {
        try { return localPayload(await aiChat(prompt), "int.ai"); }
        catch (e) { return localPayload("AI: " + e.message, "int.ai_error"); }
      }
    }

    // Wikipedia
    if ((m = q.match(/^(?:wikipedia|wiki|chi [eè]|che cos[''][eè]|cosa [eè])\s+(.+)$/i))) {
      try { return localPayload(await wiki(m[1].replace(/\?$/, "")), "int.wiki"); }
      catch (e) { return localPayload("Wikipedia: " + e.message, "int.wiki_error"); }
    }

    // News
    if (/^(?:notizie|news|ultime notizie)(?:\s+su\s+(.+))?$/i.test(q)) {
      const topic = (q.match(/su\s+(.+)$/i) || [])[1];
      try { return localPayload(await news(topic), "int.news"); }
      catch (e) { return localPayload("Notizie: " + e.message, "int.news_error"); }
    }

    // FX
    if ((m = q.match(/^(?:cambio|tasso|quant[''][eè]\s+1)\s+([a-z]{3})(?:\s+in\s+|\s*\/\s*|\s+)([a-z]{3})$/i))) {
      try { return localPayload(await fx(m[1], m[2]), "int.fx"); }
      catch (e) { return localPayload("Cambio: " + e.message, "int.fx_error"); }
    }
    if ((m = q.match(/^(?:prezzo|valore)\s+(bitcoin|btc|ethereum|eth|solana|sol|ada|doge|[\w-]+)$/i))) {
      try { return localPayload(await crypto(m[1]), "int.crypto"); }
      catch (e) { return localPayload("Crypto: " + e.message, "int.crypto_error"); }
    }

    // Telegram / Discord / Slack
    if ((m = q.match(/^(?:invia|manda)\s+(?:su\s+)?telegram\s+(.+)$/i))) {
      try { return localPayload(await telegramSend(m[1]), "int.telegram"); }
      catch (e) { return localPayload("Telegram: " + e.message, "int.telegram_error"); }
    }
    if (/^(?:stato\s+discord|discord\s+status|discord\s+configurato)$/i.test(q)) {
      try { return localPayload(await discordStatus(), "int.discord_status"); }
      catch (e) { return localPayload("Discord: " + e.message, "int.discord_error"); }
    }
    if ((m = q.match(/^(?:invia|manda)\s+(?:su\s+)?discord\s+embed\s+(.+)$/i))) {
      const rest = m[1].trim();
      const parts = rest.split(/\s*[|—-]\s*/);
      try {
        return localPayload(await discordEmbed(parts[0] || "Jarvis", parts.slice(1).join(" — ") || parts[0], 0x7C5CFF), "int.discord_embed");
      } catch (e) { return localPayload("Discord embed: " + e.message, "int.discord_error"); }
    }
    if ((m = q.match(/^(?:invia|manda)\s+(?:su\s+)?discord\s+(?:nel\s+canale\s+)?(\d{15,25})\s+(.+)$/i))) {
      try { return localPayload(await discordChannelMessage(m[1], m[2]), "int.discord_channel"); }
      catch (e) { return localPayload("Discord canale: " + e.message, "int.discord_error"); }
    }
    if ((m = q.match(/^(?:invia|manda)\s+(?:su\s+)?discord\s+(.+)$/i))) {
      try { return localPayload(await discordSend(m[1]), "int.discord"); }
      catch (e) { return localPayload("Discord: " + e.message, "int.discord_error"); }
    }
    if ((m = q.match(/^(?:annuncia\s+su\s+discord|discord)\s+(.+)$/i))) {
      try { return localPayload(await discordEmbed("Annuncio", m[1], 0x5865F2), "int.discord_announce"); }
      catch (e) { return localPayload("Discord: " + e.message, "int.discord_error"); }
    }
    if ((m = q.match(/^(?:invia|manda)\s+(?:su\s+)?slack\s+(.+)$/i))) {
      try { return localPayload(await slackSend(m[1]), "int.slack"); }
      catch (e) { return localPayload("Slack: " + e.message, "int.slack_error"); }
    }

    // Todoist
    if ((m = q.match(/^(?:aggiungi|crea)\s+(?:task|todo|compito)(?:\s+su\s+todoist)?\s+(.+)$/i))) {
      try { return localPayload(await todoistAdd(m[1]), "int.todoist"); }
      catch (e) { return localPayload("Todoist: " + e.message, "int.todoist_error"); }
    }
    if (/^(?:lista\s+todoist|task\s+todoist|todoist)$/i.test(q)) {
      try { return localPayload(await todoistList(), "int.todoist"); }
      catch (e) { return localPayload("Todoist: " + e.message, "int.todoist_error"); }
    }

    // Notion
    if ((m = q.match(/^(?:scrivi|salva|aggiungi)\s+(?:su\s+)?notion\s+(.+)$/i))) {
      try { return localPayload(await notionAppend(m[1]), "int.notion"); }
      catch (e) { return localPayload("Notion: " + e.message, "int.notion_error"); }
    }

    // GitHub
    if ((m = q.match(/^(?:crea\s+)?issue(?:\s+github)?\s+(.+)$/i))) {
      try { return localPayload(await githubIssue(m[1], "Creata da Jarvis Hub"), "int.github"); }
      catch (e) { return localPayload("GitHub: " + e.message, "int.github_error"); }
    }

    // IFTTT
    if ((m = q.match(/^(?:attiva|trigger)\s+ifttt\s+(\w+)(?:\s+(.+))?$/i))) {
      try { return localPayload(await ifttt(m[1], m[2] || ""), "int.ifttt"); }
      catch (e) { return localPayload("IFTTT: " + e.message, "int.ifttt_error"); }
    }

    // Translate
    if ((m = q.match(/^(?:traduci\s+in\s+(\w+))\s+(.+)$/i))) {
      try { return localPayload(await translate(m[2], m[1].slice(0, 2).toLowerCase()), "int.translate"); }
      catch (e) {
        const url = "https://translate.google.com/?sl=auto&tl=" + encodeURIComponent(m[1].slice(0, 2)) + "&text=" + encodeURIComponent(m[2]);
        try { window.open(url, "_blank"); } catch (err) {}
        return localPayload("Apro Google Translate.", "int.translate_fallback");
      }
    }

    // ICS
    if (/^(?:calendario\s+ics|eventi\s+ics|prossimo\s+evento\s+ics)$/i.test(q)) {
      try { return localPayload(await icsNext(), "int.ics"); }
      catch (e) { return localPayload("ICS: " + e.message, "int.ics_error"); }
    }

    // Fun
    if (/^(?:barzelletta|battuta|joke)$/i.test(q)) {
      try { return localPayload(await joke(), "int.joke"); }
      catch (e) { return localPayload("Nessuna barzelletta ora.", "int.joke_error"); }
    }
    if (/^(?:trivia|quiz|domanda\s+random)$/i.test(q)) {
      try { return localPayload(await trivia(), "int.trivia"); }
      catch (e) { return localPayload("Trivia non disponibile.", "int.trivia_error"); }
    }
    if (/^(?:mio\s+ip|ip\s+pubblico|dove\s+sono\s+in\s+rete)$/i.test(q)) {
      try { return localPayload(await ipInfo(), "int.ip"); }
      catch (e) { return localPayload("IP: " + e.message, "int.ip_error"); }
    }

    return null;
  }

  function renderFields() {
    const c = load();
    const fields = [
      ["ai_key", "AI key gratis (Groq / Gemini / altro)", "password"],
      ["ai_base", "AI base URL (default Groq free)", "url"],
      ["ai_model", "Modello free (es. llama-3.1-8b-instant)", "text"],
      ["telegram_token", "Telegram bot token", "password"],
      ["telegram_chat", "Telegram chat id", "text"],
      ["discord_webhook", "Discord webhook URL", "url"],
      ["discord_webhook_2", "Discord webhook 2 (alt)", "url"],
      ["discord_username", "Discord webhook username", "text"],
      ["discord_avatar", "Discord avatar URL", "url"],
      ["discord_bot_token", "Discord bot token", "password"],
      ["discord_channel_id", "Discord channel id", "text"],
      ["discord_guild_id", "Discord server (guild) id", "text"],
      ["slack_webhook", "Slack webhook URL", "url"],
      ["todoist_token", "Todoist token", "password"],
      ["notion_token", "Notion token", "password"],
      ["notion_page", "Notion page id", "text"],
      ["github_token", "GitHub token", "password"],
      ["github_repo", "GitHub repo owner/name", "text"],
      ["ifttt_key", "IFTTT maker key", "password"],
      ["news_rss", "News RSS URL", "url"],
      ["ics_url", "Calendario ICS URL", "url"],
      ["translate_url", "LibreTranslate URL", "url"]
    ];
    return fields.map(function (f) {
      const val = c[f[0]] ? (f[2] === "password" ? "••••••••" : c[f[0]]) : "";
      return '<label style="display:block;margin:6px 0 2px;font-size:11px;color:var(--fog-dim)">' + f[1] + '</label>' +
        '<input data-intcfg="' + f[0] + '" type="' + (f[2] === "password" ? "password" : "text") + '" placeholder="' + f[1] + '" value="" style="width:100%;box-sizing:border-box" aria-label="' + f[1] + '">';
    }).join("") +
      '<p style="margin:6px 0 0;font-size:11px;color:var(--fog-dim)">Chiavi salvate: ' + (Object.keys(c).filter(k => c[k]).join(", ") || "nessuna") + '</p>';
  }

  function saveFromDom(root) {
    const cfg = load();
    (root || document).querySelectorAll("[data-intcfg]").forEach(function (el) {
      const k = el.getAttribute("data-intcfg");
      const v = (el.value || "").trim();
      if (v && v.indexOf("••") !== 0) cfg[k] = v;
    });
    save(cfg);
    return cfg;
  }

  function applyFreePreset(name) {
    const presets = (window.HUB_CONFIG && window.HUB_CONFIG.freeAiPresets) || {};
    const p = presets[name];
    if (!p) throw new Error("Preset sconosciuto: " + name);
    const cfg = load();
    if (p.ai_base) cfg.ai_base = p.ai_base;
    if (p.ai_model) cfg.ai_model = p.ai_model;
    save(cfg);
    return p;
  }

  // ---------- Backup cloud (rotte /v1/backup/* del Worker, database D1) ----------
  async function backupCall(path, opt) {
    const val = (id) => ((document.getElementById(id) || {}).value || "").trim();
    const base = (val("worker-url") || (window.HUB_CONFIG && window.HUB_CONFIG.workerUrl) || "").replace(/\/+$/, "");
    const token = val("worker-token");
    if (!base) throw new Error("URL del Worker mancante in Setup");
    if (!token) throw new Error("token del Worker mancante in Setup");
    let res;
    try {
      res = await fetch(base + path, Object.assign({}, opt, {
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }
      }));
    } catch (e) { throw new Error("Worker non raggiungibile"); }
    const j = await res.json().catch(() => null);
    if (!res.ok) throw new Error((j && j.error && j.error.message) || "HTTP " + res.status);
    if (!j) throw new Error("risposta del Worker non leggibile");
    return j;
  }
  window.JarvisBackup = {
    saveBrain: (brain) => backupCall("/v1/backup/brain", { method: "PUT", body: JSON.stringify({ brain: brain }) }),
    loadBrain: () => backupCall("/v1/backup/brain"),
    list: () => backupCall("/v1/backup/list")
  };

  window.JarvisIntegrations = {
    handle: handle,
    load: load,
    save: save,
    renderFields: renderFields,
    saveFromDom: saveFromDom,
    discordSend: discordSend,
    discordEmbed: discordEmbed,
    discordStatus: discordStatus,
    applyFreePreset: applyFreePreset,
    version: "3.8.9"
  };
})();
