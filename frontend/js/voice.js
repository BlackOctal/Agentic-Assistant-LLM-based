/**
 * SYNCOS AI — voice.js v4.0
 *
 * STT: MediaRecorder + /api/voice/transcribe (faster-whisper base.en)
 * TTS: browser SpeechSynthesis (instant, no network delay)
 *
 * No Web Speech API / SpeechRecognition used anywhere.
 *
 * Two recording modes:
 *  1. startCommandRecording()  — called by wake word engine after "NOVA"
 *  2. toggleRecording()        — called by mic button
 *
 * Both modes: record until silence (2s) or max 12s, then POST to Whisper.
 */
class VoiceManager {
  constructor() {
    this.ttsEnabled    = true;
    this.isRecording   = false;
    this.isSpeaking    = false;
    this._audio        = null;

    // MediaRecorder state
    this._stream       = null;
    this._mediaRec     = null;
    this._audioChunks  = [];

    // Silence detection
    this._audioCtx     = null;
    this._analyser     = null;
    this._silTimer     = null;
    this._maxTimer     = null;

    Term?.log('info', 'STT: Whisper via /api/voice/transcribe | TTS: browser', 'voice');
  }

  // ── Manual mic button ───────────────────────────────────────────────────────

  toggleRecording() {
    this.isRecording ? this.stopRecording() : this.startCommandRecording();
  }

  // ── Start recording (used by both wake word and mic button) ─────────────────

  async startCommandRecording() {
    if (this.isRecording) return;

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
      Toast?.show('Mic access denied — allow in browser settings', 'error');
      window.App?.setOrbState('idle');
      window.SyncosWake?.resumeFromMic();
      return;
    }

    this._audioChunks = [];

    // Pick best supported MIME type
    const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus' : 'audio/webm';

    let rec;
    try {
      rec = new MediaRecorder(this._stream, { mimeType });
    } catch {
      rec = new MediaRecorder(this._stream);
    }

    rec.ondataavailable = (e) => { if (e.data.size > 0) this._audioChunks.push(e.data); };
    rec.onstop = () => this._onRecordingStop();

    rec.onerror = () => {
      this._cleanup();
      Toast?.show('Recording error — try again', 'error');
      window.SyncosWake?.resumeFromMic();
    };

    this._mediaRec = rec;
    rec.start(100);  // collect chunks every 100ms

    this.isRecording = true;
    document.getElementById('mic-btn')?.classList.add('recording');
    window.App?.setOrbState('listening');
    Term?.log('info', 'Recording command...', 'voice');

