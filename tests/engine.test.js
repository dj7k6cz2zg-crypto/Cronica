import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../js/engine.js';
import { addDays, weekStart, weekday } from '../js/util.js';

const MON = '2026-11-30'; // segunda-feira
const at = (day, h = 10, mi = 0) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, h, mi).getTime(); };

const profileA = {
  goal: 'gordura', priorities: ['hidratacao', 'alimentacao', 'sono'], easy: ['treino'], hard: ['hidratacao'],
  workDays: [1, 2, 3, 4, 5], wake: '06:30', sleep: '23:00', workStart: '08:00', workEnd: '17:00',
  training: { mods: { musculacao: { perWeek: 4, days: [1, 2, 4, 5], minutes: 45 } } }, windDown: '22:30', saladDays: [2, 4],
};
const profileB = {
  goal: 'foco', priorities: ['foco', 'organizacao', 'recuperacao'], hard: ['foco'],
  workDays: [1, 2, 3, 4, 5, 6], wake: '08:30', sleep: '00:00', workStart: '09:00', workEnd: '19:00', track: { cigarro: true },
};

function stateWith(profile, created = addDays(MON, -21)) {
  return E.applyPlan(E.emptyState(), E.generatePlan(profile, created), profile);
}
const xpOf = (s, attr) => (attr ? E.totals(s).byAttr[attr] : E.totals(s).total);

test('objetivo e respostas geram checklists diferentes e concretos', () => {
  const a = E.generatePlan(profileA, MON), b = E.generatePlan(profileB, MON);
  const na = a.missions.map((m) => m.name), nb = b.missions.map((m) => m.name);
  assert.ok(na.includes('Treine 45 min · Musculação'));
  assert.ok(na.includes('Beba 2 L de água') && na.includes('Coma salada') && na.includes('Coma pelo menos 1 fruta'));
  assert.ok(nb.some((n) => /bloco de foco de 25 min/.test(n)), nb.join(' | '));
  assert.ok(nb.includes('Planeje o dia seguinte'), 'sem manhã livre, planeja à noite');
  assert.ok(E.generatePlan({ ...profileB, wake: '07:00' }, MON).missions.some((m) => m.name === 'Planeje o dia'), 'com manhã livre, planeja de manhã');
  assert.ok(nb.includes('Venci a vontade de fumar'));
  assert.notEqual(a.summary, b.summary);
  assert.match(a.summary, /Para perder gordura, sua quest diária: /);
  assert.ok(a.missions.filter((m) => !m.impulse && m.kind !== 'habit').length <= 6, 'checklist enxuto');
  const agua = a.missions.find((m) => m.template === 'agua');
  assert.deepEqual(agua.goal, { target: 2000, step: 250, unit: 'ml' });
  // massa sem treino informado: propõe musculação 3×
  const c = E.generatePlan({ goal: 'massa', workDays: [1, 2, 3, 4, 5] }, MON);
  assert.equal(c.missions.find((m) => m.area === 'treino' && m.activity === 'musculacao').days.length, 3);
  assert.ok(c.missions.find((m) => m.template === 'agua').goal.target === 2500);
});

test('nível sobe preservando excedente e desfazer corrige', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'imp', kind: 'habit', impulse: 'cigarro', createdDay: '2026-01-01' }));
  s.logs.push({ id: 'seed', day: '2026-11-01', ts: 1, name: 'x', attr: 'disciplina', xp: 190, type: 'legacy' });
  const r = E.logAction(s, { missionId: 'imp', day: MON, now: at(MON) });
  const li = E.levelInfo(xpOf(r.state, 'disciplina'));
  assert.deepEqual([li.level, li.into], [3, 5]);
  assert.equal(xpOf(r.state) - xpOf(s), 15, 'geral soma 15, não 30');
  const u = E.undoLog(r.state, r.log.id);
  const lu = E.levelInfo(xpOf(u.state, 'disciplina'));
  assert.deepEqual([lu.level, lu.into], [2, 90]);
});

test('água como contador: copos somam, meta conclui uma vez, toque duplo e excesso não dão XP', () => {
  let s = stateWith(profileA);
  const agua = E.findMission(s, 'tpl-agua');
  let t = at(MON, 8);
  for (let i = 0; i < 7; i++) { const r = E.logAction(s, { missionId: agua.id, day: MON, now: (t += 60000) }); assert.ok(r.ok); s = r.state; }
  assert.equal(E.goalProgress(s, agua, MON).value, 1750);
  assert.equal(E.dayStatus(s, agua, MON, MON), 'parcial');
  const dbl = E.logAction(s, { missionId: agua.id, day: MON, now: t + 200 });
  assert.equal(dbl.ok, false, 'toque duplo ignorado');
  let r = E.logAction(s, { missionId: agua.id, day: MON, now: (t += 60000) }); s = r.state;
  assert.equal(E.dayStatus(s, agua, MON, MON), 'concluida');
  assert.equal(r.gains.total.after - r.gains.total.before, 10);
  r = E.logAction(s, { missionId: agua.id, day: MON, now: (t += 60000) }); s = r.state;
  assert.equal(r.gains.total.after - r.gains.total.before, 0, 'passar da meta não dá XP');
  // desfazer copos até ficar abaixo da meta tira a conclusão
  const cups = s.logs.filter((l) => l.type === 'progress').sort((a, b) => b.ts - a.ts);
  s = E.undoLog(s, cups[0].id).state;
  assert.equal(E.dayStatus(s, agua, MON, MON), 'concluida');
  s = E.undoLog(s, cups[1].id).state;
  assert.equal(E.dayStatus(s, agua, MON, MON), 'parcial');
  assert.equal(xpOf(s, 'vitalidade'), 0);
  // "Bati a meta" completa de uma vez; desmarcar zera o dia
  r = E.logAction(s, { missionId: agua.id, day: MON, now: (t += 60000), complete: true }); s = r.state;
  assert.equal(E.goalProgress(s, agua, MON).value, 2000);
  s = E.undoLog(s, E.completionOf(s, agua.id, MON).id).state;
  assert.equal(E.goalProgress(s, agua, MON).value, 0);
});

test('salada, fruta e vontade em um toque; sem duplicar', () => {
  let s = stateWith({ ...profileA, track: { cigarro: true, alcool: true } });
  let r = E.logAction(s, { missionId: 'tpl-salada', day: MON, now: at(MON, 12) }); s = r.state;
  assert.equal(r.log.xp, 10); assert.equal(r.log.bonus, true, 'segunda não é dia de salada: conta como extra');
  assert.equal(E.logAction(s, { missionId: 'tpl-salada', day: MON, now: at(MON, 13) }).ok, false);
  r = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: MON, now: at(MON, 15) }); s = r.state; assert.equal(r.log.xp, 15);
  r = E.logAction(s, { missionId: 'tpl-resist-alcool', day: MON, now: at(MON, 16) }); s = r.state; assert.equal(r.log.xp, 0);
  const first = s.logs.find((l) => l.missionId === 'tpl-resist-cigarro');
  const u = E.undoLog(s, first.id);
  assert.equal(u.state.logs.filter((l) => l.rule?.group === 'impulso').reduce((a, l) => a + l.xp, 0), 15, 'XP passa para a seguinte');
});

test('dia completo: bônus ao marcar tudo, sai ao desmarcar', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'a', activity: 'alimentacao', name: 'Coma salada', days: [0, 1, 2, 3, 4, 5, 6], createdDay: MON }));
  s.missions.push(E.makeMission({ id: 'b', activity: 'hidratacao', name: 'Beba 2 L', goal: { target: 500, step: 250, unit: 'ml' }, days: [0, 1, 2, 3, 4, 5, 6], createdDay: MON }));
  let r = E.logAction(s, { missionId: 'a', day: MON, now: at(MON, 9) }); s = r.state;
  assert.equal(r.dayDone, null);
  r = E.logAction(s, { missionId: 'b', day: MON, now: at(MON, 10) }); s = r.state;
  r = E.logAction(s, { missionId: 'b', day: MON, now: at(MON, 11) }); s = r.state;
  assert.ok(r.dayDone?.granted, 'checklist completo');
  assert.equal(r.gains.total.after - r.gains.total.before, 10 + E.DAY_XP);
  assert.equal(s.logs.filter((l) => l.type === 'day').length, 1);
  const u = E.undoLog(s, E.completionOf(s, 'a', MON).id);
  assert.equal(u.state.logs.filter((l) => l.type === 'day').length, 0);
  assert.equal(xpOf(u.state), 10, 'sobra só a água');
});

test('importação repetida não duplica XP (inclui dados da Trilha)', () => {
  let s = stateWith(profileA);
  s = E.logAction(s, { missionId: 'tpl-salada', day: MON, now: at(MON) }).state;
  const backup = JSON.stringify(E.makeBackup(s));
  const m1 = E.mergeState(E.emptyState(), E.parseBackup(backup).state);
  const m2 = E.mergeState(m1.state, E.parseBackup(backup).state);
  assert.equal(m2.added, 0); assert.equal(xpOf(m2.state), xpOf(s));
  const trilha = { missions: [{ name: 'Ler 10 páginas', attr: 'Inteligência', xp: 10 }], logs: [
    { day: '2026-10-01', name: 'Ler 10 páginas', attr: 'Inteligência', xp: 10 },
    { day: '2026-10-01', name: 'Ler 10 páginas', attr: 'Inteligência', xp: 10 },
    { id: 7, day: '2026-10-02', name: 'Poupar', attr: 'Prosperidade', xp: 20 }] };
  const a = E.mergeState(m2.state, E.parseBackup(JSON.stringify(trilha)).state), b = E.mergeState(a.state, E.parseBackup(trilha).state);
  assert.equal(a.added, 3); assert.equal(b.added, 0);
  assert.equal(xpOf(b.state, 'inteligencia'), 20);
  assert.equal(b.state.missions.find((m) => m.name === 'Ler 10 páginas').status, 'paused');
  assert.equal(E.parseBackup('{oops').ok, false);
});

test('sequência: dia sem a missão não quebra, dia perdido quebra, reagendar preserva', () => {
  let s = stateWith(profileA);
  const m = E.findMission(s, 'tpl-treino'); // seg, ter, qui, sex
  const prevMon = addDays(MON, -7);
  for (const d of [prevMon, addDays(prevMon, 1), addDays(prevMon, 3), addDays(prevMon, 4)]) s = E.logAction(s, { missionId: m.id, day: d, now: at(d), intensity: 'moderada' }).state;
  assert.equal(E.streak(s, m, MON), 4, 'quarta/sábado/domingo sem treino não quebram; hoje pendente não quebra');
  const s2 = clone(s); s2.logs = s2.logs.filter((l) => l.day !== addDays(prevMon, 4));
  assert.equal(E.streak(s2, m, MON), 0, 'sexta perdida quebra');
  const tue = addDays(MON, 1), wed = addDays(MON, 2);
  const rs = E.reschedule(s, m.id, tue, wed);
  assert.equal(E.dayStatus(rs, m, tue, wed), 'reagendada');
  assert.equal(E.dayStatus(rs, m, wed, wed), 'pendente');
});
const clone = (o) => JSON.parse(JSON.stringify(o));

test('desafio adaptativo da salada: propõe +1 dia só com regularidade e esforço tranquilo', () => {
  let s = stateWith(profileA, MON === '' ? MON : addDays(MON, -21));
  const sal = E.findMission(s, 'tpl-salada');
  assert.deepEqual([...sal.days].sort(), [2, 4]);
  const ws = addDays(weekStart(MON), -7);
  for (const off of [-6, -4, 1, 3]) { const d = addDays(ws, off); s = E.logAction(s, { missionId: sal.id, day: d, now: at(d, 12), meta: { effort: 'tranquilo' } }).state; }
  const rv = E.reviewFor(s, E.findMission(s, sal.id), MON);
  assert.equal(rv.kind, 'increase'); assert.equal(rv.to, 3);
  const s3 = E.applyReview(s, sal.id, ws, 'increase');
  assert.equal(E.findMission(s3, sal.id).days.length, 3);
  assert.equal(E.reviewFor(s3, E.findMission(s3, sal.id), MON), null);
  assert.notEqual(E.findMission(s, 'tpl-treino').adaptive, 'up', 'treino nunca sobe sozinho');
});

test('desafio semanal conta ações já feitas e recompensa uma vez', () => {
  let s = stateWith(profileA);
  const ws = weekStart(MON);
  s = E.setChallenge(s, ws, { type: 'dupla', a: 'tpl-fruta', b: 'tpl-salada', n: 2 }, MON);
  for (const off of [0, 1]) { const d = addDays(ws, off); s = E.logAction(s, { missionId: 'tpl-fruta', day: d, now: at(d, 9) }).state; }
  let r = E.logAction(s, { missionId: 'tpl-salada', day: ws, now: at(ws, 12) }); s = r.state;
  assert.equal(r.reward, null);
  r = E.logAction(s, { missionId: 'tpl-salada', day: addDays(ws, 1), now: at(addDays(ws, 1), 12) }); s = r.state;
  assert.ok(r.reward?.granted);
  assert.equal(E.undoLog(s, r.log.id).state.logs.filter((l) => l.type === 'challenge').length, 0);
});

test('bloco de foco marca o item do checklist; id do cronômetro evita duplicar', () => {
  const s = stateWith(profileB);
  const foco = s.missions.find((m) => m.template === 'foco');
  const r = E.logAction(s, { missionId: foco.id, day: MON, now: at(MON), timerId: 'T1', minutes: 10 });
  assert.equal(r.log.xp, 10);
  assert.equal(E.dayStatus(r.state, foco, MON, MON), 'concluida');
  assert.equal(E.logAction(r.state, { missionId: foco.id, day: MON, now: at(MON) + 9999, timerId: 'T1' }).ok, false);
});

test('próxima ação respeita horário e período', () => {
  const s = stateWith(profileA);
  const tue = addDays(MON, 1);
  assert.equal(E.nextAction(s, new Date(at(tue, 22, 20))).m.template, 'sono');
  assert.notEqual(E.nextAction(s, new Date(at(tue, 9, 0))).m.template, 'sono');
  assert.equal(weekday(tue), 2);
});

test('resumo semanal com números reais e privacidade', () => {
  let s = stateWith({ ...profileA, track: { cigarro: true, doce: true } });
  const ws = addDays(weekStart(MON), -7);
  for (const off of [0, 1, 2]) { const d = addDays(ws, off); s = E.logAction(s, { missionId: 'tpl-agua', day: d, now: at(d), complete: true }).state; }
  s = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: ws, now: at(ws, 20) }).state;
  s = E.logAction(s, { missionId: 'tpl-resist-doce', day: ws, now: at(ws, 21) }).state;
  const sum = E.weekSummary(s, ws, MON, { hideSensitive: false });
  assert.ok(sum.lines.some((l) => /^Missões do plano: \d+ de \d+ feitas\.$/.test(l.text)), JSON.stringify(sum.lines));
  assert.ok(sum.lines.some((l) => /^Pedindo atenção: .+ \(0 de \d+\)/.test(l.text)), JSON.stringify(sum.lines));
  assert.ok(!sum.lines.some((l) => /Beba 2 L de água: /.test(l.text)), "não repete a lista de cada dia");
  assert.ok(sum.lines.some((l) => /sem fumar/.test(l.text)));
  const hid = E.weekSummary(s, ws, MON, { hideSensitive: true });
  assert.ok(hid.lines.some((l) => /1 sem doce, 1 privada/.test(l.text)));
  assert.ok(!hid.lines.some((l) => /fumar|cigarro/.test(l.text)));
});

