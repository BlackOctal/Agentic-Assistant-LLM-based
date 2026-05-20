/**
 * SYNCOS AI — app.js
 * Core: navigation, chat, model loading, terminal toggle.
 * Voice always goes to chat input, never to search/address bar.
 */

// ── Toast ─────────────────────────────────────────────────────────────────────
const Toast = {
  show(msg, type = 'info', ms = 3500) {
    const c = document.getElementById('toast-container');
    if (!c) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    c.appendChild(el);
    setTimeout(() => el.remove(), ms);
  }
};
window.Toast = Toast;

// ── App ───────────────────────────────────────────────────────────────────────
class SyncosApp {
  constructor() {
    this.sessionId = 'shared';
    this.clientId = localStorage.getItem('syncos_client_id') || (() => {
      const id = 'desktop_' + Math.random().toString(36).slice(2, 10);
      localStorage.setItem('syncos_client_id', id);
      return id;
    })();
    this.isSending = false;
    this._pollTimer = null;
    this._ollamaWasUp = null;
    this.models = [];

    this._bindNav();
    this._bindChat();
    this._bindTerminal();
    this._bindAddressBar();
    this._bindModelBadge();
    this._boot();
  }

  // ── Boot ──────────────────────────────────────────────────────────────────
  async _boot() {
    Term.log('system', `SYNCOS booting... session=${this.sessionId}`, 'system');
    this._connectWS();
    this._connectChatWS();
    await this._loadStatus();
    await this._loadModels();
    this._startPolling();
    Term.log('done', 'SYNCOS ready', 'system');
  }

  _connectWS() {
    try {
      const ws = new WebSocket(`ws://${location.host}/ws/terminal`);
      ws.onmessage = (e) => {
        try {
          const d = JSON.parse(e.data);
          Term.log(d.log_type||'info', d.message, d.source||'system');
        } catch {}
      };
      ws.onclose = () => setTimeout(() => this._connectWS(), 3000);
    } catch {}
  }

  _connectChatWS() {
    try {
      const ws = new WebSocket(`ws://${location.host}/ws/chat`);
      ws.onmessage = (e) => {
        try {
          const d = JSON.parse(e.data);
          if (d.type !== 'chat_update') return;
          if (d.client_id === this.clientId) return; // own message, already rendered
          this._hideOrb();
          this._appendRemoteUserMsg(d.user_msg, d.source);
          this._appendRemoteBotMsg(d.ai_msg, d.source);
          // Trigger UI-side effects on the laptop for remote commands
          // (e.g. open the YouTube module, email compose, etc.)
          if (d.action_data) {
            this._handleAction(d.action_data, d.user_msg, d.ai_msg);
          }
        } catch {}
      };
      ws.onclose = () => setTimeout(() => this._connectChatWS(), 3000);
    } catch {}
  }

  _appendRemoteUserMsg(text, source) {
    const list = document.getElementById('messages-list');
    if (!list) return;
    const icon = source === 'Mobile' ? '📱' : '🖥';
    const el = document.createElement('div');
    el.className = 'msg user';
    el.innerHTML = `
      <div class="msg-avatar" style="background:linear-gradient(135deg,#0ea5e9,#22d3ee);font-size:10px">${icon}</div>
      <div class="msg-body">
        <div class="msg-meta"><span class="meta-chip" style="background:rgba(14,165,233,.15);color:#38bdf8">${(source||'Remote').toUpperCase()}</span><span>${this._time()}</span></div>
        <div class="msg-bubble" style="background:rgba(14,165,233,.12);border-color:rgba(14,165,233,.25)">${this._esc(text)}</div>
      </div>`;
    list.appendChild(el);
    this._scroll();
  }

