/**
 * SYNCOS AI — wake_word.js v4.0
 *
 * Completely new approach — NO Web Speech API / SpeechRecognition.
 * Uses MediaRecorder to capture 2-second audio chunks continuously,
 * sends each chunk to /api/voice/wake_detect (faster-whisper tiny.en),
 * and triggers NOVA activation when detected.
 *
 * Flow:
 *   [passive loop]  →  record 2s  →  POST /api/voice/wake_detect
 *                                         ↓  detected=true
 *   [wake]          →  chime + greet  →  Voice.startCommandRecording()
 *                                         ↓  command recorded
 *   [resume]        →  restart passive loop
 */
class SyncosWakeWord {
  constructor() {
    this.userName  = 'Janidu';
    this.greetings = [
      `Hey ${this.userName}! NOVA online.`,
      `NOVA ready, ${this.userName}. What do you need?`,
      `Hi ${this.userName}! NOVA is listening.`,
      `Yes ${this.userName}, NOVA here. Go ahead.`,
      `NOVA activated. What can I do for you, ${this.userName}?`,
    ];

    this._active      = false;   // passive loop running
    this._awake       = false;   // currently in command mode
    this._busy        = false;   // HTTP request in flight (prevent overlap)
    this._stream      = null;    // MediaStream from getUserMedia
    this._mediaRec    = null;    // MediaRecorder instance
    this._recTimer    = null;    // setTimeout for stopping recorder
    this._whisperOk   = null;    // null=unknown, true/false after first check
    this._retryDelay  = 500;     // ms — grows on error, resets on success
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  async start() {
    if (this._active) return true;

    // Check Whisper availability once
    if (this._whisperOk === null) {
      await this._checkWhisper();
    }
    if (!this._whisperOk) {
      this._setBar('error');
      return false;
    }

    // Request microphone access
    try {
      this._stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      });
    } catch (e) {
      Toast?.show('Mic access denied — allow mic in browser settings', 'error');
      this._setBar('error');
      return false;
    }

    this._active     = true;
    this._awake      = false;
    this._busy       = false;
    this._retryDelay = 500;

