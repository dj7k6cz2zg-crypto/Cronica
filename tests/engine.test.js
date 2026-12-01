import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { addDays, weekStart, weekday } from '../js/util.js';

const MON = '2026-11-30'; // segunda-feira
const at = (day, h = 10, mi = 0) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };

const profileA = {
  priorities: ['hidratacao', 'alimentacao', 'sono'], easy: ['treino'], hard: ['hidratacao'],
  workDays: [1, 2, 3, 4, 5], periods: ['manha', 'tarde'], timeNormal: 20, timeBusy: 5,
  training: { perWeek: 4, days: [1, 2, 4, 5], level: 'experiente' }, windDown: '22:30',
};
const profileB = {
  priorities: ['foco', 'organizacao', 'recuperacao'], easy: [], hard: ['foco'],
  workDays: [0, 1, 2, 3, 4, 5, 6], periods: ['noite'], timeNormal: 10, timeBusy: 2,
  training: { perWeek: 0 }, trackSmoke: true,
};

function stateWith(profile, day = MON) {
  const plan = E.generatePlan(profile, addDays(day, -21));
  return E.applyPlan(E.emptyState(), plan, profile);
}

test('dois perfis diferentes recebem planos diferentes', () => {
  const a = E.generatePlan(profileA, MON), b = E.generatePlan(profileB, MON);
  const ta = a.missions.map((m) => m.template), tb = b.missions.map((m) => m.template);
  assert.notDeepEqual(ta, tb);
  assert.equal(ta[0], 'agua', 'hidratação difícil + prioridade 1 vem primeiro');
  assert.ok(ta.includes('treino') && a.missions.find((m) => m.template === 'treino').days.length === 4);
  assert.ok(tb.includes('foco') && tb.includes('resist-cigarro') && !tb.includes('treino'));
  assert.equal(b.missions.find((m) => m.template === 'foco').minutes, 5, '10 min por dia → blocos de 5');
  assert.equal(b.missions.find((m) => m.template === 'organizacao').period, 'noite');
  assert.match(a.summary, /água/);
  assert.notEqual(a.summary, b.summary);
  // água ganha prioridade sobre treino quando treino já é fácil
  const agua = a.missions.find((m) => m.template === 'agua'), treino = a.missions.find((m) => m.template === 'treino');
  assert.ok(agua.score > treino.score);
});

test('nível sobe preservando excedente e desfazer corrige', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'imp', kind: 'habit', name: 'Segurei', attr: 'disciplina', xp: 15, rule: { group: 'impulso', xp: 15, cap: 1 }, createdDay: '2026-01-01' }));
  s.logs.push({ id: 'seed', day: '2026-11-01', ts: 1, name: 'x', attr: 'disciplina', xp: 190, type: 'legacy' });
  assert.deepEqual([E.levelInfo(190).level, E.levelInfo(190).into], [2, 90]);
  const r = E.logAction(s, { missionId: 'imp', day: MON, now: at(MON) });
  assert.ok(r.ok);
  const li = E.levelInfo(E.totals(r.state).byAttr.disciplina);
  assert.deepEqual([li.level, li.into], [3, 5]);
  assert.equal(E.totals(r.state).total - E.totals(s).total, 15, 'geral soma 15, não 30');
  const u = E.undoLog(r.state, r.log.id);
  const lu = E.levelInfo(E.totals(u.state).byAttr.disciplina);
  assert.deepEqual([lu.level, lu.into], [2, 90]);
  assert.equal(u.state.logs.length, 1);
});

