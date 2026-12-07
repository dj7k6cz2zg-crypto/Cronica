// Teste ponta a ponta no navegador (Chromium/Playwright), em tela de iPhone.
// Uso: node tests/e2e.mjs   (sobe um servidor local sozinho)
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SHOTS = process.env.SHOTS || null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p === '/Cronica') { res.writeHead(301, { Location: '/Cronica/' }); return res.end(); }
  if (p.startsWith('/Cronica/')) p = p.slice('/Cronica'.length); // mesmo caminho do GitHub Pages
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const URL0 = `http://localhost:${server.address().port}/`;

const results = [];
async function step(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('✔', name); }
  catch (e) { results.push(['FALHOU', name, e.message]); console.log('✘', name, '\n   ', e.message.split('\n').slice(0, 4).join('\n    ')); }
}

const browser = await chromium.launch();
const mkctx = (o = {}) => browser.newContext({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true, ...o });

async function onboard(p, a) {
  const click = async (sel) => { await p.locator(sel).first().click(); await p.waitForTimeout(60); };
  await click('text=Começar');
  await click(`[data-act=onb-set-goal][data-v=${a.goal}]`);
  await click('[data-act=onb-next]');
  for (const x of a.prio) await click(`.opt[data-v="${x}"]`);
  await click('[data-act=onb-next]');
  for (const x of a.easy) await click(`.opt[data-v="${x}"]`);
  await click('[data-act=onb-next]');
  for (const x of a.hard) await click(`.opt[data-v="${x}"]`);
  await click('[data-act=onb-next]');
  if (a.train) {
    await click(`[data-act=onb-mod][data-k=${a.train}]`);
    for (const d of a.trainDays) await click(`.mod.on [data-k="training.mods.${a.train}.days"][data-v="${d}"]`);
  }
  if (a.exp) await click(`[data-act=onb-chip][data-k=experience][data-v=${a.exp}]`);
  if (a.place) await click(`[data-act=onb-chip][data-k=place][data-v=${a.place}]`);
  await click('[data-act=onb-next]');
  // rotina: horários (o resto fica no padrão: seg a sex, 09:00–18:00)
  for (const [k, v] of Object.entries(a.times || {})) await p.locator(`[data-onb-input=${k}]`).fill(v);
  assert.match(await p.locator('#free-sum').innerText(), /Dia de trabalho: .+–.+/);
  await click('[data-act=onb-next]');
  for (const k of a.track || []) await click(`[data-act=onb-track][data-k=${k}]`);
  await click('[data-act=onb-next]');
  // O que costuma atrapalhar?
  assert.equal(await p.locator('.q:has-text("atrapalhar")').count(), 1);
  for (const [t, k] of a.ob || []) await click(`[data-act=onb-ob][data-t=${t}][data-k=${k}]`);
  await click('[data-act=onb-next]');
  if (await p.locator('.q:has-text("detalhes práticos")').count()) await click('[data-act=onb-next]');
  const sentence = await p.locator('.timeline').innerText();
  assert.match(await p.locator('.lvcard').innerText(), /XP por dia[\s\S]*Nível geral 2/);
  const names = await p.locator('.onb .mission .name').allInnerTexts();
  await click('[data-act=onb-next]');
  await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(300);
  return { sentence, names };
}

const getStateOf = (q) => q.evaluate(() => JSON.parse(localStorage.getItem('cronica-v2')));
const getState = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('cronica-v2')));
const setState = (p, st) => p.evaluate((s) => localStorage.setItem('cronica-v2', JSON.stringify(s)), st);
// Vontade: abre o painel de trocas, escolhe uma e confirma que passou.
async function resist(pg, key, swap) {
  await pg.locator(`.qbtn[data-id=tpl-resist-${key}]`).click();
  await pg.locator('.sheet .crave-tip').waitFor();
  if (swap) { await pg.locator(`[data-act=swap-pick][data-swap=${swap}]`).click(); await pg.locator('[data-act=swap-done]').click(); }
  else await pg.locator('.sheet [data-act=quick]').click();
}
const xpOf = (st, attr) => st.logs.filter((l) => !attr || l.attr === attr).reduce((a, l) => a + l.xp, 0);

const A = { exp: 'regular', place: 'academia', goal: 'gordura', prio: ['hidratacao', 'alimentacao', 'sono'], easy: ['treino'], hard: ['hidratacao'], train: 'musculacao', trainDays: [1, 2, 4, 5], times: { wake: '06:30', workStart: '08:00', workEnd: '17:30' }, track: ['cigarro', 'alcool'] };
const B = { goal: 'foco', prio: ['foco', 'organizacao', 'aprendizado'], easy: [], hard: ['foco'], train: null, times: { wake: '08:30' } };

const ctx = await mkctx();
const p = await ctx.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
await p.goto(URL0);
let planA, planB;

await step('Abre com dados pessoais vazios (conversa inicial)', async () => {
  assert.equal(await p.locator('text=Começar').count(), 1);
  const st = await getState(p);
  assert.equal(st.logs.length, 0); assert.equal(st.missions.length, 0); assert.equal(st.profile, null);
});

await step('Conversa inicial: voltar e pular funcionam', async () => {
  await p.locator('text=Começar').click();
  await p.locator('[data-act=onb-set-goal][data-v=foco]').click();
  await p.locator('[data-act=onb-next]').click();
  assert.ok(await p.locator('.opt:has-text("Aprendizado e estudos")').count() && await p.locator('.opt:has-text("Trabalho e carreira")').count(), 'novas categorias nas prioridades');
  await p.locator('[data-act=onb-back]').click();
  assert.equal(await p.locator('.opt.on[data-v=foco]').count(), 1, 'resposta mantida ao voltar');
  await p.locator('[data-act=onb-set-goal][data-v=carreira]').click();
  assert.equal(await p.locator('.opt.on .badge').allInnerTexts().then((t) => t.join(',')), '1,2', 'até 3 objetivos, numerados');
  await p.locator('[data-act=onb-set-goal][data-v=foco]').click();
  await p.locator('[data-act=onb-set-goal][data-v=carreira]').click();
  await p.locator('[data-act=onb-back]').click(); // volta ao início
});

await step('Perfil A completa o questionário', async () => {
  planA = await onboard(p, A); assert.match(planA.sentence, /água/);
  const st = await getState(p);
  assert.equal(st.profile.experience, 'regular'); assert.equal(st.profile.place, 'academia');
});

await step('Perfil B recebe plano diferente', async () => {
  const c2 = await mkctx(); const p2 = await c2.newPage();
  await p2.goto(URL0); planB = await onboard(p2, B);
  assert.notEqual(planA.sentence, planB.sentence);
  assert.ok(planB.names.some((n) => /foco/i.test(n)) && !planB.names.some((n) => /salada/i.test(n)));
  assert.ok(planA.names.some((n) => /água/i.test(n)) && planA.names.some((n) => /salada/i.test(n)) && planA.names.some((n) => /fruta/i.test(n)));
  const st = await getState(p2);
  assert.equal(st.missions.find((m) => m.template === 'organizacao').period, 'noite');
  await c2.close();
});
if (SHOTS) await p.screenshot({ path: SHOTS + '/e2e-hoje.png' });

await step('Checklist: copo de água, salada e escolha de disciplina em um toque cada', async () => {
  assert.match(await p.locator('.daycard').innerText(), /0 de \d+ feitas/);
  await p.locator('.plus[data-id=tpl-agua]').click(); await p.waitForTimeout(500);
  assert.match(await p.locator('.check:has(.plus[data-id=tpl-agua])').innerText(), /250 ml \/ 2 L/);
  await p.locator('.cbox[data-id=tpl-salada]').click(); await p.waitForTimeout(500);
  assert.equal(await p.locator('.qbtn:has-text("Quero fumar")').count(), 1, 'botão de vontade');
  await resist(p, 'cigarro', 'aguaGas'); await p.waitForTimeout(500);
  const st = await getState(p);
  assert.equal(xpOf(st, 'vitalidade'), 10 + 5, 'salada + troca (água com gás → Vitalidade)'); assert.equal(xpOf(st, 'disciplina'), 15);
  assert.equal(st.logs.length, 4, 'copo, salada, vontade vencida e a troca');
  assert.match(await p.locator('.daycard').innerText(), /1 de \d+ feitas/);
});

await step('Toque duplo não duplica XP', async () => {
  const before = await getState(p);
  await p.locator('.qbtn[data-id=tpl-resist-alcool]').click();
  await p.locator('.sheet [data-act=quick]').click(); await p.waitForTimeout(500);
  await p.locator('.plus[data-id=tpl-agua]').dblclick(); await p.waitForTimeout(500);
  const st = await getState(p);
  assert.equal(st.logs.length, before.logs.length + 2, 'um "não bebi" e um copo — o segundo toque rápido é ignorado');
  assert.equal(xpOf(st, 'disciplina'), 15, 'segunda escolha do dia é conquista sem XP');
});

