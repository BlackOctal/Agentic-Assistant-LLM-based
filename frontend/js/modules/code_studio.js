/**
 * SYNCOS AI — modules/code_studio.js
 * Three-layer pipeline: Architecture → Code Generation → Debug.
 * Layers feed into each other automatically.
 */
class CodeStudioModule {
  constructor() {
    this._archResult  = '';
    this._scaffResult = '';
    this._reviewFiles = {};
    this._bindTabs();
    this._bindForms();
    this._bindReviewFiles();
  }

  // ── Tab switching ──────────────────────────────────────────────────────────
  _bindTabs() {
    document.querySelectorAll('.code-tab').forEach(tab => {
      tab.addEventListener('click', () => this._switchTab(tab.dataset.tab));
    });
  }

  _switchTab(name) {
    document.querySelectorAll('.code-tab').forEach(t =>
      t.classList.toggle('active', t.dataset.tab === name));
    document.querySelectorAll('.code-panel').forEach(p => p.classList.remove('active'));
    document.getElementById(`code-tab-${name}`)?.classList.add('active');
  }

  // ── Form bindings ──────────────────────────────────────────────────────────
  _bindForms() {
    document.getElementById('arch-run-btn')?.addEventListener('click',  () => this._runArchitecture());
    document.getElementById('scaf-run-btn')?.addEventListener('click',  () => this._runScaffold());
    document.getElementById('debug-run-btn')?.addEventListener('click', () => this._runDebug());
    document.getElementById('review-run-btn')?.addEventListener('click', () => this._runReview());
  }

  // ── Layer 1: Architecture ──────────────────────────────────────────────────
  async _runArchitecture() {
    const name = document.getElementById('arch-name')?.value.trim();
    if (!name) { Toast?.show('Project name is required', 'error'); return; }

    const btn    = document.getElementById('arch-run-btn');
    const result = document.getElementById('arch-result');
    const output = document.getElementById('arch-output');

    this._setRunning(btn, true, 'Generating...');
    result?.classList.remove('show');
    if (output) output.textContent = '';
    this._clearPipelineButton('arch-pipeline-btn');

    try {
      const r = await API.generateArchitecture({
        project_name: name,
        platform:     document.getElementById('arch-platform')?.value || 'Web Application',
        goal:         document.getElementById('arch-goal')?.value || '',
        tech_stack:   document.getElementById('arch-tech')?.value || '',
        features:     document.getElementById('arch-features')?.value || '',
        team_size:    document.getElementById('arch-team')?.value || 'solo',
        provider:     document.getElementById('arch-provider')?.value || 'local',
        model:        document.getElementById('arch-model')?.value || '',
        session_id:   window.App?.sessionId || 'default',
      });

      if (output) output.textContent = r.response || '';
      result?.classList.add('show');
      this._archResult = r.response || '';

      this._insertPipelineButton(
        'arch-result',
        'arch-pipeline-btn',
        'Generate Code from This Architecture',
        () => this._runScaffoldFromArch()
      );

      Toast?.show('Architecture complete — click "Generate Code" to continue', 'success');
    } catch (e) {
      Toast?.show(e.message, 'error');
    }
    this._setRunning(btn, false, 'Generate Architecture');
  }

  // ── Layer 2: Scaffold ──────────────────────────────────────────────────────
  async _runScaffold(archContext = '') {
    const btn    = document.getElementById('scaf-run-btn');
    const result = document.getElementById('scaf-result');
    const output = document.getElementById('scaf-output');

    this._setRunning(btn, true, 'Generating code...');
    result?.classList.remove('show');
    if (output) output.textContent = '';
    this._clearPipelineButton('scaf-pipeline-btn');

    const arch = archContext || this._archResult;

    try {
      const r = await API.generateScaffold({
        framework:    document.getElementById('scaf-framework')?.value.trim() || '',
        language:     document.getElementById('scaf-lang')?.value || 'typescript',
        database:     document.getElementById('scaf-db')?.value || '',
        auth:         document.getElementById('scaf-auth')?.value || 'no',
        extras:       document.getElementById('scaf-extras')?.value || '',
        provider:     document.getElementById('scaf-provider')?.value || 'local',
        model:        document.getElementById('scaf-model')?.value || '',
        architecture: arch,
        session_id:   window.App?.sessionId || 'default',
      });

      if (output) output.textContent = r.response || '';
      result?.classList.add('show');
      this._scaffResult = r.response || '';

      this._insertPipelineButton(
        'scaf-result',
        'scaf-pipeline-btn',
        'Download Project Files',
        () => this._downloadProject(),
        'secondary'
      );
      this._insertPipelineButton(
        'scaf-result',
        'scaf-debug-btn',
        'Auto-Debug This Code',
        () => this._runDebugFromScaffold()
      );

      Toast?.show('Code generated — downloading project or auto-debugging available', 'success');
    } catch (e) {
      Toast?.show(e.message, 'error');
    }
    this._setRunning(btn, false, 'Generate Project');
  }