test('água, salada e escolha de disciplina em um toque; toque duplo não duplica', () => {
  let s = stateWith({ ...profileA, trackSmoke: true, trackAlcohol: true });
  const day = MON;
  // água: primeiro toque preenche a pausa planejada
  let r = E.logAction(s, { missionId: 'tpl-agua', day, now: at(day, 10) });
  assert.equal(r.log.xp, 5); assert.equal(r.log.type, 'trigger');
  const dbl = E.logAction(r.state, { missionId: 'tpl-agua', day, now: at(day, 10) + 300 });
  assert.equal(dbl.ok, false); assert.equal(dbl.dup, 'rapid');
  s = r.state;
  // depois de cumprir as pausas, registros extras valem 0 XP
  r = E.logAction(s, { missionId: 'tpl-agua', day, now: at(day, 14) }); s = r.state; assert.equal(r.log.xp, 5);
  r = E.logAction(s, { missionId: 'tpl-agua', day, now: at(day, 16) }); s = r.state;
  assert.equal(r.log.type, 'extra'); assert.equal(r.log.xp, 0);
  // salada (segunda não é dia planejado → bônus, ainda 10 XP, uma vez por dia)
  r = E.logAction(s, { missionId: 'tpl-salada', day, now: at(day, 12) }); s = r.state;
  assert.equal(r.log.xp, 10);
  r = E.logAction(s, { missionId: 'tpl-salada', day, now: at(day, 13) });
  assert.equal(r.ok, false);
  // impulsos: primeira do grupo 15, próximas 0
  r = E.logAction(s, { missionId: 'tpl-resist-cigarro', day, now: at(day, 15) }); s = r.state; assert.equal(r.log.xp, 15);
  r = E.logAction(s, { missionId: 'tpl-resist-alcool', day, now: at(day, 15) + 100 }); s = r.state; assert.equal(r.log.xp, 0);
  // desfazer a primeira transfere os 15 para a seguinte (continua 15 no dia)
  const first = s.logs.find((l) => l.missionId === 'tpl-resist-cigarro');
  const u = E.undoLog(s, first.id);
  assert.equal(u.state.logs.filter((l) => l.rule?.group === 'impulso').reduce((a, l) => a + l.xp, 0), 15);
});

test('importação repetida não duplica XP', () => {
  let s = stateWith(profileA);
  s = E.logAction(s, { missionId: 'tpl-agua', day: MON, now: at(MON) }).state;
  const backup = JSON.stringify(E.makeBackup(s));
  const empty = E.emptyState();
  const p1 = E.parseBackup(backup); assert.ok(p1.ok);
  const m1 = E.mergeState(empty, p1.state);
  const m2 = E.mergeState(m1.state, E.parseBackup(backup).state);
  assert.equal(m2.added, 0);
  assert.equal(E.totals(m2.state).total, E.totals(s).total);
  // estado antigo da Trilha, sem ids, importado duas vezes
  const trilha = { missions: [{ name: 'Ler 10 páginas', attr: 'Inteligência', xp: 10 }], logs: [
    { day: '2026-10-01', name: 'Ler 10 páginas', attr: 'Inteligência', xp: 10 },
    { day: '2026-10-01', name: 'Ler 10 páginas', attr: 'Inteligência', xp: 10 },
    { id: 7, day: '2026-10-02', name: 'Poupar', attr: 'Prosperidade', xp: 20 }], profile: { tempo: '20', periodo: 'Manhã' } };
  const t = E.parseBackup(JSON.stringify(trilha));
  assert.equal(t.kind, 'trilha'); assert.equal(t.state.logs.length, 3);
  const a = E.mergeState(m2.state, t.state), b = E.mergeState(a.state, E.parseBackup(trilha).state);
  assert.equal(a.added, 3); assert.equal(b.added, 0);
  assert.equal(E.totals(b.state).byAttr.inteligencia, 20);
  assert.equal(E.totals(b.state).byAttr.prosperidade, 20);
  assert.equal(b.state.missions.find((m) => m.name === 'Ler 10 páginas').status, 'paused');
  assert.equal(E.parseBackup('{oops').ok, false);
  assert.equal(E.parseBackup({ foo: 1 }).ok, false);
});

