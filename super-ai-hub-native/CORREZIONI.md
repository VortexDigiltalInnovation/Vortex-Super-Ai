# Correzioni 3.8.3 (23/12/2026)

## Fatto
- Token Worker rimosso da config.js; si inserisce in Setup e resta sul dispositivo.
- Gemini: gemini-2.0-flash (ritirato) -> gemini-3.8-flash. Verificare i limiti del piano gratuito.
- Todoist: REST v2 -> API v1.
- Azioni non di sola apertura/suggerimento: conferma imposta dal codice.
- AI irraggiungibile: nessuna risposta finta.
- photo.js e logo.jpg ripristinati dal repository Vortex-Super-Ai.

- Aggiunti sw.js (solo push), manifest e icone; campo Token Google in Setup.

## Da fare (fuori dallo zip)
1. Ruotare VORTEX_ACCESS_TOKEN: è pubblico nel repository Vortex-Super-Ai.
2. Google permanente e push: pubblicare jarvis-google (vedi il suo PUBBLICAZIONE.md).
3. Mancano native-perf.js, native-notify.js, r2-client.js (e nessun Worker ha rotte R2).
4. Sostituire il token unico condiviso con autenticazione per utente prima di distribuire l'app.