await step('Subir de nível preserva o excedente e desfazer corrige', async () => {
  const st = await getState(p);
  st.logs = st.logs.filter((l) => !['impulso', 'troca'].includes(l.rule?.group) && !['relapse', 'penalty'].includes(l.type));
  st.logs.push({ id: 'seed', day: '2026-11-01', ts: 1, name: 'Base', attr: 'disciplina', xp: 190, type: 'legacy', missionId: null });
  await setState(p, st); await p.reload(); await p.waitForTimeout(300);
  await resist(p, 'cigarro', 'respirar');
  await p.locator('.levelup').waitFor({ timeout: 4000 });
  assert.match(await p.locator('.levelup .msg').innerText(), /Disciplina alcançou o nível 3/);
  if (SHOTS) { await p.waitForTimeout(1300); await p.screenshot({ path: SHOTS + '/e2e-levelup.png' }); }
  await p.locator('.levelup').click();
  await p.waitForTimeout(300);
  await p.locator('.tabbar [data-v=ficha]').click();
  const card = p.locator('.attr:has-text("DISCIPLINA")');
  assert.match(await card.innerText(), /Nível 3[\s\S]*5\/100 · faltam 95/);
  // geral: soma 15 uma vez
  const s2 = await getState(p);
  assert.equal(xpOf(s2), 10 + 190 + 15 + 5); // salada + base + vontade + troca
  // desfazer pelo histórico
  await p.locator('.tabbar [data-v=historico]').click();
  await p.locator('.log:has-text("Venci a vontade de fumar") [data-act=undo-log]').first().click();
  await p.locator('[data-act=undo-confirm]').click(); await p.waitForTimeout(400);
  await p.locator('.tabbar [data-v=ficha]').click();
  assert.match(await p.locator('.attr:has-text("DISCIPLINA")').innerText(), /Nível 2[\s\S]*90\/100/);
});

await step('Treino do dia: intensidade define o XP e distribui entre atributos', async () => {
  await p.locator('[data-act=settings]').click();
  await p.locator('.row-btn[data-k=musculacao]').click();
  await p.locator('[data-plan-day="2"] .pn').fill('Treino B — Costas e bíceps');
  await p.locator('[data-plan-day="2"] .pi').fill('Puxada 4x10\nRemada 3x10');
  await p.locator('[data-act=modality-save]').click();
  await p.waitForTimeout(300);
  await p.locator('[data-act=sheet-scrim]').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await p.waitForTimeout(300);
  await p.locator('.tabbar [data-v=hoje]').click();
  const today = await p.evaluate(() => new Date().getDay());
  const st0 = await getState(p);
  const m = st0.missions.find((x) => x.id === 'tpl-treino');
  assert.ok(m.workouts?.[2]?.name, 'treino salvo na terça');
  if (!m.days.includes(today)) { m.days.push(today); await setState(p, st0); await p.reload(); await p.waitForTimeout(300); }
  await p.locator('.cbox[data-id=tpl-treino]').click();
  assert.ok(await p.locator('[data-act=w-plan]').count(), 'concluir como planejado em um toque');
  await p.locator('[data-act=w-diff]').click();
  await p.locator('#tf-int [data-pick=intensa]').click();
  const prev = await p.locator('#tf-prev').innerText();
  assert.match(prev, /Vale 27 XP/);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/e2e-treino.png' });
  await p.locator('[data-act=w-save]').click();
  await p.waitForTimeout(1500);
  const st = await getState(p);
  const l = st.logs.find((x) => x.missionId === 'tpl-treino');
  assert.equal(l.xp, 27); assert.equal(l.intensity, 'intensa');
  assert.deepEqual(l.w, { forca: 0.7, vitalidade: 0.2, disciplina: 0.1 });
});

await step('Adicionar e remover atividade (luta) nos Ajustes', async () => {
  await p.locator('[data-act=settings]').click();
  await p.locator('.sheet [data-act=modality]:not(.row-btn)').click();
  await p.locator('#md-key [data-pick=luta]').click();
  await p.locator('#md-n [data-pick="3"]').click();
  await p.locator('[data-act=modality-save]').click();
  await p.waitForTimeout(400);
  let st = await getState(p);
  const luta = st.missions.find((x) => x.id === 'tpl-mod-luta');
  assert.equal(luta.status, 'active'); assert.equal(luta.days.length, 3);
  assert.ok(await p.locator('.row-btn[data-k=luta]').count(), 'volta aos Ajustes mostrando a luta');
  await p.locator('.row-btn[data-k=luta]').click();
  await p.locator('[data-act=modality-remove]').click();
  await p.waitForTimeout(400);
  st = await getState(p);
  assert.equal(st.missions.find((x) => x.id === 'tpl-mod-luta').status, 'archived');
  await p.locator('[data-act=track][data-k=doce]').click();
  await p.waitForTimeout(300);
  st = await getState(p);
  assert.equal(st.missions.find((x) => x.id === 'tpl-resist-doce').status, 'active');
  await p.locator('[data-act=sheet-scrim]').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await p.waitForTimeout(300);
  await p.locator('.tabbar [data-v=hoje]').click();
  assert.ok(await p.locator('.qbtn[data-act=impulses]').count(), 'com 3 vontades, um botão agrupado');
  await p.locator('.qbtn[data-act=impulses]').click();
  await p.locator('.sheet [data-act=craving][data-id=tpl-resist-doce]').click();
  await p.locator('.sheet [data-act=swap-pick][data-swap=fruta]').click();
  await p.locator('[data-act=swap-done]').click();
  await p.waitForTimeout(500);
  st = await getState(p);
  assert.ok(st.logs.some((x) => x.missionId === 'tpl-resist-doce'));
  // ao desativar, volta a ter botões diretos
  await p.locator('[data-act=settings]').click();
  await p.locator('[data-act=track][data-k=doce]').click();
  await p.locator('[data-act=sheet-scrim]').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await p.waitForTimeout(300);
});

await step('Vontade: trocas sugeridas, cronômetro da troca e "cedi" sem punição', async () => {
  await p.locator('.tabbar [data-v=hoje]').click();
  const before = await getState(p);
  await p.locator('.qbtn[data-id=tpl-resist-cigarro]').click();
  const swaps = await p.locator('.sheet [data-act=swap-pick]').count();
  assert.ok(swaps >= 4, 'ao menos 4 trocas');
  if (SHOTS) await p.screenshot({ path: SHOTS + '/e2e-vontade.png' });
  await p.locator('[data-act=swap-pick][data-swap=mexer]').click();
  await p.locator('#sw-start').click(); await p.waitForTimeout(1200);
  assert.match(await p.locator('#sw-clock').innerText(), /^04:5\d$/);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/e2e-troca.png' });
  await p.locator('.sheet [data-act=gave-in]').first().click(); await p.waitForTimeout(300);
  assert.match(await p.locator('.sheet').innerText(), /Registrar que cedeu\?[\s\S]*0 XP/);
  await p.locator('[data-act=relapse]').click(); await p.waitForTimeout(600);
  const after = await getState(p);
  const lapse = after.logs.find((l) => l.type === 'relapse');
  assert.equal(after.logs.length, before.logs.length + 1); assert.equal(lapse.xp, 0, 'registro honesto, sem desconto'); assert.equal(lapse.name, 'Fumei');
  assert.equal(xpOf(after), xpOf(before), 'nenhum XP perdido');
  assert.match(await p.locator('#toast-root').innerText(), /honestidade · 0 XP/);
});

await step('Dia que passou: falta não tira XP; dia sem registro aparece como "sem registro"', async () => {
  const st = await getState(p);
  const d0 = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 2); return d.toISOString().slice(0, 10); });
  st.penaltiesSince = d0;
  for (const m of st.missions) if (m.createdDay >= d0) m.createdDay = '2026-01-01';
  const xp0 = xpOf(st);
  await setState(p, st); await p.reload(); await p.waitForTimeout(1200);
  const s2 = await getState(p);
  assert.equal(s2.logs.filter((l) => l.type === 'penalty').length, 0, 'nenhum desconto');
  assert.equal(xpOf(s2), xp0, 'XP conquistado intacto');
  assert.ok(!(await p.locator('.toast.bad').count()), 'sem cobrança ao abrir');
  await p.locator('.tabbar [data-v=historico]').click();
  // na segunda e na terça, os dias que passaram estão na semana anterior
  if (!(await p.locator('.day-h:has-text("sem registro")').count())) { await p.locator('[data-act=hweek][data-v="-7"]').click(); await p.waitForTimeout(200); }
  assert.ok(await p.locator('.day-h:has-text("sem registro")').count() > 0, 'dia sem nenhum registro é "sem registro"');
  if (await p.locator('[data-act=hweek][data-v="7"]:not([disabled])').count()) await p.locator('[data-act=hweek][data-v="7"]').click();
  await p.locator('.tabbar [data-v=hoje]').click();
});