  // ── Layer 3: Debug ─────────────────────────────────────────────────────────
  async _runDebug(codeOverride = '', issueOverride = '') {
    const codeEl  = document.getElementById('debug-code');
    const issueEl = document.getElementById('debug-issue');
    const code    = codeOverride  || codeEl?.value.trim() || '';
    const issue   = issueOverride || issueEl?.value.trim() || '';

    if (!code) { Toast?.show('Paste code or generate from Layer 2 first', 'error'); return; }

    if (codeOverride && codeEl)  codeEl.value  = codeOverride;
    if (issueOverride && issueEl) issueEl.value = issueOverride;

    const btn    = document.getElementById('debug-run-btn');
    const result = document.getElementById('debug-result');
    const output = document.getElementById('debug-output');

    this._setRunning(btn, true, 'Analysing...');
    result?.classList.remove('show');
    if (output) output.textContent = '';

    try {
      const r = await API.debugCode({
        code,
        issue,
        language:  document.getElementById('debug-lang')?.value || 'auto',
        provider:  document.getElementById('debug-provider')?.value || 'local',
        model:     document.getElementById('debug-model')?.value || '',
        session_id: window.App?.sessionId || 'default',
      });

      if (output) output.textContent = r.response || '';
      result?.classList.add('show');
      Toast?.show('Debug analysis complete', 'success');
    } catch (e) {
      Toast?.show(e.message, 'error');
    }
    this._setRunning(btn, false, 'Analyse & Fix');
  }

  // ── Pipeline triggers ──────────────────────────────────────────────────────
  _runScaffoldFromArch() {
    if (!this._archResult) {
      Toast?.show('Generate architecture first', 'error'); return;
    }
    this._switchTab('scaffold');
    this._runScaffold(this._archResult);
  }

  _runDebugFromScaffold() {
    if (!this._scaffResult) {
      Toast?.show('Generate code first', 'error'); return;
    }
    this._switchTab('debug');
    this._runDebug(this._scaffResult, 'Auto-debug: review all files for bugs, security issues, and improvements.');
  }

  // ── Review My Code ─────────────────────────────────────────────────────────
  _bindReviewFiles() {
    const input  = document.getElementById('review-file-input');
    const zone   = document.getElementById('review-drop-zone');
    if (!zone || !input) return;

    zone.addEventListener('click', () => input.click());
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
    zone.addEventListener('drop', (e) => {
      e.preventDefault(); zone.classList.remove('drag-over');
      this._loadFiles(Array.from(e.dataTransfer.files));
    });
    input.addEventListener('change', () => this._loadFiles(Array.from(input.files)));
  }

  _loadFiles(files) {
    const label = document.getElementById('review-drop-label');
    const count = document.getElementById('review-file-count');
    const codeEl = document.getElementById('review-code');
    if (!files.length) return;

    let loaded = 0;
    let combined = '';
    const total = files.length;

    for (const file of files) {
      const reader = new FileReader();
      reader.onload = (e) => {
        combined += `\n\n// ═══ FILE: ${file.name} ═══\n${e.target.result}`;
        loaded++;
        if (loaded === total) {
          if (codeEl) codeEl.value = combined.trim();
          if (label) label.textContent = `${total} file${total > 1 ? 's' : ''} loaded`;
          if (count) count.textContent = `${combined.length.toLocaleString()} chars`;
          Toast?.show(`Loaded ${total} file${total > 1 ? 's' : ''}`, 'success');
        }
      };
      reader.readAsText(file);
    }
  }

  async _runReview() {
    const code   = document.getElementById('review-code')?.value.trim();
    const prompt = document.getElementById('review-prompt')?.value.trim();
    if (!code) { Toast?.show('Upload files or paste code first', 'error'); return; }
    if (!prompt) { Toast?.show('Describe what you want to do with the code', 'error'); return; }

    const btn    = document.getElementById('review-run-btn');
    const result = document.getElementById('review-result');
    const output = document.getElementById('review-output');
    const provider = document.getElementById('review-provider')?.value || 'local';
    const model    = document.getElementById('review-model')?.value || '';

    this._setRunning(btn, true, 'Analyzing...');
    result?.classList.remove('show');
    if (output) output.textContent = '';

    try {
      const issue = `[USER REQUEST]\n${prompt}`;
      const r = await API.debugCode({
        code,
        issue,
        language: 'auto',
        provider,
        model,
        session_id: window.App?.sessionId || 'default',
      });

      if (output) output.textContent = r.response || '';
      result?.classList.add('show');
      Toast?.show('Analysis complete', 'success');
    } catch (e) {
      Toast?.show(e.message, 'error');
    }
    this._setRunning(btn, false, 'Analyze My Code');
  }

