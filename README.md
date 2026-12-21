# Super AI Hub — v3.3.3 (Sentry)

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
- Release: `super-ai-hub@3.3.3`

### Setup UI
Pannello **Monitoraggio (Sentry)** con stato attivo/disattivato.

Service Worker **v42**.