await step('APK desatualizado: tela de atualização obrigatória', async () => {
  const st = await getState(p);
  const c = await mkctx(); const q = await c.newPage();
  await q.route('https://api.github.com/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ tag_name: 'android-9', name: 'Crônica 1.9', assets: [{ name: 'cronica.apk', browser_download_url: 'https://example.invalid/cronica.apk' }] }) }));
  let asked = null;
  await q.exposeFunction('__upd', (u) => { asked = u; });
  await q.addInitScript(() => { window.CronicaAndroid = { getVersionCode: () => 3, updateApk: (u) => window.__upd(u), saveBackup: () => {} }; });
  await q.goto(URL0); await q.evaluate((s) => localStorage.setItem('cronica-v2', JSON.stringify(s)), st); await q.reload();
  await q.locator('#apk-update').waitFor({ timeout: 5000 });
  assert.match(await q.locator('#apk-update').innerText(), /Atualize o Crônica[\s\S]*1\.9/);
  if (SHOTS) await q.screenshot({ path: SHOTS + '/e2e-apk-update.png' });
  await q.locator('#fu-go').click(); await q.waitForTimeout(200);
  assert.equal(asked, 'https://example.invalid/cronica.apk');
  // APK antigo (sem a função de atualizar): link de download
  const q2 = await c.newPage();
  await q2.route('https://api.github.com/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ tag_name: 'android-9', assets: [{ name: 'cronica.apk', browser_download_url: 'https://example.invalid/cronica.apk' }] }) }));
  await q2.addInitScript(() => { window.CronicaAndroid = { saveBackup: () => {} }; });
  await q2.goto(URL0); await q2.locator('#apk-update a[href*="cronica.apk"]').waitFor({ timeout: 5000 });
  // APK em dia: nada aparece
  const q3 = await c.newPage();
  await q3.route('https://api.github.com/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ tag_name: 'android-9', assets: [{ name: 'cronica.apk', browser_download_url: 'x' }] }) }));
  await q3.addInitScript(() => { window.CronicaAndroid = { getVersionCode: () => 9, updateApk: () => {} }; });
  await q3.goto(URL0); await q3.waitForTimeout(1200);
  assert.equal(await q3.locator('#apk-update').count(), 0);
  await c.close();
});

await step('Importar o mesmo backup duas vezes não duplica', async () => {
  const st = await getState(p);
  const backup = JSON.stringify({ app: 'cronica-backup', version: 2, data: st });
  const trilha = JSON.stringify({ missions: [{ name: 'Ler 10 páginas', attr: 'Inteligência', xp: 10 }], logs: [{ day: '2026-10-01', name: 'Ler 10 páginas', attr: 'Inteligência', xp: 10 }, { day: '2026-10-02', name: 'Poupar', attr: 'Prosperidade', xp: 20 }] });
  const doImport = async (txt) => {
    await p.locator('[data-act=settings]').click();
    await p.locator('[data-act=paste-import]').click();
    await p.locator('#paste-json').fill(txt);
    await p.locator('[data-act=paste-go]').click();
    const btn = p.locator('[data-act=import-confirm]');
    const dis = await btn.isDisabled();
    const novos = await p.locator('.stat-line:has-text("Novos") b').innerText();
    if (!dis) await btn.click(); else await p.locator('[data-act=sheet-close]').last().click();
    await p.waitForTimeout(200);
    return { dis, novos: Number(novos) };
  };
  const r0 = await doImport(backup); assert.equal(r0.novos, 0); assert.ok(r0.dis);
  const r1 = await doImport(trilha); assert.equal(r1.novos, 2);
  const r2 = await doImport(trilha); assert.equal(r2.novos, 0);
  const s2 = await getState(p);
  assert.equal(xpOf(s2), xpOf(st) + 30);
  assert.ok(s2.migration?.from === 'trilha-v1');
  await p.locator('.tabbar [data-v=ficha]').click();
  assert.equal(await p.locator('.attr:has-text("INTELIGÊNCIA")').count(), 1, 'atributo antigo preservado na Ficha');
});

await step('Marcar tudo zera a quest diária (+bônus) e o Histórico registra', async () => {
  await p.locator('.tabbar [data-v=hoje]').click();
  for (let guardN = 0; guardN < 10; guardN++) {
    const box = p.locator('.cbox:not(.done)').first();
    if (!(await box.count())) break;
    const id = await box.getAttribute('data-id');
    await box.click(); await p.waitForTimeout(350);
    if (await p.locator('[data-act=workout-done]').count()) await p.locator('[data-act=workout-done]').click();
    await p.waitForTimeout(700);
    if (await p.locator('.levelup').count()) { if (/Quest diária zerada/.test(await p.locator('.levelup .msg').innerText())) break; await p.locator('.levelup').click(); }
    void id;
  }
  await p.locator('.levelup .msg:has-text("Quest diária zerada")').waitFor({ timeout: 6000 });
  if (SHOTS) { await p.waitForTimeout(1200); await p.screenshot({ path: SHOTS + '/e2e-diacompleto.png' }); }
  await p.locator('.levelup').click(); await p.waitForTimeout(400);
  const st = await getState(p);
  const day = st.logs.find((l) => l.type === 'day');
  assert.ok(day); assert.equal(day.xp, 20);
  assert.match(await p.locator('.daycard').innerText(), /zerada/);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/e2e-checklist.png', fullPage: true });
  await p.locator('.tabbar [data-v=historico]').click();
  assert.ok(await p.locator('.day-h .st:has-text("Zerada")').count());
  // a lista de hoje não se repete no Histórico (já está na tela Hoje)
  // desmarcar um item tira o bônus
  await p.locator('.tabbar [data-v=hoje]').click();
  await p.locator('.cbox.done[data-id=tpl-salada]').click();
  await p.locator('[data-act=undo-confirm]').click(); await p.waitForTimeout(500);
  assert.ok(!(await getState(p)).logs.some((l) => l.type === 'day'));
  assert.equal(await p.locator('[data-act=toggle-free], [data-act=busy]').count(), 0, 'dia livre e dia corrido não existem mais');
});

await step('Quest: firmar 10 dias, um dia sem zerar faz a quest recomeçar sem custo; aparência só com marco conquistado', async () => {
  await p.locator('.tabbar [data-v=missoes]').click(); // aceitar Quests é em Missões
  await p.locator('[data-act=quest-new]').click();
  await p.locator('#q-len [data-pick="10"]').click();
  await p.locator('[data-act=quest-start]').click();
  await p.locator('.levelup').click(); await p.waitForTimeout(300);
  let st = await getState(p);
  assert.equal(st.quest.days, 10); assert.equal(st.quest.status, 'active');
  assert.match(await p.locator('.quest-card').innerText(), /de 10 dias/);
  await p.locator('.tabbar [data-v=hoje]').click();
  assert.match(await p.locator('.hints').innerText(), /Quest de 10 dias/, 'Hoje mostra só uma linha da quest');
  assert.equal(await p.locator('#app .quest-card').count(), 0, 'o cartão completo não se repete em Hoje');
  // simula: a quest começou ontem e ontem ficou sem zerar
  const d2 = await p.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  st.quest = { ...st.quest, start: d2, since: d2, checked: d2 };
  await p.evaluate((s) => localStorage.setItem('cronica-v2', JSON.stringify(s)), st); await p.reload();
  await p.locator('#toast-root:has-text("expirou")').waitFor({ timeout: 6000 });
  st = await getState(p);
  assert.equal(st.quest.attempt, 2);
  assert.ok(!st.logs.some((l) => l.xp < 0), 'a quest expira sem tirar XP');
  while (await p.locator('.levelup').count()) { await p.locator('.levelup').click(); await p.waitForTimeout(300); }
  await p.locator('.tabbar [data-v=ficha]').click();
  assert.ok(await p.locator('.tier-track .cur').count() === 1);
  await p.locator('.marcos-cta').click();
  assert.ok(await p.locator('.look[data-v=lendario]:disabled').count() === 1, 'moldura bloqueada não pode ser escolhida');
  await p.locator('.sheet-x').click();
  await p.waitForTimeout(300);
});

await step('Expansão: usuário antigo responde o que atrapalha; Hoje com 1 principal + 2; fechar o dia; Grimório', async () => {
  const c = await mkctx(); const q = await c.newPage();
  const errs = []; q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(URL0);
  await q.evaluate(async () => {
    const E = await import('./js/engine.js');
    const prof = { onboarded: true, name: 'Teste', goals: ['saude', 'parar'], track: { cigarro: true }, workDays: [0, 1, 2, 3, 4, 5, 6], workStart: '09:00', workEnd: '18:00' };
    const s = E.applyPlan(E.emptyState(), E.generatePlan(prof), prof);
    delete s.profile.obstaclesAsked; s.upgraded = 3;
    localStorage.setItem('cronica-v2', JSON.stringify(s));
  });
  await q.reload(); await q.waitForTimeout(400);
  while (await q.locator('.levelup').count()) { await q.locator('.levelup').click(); await q.waitForTimeout(300); }
  assert.equal(await q.locator('#app .checklist-card').count(), 1, 'missões do dia numa lista só, sem divisórias');
  assert.equal(await q.locator('.check.is-next').count(), 1, 'uma missão principal, com o porquê');
  assert.equal(await q.locator('.check.is-next .why-line').count(), 1);
  assert.equal(await q.locator('.check.is-next ~ .check .why-line').count(), 0);
  await q.locator('.ask-ob [data-act=obstacles]').click();
  await q.locator('.sheet [data-act=ob-chip][data-t=alimentacao][data-k=fora]').click();
  await q.locator('.sheet [data-act=ob-save]').click(); await q.waitForTimeout(500);
  let st = await getStateOf(q);
  const rest = st.missions.find((m) => m.template === 'a-restaurante');
  assert.ok(rest && rest.status === 'active' && /Almoço fora/.test(rest.because), 'obstáculo virou missão, com o porquê');
  assert.equal(await q.locator('.ask-ob').count(), 0);
  // registrar é um toque; detalhar é opcional e vira favorita reaproveitável
  await q.locator('.cbox[data-id=tpl-a-restaurante]').click(); await q.waitForTimeout(400);
  st = await getStateOf(q);
  assert.ok(st.logs.some((l) => l.missionId === 'tpl-a-restaurante'), 'um toque registra');
  await q.locator('#toast-root [data-act=log-open]').click();
  await q.locator('#df-food').fill('Prato feito com salada');
  await q.locator('#df-savefav').click();
  await q.locator('[data-act=log-save]').click(); await q.waitForTimeout(400);
  st = await getStateOf(q);
  assert.equal(st.logs.find((l) => l.missionId === 'tpl-a-restaurante').detail.food, 'Prato feito com salada');
  assert.equal(st.templates.find((t) => t.family === 'refeicao').name, 'Prato feito com salada');
  // por que esta missão: fonte verificável e aviso de que XP é regra de jogo
  await q.locator('.check:has([data-id=tpl-a-restaurante]) .body').click();
  assert.match(await q.locator('.why-box').innerText(), /Guia Alimentar[\s\S]*regras de jogo/);
  assert.match(await q.locator('.why-box a').getAttribute('href'), /^https:\/\/bvsms\.saude\.gov\.br/);
  await q.locator('.sheet-x').click(); await q.waitForTimeout(300);
  // um dia sem fumar: vontade, estratégia e fechar o dia no mesmo cartão
  const xp0 = xpOf(st);
  await q.locator('.quit-row [data-act=craving]').click();
  await q.locator('[data-act=swap-pick][data-swap=respirar]').click(); await q.locator('[data-act=swap-done]').click(); await q.waitForTimeout(600);
  await q.locator('#toast-root [data-act=rate-swap][data-v=fav]').click(); await q.waitForTimeout(300);
  st = await getStateOf(q);
  assert.ok(st.strategies.cigarro.respirar.fav);
  assert.equal(await q.locator('.quit-row .chip.fav:has-text("Respire")').count(), 1, 'favorita a um toque');
  const xp1 = xpOf(st);
  assert.ok(xp1 > xp0);
  await q.locator('.quit-row [data-act=close-day]').click();
  await q.locator('[data-act=close-pick][data-o=cedi]').click(); await q.waitForTimeout(600);
  st = await getStateOf(q);
  assert.equal(xpOf(st), xp1, 'fumei: 0 XP, vitória anterior preservada');
  assert.match(await q.locator('.quit-row').innerText(), /honestidade/);
  // grimório
  await q.locator('.tabbar [data-v=ficha]').click(); await q.waitForTimeout(300);
  assert.ok(await q.locator('.grim-row').count() >= 1);
  await q.locator('.grim-row').first().click();
  assert.match(await q.locator('.sheet').innerText(), /O que você aprendeu/i);
  await q.locator('.sheet-x').click();
  assert.ok(await q.locator('.dom-row').count() >= 3, 'domínio dos hábitos na Ficha');
  for (const v of ['hoje', 'ficha']) {
    await q.locator(`.tabbar [data-v=${v}]`).click(); await q.waitForTimeout(150);
    const w = await q.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(w[0] <= w[1], `${v}: sem rolagem lateral`);
  }
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Carta da semana: experimentar 7 dias e decidir no fim do teste', async () => {
  const c = await mkctx(); const q = await c.newPage();
  await q.goto(URL0);
  await q.evaluate(async () => {
    const E = await import('./js/engine.js');
    const prof = { onboarded: true, goals: ['saude'], workDays: [1, 2, 3, 4, 5], obstaclesAsked: true };
    const s = E.applyPlan(E.emptyState(), E.generatePlan(prof), prof);
    localStorage.setItem('cronica-v2', JSON.stringify(s));
  });
  await q.reload(); await q.waitForTimeout(400);
  while (await q.locator('.levelup').count()) { await q.locator('.levelup').click(); await q.waitForTimeout(300); }
  const first = await q.locator('.week-card [data-v=other]').getAttribute('data-c');
  await q.locator('.week-card [data-v=other]').click(); await q.waitForTimeout(300);
  const second = await q.locator('.week-card [data-v=accept]').getAttribute('data-c');
  assert.notEqual(first, second, '"Outra" mostra outra carta');
  await q.locator('.week-card [data-v=accept]').click(); await q.waitForTimeout(600);
  let st = await getStateOf(q);
  const m = st.missions.find((x) => x.id === `tpl-${second}`);
  assert.ok(m && m.status === 'active' && m.trialUntil, 'entrou em teste');
  assert.equal(await q.locator('.week-card').count(), 0, 'uma carta por semana');
  // fim do teste
  m.trialUntil = '2026-01-01';
  await q.evaluate((s) => localStorage.setItem('cronica-v2', JSON.stringify(s)), st);
  await q.reload(); await q.waitForTimeout(400);
  assert.match(await q.locator('.week-card').innerText(), /Fim da semana de teste/i);
  await q.locator('.week-card [data-act=trial][data-v=keep]').click(); await q.waitForTimeout(300);
  st = await getStateOf(q);
  assert.ok(!st.missions.find((x) => x.id === m.id).trialUntil);
  await c.close();
});

await step('Cronômetro sobrevive a fechar/reabrir e completa uma vez', async () => {
  // adiciona bloco de foco do catálogo
  await p.locator('.tabbar [data-v=missoes]').click();
  await p.locator('[data-act=catalog]').click();
  await p.locator('[data-act=cat-add][data-t=foco]').click();
  await p.locator('.tabbar [data-v=hoje]').click();
  await p.locator('.cbox[data-id=tpl-foco]').click();
  await p.locator('#f-task').fill('Relatório');
  await p.locator('#f-min .chip[data-pick=\"5\"]').click();
  await p.locator('[data-act=focus-start]').click();
  await p.waitForTimeout(1200);
  await p.reload(); await p.waitForTimeout(1200);
  const clock = await p.locator('#timer-clock').innerText();
  assert.match(clock, /^0[34]:\d\d$/, 'tempo restante recalculado: ' + clock);
  const st = await getState(p);
  st.timer.startedAt = Date.now() - 5 * 60000 - 1000; st.timer.endsAt = Date.now() - 1000; // simula o tempo passando com a tela bloqueada
  await setState(p, st);
  await p.reload(); await p.waitForTimeout(800);
  await p.reload(); await p.waitForTimeout(500);
  const s2 = await getState(p);
  assert.equal(s2.timer, null);
  const f = s2.logs.filter((l) => l.type === 'focus');
  assert.equal(f.length, 1); assert.equal(f[0].xp, 10); assert.equal(f[0].attr, 'foco');
});

await step('Fechar e reabrir preserva o progresso', async () => {
  const st = await getState(p);
  const p3 = await ctx.newPage();
  await p3.goto(URL0); await p3.waitForTimeout(400);
  await p3.locator('.tabbar [data-v=ficha]').click();
  const txt = await p3.locator('.hero').innerText();
  assert.match(txt, new RegExp(`${xpOf(st)} XP no total`));
  await p3.close();
});

await step('Funciona offline depois do primeiro carregamento', async () => {
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload(); await p.waitForTimeout(500);
  await ctx.setOffline(true);
  await p.reload(); await p.waitForTimeout(800);
  assert.ok(await p.locator('.tabbar').count(), 'app abriu sem rede');
  const fontsOk = await p.evaluate(() => document.fonts.check('16px Cinzel'));
  assert.ok(fontsOk, 'fonte do app disponível offline');
  await ctx.setOffline(false);
});

await step('Instalação limpa em /Cronica/ abre offline; atualização espera o painel fechar e preserva o foco', async () => {
  const c = await mkctx(); const q = await c.newPage();
  const errs = []; q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(URL0 + 'Cronica/');
  await q.evaluate(() => navigator.serviceWorker.ready);
  await q.reload(); await q.waitForTimeout(500);
  const cached = await q.evaluate(async () => { const k = (await caches.keys()).find((x) => x.startsWith('cronica-')); return (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname); });
  for (const f of ['/Cronica/index.html', '/Cronica/js/app.js', '/Cronica/js/cards.js', '/Cronica/icons/icon-192.png', '/Cronica/fonts/cinzel-latin-600-normal.woff2']) assert.ok(cached.includes(f), `${f} no cache`);
  await c.setOffline(true);
  await q.reload(); await q.waitForTimeout(800);
  assert.match(await q.locator('#app').innerText(), /Crônica/i, 'abriu sem rede em /Cronica/');
  await c.setOffline(false);
  // sessão de foco em andamento + painel aberto: a versão nova espera, depois recarrega sem perder o foco
  await q.evaluate(async () => {
    const E = await import('./js/engine.js');
    const prof = { onboarded: true, goals: ['foco'], workDays: [1, 2, 3, 4, 5], obstaclesAsked: true };
    const s = E.applyPlan(E.emptyState(), E.generatePlan(prof), prof);
    const m = s.missions.find((x) => x.focusTimer);
    s.timer = { id: 'tm1', missionId: m.id, minutes: 25, task: 'Relatório', startedAt: Date.now(), endsAt: Date.now() + 25 * 60000 };
    localStorage.setItem('cronica-v2', JSON.stringify(s));
  });
  await q.reload(); await q.waitForTimeout(500);
  while (await q.locator('.levelup').count()) { await q.locator('.levelup').click(); await q.waitForTimeout(250); }
  assert.equal(await q.locator('.timer').count(), 1);
  await q.locator('[data-act=settings]').click(); await q.waitForTimeout(300);
  await q.evaluate(() => { window.__antes = 1; navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'cronica-atualizado' } })); });
  await q.waitForTimeout(2500);
  assert.equal(await q.evaluate(() => window.__antes), 1, 'não recarrega com painel aberto');
  await q.locator('.sheet-x').click();
  await q.waitForFunction(() => !window.__antes, null, { timeout: 6000 });
  await q.waitForTimeout(500);
  assert.equal(await q.locator('.timer').count(), 1, 'foco continua depois da atualização');
  assert.match(await q.locator('.timer').innerText(), /Relatório/);
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Cenário de terça depois do almoço: salada em um toque, estratégia favorita a um toque; com privacidade e movimento reduzido nada sensível aparece', async () => {
  const c = await mkctx(); const q = await c.newPage();
  const errs = []; q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(URL0);
  await q.evaluate(async () => {
    const E = await import('./js/engine.js');
    const prof = { onboarded: true, name: 'Matheus', goals: ['saude', 'parar'], priorities: ['alimentacao'], track: { cigarro: true }, when: { cigarro: { mode: 'diario' } },
      workDays: [0, 1, 2, 3, 4, 5, 6], workStart: '08:00', workEnd: '12:00', obstacles: { alimentacao: ['fora'], tabaco: ['situacao'] }, obstaclesAsked: true };
    let s = E.applyPlan(E.emptyState(), E.generatePlan(prof), prof);
    s = E.rateStrategy(s, 'cigarro', 'aguaGas', 'fav');
    s.settings = { ...s.settings, hideSensitive: true, motion: 'reduce' };
    localStorage.setItem('cronica-v2', JSON.stringify(s));
  });
  await q.reload(); await q.waitForTimeout(500);
  while (await q.locator('.levelup').count()) { await q.locator('.levelup').click(); await q.waitForTimeout(200); }
  assert.ok(await q.evaluate(() => document.documentElement.classList.contains('reduce-motion') || document.body.classList.contains('reduce-motion')), 'movimento reduzido ativo');
  // estratégia favorita a um toque, na própria linha do "dia sem fumar"
  const fav = q.locator('.quit-row .chip.fav');
  assert.match(await fav.innerText(), /água com gás/i);
  // registrar a almoço/salada em um toque (está na lista de hoje)
  const before = JSON.parse(await q.evaluate(() => localStorage.getItem('cronica-v2')));
  const box = q.locator('.cbox[data-id=tpl-a-restaurante]');
  await box.click();
  await q.waitForTimeout(500);
  const after = JSON.parse(await q.evaluate(() => localStorage.getItem('cronica-v2')));
  assert.equal(after.logs.length, before.logs.length + 1);
  assert.match(await q.locator('#toast-root').innerText(), /XP/, 'o resultado aparece em texto');
  // escolha de não fumar sem troca: o aviso não expõe o hábito
  await q.locator('.quit-row [data-act=craving]').click();
  assert.match(await q.locator('.sheet').innerText(), /Escolhi não fumar/i);
  await q.locator('.sheet [data-act=quick]').click(); await q.waitForTimeout(400);
  const toast = await q.locator('#toast-root').innerText();
  assert.ok(!/fumar|cigarro/i.test(toast), `aviso sem expor: ${toast}`);
  await q.locator('.tabbar [data-v=historico]').click();
  assert.ok(!/fumar|cigarro/i.test(await q.locator('.summary-line').allInnerTexts().then((x) => x.join(' '))), 'resumo sem expor');
  assert.deepEqual(errs, []);
  await c.close();
});