  // ── Model selects ──────────────────────────────────────────────────────────
  onActivate() {
    this._populateModelSelects();
    // Auto-apply saved coding model preference
    const codePref = localStorage.getItem('syncos_code_model') || '';
    if (codePref) {
      ['arch-model','scaf-model','debug-model','review-model'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = codePref;
      });
      // Match provider selects too
      const models = window.App?.models || [];
      const match = models.find(m => m.name === codePref);
      if (match) {
        ['arch-provider','scaf-provider','debug-provider','review-provider'].forEach(id => {
          const el = document.getElementById(id);
          if (el) el.value = match.provider;
        });
      }
    }
  }

  _populateModelSelects() {
    const models  = window.App?.models || [];
    const selIds  = ['arch-model', 'scaf-model', 'debug-model', 'review-model'];
    const provIds = { 'arch-model': 'arch-provider', 'scaf-model': 'scaf-provider',
                      'debug-model': 'debug-provider', 'review-model': 'review-provider' };

    // Recommended coding models (shown first for each provider)
    const recommended = {
      local: ['qwen2.5-coder:7b','deepseek-coder:6.7b','codegemma:7b','codellama:7b','qwen2.5-coder:1.5b'],
      anthropic: ['claude-haiku-4-5-20251001','claude-sonnet-4-6','claude-opus-4-7'],
      groq: ['llama-3.3-70b-versatile','llama-3.1-8b-instant'],
      openai: ['gpt-4o-mini','gpt-4o'],
    };

    for (const selId of selIds) {
      const sel = document.getElementById(selId);
      if (!sel) continue;
      const prevVal = sel.value;
      sel.innerHTML = '<option value="">Auto (best available)</option>';

      // Add recommended hints first
      const provSel = document.getElementById(provIds[selId]);
      const currentProv = provSel?.value || 'local';

      // Group loaded models by provider
      const groups = {};
      for (const m of models) (groups[m.provider] = groups[m.provider] || []).push(m);

      // Add models grouped by provider
      const provLabels = { local:'Local (Ollama)', anthropic:'Anthropic', groq:'Groq', openai:'OpenAI' };
      for (const [prov, mods] of Object.entries(groups)) {
        const og = document.createElement('optgroup');
        og.label = provLabels[prov] || prov;
        for (const m of mods) {
          const opt = document.createElement('option');
          opt.value = m.name;
          opt.textContent = m.display || m.name;
          if (m.name === prevVal) opt.selected = true;
          og.appendChild(opt);
        }
        sel.appendChild(og);
      }

      // If no models loaded, add recommended as hints
      if (models.length === 0) {
        for (const [prov, recs] of Object.entries(recommended)) {
          const og = document.createElement('optgroup');
          og.label = (provLabels[prov] || prov) + ' — recommended';
          for (const name of recs) {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = name;
            og.appendChild(opt);
          }
          sel.appendChild(og);
        }
      }
    }
  }

  // ── Project download ───────────────────────────────────────────────────────
  async _downloadProject() {
    if (!this._scaffResult) { Toast?.show('No generated code to download', 'error'); return; }
    const name = (document.getElementById('arch-name')?.value || 'syncos-project')
      .toLowerCase().replace(/[^a-z0-9]+/g, '-');
    Toast?.show('Preparing project zip...', 'info');
    try {
      const resp = await fetch('/api/coding/save-project', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: this._scaffResult, project_name: name,
                               session_id: window.App?.sessionId || 'default' })
      });
      if (!resp.ok) throw new Error(`Server error ${resp.status}`);
      const blob = await resp.blob();
      const url  = URL.createObjectURL(blob);
      const a    = document.createElement('a');
      a.href = url; a.download = `${name}.zip`;
      document.body.appendChild(a); a.click();
      document.body.removeChild(a); URL.revokeObjectURL(url);
      Toast?.show(`Downloaded ${name}.zip`, 'success');
    } catch (e) {
      Toast?.show('Download failed: ' + e.message, 'error');
    }
  }

  // ── UI helpers ─────────────────────────────────────────────────────────────
  _insertPipelineButton(resultContainerId, btnId, label, onClick, style = 'primary') {
    const container = document.getElementById(resultContainerId);
    if (!container) return;
    this._clearPipelineButton(btnId);
    const btn = document.createElement('button');
    btn.id        = btnId;
    btn.textContent = label;
    btn.className = style === 'secondary' ? 'code-pipeline-btn secondary' : 'code-pipeline-btn';
    btn.addEventListener('click', onClick);
    container.appendChild(btn);
  }

  _clearPipelineButton(id) {
    document.getElementById(id)?.remove();
  }

  _setRunning(btn, loading, text) {
    if (!btn) return;
    btn.disabled    = loading;
    btn.textContent = text;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.CodeStudio = new CodeStudioModule();
});
