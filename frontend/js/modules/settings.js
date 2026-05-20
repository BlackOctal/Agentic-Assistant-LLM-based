/**
 * SYNCOS AI — modules/settings.js
 */
class SettingsModule {
  constructor() { }

  async onActivate() {
    await this._loadProviderStatus();
    await this._loadPermissions();
  }

  async _loadProviderStatus() {
    try {
      const s = await API.getProvidersStatus();
      const map = { groq: 'groq-badge', anthropic: 'anthropic-badge', openai: 'openai-badge' };
      for (const [prov, el_id] of Object.entries(map)) {
        const el = document.getElementById(el_id);
        if (!el) continue;
        const ok = s[prov]?.available;
        el.textContent = ok ? 'Configured' : 'Not configured';
        el.className   = `prov-status ${ok ? 'ok' : 'no'}`;
      }
    } catch {}
  }

  async _loadPermissions() {
    try {
      const r = await fetch('/api/actions/permissions').then(r => r.json());
      const list = document.getElementById('perm-list');
      if (!list) return;
      const labels = {
        send_email:'Send Emails', play_youtube:'Play YouTube',
        open_application:'Launch Apps', create_alarm:'Set Alarms',
        create_reminder:'Set Reminders', notes_access:'Apple Notes',
        calendar_access:'Calendar', create_file:'Create Files',
        open_browser:'Open Browser',
      };
      list.innerHTML = Object.entries(r.permissions || {}).map(([key, val]) => `
        <div class="settings-row">
          <div><div class="s-key">${labels[key] || key}</div></div>
          <label class="toggle">
            <input type="checkbox" ${val ? 'checked' : ''}
              onchange="window.SettingsModule?._setPerm('${key}', this.checked)">
            <div class="toggle-track"></div>
            <div class="toggle-thumb"></div>
          </label>
        </div>`).join('');
    } catch {}
  }

  async _setPerm(key, val) {
    try {
      await fetch('/api/actions/permissions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissions: { [key]: val } })
      });
    } catch {}
  }

  async saveKey(provider) {
    const key = document.getElementById(`${provider}-key`)?.value.trim();
    if (!key) { Toast?.show('Enter an API key first', 'error'); return; }
    try {
      await API.setProviderKey(provider, key);
      Toast?.show(`${provider} key saved`, 'success');
      Term?.log('info', `Key saved: ${provider}`, 'system');
      const el = document.getElementById(`${provider}-badge`);
      if (el) { el.textContent = 'Configured'; el.className = 'prov-status ok'; }
      await window.App?._loadModels();
    } catch (e) { Toast?.show(e.message, 'error'); }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.SettingsModule = new SettingsModule();
});