test('dia livre preserva sequência; perder quebra; reagendar e versão menor', () => {
  let s = stateWith(profileA);
  const m = E.findMission(s, 'tpl-treino'); // seg, ter, qui, sex
  const prevMon = addDays(MON, -7);
  for (const d of [prevMon, addDays(prevMon, 1), addDays(prevMon, 3)]) s = E.logAction(s, { missionId: m.id, day: d, now: at(d) }).state;
  s = E.setFreeDay(s, addDays(prevMon, 4), true); // sexta livre
  const today = MON;
  assert.equal(E.dayStatus(s, m, addDays(prevMon, 4), today), 'livre');
  assert.equal(E.streak(s, m, today), 3, 'dia livre e domingo sem missão não quebram; hoje pendente não quebra');
  // sem dia livre, a sexta perdida quebraria
  const s2 = E.setFreeDay(s, addDays(prevMon, 4), false);
  assert.equal(E.streak(s2, m, today), 0);
  // corrido: versão menor conta e vale menos XP
  let r = E.logAction(s, { missionId: m.id, day: today, now: at(today), variant: 'small' });
  assert.equal(r.log.type, 'small'); assert.equal(r.log.xp, E.smallXP(m)); assert.ok(r.log.xp < m.xp);
  assert.equal(E.streak(r.state, m, today), 4);
  // reagendar terça para quarta
  const tue = addDays(today, 1), wed = addDays(today, 2);
  const rs = E.reschedule(r.state, m.id, tue, wed);
  assert.equal(E.dayStatus(rs, m, tue, wed), 'reagendada');
  assert.equal(E.dayStatus(rs, m, wed, wed), 'pendente');
  assert.equal(E.streak(rs, m, wed), 4);
});

test('desafio adaptativo da salada: 2 → propõe 3 só com regularidade e esforço tranquilo', () => {
  let s = stateWith(profileA, MON);
  const sal = E.findMission(s, 'tpl-salada');
  assert.deepEqual(sal.days.sort(), [2, 4]);
  const ws = addDays(weekStart(MON), -7);
  for (const off of [-6, -4, 1, 3]) { // duas semanas seguidas = regularidade
    const d = addDays(ws, off);
    const r = E.logAction(s, { missionId: sal.id, day: d, now: at(d, 12), meta: { effort: 'tranquilo' } });
    s = r.state;
  }
  const rv = E.reviewFor(s, E.findMission(s, sal.id), MON);
  assert.equal(rv.kind, 'increase'); assert.equal(rv.to, 3);
  const s3 = E.applyReview(s, sal.id, ws, 'increase');
  assert.equal(E.findMission(s3, sal.id).days.length, 3);
  assert.equal(E.reviewFor(s3, E.findMission(s3, sal.id), MON), null, 'decisão registrada não repete');
  // não cumpriu → oferece ajuste, não aumento
  let f = stateWith(profileA, MON);
  f = E.logAction(f, { missionId: sal.id, day: addDays(ws, 1), now: at(addDays(ws, 1)) }).state;
  assert.equal(E.reviewFor(f, E.findMission(f, sal.id), MON).kind, 'adjust');
  // água e treino nunca recebem proposta de aumento
  assert.notEqual(E.findMission(s, 'tpl-agua').adaptive, 'up');
  assert.notEqual(E.findMission(s, 'tpl-treino').adaptive, 'up');
});

test('desafio semanal conta ações já feitas e recompensa uma única vez', () => {
  let s = stateWith(profileA, MON);
  const ws = weekStart(MON);
  s = E.setChallenge(s, ws, { type: 'dupla', a: 'tpl-agua', b: 'tpl-salada', n: 2 });
  for (const off of [0, 1]) {
    const d = addDays(ws, off);
    s = E.logAction(s, { missionId: 'tpl-agua', day: d, now: at(d, 9) }).state;
  }
  let r = E.logAction(s, { missionId: 'tpl-salada', day: ws, now: at(ws, 12) }); s = r.state;
  assert.equal(r.reward, null);
  r = E.logAction(s, { missionId: 'tpl-salada', day: addDays(ws, 1), now: at(addDays(ws, 1), 12) }); s = r.state;
  assert.ok(r.reward?.granted);
  assert.equal(s.logs.filter((l) => l.type === 'challenge').length, 1);
  const u = E.undoLog(s, r.log.id);
  assert.equal(u.state.logs.filter((l) => l.type === 'challenge').length, 0, 'desfazer revoga a recompensa');
});

test('bloco de foco: id do cronômetro evita duplicar', () => {
  let s = stateWith(profileB, MON);
  const r = E.logAction(s, { missionId: 'tpl-foco', day: MON, now: at(MON), timerId: 'T1', meta: { minutes: 5 } });
  assert.equal(r.log.xp, 10);
  assert.equal(E.logAction(r.state, { missionId: 'tpl-foco', day: MON, now: at(MON) + 9999, timerId: 'T1' }).ok, false);
});