const localDay = (q, off = 0) => q.evaluate((o) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, off);
async function matheus(c, extra = {}) {
  const q = await c.newPage();
  const errs = []; q.on('pageerror', (e) => errs.push(e.message));
  await q.goto(URL0);
  await q.evaluate(async (extra) => {
    const E = await import('./js/engine.js');
    const wd = new Date().getDay();
    const prof = { onboarded: true, name: 'Matheus', goals: ['massa'], priorities: ['alimentacao'], workDays: [1, 2, 3, 4, 5], workStart: '09:00', workEnd: '18:00', obstaclesAsked: true,
      obstacles: { hidratacao: ['esquece'] }, training: { mods: { musculacao: { perWeek: 1, days: [wd], minutes: 60, plan: { [wd]: { name: 'Treino A — peito e tríceps', items: 'Supino reto\nTríceps testa' } } } } }, ...extra };
    const s = E.applyPlan(E.emptyState(), E.generatePlan(prof, '2026-11-01'), prof);
    localStorage.setItem('cronica-v2', JSON.stringify(s));
  }, extra);
  await q.reload(); await q.waitForTimeout(400);
  for (let i = 0; i < 6 && await q.locator('.levelup:not(.out)').count(); i++) { await q.locator('.levelup:not(.out)').first().click({ timeout: 1500 }).catch(() => {}); await q.waitForTimeout(250); }
  return { q, errs };
}

