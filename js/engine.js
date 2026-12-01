// Núcleo do Crônica: XP, níveis, missões, agenda, sequências, desafios,
// adaptação de dificuldade, resumo e plano. Funções puras: recebem um
// estado e devolvem um novo estado (nunca mexem no original).

import {
  dayKey, addDays, weekday, weekStart, diffDays, isDayKey, uid, hash, clone,
  fmtDays, periodOf, stripAccents, WD_SHORT,
} from './util.js';

export const SCHEMA = 2;
export const XP_PER_LEVEL = 100;
export const RAPID_TAP_MS = 1500;
export const CHALLENGE_XP = 30;

// ---------------------------------------------------------------- atributos

export const CORE_ATTRS = ['forca', 'vitalidade', 'disciplina', 'foco'];
export const ATTR_INFO = {
  forca: { name: 'Força', glyph: 'forca', hint: 'Treino e esforço físico' },
  vitalidade: { name: 'Vitalidade', glyph: 'vitalidade', hint: 'Água, comida, sono e recuperação' },
  disciplina: { name: 'Disciplina', glyph: 'disciplina', hint: 'Escolhas difíceis e organização' },
  foco: { name: 'Foco', glyph: 'foco', hint: 'Atenção protegida e trabalho profundo' },
  inteligencia: { name: 'Inteligência', glyph: 'inteligencia', hint: 'Herdado da Trilha', legacy: true },
  prosperidade: { name: 'Prosperidade', glyph: 'prosperidade', hint: 'Herdado da Trilha', legacy: true },
};

// Aceita "Força", "forca", "FORÇA", "STR"… e devolve a chave interna.
// Atributos desconhecidos são preservados com chave própria.
export function normalizeAttr(a) {
  if (!a) return 'vitalidade';
  const s = stripAccents(String(a)).toLowerCase().trim();
  const map = {
    forca: 'forca', str: 'forca', strength: 'forca', for: 'forca',
    vitalidade: 'vitalidade', vit: 'vitalidade', vitality: 'vitalidade', saude: 'vitalidade',
    disciplina: 'disciplina', dis: 'disciplina', discipline: 'disciplina',
    foco: 'foco', focus: 'foco',
    inteligencia: 'inteligencia', int: 'inteligencia', intelligence: 'inteligencia',
    prosperidade: 'prosperidade', pro: 'prosperidade', prosperity: 'prosperidade',
  };
  if (map[s]) return map[s];
  return 'x-' + s.replace(/[^a-z0-9]+/g, '-').slice(0, 24);
}