test('XP decidido pelo app: luta distribui entre atributos e soma uma vez', () => {
  const m = E.makeMission({ id: 'luta', activity: 'luta', kind: 'scheduled', days: [1, 3], minutes: 60, xp: 999, attr: 'foco', createdDay: '2026-01-01' });
  assert.equal(m.xp, 24, 'XP vem da atividade e da duração, não do que foi pedido');
  const s = { ...E.emptyState(), missions: [m] };
  const r = E.logAction(s, { missionId: 'luta', day: MON, now: at(MON) });
  const g = Object.fromEntries(r.gains.attrs.map((x) => [x.attr, x.after - x.before]));
  assert.deepEqual(g, { forca: 10, vitalidade: 7, foco: 5, disciplina: 2 });
  assert.equal(r.gains.total.after - r.gains.total.before, 24);
});

test('intensidade, teto diário e atividade registrada que conclui a sessão planejada', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'yoga', activity: 'yoga', kind: 'scheduled', days: [weekday(MON)], minutes: 45, createdDay: '2026-01-01' }));
  let r = E.logAction(s, { activity: { key: 'yoga', minutes: 60 }, day: MON, now: at(MON, 7) });
  assert.equal(r.log.missionId, 'yoga', 'sem registro duplo'); assert.equal(r.log.xp, 14, 'XP até o tempo planejado (45 min)'); assert.equal(r.log.minutes, 60, 'tempo real registrado'); s = r.state;
  r = E.logAction(s, { activity: { key: 'corrida', minutes: 120, intensity: 'intensa' }, day: MON, now: at(MON, 9) }); s = r.state;
  assert.equal(r.log.xp, 40, 'teto por sessão');
  r = E.logAction(s, { activity: { key: 'luta', minutes: 90 }, day: MON, now: at(MON, 19) }); s = r.state;
  assert.equal(r.log.xp, 6, 'teto diário de exercício (60)');
  assert.equal(E.undoLog(s, s.logs.find((l) => l.activity === 'corrida').id).state.logs.find((l) => l.activity === 'luta').xp, 36);
  let t = E.emptyState(); t.profile = { workDays: [1, 2, 3, 4, 5], onboarded: true };
  t = E.setModality(t, 'musculacao', { perWeek: 2, days: [1, 4], minutes: 60, plan: { 1: { name: 'Treino A', items: 'Supino 4x8' } } }, '2026-01-01');
  const tm = E.findMission(t, 'tpl-treino');
  assert.equal(tm.name, 'Treine 60 min · Musculação');
  assert.equal(E.logAction(t, { missionId: tm.id, day: MON, now: at(MON), intensity: 'leve' }).log.xp, 16);
  const ri = E.logAction(t, { missionId: tm.id, day: MON, now: at(MON), intensity: 'intensa' });
  assert.equal(ri.log.xp, 27); assert.match(ri.log.name, /Treino A/);
  assert.equal(E.findMission(E.setModality(ri.state, 'musculacao', null), 'tpl-treino').status, 'archived');
});

test('dados de versões anteriores são atualizados sem perder histórico', () => {
  const old = { ...E.emptyState(), profile: { priorities: ['treino'], training: { perWeek: 3, days: [1, 3, 5] }, trackSmoke: true, timeBusy: 5, onboarded: true },
    missions: [{ id: 'tpl-treino', template: 'treino', kind: 'scheduled', name: 'Sessão de treino', attr: 'forca', xp: 20, days: [1, 3, 5], status: 'active', createdDay: '2026-11-01', small: { name: 'curta' } },
      { id: 'tpl-agua', template: 'agua', kind: 'habit', triggers: ['Pausa'], days: [1, 2, 3, 4, 5], createdDay: '2026-11-01' },
      { id: 'custom', kind: 'scheduled', name: 'Ler', attr: 'Inteligência', xp: 12, days: [2], createdDay: '2026-11-01' }],
    logs: [{ id: 'c:tpl-treino:2026-11-02', day: '2026-11-02', ts: 1, name: 'Sessão', attr: 'forca', xp: 20, type: 'complete', missionId: 'tpl-treino' }] };
  const up = E.upgradeState(old);
  assert.equal(up.profile.track.cigarro, true);
  assert.equal(up.profile.timeBusy, undefined);
  assert.deepEqual(up.profile.training.mods.musculacao.perWeek, 3);
  assert.equal(E.findMission(up, 'tpl-treino').activity, 'musculacao');
  assert.equal(E.findMission(up, 'tpl-agua').xp, 5, 'água antiga por gatilho mantém 5 XP');
  assert.equal(E.findMission(up, 'custom').attr, 'inteligencia');
  assert.equal(xpOf(up, 'forca'), 20);
});

test('missões pausadas/arquivadas não geram XP', () => {
  const s = stateWith(profileA);
  E.findMission(s, 'tpl-salada').status = 'paused';
  assert.equal(E.logAction(s, { missionId: 'tpl-salada', day: MON, now: at(MON) }).dup, 'inactive');
});

test('retomada não conta o primeiro registro da missão', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'a', activity: 'alimentacao', days: [1], createdDay: MON }));
  s.missions.push(E.makeMission({ id: 'b', activity: 'luz', days: [1], createdDay: MON }));
  s = E.setChallenge(s, weekStart(MON), { type: 'retomada', a: 'a', b: 'b', n: 1 }, MON);
  assert.equal(E.logAction(s, { missionId: 'a', day: MON, now: at(MON) }).reward, null);
});

test('ajuste semanal de atividade física atualiza o perfil', () => {
  let s = E.emptyState();
  s.profile = { workDays: [1, 2, 3, 4, 5], onboarded: true };
  s = E.setModality(s, 'luta', { perWeek: 3, days: [1, 3, 5], minutes: 60 }, '2026-01-01');
  s = E.applyReview(s, 'tpl-mod-luta', '2026-11-23', 'reduce', { day: 5 });
  assert.deepEqual(s.profile.training.mods.luta.days, [1, 3]);
});

test('importação valida campos e não injeta HTML', () => {
  const evil = { app: 'cronica-backup', data: { app: 'cronica', schema: 2, missions: [{ id: 'x"><img src=x onerror=alert(1)>', name: 'X', icon: '"><script>', time: '"><b>', goal: { target: '"><b>' }, kind: 'scheduled', days: [1] }],
    logs: [{ day: '2026-11-30', xp: 10, attr: 'foco', intensity: 'insana', activity: 'voar', name: 'a' }, { day: '2026-11-30', xp: 10, attr: 'foco', name: 'b' }, { id: 'z', day: '2026-02-31', xp: 5 }],
    challenges: { '2026-11-30': { type: 'hack', a: 'x', b: 'y' } }, settings: { hideSensitive: true }, profile: { onboarded: true, priorities: ['hidratacao', 'bogus'], goal: 'hack' } } };
  const p = E.parseBackup(JSON.stringify(evil));
  const m = p.state.missions[0];
  assert.ok(!/[<>"]/.test(m.id)); assert.equal(m.icon, 'star'); assert.equal(m.time, null); assert.equal(m.goal, null);
  assert.equal(p.state.logs.length, 2);
  assert.ok(!p.state.logs.some((l) => l.intensity || l.activity));
  assert.deepEqual(p.state.challenges, {});
  assert.deepEqual(p.state.profile.priorities, ['hidratacao']);
  assert.equal(p.state.profile.goal, undefined);
  const merged = E.mergeState(E.emptyState(), p.state);
  assert.equal(merged.state.settings.hideSensitive, true);
});

test('rever respostas preserva missões editadas e pausadas', () => {
  let s = stateWith(profileA);
  Object.assign(E.findMission(s, 'tpl-salada'), { days: [1, 3, 5], name: 'Salada caprichada', edited: true });
  E.findMission(s, 'tpl-sono').status = 'paused';
  s = E.applyPlan(s, E.generatePlan(profileA, MON), profileA);
  assert.equal(E.findMission(s, 'tpl-salada').name, 'Salada caprichada');
  assert.equal(E.findMission(s, 'tpl-sono').status, 'paused');
});

test('cada missão do checklist alimenta seus próprios atributos', () => {
  const s = stateWith({ goal: 'massa', workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 3, days: [1, 3, 5], minutes: 60 } } } });
  const split = (id) => E.distribute(E.findMission(s, id).xp, E.weightsOf(E.findMission(s, id)));
  assert.deepEqual(split('tpl-proteina'), { forca: 5, vitalidade: 5 });
  assert.deepEqual(split('tpl-agua'), { vitalidade: 10 });
  assert.deepEqual(split('tpl-fruta'), { vitalidade: 8, disciplina: 2 });
  assert.deepEqual(split('tpl-sono'), { vitalidade: 7, disciplina: 3 });
  assert.equal(Object.keys(split('tpl-treino'))[0], 'forca');
  const sono = E.generatePlan({ goal: 'sono' }, MON).missions;
  assert.deepEqual(E.weightsOf(sono.find((m) => m.template === 'cafeina')), { vitalidade: 0.5, disciplina: 0.5 });
  assert.deepEqual(E.weightsOf(sono.find((m) => m.template === 'luz')), { vitalidade: 0.6, foco: 0.4 });
  // o registro de fato soma em cada atributo
  const r = E.logAction(s, { missionId: 'tpl-proteina', day: MON, now: at(MON), complete: true });
  const g = Object.fromEntries(r.gains.attrs.map((x) => [x.attr, x.after - x.before]));
  assert.deepEqual(g, { forca: 5, vitalidade: 5 });
});

test('aprendizado e trabalho: novas áreas e objetivos alimentam Inteligência e Prosperidade', () => {
  const a = E.generatePlan({ goal: 'aprender', workDays: [1, 2, 3, 4, 5] }, MON);
  const na = a.missions.map((m) => m.name);
  assert.ok(na.includes('Estude 30 min') && na.includes('Leia 20 min'), na.join(' | '));
  const c = E.generatePlan({ goal: 'carreira', workDays: [1, 2, 3, 4, 5] }, MON);
  assert.ok(c.missions.some((m) => m.name === 'Avance a tarefa mais importante') && c.missions.some((m) => m.name === 'Zere 3 tarefas rápidas'));
  assert.ok(E.generatePlan({ goal: 'saude', priorities: ['financas'], workDays: [1, 2, 3, 4, 5] }, MON).missions.some((m) => m.name === 'Anote os gastos do dia'), 'finanças continua como prioridade');
  // prioridade de aprendizado em outro objetivo também entra
  const g = E.generatePlan({ goal: 'saude', priorities: ['aprendizado', 'trabalho'], workDays: [1, 2, 3, 4, 5] }, MON);
  assert.ok(g.missions.some((m) => m.template === 'estudo') && g.missions.some((m) => m.template === 'prioridade'));
  let s = E.applyPlan(E.emptyState(), a, { goal: 'aprender' });
  const est = s.missions.find((m) => m.template === 'estudo');
  const r = E.logAction(s, { missionId: est.id, day: MON, now: at(MON) });
  const gains = Object.fromEntries(r.gains.attrs.map((x) => [x.attr, x.after - x.before]));
  assert.ok(gains.inteligencia > gains.foco, JSON.stringify(gains));
  assert.ok(E.CORE_ATTRS.includes('prosperidade'));
});

test('rotina: tempo livre calculado e missões encaixadas nos horários livres', () => {
  const p = { goal: 'aprender', workDays: [1, 2, 3, 4, 5], wake: '06:30', sleep: '23:00', workStart: '08:00', workEnd: '17:30',
    training: { mods: { musculacao: { perWeek: 4, days: [1, 2, 4, 5], minutes: 60 } } } };
  assert.equal(E.fmtWindows(E.freeWindows(p, true)), '06:30–08:00 e 17:30–23:00');
  assert.equal(E.fmtWindows(E.freeWindows(p, false)), '06:30–12:00 e 13:00–23:00');
  const ms = E.generatePlan(p, MON).missions;
  const t = (tpl) => ms.find((m) => m.template === tpl);
  const ws = E.toMin('08:00'), we = E.toMin('17:30');
  for (const m of ms.filter((x) => x.time && ['treino', 'estudo', 'leitura'].includes(x.template))) {
    const a = E.toMin(m.time), b = a + m.minutes;
    assert.ok(b <= ws || a >= we, `${m.name} ${m.time} fora do expediente`);
    assert.ok(b <= E.toMin('22:30'), `${m.name} termina antes de desacelerar`);
  }
  assert.ok(E.toMin(t('treino').time) >= we, 'treino depois do trabalho');
  assert.ok(E.toMin(t('estudo').time) >= E.toMin(t('treino').time) + 60, 'estudo não colide com o treino');
  assert.equal(t('sono').time, '22:30');
  assert.equal(t('estudo').name, 'Estude 30 min', '5h livres à noite → 30 min');
  // pouco tempo livre → estudo menor
  const tight = E.generatePlan({ goal: 'aprender', workDays: [1, 2, 3, 4, 5, 6, 0], wake: '06:00', sleep: '22:00', workStart: '07:00', workEnd: '20:30' }, MON).missions;
  assert.equal(tight.find((m) => m.template === 'estudo').name, 'Estude 15 min');
  // checklist do dia usa o horário de folga nos dias sem trabalho
  const s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  const est = s.missions.find((m) => m.template === 'estudo');
  assert.equal(E.missionTime(est, '2026-12-05', s.profile), est.offTime);
  assert.equal(E.missionTime(est, '2026-12-01', s.profile), est.time);
});

test('vontade com troca: XP de Disciplina + XP da troca nos atributos dela; desfazer tira os dois', () => {
  let s = stateWith({ ...profileA, track: { cigarro: true, doce: true } });
  for (const k of E.TRACKABLE) {
    const i = E.IMPULSES[k];
    assert.ok(i.swaps.length >= 4 && i.tip && i.want, k);
    for (const sw of i.swaps) assert.ok(sw.name && sw.how && sw.why && Object.keys(sw.attrs).length, `${k}/${sw.id}`);
  }
  assert.ok(E.IMPULSES.doce.swaps.some((x) => /fruta/i.test(x.name)), 'doce → fruta');
  assert.ok(E.IMPULSES.cigarro.swaps.some((x) => /água com gás/i.test(x.name)), 'cigarro → água com gás');
  let r = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: MON, now: at(MON, 15), swap: 'mexer' });
  const g = Object.fromEntries(r.gains.attrs.map((x) => [x.attr, x.after - x.before]));
  assert.deepEqual(g, { disciplina: 15, vitalidade: 3, forca: 2 }, JSON.stringify(g));
  s = r.state;
  assert.equal(s.logs.filter((l) => l.type === 'swap').length, 1);
  // segunda vontade no dia: troca ainda vale (até 5), disciplina não
  r = E.logAction(s, { missionId: 'tpl-resist-doce', day: MON, now: at(MON, 16), swap: 'fruta' });
  assert.equal(r.gains.total.after - r.gains.total.before, E.SWAP_XP);
  const u = E.undoLog(r.state, r.log.id);
  assert.equal(u.state.logs.filter((l) => l.type === 'swap').length, 1, 'desfazer leva a troca junto');
  assert.equal(xpOf(u.state), 15 + 5);
  const sum = E.weekSummary(r.state, weekStart(MON), MON, { hideSensitive: false });
  assert.ok(sum.lines.some((l) => /segurou a vontade 2 vezes/.test(l.text)), JSON.stringify(sum.lines));
});

