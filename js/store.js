// Estado compartilhado da aplicação (configurações públicas, estatísticas e sessão).
import { api } from './api.js';
import { sfx } from './sound.js';

export const store = {
  settings: {},
  stats: {},
  prizes: [],
  auth: { configured: false, authenticated: false },

  async refresh() {
    const data = await api.public();
    this.settings = data.settings;
    this.stats = data.stats;
    this.prizes = data.prizes;
    this.auth = data.auth;
    sfx.configure({ enabled: this.settings.sound_enabled, volume: this.settings.sound_volume });
    return this;
  },

  setSettings(settings) {
    this.settings = settings;
    sfx.configure({ enabled: settings.sound_enabled, volume: settings.sound_volume });
  },
};