export function attrName(key, state) {
  if (ATTR_INFO[key]) return ATTR_INFO[key].name;
  const custom = state?.attrNames?.[key];
  if (custom) return custom;
  return key.replace(/^x-/, '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
}

export function levelInfo(xp) {
  const v = Math.max(0, Math.floor(xp || 0));
  const level = Math.floor(v / XP_PER_LEVEL) + 1;
  const into = v % XP_PER_LEVEL;
  return { xp: v, level, into, need: XP_PER_LEVEL, remaining: XP_PER_LEVEL - into, pct: into / XP_PER_LEVEL };
}

export function totals(state) {
  const byAttr = {};
  let total = 0;
  for (const l of state.logs) {
    const x = l.xp || 0;
    total += x;
    byAttr[l.attr] = (byAttr[l.attr] || 0) + x;
  }
  for (const a of CORE_ATTRS) byAttr[a] = byAttr[a] || 0;
  return { total, byAttr };
}

export function titleFor(level) {
  const t = ['Recém-chegado', 'Aprendiz da Trilha', 'Andarilho', 'Guardião do Hábito', 'Cronista', 'Veterano da Jornada', 'Mestre das Estações', 'Lenda Viva'];
  return t[Math.min(t.length - 1, Math.floor((level - 1) / 3))];
}

// ---------------------------------------------------------------- áreas

export const AREAS = {
  hidratacao: { label: 'Hidratação', attr: 'vitalidade', icon: 'drop' },
  alimentacao: { label: 'Alimentação', attr: 'vitalidade', icon: 'leaf' },
  treino: { label: 'Treino', attr: 'forca', icon: 'blade' },
  sono: { label: 'Sono', attr: 'vitalidade', icon: 'moon' },
  recuperacao: { label: 'Recuperação', attr: 'vitalidade', icon: 'flame' },
  foco: { label: 'Foco', attr: 'foco', icon: 'hourglass' },
  organizacao: { label: 'Organização', attr: 'disciplina', icon: 'scroll' },
  impulsos: { label: 'Disciplina diante de impulsos', attr: 'disciplina', icon: 'shield' },
};
export const AREA_KEYS = Object.keys(AREAS);

// ---------------------------------------------------------------- estado

export function emptyState() {
  return {
    app: 'cronica', schema: SCHEMA, createdAt: Date.now(),
    profile: null, missions: [], logs: [], dayMarks: {}, challenges: {},
    timer: null, settings: { motion: 'auto', hideSensitive: false }, migration: null, attrNames: {},
  };
}

// ---------------------------------------------------------------- missões

export function makeMission(o) {
  return {
    id: o.id || uid('m'),
    area: o.area || null,
    template: o.template || null,
    kind: o.kind || 'scheduled', // scheduled | habit | once
    name: o.name || 'Nova missão',
    desc: o.desc || '',
    criterion: o.criterion || '',
    reason: o.reason || '',
    icon: o.icon || (o.area && AREAS[o.area]?.icon) || 'star',
    attr: normalizeAttr(o.attr || (o.area && AREAS[o.area]?.attr) || 'vitalidade'),
    xp: clampXP(o.xp ?? 10),
    days: Array.isArray(o.days) ? [...new Set(o.days)].filter((d) => d >= 0 && d <= 6) : [1, 2, 3, 4, 5],
    period: o.period || 'qualquer',
    time: o.time || null,
    weekendTime: o.weekendTime || null,
    minutes: o.minutes || 0,
    small: o.small || null, // { name, xp }
    triggers: o.triggers || null, // hábitos com momentos planejados (água)
    rule: o.rule || null, // { group, xp, cap } XP por dia
    focusTimer: !!o.focusTimer,
    sensitive: o.sensitive || null, // 'cigarro' | 'alcool' | 'impulso'
    adaptive: o.adaptive || 'none', // up | adjust | none
    quick: !!o.quick,
    date: o.date || null, // tarefas únicas
    status: o.status || 'active', // active | paused | archived
    createdDay: o.createdDay || dayKey(),
    reviews: o.reviews || {},
    score: o.score ?? 0,
    legacy: o.legacy || undefined,
  };
}

const clampXP = (x) => Math.max(0, Math.min(50, Math.round(Number(x) || 0)));

export const findMission = (state, id) => state.missions.find((m) => m.id === id);

function marksOf(state, day) {
  return state.dayMarks[day] || {};
}

// A missão está marcada para este dia?
export function isScheduled(state, m, day) {
  if (!m || m.status !== 'active') return false;
  if (day < m.createdDay && !hasCompletion(state, m.id, day)) return false;
  const mk = marksOf(state, day)[m.id];
  if (mk?.type === 'moved-in') return true;
  if (m.kind === 'once') return m.date ? m.date === day : false;
  if (m.kind === 'habit' && !(m.triggers && m.triggers.length)) return false;
  return m.days.includes(weekday(day));
}

export function hasCompletion(state, mid, day) {
  return state.logs.some((l) => l.missionId === mid && l.day === day && l.type !== 'extra');
}

export function completionOf(state, mid, day) {
  return state.logs.find((l) => l.missionId === mid && l.day === day && (l.type === 'complete' || l.type === 'small'));
}

export function onceDone(state, m) {
  return m.kind === 'once' && state.logs.some((l) => l.missionId === m.id && l.type === 'complete');
}

export function triggerDone(state, mid, day, idx) {
  return state.logs.some((l) => l.id === `t:${mid}:${day}:${idx}`);
}

// Situação de uma missão agendada em um dia.
// concluida | menor | livre | reagendada | pendente | perdida | planejada | null
export function dayStatus(state, m, day, today = dayKey()) {
  const marks = marksOf(state, day);
  const mk = marks[m.id];
  if (m.kind === 'habit' && m.triggers?.length) {
    const sched = isScheduled(state, m, day) || mk?.type === 'rescheduled';
    if (!sched) return null;
    const done = m.triggers.filter((_, i) => triggerDone(state, m.id, day, i)).length;
    if (marks._free || mk?.type === 'free') return done ? 'concluida' : 'livre';
    if (mk?.type === 'rescheduled') return 'reagendada';
    if (done >= m.triggers.length) return 'concluida';
    if (done > 0) return day < today ? 'parcial' : 'parcial';
    return day < today ? 'perdida' : day === today ? 'pendente' : 'planejada';
  }
  const c = completionOf(state, m.id, day);
  if (c) return c.type === 'small' ? 'menor' : 'concluida';
  if (mk?.type === 'rescheduled') return 'reagendada';
  if (!isScheduled(state, m, day)) return null;
  if (marks._free || mk?.type === 'free') return 'livre';
  if (day < today) return 'perdida';
  if (day === today) return 'pendente';
  return 'planejada';
}

export const STATUS_LABEL = {
  concluida: 'Concluída', menor: 'Versão menor', livre: 'Dia livre', reagendada: 'Reagendada',
  pendente: 'Pendente', perdida: 'Não feita', planejada: 'Planejada', parcial: 'Em andamento',
};

// Sequência: conta ocorrências agendadas cumpridas em sequência. Dias livres,
// de descanso, reagendados ou sem missão não quebram. Hoje pendente também não.
export function streak(state, m, today = dayKey()) {
  let n = 0;
  for (let i = 0; i < 400; i++) {
    const d = addDays(today, -i);
    if (d < m.createdDay) break;
    const s = dayStatus(state, m, d, today);
    if (s === 'concluida' || s === 'menor' || (s === 'parcial' && d < today) ) { n++; continue; }
    if (s === 'parcial' && d === today) { n++; continue; }
    if (s === null || s === 'livre' || s === 'reagendada' || s === 'pendente' || s === 'planejada') continue;
    break; // perdida
  }
  return n;
}

// ---------------------------------------------------------------- registros

function attrXP(state, attr) {
  let s = 0;
  for (const l of state.logs) if (l.attr === attr) s += l.xp || 0;
  return s;
}
function totalXP(state) {
  let s = 0;
  for (const l of state.logs) s += l.xp || 0;
  return s;
}

// Redistribui XP de um grupo com teto diário (ex.: primeira escolha do dia).
function rebalance(state, day, group) {
  const ls = state.logs
    .filter((l) => l.day === day && l.rule && l.rule.group === group)
    .sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  ls.forEach((l, i) => { l.xp = i < l.rule.cap ? l.rule.xp : 0; });
}

function rebalanceAll(state) {
  const seen = new Set();
  for (const l of state.logs) {
    if (!l.rule) continue;
    const k = l.day + '|' + l.rule.group;
    if (seen.has(k)) continue;
    seen.add(k);
    rebalance(state, l.day, l.rule.group);
  }
}

function snapshot(state) {
  const t = totals(state);
  return { total: t.total, byAttr: t.byAttr };
}

function gainsBetween(before, after) {
  const g = [];
  const keys = new Set([...Object.keys(before.byAttr), ...Object.keys(after.byAttr)]);
  for (const k of keys) {
    const a = before.byAttr[k] || 0, b = after.byAttr[k] || 0;
    if (a !== b) g.push({ attr: k, before: a, after: b });
  }
  return { attrs: g, total: { before: before.total, after: after.total } };
}

/**
 * Registra uma ação. opts: { missionId, day, now, variant:'small', triggerIndex,
 * timerId, meta, free:{name, attr} }
 * Retorna { state, ok, dup, log, gains, reward }.
 */
export function logAction(state0, opts) {
  const now = opts.now ?? Date.now();
  const day = opts.day || dayKey(new Date(now));
  const state = clone(state0);
  const before = snapshot(state);
  let log;

  if (opts.free) {
    // Conquista livre: algo bom e inesperado, sem missão.
    if (state.logs.some((l) => l.type === 'free' && now - l.ts < RAPID_TAP_MS && l.ts <= now)) return { state: state0, ok: false, dup: 'rapid' };
    log = {
      id: uid('l'), day, ts: now, name: opts.free.name || 'Boa escolha', attr: normalizeAttr(opts.free.attr),
      xp: 0, type: 'free', missionId: null, rule: { group: 'livre', xp: 5, cap: 3 }, meta: opts.meta || undefined,
    };
    state.logs.push(log);
    rebalance(state, day, 'livre');
  } else {
    const m = findMission(state, opts.missionId);
    if (!m) return { state: state0, ok: false, dup: 'missing' };
    // Toque duplo: mesmo botão em menos de 1,5 s é ignorado.
    if (!opts.timerId && opts.triggerIndex == null && state.logs.some((l) => l.missionId === m.id && l.day === day && Math.abs(now - l.ts) < RAPID_TAP_MS)) {
      return { state: state0, ok: false, dup: 'rapid' };
    }
    const base = { day, ts: now, name: m.name, attr: m.attr, missionId: m.id, meta: opts.meta || undefined };
    if (m.sensitive && m.sensitive !== 'impulso') base.sensitive = m.sensitive;

    if (m.focusTimer) {
      if (!opts.timerId) return { state: state0, ok: false, dup: 'needs-timer' };
      const id = `f:${opts.timerId}`;
      if (state.logs.some((l) => l.id === id)) return { state: state0, ok: false, dup: 'id' };
      log = { ...base, id, type: 'focus', xp: 0, rule: m.rule || { group: 'foco', xp: m.xp, cap: 4 } };
      state.logs.push(log);
      rebalance(state, day, log.rule.group);
    } else if (m.kind === 'habit' && m.triggers?.length) {
      let idx = opts.triggerIndex;
      const sched = isScheduled(state, m, day);
      if (idx == null) idx = m.triggers.findIndex((_, i) => !triggerDone(state, m.id, day, i));
      if (idx >= 0 && idx < m.triggers.length && (sched || opts.triggerIndex != null)) {
        const id = `t:${m.id}:${day}:${idx}`;
        if (state.logs.some((l) => l.id === id)) return { state: state0, ok: false, dup: 'id' };
        log = { ...base, id, type: 'trigger', trigger: m.triggers[idx], xp: m.xp };
      } else {
        // Registro adicional: fica no histórico, sem XP (não incentiva excesso).
        log = { ...base, id: uid('l'), type: 'extra', xp: 0 };
      }
      state.logs.push(log);
    } else if (m.kind === 'habit') {
      log = { ...base, id: uid('l'), type: 'habit', xp: 0, rule: m.rule || { group: 'h:' + m.id, xp: m.xp, cap: 1 } };
      state.logs.push(log);
      rebalance(state, day, log.rule.group);
    } else {
      const id = m.kind === 'once' ? `c:${m.id}` : `c:${m.id}:${day}`;
      // Mesma chave para versão completa e menor: são exclusivas no dia.
      if (state.logs.some((l) => l.id === id)) return { state: state0, ok: false, dup: 'id' };
      const small = opts.variant === 'small' && m.small;
      log = {
        ...base, id, type: small ? 'small' : 'complete',
        name: small ? m.small.name : m.name, xp: small ? clampXP(m.small.xp) : m.xp,
      };
      if (!isScheduled(state, m, day) && m.kind === 'scheduled') log.bonus = true;
      state.logs.push(log);
    }
  }

  const reward = reconcileChallenges(state, day);
  const after = snapshot(state);
  const finalLog = state.logs.find((l) => l.id === log.id);
  return { state, ok: true, log: finalLog, gains: gainsBetween(before, after), reward };
}

export function undoLog(state0, id, today = dayKey()) {
  const state = clone(state0);
  const i = state.logs.findIndex((l) => l.id === id);
  if (i < 0) return { state: state0, ok: false };
  const before = snapshot(state);
  const [log] = state.logs.splice(i, 1);
  if (log.rule) rebalance(state, log.day, log.rule.group);
  const reward = reconcileChallenges(state, log.type === 'challenge' ? today : log.day);
  const after = snapshot(state);
  return { state, ok: true, log, gains: gainsBetween(before, after), reward };
}

export function updateLogMeta(state0, id, meta) {
  const state = clone(state0);
  const l = state.logs.find((x) => x.id === id);
  if (l) l.meta = { ...(l.meta || {}), ...meta };
  return state;
}

// ---------------------------------------------------------------- marcações do dia

export function setFreeDay(state0, day, on = true) {
  const state = clone(state0);
  state.dayMarks[day] = { ...(state.dayMarks[day] || {}) };
  if (on) state.dayMarks[day]._free = true; else delete state.dayMarks[day]._free;
  return state;
}

export function markMissionFree(state0, mid, day) {
  const state = clone(state0);
  state.dayMarks[day] = { ...(state.dayMarks[day] || {}), [mid]: { type: 'free' } };
  return state;
}

export function reschedule(state0, mid, from, to) {
  const state = clone(state0);
  if (to <= from) return state0;
  state.dayMarks[from] = { ...(state.dayMarks[from] || {}), [mid]: { type: 'rescheduled', to } };
  state.dayMarks[to] = { ...(state.dayMarks[to] || {}), [mid]: { type: 'moved-in', from } };
  return state;
}

export function clearMark(state0, mid, day) {
  const state = clone(state0);
  const mk = state.dayMarks[day]?.[mid];
  if (!mk) return state0;
  delete state.dayMarks[day][mid];
  if (mk.type === 'rescheduled' && state.dayMarks[mk.to]) delete state.dayMarks[mk.to][mid];
  if (mk.type === 'moved-in' && state.dayMarks[mk.from]) delete state.dayMarks[mk.from][mid];
  return state;
}

export function setBusy(state0, day, on) {
  const state = clone(state0);
  state.dayMarks[day] = { ...(state.dayMarks[day] || {}) };
  if (on) state.dayMarks[day]._busy = true; else delete state.dayMarks[day]._busy;
  return state;
}
export const isBusy = (state, day) => !!state.dayMarks[day]?._busy;
export const isFree = (state, day) => !!state.dayMarks[day]?._free;

// Próximo dia (até 7) em que a missão ainda não está marcada.
export function rescheduleOptions(state, m, from) {
  const out = [];
  for (let i = 1; i <= 7 && out.length < 4; i++) {
    const d = addDays(from, i);
    if (completionOf(state, m.id, d)) continue;
    if (isScheduled(state, m, d)) continue;
    out.push(d);
  }
  return out;
}

// ---------------------------------------------------------------- agenda de hoje

export function agenda(state, day, today = dayKey()) {
  const items = [];
  for (const m of state.missions) {
    if (m.status !== 'active') continue;
    if (m.kind === 'once') {
      if (onceDone(state, m)) {
        const l = state.logs.find((x) => x.missionId === m.id && x.type === 'complete');
        if (l.day === day) items.push({ m, status: 'concluida' });
        continue;
      }
      if (!m.date || m.date <= day) items.push({ m, status: m.date && m.date < day ? 'pendente' : 'pendente', once: true });
      continue;
    }
    const s = dayStatus(state, m, day, today);
    if (s) items.push({ m, status: s });
  }
  return items.sort((a, b) => (b.m.score || 0) - (a.m.score || 0));
}

const PERIOD_ORDER = { manha: 0, tarde: 1, noite: 2, qualquer: 1 };

function minutesOf(time) {
  if (!time) return null;
  const [h, mi] = time.split(':').map(Number);
  return h * 60 + mi;
}

export function missionTime(m, day) {
  const wd = weekday(day);
  if ((wd === 0 || wd === 6) && m.weekendTime) return m.weekendTime;
  return m.time;
}

// Próxima ação recomendada: combina prioridade, período atual, horário e dia corrido.
export function nextAction(state, now = new Date()) {
  const day = dayKey(now);
  if (isFree(state, day)) return null;
  const cur = periodOf(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const busy = isBusy(state, day);
  const pr = state.profile?.priorities || [];
  const cands = [];
  for (const it of agenda(state, day, day)) {
    const { m, status } = it;
    if (!(status === 'pendente' || status === 'parcial')) continue;
    let s = m.score || 0;
    const rank = pr.indexOf(m.area);
    if (rank >= 0) s += 30 - rank * 8;
    if (m.period === cur) s += 25;
    else if (m.period !== 'qualquer' && PERIOD_ORDER[m.period] < PERIOD_ORDER[cur]) s += PERIOD_ORDER[cur] - PERIOD_ORDER[m.period] === 1 ? 10 : -15; // atrasada
    else if (m.period !== 'qualquer') s -= 20; // ainda não é a hora
    const t = minutesOf(missionTime(m, day));
    if (t != null) {
      const d = nowMin - t;
      if (d >= -45 && d <= 90) s += 80; else if (d < -45) s -= 40;
    }
    if (busy && m.small) s += 5;
    let trig = null;
    if (m.triggers?.length) {
      trig = m.triggers.findIndex((_, i) => !triggerDone(state, m.id, day, i));
    }
    cands.push({ m, score: s, trigger: trig, small: busy && !!m.small });
  }
  cands.sort((a, b) => b.score - a.score);
  return cands[0] || null;
}

// ---------------------------------------------------------------- semanas, revisão e adaptação

export function weekDays(ws) {
  return Array.from({ length: 7 }, (_, i) => addDays(ws, i));
}

// Quantas ocorrências planejadas e cumpridas em uma semana (até "today").
export function weekStats(state, m, ws, today = dayKey()) {
  let planned = 0, done = 0, extra = 0, free = 0, moved = 0;
  for (const d of weekDays(ws)) {
    if (d > today) break;
    if (m.triggers?.length) {
      const st = dayStatus(state, m, d, today);
      if (!st || st === 'livre' || st === 'reagendada') { if (st === 'livre') free++; if (st === 'reagendada') moved++; continue; }
      if (d === today && st !== 'concluida') { // hoje conta só o que já foi feito
        done += m.triggers.filter((_, i) => triggerDone(state, m.id, d, i)).length;
        planned += m.triggers.filter((_, i) => triggerDone(state, m.id, d, i)).length;
        continue;
      }
      planned += m.triggers.length;
      done += m.triggers.filter((_, i) => triggerDone(state, m.id, d, i)).length;
      extra += state.logs.filter((l) => l.missionId === m.id && l.day === d && l.type === 'extra').length;
      continue;
    }
    const st = dayStatus(state, m, d, today);
    if (st === 'livre') { free++; continue; }
    if (st === 'reagendada') { moved++; continue; }
    const sched = isScheduled(state, m, d);
    if (st === 'concluida' || st === 'menor') {
      if (sched) { planned++; done++; } else extra++;
    } else if (st === 'perdida') planned++;
    else if (st === 'pendente' && d === today) { /* ainda dá tempo */ }
  }
  return { planned, done, extra, free, moved };
}

function lastEffort(state, m, ws) {
  const days = new Set(weekDays(ws));
  const ls = state.logs.filter((l) => l.missionId === m.id && days.has(l.day) && l.meta?.effort).sort((a, b) => b.ts - a.ts);
  return m.reviews?.[ws]?.effort || ls[0]?.meta.effort || null;
}

// Rótulo de dificuldade: separado do nível (que é só XP acumulado).
export function difficulty(state, m, today = dayKey()) {
  const ws = weekStart(today);
  const prev = addDays(ws, -7);
  const a = weekStats(state, m, prev, today);
  const eff = lastEffort(state, m, prev) || lastEffort(state, m, ws);
  const rate = a.planned ? a.done / a.planned : null;
  const target = m.triggers?.length ? `${m.triggers.length}×/dia` : m.kind === 'scheduled' ? `${m.days.length}×/semana` : null;
  let label = 'Em calibração';
  if (eff === 'puxado' || (rate != null && rate < 0.5)) label = 'Desafiadora';
  else if (eff === 'tranquilo' && rate != null && rate >= 1) label = 'Leve';
  else if (rate != null) label = 'Moderada';
  return { label, target, rate, effort: eff };
}

/**
 * Revisão semanal: olha a semana anterior e propõe ajuste — nunca aplica sozinho.
 * Retorna null ou { m, ws, stats, effort, kind: 'ask'|'increase'|'adjust'|'keep', to }
 */
export function reviewFor(state, m, today = dayKey()) {
  if (m.status !== 'active' || m.kind !== 'scheduled' || m.adaptive === 'none') return null;
  const ws = addDays(weekStart(today), -7);
  if (m.createdDay > addDays(ws, 6)) return null; // ainda não viveu uma semana
  if (m.reviews?.[ws]?.decision) return null;
  const stats = weekStats(state, m, ws, today);
  if (!stats.planned && !stats.extra) return null;
  const effort = lastEffort(state, m, ws);
  const met = stats.done >= stats.planned && stats.planned > 0;
  if (met) {
    if (!effort) return { m, ws, stats, effort, kind: 'ask' };
    const prevWs = addDays(ws, -7);
    const prevStats = weekStats(state, m, prevWs, today);
    const regular = m.createdDay > addDays(prevWs, 6) || prevStats.planned === 0 || prevStats.done >= prevStats.planned;
    if (effort === 'tranquilo' && regular && m.adaptive === 'up' && m.days.length < 7) {
      return { m, ws, stats, effort, kind: 'increase', to: m.days.length + 1 };
    }
    return { m, ws, stats, effort, kind: 'keep' };
  }
  if (stats.done < stats.planned) return { m, ws, stats, effort, kind: 'adjust' };
  return null;
}

export function pendingReviews(state, today = dayKey()) {
  return state.missions.map((m) => reviewFor(state, m, today)).filter(Boolean);
}

// Sugere um dia a mais, espaçado dos já escolhidos e dentro dos dias que funcionam.
export function suggestExtraDay(m, profile) {
  const allowed = profile?.workDays?.length ? profile.workDays : [0, 1, 2, 3, 4, 5, 6];
  const cand = allowed.filter((d) => !m.days.includes(d));
  if (!cand.length) return [0, 1, 2, 3, 4, 5, 6].find((d) => !m.days.includes(d));
  const order = (d) => (d + 6) % 7;
  let best = cand[0], bestGap = -1;
  for (const c of cand) {
    const gap = Math.min(...m.days.map((d) => Math.min(Math.abs(order(c) - order(d)), 7 - Math.abs(order(c) - order(d)))), 7);
    if (gap > bestGap) { best = c; bestGap = gap; }
  }
  return best;
}

export function applyReview(state0, mid, ws, decision, extra = {}) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (!m) return state0;
  m.reviews = { ...(m.reviews || {}), [ws]: { ...(m.reviews?.[ws] || {}), ...extra, decision, at: Date.now() } };
  if (decision === 'increase') {
    const d = extra.day ?? suggestExtraDay(m, state.profile);
    if (d != null && !m.days.includes(d)) m.days.push(d);
  } else if (decision === 'reduce' && m.days.length > 1) {
    const d = extra.day ?? m.days[m.days.length - 1];
    m.days = m.days.filter((x) => x !== d);
  } else if (decision === 'swap-day' && extra.from != null && extra.to != null) {
    m.days = m.days.map((x) => (x === extra.from ? extra.to : x));
  } else if (decision === 'trigger' && extra.trigger) {
    m.criterion = extra.trigger;
    m.desc = extra.trigger;
  }
  return state;
}

export function setReviewEffort(state0, mid, ws, effort) {
  const state = clone(state0);
  const m = findMission(state, mid);
  if (m) m.reviews = { ...(m.reviews || {}), [ws]: { ...(m.reviews?.[ws] || {}), effort } };
  return state;
}

// ---------------------------------------------------------------- desafio semanal

export const CHALLENGE_TYPES = {
  dupla: { name: 'Dupla constante', icon: 'link' },
  variedade: { name: 'Variedade', icon: 'compass' },
  retomada: { name: 'Retomada', icon: 'phoenix' },
};

export function challengeText(state, c) {
  const a = findMission(state, c.a)?.name || '—';
  const b = findMission(state, c.b)?.name || '—';
  if (c.type === 'dupla') return `Fazer “${a}” e “${b}” no mesmo dia, em ${c.n} dias desta semana.`;
  if (c.type === 'variedade') return `Registrar “${a}” em ${c.n} dias e “${b}” em ${c.n} dias desta semana.`;
  return `Retomar ${c.n} vezes: voltar a “${a}” ou “${b}” no dia seguinte a uma falha ou depois de 2+ dias sem registro.`;
}

function doneDays(state, mid, days) {
  const s = new Set();
  for (const l of state.logs) if (l.missionId === mid && days.has(l.day) && (l.xp > 0 || l.type !== 'extra')) s.add(l.day);
  return s;
}

export function challengeProgress(state, c, ws) {
  const days = weekDays(ws);
  const set = new Set(days);
  const A = doneDays(state, c.a, set), B = doneDays(state, c.b, set);
  if (c.type === 'dupla') {
    const both = days.filter((d) => A.has(d) && B.has(d)).length;
    return { value: Math.min(both, c.n), goal: c.n, done: both >= c.n, parts: [{ label: 'dias com as duas', v: both, n: c.n }] };
  }
  if (c.type === 'variedade') {
    const v = Math.min(A.size, c.n) + Math.min(B.size, c.n);
    return { value: v, goal: c.n * 2, done: A.size >= c.n && B.size >= c.n, parts: [{ label: 'A', v: A.size, n: c.n }, { label: 'B', v: B.size, n: c.n }] };
  }
  // retomada
  let rec = 0;
  for (const mid of [c.a, c.b]) {
    const m = findMission(state, mid);
    if (!m) continue;
    const all = [...new Set(state.logs.filter((l) => l.missionId === mid).map((l) => l.day))].sort();
    for (const d of days) {
      if (!all.includes(d)) continue;
      const y = addDays(d, -1);
      const missedY = dayStatus(state, m, y, addDays(d, 0)) === 'perdida';
      const prev = all.filter((x) => x < d).pop();
      const gap = prev ? diffDays(prev, d) : 99;
      if (missedY || gap >= 3) rec++;
    }
  }
  return { value: Math.min(rec, c.n), goal: c.n, done: rec >= c.n, parts: [{ label: 'retomadas', v: rec, n: c.n }] };
}

// Garante que a recompensa do desafio exista só enquanto ele estiver cumprido.
function reconcileChallenges(state, day) {
  const ws = weekStart(day);
  const c = state.challenges?.[ws];
  if (!c) return null;
  const id = `ch:${ws}`;
  const has = state.logs.some((l) => l.id === id);
  const p = challengeProgress(state, c, ws);
  if (p.done && !has) {
    const log = { id, day, ts: Date.now(), name: `Desafio: ${CHALLENGE_TYPES[c.type].name}`, attr: c.attr || 'disciplina', xp: c.xp || CHALLENGE_XP, type: 'challenge', missionId: null };
    state.logs.push(log);
    return { granted: log };
  }
  if (!p.done && has) {
    state.logs = state.logs.filter((l) => l.id !== id);
    return { revoked: id };
  }
  return null;
}

export function setChallenge(state0, ws, c) {
  const state = clone(state0);
  state.challenges = { ...(state.challenges || {}) };
  if (c) state.challenges[ws] = { type: c.type, a: c.a, b: c.b, n: c.n, attr: c.attr || 'disciplina', xp: CHALLENGE_XP, createdTs: Date.now() };
  else { delete state.challenges[ws]; state.logs = state.logs.filter((l) => l.id !== `ch:${ws}`); }
  reconcileChallenges(state, ws);
  return state;
}

export function suggestChallenge(state, today = dayKey()) {
  const act = state.missions.filter((m) => m.status === 'active' && m.kind !== 'once' && !m.sensitive && !m.focusTimer);
  if (act.length < 2) {
    const foco = state.missions.find((m) => m.status === 'active' && m.focusTimer);
    if (act.length === 1 && foco) act.push(foco); else return null;
  }
  const prev = addDays(weekStart(today), -7);
  const rated = act.map((m) => ({ m, s: weekStats(state, m, prev, today) }));
  const missed = rated.filter((r) => r.s.planned > r.s.done);
  if (missed.length >= 1) {
    const [a, b] = [missed[0], rated.find((r) => r.m.id !== missed[0].m.id)];
    return { type: 'retomada', a: a.m.id, b: b.m.id, n: 2, attr: 'disciplina' };
  }
  const sorted = [...act].sort((x, y) => (y.score || 0) - (x.score || 0));
  const [a, b] = sorted;
  const common = a.days.filter((d) => b.days.includes(d)).length;
  if (common >= 3 || a.kind === 'habit' || b.kind === 'habit') return { type: 'dupla', a: a.id, b: b.id, n: 3, attr: 'disciplina' };
  return { type: 'variedade', a: a.id, b: b.id, n: 2, attr: 'disciplina' };
}

// ---------------------------------------------------------------- resumos

export function weekSummary(state, ws, today = dayKey(), opt = {}) {
  const hide = opt.hideSensitive ?? state.settings?.hideSensitive;
  const days = new Set(weekDays(ws));
  const logs = state.logs.filter((l) => days.has(l.day));
  const lines = [];
  for (const m of state.missions) {
    if (m.status === 'archived' && !logs.some((l) => l.missionId === m.id)) continue;
    if (m.sensitive && m.sensitive !== 'impulso') continue;
    if (m.triggers?.length) {
      const s = weekStats(state, m, ws, today);
      if (s.planned || s.done) {
        const label = m.area === 'hidratacao' ? 'pausas de hidratação planejadas' : `momentos planejados de “${m.name}”`;
        lines.push({ mid: m.id, text: `Você cumpriu ${s.done} de ${s.planned} ${label}.` + (s.extra ? ` Mais ${s.extra} registro${s.extra > 1 ? 's' : ''} extra.` : ''), done: s.done, planned: s.planned });
      }
    } else if (m.kind === 'scheduled') {
      const s = weekStats(state, m, ws, today);
      if (s.planned || s.extra) {
        let t = `${m.name}: ${s.done} de ${s.planned} planejada${s.planned === 1 ? '' : 's'}`;
        if (s.extra) t += `, +${s.extra} fora do plano`;
        if (s.moved) t += `, ${s.moved} reagendada${s.moved > 1 ? 's' : ''}`;
        if (s.free) t += `, ${s.free} em dia livre`;
        lines.push({ mid: m.id, text: t + '.', done: s.done, planned: s.planned });
      }
    } else if (m.focusTimer) {
      const f = logs.filter((l) => l.missionId === m.id);
      if (f.length) {
        const min = f.reduce((a, l) => a + (l.meta?.minutes || 0), 0);
        lines.push({ mid: m.id, text: `${f.length} bloco${f.length > 1 ? 's' : ''} de foco concluído${f.length > 1 ? 's' : ''} (${min} min).` });
      }
    } else if (m.kind === 'habit') {
      const f = logs.filter((l) => l.missionId === m.id);
      if (f.length) lines.push({ mid: m.id, text: `${m.name}: ${f.length} registro${f.length > 1 ? 's' : ''}.` });
    }
  }
  const imp = logs.filter((l) => l.sensitive || findMission(state, l.missionId)?.sensitive === 'impulso');
  if (imp.length) {
    if (hide) lines.push({ text: `${imp.length} escolha${imp.length > 1 ? 's' : ''} de disciplina registrada${imp.length > 1 ? 's' : ''}.`, sensitive: true });
    else {
      const c = imp.filter((l) => l.sensitive === 'cigarro').length, a = imp.filter((l) => l.sensitive === 'alcool').length, o = imp.length - c - a;
      const parts = [c && `${c} sem fumar`, a && `${a} sem beber`, o && `${o} outro${o > 1 ? 's' : ''} impulso${o > 1 ? 's' : ''}`].filter(Boolean);
      lines.push({ text: `Você segurou a vontade ${imp.length} vez${imp.length > 1 ? 'es' : ''} (${parts.join(', ')}).`, sensitive: true });
    }
  }
  const freeDays = [...days].filter((d) => state.dayMarks[d]?._free).length;
  if (freeDays) lines.push({ text: `${freeDays} dia${freeDays > 1 ? 's' : ''} livre${freeDays > 1 ? 's' : ''} — sequências preservadas.` });
  const xpBy = {};
  let xp = 0;
  for (const l of logs) { xp += l.xp || 0; xpBy[l.attr] = (xpBy[l.attr] || 0) + (l.xp || 0); }
  return { lines, xp, xpBy, count: logs.length };
}

// Visão da Ficha: o que funcionou nas últimas 4 semanas.
export function insights(state, today = dayKey()) {
  const from = addDays(today, -27);
  const prevFrom = addDays(today, -55);
  const working = [], struggling = [];
  for (const m of state.missions) {
    if (m.status !== 'active' || m.kind === 'once') continue;
    if (!(m.kind === 'scheduled' || m.triggers?.length)) continue;
    let planned = 0, done = 0;
    for (let i = 0; i < 28; i++) {
      const d = addDays(from, i);
      if (d > today) break;
      const s = dayStatus(state, m, d, today);
      if (s === 'concluida' || s === 'menor' || s === 'parcial') { planned++; done++; }
      else if (s === 'perdida') planned++;
    }
    if (planned >= 3) {
      const rate = done / planned;
      const item = { m, planned, done, rate, streak: streak(state, m, today) };
      if (rate >= 0.7) working.push(item); else if (rate < 0.5) struggling.push(item);
    }
  }
  const evo = {};
  for (const l of state.logs) {
    if (l.day >= from && l.day <= today) (evo[l.attr] ||= { now: 0, before: 0 }).now += l.xp || 0;
    else if (l.day >= prevFrom && l.day < from) (evo[l.attr] ||= { now: 0, before: 0 }).before += l.xp || 0;
  }
  working.sort((a, b) => b.rate - a.rate);
  return { working, struggling, evo };
}

// ---------------------------------------------------------------- plano personalizado

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const byWeekOrder = (a, b) => ((a + 6) % 7) - ((b + 6) % 7);

function spreadDays(cands, n) {
  const s = [...cands].sort(byWeekOrder);
  if (n >= s.length) return s;
  if (n <= 0) return [];
  const out = [];
  const step = s.length / n;
  for (let i = 0; i < n; i++) out.push(s[Math.min(s.length - 1, Math.floor(i * step + step / 2))]);
  return [...new Set(out)];
}

export function areaScore(p, a) {
  const pr = p.priorities || [];
  const r = pr.indexOf(a);
  let s = r >= 0 ? 100 - r * 20 : 0;
  if (p.hard?.includes(a)) s += 25;
  if (p.easy?.includes(a) && !p.hard?.includes(a)) s -= 20;
  return s;
}

export function defaultWaterTriggers(p) {
  const per = p.periods?.length ? p.periods : ['manha', 'tarde'];
  const t = [];
  if (per.includes('manha')) t.push('Na primeira pausa do expediente');
  if (per.includes('tarde')) t.push('Ao voltar do almoço');
  if (per.includes('noite') || !t.length) t.push('Ao chegar em casa');
  return t;
}

// Catálogo: cada área tem variações (a primeira é a sugestão padrão).
export function catalog(p) {
  const days = p.workDays?.length ? [...p.workDays] : [1, 2, 3, 4, 5];
  const weekdays = days.filter((d) => d >= 1 && d <= 5);
  const per = p.periods?.length ? p.periods : ['manha'];
  const mainPer = per[0];
  const tr = p.training || {};
  const trainDays = tr.perWeek > 0 ? (tr.days?.length ? tr.days : spreadDays(ALL_DAYS, tr.perWeek)) : [];
  const restDays = days.filter((d) => !trainDays.includes(d));
  const exp = tr.level || 'experiente';
  const isPri = (a) => (p.priorities || []).includes(a);
  const hard = (a) => p.hard?.includes(a);
  const why = (a, extra = '') => {
    const bits = [];
    const r = (p.priorities || []).indexOf(a);
    if (r >= 0) bits.push(`você escolheu ${AREAS[a].label.toLowerCase()} como prioridade ${r + 1}`);
    if (hard(a)) bits.push('disse que é difícil de manter');
    if (p.easy?.includes(a)) bits.push('disse que já faz com facilidade');
    const s = bits.length ? bits.join(' e ') : 'complementa seu plano';
    return (s.charAt(0).toUpperCase() + s.slice(1)) + (extra ? `. ${extra}` : '.');
  };
  const focusMin = p.timeNormal >= 30 ? 15 : p.timeNormal >= 15 ? 10 : 5;
  const evening = per.includes('noite');
  const wTriggers = p.waterTriggers?.length ? p.waterTriggers : defaultWaterTriggers(p).slice(0, isPri('hidratacao') && (p.priorities[0] === 'hidratacao' || hard('hidratacao')) ? 2 : 1);
  const saladDays = p.saladDays?.length ? p.saladDays : spreadDays(weekdays.length >= 2 ? weekdays : days, 2);

  return {
    hidratacao: [
      () => ({ template: 'agua', area: 'hidratacao', kind: 'habit', name: 'Água na rotina', icon: 'drop', attr: 'vitalidade', xp: 5,
        triggers: wTriggers, days, quick: true, period: mainPer,
        desc: `Gatilho: ${wTriggers.join(' · ')}.`, criterion: 'Beber um copo de água no momento combinado. Um toque registra.',
        reason: why('hidratacao', 'Um gatilho fixo resolve o “esqueço de beber”, sem meta de volume.') }),
      () => ({ template: 'agua-garrafa', area: 'hidratacao', kind: 'scheduled', name: 'Garrafa cheia na mesa', icon: 'drop', attr: 'vitalidade', xp: 5,
        days: weekdays.length ? weekdays : days, period: 'manha', criterion: 'Encher a garrafa e deixá-la à vista ao começar o dia.',
        reason: why('hidratacao', 'Deixa a água visível em vez de depender de lembrar.') }),
    ],
    alimentacao: [
      () => ({ template: 'salada', area: 'alimentacao', kind: 'scheduled', name: 'Salada no almoço', icon: 'leaf', attr: 'vitalidade', xp: 10,
        days: saladDays, period: 'tarde', adaptive: 'up', quick: true,
        criterion: 'Incluir salada no prato do almoço. Um toque registra.',
        desc: `Começando com ${saladDays.length} almoços por semana (${fmtDays(saladDays)}).`,
        reason: why('alimentacao', 'Começa pequeno; o app propõe subir só se ficar tranquilo.') }),
      () => ({ template: 'proteina-cafe', area: 'alimentacao', kind: 'scheduled', name: 'Proteína no café da manhã', icon: 'leaf', attr: 'vitalidade', xp: 10,
        days: spreadDays(days, 3), period: 'manha', adaptive: 'up', criterion: 'Ovos, iogurte ou outra fonte de proteína no café.',
        reason: why('alimentacao') }),
      () => ({ template: 'fruta', area: 'alimentacao', kind: 'scheduled', name: 'Fruta no lanche da tarde', icon: 'leaf', attr: 'vitalidade', xp: 10,
        days: spreadDays(days, 3), period: 'tarde', adaptive: 'up', criterion: 'Trocar o lanche por uma fruta.', reason: why('alimentacao') }),
    ],
    treino: tr.perWeek > 0 ? [
      () => ({ template: 'treino', area: 'treino', kind: 'scheduled', name: 'Sessão de treino', icon: 'blade', attr: 'forca', xp: 20,
        days: trainDays, period: tr.period || mainPer, adaptive: 'adjust', quick: !isPri('treino'),
        small: { name: 'Sessão curta (só os exercícios principais)', xp: 10 },
        criterion: exp === 'iniciante' ? 'Fazer a sessão planejada, mesmo que leve.' : 'Registrar a sessão do seu plano atual (o app não prescreve carga).',
        desc: `${tr.perWeek}× por semana: ${fmtDays(trainDays)}. Os outros dias são descanso planejado.`,
        reason: why('treino', `Frequência confirmada por você: ${tr.perWeek}×/semana.`) }),
    ] : [
      () => ({ template: 'movimento', area: 'treino', kind: 'scheduled', name: 'Movimento de 15 min', icon: 'blade', attr: 'forca', xp: 10,
        days: spreadDays(days, 2), period: mainPer, adaptive: 'up', small: { name: 'Caminhada de 5 min', xp: 5 },
        criterion: 'Caminhada rápida ou treino curto de 15 min.', reason: why('treino', 'Hoje você não treina; começa com 2×/semana.') }),
    ],
    sono: [
      () => ({ template: 'sono', area: 'sono', kind: 'scheduled', name: `Desacelerar às ${p.windDown || '22:30'}`, icon: 'moon', attr: 'vitalidade', xp: 10,
        days: ALL_DAYS, period: 'noite', time: p.windDown || '22:30', weekendTime: p.weekendDifferent ? (p.windDownWeekend || null) : null,
        small: { name: 'Celular fora da cama', xp: 5 }, adaptive: 'adjust',
        criterion: 'No horário, baixar as luzes e largar as telas. Vale o início da rotina, não as horas dormidas.',
        reason: why('sono', 'Premia o que depende de você: começar a desacelerar.') }),
    ],
    recuperacao: [
      () => ({ template: 'recuperacao', area: 'recuperacao', kind: 'scheduled', name: 'Recuperação reservada', icon: 'flame', attr: 'vitalidade', xp: 8,
        days: (restDays.length ? restDays : days), period: evening ? 'noite' : mainPer, minutes: p.timeNormal >= 20 ? 10 : 5, adaptive: 'adjust',
        small: { name: '5 min de alongamento', xp: 4 },
        criterion: 'Reservar 10 min para mobilidade, alongamento ou caminhada leve.',
        reason: why('recuperacao', trainDays.length ? 'Fica nos dias sem treino para não competir com a sessão.' : '') }),
    ],
    foco: [
      () => ({ template: 'foco', area: 'foco', kind: 'habit', name: 'Bloco de foco', icon: 'hourglass', attr: 'foco', xp: 10, focusTimer: true,
        minutes: focusMin, quick: true, rule: { group: 'foco', xp: 10, cap: 4 }, period: mainPer,
        criterion: `Escolher uma tarefa e proteger ${focusMin} min. Concluir o bloco vale 10 XP.`,
        reason: why('foco', `Blocos de ${focusMin} min cabem nos ${p.timeNormal || 20} min de um dia normal.`) }),
    ],
    organizacao: [
      () => ({ template: 'organizacao', area: 'organizacao', kind: 'scheduled', name: evening ? 'Planejar amanhã (5 min)' : 'Planejar o dia (5 min)', icon: 'scroll', attr: 'disciplina', xp: 8,
        days: weekdays.length ? weekdays : days, period: evening ? 'noite' : 'manha', minutes: 5, adaptive: 'adjust',
        small: { name: 'Escolher só a tarefa nº 1', xp: 4 },
        criterion: 'Anotar as 3 tarefas mais importantes e a primeira ação de cada.', reason: why('organizacao') }),
    ],
    impulsos: [
      () => ({ template: 'impulso', area: 'impulsos', kind: 'habit', name: 'Segurei um impulso', icon: 'shield', attr: 'disciplina', xp: 15,
        sensitive: 'impulso', rule: { group: 'impulso', xp: 15, cap: 1 }, quick: true,
        criterion: 'Tive vontade e escolhi diferente. Um toque registra.', reason: why('impulsos', 'A primeira escolha do dia vale 15 XP; as outras ficam como conquista.') }),
    ],
  };
}

export function generatePlan(p, today = dayKey()) {
  const cat = catalog(p);
  const chosen = new Set(p.priorities || []);
  for (const a of p.hard || []) chosen.add(a);
  if (p.training?.perWeek > 0) chosen.add('treino');
  const missions = [];
  for (const a of chosen) {
    const variant = p.variants?.[a] || 0;
    const opts = cat[a];
    if (!opts) continue;
    const base = opts[variant % opts.length]();
    missions.push(makeMission({ ...base, id: `tpl-${base.template}`, score: areaScore(p, a), createdDay: today }));
  }
  // Rastreamentos privados (desligados por padrão).
  if (p.trackSmoke) missions.push(makeMission({ id: 'tpl-resist-cigarro', template: 'resist-cigarro', area: 'impulsos', kind: 'habit', name: 'Tive vontade e não fumei', icon: 'shield', attr: 'disciplina', xp: 15, sensitive: 'cigarro', rule: { group: 'impulso', xp: 15, cap: 1 }, quick: true, criterion: 'Um toque registra. Contexto é opcional.', reason: 'Você ativou o acompanhamento privado de cigarro.', score: areaScore(p, 'impulsos') + 5, createdDay: today }));
  if (p.trackAlcohol) missions.push(makeMission({ id: 'tpl-resist-alcool', template: 'resist-alcool', area: 'impulsos', kind: 'habit', name: 'Tive vontade e escolhi não beber', icon: 'shield', attr: 'disciplina', xp: 15, sensitive: 'alcool', rule: { group: 'impulso', xp: 15, cap: 1 }, quick: true, criterion: 'Um toque registra. Contexto é opcional.', reason: 'Você ativou o acompanhamento privado de álcool.', score: areaScore(p, 'impulsos') + 4, createdDay: today }));
  if ((p.trackSmoke || p.trackAlcohol) && !(p.priorities || []).includes('impulsos') && !p.hard?.includes('impulsos')) {
    // Os botões específicos já cobrem o grupo.
  } else if (p.trackSmoke || p.trackAlcohol) {
    const i = missions.findIndex((m) => m.template === 'impulso');
    if (i >= 0) missions.splice(i, 1);
  }

  // Recuperação nos dias sem treino quando o treino é frequente.
  if (p.training?.perWeek >= 3 && (chosen.has('recuperacao') || chosen.has('sono')) && !missions.some((m) => m.area === 'recuperacao')) {
    missions.push(makeMission({ ...cat.recuperacao[0](), id: 'tpl-recuperacao', score: areaScore(p, 'recuperacao') + 10, createdDay: today }));
  }

  // Orçamento de tempo de um dia normal: encolhe e depois remove o que não cabe.
  const budget = p.timeNormal || 20;
  const cost = () => missions.filter((m) => m.kind === 'scheduled' || m.focusTimer).reduce((s, m) => s + (m.minutes || 0), 0);
  for (const m of [...missions].sort((a, b) => a.score - b.score)) {
    if (cost() <= budget) break;
    if (m.minutes > 5) { m.minutes = 5; if (m.focusTimer) m.criterion = 'Escolher uma tarefa e proteger 5 min. Concluir o bloco vale 10 XP.'; }
  }
  for (const m of [...missions].sort((a, b) => a.score - b.score)) {
    if (cost() <= budget) break;
    if (m.minutes && m.score < 60) missions.splice(missions.indexOf(m), 1);
  }
  missions.sort((a, b) => b.score - a.score);
  return { missions, summary: planSummary(p, missions) };
}

function shortOf(m) {
  switch (m.template) {
    case 'agua': return `beber água ${m.triggers[0].toLowerCase().replace(/^na /, 'na ').replace(/^ao /, 'ao ')} (${fmtDays(m.days)})`;
    case 'salada': return `salada no almoço de ${fmtDays(m.days)}`;
    case 'sono': return `começar a desacelerar às ${m.time}`;
    case 'treino': return `registrar o treino de ${fmtDays(m.days)}`;
    case 'foco': return `um bloco de foco de ${m.minutes} min`;
    case 'recuperacao': return `${m.minutes} min de recuperação nos dias sem treino`;
    case 'organizacao': return m.name.toLowerCase();
    case 'impulso': return 'registrar cada impulso que você segurar';
    default: return m.name.toLowerCase();
  }
}

export function planSummary(p, missions) {
  const main = missions.filter((m) => !m.sensitive || m.template === 'impulso');
  const top = main.filter((m) => m.score >= 60 || (p.priorities || []).includes(m.area)).slice(0, 3);
  const maint = main.filter((m) => !top.includes(m) && p.easy?.includes(m.area));
  const list = top.map(shortOf);
  let s = list.length > 1 ? `Seu primeiro plano: ${list.slice(0, -1).join(', ')} e ${list[list.length - 1]}` : list.length ? `Seu primeiro plano: ${list[0]}` : 'Seu primeiro plano começa com registros rápidos';
  if (maint.length) s += `; ${maint.map((m) => AREAS[m.area]?.label.toLowerCase()).join(' e ')} segue como registro rápido, porque já é um ponto forte`;
  return s + '.';
}

// Aplica um plano novo preservando histórico: missões do plano anterior que
// saíram são arquivadas, e missões do mesmo modelo mantêm id e registros.
export function applyPlan(state0, plan, profile) {
  const state = clone(state0);
  state.profile = { ...profile, onboarded: true, updatedAt: Date.now() };
  const ids = new Set(plan.missions.map((m) => m.id));
  for (const m of state.missions) {
    if (m.id.startsWith('tpl-') && !ids.has(m.id) && m.status === 'active') m.status = 'archived';
  }
  for (const nm of plan.missions) {
    const old = state.missions.find((m) => m.id === nm.id);
    if (old) {
      // Ajustes aceitos nas revisões semanais (dias) são mantidos.
      const tuned = Object.values(old.reviews || {}).some((r) => r.decision && r.decision !== 'keep');
      Object.assign(old, { ...nm, createdDay: old.createdDay, reviews: old.reviews, status: 'active', ...(tuned ? { days: old.days } : {}) });
    }
    else state.missions.push(nm);
  }
  return state;
}

// ---------------------------------------------------------------- backup, validação e migração

const LOG_TYPES = new Set(['complete', 'small', 'trigger', 'extra', 'habit', 'focus', 'free', 'challenge', 'legacy']);

function cleanLog(l, warn) {
  if (!l || typeof l !== 'object') return null;
  if (!isDayKey(l.day)) { warn.push('Registro sem data válida ignorado.'); return null; }
  const xp = Number(l.xp);
  if (!Number.isFinite(xp) || xp < 0 || xp > 1000) { warn.push(`Registro com XP inválido ignorado (${l.name || l.id}).`); return null; }
  const out = {
    id: String(l.id), day: l.day, ts: Number(l.ts) || new Date(l.day + 'T12:00:00').getTime(),
    name: String(l.name || 'Registro').slice(0, 120), attr: normalizeAttr(l.attr), xp: Math.round(xp),
    type: LOG_TYPES.has(l.type) ? l.type : 'legacy', missionId: l.missionId ?? null,
  };
  for (const k of ['trigger', 'sensitive', 'bonus']) if (l[k] != null) out[k] = l[k];
  if (l.rule && typeof l.rule === 'object') out.rule = { group: String(l.rule.group), xp: Number(l.rule.xp) || 0, cap: Number(l.rule.cap) || 0 };
  if (l.meta && typeof l.meta === 'object') out.meta = l.meta;
  return out;
}

// Registros antigos sem id recebem um id determinístico (mesmo backup → mesmo id).
function legacyLogs(arr, warn, attrNames) {
  const count = {};
  const out = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object') continue;
    const day = raw.day || raw.date || raw.dia;
    const base = { day, name: raw.name || raw.nome || raw.title || 'Missão da Trilha', attr: raw.attr || raw.atributo || raw.attribute, xp: raw.xp ?? raw.XP ?? 0 };
    let id = raw.id != null ? `legacy:${raw.id}` : null;
    if (!id) {
      const sig = `${base.day}|${base.name}|${base.attr}|${base.xp}`;
      count[sig] = (count[sig] || 0) + 1;
      id = `legacy:${hash(sig)}:${count[sig]}`;
    }
    const k = normalizeAttr(base.attr);
    if (k.startsWith('x-') && base.attr) attrNames[k] = String(base.attr);
    const c = cleanLog({ ...base, id, type: 'legacy', missionId: raw.missionId ? `legacy-${raw.missionId}` : null, ts: raw.ts || raw.time || undefined }, warn);
    if (c) out.push(c);
  }
  return out;
}