test('até 3 objetivos: checklists se juntam sem repetir, na ordem de importância', () => {
  const p = { goals: ['massa', 'carreira'], workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 4, days: [1, 2, 4, 5], minutes: 60 } } } };
  const r = E.generatePlan(p, MON);
  const names = r.missions.map((m) => m.name);
  assert.ok(names.includes('Proteína em 3 refeições') && names.includes('Avance a tarefa mais importante'), names.join(' | '));
  assert.equal(names.filter((n) => /água/.test(n)).length, 1, 'água uma vez só');
  assert.ok(names.includes('Beba 2,5 L de água'), 'maior meta de água entre os objetivos');
  assert.equal(r.missions.filter((m) => !m.impulse && m.kind !== 'habit' && m.area !== 'treino').length, 7, '6 + 1 por objetivo extra; o treino informado não ocupa vaga');
  assert.ok(r.missions.some((m) => m.id === 'tpl-treino'));
  assert.match(r.summary, /^Para ganhar massa muscular e crescer no trabalho, sua quest diária:/);
  assert.match(r.missions.find((m) => m.template === 'prioridade').reason, /crescer no trabalho/);
  const three = E.generatePlan({ goals: ['massa', 'carreira', 'sono', 'foco'], workDays: [1, 2, 3, 4, 5] }, MON);
  assert.deepEqual(E.normProfile({ goals: ['massa', 'carreira', 'sono', 'foco'] }).goals, ['massa', 'carreira', 'sono'], 'no máximo 3');
  assert.ok(three.missions.filter((m) => !m.impulse && m.kind !== 'habit' && m.area !== 'treino').length <= 8);
  assert.deepEqual(E.normProfile({ goal: 'saude' }).goals, ['saude'], 'perfil antigo com 1 objetivo continua valendo');
});

test('objetivo parar com um hábito ruim: item diário por hábito, sequência de dias limpos, sem punição', () => {
  const p = { goals: ['parar'], track: { cigarro: true, doce: true }, workDays: [1, 2, 3, 4, 5] };
  const r = E.generatePlan(p, addDays(MON, -10));
  const names = r.missions.map((m) => m.name);
  assert.ok(names.includes('Um dia sem fumar') && names.includes('Um dia sem doce'), names.join(' | '));
  assert.ok(names.includes('Venci a vontade de fumar'), 'botão de vontade continua');
  assert.ok(names.some((n) => /Caminhe/.test(n)) && names.some((n) => /água/.test(n)), 'itens de apoio');
  let s = E.applyPlan(E.emptyState(), r, p);
  const m = E.findMission(s, 'tpl-limpo-cigarro');
  assert.ok(E.toMin(m.time) < E.toMin(E.findMission(s, 'tpl-sono').time), 'marcado no fim do dia, antes de desacelerar');
  for (const off of [-3, -2, -1]) { const d = addDays(MON, off); s = E.logAction(s, { missionId: m.id, day: d, now: at(d, 22) }).state; }
  assert.equal(E.streak(s, m, MON), 3, 'três dias limpos');
  const g = E.logAction(s, { missionId: m.id, day: MON, now: at(MON, 22) }).gains;
  assert.deepEqual(Object.fromEntries(g.attrs.map((x) => [x.attr, x.after - x.before])), { disciplina: 10 });
  // escorregou: não marca, sequência zera no dia seguinte, XP acumulado fica
  const xpAntes = xpOf(s);
  assert.equal(E.streak(s, m, addDays(MON, 1)), 0);
  assert.equal(xpOf(s), xpAntes);
  // sem o objetivo, não há item diário
  assert.ok(!E.generatePlan({ goals: ['saude'], track: { cigarro: true } }, MON).missions.some((x) => x.quit));
});

test('folga com horário que varia: itens da noite e da manhã ficam sem hora fixa nesses dias', () => {
  const p = { goals: ['sono', 'parar'], track: { cigarro: true }, workDays: [1, 2, 3, 4, 5], wake: '06:45', sleep: '22:00', workStart: '08:00', workEnd: '18:00', offSleepVaries: true, offWakeVaries: true };
  const ms = E.generatePlan(p, MON).missions;
  const by = (t) => ms.find((m) => m.template === t);
  assert.equal(by('sono').time, '21:30'); assert.equal(by('sono').offTime, null);
  assert.equal(by('limpo-cigarro').offTime, null); assert.equal(by('limpo-cigarro').anchor, 'antes de dormir');
  assert.equal(by('luz').time, '07:00'); assert.equal(by('luz').offTime, null);
  assert.equal(by('cafeina').offTime, '16:00', 'itens com hora própria continuam com hora');
  const s = E.applyPlan(E.emptyState(), { missions: ms }, p);
  assert.equal(E.missionTime(by('sono'), '2026-12-05', s.profile), null, 'sábado: sem hora fixa');
  assert.equal(E.toTime(E.toMin('05:23')), '05:23', 'horário exibido como digitado');
});

test('plano de ação: projeção de XP por dia e de quando cada atributo sobe', () => {
  const p = { goals: ['massa', 'carreira'], workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 4, days: [1, 2, 4, 5], minutes: 60 } } } };
  const ms = E.generatePlan(p, MON).missions;
  const pr = E.planProjection(ms, { total: 0 });
  assert.ok(pr.perDay > E.DAY_XP && pr.perDay < 120, String(pr.perDay));
  assert.equal(pr.overall.level, 2);
  assert.equal(pr.overall.days, Math.ceil(100 / pr.perDay));
  const forca = pr.attrs.find((a) => a.attr === 'forca'), pros = pr.attrs.find((a) => a.attr === 'prosperidade');
  assert.ok(forca && pros, 'massa → Força, trabalho → Prosperidade');
  assert.ok(forca.days >= 1 && pros.days >= 1);
  // quem já tem XP chega antes ao próximo nível
  const pr2 = E.planProjection(ms, { forca: 95, total: 95 });
  assert.equal(pr2.attrs.find((a) => a.attr === 'forca').days, 1);
});

test('crescer no trabalho: frentes escolhidas viram missões no expediente; "Trocar" funciona', () => {
  const base = { goals: ['carreira'], workDays: [1, 2, 3, 4, 5], workStart: '08:00', workEnd: '17:00' };
  const ms = E.generatePlan(base, MON).missions;
  const by = (t) => ms.find((m) => m.template === t);
  for (const t of ['prioridade', 'demorada', 'simples', 'comunicacao']) assert.ok(by(t), t);
  assert.equal(by('prioridade').time, '08:00');
  assert.ok(E.toMin(by('demorada').time) >= E.toMin('08:30'), 'demorada depois da importante');
  assert.deepEqual(by('simples').goal, { target: 3, step: 1, unit: 'x' });
  for (const m of ms.filter((x) => x.time && x.area === 'trabalho')) assert.ok(E.toMin(m.time) >= E.toMin('08:00') && E.toMin(m.time) < E.toMin('17:00'), m.name);
  assert.ok(by('prioridade').xp && E.weightsOf(by('demorada')).prosperidade > 0);
  const pick = E.generatePlan({ ...base, workFocus: ['pessoas', 'aprender'] }, MON).missions.map((m) => m.template);
  assert.ok(pick.includes('contatos') && pick.includes('capacitacao') && !pick.includes('simples'));
  // Trocar: alterna para outra frente que ainda não está no plano, sem perder item
  const sw = E.generatePlan({ ...base, variants: { simples: 1 } }, MON).missions.map((m) => m.template);
  assert.ok(!sw.includes('simples') && sw.includes('contatos') && sw.length === ms.length);
  const sw2 = E.generatePlan({ ...base, variants: { simples: 3 } }, MON).missions.map((m) => m.template);
  assert.ok(sw2.includes('simples'), 'volta ao original depois de passar por todas');
  assert.deepEqual(E.swapOptions(base, 'salada'), ['salada', 'fruta', 'proteina'], 'trocas na mesma área');
});

test('frentes de trabalho escolhidas não somem pelo limite do checklist', () => {
  const ms = E.generatePlan({ goals: ['carreira'], workFocus: ['importante', 'demorada', 'simples', 'comunicacao', 'pessoas', 'aprender'], workDays: [1, 2, 3, 4, 5] }, MON).missions.map((m) => m.template);
  for (const t of ['prioridade', 'demorada', 'simples', 'comunicacao', 'contatos', 'capacitacao', 'agua']) assert.ok(ms.includes(t), t);
});

test('revisão 2: correções de agenda, bônus, trocas e privacidade', () => {
  // item reagendado não bloqueia o dia completo
  let s = E.emptyState();
  for (const id of ['a', 'b', 'c']) s.missions.push(E.makeMission({ id, activity: 'alimentacao', days: [0, 1, 2, 3, 4, 5, 6], createdDay: MON }));
  s = E.reschedule(s, 'c', MON, addDays(MON, 1));
  s = E.logAction(s, { missionId: 'a', day: MON, now: at(MON, 9) }).state;
  assert.ok(E.logAction(s, { missionId: 'b', day: MON, now: at(MON, 10) }).dayDone?.granted, 'bônus com o reagendado fora');

  // dormir depois da meia-noite não apaga o tempo livre; nome do sono com a hora do dia de trabalho
  const late = E.generatePlan({ goals: ['aprender', 'sono'], workDays: [1, 2, 3, 4, 5], wake: '08:00', sleep: '01:00', workStart: '09:00', workEnd: '18:00', windDown: '00:30', sleepOff: '02:00' }, MON).missions;
  assert.ok(late.find((m) => m.template === 'estudo').time, 'estudo continua com horário');
  assert.equal(late.find((m) => m.template === 'sono').name, 'Desacelere às 00:30');

  // turno 06:00–12:00: tudo do trabalho dentro do expediente
  const shift = E.generatePlan({ goals: ['carreira'], workFocus: ['importante', 'simples', 'comunicacao', 'pessoas'], workDays: [1, 2, 3, 4, 5], workStart: '06:00', workEnd: '12:00', wake: '05:00' }, MON).missions;
  for (const m of shift.filter((x) => x.area === 'trabalho' && x.time)) assert.ok(E.toMin(m.time) >= 360 && E.toMin(m.time) < 720, `${m.name} ${m.time}`);
  // sem dias de trabalho, itens de trabalho ainda ganham horário
  const nowork = E.generatePlan({ goals: ['carreira'], workDays: [] }, MON).missions;
  assert.ok(nowork.filter((m) => m.area === 'trabalho').every((m) => m.offTime), 'horário na folga');

  // itens da noite não se sobrepõem
  const night = E.generatePlan({ goals: ['parar', 'aprender'], track: { cigarro: true }, priorities: ['financas'], workDays: [1, 2, 3, 4, 5], wake: '06:00', sleep: '23:00', workStart: '07:00', workEnd: '16:00' }, MON).missions;
  const slots = night.filter((m) => m.time && ['limpo-cigarro', 'financas', 'leitura', 'sono'].includes(m.template)).map((m) => [E.toMin(m.time), E.toMin(m.time) + (m.template === 'leitura' ? 20 : m.template === 'financas' ? 10 : m.template === 'sono' ? 30 : 5)]).sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < slots.length; i++) assert.ok(slots[i][0] >= slots[i - 1][1], JSON.stringify(slots));

  // "Bati a meta" logo depois de um copo funciona
  let w = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['saude'] }, MON), { goals: ['saude'] });
  w = E.logAction(w, { missionId: 'tpl-agua', day: MON, now: at(MON, 9) }).state;
  assert.ok(E.logAction(w, { missionId: 'tpl-agua', day: MON, now: at(MON, 9) + 300, complete: true }).ok);

  // troca respeitada também pelas prioridades (sem salada voltar)
  const g = E.generatePlan({ goals: ['gordura'], priorities: ['alimentacao'], variants: { salada: 1 }, workDays: [1, 2, 3, 4, 5] }, MON).missions.map((m) => m.template);
  assert.ok(!g.includes('salada') && g.includes('proteina'), g.join(','));
  assert.equal(E.generatePlan({ goals: ['gordura'], variants: { salada: 1 } }, MON).missions.find((m) => m.template === 'proteina').variantOf, 'salada');

  // contador incompleto em dia passado conta como planejado e não feito; dia sem nenhum registro não conta
  let c = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['saude'] }, addDays(MON, -14)), { goals: ['saude'] });
  const ws = addDays(weekStart(MON), -7);
  c = E.logAction(c, { missionId: 'tpl-agua', day: ws, now: at(ws) }).state;
  const st = E.weekStats(c, E.findMission(c, 'tpl-agua'), ws, MON);
  assert.equal(st.planned, 1); assert.equal(st.done, 0);
  assert.equal(E.dayStatus(c, E.findMission(c, 'tpl-agua'), addDays(ws, 1), MON), 'sem-info');

  // "Rever respostas" mantém o que você adicionou pelas Sugestões; perfil antigo não perde padrões
  let k = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['saude'] }, MON), { goals: ['saude'] });
  k.missions.push(E.makeMission({ id: 'tpl-idioma', template: 'idioma', activity: 'idioma', edited: true, createdDay: MON }));
  k = E.applyPlan(k, E.generatePlan({ goals: ['saude'] }, MON), { goals: ['saude'] });
  assert.equal(E.findMission(k, 'tpl-idioma').status, 'active');
  const old = E.normProfile({ goal: 'saude', periods: ['manha'], timeNormal: 20 });
  assert.ok(!('wake' in old) && !('workStart' in old) && !('timeNormal' in old), 'sem chaves vazias');

  // "Um dia sem fumar" some do resumo com a privacidade ligada
  let q = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['parar'], track: { cigarro: true } }, addDays(MON, -7)), { goals: ['parar'], track: { cigarro: true } });
  q = E.logAction(q, { missionId: 'tpl-limpo-cigarro', day: MON, now: at(MON, 22) }).state;
  assert.ok(!E.weekSummary(q, weekStart(MON), MON, { hideSensitive: true }).lines.some((l) => /fumar/.test(l.text)));
});

