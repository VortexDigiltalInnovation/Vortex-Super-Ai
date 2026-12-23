# Super AI Hub — v3.4.3 (Sentry + Foto)


## v3.4.3 — Riconnessione Google al comando

- Il token Google dura 1 ora e vive in sessionStorage: ogni volta che riapri la PWA sul telefono risulta scaduto. Prima Jarvis rispondeva solo «riconnetti in Setup».
- Ora «Briefing», «Leggi le email», «cosa ho in calendario» e simili provano a ripristinare la sessione da soli (richiesta silenziosa a Google, serve che Google sia già stato collegato una volta). Se il browser blocca la finestra (es. comando vocale senza tocco) resta il messaggio «Riconnetti» con il pulsante.
- Etichette di versione allineate (app, SW, config).

## v3.4.2 — Briefing operativo

- Briefing parlato strutturato: meteo, agenda, email non lette (con mittenti), promemoria, app.
- Pannello briefing con righe email cliccabili, pulsanti **Aggiorna / Apri Gmail / Calendario**.
- CTA «Collega Google» nel briefing se Client ID presente ma non autorizzato.
- Routine **mattina** di default: briefing + check-in Bio + promemoria email.
- «Apri le non lette» apre Gmail; elenco email suggerisce il comando di apertura.
- Versione **3.4.2** · SW **v45**.

## v3.4.1 — Briefing e email utili

- «Apri le email» / «Apri Gmail» apre davvero la inbox di Gmail in una nuova scheda e riassume le non lette.
- «Apri la mail di …» / «Leggi l’ultima» apre il messaggio specifico su Gmail e ne legge il contenuto.
- «Buongiorno» / «Prepara la giornata» / «Briefing» aggiorna subito meteo + Google (forzato) e genera il briefing locale (priorità su dati personali).
- Digest mattutino automatico (7–10): oltre alla notifica, se la scheda è visibile Jarvis parla il briefing.
- Versione app **3.4.1** · Service Worker **v44**.

Per le email serve ancora il collegamento Google (Client ID OAuth in Setup → Collegamenti, API Gmail + Calendar abilitate).


## Monitoraggio errori (Sentry)

### Attivazione
1. Crea un progetto **Browser JavaScript** su [sentry.io](https://sentry.io)
2. In `pwa/config.js` imposta:
```js
sentry: {
  enabled: true,
  dsn: "https://xxx@o0.ingest.sentry.io/0",
  environment: "production",
  tracesSampleRate: 0.1
}
```
3. Pubblica la PWA

Senza `dsn` (stringa vuota) **non** viene caricato alcuno script Sentry.

### Cosa intercetta
- Errori `window.error` e `unhandledrejection`
- Fallimenti backend (worker / agent) con tag `area: backend`
- Fallimenti registrazione Service Worker
- API helper: `jarvisReportError(err, context)`, `jarvisReportMessage(msg)`

### Privacy
- `sendDefaultPii: false` di default
- `beforeSend` rimuove header Authorization
- Release: `super-ai-hub@3.4.0`

### Setup UI
Pannello **Monitoraggio (Sentry)** con stato attivo/disattivato.

Service Worker **v43**.

## Foto → azioni (novità 3.4.0, pwa/photo.js)

Pulsante fotocamera accanto al microfono: scatta o scegli fino a 4 foto di un documento (foglio di terapia, prenotazione, locandina).
- Foto ridotta a 1800 px e ricodificata in JPEG (senza EXIF/GPS), inviata a `/v1/chat/completions` del worker con visione e JSON. Nessuna immagine viene salvata. Il worker non cambia.
- Schermata di verifica SEMPRE obbligatoria e modificabile: campi incerti evidenziati, orari non scritti sul foglio marcati «suggeriti», pulsanti attivi solo dopo la spunta «Ho controllato con il foglio originale».
- Azioni: eventi ricorrenti su Google Calendar (con «Annulla inserimento»), file `.ics`, nota in memoria.
- Consenso privacy al primo uso (a ogni uso con Privacy Stretta). La schermata ha la classe `sentry-block` così non finisce in eventuali Session Replay.
- Google Calendar richiede il Client ID OAuth (Setup); senza, usa il `.ics`.
- Test: `tests/photo.test.cjs` (logica), `tests/photo-ui.test.js` (Playwright, worker e Calendar simulati).

## Worker
`worker/agent.js` è la versione 1.2 (tool `news_search` e `fetch_page`). Il worker in produzione esegue ancora la 1.0: per attivarla va ripubblicato `agent.js` (modifica additiva, `main.js` è invariato).