test('próxima ação respeita horário e período', () => {
  const s = stateWith(profileA, MON);
  const tue = addDays(MON, 1);
  const morning = E.nextAction(s, new Date(at(tue, 9, 30)));
  assert.equal(morning.m.template, 'agua');
  const night = E.nextAction(s, new Date(at(tue, 22, 20)));
  assert.equal(night.m.template, 'sono');
  assert.equal(weekday(tue), 2);
});

test('resumo semanal com números reais e privacidade', () => {
  let s = stateWith({ ...profileA, trackSmoke: true }, MON);
  const ws = addDays(weekStart(MON), -7);
  for (const off of [0, 1, 2]) { const d = addDays(ws, off); s = E.logAction(s, { missionId: 'tpl-agua', day: d, now: at(d) }).state; }
  s = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: ws, now: at(ws, 20) }).state;
  const water = E.findMission(s, 'tpl-agua');
  const sum = E.weekSummary(s, ws, MON, { hideSensitive: false });
  const planned = 5 * water.triggers.length;
  assert.ok(sum.lines.some((l) => l.text === `Você cumpriu 3 de ${planned} pausas de hidratação planejadas.`), JSON.stringify(sum.lines));
  assert.ok(sum.lines.some((l) => /sem fumar/.test(l.text)));
  const hid = E.weekSummary(s, ws, MON, { hideSensitive: true });
  assert.ok(!hid.lines.some((l) => /fumar|cigarro/.test(l.text)));
});

test('XP decidido pelo app: luta distribui entre atributos e soma uma vez', () => {
  const m = E.makeMission({ id: 'luta', activity: 'luta', kind: 'scheduled', days: [1, 3], minutes: 60, xp: 999, attr: 'foco', createdDay: '2026-01-01' });
  assert.equal(m.xp, 24, 'XP vem da atividade e da duração, não do que foi pedido');
  let s = E.emptyState(); s.missions.push(m);
  const r = E.logAction(s, { missionId: 'luta', day: MON, now: at(MON) });
  const g = Object.fromEntries(r.gains.attrs.map((x) => [x.attr, x.after - x.before]));
  assert.deepEqual(g, { forca: 10, vitalidade: 7, foco: 5, disciplina: 2 });
  assert.equal(r.gains.total.after - r.gains.total.before, 24);
  assert.equal(Object.values(g).reduce((a, b) => a + b, 0), 24);
});

test('teto diário de exercício e atividade registrada conta para a missão planejada', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'yoga', activity: 'yoga', kind: 'scheduled', days: [weekday(MON)], minutes: 45, createdDay: '2026-01-01' }));
  let r = E.logAction(s, { activity: { key: 'yoga', minutes: 60 }, day: MON, now: at(MON, 7) });
  assert.equal(r.log.missionId, 'yoga', 'sem registro duplo: concluiu a missão');
  assert.equal(r.log.xp, 18);
  s = r.state;
  r = E.logAction(s, { activity: { key: 'corrida', minutes: 120 }, day: MON, now: at(MON, 9) }); s = r.state;
  assert.equal(r.log.xp, 40, 'teto por sessão');
  r = E.logAction(s, { activity: { key: 'luta', minutes: 90 }, day: MON, now: at(MON, 19) }); s = r.state;
  assert.equal(r.log.xp, 60 - 18 - 40, 'teto diário de exercício (60)');
  const u = E.undoLog(s, s.logs.find((l) => l.activity === 'corrida').id);
  assert.equal(u.state.logs.find((l) => l.activity === 'luta').xp, 36, 'desfazer libera o teto para a seguinte');
});

test('vontades: doce entra no mesmo grupo diário, com efeito próprio', () => {
  let s = stateWith({ ...profileA, track: { doce: true, cigarro: true } });
  assert.ok(E.findMission(s, 'tpl-resist-doce'));
  let r = E.logAction(s, { missionId: 'tpl-resist-doce', day: MON, now: at(MON, 15) });
  assert.equal(r.log.xp, 15);
  const g = Object.fromEntries(r.gains.attrs.map((x) => [x.attr, x.after - x.before]));
  assert.deepEqual(g, { disciplina: 11, vitalidade: 4 });
  r = E.logAction(r.state, { missionId: 'tpl-resist-cigarro', day: MON, now: at(MON, 16) });
  assert.equal(r.log.xp, 0);
  const sum = E.weekSummary(r.state, weekStart(MON), MON, { hideSensitive: true });
  assert.ok(sum.lines.some((l) => /1 sem doce, 1 privada/.test(l.text)), JSON.stringify(sum.lines));
});