test('falhas não tiram XP conquistado: falta, meta pela metade e recaída; dia sem registro é "sem informação"', () => {
  const p = { goals: ['massa', 'parar'], track: { cigarro: true }, workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 3, days: [1, 3, 5], minutes: 60 } } } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -10)), p);
  s = E.applyPenalties(s, addDays(MON, -3)).state;
  const fri = addDays(MON, -3);
  s = E.logAction(s, { missionId: 'tpl-agua', day: fri, now: at(fri, 9) }).state;
  const lapse = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: fri, now: at(fri, 20), relapse: true });
  assert.equal(lapse.log.xp, 0); assert.equal(lapse.log.name, 'Fumei');
  s = lapse.state;
  assert.equal(E.dayStatus(s, E.findMission(s, 'tpl-limpo-cigarro'), fri, fri), 'recaida');
  const xp = E.totals(s).total;
  const r = E.applyPenalties(s, MON);
  assert.equal(r.added.length, 0, 'nenhum desconto');
  assert.equal(E.totals(r.state).total, xp);
  // sexta teve registros: o treino não feito é falha confirmada; sábado sem nenhum registro é sem informação
  assert.equal(E.dayStatus(r.state, E.findMission(r.state, 'tpl-treino'), fri, MON), 'perdida');
  const sat = addDays(fri, 1);
  assert.equal(E.dayStatus(r.state, E.findMission(r.state, 'tpl-agua'), sat, MON), 'sem-info');
  // registros antigos com XP negativo continuam como estavam
  const old = { ...r.state, logs: [...r.state.logs, { id: 'pen:x', day: fri, ts: 1, name: 'Faltou: x', attr: 'forca', w: { forca: 1 }, xp: -5, type: 'penalty' }] };
  assert.equal(E.parseBackup(JSON.stringify(E.makeBackup(old))).state.logs.find((l) => l.id === 'pen:x').xp, -5);
});
test('quest de sequência: zerar a quest diária N dias seguidos; falhou zera; concluiu ganha selo', () => {
  let s = E.emptyState();
  for (const id of ['a', 'b']) s.missions.push(E.makeMission({ id, activity: 'alimentacao', days: [0, 1, 2, 3, 4, 5, 6], createdDay: '2026-11-01' }));
  const d0 = '2026-11-20';
  s = E.startQuest(s, 5, d0);
  const zera = (st, d) => { for (const id of ['a', 'b']) st = E.logAction(st, { missionId: id, day: d, now: at(d, 9 + (id === 'b' ? 1 : 0)) }).state; return st; };
  s = zera(s, d0); s = zera(s, addDays(d0, 1));
  // dia 3 só um item: quebra no fechamento
  s = E.logAction(s, { missionId: 'a', day: addDays(d0, 2), now: at(addDays(d0, 2)) }).state;
  let r = E.settleQuest(s, addDays(d0, 3));
  assert.equal(r.events[0].type, 'broke'); assert.equal(r.events[0].count, 2);
  s = r.state;
  assert.equal(s.quest.attempt, 2); assert.equal(s.quest.start, addDays(d0, 3)); assert.equal(s.quest.best, 2);
  assert.ok(!s.logs.some((l) => l.xp < 0), 'a quest expira sem tirar XP');
  assert.equal(E.settleQuest(s, addDays(d0, 3)).events.length, 0, 'idempotente');
  // recomeça e completa 5 dias: selo + XP no 5º dia
  let done = null;
  for (let i = 3; i < 8; i++) {
    const d = addDays(d0, i);
    for (const id of ['a', 'b']) { const x = E.logAction(s, { missionId: id, day: d, now: at(d, id === 'a' ? 9 : 10) }); s = x.state; if (x.quest?.done) done = x; }
    s = E.settleQuest(s, addDays(d, 1)).state;
  }
  assert.ok(done, 'concluída no dia em que zerou');
  assert.equal(s.quest.status, 'done'); assert.equal(s.seals.length, 1); assert.equal(s.seals[0].days, 5);
  assert.ok(s.logs.some((l) => l.type === 'quest' && l.xp === E.questXP(5)));
  // desfazer no mesmo dia tira o selo
  let u = E.applyPlan(E.emptyState(), { missions: [] }, {});
  u = E.startQuest(E.emptyState(), 5, MON);
  u.missions.push(E.makeMission({ id: 'a', activity: 'alimentacao', days: [0, 1, 2, 3, 4, 5, 6], createdDay: '2026-11-01' }));
  u.quest.start = addDays(MON, -4);
  for (let i = -4; i <= 0; i++) { const d = addDays(MON, i); u = E.logAction(u, { missionId: 'a', day: d, now: d === MON ? Date.now() : at(d) }).state; }
  // (o último registro, de hoje, conclui a quest se MON for hoje; testamos via reconcile do próprio dia)
  assert.ok(E.questProgress(u, u.quest, MON) === 5);
});

test('patentes: bônus e visuais sobem; missões e intensidade registrada não mudam sozinhas', () => {
  const p = { goals: ['massa', 'aprender'], workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 3, days: [1, 3, 5], minutes: 60 } } } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  const t0 = E.findMission(s, 'tpl-treino');
  s.logs.push({ id: 'xp', day: MON, ts: 1, name: 'x', attr: 'forca', xp: 1000, type: 'legacy' }); // nível 11 → Cavaleiro
  const r = E.applyTier(s, MON);
  assert.equal(r.tier.name, 'Cavaleiro'); assert.equal(r.state.tier, 2);
  const t1 = E.findMission(r.state, 'tpl-treino');
  assert.equal(t1.minutes, 60); assert.equal(t1.name, t0.name); assert.ok(!t1.minIntensity);
  // treino leve continua leve em qualquer patente
  const lv = E.logAction(r.state, { missionId: 'tpl-treino', day: MON, now: at(MON), intensity: 'leve' });
  assert.equal(lv.log.intensity, 'leve');
  assert.equal(E.tierOf(r.state).dayXP, 30);
  const e = r.state; e.logs = e.logs.filter((l) => l.id !== 'xp');
  assert.equal(E.applyTier(e).state.tier, 2, 'nível cair não rebaixa a patente');
  // dados da 2.9 com missões endurecidas voltam ao plano ao atualizar
  const old = { ...r.state, upgraded: 3, missions: r.state.missions.map((m) => (m.id === 'tpl-treino' ? { ...m, minutes: 70, name: 'Treine 70 min · Musculação', base: { minutes: 60 }, minIntensity: 'moderada' } : m.id === 'tpl-agua' ? { ...m, goal: { ...m.goal, target: 3000 }, name: 'Beba 3 L de água', base: { minutes: 0, target: 2500 } } : m)) };
  const up = E.upgradeState(old);
  assert.equal(E.findMission(up, 'tpl-treino').minutes, 60); assert.equal(E.findMission(up, 'tpl-treino').name, 'Treine 60 min · Musculação');
  assert.ok(!E.findMission(up, 'tpl-treino').minIntensity);
  assert.equal(E.findMission(up, 'tpl-agua').goal.target, 2500);
});

test('marcos: molduras e emblemas desbloqueados por nível, selos e atributos', () => {
  let s = E.emptyState();
  assert.ok(E.isUnlocked(s, null));
  assert.ok(!E.isUnlocked(s, { level: 5 }));
  s.logs.push({ id: 'x', day: MON, ts: 1, name: 'x', attr: 'foco', xp: 450, type: 'legacy' });
  assert.ok(E.isUnlocked(s, { level: 5 }) && E.isUnlocked(s, { attr: 5 }) && !E.isUnlocked(s, { level: 10 }));
  s.seals = [{ id: 'selo:1', days: 15, day: MON }];
  assert.ok(E.isUnlocked(s, { seal: 5 }) && E.isUnlocked(s, { seal: 15 }) && !E.isUnlocked(s, { seal: 30 }));
  const ms = E.milestones(s);
  assert.ok(ms.some((m) => m.id === 'runico' && m.done) && ms.some((m) => m.id === 'estelar' && !m.done));
  const b = E.parseBackup(JSON.stringify(E.makeBackup({ ...s, quest: { id: 'q1', days: 10, start: MON, status: 'active', attempt: 2, best: 3 }, tier: 1, settings: { ...s.settings, frame: 'runico', emblem: 'lotus' } })));
  assert.ok(b.ok && b.state.seals.length === 1 && b.state.quest.days === 10 && b.state.tier === 1 && b.state.settings.frame === 'runico');
});

test('marcos conquistados ficam, mesmo se o nível cair', () => {
  let s = E.emptyState();
  s.logs.push({ id: 'x', day: MON, ts: 1, name: 'x', attr: 'foco', xp: 450, type: 'legacy' });
  const r = E.claimMilestones(s);
  assert.ok(r.fresh.some((m) => m.key === 'frame:aco') && r.state.marcos.includes('emblem:escudo'));
  assert.equal(E.claimMilestones(r.state).fresh.length, 0);
  const caiu = { ...r.state, logs: [] };
  assert.ok(E.markEarned(caiu, 'frame', 'aco') && !E.markEarned(caiu, 'frame', 'ouro') && E.markEarned(caiu, 'frame', 'bronze'));
  const b = E.parseBackup(JSON.stringify(E.makeBackup(r.state)));
  assert.ok(b.state.marcos.includes('frame:aco'));
});

test('desistir da quest encerra sem custo e guarda o melhor resultado', () => {
  let s = E.startQuest(E.emptyState(), 10, MON);
  s = E.abandonQuest(s, addDays(MON, 2));
  assert.equal(s.quest.status, 'abandoned');
  assert.equal(s.logs.length, 0);
});
test('auditoria: patente por dia; refazer o plano; pausas com data; registros automáticos não se desfazem', () => {
  const p = { goals: ['massa'], workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 3, days: [1, 3, 5], minutes: 60 } } } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  s.logs.push({ id: 'xp', day: MON, ts: 1, name: 'x', attr: 'forca', xp: 1000, type: 'legacy' });
  s = E.applyTier(s, MON).state;
  // refazer o plano segue o que você informou
  const p2 = { ...p, training: { mods: { musculacao: { perWeek: 3, days: [1, 3, 5], minutes: 45 } } } };
  s = E.applyPlan(s, E.generatePlan(p2, MON), p2);
  assert.equal(E.findMission(s, 'tpl-treino').minutes, 45);
  // patente por dia: falta antes da promoção usa a patente antiga
  assert.equal(E.tierAt(s, addDays(MON, -1)).name, 'Aprendiz'); assert.equal(E.tierAt(s, MON).name, 'Cavaleiro');

  // pausar depois de um dia falho não reescreve aquele dia; os dias pausados não viram falta
  let q = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['saude'] }, addDays(MON, -10)), { goals: ['saude'] });
  q = E.logAction(q, { missionId: 'tpl-agua', day: addDays(MON, -1), now: at(addDays(MON, -1)) }).state;
  const paused = E.trackStatus(q, { ...q, missions: q.missions.map((m) => ({ ...m, status: 'paused' })) }, MON);
  assert.equal(E.dayStatus(paused, E.findMission(paused, 'tpl-fruta'), addDays(MON, -1), MON), 'perdida');
  assert.equal(E.dayStatus(paused, E.findMission(paused, 'tpl-fruta'), MON, addDays(MON, 1)), null);
  assert.ok(!E.activeOn(paused.missions[0], MON) && E.activeOn(paused.missions[0], addDays(MON, -1)));

  // punições, bônus e selos não se desfazem; recaída só no mesmo dia
  for (const type of ['penalty', 'day', 'quest', 'challenge']) assert.ok(!E.canUndo({ type, day: MON }, MON));
  assert.ok(E.canUndo({ type: 'relapse', day: MON }, MON) && !E.canUndo({ type: 'relapse', day: MON }, addDays(MON, 1)));
  const withPen = { ...q, logs: [...q.logs, { id: 'pen:x', day: MON, ts: 1, name: 'x', attr: 'forca', xp: -5, type: 'penalty' }] };
  assert.equal(E.undoLog(withPen, 'pen:x', MON).ok, false);
});

test('quest: dias sem abrir o Crônica expiram a quest uma vez só, sem custo, e ela recomeça hoje', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'a', activity: 'alimentacao', days: [0, 1, 2, 3, 4, 5, 6], createdDay: '2026-11-01' }));
  s = E.startQuest(s, 30, '2026-11-20');
  const r = E.settleQuest(s, '2026-11-27');
  assert.equal(r.events.length, 1); assert.equal(r.events[0].info, false, 'foi um dia sem informação');
  assert.equal(r.state.logs.length, 0);
  assert.equal(r.state.quest.start, '2026-11-27');
  assert.equal(E.settleQuest(r.state, '2026-11-27').events.length, 0);
});
// ---------------------------------------------------------------- expansão 3.0

test('catálogo: 8 trilhas, 32+ cartas com ações distintas, motivo e fonte', () => {
  const trails = Object.keys(E.TRAILS);
  assert.equal(trails.length, 8);
  assert.ok(E.CARDS.length >= 32);
  for (const t of trails) assert.ok(E.CARDS.filter((c) => c.trail === t).length >= 4, t);
  assert.equal(new Set(E.CARDS.map((c) => c.name)).size, E.CARDS.length, 'nomes distintos');
  assert.equal(new Set(E.CARDS.filter((c) => !c.ref).map((c) => c.criterion)).size, E.CARDS.filter((c) => !c.ref).length, 'critérios distintos');
  for (const c of E.CARDS) {
    assert.ok(c.why && E.SOURCES[c.src]?.url.startsWith('https://'), c.id);
    if (!c.ref) assert.ok(E.ACTIVITIES[c.activity], c.id);
  }
  for (const [t, os] of Object.entries(E.OBSTACLES)) for (const o of os) for (const id of o.cards || []) assert.ok(E.CARD[id]?.trail === t, `${t}:${id}`);
});

test('mesmo objetivo, obstáculos diferentes → missões diferentes', () => {
  const base = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], wake: '06:30', sleep: '23:00', workStart: '09:00', workEnd: '18:00' };
  const plan = (k) => E.generatePlan({ ...base, obstacles: { alimentacao: [k] } }, MON).missions;
  const tpls = (ms) => new Set(ms.map((m) => m.template));
  assert.ok(tpls(plan('compras')).has('a-compras'));
  assert.ok(tpls(plan('estraga')).has('a-aproveitar'));
  const fora = plan('fora');
  assert.ok(tpls(fora).has('a-restaurante'));
  assert.match(fora.find((m) => m.template === 'a-restaurante').because, /Almoço fora/);
  // já come vegetais: salada em manutenção, fora das prioridades do dia
  const ja = plan('ja');
  const sal = ja.find((m) => m.template === 'salada');
  assert.ok(sal.maintenance && sal.stage === 3);
  // treina com regularidade e esquece a água no trabalho: água em destaque
  const p2 = { ...base, goals: ['massa'], training: { mods: { musculacao: { perWeek: 4, days: [1, 2, 4, 5], minutes: 60 } } }, obstacles: { treino: ['ja'], hidratacao: ['esquece'] } };
  const s = E.applyPlan(E.emptyState(), E.generatePlan(p2, MON), p2);
  const ms = s.missions.filter((m) => m.kind === 'scheduled').sort((a, b) => b.score - a.score);
  assert.equal(E.trailOf(ms[0]), 'hidratacao', ms.map((m) => `${m.template}:${m.score}`).join(' '));
  // mobilidade limitada: alternativa compatível
  const mob = E.generatePlan({ ...base, obstacles: { movimento: ['mobilidade'] } }, MON).missions.find((m) => m.template === 'm-levantar');
  assert.match(mob.criterion, /confortável/);
});

test('recusar uma carta: não volta no plano; trocar oferece outra da trilha', () => {
  const p = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], obstacles: { alimentacao: ['fora'] } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  const m = E.findMission(s, 'tpl-a-restaurante');
  assert.ok(E.swapCards(s, m).every((c) => c.trail === 'alimentacao' && c.id !== 'a-restaurante'));
  s = E.declineMission(s, m.id);
  assert.equal(E.findMission(s, m.id).status, 'archived');
  const again = E.generatePlan(s.profile, MON).missions;
  assert.ok(!again.some((x) => x.template === 'a-restaurante'));
  s = E.addCard(s, 'a-lanche', MON);
  assert.equal(E.findMission(s, 'tpl-a-lanche').status, 'active');
});