  _appendRemoteBotMsg(text, source) {
    const list = document.getElementById('messages-list');
    if (!list) return;
    const el = document.createElement('div');
    el.className = 'msg assistant';
    el.innerHTML = `
      <div class="msg-avatar">AI</div>
      <div class="msg-body">
        <div class="msg-meta"><span class="meta-chip agent">NOVA</span><span class="meta-chip" style="background:rgba(14,165,233,.15);color:#38bdf8;margin-left:3px">→ ${(source||'remote').toLowerCase()}</span><span>${this._time()}</span></div>
        <div class="msg-bubble">${this._md(text)}</div>
      </div>`;
    list.appendChild(el);
    this._scroll();
  }

  // ── Status ────────────────────────────────────────────────────────────────
  async _loadStatus() {
    try {
      const s = await API.getStatus();
      // Ollama
      const up = s.providers?.local?.available;
      const models = s.providers?.local?.models || [];
      this._ollamaWasUp = up;
      this._setOllamaUI(up, models.length, s.providers?.local?.running_model);

      // Cloud
      const clouds = [];
      if (s.providers?.anthropic?.available) clouds.push('Claude');
      if (s.providers?.openai?.available)    clouds.push('GPT');
      if (s.providers?.groq?.available)      clouds.push('Groq');
      const cloudDot = document.getElementById('cloud-dot');
      const cloudVal = document.getElementById('cloud-val');
      if (cloudDot) cloudDot.className = `status-dot ${clouds.length ? 'online' : 'offline'}`;
      if (cloudVal) cloudVal.textContent = clouds.length ? clouds.join(', ') : 'none';

      Term.log('done', `Backend up — TTS: ${s.tts_engine||'browser'}`, 'system');
    } catch (e) {
      Term.log('error', `Status failed: ${e.message}`, 'system');
    }
  }

  _setOllamaUI(online, modelCount, running) {
    const dot = document.getElementById('ollama-dot');
    const val = document.getElementById('ollama-val');
    const bdot = document.getElementById('model-badge-dot');
    const bname = document.getElementById('model-badge-name');

    if (dot)  dot.className  = `status-dot ${online ? 'online' : 'offline'}`;
    if (val)  val.textContent = online ? `${modelCount} model${modelCount !== 1 ? 's' : ''}` : 'offline';
    if (bdot) bdot.className = `model-badge-dot ${online ? 'online' : 'offline'}`;
    if (bname) bname.textContent = online ? (running || `${modelCount} models`) : 'Offline';
  }

  // ── Models ────────────────────────────────────────────────────────────────
  async _loadModels() {
    try {
      const data = await API.listModels();
      this.models = data.models || [];

      const sel = document.getElementById('model-select');
      if (!sel) return;

      const prev = sel.value;
      sel.innerHTML = '<option value="">Auto</option>';

      // Group by provider
      const groups = {};
      for (const m of this.models) {
        (groups[m.provider] = groups[m.provider] || []).push(m);
      }

      const labels = {
        local: 'Local (Ollama)',
        groq: 'Groq',
        anthropic: 'Anthropic',
        openai: 'OpenAI'
      };

      for (const [prov, mods] of Object.entries(groups)) {
        const og = document.createElement('optgroup');
        og.label = labels[prov] || prov;
        for (const m of mods) {
          const opt = document.createElement('option');
          opt.value = m.name;
          opt.dataset.provider = m.provider;
          opt.textContent = m.display || m.name;
          if (m.name === prev) opt.selected = true;
          og.appendChild(opt);
        }
        sel.appendChild(og);
      }

      // Apply saved chat model preference (or fall back to first local model)
      const chatPref = localStorage.getItem('syncos_chat_model') || '';
      const chatMatch = chatPref && this.models.find(m => m.name === chatPref);
      if (chatMatch) {
        sel.value = chatPref;
        const pSel = document.getElementById('provider-select');
        if (pSel) pSel.value = chatMatch.provider;
        const bname = document.getElementById('model-badge-name');
        if (bname) bname.textContent = chatPref;
        const bdot = document.getElementById('model-badge-dot');
        if (bdot) bdot.className = 'model-badge-dot online';
      } else {
        const first = this.models.find(m => m.provider === 'local');
        if (first) {
          const bname = document.getElementById('model-badge-name');
          if (bname) bname.textContent = first.name;
          const bdot = document.getElementById('model-badge-dot');
          if (bdot) bdot.className = 'model-badge-dot online';
        }
      }

      if (this.models.length === 0) {
        setTimeout(() => this._loadModels(), 3000);
      }
    } catch (e) {
      Term.log('error', `Models: ${e.message}`, 'system');
      setTimeout(() => this._loadModels(), 4000);
    }
  }

