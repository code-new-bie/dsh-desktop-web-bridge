import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { normalizePreferences, preferencesFile } from '../src/preferences.js';

test('preferences remember the exact address and port without implicitly enabling a port', async t => {
  const dir = await mkdtemp(join(tmpdir(),'bridge-preferences-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const data = { address:'10.7.0.3', port:3081, protocol:'http', allowPlaintext:true };
  const file = preferencesFile(dir);
  assert.equal(file.read(),null);
  assert.equal(normalizePreferences({...data,allowPlaintext:false,autoStart:true}),null);
  assert.equal(normalizePreferences({...data,address:'0.0.0.0',autoStart:true}),null);
  const prefs = file.write({...data,irrelevant:'fixture'});
  assert.deepEqual(preferencesFile(dir).read(),{...data,autoStart:false});
  file.write({...prefs,autoStart:true});
  assert.deepEqual(preferencesFile(dir).read(),{...data,autoStart:true});
  file.write({...prefs,autoStart:false});
  assert.deepEqual(preferencesFile(dir).read(),{...data,autoStart:false});
  await writeFile(join(dir,'desktop-web-bridge-preferences.json'),'{bad');
  assert.equal(preferencesFile(dir).read(),null);
});
