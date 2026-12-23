# Pubblicare jarvis-google (circa 15 minuti)
1. `npx wrangler login`
2. `npx wrangler d1 create jarvis-google` -> copia database_id in wrangler.toml
3. `npx wrangler d1 execute jarvis-google --remote --file=schema.sql`
4. `node genera-chiavi.mjs`, poi `npx wrangler secret put NOME` per: HUB_TOKEN, ENC_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:tua@email), OWNER_EMAIL (il tuo Gmail), GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
5. `npx wrangler deploy`
6. Google Cloud Console, client OAuth "Applicazione web": URI di reindirizzamento `https://jarvis-google.<tuo-sottodominio>.workers.dev/auth/google/callback`. Abilita Gmail API e Calendar API.
7. Nell'app: `googleWorkerUrl` in config.js; in Setup incolla HUB_TOKEN in "Token Google".

Se l'app non è su vortexdigiltalinnovation.github.io, cambia ALLOWED_ORIGIN.
Con lo stato "Testing" del consenso OAuth, Google fa scadere il collegamento dopo 7 giorni.
Test locale: `npm i miniflare@4 && node test/run.mjs`
Limiti: un solo proprietario; niente R2 né invio push programmato.
