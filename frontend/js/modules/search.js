/**
 * SYNCOS AI — modules/search.js
 * Web search with inline result preview.
 */
class SearchModule {
  constructor() {
    this._results = [];
    this._expandedIdx = null;
    this._bind();
  }

  _bind() {
    document.getElementById('search-btn')?.addEventListener('click', () => {
      const q = document.getElementById('search-input')?.value.trim();
      if (q) this.search(q);
    });
    document.getElementById('search-input')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const q = document.getElementById('search-input')?.value.trim();
        if (q) this.search(q);
      }
    });
  }

  onActivate() {}

  async search(query) {
    if (!query) return;
    const input = document.getElementById('search-input');
    if (input) input.value = query;

    this._results = [];
    this._expandedIdx = null;
    const body = document.getElementById('search-results');
    if (!body) return;

    const start = Date.now();
    body.innerHTML = '<div class="search-loading">Searching...</div>';
    Term?.log('search', `"${query}"`, 'search');

    try {
      const res     = await API.search(query);
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      const results = res.results || [];
      this._results = results;

      if (results.length === 0) {
        body.innerHTML = '<div class="search-loading">No results found.</div>';
        return;
      }

      body.innerHTML = `
        <div class="search-meta">${results.length} results for "<strong>${this._esc(query)}</strong>" &mdash; ${elapsed}s</div>
        <div id="search-result-list"></div>`;

      this._renderResults();
      Term?.log('done', `${results.length} results (${elapsed}s)`, 'search');
    } catch (e) {
      body.innerHTML = `<div class="search-loading" style="color:var(--red)">Search failed: ${this._esc(e.message)}</div>`;
      Term?.log('error', e.message, 'search');
    }
  }

  _renderResults() {
    const list = document.getElementById('search-result-list');
    if (!list) return;
    list.innerHTML = this._results.map((r, i) => {
      const url     = r.url || r.link || '';
      const domain  = this._domain(url);
      const snippet = r.snippet || r.body || '';
      const isOpen  = this._expandedIdx === i;
      return `
        <div class="search-result${isOpen ? ' expanded' : ''}" id="sr-${i}">
          <div class="sr-main" onclick="window.SearchModule._toggle(${i})">
            <div class="sr-title">${this._esc(r.title || 'Untitled')}</div>
            <div class="sr-domain">${this._esc(domain)}</div>
            ${snippet ? `<div class="sr-snippet">${this._esc(snippet.slice(0, 160))}${snippet.length > 160 ? '...' : ''}</div>` : ''}
          </div>
          ${isOpen ? `
          <div class="sr-preview">
            <div class="sr-preview-url">${this._esc(url)}</div>
            ${snippet ? `<div class="sr-preview-body">${this._esc(snippet)}</div>` : ''}
            <div class="sr-actions">
              <button class="sr-open-btn" onclick="window.SearchModule._open('${this._esc(url)}')">Open in Browser</button>
              <button class="sr-copy-btn" onclick="window.SearchModule._copyUrl('${this._esc(url)}')">Copy URL</button>
            </div>
          </div>` : ''}
        </div>`;
    }).join('');
  }

  _toggle(i) {
    this._expandedIdx = this._expandedIdx === i ? null : i;
    this._renderResults();
  }

  _open(url) {
    if (!url) return;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  _copyUrl(url) {
    if (!url) return;
    navigator.clipboard?.writeText(url).then(() => Toast?.show('URL copied', 'success')).catch(() => {});
  }

  _domain(url) {
    try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url.slice(0, 40); }
  }

  _esc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.SearchModule = new SearchModule();
});
