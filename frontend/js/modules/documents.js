/**
 * SYNCOS AI — modules/documents.js
 * Upload documents (PDF, DOCX, TXT) and get AI summaries.
 */
class DocumentsModule {
  constructor() {
    this._file = null;
    this._bind();
  }

  _bind() {
    const zone   = document.getElementById('doc-drop-zone');
    const input  = document.getElementById('doc-file-input');
    const btn    = document.getElementById('doc-summarize-btn');
    const copyBtn= document.getElementById('doc-copy-btn');
    const saveBtn= document.getElementById('doc-save-btn');

    input?.addEventListener('change', (e) => this._onFile(e.target.files[0]));

    if (zone) {
      zone.addEventListener('click', () => input?.click());
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
      zone.addEventListener('drop', (e) => {
        e.preventDefault();
        zone.classList.remove('drag-over');
        this._onFile(e.dataTransfer.files[0]);
      });
    }

    btn?.addEventListener('click', () => this._summarize());
    copyBtn?.addEventListener('click', () => this._copy());
    saveBtn?.addEventListener('click', () => this._save());
  }

  onActivate() {}

  _onFile(file) {
    if (!file) return;
    const allowed = ['.txt', '.md', '.pdf', '.doc', '.docx', '.rtf', '.csv', '.json', '.py', '.js', '.ts'];
    const ext = '.' + file.name.split('.').pop().toLowerCase();
    if (!allowed.includes(ext)) {
      Toast?.show(`Unsupported file type: ${ext}. Use TXT, PDF, or DOCX.`, 'error');
      return;
    }
    this._file = file;
    const zone = document.getElementById('doc-drop-zone');
    if (zone) zone.innerHTML = `
      <div class="doc-file-chosen">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
        <span>${file.name}</span>
        <small>${(file.size / 1024).toFixed(1)} KB</small>
      </div>`;
    document.getElementById('doc-summarize-btn')?.removeAttribute('disabled');
  }

  async _summarize() {
    if (!this._file) { Toast?.show('Select a file first', 'error'); return; }

    const btn      = document.getElementById('doc-summarize-btn');
    const result   = document.getElementById('doc-result');
    const output   = document.getElementById('doc-output');
    const provider = document.getElementById('doc-provider')?.value || 'local';
    const type     = document.getElementById('doc-type')?.value || 'comprehensive';

    if (btn) { btn.disabled = true; btn.textContent = 'Summarizing...'; }
    if (result) result.classList.remove('show');
    if (output) output.textContent = '';

    try {
      const r = await API.uploadDocument(this._file, provider, type, window.App?.sessionId || 'default');
      if (!r.success) throw new Error(r.error || 'Summarization failed');

      if (output) output.textContent = r.summary || '';
      if (result) result.classList.add('show');

      const meta = document.getElementById('doc-meta');
      const chars = r.char_count > 0 ? `${(r.char_count / 1000).toFixed(1)}k chars` : 'image-based PDF';
      if (meta) meta.textContent = `${r.filename} — ${chars} — via ${r.model}`;

      if (r.warning)    Toast?.show('Image-based PDF: summary from partial text', 'warn');
      if (r.truncated)  Toast?.show('Large document: summarized in sections', 'info');

      Toast?.show('Summary ready', 'success');
    } catch (e) {
      Toast?.show(e.message, 'error');
    }

    if (btn) { btn.disabled = false; btn.textContent = 'Summarize'; }
  }

  _copy() {
    const text = document.getElementById('doc-output')?.textContent || '';
    if (!text) return;
    navigator.clipboard?.writeText(text)
      .then(() => Toast?.show('Summary copied', 'success'))
      .catch(() => Toast?.show('Copy failed', 'error'));
  }

  _save() {
    const text = document.getElementById('doc-output')?.textContent || '';
    if (!text) return;
    const name = (this._file?.name.replace(/\.[^.]+$/, '') || 'summary') + '_summary.txt';
    const blob = new Blob([text], { type: 'text/plain' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
    Toast?.show(`Downloaded: ${name}`, 'success');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.DocumentsModule = new DocumentsModule();
});