await step('Percurso 1: treino planejado feito de outro jeito, consultado depois e reutilizado como modelo', async () => {
  const c = await mkctx({ viewport: { width: 375, height: 667 } });
  const { q, errs } = await matheus(c);
  await q.locator('.cbox[data-id=tpl-treino]').click();
  assert.match(await q.locator('.sheet').innerText(), /Planejado: Treino A — peito e tríceps\n/);
  await q.locator('[data-act=w-diff]').click();
  assert.equal(await q.locator('[data-act=w-plan]').isVisible(), false, 'um só botão de salvar');
  await q.locator('#tf-name').fill('Costas e bíceps');
  for (const g of ['peito', 'triceps']) await q.locator(`#tf-g [data-pick=${g}]`).click();
  for (const g of ['costas', 'biceps']) await q.locator(`#tf-g [data-pick=${g}]`).click();
  await q.locator('details.more summary').click();
  await q.locator('.ex-n').first().fill('Remada curvada');
  await q.locator('.ex-sets').first().fill('4'); await q.locator('.ex-reps').first().fill('10'); await q.locator('.ex-load').first().fill('32,5');
  await q.locator('#tf-save-tpl').click();
  const save = q.locator('[data-act=w-save]');
  const box = await save.boundingBox();
  assert.ok(box && box.y + box.height <= 667 + 1, 'botão Salvar dentro da tela');
  if (SHOTS) await q.screenshot({ path: SHOTS + '/p1-ficha.png' });
  await save.dblclick(); await q.waitForTimeout(700);
  await q.locator('.tabbar [data-v=hoje]').click(); await q.waitForTimeout(300); // a 2ª batida caiu na barra de abas
  let st = await getStateOf(q);
  const ls = st.logs.filter((l) => l.missionId === 'tpl-treino');
  assert.equal(ls.length, 1, 'toque duplo não cria dois treinos');
  assert.deepEqual(ls[0].detail.groups.sort(), ['biceps', 'costas'], 'salvou o que foi feito');
  assert.deepEqual(ls[0].detail.planned.groups.sort(), ['peito', 'triceps'], 'guardou o que estava previsto');
  assert.equal(ls[0].detail.exercises[0].load, 32.5);
  assert.equal(st.missions.find((m) => m.id === 'tpl-treino').workouts[new Date().getDay()].name, 'Treino A — peito e tríceps', 'agenda preservada');
  assert.equal(st.templates[0].name, 'Costas e bíceps');
  assert.equal(await q.locator('.cbox.done[data-id=tpl-treino]').count(), 1, 'Hoje não pede mais para treinar');
  // consultado depois: Histórico › Diário › Treinos › Costas
  await q.locator('.tabbar [data-v=historico]').click();
  await q.locator('[data-act=jfam][data-v=treino]').click();
  await q.locator('#j-group').selectOption('costas');
  assert.equal(await q.locator('.jl').count(), 1);
  await q.locator('#j-group').selectOption('peito');
  assert.equal(await q.locator('.jl').count(), 0, 'não ficou salvo como peito');
  // reutilizado: modelo a um toque, sem mudar o registro de hoje
  await q.locator('.tabbar [data-v=hoje]').click();
  await q.locator('.qbtn[data-act=activity]').click();
  await q.locator('[data-act=tf-use]').first().click();
  assert.equal(await q.locator('#tf-name').inputValue(), 'Costas e bíceps');
  assert.equal(await q.locator('.ex-load').first().inputValue(), '32.5');
  if (SHOTS) await q.screenshot({ path: SHOTS + '/p1-repetir.png' });
  await q.locator('.sheet-x').click(); await q.waitForTimeout(300);
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Percurso 2: uma refeição registrada ensina uma favorita que vira um toque; encher a garrafa não conta como beber', async () => {
  const c = await mkctx({ viewport: { width: 375, height: 667 } });
  const { q, errs } = await matheus(c, { obstacles: { hidratacao: ['esquece'], alimentacao: ['fora'] } });
  await q.evaluate(async () => {
    const E = await import('./js/engine.js');
    let s = JSON.parse(localStorage.getItem('cronica-v2'));
    const x = new Date(); x.setDate(x.getDate() - 2); x.setHours(12, 30);
    const k = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    s.missions.find((m) => m.id === 'tpl-a-restaurante').days = [0, 1, 2, 3, 4, 5, 6];
    s = E.logAction(s, { missionId: 'tpl-a-restaurante', day: k, now: x.getTime(), detail: { food: 'Cenoura com repolho', where: 'restaurante' } }).state;
    const wsOf = (d) => { const y = new Date(d); y.setDate(y.getDate() - ((y.getDay() + 6) % 7)); return `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`; };
    const w = wsOf(new Date()), w0 = wsOf(new Date(Date.now() - 7 * 864e5));
    s.weekReviews = { [w]: k, [w0]: k }; // sem revisão da semana na frente do convite
    localStorage.setItem('cronica-v2', JSON.stringify(s));
  });
  await q.reload(); await q.waitForTimeout(400);
  // hoje, no restaurante, a mesma escolha
  await q.locator('.cbox[data-id=tpl-a-restaurante]').click(); await q.waitForTimeout(300);
  await q.locator('#toast-root [data-act=log-open]').click();
  await q.locator('#df-food').fill('cenoura com repolho');
  await q.locator('[data-act=log-save]').click(); await q.waitForTimeout(400);
  // o Crônica percebe e pergunta (com o porquê)
  assert.match(await q.locator('.week-card').innerText(), /apareceu 2 vezes[\s\S]*Por que isto apareceu/i);
  if (SHOTS) await q.screenshot({ path: SHOTS + '/p2-percebeu.png' });
  await q.locator('.week-card [data-act=sg][data-v=accept]').click();
  await q.locator('#sg-name').fill('Meu almoço de restaurante');
  await q.locator('[data-act=sg-save]').click(); await q.waitForTimeout(300);
  let st = await getStateOf(q);
  assert.equal(st.templates.find((t) => t.family === 'refeicao').name, 'Meu almoço de restaurante');
  // e a próxima escolha fica a um toque (salada, ainda pendente hoje)
  await q.locator('.check:has([data-id=tpl-salada]) .body').click();
  await q.locator('[data-act=use-fav]').first().click(); await q.waitForTimeout(500);
  st = await getStateOf(q);
  assert.equal(st.logs.find((l) => l.missionId === 'tpl-salada').detail.food, 'Meu almoço de restaurante');
  // grimório guarda a descoberta
  await q.locator('.tabbar [data-v=ficha]').click();
  assert.match(await q.locator('.grimoire').innerText(), /Meu almoço de restaurante/);
  // garrafa: encher é preparação, não conta como beber
  await q.locator('.tabbar [data-v=hoje]').click();
  await q.locator('.cbox[data-id=tpl-h-garrafa]').click(); await q.waitForTimeout(300);
  await q.locator('#toast-root [data-act=log-open]').click();
  assert.equal(await q.locator('#df-filled.on').count(), 1, 'enchi = preparação');
  await q.locator('#df-ml').fill('600');
  await q.locator('[data-act=log-save]').click(); await q.waitForTimeout(300);
  st = await getStateOf(q);
  assert.ok(!st.logs.some((l) => l.missionId === 'tpl-agua'), 'a meta de água não andou');
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Percurso 3: corrigir no Histórico atualiza Hoje, Ficha e capítulo sem duplicar', async () => {
  const c = await mkctx({ viewport: { width: 375, height: 667 } });
  const { q, errs } = await matheus(c);
  await q.locator('.cbox[data-id=tpl-treino]').click();
  await q.locator('[data-act=w-plan]').click(); await q.waitForTimeout(800);
  let st = await getStateOf(q);
  const xp0 = xpOf(st);
  const id = st.logs.find((l) => l.missionId === 'tpl-treino').id;
  await q.locator('.tabbar [data-v=historico]').click();
  await q.locator('[data-act=jfam][data-v=treino]').click();
  await q.locator('.jl').first().click();
  await q.locator('#tf-min [data-pick="30"]').click();
  await q.locator('#tf-int [data-pick=leve]').click();
  await q.locator('details.more summary').click();
  await q.locator('#tf-note').fill('Fiz só metade, joelho incomodou');
  await q.locator('[data-act=log-save]').click(); await q.waitForTimeout(500);
  st = await getStateOf(q);
  const l = st.logs.find((x) => x.id === id);
  assert.equal(l.minutes, 30); assert.equal(l.intensity, 'leve');
  assert.ok(xpOf(st) < xp0, 'XP corrigido para baixo');
  assert.equal(st.logs.filter((x) => x.missionId === 'tpl-treino').length, 1, 'sem duplicar');
  await q.locator('.tabbar [data-v=ficha]').click();
  assert.match(await q.locator('.hero').innerText(), new RegExp(`${xpOf(st)} XP no total`), 'Ficha com o valor novo');
  await q.locator('.tabbar [data-v=hoje]').click();
  assert.equal(await q.locator('.cbox.done[data-id=tpl-treino]').count(), 1, 'continua feito em Hoje');
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Rascunho só quando há algo escrito; foco pausado não conta o intervalo; Ficha oculta o privado', async () => {
  const c = await mkctx({ viewport: { width: 375, height: 667 } });
  const { q, errs } = await matheus(c, { goals: ['foco', 'parar'], track: { cigarro: true }, obstacles: { tabaco: ['gatilho'] } });
  await q.evaluate(() => { const s = JSON.parse(localStorage.getItem('cronica-v2')); s.settings.hideSensitive = true; localStorage.setItem('cronica-v2', JSON.stringify(s)); });
  await q.reload(); await q.waitForTimeout(300);
  await q.locator('.qbtn[data-act=activity]').click(); await q.waitForTimeout(300);
  assert.ok(!/Rascunho/.test(await q.locator('#toast-root').innerText()), 'abrir não cria rascunho');
  await q.locator('#tf-name').fill('Pernas');
  await q.locator('.sheet-x').click(); await q.waitForTimeout(300);
  await q.locator('.qbtn[data-act=activity]').click(); await q.waitForTimeout(300);
  assert.equal(await q.locator('#tf-name').inputValue(), 'Pernas', 'fechar sem querer não perde o que foi escrito');
  await q.locator('.sheet-x').click(); await q.waitForTimeout(300);
  // foco: começar, pausar, esperar, encerrar → guarda só o tempo trabalhado
  await q.locator('.cbox[data-id=tpl-foco]').click();
  await q.locator('#f-task').fill('Proposta');
  await q.locator('#f-min .chip[data-pick="15"]').click();
  await q.locator('[data-act=focus-start]').click(); await q.waitForTimeout(300);
  await q.locator('[data-act=timer-pause]').click(); await q.waitForTimeout(200);
  // trabalhou 8 min, pausou e ficou meia hora parado
  await q.evaluate(() => { const s = JSON.parse(localStorage.getItem('cronica-v2')); const t = s.timer; t.startedAt -= 38 * 60000; t.endsAt -= 38 * 60000; t.pausedAt -= 30 * 60000; localStorage.setItem('cronica-v2', JSON.stringify(s)); });
  await q.reload(); await q.waitForTimeout(300);
  assert.match(await q.locator('.timer').innerText(), /pausado/i);
  await q.locator('[data-act=timer-resume]').click(); await q.waitForTimeout(200);
  await q.locator('[data-act=timer-end]').click();
  await q.locator('#te-next').fill('Revisar números');
  await q.locator('[data-act=timer-end-ok]').click(); await q.waitForTimeout(500);
  const st = await getStateOf(q);
  const f = st.logs.find((l) => l.type === 'focus');
  assert.ok(f.minutes >= 7 && f.minutes <= 9, `guardou ~8 min, não o intervalo (${f.minutes})`);
  assert.equal(f.detail.nextStep, 'Revisar números');
  assert.equal(st.timer, null);
  await q.locator('.check:has([data-id=tpl-foco]) .body').click();
  assert.match(await q.locator('.sheet').innerText(), /Da última vez[\s\S]*Proposta[\s\S]*próximo passo: Revisar números/i);
  await q.locator('.sheet-x').click(); await q.waitForTimeout(300);
  // Ficha com "ocultar": nada de cigarro no domínio dos hábitos
  await q.locator('.tabbar [data-v=ficha]').click();
  assert.ok(!/fum|cigarro|gatilho/i.test(await q.locator('#app').innerText()), 'Ficha sem conteúdo privado');
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Modalidade própria, região na mobilidade e convite para repetir o modelo do plano', async () => {
  const c = await mkctx({ viewport: { width: 375, height: 667 } });
  const { q, errs } = await matheus(c);
  // registrar fora do plano com modalidade própria
  await q.locator('.qbtn[data-act=activity]').click();
  await q.locator('#tf-act [data-pick=outra]').click();
  await q.locator('#tf-name').fill('Futebol de quarta');
  await q.locator('[data-act=activity-save]').click(); await q.waitForTimeout(500);
  let st = await getStateOf(q);
  const fut = st.logs.find((l) => l.activity === 'outra');
  assert.ok(fut && fut.xp > 0 && fut.detail.name === 'Futebol de quarta');
  // mobilidade mostra região, musculação não
  await q.locator('.qbtn[data-act=activity]').click();
  assert.equal(await q.locator('.tf-region').isVisible(), false);
  await q.locator('#tf-act [data-pick=mobilidade]').click();
  await q.locator('details.more summary').click();
  await q.locator('#tf-region').fill('quadril');
  await q.locator('[data-act=activity-save]').click(); await q.waitForTimeout(500);
  st = await getStateOf(q);
  assert.equal(st.logs.find((l) => l.activity === 'mobilidade').detail.region, 'quadril');
  // um modelo com os mesmos grupos do plano vira convite no treino do dia, sem trocar nada sozinho
  await q.evaluate(async () => {
    const E = await import('./js/engine.js');
    const s = JSON.parse(localStorage.getItem('cronica-v2'));
    localStorage.setItem('cronica-v2', JSON.stringify(E.saveTemplate(s, { family: 'treino', name: 'Meu A', groups: ['peito', 'triceps'], exercises: [{ name: 'Supino reto', sets: 4, reps: 8, load: 40, unit: 'kg' }] }).state));
  });
  await q.reload(); await q.waitForTimeout(400);
  await q.locator('.cbox[data-id=tpl-treino]').click();
  await q.locator('.sheet [data-act=tpl-use]', { hasText: 'Quer repetir seu modelo “Meu A”' }).click(); await q.waitForTimeout(300);
  assert.equal(await q.locator('#tf-name').inputValue(), 'Meu A');
  assert.equal(await q.locator('.ex-load').first().inputValue(), '40');
  assert.equal((await getStateOf(q)).logs.filter((l) => l.missionId === 'tpl-treino').length, 0, 'nada salvo sem confirmar');
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Corrente, chefe do capítulo e baú com relíquia', async () => {
  const c = await mkctx({ viewport: { width: 375, height: 667 } });
  const { q, errs } = await matheus(c);
  // encadear "Desacelere" depois de "fruta" pelo detalhe da missão
  await q.locator('.check .body[data-id=tpl-sono]').click();
  await q.locator('.sheet [data-act=chain-set][data-after=tpl-fruta]').click(); await q.waitForTimeout(400);
  assert.match(await q.locator('.sheet .chain-box').innerText(), /fruta → Desacelere/);
  assert.equal((await getStateOf(q)).missions.find((m) => m.id === 'tpl-sono').after, 'tpl-fruta');
  await q.locator('.sheet .sheet-x').click();
  await q.waitForTimeout(400);
  const order = await q.locator('.checklist-card .check .body').evaluateAll((els) => els.map((e) => e.dataset.id));
  assert.equal(order.indexOf('tpl-sono'), order.indexOf('tpl-fruta') + 1, 'a próxima da corrente vem logo abaixo');
  assert.match(await q.locator('.check .body[data-id=tpl-sono]').innerText(), /depois de Coma pelo menos 1 fruta/);
  // concluir a primeira oferece a próxima; concluir a próxima dá o bônus
  await q.locator('.cbox[data-id=tpl-fruta]').click(); await q.waitForTimeout(500);
  await q.locator('.toast [data-act=mission-menu][data-id=tpl-sono]').click(); await q.waitForTimeout(300);
  await q.locator('.sheet [data-act=complete][data-id=tpl-sono]').click(); await q.waitForTimeout(600);
  assert.match(await q.locator('.toast').innerText(), /Corrente completa · \+5 XP/);
  if (SHOTS) await q.screenshot({ path: SHOTS + '/e2e-corrente.png' });
  let st = await getStateOf(q);
  assert.equal(st.logs.filter((l) => l.type === 'chain').length, 1);
  // chefe do capítulo em Missões
  await q.evaluate(async () => {
    const E = await import('./js/engine.js'); const U = await import('./js/util.js');
    const s = JSON.parse(localStorage.getItem('cronica-v2'));
    const d = U.dayKey();
    localStorage.setItem('cronica-v2', JSON.stringify(E.setChallenge(s, U.weekStart(d), { type: 'variedade', a: 'tpl-salada', b: 'tpl-fruta', n: 1 }, d)));
  });
  await q.reload(); await q.waitForTimeout(400);
  assert.match(await q.locator('.card.hints').innerText(), /Ogro da Pressa/);
  await q.locator('[data-act=tab][data-v=missoes]').first().click(); await q.waitForTimeout(300);
  assert.match(await q.locator('.boss').innerText(), /Ogro da Pressa[\s\S]*1 de 2 de vida/);
  // baú: zerar a quest diária abre um baú com relíquia, que entra na coleção da Ficha
  await q.evaluate(async () => {
    const E = await import('./js/engine.js');
    let s = JSON.parse(localStorage.getItem('cronica-v2'));
    const d = (await import('./js/util.js')).dayKey();
    for (const it of E.dayChecklist(s, d, d)) {
      if (it.m.id === 'tpl-salada' || it.status === 'concluida') continue;
      const r = E.logAction(s, { missionId: it.m.id, day: d, now: Date.now(), ...(it.m.goal ? { complete: true } : {}), ...(E.isTimed(it.m.activity) ? { minutes: it.m.minutes } : {}) });
      if (r.ok) s = r.state;
    }
    localStorage.setItem('cronica-v2', JSON.stringify(s));
  });
  await q.reload(); await q.waitForTimeout(400);
  await q.locator('[data-act=tab][data-v=hoje]').first().click().catch(() => {}); await q.waitForTimeout(300);
  await q.locator('.cbox[data-id=tpl-salada]').click();
  let seen = '';
  for (let i = 0; i < 12 && !/Baú aberto/.test(seen); i++) {
    await q.waitForTimeout(400);
    const lv = q.locator('.levelup:not(.out)');
    if (await lv.count()) { seen = await lv.first().innerText(); if (!/Baú aberto/.test(seen)) await lv.first().click().catch(() => {}); }
  }
  assert.match(seen, /Baú aberto: .+/);
  if (SHOTS) await q.screenshot({ path: SHOTS + '/e2e-bau.png' });
  await q.locator('.levelup:not(.out)').first().click().catch(() => {});
  await q.waitForTimeout(500);
  await q.locator('[data-act=tab][data-v=ficha]').first().click(); await q.waitForTimeout(400);
  assert.match(await q.locator('.section-title', { hasText: 'Relíquias' }).innerText(), /Relíquias · 1\/20/i);
  await q.locator('.relic:not(.locked)').first().click(); await q.waitForTimeout(300);
  assert.match(await q.locator('.sheet').innerText(), /Encontrada em/);
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Lembretes: Android recebe a agenda e o que foi feito sai; iPhone vai para o Calendário', async () => {
  // Android (APK simulado): a ponte guarda o que o Crônica manda
  const c = await mkctx({ viewport: { width: 375, height: 667 } });
  await c.addInitScript(() => {
    window.__sent = [];
    window.CronicaAndroid = { getVersionCode: () => 99999, setReminders: (j) => window.__sent.push(JSON.parse(j)), notificationState: () => 'ok',
      requestNotifications: () => setTimeout(() => window.cronicaNotificacoes && window.cronicaNotificacoes(), 50), openNotificationSettings: () => {} };
  });
  const { q, errs } = await matheus(c);
  await q.locator('[data-act=settings]').first().click();
  await q.locator('[data-act=rem-on]').click(); await q.waitForTimeout(400);
  assert.match(await q.locator('.sheet').innerText(), /Próximo: (hoje|amanhã)/);
  let last = await q.evaluate(() => window.__sent.at(-1));
  assert.ok(last.length > 0, 'agenda enviada ao Android');
  assert.ok(last.every((r) => r.at > Date.now() - 1000 && r.title && r.id));
  const st = await getStateOf(q);
  assert.equal(st.settings.reminders.on, true);
  // marcar a salada como feita tira o lembrete dela de hoje
  await q.locator('.sheet-x').click(); await q.waitForTimeout(200);
  const before = await q.evaluate(() => window.__sent.at(-1).filter((r) => r.id.startsWith('m:tpl-salada:')).length);
  await q.locator('.cbox[data-id=tpl-salada]').click(); await q.waitForTimeout(1300);
  const after = await q.evaluate(() => window.__sent.at(-1).filter((r) => r.id.startsWith('m:tpl-salada:')).length);
  const saladToday = await q.evaluate(() => { const d = new Date(); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return window.__sent.at(-1).some((r) => r.id === `m:tpl-salada:${k}`); });
  assert.equal(saladToday, false, 'salada feita não toca hoje');
  assert.ok(after <= before);
  // desligar manda lista vazia
  await q.locator('[data-act=settings]').first().click();
  await q.locator('[data-act=rem-on]').click(); await q.waitForTimeout(300);
  last = await q.evaluate(() => window.__sent.at(-1));
  assert.deepEqual(last, []);
  assert.deepEqual(errs, []);
  await c.close();
  // iPhone: sem ponte nativa, o caminho é o Calendário
  const c2 = await mkctx({ viewport: { width: 375, height: 667 } });
  const r2 = await matheus(c2);
  await r2.q.locator('[data-act=settings]').first().click();
  assert.equal(await r2.q.locator('[data-act=rem-on]').count(), 0);
  await r2.q.locator('[data-act=rem-ics]').click(); await r2.q.waitForTimeout(300);
  assert.match(await r2.q.locator('.sheet').innerText(), /lembretes? semana/i);
  const href = await r2.q.locator('.sheet a.btn').getAttribute('href');
  const ics = await r2.q.evaluate(async (u) => (await fetch(u)).text(), href);
  assert.match(ics, /BEGIN:VCALENDAR[\s\S]*BEGIN:VALARM/);
  assert.doesNotMatch(ics, /fum|cigarro/i);
  if (SHOTS) await r2.q.screenshot({ path: SHOTS + '/lembretes-iphone.png' });
  assert.deepEqual(r2.errs, []);
  await c2.close();
});

