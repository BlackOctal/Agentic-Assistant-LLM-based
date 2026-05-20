/**
 * SYNCOS AI — api.js
 */
const API = (() => {
  const BASE = window.location.origin;

  async function _get(path) {
    const r = await fetch(BASE + path);
    if (!r.ok) { let m = `HTTP ${r.status}`; try { const d = await r.json(); m = d.detail||m; } catch {} throw new Error(m); }
    return r.json();
  }

  async function _post(path, body) {
    const r = await fetch(BASE + path, {
      method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
    });
    if (!r.ok) { let m = `HTTP ${r.status}`; try { const d = await r.json(); m = d.detail||m; } catch {} throw new Error(m); }
    return r.json();
  }

  async function _del(path) {
    const r = await fetch(BASE + path, { method: 'DELETE' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  async function _put(path, body) {
    const r = await fetch(BASE + path, {
      method: 'PUT', headers: {'Content-Type':'application/json'},
      body: body ? JSON.stringify(body) : undefined
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  async function _stream(path, body, onChunk, onMeta, onDone, onError) {
    try {
      const r = await fetch(BASE + path, {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(body)
      });
      if (!r.ok) {
        let m = `HTTP ${r.status}`;
        try { const d = await r.json(); m = d.detail||m; } catch {}
        throw new Error(m);
      }
      const reader = r.body.getReader(), dec = new TextDecoder();
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const d = JSON.parse(line.slice(6));
            if (d.error) { onError?.(d.error); return; }
            if (d.chunk) onChunk?.(d.chunk);
            // Early action_data arrives before d.done — handle it immediately
            if (d.action_data && !d.done) onDone?.(d);
            if (d.agent || d.model) onMeta?.(d);
            if (d.done) { onDone?.(d); return; }
          } catch {}
        }
      }
      onDone?.({});
    } catch (e) { onError?.(e.message || String(e)); }
  }

  return {
    getStatus:       () => _get('/api/status'),
    getConfig:       () => _get('/api/config'),
    listModels:      () => _get('/api/models'),
    getModelsStatus: () => _get('/api/models/status'),

    sendMessage(payload, onChunk, onMeta, onDone, onError) {
      return _stream('/api/chat', {...payload, stream:true}, onChunk, onMeta, onDone, onError);
    },

    synthesize: (text, voice, rate) => _post('/api/voice/synthesize', {text, voice, rate}),
    listVoices: () => _get('/api/voice/voices'),

    getProvidersStatus: () => _get('/api/providers/status'),
    setProviderKey: (provider, apiKey, modelName, baseUrl) =>
      _post('/api/providers/key', {provider, api_key:apiKey, model_name:modelName, base_url:baseUrl}),
    removeProviderKey: (p) => _del(`/api/providers/key/${p}`),

    search: (query, engine='duckduckgo', sessionId) =>
      _post('/api/search', {query, engine, session_id:sessionId}),

    generateArchitecture: (d) => _post('/api/coding/architecture', d),
    generateScaffold:     (d) => _post('/api/coding/scaffold',     d),
    debugCode:            (d) => _post('/api/coding/debug',        d),

    async uploadDocument(file, provider, summaryType, sessionId) {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('provider', provider || 'local');
      fd.append('summary_type', summaryType || 'comprehensive');
      fd.append('session_id', sessionId || 'default');
      const r = await fetch(BASE + '/api/documents/upload', { method: 'POST', body: fd });
      if (!r.ok) { let m = `HTTP ${r.status}`; try { const d = await r.json(); m = d.detail||m; } catch {} throw new Error(m); }
      return r.json();
    },

    executeTask: (task, content, filename, provider, sessionId) =>
      _post('/api/execute', {task, content: content||'', filename: filename||'',
                              provider: provider||'local', session_id: sessionId||'default'}),

    getPendingPermissions: () => _get('/api/system/permissions/pending'),
    respondPermission: (id, approved) => _post('/api/system/permission', {permission_id:id, approved}),

    getProfile:    () => _get('/api/memory/profile'),
    updateProfile: (name, email) => _put('/api/memory/profile?' +
      new URLSearchParams(Object.fromEntries(Object.entries({name,email}).filter(([,v])=>v)))),
  };
})();
window.API = API;