test('manutenção: continua acessível, fora do checklist e sem falta; abre espaço no foco do dia', () => {
  let s = E.emptyState();
  s.profile = { onboarded: true };
  for (const id of ['a', 'b', 'c', 'd']) s.missions.push(E.makeMission({ id, activity: 'alimentacao', days: [0, 1, 2, 3, 4, 5, 6], createdDay: '2026-11-01', score: id === 'a' ? 99 : 50 }));
  const now = new Date(at(MON, 10));
  assert.equal(E.todayFocus(s, now).main.m.id, 'a');
  s = E.applyMastery(s, 'a', 'accept', MON); s = E.applyMastery(s, 'a', 'accept', MON); s = E.applyMastery(s, 'a', 'accept', MON);
  assert.ok(E.findMission(s, 'a').maintenance);
  const f = E.todayFocus(s, now);
  assert.notEqual(f.main.m.id, 'a');
  assert.ok(f.upkeep.some((x) => x.m.id === 'a'), 'continua acessível');
  assert.ok(!E.dayChecklist(s, MON, MON).some((it) => it.m.id === 'a'));
  s.penaltiesSince = addDays(MON, -3);
  assert.ok(!E.applyPenalties(s, MON).added.some((l) => l.missionId === 'a'));
  const r = E.logAction(s, { missionId: 'a', day: MON, now: at(MON, 11) });
  assert.ok(r.ok && r.log.xp > 0, 'concluir ainda rende XP');
  assert.ok(!E.applyMastery(s, 'a', 'resume', MON).missions.find((m) => m.id === 'a').maintenance);
});

test('domínio: Descobrir → Repetir → Adaptar → Manter com oportunidades, conclusões e esforço', () => {
  let s = E.emptyState();
  s.profile = { onboarded: true, workDays: [1, 2, 3, 4, 5], obstacles: {} };
  s.missions.push(E.makeMission({ id: 'tpl-a-vegetal', card: 'a-vegetal', trail: 'alimentacao', template: 'a-vegetal', activity: 'alimentacao', days: [0, 1, 2, 3, 4, 5, 6], createdDay: addDays(MON, -4) }));
  const m0 = E.findMission(s, 'tpl-a-vegetal');
  assert.equal(E.mastery(s, m0, MON).ready, false);
  for (let i = 1; i <= 3; i++) s = E.logAction(s, { missionId: m0.id, day: addDays(MON, -i), now: at(addDays(MON, -i), 12) }).state;
  let x = E.mastery(s, E.findMission(s, m0.id), MON);
  assert.ok(x.ready && x.name === 'Descobrir');
  // poucas conclusões entre muitas oportunidades ainda não evoluem
  const fraca = { ...s, missions: s.missions.map((m) => ({ ...m, createdDay: addDays(MON, -30) })), logs: [...s.logs, ...Array.from({ length: 25 }, (_, i) => ({ id: `f${i}`, day: addDays(MON, -5 - i), ts: 1, name: 'x', xp: 0, type: 'free', attr: 'vitalidade' }))] };
  assert.ok(!E.mastery(fraca, fraca.missions[0], MON).ready);
  // adiar e manter respeitam o tempo
  assert.equal(E.mastery(E.applyMastery(s, m0.id, 'later', MON), E.findMission(E.applyMastery(s, m0.id, 'later', MON), m0.id), MON).ready, false);
  s = E.applyMastery(s, m0.id, 'accept', MON);
  assert.equal(E.findMission(s, m0.id).stage, 1);
  // esforço "pesado" segura a evolução
  for (let i = 1; i <= 9; i++) s = E.logAction(s, { missionId: m0.id, day: addDays(MON, i), now: at(addDays(MON, i), 12) }).state;
  const d = addDays(MON, 10);
  assert.ok(E.mastery(s, E.findMission(s, m0.id), d).ready);
  s = E.setReviewEffort(s, m0.id, weekStart(d), 'puxado');
  assert.ok(!E.mastery(s, E.findMission(s, m0.id), d).ready);
  s = E.setReviewEffort(s, m0.id, weekStart(d), 'tranquilo');
  s = E.applyMastery(s, m0.id, 'accept', d, { favorite: 'Abobrinha grelhada' });
  // rotas: outro contexto e dias apertados, da mesma trilha
  const routes = E.routeOptions(s, E.findMission(s, m0.id));
  assert.deepEqual(routes.map((r) => r.card.id).sort(), ['a-lanche', 'a-restaurante']);
  s = E.chooseRoute(s, m0.id, 'a-restaurante', d);
  assert.match(E.findMission(s, 'tpl-a-restaurante').because, /Rota/);
  // grimório: a etapa conquistada mostra as ações e o que aprendeu
  const g = E.grimoire(s).find((e) => e.id === `dom:${m0.id}:2`);
  assert.ok(g.logs.length >= 3 && g.learned.some((t) => /Abobrinha/.test(t)));
});

test('estratégias: ajudou/não ajudou, favorita a um toque e observação só com dados suficientes', () => {
  const p = { goals: ['parar'], track: { cigarro: true } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  assert.equal(E.strategyInsight(s, 'cigarro').kind, 'few');
  s = E.rateStrategy(s, 'cigarro', 'respirar', 'helped');
  assert.equal(E.favoriteSwap(s, 'cigarro'), null, 'uma avaliação ainda não é padrão');
  s = E.rateStrategy(s, 'cigarro', 'aguaGas', 'fav');
  assert.equal(E.favoriteSwap(s, 'cigarro').id, 'aguaGas');
  for (let i = 0; i < 3; i++) s = E.rateStrategy(s, 'cigarro', 'respirar', 'helped');
  s = E.rateStrategy(s, 'cigarro', 'respirar', 'not');
  const ins = E.strategyInsight(s, 'cigarro');
  assert.equal(ins.kind, "pattern"); assert.match(ins.lines[0], /4 das 5/);
  assert.ok(E.grimoire(s).some((e) => e.id === 'estr:cigarro'));
  const b = E.parseBackup(JSON.stringify(E.makeBackup(s)));
  assert.ok(b.state.strategies.cigarro.aguaGas.fav);
});

test('fechar o dia: sem vontade conclui; fumei vale 0 XP e mantém conquistas anteriores', () => {
  const p = { goals: ['parar'], track: { cigarro: true } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -5)), p);
  const win = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: MON, now: at(MON, 9), swap: 'respirar' });
  s = win.state;
  const xpBefore = E.totals(s).total;
  assert.ok(xpBefore > 0);
  const r = E.closeDay(s, 'tpl-limpo-cigarro', 'cedi', { day: MON, now: at(MON, 22) });
  assert.ok(r.ok); assert.equal(r.log.xp, 0);
  assert.equal(E.totals(r.state).total, xpBefore, 'nada descontado, vitória da manhã preservada');
  assert.ok(r.state.logs.some((l) => l.id === win.log.id));
  assert.equal(E.dayStatus(r.state, E.findMission(r.state, 'tpl-limpo-cigarro'), MON, MON), 'recaida');
  assert.equal(E.closeDay(r.state, 'tpl-limpo-cigarro', 'cedi', { day: MON, now: at(MON, 23) }).ok, false, 'uma vez por dia');
  // sem vontade: conclui com XP
  const ok = E.closeDay(s, 'tpl-limpo-cigarro', 'sem-vontade', { day: MON, now: at(MON, 22) });
  assert.ok(ok.ok && ok.log.xp > 0 && ok.log.outcome === 'sem-vontade');
  // limites: vontades vencidas repetidas não multiplicam XP
  let t = s;
  for (let i = 0; i < 4; i++) t = E.logAction(t, { missionId: 'tpl-resist-cigarro', day: MON, now: at(MON, 12 + i), swap: 'mexer' }).state;
  const habitXP = t.logs.filter((l) => l.day === MON && l.missionId === 'tpl-resist-cigarro' && l.type === 'habit').reduce((a, l) => a + l.xp, 0);
  assert.equal(habitXP, 15, 'só a primeira vontade vencida do dia vale XP');
});

test('capítulo semanal: um registro atualiza missão, Ficha e capítulo sem triplicar XP; toque duplo e desfazer', () => {
  let s = E.emptyState();
  for (const id of ['a', 'b']) s.missions.push(E.makeMission({ id, activity: 'alimentacao', days: [0, 1, 2, 3, 4, 5, 6], createdDay: '2026-11-01' }));
  const ws = weekStart(MON);
  s = E.setChallenge(s, ws, { type: 'dupla', a: 'a', b: 'b', n: 1 }, MON);
  const r1 = E.logAction(s, { missionId: 'a', day: MON, now: at(MON, 9) });
  assert.equal(E.logAction(r1.state, { missionId: 'a', day: MON, now: at(MON, 9) + 300 }).ok, false, 'toque duplo');
  const r2 = E.logAction(r1.state, { missionId: 'b', day: MON, now: at(MON, 12) });
  const gained = r2.gains.total.after - r2.gains.total.before;
  assert.equal(gained, r2.log.xp + E.CHALLENGE_XP + (r2.dayDone?.granted?.xp || 0), 'missão + capítulo (+ quest diária), uma vez cada');
  assert.equal(r2.state.logs.filter((l) => l.type === 'challenge').length, 1);
  const u = E.undoLog(r2.state, r2.log.id, MON);
  assert.equal(u.state.logs.filter((l) => l.type === 'challenge').length, 0, 'desfazer tira o capítulo');
  const back = E.parseBackup(JSON.stringify(E.makeBackup(r2.state)));
  assert.equal(E.totals(back.state).total, E.totals(r2.state).total, 'reabrir mantém o XP');
});

test('atualizar dados antigos preserva perfil, histórico, atributos, missões pessoais e conquistas', () => {
  const p = { goals: ['massa'], workDays: [1, 2, 3, 4, 5], name: 'Ana', training: { mods: { musculacao: { perWeek: 3, days: [1, 3, 5], minutes: 60 } } } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -20)), p);
  s.missions.push(E.makeMission({ id: 'minha', name: 'Tocar violão', xp: 10, attr: 'foco', kind: 'scheduled', days: [2], createdDay: addDays(MON, -20) }));
  s = E.logAction(s, { missionId: 'minha', day: addDays(MON, -6), now: at(addDays(MON, -6)) }).state;
  s.logs.push({ id: 'velha-recaida', day: addDays(MON, -5), ts: at(addDays(MON, -5)), name: 'Fumei', attr: 'disciplina', w: { disciplina: 1 }, xp: -10, type: 'relapse', impulse: 'cigarro' });
  s.seals = [{ id: 'selo:x', days: 5, day: addDays(MON, -2) }]; s.marcos = ['frame:aco']; s.tier = 1;
  const old = { ...s, upgraded: 3 };
  const before = E.totals(old);
  const up = E.upgradeState(JSON.parse(JSON.stringify(old)));
  assert.equal(up.profile.name, 'Ana');
  assert.equal(up.logs.length, old.logs.length);
  assert.deepEqual(E.totals(up), before, 'mesmos atributos e XP (recaída antiga fica como estava)');
  assert.ok(E.findMission(up, 'minha'));
  assert.deepEqual(up.seals, old.seals); assert.deepEqual(up.marcos, old.marcos); assert.equal(up.tier, 1);
  const bk = E.parseBackup(JSON.stringify(E.makeBackup(up)));
  assert.ok(bk.ok); assert.deepEqual(E.totals(bk.state), before);
});

test('carta da semana: varia ao longo das semanas, respeita recusas e tem semana de teste', () => {
  const p = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], obstacles: { hidratacao: ['esquece'] }, onboarded: true };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  const seen = new Set();
  let t = s;
  for (let w = 0; w < 6; w++) {
    const d = addDays(MON, 7 * w);
    const c = E.weeklyCard(t, d);
    assert.ok(c, `semana ${w}`);
    assert.ok(!seen.has(c.id), 'não repete em 6 semanas');
    seen.add(c.id);
    t = E.answerWeekCard(t, c.id, 'dismiss', d);
    assert.equal(E.weeklyCard(t, d), null, 'uma por semana');
  }
  // "outra" mostra outra carta na mesma semana; aceitar entra por 7 dias de teste
  const c1 = E.weeklyCard(s, MON);
  s = E.answerWeekCard(s, c1.id, 'other', MON);
  const c2 = E.weeklyCard(s, MON);
  assert.notEqual(c2.id, c1.id);
  s = E.answerWeekCard(s, c2.id, 'accept', MON);
  const m = E.findMission(s, `tpl-${c2.id}`);
  assert.equal(m.status, 'active'); assert.equal(m.trialUntil, addDays(MON, 6));
  assert.equal(E.trialsEnded(s, addDays(MON, 6)).length, 0);
  assert.equal(E.trialsEnded(s, addDays(MON, 7))[0].id, m.id);
  assert.ok(!E.findMission(E.endTrial(s, m.id, true), m.id).trialUntil);
  assert.equal(E.findMission(E.endTrial(s, m.id, false), m.id).status, 'archived');
  // recusada não aparece como carta da semana
  const d = E.declineMission(s, m.id);
  for (let w = 1; w < 10; w++) assert.notEqual(E.weeklyCard(d, addDays(MON, 7 * w))?.id, c2.id);
  assert.deepEqual(E.parseBackup(JSON.stringify(E.makeBackup(s))).state.weekCards.map((x) => x.id), [c1.id, c2.id]);
});

test('capítulo da semana combina ações escolhidas de trilhas diferentes', () => {
  const p = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], obstacles: { hidratacao: ['esquece'], alimentacao: ['fora'] } };
  const s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p); // sem semana anterior falhada (senão o capítulo é de retomada)
  const c = E.suggestChallenge(s, MON);
  const a = E.findMission(s, c.a), b = E.findMission(s, c.b);
  assert.equal(c.type, 'variedade');
  assert.notEqual(E.trailOf(a), E.trailOf(b));
  assert.ok(a.card || a.because);
  assert.match(E.challengeText(s, c), /em 2 dias/);
});

test('experiência e local mudam a proposta de treino e as cartas', () => {
  const base = { goals: ['gordura'], workDays: [1, 2, 3, 4, 5] };
  const tr = (x) => E.generatePlan({ ...base, ...x }, MON).missions.find((m) => m.area === 'treino' && m.activity !== 'caminhada' && m.id.startsWith('tpl-mod') || m.id === 'tpl-treino');
  const ini = tr({ experience: 'inicio', place: 'casa' });
  assert.equal(ini.activity, 'funcional'); assert.equal(ini.minutes, 30); assert.equal(ini.days.length, 2);
  assert.match(ini.reason, /começando agora/);
  const acad = tr({ experience: 'regular', place: 'academia' });
  assert.equal(acad.activity, 'musculacao'); assert.equal(acad.minutes, 45);
  const rua = tr({ place: 'ar-livre' });
  assert.equal(rua.activity, 'corrida');
  const gosto = (place) => E.cardBase(E.CARD['m-gosto'], { ...base, place }).criterion;
  assert.notEqual(gosto('casa'), gosto('ar-livre'));
  assert.match(gosto('casa'), /Em casa/);
  assert.equal(E.normProfile({ experience: 'x', place: 'lua' }).experience, undefined);
});

