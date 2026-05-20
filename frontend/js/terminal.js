/**
 * SYNCOS AI — terminal.js
 * Simple terminal logger. Exposes window.Term globally.
 */
const Term = {
  log(type, msg, src = 'system') {
    const body = document.getElementById('term-body');
    if (!body) return;
    const t   = new Date().toLocaleTimeString([], { hour:'2-digit', minute:'2-digit', second:'2-digit' });
    const srcCls = `tl-src src-${(src||'system').replace(/[^a-z]/gi,'')}`;
    const msgCls = `tl-msg tl-${(type||'info').replace(/[^a-z]/gi,'')}`;
    const el  = document.createElement('div');
    el.className = 'term-line';
    // Multi-line messages (e.g. code previews) — preserve newlines
    const escaped = String(msg).replace(/</g,'&lt;').replace(/\n/g,'<br>');
    el.innerHTML =
      `<span class="tl-ts">${t}</span>` +
      `<span class="${srcCls}"> [${src}]</span> ` +
      `<span class="${msgCls}">${escaped}</span>`;
    body.appendChild(el);
    body.scrollTop = body.scrollHeight;
    while (body.children.length > 600) body.removeChild(body.firstChild);
  }
};
window.Term = Term;
