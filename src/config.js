const fs = require('fs');
const path = require('path');
const os = require('os');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CONFIG_FILE = path.join(PROJECT_ROOT, '.gitpush.conf');

const defaults = {
  GITHUB_USER: '',
  GITHUB_TOKEN: '',
  GIT_SSH_KEY: '',
};

function load() {
  const config = { ...defaults };
  if (fs.existsSync(CONFIG_FILE)) {
    const content = fs.readFileSync(CONFIG_FILE, 'utf-8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const value = trimmed.slice(eqIdx + 1).trim();
      if (key in defaults) {
        config[key] = value;
      }
    }
  }
  return config;
}

function save(config) {
  const lines = [
    `GITHUB_USER=${config.GITHUB_USER}`,
    `GITHUB_TOKEN=${config.GITHUB_TOKEN}`,
    `GIT_SSH_KEY=${config.GIT_SSH_KEY}`,
  ];
  fs.writeFileSync(CONFIG_FILE, lines.join('\n') + '\n', { mode: 0o600 });
}

function expandHome(p) {
  if (p.startsWith('~/') || p === '~') {
    return path.join(os.homedir(), p.slice(2));
  }
  return p;
}

module.exports = { load, save, expandHome, CONFIG_FILE };