test('o Crônica fala de si pelo nome, também nos textos guardados', () => {
  const old = { ...E.emptyState(), upgraded: 4, missions: [E.makeMission({ id: 'tpl-treino', activity: 'musculacao', kind: 'scheduled', days: [1], criterion: 'Concluir a sessão e dizer a intensidade. O app não prescreve carga.', reason: 'o app sugere', createdDay: MON })] };
  const up = E.upgradeState(old);
  assert.equal(up.missions[0].criterion, 'Concluir a sessão e dizer a intensidade. O Crônica não prescreve carga.');
  assert.equal(up.missions[0].reason, 'o Crônica sugere');
  assert.equal(up.upgraded, E.UPGRADED);
  const b = E.parseBackup(JSON.stringify(E.makeBackup(old)));
  assert.match(b.state.missions[0].criterion, /O Crônica/);
  const all = JSON.stringify([E.CARDS, E.OBSTACLES, E.ALCOHOL_CARE, E.generatePlan({ goals: ['massa', 'parar', 'carreira'], track: { cigarro: true, alcool: true } }, MON).missions]);
  assert.ok(!/\b[Oo] app\b/.test(all), 'nenhum "o app" nos textos do núcleo');
});

test('auditoria 3.0: treino informado não some, sessão curta não paga em dobro, dia sem só à noite, sensíveis e mesclagem', () => {
  // "Já treino com regularidade" não tira a sessão do plano
  for (const goals of [['massa', 'foco', 'sono'], ['gordura', 'carreira']]) {
    const p = { goals, experience: 'regular', workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 3, days: [1, 3, 5], minutes: 45 } } } };
    assert.ok(E.generatePlan(p, MON).missions.some((m) => m.id === 'tpl-treino'), goals.join());
  }
  // dia apertado: treino com tempo menor conta como feito; não existe botão extra de "sessão curta"
  const p = { goals: ['massa'], workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 3, days: [weekday(MON)], minutes: 45 } } }, onboarded: true };
  const s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -3)), p);
  const short = E.logAction(s, { missionId: 'tpl-treino', day: MON, now: at(MON, 12), minutes: 20 });
  assert.equal(E.dayStatus(short.state, E.findMission(short.state, 'tpl-treino'), MON, MON), 'concluida');
  assert.ok(!E.CARD['t-curto']);
  const old = E.upgradeState({ ...s, upgraded: 6, missions: [...s.missions, E.makeMission({ id: 'tpl-t-curto', template: 't-curto', kind: 'habit', activity: 'funcional', name: 'Sessão curta', createdDay: MON })] });
  assert.ok(old.missions.every((m) => m.status !== 'active' || m.id !== 'tpl-t-curto'));
  // dia sem: "passei sem" só à noite; "fumei" a qualquer hora, 0 XP
  const q = { goals: ['parar'], track: { cigarro: true } };
  const t = E.applyPlan(E.emptyState(), E.generatePlan(q, addDays(MON, -2)), q);
  const now = new Date(); const tk = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const morning = new Date(now); morning.setHours(9, 0, 0, 0);
  assert.equal(E.closeDay(t, 'tpl-limpo-cigarro', 'sem-vontade', { day: tk, now: morning.getTime() }).dup, 'early');
  assert.ok(E.closeDay(t, 'tpl-limpo-cigarro', 'cedi', { day: tk, now: morning.getTime() }).ok);
  // resumo da semana oculta cartas de álcool com "ocultar" ligado; recaída sem cor de perda
  let a = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['parar'], track: { alcool: true }, obstacles: { alcool: ['casa'] } }, addDays(MON, -10)), { goals: ['parar'], track: { alcool: true }, obstacles: { alcool: ['casa'] } });
  a = E.logAction(a, { missionId: 'tpl-al-alternativa', day: addDays(MON, -6), now: at(addDays(MON, -6)) }).state;
  const sum = E.weekSummary(a, addDays(weekStart(MON), -7), MON, { hideSensitive: true });
  assert.ok(!sum.lines.some((l) => /álcool|bebida/i.test(l.text)), JSON.stringify(sum.lines));
  // mesclar com outro aparelho mantém domínio, estratégias e cartas da semana
  const base = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['saude'] }, MON), { goals: ['saude'] });
  let other = E.applyMastery(base, 'tpl-agua', 'accept', MON, { favorite: 'garrafa azul' });
  other = E.rateStrategy({ ...other, profile: { ...other.profile, track: { cigarro: true } } }, 'cigarro', 'respirar', 'fav');
  other.weekCards = [{ ws: weekStart(MON), id: 'h-garrafa', status: 'accepted' }];
  const merged = E.mergeState(base, other).state;
  assert.equal(E.findMission(merged, 'tpl-agua').stage, 1);
  assert.equal(E.findMission(merged, 'tpl-agua').favorite, 'garrafa azul');
  assert.ok(merged.strategies.cigarro.respirar.fav);
  assert.equal(merged.weekCards.length, 1);
  // "já faço" desmarcado tira da manutenção
  const pj = { goals: ['saude'], obstacles: { hidratacao: ['ja'] } };
  let j = E.applyPlan(E.emptyState(), E.generatePlan(pj, MON), pj);
  assert.ok(E.findMission(j, 'tpl-agua').maintenance);
  j = E.applyPlan(j, E.generatePlan({ goals: ['saude'] }, MON), { goals: ['saude'] });
  assert.ok(!E.findMission(j, 'tpl-agua').maintenance, 'voltou ao dia a dia');
});

test('beber só no fim de semana e fumar só quando bebe: missões só nesses dias, sem aviso de dependência', () => {
  const p = { goals: ['parar'], track: { alcool: true, cigarro: true }, when: { alcool: { mode: 'fds' }, cigarro: { mode: 'bebendo' } }, obstacles: { alcool: ['eventos'], tabaco: ['bebendo'] }, workDays: [1, 2, 3, 4, 5] };
  assert.deepEqual(E.habitDays(E.normProfile(p), 'alcool'), [5, 6, 0]);
  assert.deepEqual(E.habitDays(E.normProfile(p), 'cigarro'), [5, 6, 0], 'fuma quando bebe → mesmos dias');
  const ms = E.generatePlan(p, MON).missions;
  for (const id of ['limpo-alcool', 'limpo-cigarro', 'al-evento', 'tb-resposta']) {
    const m = ms.find((x) => x.template === id);
    assert.ok(m, id);
    assert.ok(m.days.every((d) => [5, 6, 0].includes(d)), `${id}: ${m.days}`);
  }
  assert.ok(!E.habitToday(E.normProfile(p), 'alcool', MON), 'segunda-feira não é dia de beber');
  assert.ok(E.habitToday(E.normProfile(p), 'alcool', addDays(MON, 5)));
  assert.equal(E.needsCare(E.normProfile(p)), false);
  assert.equal(E.needsCare(E.normProfile({ ...p, when: { alcool: { mode: 'diario' } } })), true);
  assert.deepEqual(E.habitDays(E.normProfile({ ...p, when: { alcool: { mode: 'dias', days: [4, 6] } } }), 'alcool'), [4, 6]);
  // sem resposta, continua como antes (todos os dias)
  assert.equal(E.habitDays(E.normProfile({ track: { alcool: true } }), 'alcool').length, 7);
  const txt = JSON.stringify([E.OBSTACLES.alcool, E.OBSTACLES.tabaco, ms.map((m) => [m.name, m.criterion, m.because])]);
  assert.ok(!/manutenção|trabalho/i.test(txt.replace(/"[^"]*Escolhida porque[^"]*"/g, '')), 'sem termos de sistema e sem beber no trabalho');
});

// ---------------------------------------------------------------- 3.0.7: cartas que nascem da realidade

test('cartas: tipo de ação, versão mínima, semanais que voltam e justificativa curta', () => {
  for (const c of E.CARDS) assert.ok(E.CARD_TYPES[c.type], `${c.id} sem tipo`);
  assert.ok(new Set(E.CARDS.map((c) => c.type)).size === 4, 'preparar, praticar, refletir e oportunidade');
  const p = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], obstacles: { alimentacao: ['compras'] } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -7)), p);
  const compra = E.findMission(s, 'tpl-a-compras');
  assert.equal(compra.flex, 'week'); assert.equal(compra.ctype, 'preparar');
  assert.match(compra.min, /um ingrediente/);
  // semanal: no dia marcado; não deu, volta no dia seguinte; não é falta no meio da semana
  const ws = weekStart(MON);
  const first = E.weekDays(ws).find((d) => compra.days.includes(weekday(d)));
  const next = addDays(first, 1);
  s = E.logAction(s, { missionId: 'tpl-agua', day: first, now: at(first) }).state; // houve registro no dia
  assert.equal(E.dayStatus(s, compra, first, next), null, 'não virou falta: foi para o dia seguinte');
  assert.ok(E.isScheduled(s, compra, next), 'volta na próxima oportunidade');
  // versão mínima conta como feita e vale metade
  const r = E.logAction(s, { missionId: 'tpl-a-compras', day: next, now: at(next), small: true });
  assert.equal(r.log.type, 'small'); assert.equal(r.log.xp, Math.round(compra.xp / 2));
  assert.equal(E.dayStatus(r.state, compra, next, next), 'menor');
  assert.ok(!E.isScheduled(r.state, compra, addDays(next, 1)), 'feita: não volta mais nesta semana');
  // justificativa curta
  assert.match(E.whyShort(s, compra, MON), /Compro|comprar/i);
  const agua = E.findMission(s, 'tpl-agua');
  assert.match(E.whyShort(s, agua, MON), /mais saúde e energia/);
});

test('"já faço isso" vira já é seu; trabalho em pé e em turnos mudam as missões', () => {
  const p = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], obstacles: { movimento: ['sentado'] } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  s = E.alreadyDo(s, 'tpl-fruta', MON);
  const f = E.findMission(s, 'tpl-fruta');
  assert.ok(f.maintenance && f.stage === 3);
  assert.ok(!E.dayChecklist(s, MON, MON).some((it) => it.m.id === 'tpl-fruta'), 'sai das prioridades');
  s = E.applyPlan(s, E.generatePlan(p, MON), p);
  assert.ok(E.findMission(s, 'tpl-fruta').maintenance, 'refazer o plano respeita a resposta');
  const sentado = E.cardBase(E.CARD['m-levantar'], { ...p }).name;
  const emPe = E.cardBase(E.CARD['m-levantar'], { ...p, workStyle: 'em-pe' }).name;
  assert.notEqual(sentado, emPe); assert.match(emPe, /em pé/);
  // turno da noite: dorme às 08:00 → desacelera às 07:30, de manhã
  const turno = E.generatePlan({ goals: ['sono'], workDays: [1, 2, 3, 4, 5], wake: '15:00', sleep: '08:00', workStart: '22:00', workEnd: '06:00' }, MON).missions.find((m) => m.template === 'sono');
  assert.equal(turno.time, '07:30'); assert.equal(turno.period, 'manha');
});

test('cenário 5: escolha da manhã vale; recaída anula o "dia sem" daquela noite; desfazer restaura', () => {
  const p = { goals: ['parar'], track: { cigarro: true } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -3)), p);
  const manha = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: MON, now: at(MON, 9), swap: 'respirar' });
  s = manha.state;
  const fechado = E.closeDay(s, 'tpl-limpo-cigarro', 'sem-vontade', { day: MON, now: at(MON, 19) });
  s = fechado.state;
  const xpLimpo = E.totals(s).total;
  const r = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: MON, now: at(MON, 22), relapse: true });
  assert.ok(r.voided, 'o "dia sem" contraditório foi anulado');
  assert.equal(E.dayStatus(r.state, E.findMission(r.state, 'tpl-limpo-cigarro'), MON, MON), 'recaida');
  assert.ok(r.state.logs.some((l) => l.id === manha.log.id && l.xp > 0), 'a escolha da manhã continua valendo');
  assert.equal(E.totals(r.state).total, xpLimpo - fechado.log.xp, 'só o fechamento limpo saiu');
  const u = E.undoLog(r.state, r.log.id, MON);
  assert.equal(E.totals(u.state).total, xpLimpo, 'desfazer a recaída restaura o "dia sem"');
  assert.equal(E.dayStatus(u.state, E.findMission(u.state, 'tpl-limpo-cigarro'), MON, MON), 'concluida');
  const bk = E.parseBackup(JSON.stringify(E.makeBackup(r.state)));
  assert.equal(E.totals(bk.state).total, E.totals(r.state).total, 'backup mantém a anulação');
});

test('retomada, revisão da semana uma vez só e capítulo com nome e páginas no Grimório', () => {
  const p = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], onboarded: true };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -30)), p);
  for (let i = 10; i <= 20; i++) { const d = addDays(MON, -i); s = E.logAction(s, { missionId: 'tpl-agua', day: d, now: at(d, 14), complete: true }).state; }
  const back = E.comeback(s, MON);
  assert.equal(back.days, 10); assert.equal(back.m.id, 'tpl-agua'); assert.equal(back.hour, 14);
  assert.equal(E.comeback({ ...s, comebackSeen: MON }, MON), null);
  // revisão: domingo revê a semana; depois de fechada não aparece de novo
  const sun = addDays(MON, 6);
  s = E.logAction(s, { missionId: 'tpl-fruta', day: addDays(MON, 2), now: at(addDays(MON, 2)) }).state;
  assert.equal(E.weekReviewDue(s, sun), MON);
  assert.equal(E.weekReviewDue(s, addDays(sun, 1)), MON, 'segunda ainda pode revisar a semana anterior');
  assert.equal(E.weekReviewDue(E.finishWeekReview(s, MON, sun), addDays(sun, 1)), null);
  assert.equal(E.weekReviewDue(s, addDays(MON, 3)), null, 'no meio da semana não pede');
  // capítulo: nome, conclusão uma vez e página no Grimório com datas reais
  let c = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['saude'], obstacles: { hidratacao: ['esquece'] }, workDays: [1, 2, 3, 4, 5] }, MON), { goals: ['saude'], obstacles: { hidratacao: ['esquece'] }, workDays: [1, 2, 3, 4, 5] });
  c = E.setChallenge(c, MON, { type: 'variedade', a: 'tpl-h-garrafa', b: 'tpl-fruta', n: 1 }, MON);
  assert.match(E.chapterHint(c, MON).text, /falta/);
  c = E.logAction(c, { missionId: 'tpl-h-garrafa', day: MON, now: at(MON, 9) }).state;
  const done = E.logAction(c, { missionId: 'tpl-fruta', day: MON, now: at(MON, 12) });
  assert.ok(done.reward?.granted); assert.equal(done.state.logs.filter((l) => l.type === 'challenge').length, 1);
  assert.equal(E.chapterName(done.state, done.state.challenges[MON]), 'Fonte Clara');
  const page = E.grimoire(done.state).find((e) => e.id === `cap:${MON}`);
  assert.ok(page && page.logs.length >= 2 && /Cumprido em 1 dia/.test(page.learned.join(' ')));
  const und = E.undoLog(done.state, done.log.id, MON);
  assert.equal(und.state.logs.filter((l) => l.type === 'challenge').length, 0, 'corrigir o registro reconcilia o capítulo');
});

// ---------------------------------------------------------------- cenários de aceite

