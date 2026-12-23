# Correzioni 3.8.3 (23/12/2026)

## Fatto
- Token Worker rimosso da config.js; si inserisce in Setup e resta sul dispositivo.
- Gemini: gemini-2.0-flash (ritirato) -> gemini-3.8-flash. Verificare i limiti del piano gratuito.
- Todoist: REST v2 -> API v1.
- Azioni non di sola apertura/suggerimento: conferma imposta dal codice.
- AI irraggiungibile: nessuna risposta finta.
- photo.js e logo.jpg ripristinati dal repository Vortex-Super-Ai.

## Da fare (fuori dallo zip)
1. Ruotare VORTEX_ACCESS_TOKEN: è pubblico nel repository Vortex-Super-Ai.
2. Il Worker non ha /auth/google, /google/briefing, /push: Google permanente e push non funzionano.
3. Mancano native-perf.js, native-notify.js, r2-client.js (e il Worker non ha rotte R2).
4. Sostituire il token unico condiviso con autenticazione per utente prima di distribuire l'app.
