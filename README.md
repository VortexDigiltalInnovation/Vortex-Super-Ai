# Super AI Hub — Intelligent Hybrid + Memory Sync

Versione **2.16-memory**: router ibrido OpenJarvis ↔ Worker + **memoria unificata**.

## Architettura

```
┌─────────────────────────────────────────────────────────┐
│                      Super AI Hub PWA                     │
│  ┌──────────────┐   Intelligent Router   ┌────────────┐ │
│  │ localStorage │◄──── Memory Bridge ────►│ OpenJarvis │ │
│  │ notes +      │   push / search / sync  │ /v1/memory │ │
│  │ reminders    │                         │  store     │ │
│  └──────────────┘                         │  search    │ │
│         │                                 └─────┬──────┘ │
│         │  contesto arricchito                  │        │
│         ▼                                       ▼        │
│     system prompt  ────────────────►  LLM (locale o cloud)│
└─────────────────────────────────────────────────────────┘
```

### Memoria: come funziona

| Direzione | Quando | Cosa |
|-----------|--------|------|
| **PWA → OpenJarvis** | Nuova nota / promemoria, o pulsante «Sincronizza» | `POST /v1/memory/store` con source `super-ai-hub/note\|reminder` |
| **OpenJarvis → PWA** | Ogni chiamata al modello | `POST /v1/memory/search` e risultati iniettati nel system prompt |
| **Locale always-on** | Sempre | note + promemoria restano in `localStorage` anche senza OpenJarvis |

### Router intelligente (invariato)

1. OpenJarvis locale se disponibile e query adatta  
2. Worker `jarvis-agent` (Gemini + tool meteo/web/ora)  
3. Mock offline  

## Avvio rapido

```bash
# OpenJarvis (opzionale ma consigliato)
curl -fsSL https://open-jarvis.github.io/OpenJarvis/install.sh | bash
jarvis serve --port 8000 --agent orchestrator

# PWA: pubblica la cartella pwa/
```

In Setup scegli **Auto (intelligente)** e premi **Test**.  
Nella sezione Memoria vedrai lo stato di sync e il pulsante **Sincronizza con OpenJarvis**.

## Config (`config.js`)

```js
openJarvis: {
  enabled: true,
  baseUrl: "http://localhost:8000",
  memoryStorePath: "/v1/memory/store",
  memorySearchPath: "/v1/memory/search",
  memoryStatsPath: "/v1/memory/stats",
  memorySync: true,   // false = solo memoria locale PWA
  // ...
}
```

## File

| Path | Ruolo |
|------|--------|
| `pwa/config.js` | Worker + OpenJarvis + memory paths |
| `pwa/index.html` | Router, memory bridge, UI sync |
| `pwa/sw.js` | Cache v29 |
| `worker/*` | Invariato |

## Test memoria

1. Con OpenJarvis spento: «Ricordati che odio il caffè» → salvato in locale  
2. Avvia `jarvis serve` → premi **Sincronizza con OpenJarvis**  
3. «Cosa ricordi sul caffè?» → il contesto include anche risultati dalla search OpenJarvis  
4. Nuove note vengono pushate in automatico (best-effort)  