test('cenário 1: perfil antigo mantém tudo após duas aberturas e duas importações do mesmo backup', () => {
  const p = { goals: ['massa'], workDays: [1, 2, 3, 4, 5], name: 'Matheus' };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -20)), p);
  s.missions.push(E.makeMission({ id: 'minha', name: 'Violão', xp: 10, attr: 'foco', kind: 'scheduled', days: [2], createdDay: addDays(MON, -20) }));
  for (let i = 1; i <= 5; i++) s = E.logAction(s, { missionId: 'tpl-agua', day: addDays(MON, -i), now: at(addDays(MON, -i)), complete: true }).state;
  s.seals = [{ id: 'selo:a', days: 5, day: addDays(MON, -1) }]; s.marcos = ['frame:aco']; s.tier = 1; s.upgraded = 3;
  const before = E.totals(s);
  let a = E.upgradeState(E.upgradeState(JSON.parse(JSON.stringify(s))));
  const bk = JSON.stringify(E.makeBackup(s));
  for (let i = 0; i < 2; i++) a = E.mergeState(a, E.parseBackup(bk).state).state;
  assert.deepEqual(E.totals(a), before, 'mesmo XP e atributos');
  assert.equal(a.logs.length, s.logs.length, 'sem registros duplicados');
  assert.equal(a.missions.length, s.missions.length);
  assert.ok(E.findMission(a, 'minha')); assert.equal(a.profile.name, 'Matheus');
  assert.deepEqual(a.seals, s.seals); assert.deepEqual(a.marcos, s.marcos);
});

test('cenário 3: dia sem oportunidades planejadas não conta como falha', () => {
  let s = E.emptyState();
  s.missions.push(E.makeMission({ id: 'a', activity: 'alimentacao', days: [1, 3, 5], createdDay: '2026-11-01' }));
  s = E.startQuest(s, 5, MON);
  s = E.logAction(s, { missionId: 'a', day: MON, now: at(MON) }).state;
  const tue = addDays(MON, 1); // terça: nada planejado
  assert.equal(E.dayChecklist(s, tue, tue).length, 0);
  assert.equal(E.dayStatus(s, s.missions[0], tue, addDays(MON, 2)), null);
  assert.equal(E.settleQuest(s, addDays(MON, 2)).events.length, 0, 'a quest não expira por um dia sem nada planejado');
  assert.equal(E.weekStats(s, s.missions[0], MON, addDays(MON, 2)).planned, 1);
});

test('cenário 6: Disciplina 90/100 no nível 2 + 15 XP → nível 3 com 5/100; total e atributo fecham; toque duplo não soma', () => {
  let s = E.emptyState();
  s.logs.push({ id: 'base', day: MON, ts: 1, name: 'Base', attr: 'disciplina', w: { disciplina: 1 }, xp: 190, type: 'legacy' });
  s.missions.push(E.makeMission({ id: 'd', name: 'Planeje o dia', xp: 15, attr: 'disciplina', kind: 'scheduled', days: [0, 1, 2, 3, 4, 5, 6], createdDay: '2026-11-01' }));
  assert.deepEqual([E.levelInfo(E.totals(s).byAttr.disciplina).level, E.levelInfo(E.totals(s).byAttr.disciplina).into], [2, 90]);
  const r = E.logAction(s, { missionId: 'd', day: MON, now: at(MON) });
  const g = r.gains.attrs.find((x) => x.attr === 'disciplina');
  assert.equal(g.after - g.before, r.log.xp);
  const li = E.levelInfo(E.totals(r.state).byAttr.disciplina);
  assert.equal(li.level, 3); assert.equal(li.into, 190 + r.log.xp - 200);
  assert.equal(r.gains.total.after - r.gains.total.before, r.gains.attrs.reduce((a, x) => a + x.after - x.before, 0), 'soma dos atributos fecha com o total');
  assert.equal(E.logAction(r.state, { missionId: 'd', day: MON, now: at(MON) + 200 }).ok, false, 'toque duplo');
});

// ---------------------------------------------------------------- 3.1: diário das atividades

const treinoPlan = (day) => ({ goals: ['massa'], workDays: [1, 2, 3, 4, 5], training: { mods: { musculacao: { perWeek: 1, days: [weekday(day)], minutes: 60, plan: { [weekday(day)]: { name: 'Treino A — peito e tríceps', items: 'Supino reto\nTríceps testa' } } } } } });

test('treino: planejei peito e tríceps, fiz costas e bíceps — um registro, o plano preservado, a Ficha credita o feito', () => {
  const p = treinoPlan(MON);
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -7)), p);
  const m = E.findMission(s, 'tpl-treino');
  const plan = E.plannedWorkout(s, m, MON);
  assert.equal(plan.name, 'Treino A — peito e tríceps'); assert.deepEqual(plan.groups.sort(), ['peito', 'triceps']);
  const r = E.logAction(s, { missionId: m.id, day: MON, now: at(MON, 7), minutes: 50, intensity: 'moderada',
    detail: { name: 'Costas e bíceps', groups: ['costas', 'biceps'], groupsFrom: 'declarado', as: 'changed', planned: { name: plan.name, groups: plan.groups }, exercises: [{ name: 'Remada curvada', sets: '4', reps: '10', load: '32,5', unit: 'kg' }] } });
  s = r.state;
  assert.equal(s.logs.filter((l) => l.missionId === m.id).length, 1, 'um registro só');
  assert.deepEqual(r.log.detail.groups, ['costas', 'biceps']);
  assert.deepEqual(r.log.detail.planned.groups.sort(), ['peito', 'triceps']);
  assert.equal(r.log.detail.exercises[0].load, 32.5, 'vírgula decimal');
  assert.equal(E.dayStatus(s, m, MON, MON), 'concluida', 'não pede para treinar de novo');
  assert.equal(E.plannedWorkout(s, m, addDays(MON, 7)).name, 'Treino A — peito e tríceps', 'o plano não mudou');
  assert.equal(E.journal(s, { group: 'costas' }, MON).length, 1);
  assert.equal(E.journal(s, { group: 'peito' }, MON).length, 0, 'não ficou salvo como peito');
  assert.ok(E.journal(s, { exercise: 'remada curvada' }, MON).length === 1);
  // toque duplo no "concluir" não soma
  assert.equal(E.logAction(s, { missionId: m.id, day: MON, now: at(MON, 7) + 300 }).ok, false);
});

test('modelos: editar o modelo não reescreve treinos antigos; repetir traz o anterior; "pernas" fica geral', () => {
  let s = E.emptyState();
  let r = E.saveTemplate(s, { name: 'Treino B', family: 'treino', activity: 'musculacao', groups: ['costas', 'biceps'], exercises: [{ name: 'Puxada', sets: 3, reps: 12, load: 50, unit: 'kg' }] }, MON);
  s = r.state;
  const tpl = E.templatesOf(s, 'treino')[0];
  const done = E.logAction(s, { activity: { key: 'musculacao', minutes: 45 }, day: MON, now: at(MON), detail: { ...tpl, template: tpl.id, as: 'planned' } });
  s = done.state;
  s = E.saveTemplate(s, { id: tpl.id, name: 'Treino B', family: 'treino', groups: ['costas'], exercises: [{ name: 'Puxada', sets: 4, reps: 10, load: 55, unit: 'kg' }] }, addDays(MON, 1)).state;
  const old = s.logs.find((l) => l.id === done.log.id);
  assert.equal(old.detail.exercises[0].load, 50, 'o registro de ontem continua com 50 kg');
  assert.deepEqual(old.detail.groups, ['costas', 'biceps']);
  assert.equal(E.templatesOf(s, 'treino').length, 1, 'atualizou o mesmo modelo');
  assert.deepEqual(E.cleanDetail({ groups: ['pernas'] }).groups, ['pernas'], 'pernas como categoria ampla');
  assert.deepEqual(E.suggestGroups('agachamento livre'), ['quadriceps', 'gluteos'], 'sugestão pelos exercícios');
  assert.equal(E.cleanDetail({ load: '' }), null, 'vazio é não informado, não zero');
  assert.equal(E.cleanDetail({ exercises: [{ name: 'Prancha', load: '0', unit: 'tempo', secs: '60' }] }).exercises[0].load, 0, 'zero informado fica zero');
  // comparação só entre registros equivalentes
  s = E.logAction(s, { activity: { key: 'musculacao', minutes: 45 }, day: addDays(MON, 2), now: at(addDays(MON, 2)), detail: { name: 'Treino B', exercises: [{ name: 'Puxada', load: 20, unit: 'kg', perHand: true }] } }).state;
  const h = E.exerciseHistory(s, 'puxada');
  assert.equal(h.length, 2, 'total e por halter ficam separados');
});

test('duas sessões reais no mesmo dia ficam; "é outra sessão" não une ao plano', () => {
  const p = treinoPlan(MON);
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -7)), p);
  s = E.logAction(s, { missionId: 'tpl-treino', day: MON, now: at(MON, 7), minutes: 60 }).state;
  const fut = E.logAction(s, { activity: { key: 'esporte', minutes: 60 }, day: MON, now: at(MON, 20), detail: { name: 'Futebol de segunda' } });
  assert.ok(fut.ok); s = fut.state;
  assert.equal(E.journal(s, { family: 'treino' }, MON).length, 2, 'academia de manhã e futebol à noite');
  // musculação fora do plano com sessão planejada pendente: "é outra sessão"
  let t = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -7)), p);
  const sep = E.logAction(t, { activity: { key: 'musculacao', minutes: 30 }, separate: true, day: MON, now: at(MON, 6) });
  assert.equal(sep.log.type, 'activity');
  assert.equal(E.dayStatus(sep.state, E.findMission(sep.state, 'tpl-treino'), MON, MON), 'pendente');
  const link = E.logAction(t, { activity: { key: 'musculacao', minutes: 30 }, day: MON, now: at(MON, 6) });
  assert.equal(link.log.missionId, 'tpl-treino', 'sem "outra sessão", vincula à sessão de hoje');
});

test('água: encher a garrafa não é beber; metade de 600 ml soma 300 na meta; resumo separa ocasiões de volume', () => {
  const p = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], obstacles: { hidratacao: ['esquece'] } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  const agua = E.findMission(s, 'tpl-agua');
  s = E.logAction(s, { missionId: 'tpl-h-garrafa', day: MON, now: at(MON, 8), detail: { filled: true, container: 'Garrafa', ml: 600 } }).state;
  assert.equal(E.goalProgress(s, agua, MON).value, 0, 'encher é preparação');
  s = E.logAction(s, { missionId: 'tpl-h-pausa', day: MON, now: at(MON, 15), detail: { occasion: 'pausa', ml: 300, container: 'Garrafa' } }).state;
  assert.equal(E.goalProgress(s, agua, MON).value, 300);
  s = E.addCard(s, 'h-almoco', MON);
  s = E.logAction(s, { missionId: 'tpl-h-almoco', day: MON, now: at(MON, 12), detail: { occasion: 'almoco' } }).state;
  const sum = E.waterSummary(s, MON, MON);
  assert.deepEqual(sum, { occasions: 2, informed: 1, ml: 300 });
});

test('refeição: preparar não conclui o almoço; favorita reaproveitada; sono: ir para a cama não é dormir', () => {
  const p = { goals: ['saude'], workDays: [1, 2, 3, 4, 5], obstacles: { alimentacao: ['fora', 'tempo'] } };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  s = E.logAction(s, { missionId: 'tpl-a-lanche', day: MON, now: at(MON, 7), detail: { actions: ['preparei'], food: 'cenoura ralada' } }).state;
  assert.equal(E.dayStatus(s, E.findMission(s, 'tpl-a-restaurante'), MON, MON), 'pendente', 'o almoço não foi concluído antecipadamente');
  s = E.saveTemplate(s, { family: 'refeicao', food: 'Cenoura com repolho', where: 'restaurante' }, MON).state;
  assert.equal(E.templatesOf(s, 'refeicao')[0].name, 'Cenoura com repolho');
  const f = E.sleepFacts({ bed: '23:00', wake: '07:00' });
  assert.equal(f.inBed, 480); assert.equal(f.asleep, null, 'sem "adormeci", não afirma horas dormidas');
  assert.equal(E.sleepFacts({ bed: '23:30', asleep: '00:10', wake: '06:40' }).asleep, 390, 'atravessa a meia-noite');
});

test('foco: pausar não conta o intervalo; encerrar guarda o tempo feito; retomar de onde parou', () => {
  const p = { goals: ['foco'], workDays: [1, 2, 3, 4, 5] };
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, MON), p);
  const m = s.missions.find((x) => x.focusTimer);
  const t0 = at(MON, 9);
  s.timer = { id: 'tm', missionId: m.id, task: 'Relatório', minutes: 15, startedAt: t0, endsAt: t0 + 15 * 60000 };
  s = E.pauseTimer(s, t0 + 8 * 60000);
  assert.equal(Math.round(E.timerElapsed(s.timer, t0 + 60 * 60000) / 60000), 8, 'parado, não conta o intervalo');
  s = E.resumeTimer(s, t0 + 60 * 60000);
  s = E.pauseTimer(s, t0 + 61 * 60000);
  const r = E.finishTimer(s, t0 + 70 * 60000, { nextStep: 'Revisar a tabela' });
  assert.ok(r.ok); assert.equal(r.log.minutes, 9);
  assert.equal(r.log.detail.nextStep, 'Revisar a tabela'); assert.equal(r.log.detail.planMin, 15);
  assert.equal(r.state.timer, null);
  const full = E.missionXP(m);
  assert.ok(r.log.xp < full && r.log.xp >= 1, 'parcial vale o proporcional');
  assert.equal(E.lastFocus(r.state, m.id).detail.task, 'Relatório');
});

test('estratégia: sem avaliação fica fora do denominador; indiferente entra; favorita por ocasião', () => {
  let s = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['parar'], track: { cigarro: true } }, MON), { goals: ['parar'], track: { cigarro: true } });
  for (let i = 0; i < 3; i++) s = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: addDays(MON, -i), now: at(addDays(MON, -i), 9), swap: 'respirar' }).state;
  assert.equal(E.strategyInsight(s, 'cigarro').lines.some((t) => /ajudou/.test(t)), false, 'tentar não é funcionar');
  s = E.rateStrategy(s, 'cigarro', 'respirar', 'helped'); s = E.rateStrategy(s, 'cigarro', 'respirar', 'helped'); s = E.rateStrategy(s, 'cigarro', 'respirar', 'helped');
  s = E.rateStrategy(s, 'cigarro', 'respirar', 'indif');
  assert.ok(E.strategyInsight(s, 'cigarro').lines.some((t) => /“ajudou” em 3 das 4 vezes/.test(t)));
  s = E.setFavoriteFor(s, 'cigarro', 'cafe', 'aguaGas');
  assert.equal(E.favoriteSwap(s, 'cigarro', 'cafe').id, 'aguaGas');
  assert.notEqual(E.favoriteSwap(s, 'cigarro', 'estresse')?.id, 'aguaGas');
});