test('dados de versões anteriores são atualizados sem perder histórico', () => {
  const old = { ...E.emptyState(), profile: { priorities: ['treino'], training: { perWeek: 3, days: [1, 3, 5] }, trackSmoke: true, onboarded: true },
    missions: [{ id: 'tpl-treino', template: 'treino', kind: 'scheduled', name: 'Sessão de treino', attr: 'forca', xp: 20, days: [1, 3, 5], status: 'active', createdDay: '2026-11-01' },
      { id: 'tpl-resist-cigarro', template: 'resist-cigarro', kind: 'habit', sensitive: 'cigarro', attr: 'disciplina', xp: 15, rule: { group: 'impulso', xp: 15, cap: 1 }, status: 'active', createdDay: '2026-11-01' },
      { id: 'custom', kind: 'scheduled', name: 'Ler', attr: 'Inteligência', xp: 12, days: [2], createdDay: '2026-11-01' }],
    logs: [{ id: 'c:tpl-treino:2026-11-02', day: '2026-11-02', ts: 1, name: 'Sessão de treino', attr: 'forca', xp: 20, type: 'complete', missionId: 'tpl-treino' }] };
  const up = E.upgradeState(old);
  assert.equal(up.profile.track.cigarro, true);
  assert.deepEqual(up.profile.training.mods.musculacao.days, [1, 3, 5]);
  assert.equal(E.findMission(up, 'tpl-treino').activity, 'musculacao');
  assert.equal(E.findMission(up, 'tpl-resist-cigarro').impulse, 'cigarro');
  assert.equal(E.findMission(up, 'custom').attr, 'inteligencia');
  assert.equal(E.totals(up).byAttr.forca, 20, 'XP antigo intacto');
});

test('intensidade muda o XP do treino e o treino do dia aparece no registro', () => {
  let s = E.emptyState();
  s.profile = { workDays: [1, 2, 3, 4, 5], onboarded: true };
  s = E.setModality(s, 'musculacao', { perWeek: 2, days: [1, 4], minutes: 60, plan: { 1: { name: 'Treino A — Peito e tríceps', items: 'Supino 4x8\nTríceps corda 3x12' } } }, '2026-01-01');
  const m = E.findMission(s, 'tpl-treino');
  assert.deepEqual(m.days, [1, 4]);
  const leve = E.logAction(s, { missionId: m.id, day: MON, now: at(MON), intensity: 'leve' });
  const intensa = E.logAction(s, { missionId: m.id, day: MON, now: at(MON), intensity: 'intensa' });
  assert.equal(leve.log.xp, 16); assert.equal(intensa.log.xp, 27);
  assert.match(intensa.log.name, /Treino A — Peito e tríceps/);
  assert.equal(intensa.log.intensity, 'intensa');
  // frequência sem dias escolhidos → app distribui
  const s2 = E.setModality(s, 'luta', { perWeek: 3, minutes: 60 }, '2026-01-01');
  assert.equal(E.findMission(s2, 'tpl-mod-luta').days.length, 3);
  // remover atividade arquiva a missão e mantém o histórico
  const s3 = E.setModality(intensa.state, 'musculacao', null);
  assert.equal(E.findMission(s3, 'tpl-treino').status, 'archived');
  assert.equal(s3.logs.length, 1);
});

test('revisão: missões pausadas/arquivadas não geram XP', () => {
  let s = stateWith(profileA);
  E.findMission(s, 'tpl-salada').status = 'paused';
  const r = E.logAction(s, { missionId: 'tpl-salada', day: MON, now: at(MON) });
  assert.equal(r.ok, false); assert.equal(r.dup, 'inactive');
});

test('revisão: retomada não conta o primeiro registro da vida da missão', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'a', activity: 'alimentacao', kind: 'scheduled', days: [1], createdDay: MON }));
  s.missions.push(E.makeMission({ id: 'b', activity: 'hidratacao', kind: 'scheduled', days: [1], createdDay: MON }));
  s = E.setChallenge(s, weekStart(MON), { type: 'retomada', a: 'a', b: 'b', n: 1 }, MON);
  const r = E.logAction(s, { missionId: 'a', day: MON, now: at(MON) });
  assert.equal(r.reward, null);
});