function legacyMissions(arr, today) {
  return arr.filter((m) => m && typeof m === 'object' && (m.name || m.nome)).map((m, i) => makeMission({
    id: `legacy-${m.id ?? hash(String(m.name || m.nome) + i)}`,
    name: m.name || m.nome, attr: m.attr || m.atributo, xp: m.xp ?? 10,
    kind: 'scheduled', days: /seman|week/i.test(String(m.type || m.freq || m.tipo || '')) ? [1] : ALL_DAYS,
    status: 'paused', createdDay: today, icon: 'scroll',
    desc: 'Missão trazida da Trilha. Está pausada: retome se quiser.', legacy: m,
  }));
}

function legacyProfile(p) {
  if (!p || typeof p !== 'object') return null;
  const per = String(p.periodo || p.period || '').toLowerCase();
  const periods = ['manha', 'tarde', 'noite'].filter((k) => stripAccents(per).includes(k));
  const t = parseInt(p.tempo || p.time || p.minutes, 10);
  return { legacy: p, periods: periods.length ? periods : undefined, timeNormal: Number.isFinite(t) ? t : undefined };
}

/**
 * Aceita: backup do Crônica, estado v2 bruto ou estado antigo "trilha-v1".
 * Retorna { ok, state, kind, warnings, errors }.
 */
