// Garante que toda publicação tenha a mesma versão nos três lugares — é a mudança
// de versão do sw.js que faz todos os aparelhos baixarem a atualização.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execSync } from 'node:child_process';

const root = new URL('..', import.meta.url).pathname;
const read = (f) => fs.readFileSync(root + f, 'utf8');

test('versão igual em sw.js, app.js e package.json', () => {
  const sw = read('sw.js').match(/const VERSION = 'cronica-([\d.]+)';/)[1];
  const app = read('js/app.js').match(/const VERSION = '([\d.]+)';/)[1];
  const pkg = JSON.parse(read('package.json')).version;
  assert.equal(sw, app); assert.equal(app, pkg);
});

test('arquivos do app mudaram desde a última publicação → versão também mudou', () => {
  let changed = '';
  try { changed = execSync('git diff --name-only HEAD -- index.html css js icons fonts manifest.webmanifest', { cwd: root }).toString().trim(); } catch { return; }
  if (!changed) return;
  const before = execSync('git show HEAD:sw.js', { cwd: root }).toString().match(/cronica-([\d.]+)/)[1];
  const now = read('sw.js').match(/cronica-([\d.]+)/)[1];
  assert.notEqual(now, before, `Arquivos mudaram (${changed.replace(/\n/g, ', ')}) sem subir a versão: rode "npm run versao".`);
});