await step('iPhone pelo ntfy: canal, teste, lembretes agendados sem duplicar e sem cigarro', async () => {
  const c = await mkctx({ viewport: { width: 375, height: 667 } });
  const posts = [];
  await c.route('https://ntfy.sh/**', async (route) => { posts.push(JSON.parse(route.request().postData() || '{}')); await route.fulfill({ status: 200, contentType: 'application/json', body: '{"id":"x"}', headers: { 'access-control-allow-origin': '*' } }); });
  const { q, errs } = await matheus(c, { track: { cigarro: true } });
  await q.locator('[data-act=settings]').first().click();
  await q.locator('[data-act=ntfy-setup]').click();
  const topic = (await q.locator('#ntfy-topic').innerText()).trim();
  assert.match(topic, /^cronica-[a-z0-9]{15}$/);
  if (SHOTS) { await q.waitForTimeout(800); await q.screenshot({ path: SHOTS + '/ntfy-setup.png' }); }
  await q.locator('[data-act=ntfy-test]').click(); await q.waitForTimeout(300);
  assert.equal(posts.length, 1); assert.equal(posts[0].topic, topic); assert.ok(!posts[0].delay, 'teste chega na hora');
  await q.locator('[data-act=ntfy-on]').click(); await q.waitForTimeout(2500);
  const sched = posts.slice(1);
  assert.ok(sched.length > 0, 'lembretes agendados');
  assert.ok(sched.every((p) => p.topic === topic && Number(p.delay) * 1000 > Date.now() && Number(p.delay) * 1000 < Date.now() + 24.1 * 3600e3));
  assert.ok(!sched.some((p) => /fum|cigarro/i.test(p.title + p.message)));
  // reabrir não manda de novo
  await q.reload(); await q.waitForTimeout(2500);
  assert.equal(posts.length, 1 + sched.length, 'sem duplicar');
  await q.locator('[data-act=settings]').first().click();
  assert.match(await q.locator('.sheet').innerText(), /Próximo: (hoje|amanhã)/);
  if (SHOTS) { await q.waitForTimeout(800); await q.locator('.sheet .section-title:has-text("Lembretes")').scrollIntoViewIfNeeded(); await q.screenshot({ path: SHOTS + '/ntfy-ligado.png' }); }
  assert.deepEqual(errs, []);
  await c.close();
});