    // Silence detection + max duration timer
    this._setupSilenceDetection();
    this._maxTimer = setTimeout(() => this.stopRecording(), 12000);
  }

  // ── Stop and process ────────────────────────────────────────────────────────

  stopRecording() {
    if (!this.isRecording) return;
    clearTimeout(this._silTimer);
    clearTimeout(this._maxTimer);
    this._teardownSilenceDetection();
    if (this._mediaRec?.state === 'recording') {
      try { this._mediaRec.stop(); } catch {}
    }
  }

  async _onRecordingStop() {
    this.isRecording = false;
    document.getElementById('mic-btn')?.classList.remove('recording');
    this._releaseStream();

    const blob = new Blob(this._audioChunks, {
      type: this._audioChunks[0]?.type || 'audio/webm'
    });
    this._audioChunks = [];
    this._mediaRec = null;

    if (blob.size < 1000) {
      Toast?.show('No speech detected — try again', 'info');
      window.App?.setOrbState('idle');
      window.SyncosWake?.resumeFromMic();
      return;
    }

    // Send to Whisper
    window.App?.setOrbState('thinking');
    Term?.log('info', 'Transcribing with Whisper...', 'voice');

    try {
      const fd = new FormData();
      fd.append('audio', blob, 'command.webm');
      fd.append('language', 'en');

      const resp = await fetch('/api/voice/transcribe', { method: 'POST', body: fd });
      const data = await resp.json();

      if (data.text?.trim()) {
        const chatInput = document.getElementById('msg-input');
        if (chatInput) chatInput.value = data.text.trim();
        Term?.log('info', `Whisper: "${data.text.trim()}"`, 'voice');
        window.App?.sendFromVoice(data.text.trim());
      } else {
        Toast?.show('Could not understand — say "Hey NOVA" again', 'info');
        window.App?.setOrbState('idle');
      }
    } catch (e) {
      Toast?.show('Transcription failed: ' + e.message, 'error');
      window.App?.setOrbState('idle');
    }

    window.SyncosWake?.resumeFromMic();
  }

  // ── Silence detection via Web Audio AnalyserNode ────────────────────────────

  _setupSilenceDetection() {
    if (!this._stream) return;
    try {
      this._audioCtx = new AudioContext();
      this._analyser = this._audioCtx.createAnalyser();
      this._analyser.fftSize = 256;
      const src = this._audioCtx.createMediaStreamSource(this._stream);
      src.connect(this._analyser);

      const freqData = new Uint8Array(this._analyser.frequencyBinCount);
      let silenceMs = 0;
      const SILENCE_THRESHOLD = 6;   // below this avg = silence
      const SILENCE_STOP_MS   = 2000; // stop after 2s silence

      const check = () => {
        if (!this.isRecording) return;
        this._analyser.getByteFrequencyData(freqData);
        const avg = freqData.reduce((a, b) => a + b, 0) / freqData.length;

        if (avg < SILENCE_THRESHOLD) {
          silenceMs += 60;
          if (silenceMs >= SILENCE_STOP_MS) {
            this.stopRecording();
            return;
          }
        } else {
          silenceMs = 0;
        }
        this._silTimer = setTimeout(check, 60);
      };
      this._silTimer = setTimeout(check, 60);
    } catch {}
  }

  _teardownSilenceDetection() {
    clearTimeout(this._silTimer);
    if (this._audioCtx) {
      try { this._audioCtx.close(); } catch {}
      this._audioCtx = null;
      this._analyser = null;
    }
  }

  // ── Stream cleanup ──────────────────────────────────────────────────────────

  _releaseStream() {
    if (this._stream) {
      this._stream.getTracks().forEach(t => t.stop());
      this._stream = null;
    }
  }

  _cleanup() {
    this.isRecording = false;
    document.getElementById('mic-btn')?.classList.remove('recording');
    clearTimeout(this._silTimer);
    clearTimeout(this._maxTimer);
    this._teardownSilenceDetection();
    this._releaseStream();
    this._mediaRec  = null;
    this._audioChunks = [];
    window.App?.setOrbState('idle');
  }

  // ── TTS ─────────────────────────────────────────────────────────────────────

  async speak(rawText) {
    if (!this.ttsEnabled || !rawText || this.isSpeaking) return;
    const text = this._clean(rawText);
    if (!text) return;
    this.isSpeaking = true;
    window.App?.setOrbState('speaking');
    this._browserSpeak(text);
  }

  _browserSpeak(text) {
    if (!window.speechSynthesis) {
      this.isSpeaking = false;
      window.App?.setOrbState('idle');
      return;
    }
    window.speechSynthesis.cancel();

    const go = () => {
      const utt = new SpeechSynthesisUtterance(text);
      utt.rate = 1.0; utt.pitch = 1.0; utt.volume = 1.0;
      const voices = window.speechSynthesis.getVoices();
      const best = voices.find(v => v.lang.startsWith('en-US') && v.name.includes('Google'))
                || voices.find(v => v.lang === 'en-US')
                || voices.find(v => v.lang.startsWith('en'));
      if (best) utt.voice = best;
      utt.onend  = () => { this.isSpeaking = false; window.App?.setOrbState('idle'); };
      utt.onerror = () => { this.isSpeaking = false; window.App?.setOrbState('idle'); };
      window.speechSynthesis.speak(utt);
    };

    window.speechSynthesis.getVoices().length > 0
      ? go()
      : (window.speechSynthesis.onvoiceschanged = () => {
          window.speechSynthesis.onvoiceschanged = null; go();
        });
  }

  // Legacy: play base64 audio from backend TTS
  async _playB64(b64) {
    return new Promise(resolve => {
      try {
        const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        const url   = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
        this._audio = new Audio(url);
        const done = (ok) => {
          URL.revokeObjectURL(url);
          this._audio = null;
          this.isSpeaking = false;
          window.App?.setOrbState('idle');
          resolve(ok);
        };
        this._audio.onended = () => done(true);
        this._audio.onerror = () => done(false);
        this._audio.play().catch(() => done(false));
      } catch {
        this.isSpeaking = false;
        window.App?.setOrbState('idle');
        resolve(false);
      }
    });
  }

  stopAudio() {
    if (this._audio) { this._audio.pause(); this._audio = null; }
    window.speechSynthesis?.cancel();
    this.isSpeaking = false;
  }

  setTTSEnabled(v) { this.ttsEnabled = v; if (!v) this.stopAudio(); }
  getTTSEnabled()  { return this.ttsEnabled; }

  _clean(text) {
    return text
      .replace(/```[\s\S]*?```/g, 'code block.')
      .replace(/`[^`]+`/g, '')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/\*([^*]+)\*/g, '$1')
      .replace(/^#{1,6}\s+/gm, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[-*+] /g, '')
      .replace(/\n{2,}/g, '. ')
      .replace(/\n/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim()
      .split(/\s+/).slice(0, 50).join(' ');
  }
}

document.addEventListener('DOMContentLoaded', () => { window.Voice = new VoiceManager(); });