  _startPolling() {
    clearInterval(this._pollTimer);
    this._pollTimer = setInterval(async () => {
      try {
        const d = await API.getModelsStatus();
        const up = d.ollama_online;

        if (this._ollamaWasUp === true && !up) {
          Toast.show('Ollama went offline', 'error');
          this._setOllamaUI(false, 0, null);
        } else if (this._ollamaWasUp === false && up) {
          Toast.show(`Ollama online — ${d.model_count} models`, 'success');
          this._setOllamaUI(true, d.model_count, d.running_model);
          await this._loadModels();
        } else if (up) {
          this._setOllamaUI(true, d.model_count, d.running_model);
        }
        this._ollamaWasUp = up;
      } catch {}
    }, 5000);
  }

  // ── Navigation ────────────────────────────────────────────────────────────
  _bindNav() {
    document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
      btn.addEventListener('click', () => this.switchView(btn.dataset.view));
    });
    document.getElementById('refresh-models-btn')?.addEventListener('click', async () => {
      Toast.show('Refreshing...', 'info');
      await this._loadModels();
      Toast.show('Models refreshed', 'success');
    });
  }

  switchView(view) {
    // Update nav buttons
    document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    // Show/hide view panels
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const panel = document.getElementById(`view-${view}`);
    if (panel) panel.classList.add('active');

    // Module hooks
    if (view === 'settings')    window.SettingsModule?.onActivate();
    if (view === 'search')      window.SearchModule?.onActivate();
    if (view === 'documents')   window.DocumentsModule?.onActivate();
    if (view === 'code')        window.CodeStudio?.onActivate();
    if (view === 'voicechat')   window.VoiceChat?.onActivate();
    // Stop voice chat session when navigating away
    if (view !== 'voicechat')   window.VoiceChat?.onDeactivate();
  }

  // ── Terminal ──────────────────────────────────────────────────────────────
  _bindTerminal() {
    const btn   = document.getElementById('terminal-toggle-btn');
    const panel = document.getElementById('terminal-panel');
    const clear = document.getElementById('term-clear-btn');

    btn?.addEventListener('click', () => panel?.classList.toggle('open'));
    clear?.addEventListener('click', () => {
      const body = document.getElementById('term-body');
      if (body) body.innerHTML = '';
    });
  }

  // ── Model Badge Picker ────────────────────────────────────────────────────
  _bindModelBadge() {
    const badge = document.getElementById('model-badge');
    const dd    = document.getElementById('model-dropdown');
    if (!badge || !dd) return;

    badge.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasOpen = dd.classList.contains('show');
      dd.classList.remove('show');
      if (!wasOpen) {
        this._populateModelDropdown();
        dd.classList.add('show');
      }
    });

    document.addEventListener('click', () => dd.classList.remove('show'));
  }

  _populateModelDropdown() {
    const dd = document.getElementById('model-dropdown');
    if (!dd) return;
    const currentModel  = document.getElementById('model-select')?.value || '';
    const chatDefault   = localStorage.getItem('syncos_chat_model') || '';
    const codeDefault   = localStorage.getItem('syncos_code_model') || '';
    const dotColor  = { local: 'green', anthropic: 'purple', openai: 'blue', groq: 'orange' };
    const provLabel = { local: 'Local (Ollama)', anthropic: 'Anthropic', openai: 'OpenAI', groq: 'Groq' };

    let html = '';
    html += `<div class="model-dd-item${!currentModel ? ' active' : ''}" data-model="" data-provider="local">
      <div class="model-dd-dot purple"></div><span>Auto (best available)</span></div>`;

    const groups = {};
    for (const m of this.models) (groups[m.provider] = groups[m.provider] || []).push(m);

    for (const [prov, mods] of Object.entries(groups)) {
      html += `<div class="model-dd-group">${provLabel[prov] || prov}</div>`;
      for (const m of mods) {
        const active   = m.name === currentModel ? ' active' : '';
        const chatTag  = m.name === chatDefault ? '<span class="dd-tag chat-tag">chat</span>' : '';
        const codeTag  = m.name === codeDefault ? '<span class="dd-tag code-tag">code</span>' : '';
        html += `<div class="model-dd-item${active}" data-model="${m.name}" data-provider="${m.provider}">
          <div class="model-dd-dot ${dotColor[m.provider] || 'green'}"></div>
          <span class="dd-model-name">${m.display || m.name}</span>${chatTag}${codeTag}
          <span class="dd-set-btns">
            <button class="dd-set-btn" data-set="chat" data-model="${m.name}" data-provider="${m.provider}" title="Set as default for Chat">💬</button>
            <button class="dd-set-btn" data-set="code" data-model="${m.name}" data-provider="${m.provider}" title="Set as default for Code Studio">⌨️</button>
          </span></div>`;
      }
    }

    if (this.models.length === 0) html = '<div class="model-dd-group">No models loaded</div>';
    dd.innerHTML = html;

    // Set-default buttons (💬 / ⌨️)
    dd.querySelectorAll('.dd-set-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const type     = btn.dataset.set;
        const model    = btn.dataset.model;
        const provider = btn.dataset.provider;
        if (type === 'chat') {
          localStorage.setItem('syncos_chat_model', model);
          // Also set active in hidden selects
          const s = document.getElementById('model-select');
          const p = document.getElementById('provider-select');
          if (s) s.value = model;
          if (p) p.value = provider;
          const bname = document.getElementById('model-badge-name');
          if (bname) bname.textContent = model;
          Toast.show(`Chat default: ${model}`, 'success');
        } else {
          localStorage.setItem('syncos_code_model', model);
          Toast.show(`Code default: ${model}`, 'success');
          // Apply immediately to any open Code Studio panel
          ['arch-model','scaf-model','debug-model','review-model'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = model;
          });
        }
        this._populateModelDropdown(); // refresh tags
      });
    });

    // Row click = use for this session only
    dd.querySelectorAll('.model-dd-item').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.dd-set-btn')) return;
        e.stopPropagation();
        const model    = el.dataset.model;
        const provider = el.dataset.provider || 'local';
        const modelSel = document.getElementById('model-select');
        const provSel  = document.getElementById('provider-select');
        if (modelSel) modelSel.value = model;
        if (provSel)  provSel.value  = model ? provider : 'auto';
        const bname = document.getElementById('model-badge-name');
        if (bname) bname.textContent = model || 'Auto';
        dd.classList.remove('show');
        Toast.show(model ? `Using: ${model}` : 'Model: Auto', 'info');
      });
    });
  }

  // ── Address Bar ───────────────────────────────────────────────────────────
  _bindAddressBar() {
    const input = document.getElementById('address-input');
    input?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const val = input.value.trim();
      if (!val) return;
      // Address bar searches go to search module, NOT chat
      this.switchView('search');
      window.SearchModule?.search(val);
      input.value = '';
    });
  }

  // ── Chat ──────────────────────────────────────────────────────────────────
  _bindChat() {
    const input   = document.getElementById('msg-input');
    const sendBtn = document.getElementById('send-btn');
    const micBtn  = document.getElementById('mic-btn');

    sendBtn?.addEventListener('click', () => this.sendMessage());
    micBtn?.addEventListener('click', () => window.Voice?.toggleRecording());

    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.sendMessage();
      }
      // Auto-resize textarea
      setTimeout(() => this._resizeInput(input), 0);
    });
    input?.addEventListener('input', () => this._resizeInput(input));
  }

  _resizeInput(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }

  // Called by wake word — types in CHAT input, not search
  sendFromVoice(text) {
    this.switchView('chat');
    const input = document.getElementById('msg-input');
    if (input) {
      input.value = text;
      this._resizeInput(input);
    }
    this.sendMessage(text);
  }

  // Called by wake word to show greeting in chat
  appendBotMessage(text, agent = 'openclaw') {
    this._hideOrb();
    const el = this._createBotMsg(agent);
    const bubble = el?.querySelector('.msg-bubble');
    if (bubble) { bubble.innerHTML = this._md(text); }
    this._updateAgentLabel(agent);
    this._scroll();
    return el;
  }

  setOrbState(state) {
    const core  = document.getElementById('orb-core');
    const label = document.getElementById('orb-label');
    const states = {
      idle:       'SYNCOS Ready',
      thinking:   'Thinking...',
      processing: 'Processing...',
      listening:  'Listening...',
      speaking:   'Speaking...',
    };
    if (label) label.textContent = states[state] || 'SYNCOS';
    if (core) {
      const glows = {
        idle: '0 0 22px rgba(124,58,237,.4)',
        thinking: '0 0 28px rgba(124,58,237,.7)',
        processing: '0 0 28px rgba(245,158,11,.6)',
        listening: '0 0 28px rgba(34,197,94,.7)',
        speaking: '0 0 28px rgba(168,85,247,.7)',
      };
      core.style.boxShadow = glows[state] || glows.idle;
    }
  }

  getOrbState() { return 'idle'; }

  async sendMessage(text) {
    const input = document.getElementById('msg-input');
    const msg   = text || input?.value.trim();
    if (!msg || this.isSending) return;

    this.isSending = true;
    this.switchView('chat');
    this._hideOrb();

    if (input && !text) { input.value = ''; input.style.height = 'auto'; }
    const sendBtn = document.getElementById('send-btn');
    if (sendBtn) sendBtn.disabled = true;

    this._appendUserMsg(msg);
    this.setOrbState('thinking');

    const sel = document.getElementById('model-select');
    const model = sel?.value || localStorage.getItem('syncos_chat_model') || '';
    const savedProv = model ? (this.models.find(m => m.name === model)?.provider || 'local') : null;
    const providerRaw = document.getElementById('provider-select')?.value || 'auto';
    const provider = savedProv || (providerRaw === 'auto' ? 'local' : providerRaw);
    const mode = document.getElementById('mode-select')?.value || 'auto';

    Term.log('info', `"${msg.slice(0, 80)}${msg.length > 80 ? '...' : ''}"`, 'user');

    const botEl = this._createBotMsg('openclaw');

    API.sendMessage(
      { message: msg, mode, provider, model, session_id: this.sessionId, stream: true, client_id: this.clientId },

      // onChunk — update bubble
      (chunk) => {
        const b = botEl?.querySelector('.msg-bubble');
        if (!b) return;
        b.dataset.raw = (b.dataset.raw || '') + chunk;
        b.innerHTML   = this._md(b.dataset.raw) + '<span style="display:inline-block;width:2px;height:13px;background:var(--accent);margin-left:2px;animation:blink .8s step-end infinite;vertical-align:middle"></span>';
        this._scroll();
      },

      // onMeta — update agent label and model badge
      (meta) => {
        if (meta.agent) this._updateAgentLabel(meta.agent);
        if (meta.model) {
          const bname = document.getElementById('model-badge-name');
          if (bname) bname.textContent = meta.model;
        }
      },

      // onDone — finalize, speak, show popup
      (done) => {
        const b = botEl?.querySelector('.msg-bubble');
        if (b && b.dataset.raw) b.innerHTML = this._md(b.dataset.raw);

        this.setOrbState('idle');
        if (sendBtn) sendBtn.disabled = false;
        this.isSending = false;

        // TTS
        const ttsText = done.tts_text || b?.dataset.raw || '';
        if (ttsText && window.Voice?.ttsEnabled) {
          window.Voice.speak(ttsText);
        }

        // Action from server
        if (done.action_data) {
          this._handleAction(done.action_data, msg, b?.dataset.raw || '');
        }
      },

      // onError
      (err) => {
        const b = botEl?.querySelector('.msg-bubble');
        if (b) { b.innerHTML = `<span style="color:var(--red)">Error: ${this._esc(err)}</span>`; b.classList.add('error-bubble'); }
        this.setOrbState('idle');
        if (sendBtn) sendBtn.disabled = false;
        this.isSending = false;
        Toast.show(err, 'error');
      }
    );
  }

  _handleAction(actionData, userMsg, aiContent) {
    const type = actionData.popup_type || actionData.action;
    Term.log('hermes', `Action: ${type}`, 'hermes');

    if (type === 'email') {
      this.switchView('email');
      window.EmailModule?.fill(
        actionData.data?.to || '',
        actionData.data?.subject || '',
        actionData.data?.body || aiContent || ''
      );
      Toast.show('Email compose opened', 'info');
      return;
    }
    if (type === 'youtube' || actionData.action === 'play_youtube') {
      this.switchView('youtube');
      window.YouTubeModule?.play(actionData.data?.query || userMsg);
      return;
    }
    if (type === 'search') {
      this.switchView('search');
      window.SearchModule?.search(actionData.data?.query || userMsg);
      return;
    }
    // Code executor — install packages and run a generated script
    if (type === 'execute_code' || actionData.action === 'execute_code') {
      this._runExecutor(actionData.data || {}, aiContent);
      return;
    }
    // Other actions — execute directly (skip if backend already ran it)
    if (actionData.execute_now || !actionData.requires_popup) {
      if (actionData.server_executed) {
        Toast.show(actionData.server_msg || '✓ Done', 'success');
        window.Voice?.speak(actionData.server_msg || '');
      } else {
        this._execAction(actionData.action || type, actionData.data || {});
      }
      return;
    }
    // Remaining popups
    window._apm?.show(actionData, (payload) => this._execAction(payload.action_type, payload.data));
  }

  async _runExecutor(data, aiContent) {
    const task     = data.task     || '';
    const filename = data.filename || '';
    const content  = data.content  || aiContent || '';
    const provider = document.getElementById('provider-select')?.value || 'local';

    // Auto-open terminal so the user can see live progress
    document.getElementById('terminal-panel')?.classList.add('open');

    // Show a status card in chat
    const list = document.getElementById('messages-list');
    const card = document.createElement('div');
    card.className = 'exec-card';
    card.innerHTML = `
      <div class="exec-header">
        <span class="exec-icon">&#9881;</span>
        <span class="exec-title">Running task...</span>
      </div>
      <div class="exec-status">Installing packages &amp; executing script...</div>`;
    list?.appendChild(card);
    this._scroll();

    try {
      const r = await API.executeTask(task, content, filename, provider, this.sessionId);

      if (r.success) {
        const installed = (r.installed || []).filter(i => i.ok).map(i => i.package);
        const files     = r.created_files || [];
        card.innerHTML = `
          <div class="exec-header">
            <span class="exec-icon exec-ok">&#10003;</span>
            <span class="exec-title">Task complete</span>
          </div>
          ${installed.length ? `<div class="exec-pkg">Installed: ${installed.join(', ')}</div>` : ''}
          ${files.map(f => `
            <div class="exec-file">
              <span class="exec-fname">${f.split('/').pop()}</span>
              <button class="exec-open-btn" onclick="fetch('/api/system/browser/open',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:'file://${f.replace(/\\/g,'/')}'})})">Open File</button>
            </div>`).join('')}
          ${files.length === 0 ? '<div class="exec-status exec-ok-text">Script ran successfully.</div>' : ''}`;
        Toast.show(files.length ? `Created ${files.length} file${files.length > 1 ? 's' : ''}` : 'Done', 'success');
        window.Voice?.speak(files.length ? `File created successfully.` : 'Task completed.');
      } else {
        const err = r.error || 'Script failed';
        card.innerHTML = `
          <div class="exec-header">
            <span class="exec-icon exec-err">&#10007;</span>
            <span class="exec-title">Task failed</span>
          </div>
          <div class="exec-status exec-err-text">${this._esc(err.slice(0, 300))}</div>`;
        Toast.show('Task failed: ' + err.slice(0, 80), 'error');
      }
    } catch (e) {
      card.innerHTML = `<div class="exec-header"><span class="exec-icon exec-err">&#10007;</span><span class="exec-title">Error: ${this._esc(e.message)}</span></div>`;
      Toast.show(e.message, 'error');
    }
    this._scroll();
  }

  async _execAction(actionType, data) {
    try {
      const r = await fetch('/api/actions/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action_type: actionType, data, session_id: this.sessionId })
      }).then(r => r.json());
      if (r.success) {
        Toast.show(r.result?.message || 'Done', 'success');
        window.Voice?.speak(r.result?.message || '');
      } else {
        Toast.show(r.result?.error || 'Action failed', 'error');
      }
    } catch (e) {
      Toast.show(`Error: ${e.message}`, 'error');
    }
  }

  // ── Message helpers ───────────────────────────────────────────────────────
  _hideOrb() {
    const wrap = document.getElementById('orb-wrap');
    if (wrap) wrap.style.display = 'none';
  }

  _appendUserMsg(text) {
    const list = document.getElementById('messages-list');
    if (!list) return;
    const el = document.createElement('div');
    el.className = 'msg user';
    el.innerHTML = `
      <div class="msg-avatar">S</div>
      <div class="msg-body">
        <div class="msg-meta"><span>${this._time()}</span></div>
        <div class="msg-bubble">${this._esc(text)}</div>
      </div>`;
    list.appendChild(el);
    this._scroll();
  }

  _createBotMsg(agent) {
    const list = document.getElementById('messages-list');
    if (!list) return null;
    const el = document.createElement('div');
    el.className = 'msg assistant';
    el.innerHTML = `
      <div class="msg-avatar">${this._agentInitials(agent)}</div>
      <div class="msg-body">
        <div class="msg-meta">
          <span class="meta-chip agent">${this._agentName(agent)}</span>
          <span>${this._time()}</span>
        </div>
        <div class="msg-bubble">
          <div class="typing-bubble">
            <div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>
          </div>
        </div>
      </div>`;
    list.appendChild(el);
    this._scroll();
    return el;
  }

  _updateAgentLabel(agent) {
    const el = document.getElementById('agent-label');
    if (el) el.textContent = this._agentName(agent);
  }

  _scroll() {
    const area = document.getElementById('messages-area');
    if (area) requestAnimationFrame(() => { area.scrollTop = area.scrollHeight; });
  }

  _agentName(a) {
    return { openclaw:'OpenClaw', hermes:'Hermes', claude_code:'Claude Code', opencode:'OpenCode', codex:'Codex' }[a] || a || 'SYNCOS';
  }

  _agentInitials(a) {
    return { openclaw:'OC', hermes:'HE', claude_code:'CC', opencode:'OC', codex:'CX' }[a] || 'AI';
  }

  _time() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  _esc(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }

  _md(text) {
    if (!text) return '';
    let h = this._esc(text);
    h = h.replace(/```(\w*)\n?([\s\S]*?)```/g, (_,l,c) =>
      `<pre><code>${c.trim()}</code></pre>`);
    h = h.replace(/`([^`]+)`/g, '<code>$1</code>');
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    h = h.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    h = h.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    h = h.replace(/^# (.+)$/gm, '<h1>$1</h1>');
    h = h.replace(/^[-*] (.+)$/gm, '<li>$1</li>');
    h = h.replace(/(<li>[\s\S]+?<\/li>)/g, '<ul>$1</ul>');
    h = h.replace(/\n\n/g, '</p><p>');
    h = h.replace(/\n/g, '<br>');
    return h;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.App = new SyncosApp();
});