await step('Layout em tela pequena (320px) sem rolagem lateral', async () => {
  const c = await mkctx({ viewport: { width: 320, height: 568 } });
  const q = await c.newPage();
  const st = await getState(p);
  await q.goto(URL0); await q.evaluate((s) => localStorage.setItem('cronica-v2', JSON.stringify(s)), st); await q.reload();
  for (const v of ['hoje', 'missoes', 'ficha', 'historico']) {
    while (await q.locator('.levelup').count()) { await q.locator('.levelup').click(); await q.waitForTimeout(300); }
    await q.locator(`.tabbar [data-v=${v}]`).click();
    const w = await q.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(w[0] <= w[1], `${v}: ${w[0]} > ${w[1]}`);
    if (SHOTS) await q.screenshot({ path: `${SHOTS}/e2e-320-${v}.png`, fullPage: true });
  }
  await c.close();
});

await step('Reduzir Movimento: celebração sem animação', async () => {
  const c = await mkctx({ reducedMotion: 'reduce' });
  const q = await c.newPage();
  const st = await getState(p);
  st.logs = st.logs.filter((l) => !['impulso', 'troca'].includes(l.rule?.group) && !['relapse', 'penalty'].includes(l.type));
  await q.goto(URL0); await q.evaluate((s) => localStorage.setItem('cronica-v2', JSON.stringify(s)), st); await q.reload();
  await resist(q, 'cigarro');
  await q.locator('.levelup').waitFor({ timeout: 3000 });
  const dur = await q.evaluate(() => getComputedStyle(document.querySelector('.levelup .core')).animationDuration);
  assert.ok(parseFloat(dur) < 0.01, 'duração ' + dur);
  await c.close();
});

