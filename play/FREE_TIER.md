# Jarvis con soli profili AI gratuiti

## Cosa è sempre gratis (niente AI cloud)

- Riepilogo mattutino (Gmail + Calendar via Worker)
- Home Assistant / Alexa via HA
- Controllo Android e app
- Notifiche push
- Discord / Telegram webhook (infra tua)
- Wikipedia, crypto, notizie RSS, meteo
- Backup R2

La maggior parte di Jarvis **non dipende** da ChatGPT a pagamento.

## AI opzionale free

| Provider | Dove | Note |
|----------|------|------|
| **Groq** | console.groq.com | Veloce, free tier, modello `llama-3.1-8b-instant` |
| **Gemini** | aistudio.google.com | Free tier con limiti giornalieri |
| **Worker** | il tuo bitter-lab | Se hai già Gemini/Groq come secret sul Worker |
| **OpenJarvis locale** | localhost:8000 | Zero cloud se lo fai girare sul PC |

In app: **Preset Groq free** o **Preset Gemini free** → incolla solo la key → Salva.

## Cosa evitare

- Non serve OpenAI a pagamento
- Non attivare Sentry a pagamento (disattivato di default)
- Rate limit free: timeout corti, comandi strutturati (luci, briefing) senza LLM

## Consiglio pratico

1. Usa i **comandi diretti** («accendi luce», «buongiorno», «invia su discord»)
2. L’AI free solo per «chiedi all’ai: …» / spiegazioni
3. Se finisci il quota free, Jarvis continua su logica locale
