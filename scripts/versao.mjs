// Sobe a versão do Crônica nos três lugares de uma vez: sw.js (renova o cache e
// faz todos os aparelhos baixarem a versão nova), js/app.js (aviso e Ajustes) e package.json.
// Uso: node scripts/versao.mjs 2.9.2     (ou sem número: sobe o último dígito)
import fs from 'node:fs';

const root = new URL('..', import.meta.url).pathname;
const pkg = JSON.parse(fs.readFileSync(root + 'package.json', 'utf8'));
const next = process.argv[2] || pkg.version.replace(/(\d+)$/, (n) => String(Number(n) + 1));
if (!/^\d+\.\d+\.\d+$/.test(next)) { console.error('Versão inválida:', next); process.exit(1); }
const edit = (file, re, rep) => {
  const s = fs.readFileSync(root + file, 'utf8');
  if (!re.test(s)) { console.error('Não achei a versão em', file); process.exit(1); }
  fs.writeFileSync(root + file, s.replace(re, rep));
};
edit('sw.js', /const VERSION = 'cronica-[\d.]+';/, `const VERSION = 'cronica-${next}';`);
edit('js/app.js', /const VERSION = '[\d.]+';/, `const VERSION = '${next}';`);
pkg.version = next;
fs.writeFileSync(root + 'package.json', JSON.stringify(pkg, null, 2) + '\n');
console.log(`Versão ${next} em sw.js, js/app.js e package.json.`);
