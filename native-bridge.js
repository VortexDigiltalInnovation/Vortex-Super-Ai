// Solo nell'app Android: voce e notifiche native.
// La voce imita le API del browser (SpeechRecognition, speechSynthesis), così il resto dell'app non cambia.
(function () {
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;
  const P = C.Plugins || {};
  const define = (name, value) => Object.defineProperty(window, name, { configurable: true, writable: true, value });

  /* ---- Riconoscimento vocale ---- */
  const SR = P.SpeechRecognition;
  if (SR) {
    let active = null; // una sola sessione nativa alla volta
    let queue = Promise.resolve();
    const errorCode = (msg) => {
      const m = String(msg || "").toLowerCase();
      if (m.includes("permission")) return "not-allowed";
      if (m.includes("no match") || m.includes("no speech")) return "no-speech";
      if (m.includes("network") || m.includes("server")) return "network";
      if (m.includes("audio")) return "audio-capture";
      if (m.includes("language")) return "language-not-supported";
      if (m.includes("busy") || m.includes("client side")) return "aborted";
      return m || "aborted";
    };
    class NativeRecognition {
      start() {
        if (active === this) throw new Error("già avviato");
        if (active) active.stop();
        active = this;
        this._done = false;
        queue = queue.then(() => this._run()).catch(() => {});
      }
      stop() {
        if (this._done) return;
        if (!this._listening) return this._finish();
        SR.stop().catch(() => {});
        // se dopo lo stop non arriva nessun risultato, chiude comunque
        this._timer = setTimeout(() => this._finish(), 2500);
      }
      abort() { this.stop(); }
      _emit(name, ev) { try { if (this[name]) this[name](ev); } catch (e) { console.error(e); } }
      _finish() {
        if (this._done) return;
        this._done = true;
        this._listening = false;
        clearTimeout(this._timer);
        if (active === this) active = null;
        if (this._release) this._release();
        this._emit("onend");
      }
      async _run() {
        if (this._done) return;
        const released = new Promise((res) => { this._release = res; });
        try {
          let perm = await SR.checkPermissions();
          if (perm.speechRecognition !== "granted") perm = await SR.requestPermissions();
          if (perm.speechRecognition !== "granted") throw new Error("permission denied");
          if (!(await SR.available()).available) throw new Error("Riconoscimento vocale assente: installa o attiva l'app Google");
          if (this._done) return;
          this._listening = true;
          this._emit("onstart");
          SR.start({ language: this.lang || "it-IT", maxResults: this.maxAlternatives || 1, partialResults: false, popup: false })
            .then((r) => {
              const matches = (r && r.matches) || [];
              if (!this._done && matches.length) {
                const result = [{ transcript: matches[0], confidence: 1 }];
                result.isFinal = true;
                this._emit("onresult", { resultIndex: 0, results: [result] });
              }
            })
            .catch((e) => { if (!this._done) this._emit("onerror", { error: errorCode(e && e.message) }); })
            .finally(() => this._finish());
          // sicurezza: il plugin non deve lasciare la sessione appesa
          this._timer = setTimeout(() => this.stop(), 20000);
        } catch (e) {
          this._emit("onerror", { error: errorCode(e && e.message) });
          this._finish();
        }
        await released;
      }
    }
    define("SpeechRecognition", NativeRecognition);
    define("webkitSpeechRecognition", NativeRecognition);
  }

  /* ---- Sintesi vocale ---- */
  const TTS = P.TextToSpeech;
  if (TTS) {
    let turn = 0;
    let chain = Promise.resolve();
    define("SpeechSynthesisUtterance", function (text) { this.text = text; this.lang = "it-IT"; this.rate = 1; this.pitch = 1; });
    define("speechSynthesis", {
      getVoices: () => [],
      cancel() { turn++; chain = chain.then(() => TTS.stop()).catch(() => {}); },
      speak(u) {
        const mine = ++turn;
        chain = chain.then(() => {
          if (mine !== turn) return;
          // non si aspetta la fine dentro la catena, altrimenti cancel() non potrebbe interrompere
          TTS.speak({ text: String(u.text), lang: u.lang, rate: u.rate, pitch: u.pitch, queueStrategy: 0 })
            .then(() => u.onend && u.onend())
            .catch(() => u.onerror && u.onerror());
        }).catch(() => {});
      }
    });
  }

  /* ---- Push (presente solo se l'APK è compilato con Firebase) ---- */
  const Push = P.PushNotifications;
  if (Push) {
    window.JarvisPush = {
      async token() {
        let perm = await Push.checkPermissions();
        if (perm.receive !== "granted") perm = await Push.requestPermissions();
        if (perm.receive !== "granted") return null;
        return new Promise((resolve) => {
          const done = (v) => { clearTimeout(timer); resolve(v); };
          const timer = setTimeout(() => done(null), 15000);
          Promise.all([
            Push.addListener("registration", (t) => done(t.value)),
            Push.addListener("registrationError", (e) => { console.error("Push:", e.error); done(null); })
          ]).then(() => Push.register()).catch((e) => { console.error("Push:", e); done(null); });
        });
      }
    };
  }

  /* ---- Notifiche ---- */
  const N = P.LocalNotifications;
  if (!N) return;
  // id stabile ricavato da una chiave: riprogrammare la stessa voce non crea doppioni
  const idFor = (key) => { let h = 0; for (const c of key) h = (h * 31 + c.charCodeAt(0)) | 0; return (Math.abs(h) % 2e9) + 1; };
  let syncChain = Promise.resolve();
  let lastSignature = "";

  window.JarvisNativeNotify = {
    scheduled: false, // true quando le notifiche future sono programmate nel sistema
    async requestPermissions() {
      const r = await N.requestPermissions();
      return { local: r.display === "granted", push: false };
    },
    async registerPush() {},
    local(title, body) {
      N.schedule({ notifications: [{ id: Math.floor(Math.random() * 2e9), title: String(title), body: String(body || "") }] }).catch(() => {});
    },
    // items: [{ key, at (ms), title, body }] — sostituisce tutte le notifiche programmate in precedenza
    sync(items) {
      syncChain = syncChain.then(async () => {
        const list = items.filter((i) => i.at > Date.now() + 1000).sort((a, b) => a.at - b.at).slice(0, 60);
        const signature = JSON.stringify(list);
        if (signature === lastSignature) return;
        let perm = await N.checkPermissions();
        if (String(perm.display).startsWith("prompt") && list.length) perm = await N.requestPermissions();
        this.scheduled = perm.display === "granted";
        if (!this.scheduled) return;
        const old = (await N.getPending()).notifications || [];
        if (old.length) await N.cancel({ notifications: old.map((n) => ({ id: n.id })) });
        if (list.length) {
          await N.schedule({
            notifications: list.map((i) => ({
              id: idFor(i.key), title: String(i.title), body: String(i.body || ""),
              schedule: { at: new Date(i.at), allowWhileIdle: true }
            }))
          });
        }
        lastSignature = signature;
      }).catch((e) => { this.scheduled = false; lastSignature = ""; console.error("Notifiche:", e); });
      return syncChain;
    }
  };
})();