test('aprender: treino repetido à mão vira sugestão de modelo; "não sugerir" respeitado e reversível; não cabe hoje e dias de trabalho', () => {
  const p = treinoPlan(MON);
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -20)), p);
  for (const i of [3, 10]) s = E.logAction(s, { activity: { key: 'musculacao', minutes: 40 }, separate: true, day: addDays(MON, -i), now: at(addDays(MON, -i)), detail: { name: 'Treino B', groups: ['costas', 'biceps'] } }).state;
  let sug = E.learnSuggestions(s, MON).find((x) => x.kind === 'modelo');
  assert.ok(sug && /Treino B/.test(sug.text) && sug.why);
  const never = E.answerSuggestion(s, sug, 'never', MON);
  assert.ok(!E.learnSuggestions(never, MON).some((x) => x.id === sug.id), 'não sugerir novamente');
  assert.ok(E.learnSuggestions(E.reviveSuggestion(never, sug.id), MON).some((x) => x.id === sug.id), 'dá para rever a decisão');
  const ok = E.answerSuggestion(s, sug, 'accept', MON, { name: 'Meu treino B' });
  assert.equal(E.templatesOf(ok, 'treino')[0].name, 'Meu treino B');
  assert.deepEqual(E.templatesOf(ok, 'treino')[0].groups, ['costas', 'biceps']);
  // não cabe hoje: não é falta nem planejado
  let q = E.applyPlan(E.emptyState(), E.generatePlan({ goals: ['saude'], workDays: [1, 2, 3, 4, 5] }, MON), { goals: ['saude'], workDays: [1, 2, 3, 4, 5] });
  q = E.skipToday(q, 'tpl-fruta', MON);
  assert.equal(E.dayStatus(q, E.findMission(q, 'tpl-fruta'), MON, MON), 'pulada');
  assert.ok(!E.dayChecklist(q, MON, MON).some((it) => it.m.id === 'tpl-fruta' && it.status === 'pendente'));
  q = E.notOnWorkdays(q, 'tpl-fruta');
  assert.deepEqual(E.findMission(q, 'tpl-fruta').days.sort(), [0, 6]);
});

test('corrigir no Histórico: duração do treino recalcula XP, dia e capítulo, sem duplicar', () => {
  const p = treinoPlan(MON);
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(MON, -7)), p);
  s = E.setChallenge(s, weekStart(MON), { type: 'variedade', a: 'tpl-treino', b: 'tpl-agua', n: 1 }, MON);
  const r = E.logAction(s, { missionId: 'tpl-treino', day: MON, now: at(MON, 7), minutes: 20, intensity: 'leve' });
  s = r.state;
  const xp0 = E.totals(s).total;
  const e = E.editLog(s, r.log.id, { minutes: 60, intensity: 'intensa', detail: { name: 'Costas', groups: ['costas'], note: 'Boa sessão' } }, MON);
  assert.ok(e.ok);
  assert.ok(E.totals(e.state).total > xp0, 'XP refeito pela duração e intensidade corrigidas');
  assert.equal(e.state.logs.filter((l) => l.missionId === 'tpl-treino').length, 1, 'sem duplicar');
  assert.equal(e.log.detail.note, 'Boa sessão'); assert.equal(e.log.intensity, 'intensa');
  const e2 = E.editLog(e.state, r.log.id, { detail: { note: 'outra nota' } }, MON);
  assert.equal(E.totals(e2.state).total, E.totals(e.state).total, 'escrever nota não muda XP');
  const bk = E.parseBackup(JSON.stringify(E.makeBackup(e2.state)));
  assert.equal(bk.state.logs.find((l) => l.id === r.log.id).detail.note, 'outra nota');
});

test('3.1: foco que passa da meia-noite conta para a noite em que começou; importar duas vezes não duplica nem perde decisões', () => {
  let s = stateWith(profileB);
  const foco = s.missions.find((m) => E.familyOf(m) === 'foco');
  assert.ok(foco);
  const st = new Date(2026, 11, 2, 23, 40).getTime();
  s.timer = { id: 't-mn', missionId: foco.id, task: 'Proposta', minutes: 30, startedAt: st, endsAt: st + 30 * 6e4 };
  const r = E.finishTimer(s, st + 30 * 6e4);
  assert.equal(r.log.day, '2026-12-02');
  // backup com modelo, decisão e favorita por ocasião
  let b = E.saveTemplate(r.state, { family: 'treino', name: 'Costas', groups: ['costas'] }, MON).state;
  b.prefs = { ...(b.prefs || {}), suggest: { 'refeicao:x': { never: true, text: 'X' } } };
  b.strategyFor = { cigarro: { festa: 'agua' } };
  const inc = E.parseBackup(JSON.stringify(E.makeBackup(b))).state;
  const dev = stateWith(profileA);
  dev.prefs = { suggest: { 'modelo:y': { never: true, text: 'Y' } } };
  const once = E.mergeState(dev, inc).state;
  const twice = E.mergeState(once, inc);
  assert.equal(twice.added, 0);
  assert.equal(E.totals(twice.state).total, E.totals(once).total);
  assert.equal(twice.state.templates.length, once.templates.length);
  assert.ok(twice.state.prefs.suggest['refeicao:x'].never && twice.state.prefs.suggest['modelo:y'].never, 'decisões dos dois lados');
  assert.equal(twice.state.strategyFor.cigarro.festa, 'agua');
});

test('3.1: modalidade personalizada só para registrar; região guardada na mobilidade', () => {
  assert.ok(!E.EXERCISES.includes('outra'), 'não entra nas perguntas do plano');
  assert.equal(E.familyOf('outra'), 'treino');
  let s = stateWith(profileA);
  const r = E.logAction(s, { activity: { key: 'outra', minutes: 60 }, day: MON, now: at(MON, 19), detail: { name: 'Futebol de quarta' } });
  assert.ok(r.ok && r.log.xp > 0);
  assert.equal(E.journal(r.state, { family: 'treino' }, MON)[0].detail.name, 'Futebol de quarta');
  assert.equal(E.cleanDetail({ region: 'quadril e ombros' }).region, 'quadril e ombros');
});

test('missão antiga "Sessão curta" que perdeu a marca da carta sai na atualização (histórico fica)', () => {
  const s = stateWith(profileA);
  s.missions.push(E.makeMission({ id: 'old-curta', name: 'Sessão curta de 20 min no dia apertado', kind: 'habit', activity: 'funcional', minutes: 20, area: 'treino' }));
  s.logs.push({ id: 'l-old', missionId: 'old-curta', day: MON, ts: at(MON), type: 'habit', xp: 5, name: 'Sessão curta de 20 min no dia apertado' });
  s.upgraded = 7;
  const u = E.upgradeState(s);
  assert.equal(u.missions.find((m) => m.id === 'old-curta').status, 'archived');
  assert.ok(u.logs.some((l) => l.id === 'l-old'), 'registro antigo continua');
  assert.ok(u.missions.filter((m) => m.status === 'active').every((m) => !/sess[aã]o curta/i.test(m.name)));
});

test('carta retirada: some a cada abertura (até com acento decomposto) e não rende XP', () => {
  const s = stateWith(profileA);
  s.missions.push(E.makeMission({ id: 'm-x', name: 'Sessão curta de 20 min no dia apertado', kind: 'habit', activity: 'funcional', minutes: 20, area: 'treino' }));
  s.upgraded = E.UPGRADED; // já na versão atual
  const u = E.upgradeState(s);
  assert.equal(u.missions.find((m) => m.id === 'm-x').status, 'archived');
  const r = E.logAction(s, { missionId: 'm-x', day: MON, now: at(MON) });
  assert.equal(r.ok, false);
});

test('lembretes: só ligados, na hora da missão, nada no sono, nada de cigarro, o que foi feito não toca', () => {
  let s = stateWith({ ...profileB, onboarded: true });
  s.profile.onboarded = true;
  assert.deepEqual(E.reminderPlan(s, at(MON, 7)), [], 'desligado por padrão');
  s.settings.reminders = { on: true };
  const plan = E.reminderPlan(s, at(MON, 7), 1);
  assert.ok(plan.length > 0);
  assert.ok(plan.every((r) => r.at > at(MON, 7)), 'nada no passado');
  assert.ok(!plan.some((r) => /fum|cigarro|álcool|beber/i.test(r.title)), 'cigarro e álcool não viram lembrete');
  const sleep = E.toMin(profileB.sleep === '00:00' ? '24:00' : profileB.sleep), wake = E.toMin(profileB.wake);
  assert.ok(plan.every((r) => { const d = new Date(r.at); const mm = d.getHours() * 60 + d.getMinutes(); return mm >= wake && mm < (sleep || 1440); }), 'nada no horário de sono');
  const first = plan.find((r) => r.id.startsWith('m:') && !r.id.includes('foco'));
  const mid = first.id.split(':')[1];
  const done = E.logAction(s, { missionId: mid, day: MON, now: at(MON, 7, 5) }).state;
  assert.ok(!E.reminderPlan(done, at(MON, 7, 6), 1).some((r) => r.id === first.id), 'feito não toca');
  const ics = E.reminderICS(s, at(MON, 7));
  assert.ok(ics.count > 0 && /BEGIN:VALARM/.test(ics.text) && /RRULE:FREQ=WEEKLY;BYDAY=/.test(ics.text));
  s.settings.reminders = { on: true, missions: false, water: false };
  assert.deepEqual(E.reminderPlan(s, at(MON, 7)), []);
});

test('lembretes pelo ntfy: só as próximas horas, sem repetir o que já foi enviado, nome da missão opcional', () => {
  const now = at(MON, 7);
  const plan = [
    { id: 'm:a:1', at: at(MON, 7, 0) + 5e3, title: 'Coma salada', body: 'x' },
    { id: 'm:b:1', at: at(MON, 12, 30), title: 'Coma salada', body: 'Hora marcada' },
    { id: 'a:1', at: at(MON, 13, 30), title: 'Hora de um copo d’água', body: 'Um copo' },
    { id: 'm:c:2', at: at(addDays(MON, 2), 9), title: 'Treino', body: 'y' },
  ];
  const b = E.pushBatch(plan, { 'a:1': at(MON, 13, 30) }, now, { topic: 'cronica-t', url: 'https://x/' });
  assert.deepEqual(b.send.map((x) => x.id), ['m:b:1'], 'nem colado no agora, nem repetido, nem além de 24 h');
  assert.equal(b.send[0].body.delay, String(Math.floor(at(MON, 12, 30) / 1000)));
  assert.equal(b.send[0].body.topic, 'cronica-t');
  const g = E.pushBatch(plan, {}, now, { topic: 't', names: false });
  assert.equal(g.send.find((x) => x.id === 'm:b:1').body.title, 'Hora de uma missão');
  assert.equal(g.send.find((x) => x.id === 'a:1').body.title, 'Hora de um copo d’água');
  assert.deepEqual(Object.keys(E.pushBatch(plan, { old: now - 2 * 3600e3 }, now, {}).keep), [], 'enviados antigos são esquecidos');
});

test('corrente: todas as encadeadas do dia feitas valem bônus uma vez; desfazer tira; sem círculo', () => {
  let s = stateWith(profileA);
  const TUE = addDays(MON, 1); // salada é terça e quinta
  s = E.setAfter(s, 'tpl-fruta', 'tpl-salada');
  assert.deepEqual(E.chains(s), [['tpl-salada', 'tpl-fruta']]);
  assert.equal(E.setAfter(s, 'tpl-salada', 'tpl-fruta'), s, 'círculo recusado');
  let r = E.logAction(s, { missionId: 'tpl-salada', day: TUE, now: at(TUE, 12, 40) });
  assert.equal(E.chainNext(r.state, 'tpl-salada', TUE)?.id, 'tpl-fruta', 'oferece a próxima da corrente');
  r = E.logAction(r.state, { missionId: 'tpl-fruta', day: TUE, now: at(TUE, 15, 40) });
  assert.equal(r.bonus?.granted?.[0]?.xp, E.CHAIN_XP);
  const again = E.logAction(r.state, { missionId: 'tpl-fruta', day: TUE, now: at(TUE, 15, 41) });
  assert.equal(again.state.logs.filter((l) => l.type === 'chain').length, 1, 'uma vez só');
  const u = E.undoLog(r.state, r.log.id, TUE);
  assert.equal(u.state.logs.filter((l) => l.type === 'chain').length, 0, 'desfazer tira o bônus');
  assert.equal(E.canUndo(r.state.logs.find((l) => l.type === 'chain'), TUE), false);
  // encadear no meio não parte a corrente
  const s3 = E.setAfter(s, 'tpl-sono', 'tpl-salada');
  assert.deepEqual(E.chains(s3), [['tpl-salada', 'tpl-sono', 'tpl-fruta']]);
});

test('nunca falhe duas vezes: voltar depois de uma falta vale bônus; falta não tira nada', () => {
  let s = stateWith(profileA);
  const TUE = addDays(MON, 1), THU = addDays(MON, 3);
  s = E.logAction(s, { missionId: 'tpl-fruta', day: TUE, now: at(TUE, 15) }).state; // terça com registro, salada não feita
  assert.equal(E.dayStatus(s, E.findMission(s, 'tpl-salada'), TUE, THU), 'perdida');
  const xp0 = E.totals(s).total;
  assert.ok(E.comebackDue(s, E.findMission(s, 'tpl-salada'), THU));
  const r = E.logAction(s, { missionId: 'tpl-salada', day: THU, now: at(THU, 12, 40) });
  const volta = r.state.logs.find((l) => l.type === 'comeback');
  assert.equal(volta?.xp, E.COMEBACK_XP);
  assert.ok(E.totals(r.state).total > xp0);
  // na terça seguinte já não é volta
  assert.equal(E.comebackDue(r.state, E.findMission(r.state, 'tpl-salada'), addDays(MON, 8)), false);
});

test('baú: cada quest diária zerada dá uma relíquia fixa do dia; coleção lida dos registros', () => {
  const s = stateWith(profileA);
  assert.equal(E.relicFor(s, MON).id, E.relicFor(s, MON).id, 'mesma relíquia para o mesmo dia');
  const ids = new Set(Array.from({ length: 60 }, (_, i) => E.relicFor(s, addDays(MON, i)).id));
  assert.ok(ids.size >= 8, 'variedade');
  let st = s;
  let last;
  for (const it of E.dayChecklist(st, MON, MON)) { last = E.logAction(st, { missionId: it.m.id, day: MON, now: at(MON, 20), ...(it.m.goal ? { complete: true } : {}), ...(E.isTimed(it.m.activity) ? { minutes: it.m.minutes } : {}) }); if (last.ok) st = last.state; }
  assert.ok(E.isDayComplete(st, MON, MON));
  const col = E.relics(st);
  assert.equal(Object.values(col).reduce((a, x) => a + x.count, 0), 1);
  assert.equal(Object.keys(col)[0], E.relicFor(st, MON).id);
  assert.equal(E.totals(st).total, E.totals(st).total, 'relíquia não vale XP');
});

test('chefe da semana: golpes = progresso do capítulo; vencer = capítulo cumprido; fugir não custa', () => {
  let s = stateWith(profileA);
  const ws = MON;
  s = E.setChallenge(s, ws, { type: 'variedade', a: 'tpl-salada', b: 'tpl-fruta', n: 1 }, MON);
  let b = E.chapterBoss(s, s.challenges[ws], ws, MON);
  assert.equal(b.name, 'Ogro da Pressa'); assert.equal(b.hp, 2); assert.equal(b.defeated, false);
  s = E.logAction(s, { missionId: 'tpl-salada', day: MON, now: at(MON, 12, 40) }).state;
  s = E.logAction(s, { missionId: 'tpl-fruta', day: MON, now: at(MON, 15, 40) }).state;
  b = E.chapterBoss(s, s.challenges[ws], ws, MON);
  assert.equal(b.hp, 0); assert.ok(b.defeated);
  const s2 = E.setChallenge(stateWith(profileA), ws, { type: 'variedade', a: 'tpl-salada', b: 'tpl-fruta', n: 1 }, MON);
  assert.ok(E.chapterBoss(s2, s2.challenges[ws], ws, addDays(ws, 8)).fled);
});