test('revisão: ajuste semanal de atividade física atualiza o perfil', () => {
  let s = E.emptyState();
  s.profile = { workDays: [1, 2, 3, 4, 5], onboarded: true };
  s = E.setModality(s, 'luta', { perWeek: 3, days: [1, 3, 5], minutes: 60 }, '2026-01-01');
  s = E.applyReview(s, 'tpl-mod-luta', '2026-11-23', 'reduce', { day: 5 });
  assert.deepEqual(s.profile.training.mods.luta.days, [1, 3]);
  assert.equal(s.profile.training.mods.luta.perWeek, 2);
});

test('revisão: água fora do dia planejado conta como extra; dia livre não derruba a taxa', () => {
  let s = stateWith(profileA);
  const ws = addDays(weekStart(MON), -7);
  const sat = addDays(ws, 5);
  s = E.logAction(s, { missionId: 'tpl-agua', day: sat, now: at(sat) }).state;
  assert.equal(E.weekStats(s, E.findMission(s, 'tpl-agua'), ws, MON).extra, 1);
  const tue = addDays(ws, 1);
  s = E.logAction(s, { missionId: 'tpl-agua', day: tue, now: at(tue) }).state;
  s = E.setFreeDay(s, tue, true);
  const st = E.weekStats(s, E.findMission(s, 'tpl-agua'), ws, MON);
  assert.equal(st.free, 1);
  assert.equal(st.planned - st.done, (5 - 1) * E.findMission(s, 'tpl-agua').triggers.length, 'dia livre conta só o que foi feito');
});

test('revisão: importação valida campos e não injeta HTML', () => {
  const evil = { app: 'cronica-backup', data: { app: 'cronica', schema: 2, missions: [{ id: 'x"><img src=x onerror=alert(1)>', name: 'X', icon: '"><script>', time: '"><b>', triggers: 'oops', kind: 'scheduled', days: [1] }],
    logs: [{ day: '2026-11-30', xp: 10, attr: 'foco', intensity: 'insana', activity: 'voar', name: 'a' }, { day: '2026-11-30', xp: 10, attr: 'foco', name: 'b' }, { id: 'z', day: '2026-02-31', xp: 5 }],
    challenges: { '2026-11-30': { type: 'hack', a: 'x', b: 'y' } }, settings: { hideSensitive: true }, profile: { onboarded: true, priorities: ['hidratacao', 'bogus'] } } };
  const p = E.parseBackup(JSON.stringify(evil));
  assert.ok(p.ok);
  const m = p.state.missions[0];
  assert.ok(!/[<>"]/.test(m.id)); assert.equal(m.icon, 'star'); assert.equal(m.time, null); assert.equal(m.triggers, null);
  assert.equal(p.state.logs.length, 2, 'logs sem id não colapsam; data impossível descartada');
  assert.ok(!p.state.logs.some((l) => l.intensity || l.activity));
  assert.deepEqual(p.state.challenges, {});
  assert.deepEqual(p.state.profile.priorities, ['hidratacao']);
  const merged = E.mergeState(E.emptyState(), p.state);
  assert.equal(merged.state.settings.hideSensitive, true, 'aparelho novo recebe os ajustes');
  assert.equal(E.mergeState(merged.state, E.parseBackup(JSON.stringify(evil)).state).added, 0);
});

test('revisão: rever respostas preserva missões editadas e pausadas', () => {
  let s = stateWith(profileA);
  const sal = E.findMission(s, 'tpl-salada');
  Object.assign(sal, { days: [1, 3, 5], name: 'Salada caprichada', edited: true });
  E.findMission(s, 'tpl-sono').status = 'paused';
  s = E.applyPlan(s, E.generatePlan(profileA, MON), profileA);
  assert.equal(E.findMission(s, 'tpl-salada').name, 'Salada caprichada');
  assert.deepEqual(E.findMission(s, 'tpl-salada').days, [1, 3, 5]);
  assert.equal(E.findMission(s, 'tpl-sono').status, 'paused');
});