    this._setBar('passive');
    Term?.log('info', 'Wake word active — NOVA listening via Whisper', 'nova');
    this._captureChunk();
    return true;
  }

  stop() {
    this._active = false;
    this._awake  = false;
    clearTimeout(this._recTimer);
    this._stopRecorder();
    this._releaseStream();
    this._setBar('off');
  }

  toggle() {
    if (this._active) {
      this.stop();
      Toast?.show('Wake word disabled', 'info');
    } else {
      this.start();
    }
  }

  triggerManual() {
    if (!this._awake) this._onWake();
  }

  // Called by voice.js after mic recording finishes (so we don't clash)
  pauseForMic()   { /* stream stays open — we just stop the capture loop */ }
  resumeFromMic() {
    this._awake = false;
    this._setBar('passive');
    // Short delay so voice.js can fully release before we start recording again
    if (this._active) setTimeout(() => this._captureChunk(), 800);
  }

  // ── Whisper health check ────────────────────────────────────────────────────

  async _checkWhisper() {
    try {
      const r = await fetch('/api/voice/whisper_status');
      const d = await r.json();
      this._whisperOk = d.wake_model_ready === true;
      if (!this._whisperOk) {
        Toast?.show(
          'Whisper not ready. Run: pip install faster-whisper  (models download on first run)',
          'error', 7000
        );
      }
    } catch {
      this._whisperOk = false;
    }
  }

  // ── Passive capture loop ────────────────────────────────────────────────────

  _captureChunk() {
    if (!this._active || this._awake || this._busy) return;
    if (!this._stream?.active) {
      // Stream died — try to restart
      this._releaseStream();
      this.stop();
      setTimeout(() => this.start(), 2000);
      return;
    }

    const chunks = [];
    let rec;
    try {
      // Chrome supports audio/webm (opus codec)
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus' : 'audio/webm';
      rec = new MediaRecorder(this._stream, { mimeType });
    } catch (e) {
      // Fallback: default codec
      try { rec = new MediaRecorder(this._stream); }
      catch { this._scheduleRetry(); return; }
    }

    rec.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };

    rec.onstop = async () => {
      this._mediaRec = null;
      if (!this._active || this._awake) return;

      const blob = new Blob(chunks, { type: chunks[0]?.type || 'audio/webm' });

      // Skip near-silent chunks (< 1KB = basically silence)
      if (blob.size < 1024) {
        this._scheduleNext(300);
        return;
      }

      // Send to Whisper wake detector
      this._busy = true;
      try {
        const fd = new FormData();
        fd.append('audio', blob, 'wake.webm');
        const resp  = await fetch('/api/voice/wake_detect', { method: 'POST', body: fd });
        const data  = await resp.json();

        if (data.detected) {
          this._retryDelay = 500;
          this._busy = false;
          this._onWake();
          return;
        }

        if (data.error) {
          console.warn('[NOVA wake]', data.error);
          this._retryDelay = Math.min(this._retryDelay * 1.5, 5000);
        } else {
          this._retryDelay = 500;
        }
      } catch (e) {
        this._retryDelay = Math.min(this._retryDelay * 1.5, 5000);
      }

      this._busy = false;
      if (this._active && !this._awake) this._scheduleNext(100);
    };

    rec.onerror = () => {
      this._mediaRec = null;
      this._busy = false;
      this._scheduleRetry();
    };

    this._mediaRec = rec;
    rec.start();

    // Stop after 2 seconds — send chunk to Whisper
    this._recTimer = setTimeout(() => {
      try { rec.stop(); } catch {}
    }, 2000);
  }

  _scheduleNext(delay = 100) {
    if (this._active && !this._awake)
      setTimeout(() => this._captureChunk(), delay);
  }

  _scheduleRetry() {
    this._retryDelay = Math.min(this._retryDelay * 2, 8000);
    this._scheduleNext(this._retryDelay);
  }

  // ── Wake sequence ───────────────────────────────────────────────────────────

  _onWake() {
    if (this._awake) return;
    this._awake = true;
    this._stopRecorder();
    this._setBar('active');

    this._chime();
    const greeting = this.greetings[Math.floor(Math.random() * this.greetings.length)];
    window.App?.appendBotMessage(greeting, 'openclaw');
    Term?.log('info', `NOVA wake detected — greeting ${this.userName}`, 'nova');

    // Start command recording after TTS (or after 4s fallback)
    const startCmd = () => {
      this._setBar('listening');
      window.Voice?.startCommandRecording();
    };
    const fallback = setTimeout(startCmd, 4000);
    this._speak(greeting, () => { clearTimeout(fallback); startCmd(); });
  }

  // ── Stream / recorder cleanup ───────────────────────────────────────────────

  _stopRecorder() {
    clearTimeout(this._recTimer);
    if (this._mediaRec) {
      try { this._mediaRec.stop(); } catch {}
      this._mediaRec = null;
    }
  }

  _releaseStream() {
    if (this._stream) {
      this._stream.getTracks().forEach(t => t.stop());
      this._stream = null;
    }
  }

  // ── Audio feedback ──────────────────────────────────────────────────────────

  _chime() {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      [[523, 0], [659, 0.12], [784, 0.24]].forEach(([freq, delay]) => {
        const osc  = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain); gain.connect(ctx.destination);
        osc.frequency.value = freq; osc.type = 'sine';
        const t = ctx.currentTime + delay;
        gain.gain.setValueAtTime(0, t);
        gain.gain.linearRampToValueAtTime(0.2, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        osc.start(t); osc.stop(t + 0.22);
      });
    } catch {}
  }

  _speak(text, onEnd) {
    if (!window.speechSynthesis) { onEnd?.(); return; }
    window.speechSynthesis.cancel();
    const go = () => {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 0.95; u.pitch = 1; u.volume = 1;
      const voices = window.speechSynthesis.getVoices();
      const best = voices.find(v => v.lang.startsWith('en-US') && v.name.includes('Google'))
                || voices.find(v => v.lang === 'en-US')
                || voices.find(v => v.lang.startsWith('en'));
      if (best) u.voice = best;
      u.onend = u.onerror = () => onEnd?.();
      window.speechSynthesis.speak(u);
    };
    window.speechSynthesis.getVoices().length > 0
      ? go()
      : (window.speechSynthesis.onvoiceschanged = () => {
          window.speechSynthesis.onvoiceschanged = null; go();
        });
  }

  // ── Status bar ──────────────────────────────────────────────────────────────

  _setBar(status) {
    const bar   = document.getElementById('syncos-bar');
    const label = document.getElementById('syncos-bar-label');
    if (bar) bar.className = status;
    if (label) {
      const labels = {
        passive:   'Listening for "Hey NOVA"',
        active:    'NOVA detected!',
        listening: 'Listening for your command...',
        off:       'Click to enable voice',
        error:     'Whisper not ready — check backend',
      };
      label.textContent = labels[status] || status;
    }
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  window.SyncosWake = new SyncosWakeWord();

  // Auto-start on first user interaction (mic permission needs a gesture)
  const autoStart = () => {
    if (!window.SyncosWake._active) window.SyncosWake.start();
    document.removeEventListener('click', autoStart);
  };
  document.addEventListener('click', autoStart);
});
