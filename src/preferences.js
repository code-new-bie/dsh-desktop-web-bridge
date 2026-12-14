import { readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { isPrivateIPv4 } from './private-listener.js';

export function normalizePreferences(value) {
  if (!value || !isPrivateIPv4(value.address) || !Number.isInteger(value.port) ||
      value.port < 1024 || value.port > 65535 || !['http','https'].includes(value.protocol) ||
      (value.protocol === 'http' && value.allowPlaintext !== true)) return null;
  return { address:value.address, port:value.port, protocol:value.protocol,
    allowPlaintext:value.protocol === 'http', autoStart:value.autoStart === true };
}

export function preferencesFile(dir) {
  const path = join(dir,'desktop-web-bridge-preferences.json');
  return {
    read() {
      try { return normalizePreferences(JSON.parse(readFileSync(path,'utf8'))); }
      catch { return null; }
    },
    write(value) {
      const prefs = normalizePreferences(value);
      if (!prefs) throw Error('私网入口设置无效。');
      const temp = path + '.' + randomUUID() + '.new';
      try {
        writeFileSync(temp,JSON.stringify(prefs)+'\n',{ mode:0o600, flag:'wx' });
        renameSync(temp,path);
      } finally {
        try { unlinkSync(temp); } catch (error) { if (error.code !== 'ENOENT') throw error; }
      }
      return prefs;
    },
  };
}
