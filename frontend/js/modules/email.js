


/**
 * SYNCOS AI — modules/email.js
 * Self-contained email compose module.
 * Sends via Gmail browser automation (Playwright).
 * To add a new feature, just extend this file.
 */
class EmailModule {
  constructor() {
    this._files = [];
    this._bind();
    Term?.log('info', 'Email module loaded', 'email');
  }

  _bind() {
    // Send button
    document.getElementById('email-send-btn')?.addEventListener('click', () => this.send());
    // Clear button
    document.getElementById('email-clear-btn')?.addEventListener('click', () => this.clear());
    // File input
    const fileInp = document.getElementById('email-file-inp');
    fileInp?.addEventListener('change', () => {
      for (const f of fileInp.files) this._files.push(f);
      fileInp.value = '';
      this._renderFiles();
    });
    // Drag and drop on attach zone
    const zone = document.getElementById('email-attach-zone');
    zone?.addEventListener('dragover', e => { e.preventDefault(); zone.style.borderColor = 'var(--accent)'; });
    zone?.addEventListener('dragleave', () => { zone.style.borderColor = ''; });
    zone?.addEventListener('drop', e => {
      e.preventDefault();
      zone.style.borderColor = '';
      for (const f of e.dataTransfer.files) this._files.push(f);
      this._renderFiles();
    });
  }

  // Called by app when AI detects an email action
  fill(to = '', subject = '', body = '') {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    set('email-to',      to);
    set('email-subject', subject);
    set('email-body',    body);
    this._setStatus('');
  }

  clear() {
    this.fill('', '', '');
    document.getElementById('email-cc').value = '';
    this._files = [];
    this._renderFiles();
    this._setStatus('');
  }

  removeFile(i) {
    this._files.splice(i, 1);
    this._renderFiles();
  }

  _renderFiles() {
    const list = document.getElementById('email-attach-list');
    if (!list) return;
    list.innerHTML = this._files.map((f, i) => `
      <div class="attach-chip">
        <span>${this._esc(f.name)}</span>
        <button onclick="window.EmailModule.removeFile(${i})" title="Remove">x</button>
      </div>`).join('');
  }

  async send() {
    const to      = document.getElementById('email-to')?.value.trim();
    const subject = document.getElementById('email-subject')?.value.trim() || '';
    const body    = document.getElementById('email-body')?.value || '';
    const cc      = document.getElementById('email-cc')?.value.trim() || '';

    if (!to) {
      document.getElementById('email-to')?.focus();
      this._setStatus('Recipient email is required.', 'error');
      return;
    }

    const btn = document.getElementById('email-send-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Opening Gmail...'; }
    this._setStatus('Opening Gmail and filling the email...', 'info');
    Term?.log('hermes', `Email to: ${to}`, 'browser');

    // Save attachments as temp files on backend
    const savedPaths = [];
    for (const f of this._files) {
      try {
        const b64 = await this._fileToB64(f);
        const r = await fetch('/api/browser/save-attachment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: f.name, data: b64 })
        }).then(r => r.json());
        if (r.path) savedPaths.push(r.path);
      } catch {}
    }

    try {
      const r = await fetch('/api/browser', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send_email',
          data: { to, subject, body, cc, attachments: savedPaths }
        })
      }).then(r => r.json());

      if (r.success) {
        this._setStatus(
          'Gmail is open — review and click Send in the browser window.',
          'success'
        );
        Toast?.show('Gmail opened — click Send to deliver', 'success');
        Term?.log('done', `Gmail compose ready for ${to}`, 'browser');
      } else {
        this._setStatus(`Error: ${r.error || 'Could not open Gmail'}`, 'error');
        Term?.log('error', r.error || 'Email failed', 'browser');
      }
    } catch (e) {
      this._setStatus(`Error: ${e.message}`, 'error');
    }

    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="13" height="13"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg> Send via Gmail';
    }
  }

  _setStatus(msg, type = 'info') {
    const el = document.getElementById('email-status');
    if (!el) return;
    if (!msg) { el.style.display = 'none'; el.className = 'email-status'; return; }
    el.className = `email-status ${type}`;
    el.textContent = msg;
    el.style.display = 'block';
  }

  _fileToB64(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload  = () => res(r.result.split(',')[1]);
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }

  _esc(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.EmailModule = new EmailModule();
});