export function parseBackup(input, today = dayKey()) {
  let obj = input;
  const warnings = [], errors = [];
  if (typeof input === 'string') {
    try { obj = JSON.parse(input); } catch { return { ok: false, errors: ['O arquivo não é um JSON válido.'] }; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ok: false, errors: ['Formato não reconhecido.'] };
  const data = obj.app === 'cronica-backup' ? obj.data : obj;
  if (!data || typeof data !== 'object') return { ok: false, errors: ['Backup sem dados.'] };
  const st = emptyState();
  if (data.schema === SCHEMA && (data.app === 'cronica' || obj.app === 'cronica-backup')) {
    if (!Array.isArray(data.logs) || !Array.isArray(data.missions)) return { ok: false, errors: ['Backup do Crônica incompleto (faltam missões ou registros).'] };
    st.attrNames = data.attrNames || {};
    st.logs = data.logs.map((l) => cleanLog(l, warnings)).filter(Boolean);
    st.missions = data.missions.filter((m) => m && m.id).map((m) => makeMission(m));
    st.profile = data.profile && typeof data.profile === 'object' ? data.profile : null;
    st.dayMarks = data.dayMarks && typeof data.dayMarks === 'object' ? data.dayMarks : {};
    st.challenges = data.challenges && typeof data.challenges === 'object' ? data.challenges : {};
    st.settings = { ...st.settings, ...(data.settings || {}) };
    st.migration = data.migration || null;
    st.createdAt = data.createdAt || st.createdAt;
    return { ok: true, state: dedupeIds(st), kind: 'cronica', warnings };
  }
  if (Array.isArray(data.logs) || Array.isArray(data.missions)) {
    st.logs = legacyLogs(data.logs || [], warnings, st.attrNames);
    st.missions = legacyMissions(data.missions || [], today);
    const lp = legacyProfile(data.profile);
    if (lp) st.profile = { ...lp, onboarded: false };
    st.migration = { from: 'trilha-v1', at: Date.now(), logs: st.logs.length, missions: st.missions.length };
    return { ok: true, state: dedupeIds(st), kind: 'trilha', warnings };
  }
  errors.push('Não encontrei missões nem registros neste arquivo.');
  return { ok: false, errors };
}

function dedupeIds(st) {
  const seen = new Set();
  st.logs = st.logs.filter((l) => (seen.has(l.id) ? false : seen.add(l.id)));
  return st;
}

// Mescla sem duplicar: registros e missões entram só se o id for novo.
export function mergeState(cur0, inc, opts = {}) {
  const cur = clone(cur0);
  const ids = new Set(cur.logs.map((l) => l.id));
  let added = 0, skipped = 0;
  for (const l of inc.logs) {
    if (ids.has(l.id)) { skipped++; continue; }
    cur.logs.push(l); ids.add(l.id); added++;
  }
  const mids = new Set(cur.missions.map((m) => m.id));
  let mAdded = 0;
  for (const m of inc.missions) if (!mids.has(m.id)) { cur.missions.push(m); mAdded++; }
  for (const [d, mk] of Object.entries(inc.dayMarks || {})) cur.dayMarks[d] = { ...mk, ...(cur.dayMarks[d] || {}) };
  for (const [w, c] of Object.entries(inc.challenges || {})) if (!cur.challenges[w]) cur.challenges[w] = c;
  cur.attrNames = { ...(inc.attrNames || {}), ...(cur.attrNames || {}) };
  if (inc.profile && (!cur.profile || opts.replaceProfile)) cur.profile = inc.profile;
  else if (inc.profile && !cur.profile?.onboarded && inc.profile.onboarded) cur.profile = inc.profile;
  if (inc.migration && !cur.migration) cur.migration = inc.migration;
  rebalanceAll(cur);
  // Recompensas de desafio só para semanas cumpridas.
  for (const ws of Object.keys(cur.challenges)) reconcileChallenges(cur, ws);
  return { state: cur, added, skipped, missionsAdded: mAdded };
}

export function makeBackup(state) {
  return { app: 'cronica-backup', version: 2, exportedAt: new Date().toISOString(), data: { ...state, timer: null } };
}
