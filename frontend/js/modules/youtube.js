/**
 * SYNCOS AI — modules/youtube.js
 * Self-contained YouTube module.
 * Uses Playwright backend to open real browser and auto-play.
 */
class YouTubeModule {
  constructor() {
    this._bind();
    Term?.log('info', 'YouTube module loaded', 'youtube');
  }

  _bind() {
    const btn   = document.getElementById('yt-search-btn');
    const input = document.getElementById('yt-input');
    btn?.addEventListener('click', () => this.play(input?.value.trim()));
    input?.addEventListener('keydown', e => {
      if (e.key === 'Enter') this.play(input.value.trim());
    });
  }

  // Called by app when AI detects a YouTube action
  async play(query) {
    if (!query) return;
    const input = document.getElementById('yt-input');
    if (input) input.value = query;

    const btn = document.getElementById('yt-search-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Opening...'; }

    const results = document.getElementById('yt-results');
    const player  = document.getElementById('yt-player');
    if (results) results.innerHTML = '<div style="color:var(--text3);font-size:12px;padding:8px">Opening YouTube...</div>';

    Term?.log('hermes', `YouTube: "${query}"`, 'browser');

    try {
      const r = await fetch('/api/browser', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'play_youtube', data: { query } })
      }).then(r => r.json());

      if (r.success) {
        const title = r.title || query;
        this._showNowPlaying(title);
        this._showPlayerState(title);
        if (results) results.innerHTML = '';
        Toast?.show(`Playing: ${title}`, 'success');
        Term?.log('done', `Playing: ${title}`, 'browser');
      } else {
        if (results) results.innerHTML =
          `<div style="color:var(--red);font-size:12px;padding:8px">${r.error || 'Could not open YouTube'}</div>`;
        Term?.log('error', r.error || 'YouTube failed', 'browser');
      }
    } catch (e) {
      if (results) results.innerHTML =
        `<div style="color:var(--red);font-size:12px;padding:8px">Error: ${e.message}</div>`;
    }

    if (btn) { btn.disabled = false; btn.textContent = 'Search & Play'; }
  }

  _showNowPlaying(title) {
    const bar   = document.getElementById('yt-now');
    const label = document.getElementById('yt-now-title');
    if (bar)   bar.classList.add('show');
    if (label) label.textContent = title;
  }

  _showPlayerState(title) {
    const player = document.getElementById('yt-player');
    if (!player) return;
    player.innerHTML = `
      <div style="display:flex;flex-direction:column;align-items:center;gap:10px;color:var(--text3)">
        <div style="font-size:32px;opacity:.6">&#9654;</div>
        <div style="font-size:13px;color:var(--text2)">Playing in browser: ${this._esc(title)}</div>
        <div style="font-size:11px;opacity:.5">YouTube is open in the Chromium window</div>
      </div>`;
  }

  _esc(s) {
    return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.YouTubeModule = new YouTubeModule();
});
