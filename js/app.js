// Interface do Crônica.
import * as E from './engine.js';
import {
  dayKey, addDays, weekStart, weekday, fmtDayLong, fmtDayShort, fmtTime, fmtDays,
  WD_SHORT, PERIOD_LABEL, esc, uid, clone,
} from './util.js';
import * as S from './store.js';
import * as A from './anim.js';

const VERSION = '2.1.2';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ic = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${esc(n)}"/></svg>`;
const gl = (attr, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#g-${E.ATTR_INFO[attr]?.glyph || 'outro'}"/></svg>`;
const today = () => dayKey(new Date());
const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DURATIONS = [10, 15, 20, 30, 45, 60, 75, 90];
const isExercise = (m) => !!m?.activity && E.ACTIVITIES[m.activity]?.group === 'exercicio';
const modKey = (m) => (m.area === 'treino' && m.id.startsWith('tpl-') && isExercise(m) ? m.activity : null);

let state;
let view = 'hoje';
let lastView = null;
let onb = null;
const ui = { histWeek: null, missionFilter: 'active', revealSensitive: false, showMore: false, justDone: null };
const tapGuard = {};

// ------------------------------------------------------------------ início

function boot() {
  const { state: st, fresh } = S.load();
  state = st;
  if (S.isDemo() && fresh) state = demoState();
  try { const d = sessionStorage.getItem('cronica-onb'); if (d) onb = JSON.parse(d); } catch {}
  if (onb && !onb.editing && state.profile?.onboarded) { onb = null; persistOnb(); }
  A.setReduce(state.settings?.motion === 'reduce');
  S.save(state);
  render();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkTimer(); render(); } });
  window.addEventListener('pageshow', () => checkTimer());
  window.addEventListener('storage', (e) => { if (e.key === S.KEY) { state = S.load().state; render(); } });
  checkTimer();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  S.requestPersistence();
}

function commit(next, opts = {}) {
  state = next;
  if (!S.save(state)) toastText('Não foi possível salvar neste aparelho. Exporte um backup.');
  if (opts.delay && !A.reduced()) setTimeout(render, opts.delay);
  else if (!opts.noRender) render();
}

function persistOnb() {
  try { onb ? sessionStorage.setItem('cronica-onb', JSON.stringify(onb)) : sessionStorage.removeItem('cronica-onb'); } catch {}
}

// ------------------------------------------------------------------ render

function render() {
  const app = $('#app');
  if (onb || !state.profile?.onboarded) {
    if (!onb) startOnboarding(state.profile);
    app.innerHTML = renderOnboarding();
    document.documentElement.style.setProperty('--dock', '0px');
    return;
  }
  const changed = lastView !== view;
  lastView = view;
  const y = window.scrollY;
  const body = { hoje: viewHoje, missoes: viewMissoes, ficha: viewFicha, historico: viewHistorico }[view]();
  const dock = view === 'hoje' ? renderDock() : '';
  document.documentElement.style.setProperty('--dock', dock ? '86px' : '0px');
  app.innerHTML = `<div class="shell ${changed ? 'enter' : ''}">${topbar()}${S.isDemo() ? `<div class="banner demo">${ic('book', 'sm')}<span class="grow">Demonstração com dados de exemplo, separados dos seus.</span><button class="btn small ghost" data-act="exit-demo">Sair</button></div>` : ''}${body}</div>${dock}${tabbar()}`;
  if (!changed) window.scrollTo(0, y);
  ui.justDone = null;
  updateTimerUI();
}

function topbar() {
  const li = E.levelInfo(E.totals(state).total);
  const titles = { hoje: fmtDayLong(today()), missoes: 'Missões', ficha: 'Ficha', historico: 'Crônica dos dias' };
  return `<header class="topbar">
    <div class="crest" aria-hidden="true"></div>
    <div class="grow"><div class="title">Crônica</div><div class="date">${esc(titles[view])}</div></div>
    <button class="lvl-chip" data-act="tab" data-v="ficha" aria-label="Nível geral ${li.level}">Nv ${li.level}</button>
    <button class="icon-btn" data-act="settings" aria-label="Ajustes">${ic('gear')}</button>
  </header>`;
}

function tabbar() {
  const tabs = [['hoje', 'sun', 'Hoje'], ['missoes', 'map', 'Missões'], ['ficha', 'sheet', 'Ficha'], ['historico', 'book', 'Histórico']];
  return `<nav class="tabbar" aria-label="Seções">${tabs.map(([k, i, l]) => `<button class="${view === k ? 'on' : ''}" data-act="tab" data-v="${k}" aria-current="${view === k ? 'page' : 'false'}">${ic(i)}<span>${l}</span></button>`).join('')}</nav>`;
}

