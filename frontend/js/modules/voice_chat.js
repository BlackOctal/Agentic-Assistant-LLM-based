/**
 * SYNCOS AI — Voice Chat Module
 *
 * Canvas orb reacts to mic amplitude in real-time.
 * Loop: listen → Whisper STT → /api/chat stream → TTS speak → listen again.
 * Auto-stops after 1.5s of silence.
 */

// ── Orb Renderer ──────────────────────────────────────────────────────────────

class OrbRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx    = canvas.getContext('2d');
    this.state  = 'idle';
    this._amp   = 0;
    this._ampT  = 0;
    this._t     = 0;
    this._raf   = null;
  }

  start() {
    const tick = (ts) => {
      this._t = ts / 1000;
      this._draw();
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  stop() {
    if (this._raf) { cancelAnimationFrame(this._raf); this._raf = null; }
  }

  setState(s)     { this.state = s; }
  setAmplitude(a) { this._ampT = Math.min(Math.max(a, 0), 1); }

  _draw() {
    const { ctx, canvas } = this;
    // Canvas is 300×300 — use those directly as the coordinate space
    const W = canvas.width;   // 300
    const H = canvas.height;  // 300
    const cx = W / 2, cy = H / 2;
    const t = this._t;

    this._amp += (this._ampT - this._amp) * 0.15;
    const amp = this._amp;

    ctx.clearRect(0, 0, W, H);

    const BASE = 72; // orb radius in canvas units

    const PAL = {
      idle:      { c1: '#3b0764', c2: '#7c3aed', rgb: '124,58,237' },
      listening: { c1: '#14532d', c2: '#22c55e', rgb: '34,197,94'  },
      thinking:  { c1: '#78350f', c2: '#f59e0b', rgb: '245,158,11' },
      speaking:  { c1: '#0c4a6e', c2: '#38bdf8', rgb: '56,189,248' },
    };
    const p = PAL[this.state] || PAL.idle;

    // Glow halo
    const glowR = BASE * 1.35 + (this.state === 'listening' ? amp * BASE * 0.55 : 0);
    const gGrad = ctx.createRadialGradient(cx, cy, BASE * 0.4, cx, cy, glowR + BASE * 0.9);
    gGrad.addColorStop(0, `rgba(${p.rgb},0.20)`);
    gGrad.addColorStop(1, `rgba(${p.rgb},0)`);
    ctx.beginPath(); ctx.arc(cx, cy, glowR + BASE * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = gGrad; ctx.fill();

    // Ripple rings
    for (let i = 4; i >= 1; i--) {
      let ra;
      switch (this.state) {
        case 'listening': ra = amp * (1 - (i - 1) / 4) * 0.85; break;
        case 'speaking':  ra = (Math.sin(t * 4.2 + i * 0.85) * 0.5 + 0.5) * 0.38; break;
        case 'thinking':  ra = (Math.sin(t * 1.7 + i * 0.7)  * 0.5 + 0.5) * 0.20; break;
        default:          ra = (Math.sin(t * 0.85 + i * 0.5) * 0.5 + 0.5) * 0.09; break;
      }
      if (ra < 0.015) continue;
      const ringR = BASE + i * BASE * 0.28 * ra + 4;
      const opa   = Math.max(0, (ra * 0.55) / Math.sqrt(i));
      ctx.beginPath(); ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${p.rgb},${opa.toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Core sphere
    const orbR  = BASE + (this.state === 'listening' ? amp * BASE * 0.16 : 0);
    const oGrad = ctx.createRadialGradient(
      cx - orbR * 0.35, cy - orbR * 0.35, orbR * 0.05,
      cx, cy, orbR
    );
    oGrad.addColorStop(0, this.state === 'idle' ? '#c4b5fd' : p.c2);
    oGrad.addColorStop(0.55, p.c2);
    oGrad.addColorStop(1, p.c1);
    ctx.beginPath(); ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
    ctx.fillStyle = oGrad; ctx.fill();

    // Glass highlight
    const hGrad = ctx.createRadialGradient(
      cx - orbR * 0.35, cy - orbR * 0.35, 0,
      cx - orbR * 0.35, cy - orbR * 0.35, orbR * 0.62
    );
    hGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
    hGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath(); ctx.arc(cx, cy, orbR, 0, Math.PI * 2);
    ctx.fillStyle = hGrad; ctx.fill();

    // Thinking: rotating arcs
    if (this.state === 'thinking') {
      const a = t * 3.6;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(cx, cy, orbR + 14, a, a + Math.PI * 1.3);
      ctx.strokeStyle = p.c2; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, orbR + 14, a + Math.PI, a + Math.PI * 1.7);
      ctx.strokeStyle = `rgba(${p.rgb},0.4)`; ctx.lineWidth = 2; ctx.stroke();
    }
  }
}


// ── Voice Chat Module ─────────────────────────────────────────────────────────

class VoiceChatModule {
  constructor() {
    this._orb       = null;
    this._state     = 'idle';
    this._running   = false;
    this._stream    = null;    // held for entire session
    this._audioCtx  = null;   // held for entire session
    this._analyser  = null;
    this._mediaRec  = null;
    this._chunks    = [];
    this._silMs     = 0;
    this._silTimer  = null;
    this._maxTimer  = null;
    this._provider  = 'local';
    this._model     = '';
    this._sessionId = '';
    this._bound     = false;

    this.SILENCE_THRESHOLD = 8;    // avg energy below this = silent
    this.SILENCE_STOP_MS   = 1500; // stop recording after 1.5s silence
    this.MAX_RECORD_MS     = 30000;
  }

  // ── Lifecycle ──────────────────────────────────────────────────────────────

  onActivate() {
    if (!this._orb) this._initOrb();
    if (!this._bound) this._bindControls();
    this._populateModels();
  }

  onDeactivate() {
    if (this._running) this.stopSession();
  }

  // ── Orb ────────────────────────────────────────────────────────────────────

  _initOrb() {
    const canvas = document.getElementById('vc-orb');
    if (!canvas) return;
    // Use canvas at its native 300×300 resolution — no DPR scaling
    this._orb = new OrbRenderer(canvas);
    this._orb.start();
  }

  // ── Controls ───────────────────────────────────────────────────────────────

  _bindControls() {
    this._bound = true;

    document.getElementById('vc-start-btn')?.addEventListener('click', () => {
      this._running ? this.stopSession() : this.startSession();
    });

    document.getElementById('vc-provider')?.addEventListener('change', (e) => {
      this._provider = e.target.value;
    });

    document.getElementById('vc-model')?.addEventListener('change', (e) => {
      this._model = e.target.value;
    });

    document.getElementById('vc-clear-btn')?.addEventListener('click', () => {
      const t = document.getElementById('vc-transcript');
      if (t) t.innerHTML = '';
    });
  }

  // ── Session ────────────────────────────────────────────────────────────────

  async startSession() {
    if (this._running) return;

    this._setStatus('Requesting microphone...');

    // Acquire mic once for the whole session
    try {
      this._stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000, channelCount: 1,
          echoCancellation: true, noiseSuppression: true, autoGainControl: true,
        }
      });
    } catch {
      Toast?.show('Microphone access denied — allow mic in browser settings', 'error');
      this._setStatus('Ready — click Start to begin');
      return;
    }

    // AudioContext + analyser node for amplitude (shared for session)
    this._audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    this._analyser = this._audioCtx.createAnalyser();
    this._analyser.fftSize = 256;
    this._audioCtx.createMediaStreamSource(this._stream).connect(this._analyser);

    this._running   = true;
    this._sessionId = 'vc_' + Date.now();
    this._updateBtn(true);
    this._listen();
  }

  stopSession() {
    this._running = false;

    clearTimeout(this._silTimer);
    clearTimeout(this._maxTimer);

    if (this._mediaRec?.state === 'recording') {
      try { this._mediaRec.stop(); } catch {}
    }
    this._mediaRec = null;
    this._chunks   = [];

    if (this._audioCtx) {
      try { this._audioCtx.close(); } catch {}
      this._audioCtx = null;
      this._analyser = null;
    }
    if (this._stream) {
      this._stream.getTracks().forEach(t => t.stop());
      this._stream = null;
    }

    window.speechSynthesis?.cancel();
    if (this._orb) this._orb.setAmplitude(0);
    this._setState('idle');
    this._setStatus('Ready — click Start to begin');
    this._updateBtn(false);
  }

  // ── Listen cycle ───────────────────────────────────────────────────────────

  _listen() {
    if (!this._running || !this._stream?.active) return;

    this._chunks = [];
    this._silMs  = 0;

    const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
      ? 'audio/webm;codecs=opus' : 'audio/webm';
    let rec;
    try { rec = new MediaRecorder(this._stream, { mimeType: mime }); }
    catch { rec = new MediaRecorder(this._stream); }

    rec.ondataavailable = (e) => { if (e.data.size > 0) this._chunks.push(e.data); };
    rec.onstop   = () => this._onStopped();
    rec.onerror  = () => { this._mediaRec = null; this._chunks = []; this._scheduleRetry(); };
    rec.start(100);
    this._mediaRec = rec;

    this._setState('listening');
    this._setStatus('Listening...');
    this._monitorAmp();
    this._maxTimer = setTimeout(() => this._stopRec(), this.MAX_RECORD_MS);
  }

  _monitorAmp() {
    if (!this._running || this._state !== 'listening' || !this._analyser) return;

    const data = new Uint8Array(this._analyser.frequencyBinCount);
    this._analyser.getByteFrequencyData(data);
    const avg = data.reduce((a, b) => a + b, 0) / data.length;

    if (this._orb) this._orb.setAmplitude(Math.min(avg / 60, 1));

    if (avg < this.SILENCE_THRESHOLD) {
      this._silMs += 55;
      if (this._silMs >= this.SILENCE_STOP_MS) { this._stopRec(); return; }
      const left = ((this.SILENCE_STOP_MS - this._silMs) / 1000).toFixed(1);
      this._setStatus(`Listening... (${left}s silence)`);
    } else {
      this._silMs = 0;
      this._setStatus('Listening...');
    }

    this._silTimer = setTimeout(() => this._monitorAmp(), 55);
  }

  _stopRec() {
    clearTimeout(this._silTimer);
    clearTimeout(this._maxTimer);
    if (this._mediaRec?.state === 'recording') {
      try { this._mediaRec.stop(); } catch {}
    }
    if (this._orb) this._orb.setAmplitude(0);
  }

  // ── Process audio ─────────────────────────────────────────────────────────

  async _onStopped() {
    this._mediaRec = null;
    if (!this._running) return;

    const blob = new Blob(this._chunks, { type: this._chunks[0]?.type || 'audio/webm' });
    this._chunks = [];

    if (blob.size < 1200) {
      this._setStatus('No speech detected — listening again...');
      await this._pause(600);
      return this._listen();
    }

    // Step 1: Transcribe with Whisper
    this._setState('thinking');
    this._setStatus('Transcribing...');
    let userText = '';
    try {
      const fd = new FormData();
      fd.append('audio', blob, 'vc.webm');
      fd.append('language', 'en');
      const r = await fetch('/api/voice/transcribe', { method: 'POST', body: fd });
      const d = await r.json();
      userText = d.text?.trim() || '';
    } catch {
      this._setStatus('Transcription error — retrying...');
      await this._pause(1000);
      return this._listen();
    }

    if (!userText) {
      this._setStatus('Could not understand — listening again...');
      await this._pause(700);
      return this._listen();
    }

    this._addBubble('user', userText);

    // Step 2: Speak a filler phrase immediately so there's no silent gap
    const filler = this._getFillerPhrase(userText);
    if (filler) {
      this._setState('speaking');
      this._setStatus('Speaking...');
      this._speakFiller(filler);
    }

    // Step 3: AI response (runs while filler is playing)
    this._setState('thinking');
    this._setStatus('Thinking...');
    const [aiText, actionMsg] = await this._fetchAI(userText);

    // Cancel any remaining filler before playing the real response
    window.speechSynthesis?.cancel();

    if (!aiText && !actionMsg || !this._running) {
      if (this._running) this._listen();
      return;
    }

    // Step 4: Speak — prefer the rich action result (e.g. full schedule read-out)
    this._setState('speaking');
    this._setStatus('Speaking...');
    const toSpeak = actionMsg || aiText;
    // Schedule read-outs can be long — allow up to 250 words
    await this._speak(toSpeak, actionMsg ? 250 : 60);

    // Step 5: Loop back
    if (this._running) {
      await this._pause(380);
      this._listen();
    }
  }

  _scheduleRetry() {
    if (this._running) setTimeout(() => this._listen(), 1200);
  }

  // ── AI stream ─────────────────────────────────────────────────────────────

  // Actions whose result message should be spoken instead of the short AI filler text
  static _RICH_ACTIONS = new Set(['get_today_schedule']);

  async _fetchAI(userText) {
    const msgEl = this._addBubble('ai', '');
    let full = '';
    let actionType    = null;
    let actionPromise = null;
    try {
      const resp = await fetch('/api/chat', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message:    userText,
          mode:       'auto',
          provider:   this._provider,
          model:      this._model,
          session_id: this._sessionId,
          stream:     true,
        }),
      });
      const reader  = resp.body.getReader();
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of decoder.decode(value, { stream: true }).split('\n')) {
          if (!line.startsWith('data: ')) continue;
          try {
            const d = JSON.parse(line.slice(6));
            if (d.chunk) { full += d.chunk; if (msgEl) { msgEl.textContent = full; this._scrollDown(); } }
            if (d.done && d.action_data) {
              const ad = d.action_data;
              actionType    = ad.action || ad.popup_type;
              actionPromise = this._execAction(actionType, ad.data || {});
            }
          } catch {}
        }
      }
    } catch (e) {
      if (msgEl) msgEl.textContent = 'Error: ' + e.message;
      return ['', ''];
    }

    // For data-fetch actions (schedule), await the result and use it as the spoken text
    let actionMsg = '';
    if (actionPromise && VoiceChatModule._RICH_ACTIONS.has(actionType)) {
      const r = await actionPromise;
      if (r?.success && r?.result?.message) actionMsg = r.result.message;
    } else if (actionPromise) {
      actionPromise.catch(() => {});  // fire-and-forget for creation actions
    }

    return [full, actionMsg];
  }

  async _execAction(actionType, data) {
    try {
      const r = await fetch('/api/actions/confirm', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action_type: actionType, data, session_id: this._sessionId }),
      }).then(res => res.json());
      return r;
    } catch (e) {
      console.warn('[VoiceChat] Action exec failed:', e.message);
      return null;
    }
  }

  // ── TTS ────────────────────────────────────────────────────────────────────

  // ── Filler phrases ─────────────────────────────────────────────────────────

  _getFillerPhrase(text) {
    const t = text.toLowerCase();

    const SCHEDULE  = /(?:what|show|tell|list).{0,25}(?:task|reminder|schedule|todo|note|checklist)|(?:schedule|agenda|plan|calendar).{0,15}(?:today|tomorrow|this\s+week)|(?:today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday).{0,20}(?:task|reminder|do|have)/;
    const NOTE      = /add.{0,10}note|create.{0,10}note|write.{0,10}note|save.{0,10}note/;
    const REMINDER  = /remind\s+me|set.{0,10}reminder/;
    const CHECKLIST = /add.{0,10}(?:task|todo|checklist)|create.{0,10}(?:task|todo)/;
    const MULTI     = /and\s+add\s+(?:another|a)|also\s+(?:add|set|create)/;
    const EMAIL     = /send.{0,10}email|email.{0,10}to/;
    const MUSIC     = /play.{0,15}(?:music|song|youtube)/;
    const SEARCH    = /search\s+for|look\s+up|find\s+(?:info|information|details|out)/;

    const pick = arr => arr[Math.floor(Math.random() * arr.length)];

    if (SCHEDULE.test(t)) return pick([
      "Hi Janidu, I'm looking at your tasks right now, please wait just a moment.",
      "Sure Janidu, let me pull up your schedule, this will only take a second.",
      "Of course! I'm checking your calendar and fetching your items right now.",
      "Alright Janidu, I'm going through your tasks and reminders, give me just a moment.",
      "Got it! I'm looking at what you have planned, fetching everything for you now.",
      "Sure thing! I'm connecting to your task list right now, please hold on.",
    ]);

    if (MULTI.test(t)) return pick([
      "Sure Janidu, I'll take care of all of that for you right now, just a moment.",
      "Got it! I'm handling everything you asked for, this will only take a second.",
      "Alright, I'm working on all of that at the same time, please wait just a moment.",
      "On it Janidu! Creating everything you mentioned, give me just a second.",
    ]);

    if (NOTE.test(t)) return pick([
      "Sure Janidu, I'm saving that note to your TODO app right now.",
      "Got it! Adding that note for you, this will only take a moment.",
      "Alright, I'm creating your note right now, please wait just a second.",
      "Of course! I'm saving that to your notes, just a moment.",
    ]);

    if (REMINDER.test(t)) return pick([
      "Sure Janidu, I'm setting up that reminder for you right now.",
      "Got it! Creating your reminder, this will only take a second.",
      "Alright, I'm adding that to your reminders right now, please wait.",
      "Of course! Setting that reminder up for you, just a moment.",
    ]);

    if (CHECKLIST.test(t)) return pick([
      "Sure Janidu, I'm adding those items to your checklist right now.",
      "Got it! Saving everything to your list, just a moment.",
      "Alright, I'm creating that task for you right now, please wait.",
      "Of course! Adding that to your TODO list, this will only take a second.",
    ]);

    if (EMAIL.test(t)) return pick([
      "Sure Janidu, I'm composing that email for you right now.",
      "Got it! Opening up your email, just a moment.",
      "Alright, I'm putting together that email for you, please wait.",
    ]);

    if (MUSIC.test(t)) return pick([
      "Sure Janidu, I'm opening that up for you right now.",
      "Got it! Playing that for you, just a moment.",
      "Alright, pulling that up right now, please wait.",
    ]);

    if (SEARCH.test(t)) return pick([
      "Sure Janidu, I'm searching for that right now, please give me a moment.",
      "Got it! Looking that up for you, this will only take a second.",
      "Alright, I'm finding that information for you right now.",
    ]);

    return null;
  }

  _speakFiller(text) {
    if (!window.speechSynthesis || !text) return;
    window.speechSynthesis.cancel();
    const utt   = new SpeechSynthesisUtterance(text);
    utt.rate    = 1.0; utt.pitch = 1.0; utt.volume = 1.0;
    const voices = window.speechSynthesis.getVoices();
    const best   = voices.find(v => v.lang === 'en-US' && v.name.includes('Google'))
                || voices.find(v => v.lang === 'en-US')
                || voices.find(v => v.lang?.startsWith('en'));
    if (best) utt.voice = best;
    window.speechSynthesis.speak(utt);
  }

  // ── TTS ────────────────────────────────────────────────────────────────────

  _speak(text, maxWords = 60) {
    return new Promise(resolve => {
      if (!window.speechSynthesis || !text) return resolve();
      const clean = text
        .replace(/```[\s\S]*?```/g, 'code block.')
        .replace(/[`*#]/g, '')
        .replace(/\n+/g, ' ')
        .trim()
        .split(/\s+/).slice(0, maxWords).join(' ');
      window.speechSynthesis.cancel();
      const go = () => {
        const utt = new SpeechSynthesisUtterance(clean);
        utt.rate = 1.0; utt.pitch = 1.0; utt.volume = 1.0;
        const voices = window.speechSynthesis.getVoices();
        const best = voices.find(v => v.lang.startsWith('en-US') && v.name.includes('Google'))
                  || voices.find(v => v.lang === 'en-US')
                  || voices.find(v => v.lang.startsWith('en'));
        if (best) utt.voice = best;
        utt.onend = utt.onerror = () => resolve();
        window.speechSynthesis.speak(utt);
      };
      window.speechSynthesis.getVoices().length > 0
        ? go()
        : (window.speechSynthesis.onvoiceschanged = () => { window.speechSynthesis.onvoiceschanged = null; go(); });
    });
  }

  // ── UI helpers ─────────────────────────────────────────────────────────────

  _addBubble(role, text) {
    const wrap = document.getElementById('vc-transcript');
    if (!wrap) return null;
    const el = document.createElement('div');
    el.className = `vc-bubble vc-${role}`;
    if (role === 'ai') {
      const lbl = document.createElement('span');
      lbl.className = 'vc-bubble-label';
      lbl.textContent = 'NOVA';
      el.appendChild(lbl);
    }
    const body = document.createElement('span');
    body.className = 'vc-bubble-text';
    body.textContent = text;
    el.appendChild(body);
    wrap.appendChild(el);
    this._scrollDown();
    return body;
  }

  _scrollDown() {
    const t = document.getElementById('vc-transcript');
    if (t) t.scrollTop = t.scrollHeight;
  }

  _setState(s) {
    this._state = s;
    if (this._orb) {
      this._orb.setState(s);
      if (s !== 'listening') this._orb.setAmplitude(0);
    }
    document.getElementById('vc-orb-wrap')?.setAttribute('data-state', s);
  }

  _setStatus(txt) {
    const el = document.getElementById('vc-status');
    if (el) el.textContent = txt;
  }

  _updateBtn(running) {
    const btn = document.getElementById('vc-start-btn');
    if (!btn) return;
    btn.textContent = running ? 'Stop Session' : 'Start Voice Chat';
    btn.classList.toggle('vc-btn-stop', running);
  }

  _populateModels() {
    const models = window.App?.models || [];
    const mSel   = document.getElementById('vc-model');
    if (!mSel) return;
    const prev = mSel.value;
    mSel.innerHTML = '<option value="">Auto</option>';
    const groups = {};
    for (const m of models) (groups[m.provider] = groups[m.provider] || []).push(m);
    const lbl = { local: 'Local', anthropic: 'Anthropic', groq: 'Groq', openai: 'OpenAI' };
    for (const [prov, mods] of Object.entries(groups)) {
      const og = document.createElement('optgroup');
      og.label = lbl[prov] || prov;
      for (const m of mods) {
        const opt = document.createElement('option');
        opt.value = m.name; opt.textContent = m.display || m.name;
        if (m.name === prev) opt.selected = true;
        og.appendChild(opt);
      }
      mSel.appendChild(og);
    }
    const pSel = document.getElementById('vc-provider');
    if (pSel) this._provider = pSel.value || 'local';
  }

  _pause(ms) { return new Promise(r => setTimeout(r, ms)); }
}


// ── Init ──────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  window.VoiceChat = new VoiceChatModule();
});