await step('Restaurar backup em aparelho novo', async () => {
  const st = await getState(p);
  const c = await mkctx(); const q = await c.newPage();
  await q.goto(URL0);
  await q.locator('[data-act=onb-import]').click().catch(() => {});
  await q.locator('#import-file-onb').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'cronica-backup', version: 2, data: st })) });
  await q.locator('[data-act=import-confirm]').click(); await q.waitForTimeout(300);
  await q.locator('.tabbar [data-v=ficha]').click();
  assert.match(await q.locator('.hero').innerText(), new RegExp(`${xpOf(st)} XP no total`));
  await c.close();
});

await step('Arrastar painel para baixo fecha; arrasto curto volta', async () => {
  const c = await mkctx(); const q = await c.newPage();
  const st = await getState(p);
  await q.goto(URL0); await q.evaluate((s) => localStorage.setItem('cronica-v2', JSON.stringify(s)), st); await q.reload();
  const cdp = await c.newCDPSession(q);
  const drag = async (from, to, steps, ms) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: from }] });
    for (let i = 1; i <= steps; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 200, y: from + ((to - from) * i) / steps }] }); await q.waitForTimeout(ms); }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await q.waitForTimeout(450);
  };
  await q.locator('[data-act=settings]').click(); await q.waitForTimeout(400);
  const top = await q.locator('.sheet').evaluate((e) => e.getBoundingClientRect().top);
  await drag(top + 20, top + 70, 10, 40); // curto e lento
  assert.equal(await q.locator('.sheet').count(), 1, 'arrasto curto não fecha');
  assert.equal(await q.locator('.sheet').evaluate((e) => e.style.transform), '', 'volta para o lugar');
  await drag(top + 20, top + 260, 8, 16); // longo
  assert.equal(await q.locator('#sheet-root .scrim').count(), 0, 'arrasto longo fecha');
  await c.close();
});

await step('Sem erros de JavaScript na página', async () => { assert.deepEqual(errors, []); });

await browser.close();
server.close();
const fails = results.filter((r) => r[0] !== 'ok');
console.log(`\n${results.length - fails.length}/${results.length} verificações passaram.`);
process.exit(fails.length ? 1 : 0);