// Distribuição de XP em texto curto: "Força +10 · Vitalidade +7".
function splitText(xp, w) {
  return Object.entries(E.distribute(xp, w)).filter(([, v]) => v > 0).map(([k, v]) => `${E.attrName(k, state)} +${v}`).join(' · ');
}
function weightText(w) {
  const tot = Object.values(w).reduce((a, b) => a + b, 0);
  return Object.entries(w).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${E.attrName(k, state)} ${Math.round((v / tot) * 100)}%`).join(' · ');
}

// ------------------------------------------------------------------ Hoje

const SHORT = { agua: 'Bebi água', salada: 'Salada', foco: 'Foco' };
const shortName = (m) => (m.impulse ? E.IMPULSES[m.impulse].short : SHORT[m.template] || (m.name.length > 14 ? m.name.slice(0, 13) + '…' : m.name));

function renderDock() {
  const act = state.missions.filter((m) => m.status === 'active' && m.quick);
  const imp = act.filter((m) => m.impulse);
  const rest = act.filter((m) => !m.impulse);
  const order = ['agua', 'salada', 'foco'];
  rest.sort((a, b) => (order.indexOf(a.template) + 1 || 99) - (order.indexOf(b.template) + 1 || 99));
  const d = today();
  const q = (m) => {
    const done = m.kind === 'scheduled' && E.completionOf(state, m.id, d);
    return `<button class="qbtn" data-act="${m.focusTimer ? 'focus' : 'quick'}" data-id="${m.id}" aria-label="${esc(m.name)}"><span class="seal ${done ? 'done' : ''}">${ic(m.icon)}</span><span class="lbl">${esc(shortName(m))}</span></button>`;
  };
  const btns = rest.filter((m) => !m.focusTimer).map(q);
  if (imp.length <= 2) btns.push(...imp.map(q));
  else btns.push(`<button class="qbtn" data-act="impulses" aria-label="Segurei a vontade"><span class="seal">${ic('shield')}</span><span class="lbl">Segurei</span></button>`);
  btns.push(...rest.filter((m) => m.focusTimer).map(q));
  btns.push(`<button class="qbtn" data-act="activity" aria-label="Registrar atividade física"><span class="seal">${ic('pulse')}</span><span class="lbl">Atividade</span></button>`);
  btns.push(`<button class="qbtn" data-act="free-log" aria-label="Registrar boa escolha"><span class="seal">${ic('feather')}</span><span class="lbl">Boa escolha</span></button>`);
  return `<div class="dock"><div class="dock-inner">${btns.join('')}</div></div>`;
}

const statusTag = (s) => (s ? `<span class="st ${s}">${E.STATUS_LABEL[s]}</span>` : '');

function missionSub(m, d, status) {
  const bits = [];
  if (status && status !== 'pendente') bits.push(statusTag(status));
  const wk = isExercise(m) ? E.workoutFor(state, m, d) : null;
  if (wk?.name) bits.push(`<span>${esc(wk.name)}</span>`);
  const t = E.missionTime(m, d);
  if (t) bits.push(`<span>${ic('clock', 'sm')} ${t}</span>`);
  else if (!m.triggers && m.period !== 'qualquer') bits.push(`<span>${PERIOD_LABEL[E.missionPeriod(state, m, d)]}</span>`);
  bits.push(`<span class="gold">${isExercise(m) ? '~' : '+'}${m.xp} XP</span>`);
  if (m.kind === 'scheduled' || m.triggers?.length) {
    const s = E.streak(state, m, d);
    if (s >= 2) bits.push(`<span>${ic('flame', 'sm')} ${s}</span>`);
  }
  const mk = state.dayMarks[d]?.[m.id];
  if (status === 'reagendada' && mk?.to) bits.push(`<span>→ ${fmtDayShort(mk.to)}</span>`);
  return bits.join('');
}

function missionRow({ m, status }, d) {
  const busy = E.isBusy(state, d);
  let action = '', extra = '';
  if (m.triggers?.length) {
    extra = `<div class="trig">${m.triggers.map((t, i) => {
      const on = E.triggerDone(state, m.id, d, i);
      return `<button class="chip ${on ? 'on' : ''}" data-act="${on ? 'undo-trigger' : 'trigger'}" data-id="${m.id}" data-idx="${i}">${on ? ic('check', 'sm') : ic(m.icon, 'sm')} ${esc(t)}</button>`;
    }).join('')}</div>`;
  } else if (m.focusTimer) {
    action = `<button class="seal" data-act="focus" data-id="${m.id}" aria-label="Iniciar bloco de foco">${ic('play')}</button>`;
  } else if (m.kind === 'habit') {
    action = `<button class="seal" data-act="quick" data-id="${m.id}" aria-label="Registrar ${esc(m.name)}">${ic('plus')}</button>`;
  } else {
    const done = status === 'concluida' || status === 'menor';
    const small = busy && m.small && !done;
    action = done
      ? `<button class="seal done ${ui.justDone === m.id ? 'just' : ''}" data-act="undo-mission" data-id="${m.id}" aria-label="Concluída. Tocar para desfazer">${ic('check')}</button>`
      : `<button class="seal" data-act="complete" data-id="${m.id}" ${small ? 'data-variant="small"' : ''} aria-label="Concluir ${esc(small ? m.small.name : m.name)}">${ic('check')}</button>`;
  }
  const name = busy && m.small && status === 'pendente' ? `${esc(m.small.name)} <span class="tag">menor</span>` : esc(m.name);
  return `<div class="mission">
    <span class="ico">${ic(m.icon)}</span>
    <button class="body" data-act="mission-menu" data-id="${m.id}"><div class="name">${name}</div><div class="sub">${missionSub(m, d, status)}</div></button>
    ${action}
  </div>${extra ? `<div class="trig-wrap">${extra}</div>` : ''}`;
}

function viewHoje() {
  const d = today();
  const free = E.isFree(state, d), busy = E.isBusy(state, d);
  const na = free ? null : E.nextAction(state, new Date());
  const items = E.agenda(state, d, d).filter((it) => it.m.id !== na?.m.id);
  const top = items.slice(0, 3), more = items.slice(3);
  let html = '';

  if (!isStandalone() && !state.settings.hideInstall) {
    html += `<div class="banner">${ic('download', 'sm')}<span class="grow small">Para usar como app: no Safari, Compartilhar → <b>Adicionar à Tela de Início</b>.</span><button class="icon-btn sm" data-act="hide-install" aria-label="Fechar">${ic('x', 'sm')}</button></div>`;
  }
  if (free) html += `<div class="banner">${ic('rest', 'sm')}<span class="grow">Dia livre: nenhuma sequência é quebrada hoje.</span><button class="btn small quiet" data-act="toggle-free">Desfazer</button></div>`;
  else if (busy) html += `<div class="banner">${ic('hourglass', 'sm')}<span class="grow">Dia corrido: versões menores à vista.</span><button class="btn small quiet" data-act="toggle-busy">Normal</button></div>`;
  if (state.timer) html += timerCard();

  if (na) html += nextCard(na, d);
  else if (!free) {
    const any = E.agenda(state, d, d).some((it) => ['concluida', 'menor'].includes(it.status));
    html += `<section class="card ornate next"><div class="kicker">Próxima ação</div>
      <div class="what">${any ? 'Tudo que estava marcado para hoje foi cumprido.' : 'Nada marcado para agora.'}</div>
      <p class="why">Treinou ou fez uma boa escolha fora do plano? Use os botões de baixo.</p></section>`;
  }

  const rv = E.pendingReviews(state, d)[0]; // uma revisão por vez, sem empilhar cartões
  if (rv) html += reviewCard(rv);

  if (top.length) {
    html += `<div class="section-title"><h2>Hoje</h2></div><section class="card list">${top.map((it) => missionRow(it, d)).join('')}`;
    if (more.length) {
      html += ui.showMore ? more.map((it) => missionRow(it, d)).join('') : '';
      html += `<button class="more" data-act="more">${ui.showMore ? 'Mostrar menos' : `Mais ${plural(more.length, 'missão', 'missões')} hoje`} ${ic(ui.showMore ? 'left' : 'right', 'sm')}</button>`;
    }
    html += '</section>';
  }

  if (state.challenges?.[weekStart(d)]) html += challengeCard(d);

  if (!free) html += `<div class="btn-row foot">
    <button class="btn ghost" data-act="busy">${ic('hourglass')} Dia corrido</button>
    <button class="btn quiet" data-act="toggle-free">${ic('rest')} Dia livre</button>
  </div>`;
  return html;
}

function nextCard(na, d) {
  const m = na.m;
  let what = esc(m.name), why = esc(m.criterion || m.reason || ''), btn;
  if (m.triggers?.length && na.trigger >= 0) {
    what = `${esc(m.name)} <span class="dim">— ${esc(m.triggers[na.trigger])}</span>`;
    btn = `<button class="btn block" data-act="trigger" data-id="${m.id}" data-idx="${na.trigger}">${ic(m.icon)} ${m.template === 'agua' ? 'Bebi água' : 'Feito'}</button>`;
  } else if (na.small) {
    what = esc(m.small.name);
    why = `Versão menor de “${esc(m.name)}” para um dia corrido.`;
    btn = `<div class="btn-row"><button class="btn" data-act="complete" data-id="${m.id}" data-variant="small">${ic('check')} Feito</button><button class="btn ghost" data-act="complete" data-id="${m.id}">Completa</button></div>`;
  } else {
    const wk = isExercise(m) ? E.workoutFor(state, m, d) : null;
    if (wk) { what = `${esc(m.name)} <span class="dim">— ${esc(wk.name || 'treino do dia')}</span>`; why = esc((wk.items || '').split('\n').filter(Boolean).slice(0, 3).join(' · ')) || why; }
    btn = `<button class="btn block" data-act="complete" data-id="${m.id}">${ic('check')} ${isExercise(m) ? 'Concluir treino' : `Feito · +${m.xp} XP`}</button>`;
  }
  const t = E.missionTime(m, d);
  const per = E.missionPeriod(state, m, d);
  return `<section class="card ornate next" aria-label="Próxima ação">
    <div class="kicker">Próxima ação${t ? ` · ${t}` : per !== 'qualquer' ? ` · ${PERIOD_LABEL[per]}` : ''}</div>
    <div class="what">${what}</div>
    ${why ? `<p class="why">${why}</p>` : ''}
    ${btn}
  </section>`;
}

function reviewCard(rv) {
  const m = rv.m, st = rv.stats;
  const base = `Semana passada: ${st.done} de ${st.planned}${st.extra ? ` (+${st.extra} fora do plano)` : ''}.`;
  const a = `data-id="${m.id}" data-ws="${rv.ws}"`;
  let body;
  if (rv.kind === 'ask') {
    body = `<p>${base} Como foi manter?</p><div class="chips">
      <button class="chip" data-act="rv-effort" data-e="tranquilo" ${a}>Tranquilo</button>
      <button class="chip" data-act="rv-effort" data-e="ok" ${a}>Na medida</button>
      <button class="chip" data-act="rv-effort" data-e="puxado" ${a}>Puxado</button></div>`;
  } else if (rv.kind === 'increase') {
    const nd = E.suggestExtraDay(m, state.profile);
    body = `<p>${base} Regular e tranquilo. Subir para <b>${rv.to}× por semana</b>, incluindo ${WD_SHORT[nd].toLowerCase()}?</p>
      <div class="btn-row"><button class="btn small" data-act="rv" data-d="increase" ${a}>Aceitar</button><button class="btn small ghost" data-act="rv" data-d="keep" ${a}>Manter</button>${m.days.length > 1 ? `<button class="btn small quiet" data-act="rv" data-d="reduce" ${a}>Reduzir</button>` : ''}</div>`;
  } else if (rv.kind === 'keep') {
    body = `<p>${base} Manter o ritmo é uma ótima escolha.</p>
      <div class="btn-row"><button class="btn small" data-act="rv" data-d="keep" ${a}>Manter</button>${m.days.length > 1 ? `<button class="btn small quiet" data-act="rv" data-d="reduce" ${a}>Reduzir</button>` : ''}</div>`;
  } else {
    body = `<p>${base} Quer tentar outro dia ou um gatilho mais conveniente?</p>
      <div class="btn-row"><button class="btn small" data-act="rv-swap" ${a}>Outro dia</button><button class="btn small ghost" data-act="rv-trigger" ${a}>Gatilho</button>
      ${m.days.length > 1 ? `<button class="btn small quiet" data-act="rv" data-d="reduce" ${a}>Reduzir</button>` : ''}<button class="btn small quiet" data-act="rv" data-d="keep" ${a}>Manter</button></div>`;
  }
  return `<section class="card review"><div class="kicker">Revisão · ${esc(m.name)}</div>${body}</section>`;
}

function challengeCard(d, withEdit = false) {
  const ws = weekStart(d);
  const c = state.challenges?.[ws];
  if (!c) return '';
  const p = E.challengeProgress(state, c, ws);
  const lbl = (x) => (x.mid ? esc(shortName(E.findMission(state, x.mid) || { name: '?' })) : x.label);
  return `<div class="section-title"><h2>Desafio da semana</h2></div><section class="card ornate">
    <div class="row">${ic(E.CHALLENGE_TYPES[c.type].icon, 'lg')}<div class="grow"><h3>${E.CHALLENGE_TYPES[c.type].name} ${p.done ? '<span class="st concluida">Cumprido</span>' : ''}</h3>
    <p class="small">${esc(E.challengeText(state, c))}</p></div></div>
    <div class="bar mt"><i style="width:${(p.value / p.goal) * 100}%"></i></div>
    <div class="row small mt-s"><span class="grow muted">${p.parts.map((x) => `${lbl(x)}: ${Math.min(x.v, x.n)}/${x.n}`).join(' · ')}</span><span class="gold">+${E.CHALLENGE_XP} XP</span></div>
    ${withEdit ? `<button class="btn small ghost mt" data-act="ch-edit">Alterar</button>` : ''}</section>`;
}

// ------------------------------------------------------------------ cronômetro de foco

function timerCard() {
  const t = state.timer;
  return `<section class="card ornate timer" aria-label="Bloco de foco em andamento">
    <div class="kicker">Bloco de foco · ${t.minutes} min</div>
    <div class="ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#0a110c" stroke-width="7"/><circle id="timer-arc" cx="50" cy="50" r="44" fill="none" stroke="url(#g-gold)" stroke-width="7" stroke-linecap="round" stroke-dasharray="276.5" stroke-dashoffset="0"/></svg><div class="clock" id="timer-clock">--:--</div></div>
    <p class="small">${esc(t.task || 'Foco')}</p>
    <p class="tiny muted">Pode bloquear a tela ou trocar de app: o tempo continua contando.</p>
    <button class="btn small quiet mt" data-act="timer-cancel">${ic('x', 'sm')} Interromper</button>
  </section>`;
}

function updateTimerUI() {
  const t = state?.timer;
  if (!t) return;
  const rem = Math.max(0, t.endsAt - Date.now());
  const c = $('#timer-clock');
  if (c) c.textContent = `${String(Math.floor(rem / 60000)).padStart(2, '0')}:${String(Math.floor((rem % 60000) / 1000)).padStart(2, '0')}`;
  const arc = $('#timer-arc');
  if (arc) arc.setAttribute('stroke-dashoffset', String(276.5 * (1 - rem / (t.minutes * 60000))));
}

function tick() {
  if (state?.timer) { updateTimerUI(); checkTimer(); }
  if (state && tick.day && tick.day !== today()) render();
  tick.day = today();
}

function checkTimer() {
  const t = state?.timer;
  if (!t || Date.now() < t.endsAt) return;
  const r = E.logAction(state, { missionId: t.missionId, timerId: t.id, day: dayKey(new Date(t.endsAt)), now: t.endsAt, minutes: t.minutes, meta: { task: t.task } });
  const next = r.ok ? r.state : clone(state);
  next.timer = null;
  commit(next);
  if (r.ok) gainToast(r, { title: 'Bloco concluído' });
  else toastText('O bloco terminou, mas a missão de foco não está mais ativa — nada foi registrado.');
}

// ------------------------------------------------------------------ registro e retorno visual

function guard(key) {
  const now = Date.now();
  if (tapGuard[key] && now - tapGuard[key] < 700) return false;
  tapGuard[key] = now;
  return true;
}

function sealOf(el) {
  return el?.closest?.('.qbtn')?.querySelector('.seal') || el?.closest?.('.seal, .chip, .btn') || el;
}

function doLog(opts, el) {
  const r = E.logAction(state, { ...opts, day: opts.day || today(), now: Date.now() });
  if (!r.ok) {
    A.shake(sealOf(el));
    toastText({ rapid: 'Toque repetido ignorado — já registrado.', id: 'Isso já foi registrado.', inactive: 'Missão pausada ou arquivada: retome para registrar.' }[r.dup] || 'Não foi possível registrar.');
    return null;
  }
  const seal = sealOf(el);
  A.stamp(seal);
  if (r.log.xp > 0) { A.burst(seal); A.floatXP(seal, `+${r.log.xp} XP`); }
  ui.justDone = r.log.missionId;
  commit(r.state, { delay: 420 });
  gainToast(r);
  return r;
}

let toastTimer = null, toastSeq = 0;
function closeToast() {
  const t = $('#toast-root .toast');
  if (!t) return;
  t.classList.add('out');
  setTimeout(() => t.remove(), 250);
}
function showToast(html, ms = 7000) {
  clearTimeout(toastTimer);
  const root = $('#toast-root');
  root.innerHTML = `<div class="toast" role="status">${html}</div>`;
  toastTimer = setTimeout(closeToast, ms);
  const el = root.firstElementChild;
  el.addEventListener('pointerdown', () => { clearTimeout(toastTimer); toastTimer = setTimeout(closeToast, ms); });
  return el;
}
function toastText(msg) {
  showToast(`<div class="head">${ic('scroll')}<span class="grow">${esc(msg)}</span></div>`, 3200);
}

async function gainToast(r, opts = {}) {
  const seq = ++toastSeq;
  const log = r.log;
  const gains = r.gains.attrs;
  const cur = E.totals(state).byAttr[log.attr] || 0;
  const main = gains[0] || { attr: log.attr, before: cur, after: cur };
  const delta = r.gains.total.after - r.gains.total.before;
  const split = gains.map((g) => `${E.attrName(g.attr, state)} ${g.after > g.before ? '+' : ''}${g.after - g.before}`).join(' · ');
  const acts = [];
  if (!opts.undo) {
    acts.push(`<button class="chip" data-act="toast-undo" data-id="${esc(log.id)}">${ic('undo', 'sm')} Desfazer</button>`);
    if (log.rule?.group === 'impulso') acts.push(`<button class="chip" data-act="context" data-id="${esc(log.id)}">${ic('feather', 'sm')} Contexto</button>`);
  }
  const li = E.levelInfo(main.before);
  const name = isHiddenLog(log) ? 'Escolha de disciplina' : log.name;
  const head = opts.undo ? `Desfeito${delta ? ` · ${delta} XP` : ''}` : delta > 0 ? `<span id="toast-xp">+0</span> XP` : 'Registrado · sem XP extra hoje';
  const t = showToast(`<div class="head"><span class="seal sm">${gl(main.attr)}</span>
      <div class="grow"><div class="gain">${opts.title ? esc(opts.title) + ' · ' : ''}${head}</div>
      <div class="small muted ellipsis">${esc(name)}</div></div>
      <span class="lv" id="toast-lv">Nv ${li.level} · ${li.into}/100</span></div>
    ${split ? `<div class="split">${esc(split)}</div>` : ''}
    <div class="bar"><i id="toast-bar" style="width:${li.pct * 100}%"></i></div>
    ${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}`, 7500);
  if (delta > 0 && !opts.undo) A.countUp($('#toast-xp', t), 0, delta, 650, (v) => `+${v}`);
  const celebrate = async (attr, level) => {
    if (seq !== toastSeq) return;
    await A.levelUp(`${E.attrName(attr, state)} alcançou o nível ${level}`, { level, text: 'O XP excedente seguiu para o próximo nível.' });
  };
  await A.animateBar($('#toast-bar', t), $('#toast-lv', t), main.before, main.after, (lv) => celebrate(main.attr, lv));
  for (const g of gains.slice(1)) {
    const lb = E.levelInfo(g.before).level, la = E.levelInfo(g.after).level;
    for (let lv = lb + 1; lv <= la; lv++) await celebrate(g.attr, lv);
  }
  const lb = E.levelInfo(r.gains.total.before).level, la = E.levelInfo(r.gains.total.after).level;
  if (la > lb && seq === toastSeq) await A.levelUp(`Você alcançou o nível ${la}`, { level: la, text: E.titleFor(la) });
  if (r.reward?.granted && seq === toastSeq) {
    setTimeout(() => showToast(`<div class="head">${ic('star', 'lg')}<div class="grow"><div class="gain">Desafio da semana cumprido!</div><div class="small muted">+${r.reward.granted.xp} XP · ${esc(splitText(r.reward.granted.xp, r.reward.granted.w))}</div></div></div>`, 5000), 400);
  }
  if (r.reward?.revoked && seq === toastSeq) setTimeout(() => toastText('A recompensa do desafio foi retirada porque a meta deixou de estar cumprida.'), 400);
}

function undo(id) {
  const r = E.undoLog(state, id, today());
  if (!r.ok) return;
  commit(r.state);
  gainToast(r, { undo: true });
}

function isHiddenLog(l) {
  if (!state.settings.hideSensitive || ui.revealSensitive) return false;
  const k = l.sensitive || l.impulse || E.findMission(state, l.missionId)?.impulse;
  return !!E.IMPULSES[k]?.sensitive;
}

// ------------------------------------------------------------------ folhas (sheets)

let sheetOnClose = null;
function openSheet(html, onMount, onClose) {
  const root = $('#sheet-root');
  const replacing = !!root.firstElementChild && !root.firstElementChild.classList.contains('closing');
  root.innerHTML = `<div class="scrim ${replacing ? 'swap' : ''}" data-act="sheet-scrim"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div><button class="sheet-x" data-act="sheet-close" aria-label="Fechar">${ic('x', 'sm')}</button>${html}</div></div>`;
  // iOS só entrega toques em elementos "clicáveis": escuta direto no fundo.
  root.firstElementChild.addEventListener('click', (e) => { if (e.target === e.currentTarget) closeSheet(); });
  enableDragToClose(root.firstElementChild);
  sheetOnClose = onClose || null;
  if (onMount) onMount($('.sheet', root));
}
function closeSheet(dragged = false) {
  const root = $('#sheet-root');
  const scrim = root.firstElementChild;
  if (!scrim || scrim.classList.contains('closing')) return;
  if (A.reduced()) root.innerHTML = '';
  else {
    // Arrastado: continua do ponto onde o dedo soltou até sair da tela.
    scrim.classList.add('closing', ...(dragged ? ['dragged'] : []));
    setTimeout(() => { if (root.firstElementChild === scrim) root.innerHTML = ''; }, dragged ? 240 : 200);
  }
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
}

// Arrastar o painel para baixo fecha (como nos apps do iPhone).
function enableDragToClose(scrim) {
  const sheet = scrim.querySelector('.sheet');
  let y0 = null, t0 = 0, dy = 0, dragging = false;
  sheet.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1 || e.target.closest('input, textarea, select')) { y0 = null; return; }
    y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0; dragging = false;
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    const d = e.touches[0].clientY - y0;
    if (!dragging) {
      if (d > 8 && sheet.scrollTop <= 0) { dragging = true; y0 += d; sheet.classList.add('dragging'); }
      else if (Math.abs(d) > 8) { y0 = null; return; } // é rolagem normal do conteúdo
      else return;
    }
    e.preventDefault();
    dy = Math.max(0, e.touches[0].clientY - y0);
    sheet.style.transform = `translateY(${dy}px)`;
    scrim.style.backgroundColor = `rgba(4, 8, 5, ${(0.65 * (1 - Math.min(1, dy / 420))).toFixed(3)})`;
  }, { passive: false });
  const end = () => {
    if (y0 == null) return;
    y0 = null;
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('dragging');
    const speed = dy / Math.max(1, Date.now() - t0);
    if (dy > 110 || (speed > 0.5 && dy > 40)) closeSheet(true);
    else { sheet.style.transform = ''; scrim.style.backgroundColor = ''; }
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
}
const openSheetEl = () => $('#sheet-root .scrim:not(.closing) .sheet');

function pickOne(c, onChange) {
  $$('.chip, .opt', c).forEach((b) => b.addEventListener('click', () => { $$('.chip, .opt', c).forEach((x) => x.classList.remove('on')); b.classList.add('on'); onChange?.(); }));
}
function pickMany(c, onChange) {
  $$('.chip', c).forEach((b) => b.addEventListener('click', () => { b.classList.toggle('on'); onChange?.(); }));
}
const picked = (c) => $('.chip.on, .opt.on', c)?.dataset.pick;
const pickedAll = (c) => $$('.chip.on', c).map((b) => b.dataset.pick);

const chipsHTML = (id, values, sel, label, cls = '') => `<div class="chips" id="${id}">${values.map((v) => `<button class="chip ${cls} ${(Array.isArray(sel) ? sel.includes(v) : sel === v) ? 'on' : ''}" data-pick="${v}">${label(v)}</button>`).join('')}</div>`;

function intensityHTML(sel = 'moderada') {
  return `<div class="opt-list" id="w-int">${Object.entries(E.INTENSITY).map(([k, v]) => `<button class="opt ${k === sel ? 'on' : ''}" data-pick="${k}"><b>${v.label}</b><span class="small muted grow right">${v.hint}</span></button>`).join('')}</div>`;
}

// Concluir treino: treino do dia, duração e intensidade definem o XP.
function workoutSheet(id, variant) {
  const m = E.findMission(state, id);
  const wk = E.workoutFor(state, m, today());
  const items = (wk?.items || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const mins = variant === 'small' ? E.smallMinutes(m) : m.minutes;
  openSheet(`<div class="row"><span class="seal">${ic(m.icon)}</span><div class="grow"><h1>${esc(m.name)}</h1>${wk?.name ? `<div class="gold">${esc(wk.name)}</div>` : ''}</div></div>
    ${items.length ? `<div class="checklist mt">${items.map((t) => `<button class="check-row">${ic('check', 'sm')}<span>${esc(t)}</span></button>`).join('')}</div>` : ''}
    <div class="field"><span>Duração</span>${chipsHTML('w-min', [...new Set([...DURATIONS, mins])].sort((a, b) => a - b), mins, (v) => `${v} min`)}</div>
    <div class="field"><span>Intensidade</span>${intensityHTML()}</div>
    <p class="preview" id="w-prev"></p>
    <button class="btn block mt" data-act="workout-done" data-id="${m.id}" ${variant ? `data-variant="${variant}"` : ''}>${ic('check')} Concluir treino</button>`, (sh) => {
    const upd = () => {
      const xp = E.activityXP(m.activity, Number(picked($('#w-min', sh))), picked($('#w-int', sh)));
      $('#w-prev', sh).innerHTML = `Vale <b>${xp} XP</b> · ${esc(splitText(xp, E.weightsOf(m)))}`;
    };
    pickOne($('#w-min', sh), upd); pickOne($('#w-int', sh), upd); upd();
    $$('.check-row', sh).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on')));
  });
}

// Registrar qualquer atividade na hora (conta para a sessão planejada, se houver).
function activitySheet() {
  const keys = [...E.EXERCISES, 'meditacao', 'leitura'];
  const my = new Set(state.missions.filter((m) => m.status === 'active' && m.activity).map((m) => m.activity));
  keys.sort((a, b) => (my.has(b) ? 1 : 0) - (my.has(a) ? 1 : 0));
  const sel = keys[0];
  openSheet(`<h1>Registrar atividade</h1><p class="muted small">O XP vem do tipo, da duração e da intensidade. Se a sessão estava planejada para hoje, ela é concluída.</p>
    <div class="chips mt" id="a-key">${keys.map((k) => `<button class="chip ${k === sel ? 'on' : ''}" data-pick="${k}">${ic(E.ACTIVITIES[k].icon, 'sm')} ${E.ACTIVITIES[k].name}</button>`).join('')}</div>
    <div class="field"><span>Duração</span>${chipsHTML('a-min', DURATIONS, E.ACTIVITIES[sel].minutes, (v) => `${v} min`)}</div>
    <div class="field" id="a-int-f"><span>Intensidade</span>${intensityHTML()}</div>
    <p class="preview" id="a-prev"></p>
    <button class="btn block mt" data-act="activity-save">${ic('check')} Registrar</button>`, (sh) => {
    const upd = () => {
      const k = picked($('#a-key', sh));
      const ex = E.ACTIVITIES[k].group === 'exercicio';
      $('#a-int-f', sh).hidden = !ex;
      const xp = E.activityXP(k, Number(picked($('#a-min', sh))), ex ? picked($('#w-int', sh)) : 'moderada');
      const planned = state.missions.some((m) => m.activity === k && ['pendente', 'livre'].includes(E.dayStatus(state, m, today(), today())));
      $('#a-prev', sh).innerHTML = `Vale <b>${xp} XP</b> · ${esc(splitText(xp, E.ACTIVITIES[k].attrs))}${planned ? '<br><span class="tiny">Conta como a sessão planejada de hoje.</span>' : ''}`;
    };
    pickOne($('#a-key', sh), () => {
      const k = picked($('#a-key', sh));
      $$('#a-min .chip', sh).forEach((c) => c.classList.toggle('on', Number(c.dataset.pick) === E.ACTIVITIES[k].minutes));
      if (!$('#a-min .chip.on', sh)) $('#a-min .chip', sh).classList.add('on');
      upd();
    });
    pickOne($('#a-min', sh), upd); pickOne($('#w-int', sh), upd); upd();
  });
}

function impulsesSheet() {
  const ms = state.missions.filter((m) => m.status === 'active' && m.quick && m.impulse);
  openSheet(`<h1>Segurei a vontade</h1><p class="muted small">Um toque registra. A primeira escolha do dia vale 15 XP; as outras ficam como conquista.</p>
    <div class="opt-list mt">${ms.map((m) => `<button class="opt" data-act="quick" data-id="${m.id}" data-close="1">${ic(m.icon)} <span>${esc(m.name)}</span></button>`).join('')}</div>`);
}

function missionMenu(id) {
  const m = E.findMission(state, id);
  if (!m) return;
  const d = today();
  const st = E.dayStatus(state, m, d, d);
  const diff = E.difficulty(state, m, d);
  const mk = state.dayMarks[d]?.[m.id];
  const done = m.kind === 'once' ? E.onceDone(state, m) : st === 'concluida' || st === 'menor';
  const why = [m.reason, m.activity && E.ACTIVITIES[m.activity].why].filter(Boolean).join(' ');
  const wk = isExercise(m) ? E.workoutFor(state, m, d) : null;
  let acts = '';
  if (m.status !== 'active') {
    acts = `<p class="small muted">${m.status === 'paused' ? 'Pausada' : 'Arquivada'}: não aparece no dia e não gera XP. O histórico continua.</p>
      <button class="btn block mt" data-act="mstatus" data-id="${m.id}" data-s="active">${ic('play')} Retomar</button>`;
  } else if (m.kind === 'scheduled' || m.kind === 'once') {
    if (!done) {
      acts += `<button class="btn block" data-act="complete" data-id="${m.id}" data-close="1">${ic('check')} ${isExercise(m) ? 'Concluir treino' : `Concluir · +${m.xp} XP`}</button>`;
      if (m.small) acts += `<button class="btn block ghost mt" data-act="complete" data-variant="small" data-id="${m.id}" data-close="1">Versão menor: ${esc(m.small.name)}</button>`;
    } else {
      const l = E.completionOf(state, m.id, d) || state.logs.find((x) => x.missionId === m.id && x.type === 'complete');
      if (l) acts += `<button class="btn block ghost" data-act="undo-log" data-id="${esc(l.id)}">${ic('undo')} Desfazer conclusão</button>`;
    }
  }
  if (m.status === 'active' && m.kind === 'scheduled' && (st === 'pendente' || st === 'parcial')) {
    const opts = E.rescheduleOptions(state, m, d);
    if (opts.length) acts += `<div class="field"><span>Reagendar para</span><div class="chips">${opts.map((o) => `<button class="chip" data-act="resched" data-id="${m.id}" data-to="${o}">${WD_SHORT[weekday(o)]} ${fmtDayShort(o)}</button>`).join('')}</div></div>`;
  }
  if (m.status === 'active' && (m.kind === 'scheduled' || m.triggers?.length) && (st === 'pendente' || st === 'parcial')) {
    acts += `<button class="btn block quiet mt" data-act="mission-free" data-id="${m.id}">${ic('rest')} ${isExercise(m) ? 'Descanso planejado hoje' : 'Liberar hoje'}</button>`;
  }
  if (mk && ['rescheduled', 'free', 'moved-in'].includes(mk.type)) {
    acts += `<button class="btn block quiet mt" data-act="clear-mark" data-id="${m.id}">${ic('undo')} Desfazer ${mk.type === 'free' ? 'liberação' : 'reagendamento'}</button>`;
  }
  if (m.status === 'active' && m.focusTimer) acts += `<button class="btn block" data-act="focus" data-id="${m.id}">${ic('play')} Iniciar bloco</button>`;
  if (m.status === 'active' && m.kind === 'habit' && !m.focusTimer && !m.triggers?.length) acts += `<button class="btn block" data-act="quick" data-id="${m.id}" data-close="1">${ic('plus')} Registrar agora</button>`;
  const mk2 = modKey(m);
  openSheet(`<div class="row"><span class="seal">${ic(m.icon)}</span><div class="grow"><h1>${esc(m.name)}</h1>
    <div class="small muted">${kindLabel(m)}${st ? ' · ' + E.STATUS_LABEL[st] : ''}</div></div></div>
    ${wk ? `<div class="workout mt"><b class="gold">${esc(wk.name || 'Treino de hoje')}</b>${wk.items ? `<p class="small">${esc(wk.items).replace(/\n/g, '<br>')}</p>` : ''}</div>` : ''}
    <p class="xpline">${isExercise(m) ? `~${m.xp} XP em ${m.minutes} min (moderado)` : `+${m.xp} XP`} · ${esc(weightText(E.weightsOf(m)))}</p>
    ${m.criterion ? `<p class="mt-s"><b class="gold">Critério:</b> ${esc(m.criterion)}</p>` : ''}
    ${why ? `<p class="small muted mt-s">${esc(why)}</p>` : ''}
    <div class="row wrap small mt">${diff.target ? `<span class="tag">Meta ${diff.target}</span>` : ''}<span class="tag">Dificuldade: ${diff.label}</span>${m.kind === 'scheduled' || m.triggers ? `<span class="tag">${ic('flame', 'sm')} ${E.streak(state, m, d)}</span>` : ''}</div>
    <div class="mt">${acts}</div>
    <button class="btn block quiet mt" data-act="${mk2 ? 'modality' : 'edit-mission'}" data-id="${m.id}" ${mk2 ? `data-k="${mk2}"` : ''}>${ic('scroll')} ${mk2 ? 'Frequência, dias e treinos' : 'Editar, pausar ou arquivar'}</button>`);
}

function kindLabel(m) {
  if (m.kind === 'once') return 'Tarefa única';
  if (m.kind === 'habit') return m.triggers?.length ? 'Momentos planejados' : 'Quando acontecer';
  return `${m.days.length}×/sem · ${fmtDays(m.days)}`;
}

function busySheet() {
  const d = today();
  const items = E.agenda(state, d, d).filter((it) => it.status === 'pendente' || it.status === 'parcial');
  const busy = E.isBusy(state, d);
  const rows = items.map(({ m }) => {
    const opts = m.kind === 'scheduled' ? E.rescheduleOptions(state, m, d).slice(0, 3) : [];
    const cost = E.busyCost(m);
    return `<div class="card compact mt"><div class="row">${ic(m.icon)}<b class="grow">${esc(m.name)}</b><span class="tiny muted">${cost > 1 ? `~${cost} min` : '1 toque'}</span></div>
      <div class="chips mt-s">
        ${m.small ? `<button class="chip on" data-act="complete" data-variant="small" data-id="${m.id}" data-close="1">${ic('check', 'sm')} ${esc(m.small.name)}</button>` : ''}
        ${opts.map((o) => `<button class="chip" data-act="resched" data-id="${m.id}" data-to="${o}">→ ${WD_SHORT[weekday(o)]} ${fmtDayShort(o)}</button>`).join('')}
        ${m.kind === 'once' ? '' : `<button class="chip" data-act="mission-free" data-id="${m.id}">${ic('rest', 'sm')} Liberar</button>`}
      </div></div>`;
  }).join('');
  const tb = state.profile?.timeBusy;
  openSheet(`<h1>Dia corrido</h1>
    <p class="muted small">${tb ? `Você disse que, num dia corrido, tem uns ${tb} min: com a opção abaixo ligada, a próxima ação só sugere o que cabe nesse tempo. ` : ''}Faça a versão menor, reagende ou libere — nada disso quebra sequências.</p>
    <div class="toggle"><span>Mostrar versões menores hoje</span><button class="switch ${busy ? 'on' : ''}" data-act="toggle-busy" role="switch" aria-checked="${busy}" aria-label="Mostrar versões menores hoje"></button></div>
    ${rows || '<p class="mt">Nenhuma missão pendente agora.</p>'}`);
}

function focusSheet(id) {
  const m = E.findMission(state, id);
  if (state.timer) { toastText('Já existe um bloco em andamento.'); return; }
  const def = E.isBusy(state, today()) ? 5 : m.minutes || 10;
  openSheet(`<h1>Bloco de foco</h1><p class="muted small">Escolha uma tarefa e um bloco curto. Cada bloco concluído vale ${m.xp} XP de Foco (até 4 por dia).</p>
    <label class="field"><span>Tarefa</span><input class="input" id="f-task" maxlength="80" placeholder="Ex.: responder a proposta" value="${esc(state.settings.lastTask || '')}"></label>
    <div class="field"><span>Duração</span>${chipsHTML('f-min', [5, 10, 15], def, (v) => `${v} min`)}</div>
    <button class="btn block mt" data-act="focus-start" data-id="${m.id}">${ic('play')} Começar</button>`, (sh) => pickOne($('#f-min', sh)));
}

function freeLogSheet() {
  const sugg = [['Fui a pé em vez de pedir carro', 'movimento'], ['Subi de escada', 'movimento'], ['Troquei o refrigerante por água', 'hidratacao'], ['Comi fruta no lugar do doce', 'alimentacao'], ['Fui dormir mais cedo', 'descanso'], ['Deixei o celular longe no trabalho', 'atencao']];
  openSheet(`<h1>Boa escolha</h1><p class="muted small">Algo bom que não estava no plano. Vale 5 XP (até 3 por dia); o efeito vem da categoria.</p>
    <label class="field"><span>O que você fez?</span><input class="input" id="fl-name" maxlength="80" placeholder="Descreva em poucas palavras"></label>
    <div class="chips mt-s">${sugg.map(([s, c]) => `<button class="chip" data-fill="${esc(s)}" data-cat="${c}">${esc(s)}</button>`).join('')}</div>
    <div class="field"><span>Categoria</span>${chipsHTML('fl-cat', Object.keys(E.FREE_CATS), 'movimento', (k) => E.FREE_CATS[k].label)}</div>
    <p class="preview" id="fl-prev"></p>
    <button class="btn block mt" data-act="free-save">${ic('feather')} Registrar</button>`, (sh) => {
    const upd = () => { $('#fl-prev', sh).textContent = `Efeito: ${weightText(E.FREE_CATS[picked($('#fl-cat', sh))].attrs)}`; };
    $$('[data-fill]', sh).forEach((b) => b.addEventListener('click', () => {
      $('#fl-name', sh).value = b.dataset.fill;
      $$('#fl-cat .chip', sh).forEach((c) => c.classList.toggle('on', c.dataset.pick === b.dataset.cat));
      upd();
    }));
    pickOne($('#fl-cat', sh), upd); upd();
  });
}

function contextSheet(id) {
  const ctx = ['Depois de comer', 'Com amigos', 'Estresse', 'Tédio', 'Fim do expediente', 'Em casa'];
  openSheet(`<h1>Contexto</h1><p class="muted small">Opcional. Ajuda a perceber padrões e fica só neste aparelho.</p>
    <div class="chips mt" id="cx">${ctx.map((c) => `<button class="chip" data-pick="${c}">${c}</button>`).join('')}</div>
    <label class="field"><span>Observação</span><textarea class="input" id="cx-note" maxlength="300"></textarea></label>
    <button class="btn block mt" data-act="context-save" data-id="${esc(id)}">Salvar</button>`, (sh) => pickMany($('#cx', sh)));
}

function confirmSheet(title, text, actLabel, act, data = {}) {
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  openSheet(`<h1>${esc(title)}</h1><p class="mt-s">${text}</p>
    <div class="btn-row mt"><button class="btn" data-act="${act}" ${attrs}>${esc(actLabel)}</button><button class="btn quiet" data-act="sheet-close">Cancelar</button></div>`);
}

// ------------------------------------------------------------------ atividades físicas (adicionar, editar, remover)

function modalitySheet(key) {
  const p = E.normProfile(state.profile);
  const mods = p.training.mods || {};
  const isNew = !key;
  const options = E.EXERCISES.filter((k) => !mods[k]);
  const k0 = key || options[0];
  if (!k0) { toastText('Todas as atividades já estão na sua rotina.'); return; }
  const cfg = mods[k0] || { perWeek: 2, days: [], minutes: E.ACTIVITIES[k0].minutes };
  const plan = cfg.plan || {};
  openSheet(`<h1>${isNew ? 'Adicionar atividade' : esc(E.ACTIVITIES[k0].name)}</h1>
    ${isNew ? `<div class="chips mt" id="md-key">${options.map((k) => `<button class="chip ${k === k0 ? 'on' : ''}" data-pick="${k}">${ic(E.ACTIVITIES[k].icon, 'sm')} ${E.ACTIVITIES[k].name}</button>`).join('')}</div>` : ''}
    <p class="small muted mt-s" id="md-why">${esc(E.ACTIVITIES[k0].why)} Efeito: ${esc(weightText(E.ACTIVITIES[k0].attrs))}.</p>
    <div class="field"><span>Quantas vezes por semana?</span>${chipsHTML('md-n', [1, 2, 3, 4, 5, 6, 7], cfg.days?.length || cfg.perWeek, (v) => `${v}×`)}</div>
    <div class="field"><span>Em quais dias? (opcional — senão o app distribui)</span>${chipsHTML('md-days', WEEK, cfg.days || [], (d) => WD_SHORT[d], 'day')}</div>
    <div class="field"><span>Duração típica</span>${chipsHTML('md-min', DURATIONS, cfg.minutes || E.ACTIVITIES[k0].minutes, (v) => `${v} min`)}</div>
    <div class="field"><span>Treino de cada dia (opcional)</span><div id="md-plan"></div></div>
    <button class="btn block mt" data-act="modality-save" data-k="${isNew ? '' : k0}">${ic('check')} Salvar</button>
    ${isNew ? '' : `<button class="btn block quiet mt" data-act="modality-remove" data-k="${k0}">${ic('archive', 'sm')} Remover da rotina</button><p class="tiny muted center mt-s">Remover mantém o histórico e o XP.</p>`}`, (sh) => {
    const keyNow = () => (isNew ? picked($('#md-key', sh)) : k0);
    const draw = () => {
      const days = pickedAll($('#md-days', sh)).map(Number);
      const n = Number(picked($('#md-n', sh)) || 2);
      const shown = days.length ? days : E.modalityDays(p, { perWeek: n });
      const cur = {};
      $$('[data-plan-day]', sh).forEach((el) => { cur[el.dataset.planDay] = { name: $('.pn', el).value, items: $('.pi', el).value }; });
      const src = { ...plan, ...cur };
      $('#md-plan', sh).innerHTML = [...shown].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => `<div class="plan-day" data-plan-day="${d}">
        <div class="pd">${WD_SHORT[d]}</div>
        <div class="grow"><input class="input pn" maxlength="50" placeholder="${keyNow() === 'musculacao' ? 'Ex.: Treino A — Peito e tríceps' : 'Nome do treino'}" value="${esc(src[d]?.name || '')}">
        <textarea class="input pi" rows="2" placeholder="Um exercício por linha (opcional)">${esc(src[d]?.items || '')}</textarea></div></div>`).join('');
    };
    pickOne($('#md-n', sh), () => { $$('#md-days .chip', sh).forEach((c) => c.classList.remove('on')); draw(); });
    pickMany($('#md-days', sh), () => {
      const n = pickedAll($('#md-days', sh)).length;
      if (n) $$('#md-n .chip', sh).forEach((c) => c.classList.toggle('on', Number(c.dataset.pick) === n));
      draw();
    });
    pickOne($('#md-min', sh));
    if (isNew) pickOne($('#md-key', sh), () => {
      const k = keyNow();
      $('#md-why', sh).textContent = `${E.ACTIVITIES[k].why} Efeito: ${weightText(E.ACTIVITIES[k].attrs)}.`;
      $$('#md-min .chip', sh).forEach((c) => c.classList.toggle('on', Number(c.dataset.pick) === E.ACTIVITIES[k].minutes));
      draw();
    });
    draw();
  });
}

function saveModality(sh, keyAttr) {
  const key = keyAttr || picked($('#md-key', sh));
  const days = pickedAll($('#md-days', sh)).map(Number);
  const perWeek = days.length || Number(picked($('#md-n', sh)) || 2);
  const minutes = Number(picked($('#md-min', sh)) || E.ACTIVITIES[key].minutes);
  const plan = {};
  $$('[data-plan-day]', sh).forEach((el) => {
    const name = $('.pn', el).value.trim(), items = $('.pi', el).value.trim();
    if (name || items) plan[el.dataset.planDay] = { name, items };
  });
  closeSheet();
  commit(E.setModality(state, key, { perWeek, days, minutes, plan }, today()));
  toastText(`${E.ACTIVITIES[key].name}: ${perWeek}× por semana.`);
  if (ui.backToSettings) settingsSheet();
}

// ------------------------------------------------------------------ Missões

function viewMissoes() {
  const f = ui.missionFilter;
  const list = state.missions.filter((m) => (f === 'active' ? m.status === 'active' : m.status === f));
  const groups = f === 'active'
    ? [['Rotina', list.filter((m) => m.kind === 'scheduled' || m.triggers?.length)], ['Quando acontecer', list.filter((m) => m.kind === 'habit' && !m.triggers?.length)], ['Tarefas únicas', list.filter((m) => m.kind === 'once')]]
    : [[f === 'paused' ? 'Pausadas' : 'Arquivadas', list]];
  const row = (m) => `<div class="mission"><span class="ico">${ic(m.icon)}</span><button class="body" data-act="mission-menu" data-id="${m.id}">
      <div class="name">${esc(m.name)} ${E.onceDone(state, m) ? '<span class="st concluida">Feita</span>' : ''}${m.legacy ? ' <span class="tag">Trilha</span>' : ''}</div>
      <div class="sub"><span>${kindLabel(m)}</span><span class="gold">${isExercise(m) ? '~' : '+'}${m.xp} XP</span></div></button></div>`;
  let html = `<div class="chips">${[['active', 'Ativas'], ['paused', 'Pausadas'], ['archived', 'Arquivadas']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="mfilter" data-v="${k}">${l} · ${state.missions.filter((m) => m.status === k).length}</button>`).join('')}</div>`;
  html += `<div class="btn-row mt"><button class="btn" data-act="new-mission">${ic('plus')} Nova</button><button class="btn ghost" data-act="catalog">${ic('book')} Sugestões</button></div>`;
  for (const [title, ms] of groups) if (ms.length) html += `<div class="section-title"><h2>${title}</h2></div><section class="card list">${ms.map(row).join('')}</section>`;
  if (!list.length) html += `<p class="muted center mt">Nada por aqui.</p>`;
  if (f === 'active') {
    if (state.challenges?.[weekStart(today())]) html += challengeCard(today(), true);
    else {
      const sug = E.suggestChallenge(state, today());
      if (sug) html += `<div class="section-title"><h2>Desafio da semana</h2></div><section class="card ornate"><div class="row">${ic(E.CHALLENGE_TYPES[sug.type].icon, 'lg')}<div class="grow"><h3>${E.CHALLENGE_TYPES[sug.type].name}</h3><p class="small">${esc(E.challengeText(state, sug))}</p><p class="small gold">+${E.CHALLENGE_XP} XP divididos pelos atributos das duas ações</p></div></div>
        <div class="btn-row mt"><button class="btn small" data-act="ch-accept" data-c='${esc(JSON.stringify(sug))}'>Aceitar</button><button class="btn small ghost" data-act="ch-edit">Escolher outro</button></div></section>`;
    }
  }
  html += `<p class="tiny muted center mt">O XP de cada missão é definido pelo tipo de atividade. Pausar e arquivar preservam o histórico.</p>`;
  return html;
}

function activityOptions(sel) {
  const groups = [['Exercício', E.EXERCISES], ['Mente', ['meditacao', 'leitura']], ['Hábitos', ['hidratacao', 'alimentacao', 'sono', 'organizacao', 'tarefa']]];
  return `${sel ? '' : '<option value="">Escolha o tipo…</option>'}${groups.map(([g, ks]) => `<optgroup label="${g}">${ks.map((k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${E.ACTIVITIES[k].name}</option>`).join('')}</optgroup>`).join('')}`;
}

function missionEditor(id) {
  const m = id ? E.findMission(state, id) : null;
  const d = m || { name: '', kind: 'scheduled', days: state.profile?.workDays?.length ? state.profile.workDays : [1, 2, 3, 4, 5], period: 'qualquer', activity: null, minutes: 30, triggers: null, small: null, criterion: '', time: null, date: null };
  const locked = m && (m.impulse || m.focusTimer);
  openSheet(`<h1>${m ? 'Editar missão' : 'Nova missão'}</h1>
    <label class="field"><span>Nome</span><input class="input" id="ed-name" maxlength="60" value="${esc(d.name)}" placeholder="Ex.: Alongar depois do treino"></label>
    ${locked ? '' : `<label class="field"><span>Tipo de atividade</span><select class="input" id="ed-act">${activityOptions(d.activity)}</select></label>
    ${m && !m.activity ? `<p class="tiny muted">Missão antiga: vale ${m.xp} XP de ${esc(E.attrName(m.attr, state))} até você escolher um tipo.</p>` : ''}
    <div class="field" id="ed-min-f"><span>Duração</span>${chipsHTML('ed-min', [...new Set([5, ...DURATIONS, d.minutes || 30])].sort((a, b) => a - b), d.minutes || 30, (v) => `${v} min`)}</div>
    <p class="preview" id="ed-prev"></p>
    <div class="field"><span>Quando</span>${chipsHTML('ed-kind', ['scheduled', 'habit', 'once'], d.kind, (k) => ({ scheduled: 'Dias marcados', habit: 'Quando acontecer', once: 'Uma vez só' }[k]))}</div>
    <div class="field" data-kinds="scheduled habit"><span>Dias</span>${chipsHTML('ed-days', WEEK, d.days, (x) => WD_SHORT[x], 'day')}</div>
    <label class="field" data-kinds="habit"><span>Momentos planejados (um por linha, opcional)</span><textarea class="input" id="ed-trig" placeholder="Ex.: Na primeira pausa do expediente">${esc((d.triggers || []).join('\n'))}</textarea></label>
    <div class="field" data-kinds="scheduled habit"><span>Período</span>${chipsHTML('ed-per', ['manha', 'tarde', 'noite', 'qualquer'], d.period, (x) => PERIOD_LABEL[x])}</div>
    <label class="field" data-kinds="scheduled"><span>Horário (opcional)</span><input class="input" id="ed-time" type="time" value="${esc(d.time || '')}"></label>
    <label class="field" data-kinds="scheduled"><span>Versão menor para dia corrido (opcional)</span><input class="input" id="ed-small" maxlength="60" value="${esc(d.small?.name || '')}" placeholder="Ex.: 5 min de alongamento"></label>
    <label class="field" data-kinds="once"><span>Data (opcional)</span><input class="input" id="ed-date" type="date" value="${esc(d.date || '')}"></label>`}
    <label class="field"><span>Critério de conclusão</span><input class="input" id="ed-crit" maxlength="140" value="${esc(d.criterion)}" placeholder="Como saber que está feito?"></label>
    <button class="btn block mt" data-act="save-mission" data-id="${m ? m.id : ''}">${ic('check')} Salvar</button>
    ${m ? `<div class="btn-row mt">
      ${m.status === 'active' ? `<button class="btn ghost" data-act="mstatus" data-id="${m.id}" data-s="paused">${ic('pause', 'sm')} Pausar</button>` : `<button class="btn ghost" data-act="mstatus" data-id="${m.id}" data-s="active">${ic('play', 'sm')} Retomar</button>`}
      ${m.status !== 'archived' ? `<button class="btn quiet" data-act="mstatus" data-id="${m.id}" data-s="archived">${ic('archive', 'sm')} Arquivar</button>` : ''}
    </div>` : ''}`, (sh) => {
    if (locked) return;
    const sync = () => {
      const k = picked($('#ed-kind', sh)) || 'scheduled';
      $$('[data-kinds]', sh).forEach((el) => { el.hidden = !el.dataset.kinds.split(' ').includes(k); });
      const act = $('#ed-act', sh).value;
      $('#ed-min-f', sh).hidden = !act || !E.isTimed(act);
      $('#ed-prev', sh).textContent = act ? `Vale ${E.activityXP(act, Number(picked($('#ed-min', sh))))} XP · ${weightText(E.ACTIVITIES[act].attrs)}` : 'O tipo define quanto XP a missão vale e quais atributos desenvolve.';
    };
    pickOne($('#ed-kind', sh), sync); pickOne($('#ed-per', sh)); pickOne($('#ed-min', sh), sync); pickMany($('#ed-days', sh));
    $('#ed-act', sh).addEventListener('change', sync);
    sync();
  });
}

function saveMission(id, sh) {
  const name = $('#ed-name', sh).value.trim();
  if (!name) { A.shake($('#ed-name', sh)); $('#ed-name', sh).focus(); toastText('Dê um nome para a missão.'); return; }
  const old = id ? E.findMission(state, id) : null;
  const next = clone(state);
  const crit = $('#ed-crit', sh).value.trim();
  if (old && (old.impulse || old.focusTimer)) {
    Object.assign(E.findMission(next, id), { name, criterion: crit, edited: true });
    closeSheet(); commit(next); toastText('Missão atualizada.'); return;
  }
  const activity = $('#ed-act', sh).value || null;
  if (!activity && !old) { A.shake($('#ed-act', sh)); toastText('Escolha o tipo de atividade.'); return; }
  const kind = picked($('#ed-kind', sh)) || 'scheduled';
  const days = pickedAll($('#ed-days', sh)).map(Number);
  if (kind === 'scheduled' && !days.length) { A.shake($('#ed-days', sh)); toastText('Escolha ao menos um dia.'); return; }
  const triggers = $('#ed-trig', sh).value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6);
  const smallName = $('#ed-small', sh).value.trim();
  const fields = {
    name, kind, activity, criterion: crit, days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
    minutes: activity && E.isTimed(activity) ? Number(picked($('#ed-min', sh))) : 0,
    period: picked($('#ed-per', sh)) || 'qualquer', time: $('#ed-time', sh).value || null, date: $('#ed-date', sh).value || null,
    small: kind === 'scheduled' && smallName ? { name: smallName, ...(old?.small?.minutes && old.small.name === smallName ? { minutes: old.small.minutes } : {}) } : null,
    triggers: kind === 'habit' && triggers.length ? triggers : null,
    edited: true,
  };
  // "Desacelerar às 22:30": o nome acompanha o horário.
  if (old?.template === 'sono' && fields.time && /^Desacelerar às \d\d:\d\d$/.test(name)) fields.name = `Desacelerar às ${fields.time}`;
  const base = old ? { ...old, ...fields, ...(activity ? { attr: undefined, xp: undefined, icon: E.ACTIVITIES[activity].icon } : {}) }
    : { ...fields, id: uid('m'), createdDay: today(), quick: kind === 'habit', adaptive: kind === 'scheduled' ? 'up' : 'none', reason: 'Criada por você.', score: 40, icon: E.ACTIVITIES[activity].icon };
  const nm = E.makeMission(base);
  if (old) next.missions[next.missions.findIndex((x) => x.id === id)] = nm; else next.missions.push(nm);
  closeSheet(); commit(next);
  toastText(old ? 'Missão atualizada.' : 'Missão criada.');
}

function catalogSheet() {
  const p = E.normProfile(state.profile);
  const cat = E.catalog(p);
  const have = new Set(state.missions.filter((m) => m.status === 'active').map((m) => m.template));
  let html = '<h1>Sugestões</h1><p class="muted small">Cada uma tem ação concreta, critério simples e um motivo. O XP vem do tipo de atividade.</p>';
  for (const a of E.AREA_KEYS) {
    if (a === 'treino') continue;
    const items = cat[a].map((f) => f()).filter((x) => !have.has(x.template));
    if (!items.length) continue;
    html += `<div class="section-title"><h2>${E.AREAS[a].label}</h2></div>`;
    html += items.map((x) => `<div class="mission"><span class="ico">${ic(E.ACTIVITIES[x.activity]?.icon || 'shield')}</span><div class="body"><div class="name">${esc(x.name)}</div><div class="sub">${esc(x.criterion)}</div></div>
      <button class="seal" data-act="cat-add" data-area="${a}" data-t="${x.template}" aria-label="Adicionar ${esc(x.name)}">${ic('plus')}</button></div>`).join('');
  }
  html += `<div class="section-title"><h2>Atividade física</h2></div><button class="btn block ghost" data-act="modality">${ic('plus')} Adicionar luta, yoga, corrida…</button>`;
  const off = E.TRACKABLE.filter((k) => !p.track[k]);
  if (off.length) html += `<div class="section-title"><h2>Vontades</h2></div>${off.map((k) => `<div class="mission"><span class="ico">${ic(E.IMPULSES[k].icon)}</span><div class="body"><div class="name">${E.IMPULSES[k].name}</div><div class="sub">${E.IMPULSES[k].sensitive ? 'Privado · ' : ''}${esc(weightText(E.IMPULSES[k].attrs))}</div></div>
    <button class="seal" data-act="track" data-k="${k}" data-on="1" data-close="1" aria-label="Acompanhar">${ic('plus')}</button></div>`).join('')}`;
  openSheet(html);
}

function addFromCatalog(area, template) {
  const x = E.catalog(E.normProfile(state.profile))[area].map((f) => f()).find((i) => i.template === template);
  if (!x) return;
  const next = clone(state);
  const id = `tpl-${template}`;
  const old = E.findMission(next, id);
  if (old) old.status = 'active';
  else next.missions.push(E.makeMission({ ...x, id, score: E.areaScore(state.profile || {}, area), createdDay: today() }));
  closeSheet(); commit(next);
  toastText(`“${x.name}” adicionada.`);
}

function setTracking(key, on) {
  const next = clone(state);
  next.profile = { ...E.normProfile(next.profile), onboarded: state.profile?.onboarded ?? true };
  next.profile.track = { ...next.profile.track, [key]: on };
  const m = E.findMission(next, `tpl-resist-${key}`);
  if (on) { if (m) m.status = 'active'; else next.missions.push(E.impulseMission(key, next.profile, today())); }
  else if (m) m.status = 'archived';
  commit(next);
}

function challengeSheet() {
  const ws = weekStart(today());
  const cur = state.challenges?.[ws] || E.suggestChallenge(state, today()) || {};
  const ms = state.missions.filter((m) => m.status === 'active' && m.kind !== 'once' && !m.impulse);
  if (ms.length < 2) { toastText('São necessárias ao menos duas missões ativas para um desafio.'); return; }
  const opt = (sel) => ms.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  openSheet(`<h1>Desafio da semana</h1><p class="muted small">Combine duas ações suas. Conta o que você já registra — sem registro duplo.</p>
    <div class="field"><span>Tipo</span><div class="opt-list" id="ch-type">${Object.entries(E.CHALLENGE_TYPES).map(([k, t]) => `<button class="opt ${cur.type === k ? 'on' : ''}" data-pick="${k}">${ic(t.icon)}<span><b>${t.name}</b><br><span class="small muted">${t.hint}</span></span></button>`).join('')}</div></div>
    <label class="field"><span>Ação A</span><select class="input" id="ch-a">${opt(cur.a || ms[0].id)}</select></label>
    <label class="field"><span>Ação B</span><select class="input" id="ch-b">${opt(cur.b || ms[1].id)}</select></label>
    <div class="field"><span>Meta</span>${chipsHTML('ch-n', [1, 2, 3, 4, 5], cur.n || 3, (n) => `${n}×`)}</div>
    <p class="preview">Recompensa: +${E.CHALLENGE_XP} XP, divididos pelos atributos das duas ações.</p>
    <button class="btn block mt" data-act="ch-save">${ic('check')} Assumir desafio</button>
    ${state.challenges?.[ws] ? '<button class="btn block quiet mt" data-act="ch-remove">Remover desafio</button>' : ''}`, (sh) => { pickOne($('#ch-type', sh)); pickOne($('#ch-n', sh)); });
}

// ------------------------------------------------------------------ Ficha

function medalSVG(pct) {
  const c = 2 * Math.PI * 56;
  const notches = Array.from({ length: 24 }, (_, i) => `<path transform="rotate(${i * 15} 66 66)" d="M66 2.5 V8" stroke="#a8743a" stroke-width="${i % 6 === 0 ? 3 : 1.4}"/>`).join('');
  return `<svg viewBox="0 0 132 132" aria-hidden="true">
    <circle cx="66" cy="66" r="62" fill="#0d1510" stroke="#6e4520" stroke-width="2"/>${notches}
    <circle cx="66" cy="66" r="56" fill="none" stroke="#1a2a20" stroke-width="7"/>
    <circle class="medal-arc" cx="66" cy="66" r="56" fill="none" stroke="url(#g-gold)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct)).toFixed(1)}" style="--c:${c.toFixed(1)}" transform="rotate(-90 66 66)"/>
    <circle cx="66" cy="66" r="47" fill="url(#g-bronze)" opacity=".25" stroke="#c9a24a" stroke-width="1"/>
    <path d="M66 22 l4 7 -4 7 -4 -7z M66 96 l4 7 -4 7 -4 -7z M22 66 l7 -4 7 4 -7 4z M96 66 l7 -4 7 4 -7 4z" fill="#c9a24a"/>
  </svg>`;
}

function viewFicha() {
  const t = E.totals(state);
  const li = E.levelInfo(t.total);
  const p = state.profile || {};
  const legacy = Object.keys(t.byAttr).filter((a) => !E.CORE_ATTRS.includes(a) && t.byAttr[a] > 0);
  const card = (a, i) => {
    const l = E.levelInfo(t.byAttr[a] || 0);
    return `<button class="attr" data-act="attr" data-a="${a}" style="--i:${i}">
      <div class="glyph">${gl(a)}</div><div class="an">${esc(E.attrName(a, state).toUpperCase())}</div>
      <div class="al">Nível ${l.level}</div><div class="bar thin grow-in"><i style="width:${l.pct * 100}%"></i></div>
      <div class="af">${l.into}/100 · faltam ${l.remaining}</div></button>`;
  };
  const ins = E.insights(state, today());
  let html = `<section class="card ornate hero">
    <div class="medal">${medalSVG(li.pct)}<div class="num">${li.level}</div></div>
    <div class="name">${esc(p.name || 'Aventureiro')}</div><div class="rank">${E.titleFor(li.level)}</div>
    <div class="bar thick grow-in"><i style="width:${li.pct * 100}%"></i></div>
    <div class="row small mt-s"><span class="grow left">${t.total} XP no total</span><span class="gold">${li.into}/100 · faltam ${li.remaining}</span></div>
  </section>
  <div class="section-title"><h2>Atributos</h2></div><div class="attrs">${E.CORE_ATTRS.map(card).join('')}</div>`;
  if (legacy.length) html += `<div class="section-title"><h2>Herdados da Trilha</h2></div><div class="attrs">${legacy.map(card).join('')}</div>`;

  const evo = Object.entries(ins.evo).filter(([, v]) => v.now || v.before).sort((a, b) => b[1].now - a[1].now);
  html += `<div class="section-title"><h2>Em que você evoluiu</h2></div><section class="card">${evo.length ? evo.map(([a, v]) => {
    const diff = v.now - v.before;
    return `<div class="stat-line"><span>${gl(a, 'sm')} ${esc(E.attrName(a, state))}</span><span><b class="gold">+${v.now}</b> <span class="small muted">28 dias${v.before ? ` · ${diff >= 0 ? '▲' : '▼'}${Math.abs(diff)}` : ''}</span></span></div>`;
  }).join('') : '<p class="muted">Seus primeiros registros aparecem aqui.</p>'}</section>`;

  html += `<div class="section-title"><h2>O que está funcionando</h2></div><section class="card">${ins.working.length ? ins.working.map((w) => `<div class="stat-line"><span>${ic(w.m.icon, 'sm')} ${esc(w.m.name)}</span><span class="gold">${Math.round(w.rate * 100)}%${w.streak > 1 ? ` · ${ic('flame', 'sm')}${w.streak}` : ''}</span></div>`).join('')
    : '<p class="muted">Com algumas semanas de registros, os hábitos com 70%+ de constância aparecem aqui.</p>'}
    ${ins.struggling.length ? `<hr class="divider"><p class="small muted">Pedindo ajuste: ${ins.struggling.map((s) => `<button class="link" data-act="mission-menu" data-id="${s.m.id}">${esc(s.m.name)}</button>`).join(', ')}</p>` : ''}</section>`;

  const rv = E.pendingReviews(state, today()).find((r) => r.kind === 'increase');
  const sug = E.suggestChallenge(state, today());
  html += `<div class="section-title"><h2>Próximo desafio</h2></div><section class="card ornate">`;
  if (rv) html += `<p><b>${esc(rv.m.name)}</b>: ${rv.stats.done}/${rv.stats.planned} e tranquilo. Proposta: ${rv.to}× por semana.</p><button class="btn small mt" data-act="tab" data-v="hoje">Ver proposta</button>`;
  else if (ins.struggling[0]) html += `<p><b>Retomada:</b> “${esc(ins.struggling[0].m.name)}” está em ${ins.struggling[0].done}/${ins.struggling[0].planned}. Outro dia, um gatilho mais fácil ou a versão menor por uma semana?</p><button class="btn small mt" data-act="mission-menu" data-id="${ins.struggling[0].m.id}">Ajustar</button>`;
  else if (state.challenges?.[weekStart(today())]) {
    const c = state.challenges[weekStart(today())];
    const pr = E.challengeProgress(state, c, weekStart(today()));
    html += `<p><b>${E.CHALLENGE_TYPES[c.type].name}</b> em andamento: ${pr.value}/${pr.goal}${pr.done ? ' — cumprido!' : ''}.</p><button class="btn small mt" data-act="tab" data-v="missoes">Ver desafio</button>`;
  } else if (sug) html += `<p><b>${E.CHALLENGE_TYPES[sug.type].name}:</b> ${esc(E.challengeText(state, sug))}</p><button class="btn small mt" data-act="ch-edit">Montar desafio</button>`;
  else html += '<p class="muted">Adicione ao menos duas missões para receber um desafio.</p>';
  html += `</section><p class="tiny muted center mt">Nível = XP acumulado (100 por nível). Dificuldade = histórico recente e esforço relatado. Cada atividade distribui seu XP pelos atributos que desenvolve.</p>`;
  return html;
}

function attrSheet(a) {
  const l = E.levelInfo(E.totals(state).byAttr[a] || 0);
  const contrib = [];
  for (const x of state.logs) { const v = E.logSplit(x)[a]; if (v) contrib.push({ x, v }); }
  contrib.sort((p, q) => q.x.ts - p.x.ts);
  const groups = {};
  for (const { x, v } of contrib) {
    const k = isHiddenLog(x) ? 'Escolhas de disciplina' : x.activity ? E.ACTIVITIES[x.activity].name : x.name;
    (groups[k] ||= { n: 0, xp: 0 }); groups[k].n++; groups[k].xp += v;
  }
  const g = Object.entries(groups).sort((p, q) => q[1].xp - p[1].xp);
  openSheet(`<div class="row"><span class="seal">${gl(a, 'lg')}</span><div class="grow"><h1>${esc(E.attrName(a, state))}</h1><div class="muted small">${esc(E.ATTR_INFO[a]?.hint || '')}</div></div></div>
    <div class="row mt"><b class="gold grow">Nível ${l.level}</b><span class="small">${l.into}/100 · faltam ${l.remaining} XP</span></div>
    <div class="bar thick mt-s grow-in"><i style="width:${l.pct * 100}%"></i></div>
    <div class="section-title"><h2>O que contribuiu</h2></div>
    ${g.length ? g.map(([n, v]) => `<div class="stat-line"><span>${esc(n)} <span class="muted small">×${v.n}</span></span><b class="gold">${v.xp} XP</b></div>`).join('') : '<p class="muted">Ainda sem registros.</p>'}
    ${contrib.length ? `<div class="section-title"><h2>Recentes</h2></div>${contrib.slice(0, 12).map(({ x, v }) => `<div class="log"><span class="t">${fmtDayShort(x.day)}</span><span class="grow">${esc(isHiddenLog(x) ? 'Escolha de disciplina' : x.name)}</span><span class="xp">+${v}</span></div>`).join('')}` : ''}`);
}

// ------------------------------------------------------------------ Histórico

function viewHistorico() {
  const d = today();
  const ws = ui.histWeek || weekStart(d);
  const hide = state.settings.hideSensitive && !ui.revealSensitive;
  const sum = E.weekSummary(state, ws, d, { hideSensitive: hide });
  const isCur = ws === weekStart(d);
  const maxXP = Math.max(1, ...Object.values(sum.xpBy));
  let html = `<section class="card ornate"><div class="wk-nav">
      <button class="icon-btn" data-act="hweek" data-v="-7" aria-label="Semana anterior">${ic('left')}</button>
      <div class="center"><h3>${isCur ? 'Esta semana' : 'Semana'}</h3><div class="small muted">${fmtDayShort(ws)} – ${fmtDayShort(addDays(ws, 6))}</div></div>
      <button class="icon-btn" data-act="hweek" data-v="7" ${isCur ? 'disabled' : ''} aria-label="Próxima semana">${ic('right')}</button></div>
    <hr class="divider">
    ${sum.lines.length ? sum.lines.map((l) => `<div class="summary-line">${esc(l.text)}</div>`).join('') : '<p class="muted">Sem registros nesta semana.</p>'}
    <hr class="divider">
    <div class="row small"><span class="grow">${plural(sum.count, 'registro')}</span><b class="gold">${sum.xp} XP</b></div>
    ${Object.entries(sum.xpBy).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([a, v]) => `<div class="row small mt-s">${gl(a, 'sm')}<span class="w96">${esc(E.attrName(a, state))}</span><div class="bar thin grow grow-in"><i style="width:${(v / maxXP) * 100}%"></i></div><span class="gold w44">${v}</span></div>`).join('')}
  </section>`;
  if (state.settings.hideSensitive) html += `<button class="btn small quiet mt" data-act="reveal">${ic(ui.revealSensitive ? 'eye-off' : 'eye', 'sm')} ${ui.revealSensitive ? 'Ocultar privados' : 'Mostrar privados'}</button>`;

  for (let i = 6; i >= 0; i--) {
    const day = addDays(ws, i);
    if (day > d) continue;
    const ag = E.agenda(state, day, d).filter((it) => it.m.kind !== 'once');
    const logs = state.logs.filter((l) => l.day === day).sort((a, b) => b.ts - a.ts);
    const free = E.isFree(state, day);
    const label = day === d ? 'Hoje' : day === addDays(d, -1) ? 'Ontem' : fmtDayLong(day);
    if (!ag.length && !logs.length && !free) { html += `<div class="day-h"><span>${label}</span><span class="tiny muted">sem missão</span></div>`; continue; }
    html += `<div class="day-h"><span>${label}</span>${free ? '<span class="st livre">Dia livre</span>' : ''}</div><section class="card compact">`;
    if (ag.length) html += `<div class="chips status-row">${ag.map((it) => `<span class="row gap6 small">${esc(shortName(it.m))} ${statusTag(it.status)}</span>`).join('')}</div>`;
    html += logs.map((l) => `<div class="log"><span class="t">${fmtTime(l.ts)}</span><span class="grow">${esc(isHiddenLog(l) ? 'Escolha de disciplina' : l.name)}${l.trigger ? `<span class="small muted"> · ${esc(l.trigger)}</span>` : ''}${l.minutes && l.type !== 'focus' ? `<span class="small muted"> · ${l.minutes} min</span>` : ''}${l.intensity ? ` <span class="tag">${E.INTENSITY[l.intensity].label.toLowerCase()}</span>` : ''}${l.type === 'small' ? ' <span class="tag">menor</span>' : ''}${l.bonus ? ' <span class="tag">extra</span>' : ''}</span>
      <span class="xp ${l.xp ? '' : 'zero'}">${l.xp ? `+${l.xp}` : '0'}</span>
      ${l.type === 'challenge' ? '' : `<button class="icon-btn sm" data-act="undo-log" data-id="${esc(l.id)}" aria-label="Desfazer">${ic('undo', 'sm')}</button>`}</div>`).join('');
    html += '</section>';
  }
  return html;
}

// ------------------------------------------------------------------ Ajustes, backup e migração

function isStandalone() {
  return window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}

function settingsSheet() {
  const p = E.normProfile(state.profile);
  const mig = state.migration;
  const mods = Object.entries(p.training.mods || {}).filter(([k]) => E.ACTIVITIES[k]);
  openSheet(`<h1 id="settings-open">Ajustes</h1>
    <div class="section-title"><h2>Atividades físicas</h2></div>
    ${mods.length ? `<section class="card list">${mods.map(([k, c]) => {
      const days = E.modalityDays(p, c);
      const nPlans = Object.values(c.plan || {}).filter((x) => x.name || x.items).length;
      return `<button class="mission row-btn" data-act="modality" data-k="${k}"><span class="ico">${ic(E.ACTIVITIES[k].icon)}</span><span class="body"><span class="name">${E.ACTIVITIES[k].name}</span><span class="sub">${days.length}×/sem · ${fmtDays(days)} · ${c.minutes || E.ACTIVITIES[k].minutes} min${nPlans ? ` · ${plural(nPlans, 'treino')}` : ''}</span></span>${ic('right', 'sm')}</button>`;
    }).join('')}</section>` : '<p class="small muted">Nenhuma atividade física na rotina.</p>'}
    <button class="btn block ghost mt" data-act="modality">${ic('plus')} Adicionar atividade</button>

    <div class="section-title"><h2>Vontades acompanhadas</h2></div>
    ${E.TRACKABLE.map((k) => `<div class="toggle"><span>${ic(E.IMPULSES[k].icon, 'sm')} ${E.IMPULSES[k].label}${E.IMPULSES[k].sensitive ? ' <span class="tag">privado</span>' : ''}</span><button class="switch ${p.track[k] ? 'on' : ''}" data-act="track" data-k="${k}" data-on="${p.track[k] ? 0 : 1}" role="switch" aria-checked="${!!p.track[k]}" aria-label="${E.IMPULSES[k].label}"></button></div>`).join('')}
    <div class="toggle"><span>Ocultar cigarro e álcool nos resumos</span><button class="switch ${state.settings.hideSensitive ? 'on' : ''}" data-act="set" data-k="hideSensitive" role="switch" aria-checked="${!!state.settings.hideSensitive}" aria-label="Ocultar detalhes"></button></div>

    <div class="section-title"><h2>Perfil e plano</h2></div>
    <button class="btn block ghost" data-act="redo-onb">${ic('scroll')} Rever respostas e plano</button>

    <div class="section-title"><h2>Animações</h2></div>
    <div class="toggle"><span>Reduzir movimento<br><span class="tiny muted">O ajuste do iPhone é sempre respeitado.</span></span><button class="switch ${state.settings.motion === 'reduce' ? 'on' : ''}" data-act="motion" role="switch" aria-checked="${state.settings.motion === 'reduce'}" aria-label="Reduzir movimento"></button></div>

    <div class="section-title"><h2>Backup</h2></div>
    <p class="small muted">Seus dados ficam só neste aparelho. Exporte de vez em quando e guarde no app Arquivos.</p>
    <div class="btn-row mt"><button class="btn" data-act="export">${ic('download')} Exportar</button><button class="btn ghost" data-act="import">${ic('upload')} Importar</button></div>
    <button class="btn block quiet mt" data-act="paste-import">Colar dados (texto)</button>
    <input type="file" id="import-file" accept="application/json,.json,text/plain" hidden>

    <div class="section-title"><h2>Migração da Trilha</h2></div>
    <p class="small">${mig ? `<b class="gold">Migração realizada</b> em ${new Date(mig.at).toLocaleDateString('pt-BR')}: ${mig.logs ?? '—'} registros e ${mig.missions ?? '—'} missões.` : '<b class="gold">Compatibilidade preparada</b>, migração ainda não realizada.'}</p>
    <button class="btn block quiet mt" data-act="migration-help">Como trazer os dados da Trilha</button>

    <div class="section-title"><h2>Mais</h2></div>
    <button class="btn block quiet" data-act="${S.isDemo() ? 'exit-demo' : 'open-demo'}">${S.isDemo() ? 'Sair da demonstração' : 'Abrir demonstração'}</button>
    <button class="btn block danger mt" data-act="wipe">Apagar dados deste aparelho</button>
    <p class="tiny muted center mt">Crônica ${VERSION} · ${isStandalone() ? 'instalado · funciona offline' : 'no Safari: Compartilhar → Adicionar à Tela de Início'}</p>`, (sh) => {
    $('#import-file', sh).addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) handleImport(await f.text()); });
  });
}

async function exportBackup() {
  const json = JSON.stringify(E.makeBackup(state), null, 1);
  const name = `cronica-backup-${today()}.json`;
  let file = null;
  try { file = new File([json], name, { type: 'application/json' }); } catch {}
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Backup do Crônica' }); toastText('Backup pronto. Guarde no app Arquivos.'); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toastText('Backup exportado.');
}

let pendingImport = null;
function handleImport(text) {
  const p = E.parseBackup(text, today());
  if (!p.ok) { openSheet(`<h1>Não deu para importar</h1><p>${esc(p.errors.join(' '))}</p><button class="btn block mt" data-act="sheet-close">Ok</button>`); return; }
  const preview = E.mergeState(state, p.state);
  pendingImport = p.state;
  const can = preview.added || preview.missionsAdded;
  openSheet(`<h1>Importar ${p.kind === 'trilha' ? 'dados da Trilha' : 'backup'}</h1>
    <div class="stat-line"><span>Registros no arquivo</span><b>${p.state.logs.length}</b></div>
    <div class="stat-line"><span>Novos</span><b class="gold">${preview.added}</b></div>
    <div class="stat-line"><span>Já existentes (ignorados)</span><b>${preview.skipped}</b></div>
    <div class="stat-line"><span>Missões novas</span><b>${preview.missionsAdded}</b></div>
    <div class="stat-line"><span>XP que entra</span><b class="gold">+${E.totals(preview.state).total - E.totals(state).total}</b></div>
    ${p.warnings.length ? `<p class="small muted mt-s">${esc(p.warnings.slice(0, 3).join(' '))}</p>` : ''}
    ${p.kind === 'trilha' ? '<p class="small mt-s">Missões antigas entram pausadas. O XP e os atributos antigos são preservados.</p>' : ''}
    <button class="btn block mt" data-act="import-confirm" ${can ? '' : 'disabled'}>${can ? 'Importar' : 'Nada novo para importar'}</button>
    <button class="btn block quiet mt" data-act="sheet-close">Cancelar</button>`);
}

function migrationHelp() {
  const bm = "javascript:(()=>{const d=localStorage.getItem('trilha-v1');if(!d){alert('Nada salvo como trilha-v1 neste navegador.');return}navigator.clipboard.writeText(d).then(()=>alert('Dados da Trilha copiados. Abra o Crônica: Ajustes, Colar dados.'),()=>prompt('Copie este texto:',d))})()";
  openSheet(`<h1>Trazer dados da Trilha</h1>
    <p class="small">O Crônica lê o formato <code>trilha-v1</code>, mas está em outro endereço e não consegue ler o armazenamento do endereço antigo. No iPhone, o app da Tela de Início também guarda dados separado do Safari.</p>
    <p class="small mt"><b class="gold">1.</b> Se a Trilha tiver exportação: exporte e use <i>Importar</i>.</p>
    <p class="small mt"><b class="gold">2.</b> Se você usava pelo Safari: crie um favorito, troque o endereço dele por este atalho, abra a Trilha no Safari e toque no favorito. Depois: <i>Colar dados</i>.</p>
    <textarea class="input tiny mt-s" readonly rows="4">${esc(bm)}</textarea>
    <button class="btn block ghost mt-s" data-act="copy" data-text="${esc(bm)}">Copiar atalho</button>
    <p class="small muted mt">Importar o mesmo conteúdo duas vezes não duplica XP.</p>`);
}

function pasteImportSheet() {
  openSheet(`<h1>Colar dados</h1><p class="small muted">Cole um backup do Crônica ou o conteúdo de <code>trilha-v1</code>.</p>
    <textarea class="input mt-s" id="paste-json" rows="8" placeholder='{"missions":[...],"logs":[...]}'></textarea>
    <button class="btn block mt" data-act="paste-go">Verificar</button>`);
}

// ------------------------------------------------------------------ conversa inicial

const STEPS = ['intro', 'prioridades', 'facil', 'dificil', 'treino', 'dias', 'fimdesemana', 'tempo', 'vontades', 'ajustes', 'plano'];

function startOnboarding(profile) {
  const base = { name: '', priorities: [], easy: [], hard: [], workDays: [], periods: [], weekendDifferent: null, weekendPeriods: [], timeNormal: null, timeBusy: null, training: { mods: {}, period: null }, track: {}, variants: {}, removed: [] };
  const p = profile ? E.normProfile(clone(profile)) : {};
  onb = { step: 0, p: { ...base, ...p }, editing: !!profile?.onboarded };
  onb.p.training = { ...base.training, ...(onb.p.training || {}), mods: { ...(onb.p.training?.mods || {}) } };
  onb.p.removed = onb.p.removed || onb.p.removedTemplates || [];
  onb.p.variants ||= {};
  persistOnb();
}

function areaOpts(sel, key, max) {
  return `<div class="opt-list">${E.AREA_KEYS.map((a) => {
    const i = sel.indexOf(a);
    return `<button class="opt ${i >= 0 ? 'on' : ''}" data-act="onb-toggle" data-k="${key}" data-v="${a}" ${max ? `data-max="${max}"` : ''}>
      <span class="ico">${ic(E.AREAS[a].icon)}</span><span>${E.AREAS[a].label}</span>${i >= 0 ? `<span class="badge">${max ? i + 1 : '✓'}</span>` : ''}</button>`;
  }).join('')}</div>`;
}
const chipSet = (key, values, sel, labels, multi = true) => `<div class="chips">${values.map((v) => {
  const on = multi ? (sel || []).includes(v) : sel === v;
  return `<button class="chip ${labels === WD_SHORT ? 'day' : ''} ${on ? 'on' : ''}" data-act="onb-chip" data-k="${key}" data-v="${v}" data-multi="${multi ? 1 : 0}" data-num="${typeof v === 'number' ? 1 : 0}">${labels ? (typeof labels === 'function' ? labels(v) : labels[v]) : v}</button>`;
}).join('')}</div>`;

const getPath = (o, path) => path.split('.').reduce((a, k) => (a ? a[k] : undefined), o);
function setPath(o, path, v) { const ks = path.split('.'); let t = o; for (const k of ks.slice(0, -1)) t = t[k] ||= {}; t[ks[ks.length - 1]] = v; }

function onbRelevant(step) {
  if (step !== 'ajustes') return true;
  const s = new Set([...(onb.p.priorities || []), ...(onb.p.hard || [])]);
  return s.has('hidratacao') || s.has('alimentacao') || s.has('sono') || s.has('recuperacao');
}

function renderOnboarding() {
  const step = STEPS[onb.step];
  const p = onb.p;
  let q = '', hint = '', body = '', next = 'Continuar', canSkip = true, canNext = true;
  switch (step) {
    case 'intro':
      return `<div class="onb enter"><div class="content splash">
        <div class="big-crest" aria-hidden="true"></div>
        <h1>Crônica</h1>
        <p class="hint mt">Pequenas ações de saúde e performance, registradas como uma jornada. Algumas perguntas curtas — uma por tela — e o seu primeiro plano fica pronto.</p>
        <label class="field left"><span>Como quer ser chamado? (opcional)</span><input class="input" id="onb-name" maxlength="30" value="${esc(p.name || '')}" placeholder="Seu nome"></label>
      </div>
      <div class="nav col">
        <button class="btn block" data-act="onb-next">${onb.editing ? 'Rever respostas' : 'Começar'}</button>
        ${onb.editing ? '<button class="btn block quiet" data-act="onb-cancel">Cancelar</button>' : `<div class="row center-x"><button class="link" data-act="open-demo">Ver demonstração</button><button class="link" data-act="onb-import">Restaurar backup</button></div>`}
      </div><input type="file" id="import-file-onb" accept="application/json,.json,text/plain" hidden></div>`;
    case 'prioridades':
      q = 'Quais são suas três prioridades agora?';
      hint = 'Toque na ordem de importância. A primeira pesa mais.';
      body = areaOpts(p.priorities, 'priorities', 3);
      canNext = p.priorities.length > 0;
      break;
    case 'facil':
      q = 'O que você já faz com facilidade?';
      hint = 'Pontos fortes viram registro rápido, sem ocupar suas prioridades.';
      body = areaOpts(p.easy, 'easy');
      break;
    case 'dificil':
      q = 'E o que é difícil de manter?';
      hint = 'Ex.: “treino eu mantenho, mas esqueço de beber água”. Isso muda a ordem do plano.';
      body = areaOpts(p.hard, 'hard');
      break;
    case 'treino': {
      q = 'Quais atividades físicas você faz hoje?';
      hint = 'Marque as que você pratica e quantas vezes por semana. O treino de cada dia pode ser cadastrado depois, em Ajustes.';
      const mods = p.training.mods;
      body = `<div class="opt-list">${E.EXERCISES.filter((k) => k !== 'mobilidade').map((k) => {
        const on = !!mods[k];
        const c = mods[k] || {};
        return `<div class="mod ${on ? 'on' : ''}"><button class="opt ${on ? 'on' : ''}" data-act="onb-mod" data-k="${k}"><span class="ico">${ic(E.ACTIVITIES[k].icon)}</span><span>${E.ACTIVITIES[k].name}</span>${on ? '<span class="badge">✓</span>' : ''}</button>
          ${on ? `<div class="mod-cfg ${ui.justMod === k ? 'opening' : ''}">
            <div class="lbl">Vezes por semana</div>${chipSet(`training.mods.${k}.perWeek`, [1, 2, 3, 4, 5, 6, 7], c.days?.length || c.perWeek, (v) => `${v}×`, false)}
            <div class="lbl">Dias (opcional)</div>${chipSet(`training.mods.${k}.days`, WEEK, c.days || [], WD_SHORT)}
            <div class="lbl">Duração típica</div>${chipSet(`training.mods.${k}.minutes`, [...new Set([30, 45, 60, 75, 90, E.ACTIVITIES[k].minutes])].sort((a, b) => a - b), c.minutes, (v) => `${v} min`, false)}
          </div>` : ''}</div>`;
      }).join('')}</div>`;
      next = Object.keys(mods).length ? 'Continuar' : 'Não pratico agora';
      break;
    }
    case 'dias':
      q = 'Quais dias e períodos funcionam para você?';
      hint = 'O plano só marca missões nesses dias. Os outros não quebram sequências.';
      body = `<div class="field"><span>Dias</span>${chipSet('workDays', WEEK, p.workDays, WD_SHORT)}</div>
        <div class="field"><span>Períodos</span>${chipSet('periods', ['manha', 'tarde', 'noite'], p.periods, PERIOD_LABEL)}</div>`;
      canNext = p.workDays.length > 0 && p.periods.length > 0;
      break;
    case 'fimdesemana':
      q = 'Seus fins de semana são diferentes?';
      body = `<div class="opt-list">
        <button class="opt ${p.weekendDifferent === false ? 'on' : ''}" data-act="onb-set" data-k="weekendDifferent" data-v="0">${ic('sun')} Não, a rotina é parecida</button>
        <button class="opt ${p.weekendDifferent === true ? 'on' : ''}" data-act="onb-set" data-k="weekendDifferent" data-v="1">${ic('moon')} Sim, são diferentes</button></div>`;
      if (p.weekendDifferent) body += `<div class="field"><span>Períodos que funcionam no fim de semana</span>${chipSet('weekendPeriods', ['manha', 'tarde', 'noite'], p.weekendPeriods, PERIOD_LABEL)}</div>`;
      canNext = p.weekendDifferent != null;
      break;
    case 'tempo':
      q = 'Quanto tempo você tem por dia?';
      hint = 'Para missões que pedem tempo próprio (foco, recuperação, organização). O treino não entra nessa conta.';
      body = `<div class="field"><span>Dia normal</span>${chipSet('timeNormal', [5, 10, 20, 30, 45], p.timeNormal, (v) => `${v} min`, false)}</div>
        <div class="field"><span>Dia corrido</span>${chipSet('timeBusy', [2, 5, 10], p.timeBusy, (v) => `${v} min`, false)}</div>`;
      canNext = p.timeNormal != null;
      break;
    case 'vontades':
      q = 'Quer acompanhar alguma vontade?';
      hint = 'Opções independentes e desligadas por padrão. Um toque registra quando você teve vontade e escolheu diferente. Não há meta de sentir vontade, e nenhum XP é retirado por recaídas.';
      body = E.TRACKABLE.map((k) => `<div class="toggle"><span>${ic(E.IMPULSES[k].icon, 'sm')} ${E.IMPULSES[k].label}${E.IMPULSES[k].sensitive ? ' <span class="tag">privado</span>' : ''}</span><button class="switch ${p.track[k] ? 'on' : ''}" data-act="onb-track" data-k="${k}" role="switch" aria-checked="${!!p.track[k]}" aria-label="${E.IMPULSES[k].label}"></button></div>`).join('')
        + `<div class="toggle"><span>Ocultar cigarro e álcool nos resumos</span><button class="switch ${state.settings.hideSensitive ? 'on' : ''}" data-act="set" data-k="hideSensitive" role="switch" aria-checked="${!!state.settings.hideSensitive}" aria-label="Ocultar nos resumos"></button></div>`;
      break;
    case 'ajustes': {
      q = 'Só alguns detalhes práticos';
      hint = 'Gatilhos reais funcionam melhor que lembretes genéricos.';
      const s = new Set([...(p.priorities || []), ...(p.hard || [])]);
      if (s.has('hidratacao')) {
        const opts = ['Na primeira pausa do expediente', 'Ao sentar para trabalhar', 'Ao voltar do almoço', 'Antes do treino', 'Ao chegar em casa', 'Ao acordar'];
        if (!p.waterTriggers) p.waterTriggers = E.defaultWaterTriggers(p).slice(0, (p.priorities[0] === 'hidratacao' || p.hard.includes('hidratacao')) ? 2 : 1);
        body += `<div class="field"><span>Quando beber água?</span><div class="chips">${opts.map((o) => `<button class="chip ${p.waterTriggers.includes(o) ? 'on' : ''}" data-act="onb-chip" data-k="waterTriggers" data-v="${esc(o)}" data-multi="1">${esc(o)}</button>`).join('')}</div>
          <p class="tiny muted mt-s">Cada gatilho cumprido vale 5 XP. Beber mais vezes fica no histórico, sem pontos extras.</p></div>`;
      }
      if (s.has('alimentacao')) {
        if (!p.saladDays) { const c = (p.workDays.length ? p.workDays : [1, 2, 3, 4, 5]).filter((d) => d >= 1 && d <= 5); p.saladDays = c.length >= 4 ? [c[1], c[3]] : c.slice(0, 2); }
        body += `<div class="field"><span>Salada no almoço: quais dias? (comece com 2)</span>${chipSet('saladDays', WEEK, p.saladDays, WD_SHORT)}</div>`;
      }
      if (s.has('sono') || s.has('recuperacao')) {
        body += `<label class="field"><span>Horário para começar a desacelerar</span><input class="input" type="time" data-onb-input="windDown" value="${esc(p.windDown || '22:30')}"></label>`;
        if (p.weekendDifferent) body += `<label class="field"><span>No fim de semana</span><input class="input" type="time" data-onb-input="windDownWeekend" value="${esc(p.windDownWeekend || '23:30')}"></label>`;
      }
      break;
    }
    case 'plano': {
      const plan = planFromDraft();
      q = 'Seu primeiro plano';
      canSkip = false;
      next = onb.editing ? 'Salvar plano' : 'Começar minha Crônica';
      const cat = E.catalog(draftProfile());
      body = `<p class="plan-sentence">${esc(plan.summary)}</p>
        <p class="small muted mt-s">Troque ou remova qualquer sugestão. O XP de cada uma vem do tipo de atividade.</p>
        <section class="card list mt">${plan.all.map((m) => {
          const removed = p.removed.includes(m.template);
          const swappable = m.area && m.area !== 'treino' && cat[m.area]?.length > 1 && !m.impulse;
          return `<div class="mission ${removed ? 'faded' : ''}"><span class="ico">${ic(m.icon)}</span><div class="body">
            <div class="name">${esc(m.name)}</div>
            <div class="sub"><span>${kindLabel(m)}</span><span class="gold">${isExercise(m) ? '~' : '+'}${m.xp} XP</span></div>
            <p class="small mt-s">${esc(m.criterion)}</p><p class="tiny muted">${esc(m.reason)}</p>
            <div class="row mt-s">${swappable && !removed ? `<button class="btn small ghost" data-act="onb-swap" data-area="${m.area}">Trocar</button>` : ''}
            <button class="btn small quiet" data-act="onb-remove" data-t="${m.template}">${removed ? 'Incluir' : 'Remover'}</button></div></div></div>`;
        }).join('')}</section>`;
      break;
    }
  }
  return `<div class="onb ${onb.anim ? 'enter' : ''}">
    <div class="progress" aria-label="Passo ${onb.step} de ${STEPS.length - 1}">${STEPS.slice(1).map((_, i) => `<i class="${i < onb.step ? 'on' : ''}"></i>`).join('')}</div>
    <div class="content"><div class="q">${q}</div>${hint ? `<p class="hint">${hint}</p>` : ''}${body}</div>
    <div class="nav">
      <button class="btn quiet narrow" data-act="onb-back" aria-label="Voltar">${ic('left')}</button>
      ${canSkip ? '<button class="btn quiet narrow" data-act="onb-skip">Pular</button>' : ''}
      <button class="btn" data-act="onb-next" ${canNext ? '' : 'disabled'}>${next}</button>
    </div></div>`;
}

function draftProfile() {
  const p = clone(onb.p);
  if (!p.workDays.length) p.workDays = [1, 2, 3, 4, 5];
  if (!p.periods.length) p.periods = ['manha', 'tarde'];
  if (p.timeNormal == null) p.timeNormal = 20;
  if (p.timeBusy == null) p.timeBusy = 5;
  if (p.weekendDifferent == null) p.weekendDifferent = false;
  for (const [k, c] of Object.entries(p.training.mods)) if (!c.perWeek && !c.days?.length) p.training.mods[k] = { ...c, perWeek: 2 };
  return p;
}

function planFromDraft() {
  const p = draftProfile();
  const plan = E.generatePlan(p, today());
  const kept = plan.missions.filter((m) => !p.removed.includes(m.template));
  return { all: plan.missions, missions: kept, summary: E.planSummary(p, kept) };
}

function onbNav(dir) {
  let s = onb.step + dir;
  while (s > 0 && s < STEPS.length - 1 && !onbRelevant(STEPS[s])) s += dir;
  if (dir < 0 && onb.step === 0) return;
  onb.step = Math.max(0, Math.min(STEPS.length - 1, s));
  onb.anim = true;
  persistOnb(); render(); onb.anim = false;
  window.scrollTo(0, 0);
}

function finishOnboarding() {
  const p = draftProfile();
  const plan = planFromDraft();
  const profile = { ...p, removedTemplates: p.removed };
  delete profile.removed;
  const wasEditing = onb.editing;
  onb = null; persistOnb();
  view = 'hoje';
  commit(E.applyPlan(state, { missions: plan.missions }, profile));
  toastText(wasEditing ? 'Plano atualizado. Histórico preservado.' : 'Sua Crônica começou. Boa jornada!');
}

// ------------------------------------------------------------------ demonstração

function demoState() {
  const p = { name: 'Demonstração', priorities: ['hidratacao', 'alimentacao', 'sono'], easy: ['treino'], hard: ['hidratacao'], workDays: [1, 2, 3, 4, 5], periods: ['manha', 'tarde'], weekendDifferent: false, timeNormal: 20, timeBusy: 5,
    training: { mods: { musculacao: { days: [1, 3, 5], minutes: 60, plan: { 1: { name: 'Treino A — Peito e tríceps', items: 'Supino reto 4×8\nSupino inclinado 3×10\nTríceps corda 3×12' }, 3: { name: 'Treino B — Costas e bíceps', items: 'Puxada 4×10\nRemada 3×10\nRosca direta 3×12' }, 5: { name: 'Treino C — Pernas', items: 'Agachamento 4×8\nLeg press 3×12\nPanturrilha 4×15' } } }, luta: { days: [2, 4], minutes: 60 } }, },
    track: { cigarro: true, doce: true }, windDown: '22:30', onboarded: true };
  const t = today();
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(t, -24)), p);
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const ints = ['leve', 'moderada', 'intensa'];
  for (let i = 24; i >= 1; i--) {
    const d = addDays(t, -i);
    for (const m of s.missions) {
      if (!E.isScheduled(s, m, d)) continue;
      const base = new Date(d + 'T09:00:00').getTime();
      if (m.triggers) m.triggers.forEach((_, k) => { if (rnd() < 0.75) s = E.logAction(s, { missionId: m.id, day: d, now: base + k * 5 * 3600e3, triggerIndex: k }).state; });
      else if (rnd() < 0.75) s = E.logAction(s, { missionId: m.id, day: d, now: base + 3 * 3600e3, intensity: ints[Math.floor(rnd() * 3)], meta: { effort: rnd() < 0.6 ? 'tranquilo' : 'ok' } }).state;
    }
    if (rnd() < 0.35) s = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: d, now: new Date(d + 'T20:00:00').getTime() }).state;
    if (rnd() < 0.3) s = E.logAction(s, { missionId: 'tpl-resist-doce', day: d, now: new Date(d + 'T16:00:00').getTime() }).state;
  }
  s.settings.demo = true;
  return s;
}

// ------------------------------------------------------------------ eventos

document.addEventListener('input', (e) => {
  const k = e.target.dataset?.onbInput;
  if (k && onb) { onb.p[k] = e.target.value; persistOnb(); }
  if (e.target.id === 'onb-name' && onb) { onb.p.name = e.target.value; persistOnb(); }
});

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-act]');
  if (!t) return;
  const act = t.dataset.act;
  const h = handlers[act];
  if (h) { e.preventDefault(); h(t, t.dataset.id); }
});

function completeAction(t, id) {
  const m = E.findMission(state, id);
  if (!m) return;
  if (isExercise(m) && t.dataset.variant !== 'small') { workoutSheet(id); return; }
  if (!guard('c' + id)) return;
  if (t.dataset.close) closeSheet();
  doLog({ missionId: id, variant: t.dataset.variant }, t.dataset.close ? $(`.seal[data-id="${id}"]`) || t : t);
}

const handlers = {
  'sheet-close': () => closeSheet(),
  tab: (t) => {
    closeSheet();
    if (view === t.dataset.v) { window.scrollTo({ top: 0, behavior: A.reduced() ? 'auto' : 'smooth' }); return; } // mesma aba: volta ao topo
    view = t.dataset.v; render(); window.scrollTo(0, 0);
  },
  settings: () => settingsSheet(),
  more: () => { ui.showMore = !ui.showMore; render(); },
  'hide-install': () => commit({ ...state, settings: { ...state.settings, hideInstall: true } }),

  complete: completeAction,
  'workout-done': (t, id) => {
    const sh = openSheetEl();
    const minutes = Number(picked($('#w-min', sh)));
    const intensity = picked($('#w-int', sh));
    closeSheet();
    doLog({ missionId: id, minutes, intensity, variant: t.dataset.variant }, $(`.seal[data-id="${id}"]`) || $('.next .btn'));
  },
  quick: (t, id) => {
    if (!guard('q' + id)) return;
    if (t.dataset.close) closeSheet();
    doLog({ missionId: id }, t.dataset.close ? $('[data-act="impulses"]') || t : t);
  },
  trigger: (t, id) => { if (guard('t' + id + t.dataset.idx)) doLog({ missionId: id, triggerIndex: Number(t.dataset.idx) }, t); },
  'undo-trigger': (t, id) => {
    const lid = `t:${id}:${today()}:${t.dataset.idx}`;
    const l = state.logs.find((x) => x.id === lid);
    if (l) confirmSheet('Desfazer registro?', `“${esc(l.name)} — ${esc(l.trigger)}” (+${l.xp} XP). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id: lid });
  },
  'undo-mission': (t, id) => {
    const l = E.completionOf(state, id, today()) || state.logs.find((x) => x.missionId === id && x.type === 'complete');
    if (l) confirmSheet('Desfazer conclusão?', `“${esc(l.name)}” (+${l.xp} XP). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id: l.id });
  },
  'undo-log': (t, id) => {
    const l = state.logs.find((x) => x.id === id);
    if (l) confirmSheet('Desfazer registro?', `“${esc(isHiddenLog(l) ? 'Escolha de disciplina' : l.name)}” em ${fmtDayShort(l.day)} (+${l.xp} XP). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id });
  },
  'undo-confirm': (t, id) => { closeSheet(); undo(id); },
  'toast-undo': (t, id) => { closeToast(); undo(id); },
  context: (t, id) => { closeToast(); contextSheet(id); },
  'context-save': (t, id) => {
    const sh = openSheetEl();
    const meta = { context: pickedAll($('#cx', sh)), note: $('#cx-note', sh).value.trim() || undefined };
    closeSheet(); commit(E.updateLogMeta(state, id, meta)); toastText('Contexto salvo.');
  },

  'mission-menu': (t, id) => missionMenu(id),
  resched: (t, id) => {
    closeSheet();
    commit(E.reschedule(state, id, today(), t.dataset.to));
    toastText(`Reagendada para ${WD_SHORT[weekday(t.dataset.to)].toLowerCase()} (${fmtDayShort(t.dataset.to)}). A sequência continua.`);
  },
  'mission-free': (t, id) => { closeSheet(); commit(E.markMissionFree(state, id, today())); toastText('Liberada hoje. A sequência continua.'); },
  'clear-mark': (t, id) => { closeSheet(); commit(E.clearMark(state, id, today())); },
  'toggle-free': () => { const d = today(); commit(E.setFreeDay(state, d, !E.isFree(state, d))); },
  'toggle-busy': () => { const d = today(); commit(E.setBusy(state, d, !E.isBusy(state, d))); if (openSheetEl()) busySheet(); },
  busy: () => busySheet(),

  focus: (t, id) => focusSheet(id),
  'focus-start': (t, id) => {
    const sh = openSheetEl();
    const minutes = Number(picked($('#f-min', sh)) || 10);
    const task = $('#f-task', sh).value.trim();
    const now = Date.now();
    const next = clone(state);
    next.timer = { id: uid('tm'), missionId: id, task, minutes, startedAt: now, endsAt: now + minutes * 60000 };
    next.settings.lastTask = task;
    closeSheet(); view = 'hoje'; commit(next); window.scrollTo(0, 0);
  },
  'timer-cancel': () => confirmSheet('Interromper o bloco?', 'O bloco não será registrado. Dá para começar outro mais curto.', 'Interromper', 'timer-cancel-ok'),
  'timer-cancel-ok': () => { closeSheet(); commit({ ...state, timer: null }); },

  activity: () => activitySheet(),
  'activity-save': () => {
    const sh = openSheetEl();
    const key = picked($('#a-key', sh));
    const ex = E.ACTIVITIES[key].group === 'exercicio';
    const opts = { activity: { key, minutes: Number(picked($('#a-min', sh))), intensity: ex ? picked($('#w-int', sh)) : undefined } };
    closeSheet();
    if (guard('a' + key)) doLog(opts, $('[data-act="activity"]'));
  },
  impulses: () => impulsesSheet(),
  'free-log': () => freeLogSheet(),
  'free-save': () => {
    const sh = openSheetEl();
    const name = $('#fl-name', sh).value.trim();
    if (!name) { A.shake($('#fl-name', sh)); $('#fl-name', sh).focus(); toastText('Descreva o que você fez ou toque em uma sugestão.'); return; }
    const cat = picked($('#fl-cat', sh));
    closeSheet();
    doLog({ free: { name, cat } }, $('[data-act="free-log"]'));
  },

  'rv-effort': (t, id) => commit(E.setReviewEffort(state, id, t.dataset.ws, t.dataset.e)),
  rv: (t, id) => {
    const dec = t.dataset.d;
    commit(E.applyReview(state, id, t.dataset.ws, dec));
    const m = E.findMission(state, id);
    toastText(dec === 'increase' ? `Novo ritmo: ${m.days.length}× por semana (${fmtDays(m.days)}).` : dec === 'reduce' ? `Ajustado para ${m.days.length}× por semana.` : 'Mantido. Constância vale mais que volume.');
  },
  'rv-swap': (t, id) => {
    const m = E.findMission(state, id);
    openSheet(`<h1>Trocar dia</h1><p class="muted small">Qual dia não funcionou e qual tentar no lugar?</p>
      <div class="field"><span>Sai</span>${chipsHTML('sw-from', m.days, null, (d) => WD_SHORT[d], 'day')}</div>
      <div class="field"><span>Entra</span>${chipsHTML('sw-to', WEEK.filter((d) => !m.days.includes(d)), null, (d) => WD_SHORT[d], 'day')}</div>
      <button class="btn block mt" data-act="rv-swap-ok" data-id="${id}" data-ws="${t.dataset.ws}">Trocar</button>`, (sh) => { pickOne($('#sw-from', sh)); pickOne($('#sw-to', sh)); });
  },
  'rv-swap-ok': (t, id) => {
    const sh = openSheetEl();
    const from = picked($('#sw-from', sh)), to = picked($('#sw-to', sh));
    if (from == null || to == null) { toastText('Escolha os dois dias.'); return; }
    closeSheet(); commit(E.applyReview(state, id, t.dataset.ws, 'swap-day', { from: Number(from), to: Number(to) }));
  },
  'rv-trigger': (t, id) => {
    const m = E.findMission(state, id);
    openSheet(`<h1>Gatilho mais conveniente</h1><p class="muted small">Ligue a missão a algo que já acontece no seu dia.</p>
      <label class="field"><span>Novo gatilho</span><input class="input" id="rv-trig" value="${esc(m.criterion)}" placeholder="Ex.: pedir salada junto com o prato"></label>
      <button class="btn block mt" data-act="rv-trigger-ok" data-id="${id}" data-ws="${t.dataset.ws}">Salvar</button>`);
  },
  'rv-trigger-ok': (t, id) => { const v = $('#rv-trig', openSheetEl()).value.trim(); closeSheet(); commit(E.applyReview(state, id, t.dataset.ws, 'trigger', { trigger: v })); },

  'ch-accept': (t) => { commit(E.setChallenge(state, weekStart(today()), JSON.parse(t.dataset.c), today())); toastText('Desafio assumido! Ele conta o que você já registra.'); },
  'ch-edit': () => challengeSheet(),
  'ch-save': () => {
    const sh = openSheetEl();
    const a = $('#ch-a', sh).value, b = $('#ch-b', sh).value;
    if (a === b) { toastText('Escolha duas ações diferentes.'); return; }
    const c = { type: picked($('#ch-type', sh)) || 'dupla', a, b, n: Number(picked($('#ch-n', sh)) || 3) };
    closeSheet(); commit(E.setChallenge(state, weekStart(today()), c, today()));
    toastText('Desafio assumido! Ele conta o que você já registra.');
  },
  'ch-remove': () => { closeSheet(); commit(E.setChallenge(state, weekStart(today()), null)); toastText('Desafio removido.'); },

  mfilter: (t) => { ui.missionFilter = t.dataset.v; render(); },
  'new-mission': () => missionEditor(null),
  'edit-mission': (t, id) => missionEditor(id),
  'save-mission': (t) => saveMission(t.dataset.id || null, openSheetEl()),
  mstatus: (t, id) => {
    const next = clone(state);
    E.findMission(next, id).status = t.dataset.s;
    closeSheet(); commit(next);
    toastText({ paused: 'Missão pausada.', archived: 'Missão arquivada. Histórico mantido.', active: 'Missão retomada.' }[t.dataset.s]);
  },
  catalog: () => catalogSheet(),
  'cat-add': (t) => addFromCatalog(t.dataset.area, t.dataset.t),
  modality: (t) => { ui.backToSettings = !!$('#settings-open'); modalitySheet(t.dataset.k || null); },
  'modality-save': (t) => saveModality(openSheetEl(), t.dataset.k || null),
  'modality-remove': (t) => {
    const k = t.dataset.k;
    closeSheet(); commit(E.setModality(state, k, null, today()));
    toastText(`${E.ACTIVITIES[k].name} saiu da rotina. Histórico mantido.`);
    if (ui.backToSettings) settingsSheet();
  },
  track: (t) => {
    const fromSettings = !!$('#settings-open');
    setTracking(t.dataset.k, t.dataset.on === '1');
    if (fromSettings) settingsSheet(); else if (t.dataset.close) closeSheet();
  },

  attr: (t) => attrSheet(t.dataset.a),
  hweek: (t) => { const d = today(); const n = addDays(ui.histWeek || weekStart(d), Number(t.dataset.v)); ui.histWeek = n > weekStart(d) ? weekStart(d) : n; render(); },
  reveal: () => { ui.revealSensitive = !ui.revealSensitive; render(); },

  set: (t) => {
    const k = t.dataset.k;
    commit({ ...state, settings: { ...state.settings, [k]: !state.settings[k] } });
    t.classList.toggle('on', !!state.settings[k]); t.setAttribute('aria-checked', String(!!state.settings[k]));
  },
  motion: (t) => {
    const v = state.settings.motion === 'reduce' ? 'auto' : 'reduce';
    A.setReduce(v === 'reduce');
    commit({ ...state, settings: { ...state.settings, motion: v } });
    t.classList.toggle('on', v === 'reduce'); t.setAttribute('aria-checked', String(v === 'reduce'));
  },
  export: () => exportBackup(),
  import: () => $('#import-file')?.click(),
  'onb-import': () => {
    const f = $('#import-file-onb');
    f.onchange = async (e) => { const file = e.target.files[0]; if (file) handleImport(await file.text()); };
    f.click();
  },
  'paste-import': () => pasteImportSheet(),
  'paste-go': () => { const v = $('#paste-json', openSheetEl()).value; closeSheet(); handleImport(v); },
  'import-confirm': () => {
    if (!pendingImport) return;
    const r = E.mergeState(state, pendingImport);
    if (pendingImport.migration && !state.migration) r.state.migration = { ...pendingImport.migration, at: Date.now() };
    pendingImport = null;
    closeSheet();
    if (onb && r.state.profile?.onboarded) { onb = null; persistOnb(); }
    commit(r.state);
    toastText(`${plural(r.added, 'registro adicionado', 'registros adicionados')}, ${r.skipped} já existia${r.skipped === 1 ? '' : 'm'}.`);
  },
  'migration-help': () => migrationHelp(),
  copy: async (t) => { try { await navigator.clipboard.writeText(t.dataset.text); toastText('Copiado.'); } catch { toastText('Selecione o texto e copie manualmente.'); } },
  'open-demo': () => { location.href = './?demo=1'; },
  'exit-demo': () => { location.href = './'; },
  wipe: () => openSheet(`<h1>Apagar dados deste aparelho</h1><p>Remove missões, registros e XP ${S.isDemo() ? 'da demonstração ' : ''}deste aparelho. Exporte um backup antes. Digite <b>APAGAR</b> para confirmar.</p>
    <input class="input mt" id="wipe-txt" autocomplete="off"><button class="btn block danger mt" data-act="wipe-ok">Apagar</button>`),
  'wipe-ok': () => {
    if ($('#wipe-txt', openSheetEl()).value.trim().toUpperCase() !== 'APAGAR') { A.shake($('#wipe-txt')); return; }
    closeSheet(); onb = null; persistOnb(); commit(E.emptyState());
  },
  'redo-onb': () => { closeSheet(); startOnboarding(state.profile); render(); },

  // conversa inicial
  'onb-next': () => {
    if (STEPS[onb.step] === 'intro') { const n = $('#onb-name'); if (n) onb.p.name = n.value.trim(); }
    if (onb.step === STEPS.length - 1) return finishOnboarding();
    onbNav(1);
  },
  'onb-back': () => onbNav(-1),
  'onb-skip': () => {
    if (STEPS[onb.step] === 'prioridades' && !onb.p.priorities.length) onb.p.priorities = ['hidratacao', 'sono', 'foco'];
    onbNav(1);
  },
  'onb-cancel': () => { onb = null; persistOnb(); render(); },
  'onb-toggle': (t) => {
    const k = t.dataset.k, v = t.dataset.v, max = Number(t.dataset.max || 0);
    const arr = onb.p[k];
    const i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1);
    else if (!max || arr.length < max) arr.push(v);
    else { A.shake(t); toastText(`No máximo ${max}. Toque em uma para tirar.`); return; }
    if (k === 'easy') onb.p.hard = onb.p.hard.filter((x) => x !== v);
    if (k === 'hard') onb.p.easy = onb.p.easy.filter((x) => x !== v);
    persistOnb(); render();
  },
  'onb-chip': (t) => {
    const k = t.dataset.k, multi = t.dataset.multi === '1';
    const v = t.dataset.num === '1' ? Number(t.dataset.v) : t.dataset.v;
    if (multi) {
      const arr = getPath(onb.p, k) || [];
      const i = arr.indexOf(v);
      if (i >= 0) arr.splice(i, 1); else arr.push(v);
      setPath(onb.p, k, arr);
      const m = k.match(/^training\.mods\.(\w+)\.days$/);
      if (m && arr.length) onb.p.training.mods[m[1]].perWeek = arr.length;
    } else {
      setPath(onb.p, k, getPath(onb.p, k) === v ? null : v);
      const m = k.match(/^training\.mods\.(\w+)\.perWeek$/);
      if (m) onb.p.training.mods[m[1]].days = [];
    }
    persistOnb(); render();
  },
  'onb-mod': (t) => {
    const k = t.dataset.k, mods = onb.p.training.mods;
    if (mods[k]) delete mods[k]; else mods[k] = { perWeek: 2, days: [], minutes: E.ACTIVITIES[k].minutes };
    ui.justMod = mods[k] ? k : null;
    persistOnb(); render(); ui.justMod = null;
  },
  'onb-track': (t) => { onb.p.track = { ...onb.p.track, [t.dataset.k]: !onb.p.track[t.dataset.k] }; persistOnb(); render(); },
  'onb-set': (t) => { onb.p[t.dataset.k] = t.dataset.v === '1'; persistOnb(); render(); },
  'onb-swap': (t) => { const a = t.dataset.area; onb.p.variants[a] = (onb.p.variants[a] || 0) + 1; persistOnb(); render(); },
  'onb-remove': (t) => {
    const k = t.dataset.t, r = onb.p.removed, i = r.indexOf(k);
    if (i >= 0) r.splice(i, 1); else r.push(k);
    persistOnb(); render();
  },
};

boot();
