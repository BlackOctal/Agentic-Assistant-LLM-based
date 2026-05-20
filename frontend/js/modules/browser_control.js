/**
 * SYNCOS AI — modules/browser_control.js
 * Browser Control Panel: direct Playwright commands, bypassing the chat/LLM pipeline.
 */
class BrowserControlModule {
  constructor() {
    this._screenshots = [];
    this._bind();
    Term?.log('info', 'Browser Control module loaded', 'browser');
  }

  // ── API call ────────────────────────────────────────────────────────────────
  async _call(action, data = {}) {
    const r = await fetch('/api/browser', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, data })
    });
    return r.json();
  }

  // ── Bind all UI events ──────────────────────────────────────────────────────
  _bind() {
    document.addEventListener('DOMContentLoaded', () => {
      // Quick action buttons
      this._on('bc-btn-screenshot',    () => this.takeScreenshot());
      this._on('bc-btn-stop-music',    () => this.quickAction('stop_youtube',   'Stopping music'));
      this._on('bc-btn-resume-music',  () => this.quickAction('resume_youtube', 'Resuming music'));
      this._on('bc-btn-close-youtube', () => this.quickAction('close_tab', { pattern: 'youtube' }, 'Closing YouTube tab'));
      this._on('bc-btn-whatsapp',      () => this.openWhatsApp());
      this._on('bc-btn-maps',          () => this.promptMaps());
      this._on('bc-btn-wiki',          () => this.promptWikipedia());
      this._on('bc-btn-refresh-tabs',  () => this.refreshTabs());

      // Volume slider
      const vol = document.getElementById('bc-volume-slider');
      vol?.addEventListener('change', () => this.setVolume(vol.value));
      vol?.addEventListener('input',  () => {
        const lbl = document.getElementById('bc-volume-label');
        if (lbl) lbl.textContent = vol.value + '%';
      });

      // Screenshot: URL input
      this._on('bc-btn-screenshot-url', () => {
        const url = document.getElementById('bc-screenshot-url')?.value.trim();
        this.takeScreenshot(url || null);
      });

      // Custom command box
      const cmdInput = document.getElementById('bc-cmd-input');
      this._on('bc-cmd-run', () => this._runCustom());
      cmdInput?.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this._runCustom(); }
      });

      // WhatsApp form
      this._on('bc-btn-wa-send', () => this._sendWhatsApp());

      // Open URL form
      this._on('bc-btn-open-url', () => {
        const url = document.getElementById('bc-open-url-input')?.value.trim();
        if (url) this.openURL(url);
      });

      // Fill form action
      this._on('bc-btn-run-js', () => this._runJS());

      // Initial tab refresh when panel becomes active
      document.querySelector('[data-view="browser"]')?.addEventListener('click', () => {
        setTimeout(() => this.refreshTabs(), 200);
      });
    });
  }

  _on(id, fn) {
    document.getElementById(id)?.addEventListener('click', fn);
  }

  // ── Status helpers ──────────────────────────────────────────────────────────
  _setStatus(msg, type = 'info') {
    const el = document.getElementById('bc-status-msg');
    if (!el) return;
    el.textContent = msg;
    el.className = 'bc-status-msg bc-status-' + type;
  }

  _setBusy(id, busy, label = '') {
    const btn = document.getElementById(id);
    if (!btn) return;
    btn.disabled = busy;
    if (label) btn.querySelector('.bc-btn-label') && (btn.querySelector('.bc-btn-label').textContent = label);
  }

  // ── Tab list ────────────────────────────────────────────────────────────────
  async refreshTabs() {
    this._setStatus('Fetching open tabs…');
    try {
      const r = await this._call('get_tabs');
      this._renderTabs(r.tabs || []);
      this._setStatus(r.tabs?.length ? `${r.tabs.length} tab(s) open` : 'No tabs open', 'ok');
    } catch (e) {
      this._setStatus('Could not fetch tabs: ' + e.message, 'error');
    }
  }

  _renderTabs(tabs) {
    const list = document.getElementById('bc-tab-list');
    if (!list) return;
    if (!tabs.length) {
      list.innerHTML = '<div class="bc-empty">No open tabs</div>';
      return;
    }
    list.innerHTML = tabs.map((t, i) => `
      <div class="bc-tab-row">
        <span class="bc-tab-index">${i + 1}</span>
        <span class="bc-tab-title" title="${this._esc(t.url || '')}">${this._esc(t.title || t.url || 'Untitled')}</span>
        <span class="bc-tab-url">${this._esc(this._shortUrl(t.url || ''))}</span>
        <button class="bc-tab-close" onclick="window.BrowserControl?.closeTab('${this._esc(t.url || '')}')">✕</button>
      </div>`).join('');
  }

  _shortUrl(url) {
    try { return new URL(url).hostname; } catch { return url; }
  }

  async closeTab(url) {
    this._setStatus('Closing tab…');
    const r = await this._call('close_tab', { pattern: url });
    Toast?.show(r.success ? 'Tab closed' : (r.error || 'Failed'), r.success ? 'success' : 'error');
    this.refreshTabs();
  }

  // ── Quick actions ───────────────────────────────────────────────────────────
  async quickAction(action, dataOrMsg, msgOverride) {
    let data = {}, msg = '';
    if (typeof dataOrMsg === 'string') { msg = dataOrMsg; }
    else { data = dataOrMsg || {}; msg = msgOverride || action; }

    this._setStatus(msg + '…');
    try {
      const r = await this._call(action, data);
      const text = r.message || (r.success ? 'Done' : (r.error || 'Failed'));
      this._setStatus(text, r.success ? 'ok' : 'error');
      Toast?.show(text, r.success ? 'success' : 'error');
      Term?.log(r.success ? 'done' : 'error', text, 'browser');
    } catch (e) {
      this._setStatus(e.message, 'error');
    }
  }

  // ── Screenshot ──────────────────────────────────────────────────────────────
  async takeScreenshot(url = null) {
    this._setStatus('Taking screenshot…');
    try {
      const data = url ? { url, full_page: false } : {};
      const r = await this._call('take_screenshot', data);
      if (r.success) {
        this._setStatus('Screenshot saved: ' + (r.filename || ''), 'ok');
        this._addScreenshotEntry(r.filename || 'screenshot', r.path || '');
        Toast?.show('Screenshot saved to Desktop', 'success');
        Term?.log('done', 'Screenshot: ' + (r.filename || ''), 'browser');
      } else {
        this._setStatus(r.error || 'Screenshot failed', 'error');
      }
    } catch (e) {
      this._setStatus(e.message, 'error');
    }
  }

  _addScreenshotEntry(filename, path) {
    const list = document.getElementById('bc-screenshot-list');
    if (!list) return;
    const empty = list.querySelector('.bc-empty');
    if (empty) empty.remove();

    const row = document.createElement('div');
    row.className = 'bc-screenshot-row';
    row.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" width="14" height="14"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
      <span class="bc-ss-name">${this._esc(filename)}</span>
      <span class="bc-ss-path">${this._esc(path)}</span>`;
    list.prepend(row);
  }

  // ── WhatsApp ────────────────────────────────────────────────────────────────
  openWhatsApp() {
    this._togglePanel('bc-panel-whatsapp');
  }

  async _sendWhatsApp() {
    const contact = document.getElementById('bc-wa-contact')?.value.trim();
    const message = document.getElementById('bc-wa-message')?.value.trim();
    if (!contact || !message) {
      Toast?.show('Fill in contact and message', 'error'); return;
    }
    this._setStatus('Opening WhatsApp Web and sending…');
    const r = await this._call('whatsapp_send', { contact, message });
    const text = r.message || (r.success ? 'Message sent' : (r.error || 'Failed'));
    this._setStatus(text, r.success ? 'ok' : 'error');
    Toast?.show(text, r.success ? 'success' : 'error');
    if (r.success) this._togglePanel('bc-panel-whatsapp', false);
  }

  // ── Maps ────────────────────────────────────────────────────────────────────
  promptMaps() {
    const q = prompt('Search Google Maps for:');
    if (q) this.quickAction('open_maps', { query: q }, 'Opening Maps for: ' + q);
  }

  // ── Wikipedia ───────────────────────────────────────────────────────────────
  promptWikipedia() {
    const topic = prompt('Look up Wikipedia article:');
    if (topic) this._lookupWiki(topic);
  }

  async _lookupWiki(topic) {
    this._setStatus('Looking up Wikipedia: ' + topic + '…');
    try {
      const r = await this._call('wikipedia', { topic });
      if (r.success) {
        this._showResult(r.summary || r.message || 'Done', 'Wikipedia: ' + topic);
      } else {
        this._setStatus(r.error || 'Wikipedia lookup failed', 'error');
      }
    } catch (e) {
      this._setStatus(e.message, 'error');
    }
  }

  // ── Open URL ────────────────────────────────────────────────────────────────
  async openURL(url) {
    if (!url.startsWith('http')) url = 'https://' + url;
    this._setStatus('Opening: ' + url);
    const r = await this._call('open_url', { url });
    Toast?.show(r.success ? 'Opened' : (r.error || 'Failed'), r.success ? 'success' : 'error');
    this.refreshTabs();
  }

  // ── Volume ──────────────────────────────────────────────────────────────────
  async setVolume(level) {
    const r = await this._call('set_volume', { level: parseInt(level) });
    this._setStatus(r.success ? `Volume set to ${level}%` : (r.error || 'Failed'), r.success ? 'ok' : 'error');
  }

  // ── Run JS ──────────────────────────────────────────────────────────────────
  async _runJS() {
    const code = document.getElementById('bc-js-input')?.value.trim();
    if (!code) return;
    this._setStatus('Executing JavaScript…');
    const r = await this._call('run_js', { js_code: code });
    this._showResult(r.success ? (r.result ?? 'Done') : (r.error || 'Failed'), 'JS Result');
    this._setStatus(r.success ? 'JavaScript executed' : 'JS error', r.success ? 'ok' : 'error');
  }

  // ── Custom command (JSON) ────────────────────────────────────────────────────
  async _runCustom() {
    const raw = document.getElementById('bc-cmd-input')?.value.trim();
    if (!raw) return;

    // Try to parse as JSON: {action, data} or just a string action
    let action, data = {};
    try {
      const parsed = JSON.parse(raw);
      action = parsed.action;
      data   = parsed.data || {};
    } catch {
      action = raw; // treat as plain action name
    }

    if (!action) { Toast?.show('Invalid command', 'error'); return; }
    this._setStatus('Running: ' + action + '…');
    const r = await this._call(action, data);
    const msg = r.message || (r.success ? 'Done' : (r.error || 'Error'));
    this._showResult(JSON.stringify(r, null, 2), action);
    this._setStatus(msg, r.success ? 'ok' : 'error');
    Term?.log(r.success ? 'done' : 'error', `${action}: ${msg}`, 'browser');
  }

  // ── Result panel ─────────────────────────────────────────────────────────────
  _showResult(text, title) {
    const area  = document.getElementById('bc-result-area');
    const label = document.getElementById('bc-result-title');
    if (label) label.textContent = title || 'Result';
    if (area)  { area.textContent = String(text); area.parentElement.style.display = 'block'; }
  }

  // ── Toggle expandable panel ───────────────────────────────────────────────
  _togglePanel(id, force) {
    const el = document.getElementById(id);
    if (!el) return;
    const shown = el.style.display === 'block';
    el.style.display = (force !== undefined ? !force : shown) ? 'none' : 'block';
  }

  _esc(s) {
    return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.BrowserControl = new BrowserControlModule();
});
