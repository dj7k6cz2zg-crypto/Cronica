// Interface do Crônica.
import * as E from './engine.js';
import {
  dayKey, addDays, weekStart, weekday, fmtDayLong, fmtDayShort, fmtTime, fmtDays,
  WD_SHORT, PERIOD_LABEL, esc, uid, clone,
} from './util.js';
import * as S from './store.js';
import * as A from './anim.js';

const VERSION = '2.0.0';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ic = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const gl = (attr, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#g-${E.ATTR_INFO[attr]?.glyph || 'outro'}"/></svg>`;
const today = () => dayKey(new Date());
const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;

let state;
let view = 'hoje';
let onb = null;
const ui = { histWeek: null, missionFilter: 'active', revealSensitive: false, showMore: false };
const tapGuard = {};

// ------------------------------------------------------------------ início

function boot() {
  const { state: st, fresh } = S.load();
  state = st;
  if (S.isDemo() && fresh) state = demoState();
  try { const d = sessionStorage.getItem('cronica-onb'); if (d) onb = JSON.parse(d); } catch {}
  // Rascunho antigo não pode reabrir a conversa se o perfil já está pronto.
  if (onb && !onb.editing && state.profile?.onboarded) { onb = null; persistOnb(); }
  A.setReduce(state.settings?.motion === 'reduce');
  if (fresh) S.save(state);
  render();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkTimer(); render(); } });
  window.addEventListener('pageshow', () => { checkTimer(); });
  window.addEventListener('storage', (e) => { if (e.key === S.KEY) { state = S.load().state; render(); } });
  checkTimer();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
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
  const y = window.scrollY;
  const body = view === 'hoje' ? viewHoje() : view === 'missoes' ? viewMissoes() : view === 'ficha' ? viewFicha() : viewHistorico();
  const dock = view === 'hoje' ? renderDock() : '';
  document.documentElement.style.setProperty('--dock', dock ? '86px' : '0px');
  app.innerHTML = `<div class="shell">${topbar()}${S.isDemo() ? `<div class="banner demo">${ic('book', 'sm')}<span class="grow">Demonstração: dados de exemplo, separados dos seus dados reais.</span><button class="btn small ghost" data-act="exit-demo">Sair</button></div>` : ''}${body}</div>${dock}${tabbar()}`;
  window.scrollTo(0, y);
  updateTimerUI();
}

function topbar() {
  const t = E.totals(state);
  const li = E.levelInfo(t.total);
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

// ------------------------------------------------------------------ Hoje

const SHORT = { agua: 'Bebi água', salada: 'Salada', foco: 'Foco', 'resist-cigarro': 'Não fumei', 'resist-alcool': 'Não bebi', impulso: 'Segurei', treino: 'Treino', sono: 'Desacelerei' };
const shortName = (m) => SHORT[m.template] || (m.name.length > 14 ? m.name.slice(0, 13) + '…' : m.name);

function renderDock() {
  const qs = state.missions.filter((m) => m.status === 'active' && m.quick);
  const order = ['agua', 'salada', 'resist-cigarro', 'resist-alcool', 'impulso', 'foco', 'treino'];
  qs.sort((a, b) => (order.indexOf(a.template) + 1 || 99) - (order.indexOf(b.template) + 1 || 99));
  const d = today();
  const btns = qs.map((m) => {
    const done = m.kind === 'scheduled' && E.completionOf(state, m.id, d);
    return `<button class="qbtn" data-act="${m.focusTimer ? 'focus' : 'quick'}" data-id="${m.id}" aria-label="${esc(m.name)}">
      <span class="seal ${done ? 'done' : ''}">${ic(m.icon)}</span><span class="lbl">${esc(shortName(m))}</span></button>`;
  });
  btns.push(`<button class="qbtn" data-act="free-log" aria-label="Registrar outra boa escolha"><span class="seal">${ic('feather')}</span><span class="lbl">Boa escolha</span></button>`);
  return `<div class="dock"><div class="dock-inner">${btns.join('')}</div></div>`;
}

function statusTag(s) {
  return s ? `<span class="st ${s}">${E.STATUS_LABEL[s]}</span>` : '';
}

function missionSub(m, d, status) {
  const bits = [];
  if (status && status !== 'pendente') bits.push(statusTag(status));
  const t = E.missionTime(m, d);
  if (t) bits.push(`<span>${ic('clock', 'sm')} ${t}</span>`);
  else if (m.period && m.period !== 'qualquer' && !m.triggers) bits.push(`<span>${PERIOD_LABEL[m.period]}</span>`);
  bits.push(`<span class="gold">+${m.xp} ${E.attrName(m.attr, state)}</span>`);
  if (m.kind === 'scheduled' || m.triggers?.length) {
    const s = E.streak(state, m, d);
    if (s >= 2) bits.push(`<span>${ic('flame', 'sm')} ${s}</span>`);
  }
  const mk = state.dayMarks[d]?.[m.id];
  if (status === 'reagendada' && mk?.to) bits.push(`<span>→ ${fmtDayShort(mk.to)}</span>`);
  return bits.join('');
}

function missionRow(it, d) {
  const { m, status } = it;
  const busy = E.isBusy(state, d);
  let action = '';
  let extra = '';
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
      ? `<button class="seal done" data-act="undo-mission" data-id="${m.id}" aria-label="Concluída. Tocar para desfazer">${ic('check')}</button>`
      : `<button class="seal" data-act="complete" data-id="${m.id}" ${small ? 'data-variant="small"' : ''} aria-label="Concluir ${esc(small ? m.small.name : m.name)}">${ic('check')}</button>`;
  }
  const name = busy && m.small && (status === 'pendente') ? `${esc(m.small.name)} <span class="tag">versão menor</span>` : esc(m.name);
  return `<div class="mission">
    <span class="ico">${ic(m.icon)}</span>
    <button class="body" data-act="mission-menu" data-id="${m.id}">
      <div class="name">${name}</div>
      <div class="sub">${missionSub(m, d, status)}</div>
    </button>
    ${action}
  </div>${extra ? `<div style="margin:-4px 0 6px 54px">${extra}</div>` : ''}`;
}

function viewHoje() {
  const d = today();
  const now = new Date();
  const free = E.isFree(state, d), busy = E.isBusy(state, d);
  const items = E.agenda(state, d, d);
  const sched = items.filter((it) => !it.once && it.m.kind !== 'once');
  const onceItems = items.filter((it) => it.once || it.m.kind === 'once');
  const active = sched.filter((it) => ['pendente', 'parcial', 'concluida', 'menor'].includes(it.status));
  const top = active.slice(0, 3);
  const rest = sched.filter((it) => !top.includes(it));
  const habits = state.missions.filter((m) => m.status === 'active' && m.kind === 'habit' && !m.triggers?.length);
  let html = '';

  if (!isStandalone() && !state.settings.hideInstall) {
    html += `<div class="banner">${ic('download', 'sm')}<span class="grow small">Para usar como app: no Safari, toque em Compartilhar → <b>Adicionar à Tela de Início</b>.</span><button class="icon-btn" style="width:36px;height:36px" data-act="hide-install" aria-label="Fechar">${ic('x', 'sm')}</button></div>`;
  }
  if (free) html += `<div class="banner">${ic('rest', 'sm')}<span class="grow">Dia livre: nenhuma sequência é quebrada hoje.</span><button class="btn small quiet" data-act="toggle-free">Desfazer</button></div>`;
  else if (busy) html += `<div class="banner">${ic('hourglass', 'sm')}<span class="grow">Dia corrido: mostrando versões menores quando existem.</span><button class="btn small quiet" data-act="toggle-busy">Voltar ao normal</button></div>`;

  if (state.timer) html += timerCard();

  // Próxima ação
  const na = free ? null : E.nextAction(state, now);
  if (na) {
    const m = na.m;
    let what = esc(m.name), btn = '', why = esc(m.criterion || m.reason || '');
    if (m.triggers?.length && na.trigger >= 0) {
      what = `${esc(m.name)} <span class="muted" style="font-weight:400">— ${esc(m.triggers[na.trigger])}</span>`;
      btn = `<button class="btn block" data-act="trigger" data-id="${m.id}" data-idx="${na.trigger}">${ic(m.icon)} Bebi água</button>`;
      if (m.template !== 'agua') btn = `<button class="btn block" data-act="trigger" data-id="${m.id}" data-idx="${na.trigger}">${ic('check')} Feito</button>`;
    } else if (na.small) {
      what = esc(m.small.name);
      why = `Versão menor de “${esc(m.name)}” para um dia corrido.`;
      btn = `<div class="btn-row"><button class="btn" data-act="complete" data-id="${m.id}" data-variant="small">${ic('check')} Feito (+${m.small.xp})</button><button class="btn ghost" data-act="complete" data-id="${m.id}">Versão completa</button></div>`;
    } else {
      btn = `<div class="btn-row"><button class="btn" data-act="complete" data-id="${m.id}">${ic('check')} Feito (+${m.xp})</button>${m.small ? `<button class="btn ghost" data-act="mission-menu" data-id="${m.id}">Outras opções</button>` : ''}</div>`;
    }
    const t = E.missionTime(m, d);
    html += `<section class="card ornate next" aria-label="Próxima ação">
      <div class="kicker">Próxima ação${t ? ` · ${t}` : m.period && m.period !== 'qualquer' ? ` · ${PERIOD_LABEL[m.period]}` : ''}</div>
      <div class="what">${what}</div>
      <p class="why">${why}</p>
      ${btn}
    </section>`;
  } else if (!free) {
    const doneCount = sched.filter((it) => ['concluida', 'menor'].includes(it.status)).length;
    html += `<section class="card ornate next"><div class="kicker">Próxima ação</div>
      <div class="what">${doneCount ? 'Tudo que estava marcado para hoje foi cumprido.' : 'Nenhuma missão marcada para agora.'}</div>
      <p class="why">Fez uma boa escolha fora do plano? Registre na hora.</p>
      <button class="btn block ghost" data-act="free-log">${ic('feather')} Registrar boa escolha</button></section>`;
  }

  // Revisões semanais (dificuldade adaptativa)
  for (const rv of E.pendingReviews(state, d)) html += reviewCard(rv);

  if (top.length) {
    html += `<div class="section-title"><h2>Prioridades de hoje</h2></div><section class="card">${top.map((it) => missionRow(it, d)).join('')}</section>`;
  }
  if (rest.length) {
    html += `<div class="section-title"><h2>Também hoje</h2></div><section class="card">${rest.map((it) => missionRow(it, d)).join('')}</section>`;
  }
  if (onceItems.length) {
    html += `<div class="section-title"><h2>Tarefas únicas</h2></div><section class="card">${onceItems.map((it) => missionRow(it, d)).join('')}</section>`;
  }
  if (habits.length) {
    html += `<div class="section-title"><h2>Quando acontecer</h2></div><section class="card">${habits.map((m) => {
      const n = state.logs.filter((l) => l.missionId === m.id && l.day === d).length;
      return missionRow({ m, status: null }, d).replace('<div class="sub">', `<div class="sub">${n ? `<span class="tag gold">${n}× hoje</span>` : ''}`);
    }).join('')}</section>`;
  }

  html += challengeCard(d, true);

  html += `<div class="btn-row" style="margin-top:18px">
    <button class="btn ghost" data-act="busy">${ic('hourglass')} Hoje está corrido</button>
    <button class="btn quiet" data-act="toggle-free">${ic('rest')} ${free ? 'Desfazer dia livre' : 'Dia livre'}</button>
  </div>`;
  return html;
}

function reviewCard(rv) {
  const m = rv.m;
  const st = rv.stats;
  const head = `<div class="kicker" style="font-family:var(--display);font-size:12px;letter-spacing:.16em;color:var(--gold)">REVISÃO DA SEMANA · ${esc(m.name.toUpperCase())}</div>`;
  const base = `Semana passada: ${st.done} de ${st.planned} planejada${st.planned === 1 ? '' : 's'}${st.extra ? ` (+${st.extra} fora do plano)` : ''}.`;
  const a = `data-id="${m.id}" data-ws="${rv.ws}"`;
  let body = '';
  if (rv.kind === 'ask') {
    body = `<p style="margin:6px 0 10px">${base} Como foi manter?</p><div class="chips">
      <button class="chip" data-act="rv-effort" data-e="tranquilo" ${a}>Tranquilo</button>
      <button class="chip" data-act="rv-effort" data-e="ok" ${a}>Na medida</button>
      <button class="chip" data-act="rv-effort" data-e="puxado" ${a}>Puxado</button></div>`;
  } else if (rv.kind === 'increase') {
    const nd = E.suggestExtraDay(m, state.profile);
    body = `<p style="margin:6px 0 10px">${base} Foi regular e tranquilo. Quer subir para <b>${rv.to} por semana</b>, incluindo ${WD_SHORT[nd].toLowerCase()}?</p>
      <div class="btn-row"><button class="btn small" data-act="rv" data-d="increase" ${a}>Aceitar</button><button class="btn small ghost" data-act="rv" data-d="keep" ${a}>Manter ${m.days.length}</button>${m.days.length > 1 ? `<button class="btn small quiet" data-act="rv" data-d="reduce" ${a}>Reduzir</button>` : ''}</div>`;
  } else if (rv.kind === 'keep') {
    body = `<p style="margin:6px 0 10px">${base} Esforço: ${rv.effort === 'puxado' ? 'puxado' : 'na medida'}. Manter o ritmo é uma ótima escolha.</p>
      <div class="btn-row"><button class="btn small" data-act="rv" data-d="keep" ${a}>Manter</button>${m.days.length > 1 ? `<button class="btn small quiet" data-act="rv" data-d="reduce" ${a}>Reduzir</button>` : ''}</div>`;
  } else {
    body = `<p style="margin:6px 0 10px">${base} Sem problema: quer tentar outro dia ou um gatilho mais conveniente?</p>
      <div class="btn-row"><button class="btn small" data-act="rv-swap" ${a}>Outro dia</button><button class="btn small ghost" data-act="rv-trigger" ${a}>Mudar gatilho</button>
      ${m.days.length > 1 ? `<button class="btn small quiet" data-act="rv" data-d="reduce" ${a}>Reduzir</button>` : ''}<button class="btn small quiet" data-act="rv" data-d="keep" ${a}>Manter</button></div>`;
  }
  return `<section class="card" style="margin-top:16px">${head}${body}</section>`;
}

function challengeCard(d, compact) {
  const ws = weekStart(d);
  const c = state.challenges?.[ws];
  if (!c) {
    const sug = E.suggestChallenge(state, d);
    if (!sug) return '';
    return `<div class="section-title"><h2>Desafio da semana</h2></div><section class="card ornate">
      <div class="row">${ic(E.CHALLENGE_TYPES[sug.type].icon, 'lg')}<div class="grow"><h3>${E.CHALLENGE_TYPES[sug.type].name}</h3>
      <p class="small" style="margin-top:4px">${esc(E.challengeText(state, sug))}</p>
      <p class="small gold" style="margin-top:4px">Recompensa: +${E.CHALLENGE_XP} XP de ${E.attrName(sug.attr, state)}</p></div></div>
      <div class="btn-row" style="margin-top:12px"><button class="btn small" data-act="ch-accept" data-c='${esc(JSON.stringify(sug))}'>Aceitar</button><button class="btn small ghost" data-act="ch-edit">Escolher outro</button></div></section>`;
  }
  const p = E.challengeProgress(state, c, ws);
  return `<div class="section-title"><h2>Desafio da semana</h2></div><section class="card ornate">
    <div class="row">${ic(E.CHALLENGE_TYPES[c.type].icon, 'lg')}<div class="grow"><h3>${E.CHALLENGE_TYPES[c.type].name} ${p.done ? '<span class="st concluida">Cumprido</span>' : ''}</h3>
    <p class="small" style="margin-top:4px">${esc(E.challengeText(state, c))}</p></div></div>
    <div class="bar" style="margin-top:12px"><i style="width:${(p.value / p.goal) * 100}%"></i></div>
    <div class="row small" style="margin-top:6px"><span class="grow muted">${p.parts.map((x) => `${x.label === 'A' ? esc(shortName(E.findMission(state, c.a) || { name: 'A' })) : x.label === 'B' ? esc(shortName(E.findMission(state, c.b) || { name: 'B' })) : x.label}: ${Math.min(x.v, x.n)}/${x.n}`).join(' · ')}</span>
    <span class="gold">+${c.xp || E.CHALLENGE_XP} XP ${E.attrName(c.attr, state)}</span></div>
    ${compact ? '' : `<div class="btn-row" style="margin-top:10px"><button class="btn small ghost" data-act="ch-edit">Alterar</button></div>`}
    <p class="tiny muted" style="margin-top:6px">Conta automaticamente o que você já registrou — sem registro duplo.</p></section>`;
}

// ------------------------------------------------------------------ cronômetro de foco

function timerCard() {
  const t = state.timer;
  const m = E.findMission(state, t.missionId);
  return `<section class="card ornate timer" aria-label="Bloco de foco em andamento">
    <div class="kicker" style="font-family:var(--display);font-size:12px;letter-spacing:.16em;color:var(--gold)">BLOCO DE FOCO · ${t.minutes} MIN</div>
    <div class="ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#0a110c" stroke-width="7"/><circle id="timer-arc" cx="50" cy="50" r="44" fill="none" stroke="url(#g-gold)" stroke-width="7" stroke-linecap="round" stroke-dasharray="276.5" stroke-dashoffset="0"/></svg><div class="clock" id="timer-clock">--:--</div></div>
    <p class="small">${esc(t.task || m?.name || 'Foco')}</p>
    <p class="tiny muted" style="margin:4px 0 12px">Pode bloquear a tela ou trocar de app: o tempo é recalculado ao voltar.</p>
    <button class="btn small quiet" data-act="timer-cancel">${ic('x', 'sm')} Interromper</button>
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
  // Virada do dia com o app aberto.
  if (state && tick.day && tick.day !== today()) render();
  tick.day = today();
}

function checkTimer() {
  const t = state?.timer;
  if (!t || Date.now() < t.endsAt) return;
  const r = E.logAction(state, { missionId: t.missionId, timerId: t.id, day: dayKey(new Date(t.endsAt)), now: t.endsAt, meta: { task: t.task, minutes: t.minutes } });
  const next = r.ok ? r.state : clone(state);
  next.timer = null;
  commit(next);
  if (r.ok) gainToast(r, null, { title: 'Bloco de foco concluído' });
}

// ------------------------------------------------------------------ registro e retorno visual

function guard(key) {
  const now = Date.now();
  if (tapGuard[key] && now - tapGuard[key] < 700) return false;
  tapGuard[key] = now;
  return true;
}

function doLog(opts, el, toastOpts = {}) {
  const r = E.logAction(state, { ...opts, day: opts.day || today(), now: Date.now() });
  if (!r.ok) {
    A.shake(el?.closest('.seal, .chip, .btn, .qbtn') || el);
    toastText(r.dup === 'rapid' ? 'Toque repetido ignorado — já registrado.' : r.dup === 'id' ? 'Isso já foi registrado hoje.' : 'Não foi possível registrar.');
    return null;
  }
  const seal = el?.closest('.qbtn')?.querySelector('.seal') || el?.closest('.seal, .chip, .btn') || el;
  A.stamp(seal);
  if (r.log.xp > 0) A.floatXP(seal, `+${r.log.xp} XP`);
  commit(r.state, { delay: 420 });
  gainToast(r, seal, toastOpts);
  return r;
}

let toastTimer = null;
let toastSeq = 0;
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

async function gainToast(r, el, opts = {}) {
  const seq = ++toastSeq;
  const log = r.log;
  const g = r.gains.attrs.find((x) => x.attr === log.attr) || r.gains.attrs[0];
  const attr = g?.attr || log.attr;
  const name = E.attrName(attr, state);
  const delta = g ? g.after - g.before : 0;
  const hidden = isHiddenLog(log);
  const label = opts.undo
    ? `Desfeito${delta ? ` · ${delta} XP ${name}` : ''}`
    : delta > 0 ? `+${delta} XP · ${name}` : 'Registrado · sem XP extra hoje';
  const acts = [];
  if (!opts.undo) {
    acts.push(`<button class="chip" data-act="toast-undo" data-id="${esc(log.id)}">${ic('undo', 'sm')} Desfazer</button>`);
    if (log.type === 'complete' || log.type === 'small') {
      acts.push(`<span class="small muted" style="align-self:center">Como foi?</span>`);
      for (const [k, l] of [['tranquilo', 'Tranquilo'], ['ok', 'Na medida'], ['puxado', 'Puxado']]) acts.push(`<button class="chip" data-act="effort" data-id="${esc(log.id)}" data-e="${k}">${l}</button>`);
    }
    if (log.rule?.group === 'impulso') acts.push(`<button class="chip" data-act="context" data-id="${esc(log.id)}">${ic('feather', 'sm')} Contexto (opcional)</button>`);
  }
  const before = g ? g.before : E.totals(state).byAttr[attr] || 0;
  const after = g ? g.after : before;
  const li = E.levelInfo(before);
  const t = showToast(`<div class="head"><span class="seal" style="width:40px;height:40px">${gl(attr)}</span>
      <div class="grow"><div class="gain">${esc(opts.title ? opts.title + ' · ' : '')}${esc(label)}</div><div class="small muted ellipsis">${esc(hidden ? 'Escolha de disciplina' : log.name)}</div></div>
      <span class="lv" id="toast-lv">Nv ${li.level} · ${li.into}/100</span></div>
    <div class="bar"><i id="toast-bar" style="width:${li.pct * 100}%"></i></div>
    ${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}`, 7500);
  const bar = $('#toast-bar', t), lv = $('#toast-lv', t);
  await A.animateBar(bar, lv, before, after, async (level) => {
    if (seq !== toastSeq) return;
    await A.levelUp(`${name} alcançou o nível ${level}`, { level, text: 'O XP excedente seguiu para o próximo nível.' });
  });
  const tb = r.gains.total.before, ta = r.gains.total.after;
  const lb = E.levelInfo(tb).level, la = E.levelInfo(ta).level;
  if (la > lb && seq === toastSeq) await A.levelUp(`Você alcançou o nível ${la}`, { level: la, text: E.titleFor(la) });
  if (r.reward?.granted && seq === toastSeq) {
    setTimeout(() => showToast(`<div class="head">${ic('star', 'lg')}<div class="grow"><div class="gain">Desafio da semana cumprido!</div><div class="small muted">+${r.reward.granted.xp} XP de ${E.attrName(r.reward.granted.attr, state)}</div></div></div>`, 5000), 400);
  }
  if (r.reward?.revoked && seq === toastSeq) setTimeout(() => toastText('A recompensa do desafio foi retirada porque a meta deixou de estar cumprida.'), 400);
}

function undo(id) {
  const r = E.undoLog(state, id, today());
  if (!r.ok) return;
  commit(r.state);
  gainToast(r, null, { undo: true });
}

function isHiddenLog(l) {
  if (!state.settings.hideSensitive || ui.revealSensitive) return false;
  return !!l.sensitive || E.findMission(state, l.missionId)?.sensitive === 'impulso';
}

// ------------------------------------------------------------------ folhas (sheets)

let sheetOnClose = null;
function openSheet(html, onMount, onClose) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="scrim" data-act="sheet-scrim"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div></div>`;
  sheetOnClose = onClose || null;
  if (onMount) onMount($('.sheet', root));
}
function closeSheet() {
  $('#sheet-root').innerHTML = '';
  if (sheetOnClose) { const f = sheetOnClose; sheetOnClose = null; f(); }
}

function missionMenu(id) {
  const m = E.findMission(state, id);
  if (!m) return;
  const d = today();
  const st = E.dayStatus(state, m, d, d);
  const diff = E.difficulty(state, m, d);
  const mk = state.dayMarks[d]?.[m.id];
  const opts = E.rescheduleOptions(state, m, d);
  const done = st === 'concluida' || st === 'menor';
  let acts = '';
  if (m.kind === 'scheduled' || m.kind === 'once') {
    if (!done) {
      acts += `<button class="btn block" data-act="complete" data-id="${m.id}" data-close="1">${ic('check')} Concluir (+${m.xp})</button>`;
      if (m.small) acts += `<button class="btn block ghost" style="margin-top:12px" data-act="complete" data-variant="small" data-id="${m.id}" data-close="1">Versão menor: ${esc(m.small.name)} (+${m.small.xp})</button>`;
    } else {
      const l = E.completionOf(state, m.id, d) || state.logs.find((x) => x.missionId === m.id && x.type === 'complete');
      if (l) acts += `<button class="btn block ghost" data-act="undo-log" data-id="${esc(l.id)}">${ic('undo')} Desfazer conclusão</button>`;
    }
  }
  if (m.kind === 'scheduled' && (st === 'pendente' || st === 'parcial') && opts.length) {
    acts += `<div class="field"><span>Reagendar para</span><div class="chips">${opts.map((o) => `<button class="chip" data-act="resched" data-id="${m.id}" data-to="${o}">${WD_SHORT[weekday(o)]} ${fmtDayShort(o)}</button>`).join('')}</div></div>`;
  }
  if ((m.kind === 'scheduled' || m.triggers?.length) && (st === 'pendente' || st === 'parcial')) {
    acts += `<button class="btn block quiet" style="margin-top:14px" data-act="mission-free" data-id="${m.id}">${ic('rest')} ${m.area === 'treino' ? 'Descanso planejado hoje' : 'Liberar hoje (não quebra a sequência)'}</button>`;
  }
  if (mk && (mk.type === 'rescheduled' || mk.type === 'free' || mk.type === 'moved-in')) {
    acts += `<button class="btn block quiet" style="margin-top:12px" data-act="clear-mark" data-id="${m.id}">${ic('undo')} Desfazer ${mk.type === 'free' ? 'liberação' : 'reagendamento'}</button>`;
  }
  if (m.focusTimer) acts += `<button class="btn block" data-act="focus" data-id="${m.id}">${ic('play')} Iniciar bloco</button>`;
  if (m.kind === 'habit' && !m.focusTimer && !m.triggers?.length) acts += `<button class="btn block" data-act="quick" data-id="${m.id}" data-close="1">${ic('plus')} Registrar agora</button>`;
  openSheet(`<div class="row"><span class="seal">${ic(m.icon)}</span><div class="grow"><h1>${esc(m.name)}</h1>
    <div class="small muted">${kindLabel(m)} · +${m.xp} XP ${E.attrName(m.attr, state)}${st ? ' · ' + E.STATUS_LABEL[st] : ''}</div></div></div>
    ${m.criterion ? `<p style="margin-top:12px"><b class="gold">Critério:</b> ${esc(m.criterion)}</p>` : ''}
    ${m.reason ? `<p class="small" style="margin-top:8px"><b class="gold">Por quê:</b> ${esc(m.reason)}</p>` : ''}
    <div class="row wrap small" style="margin:12px 0">
      ${diff.target ? `<span class="tag">Meta: ${diff.target}</span>` : ''}<span class="tag">Dificuldade: ${diff.label}</span>
      ${m.kind !== 'habit' || m.triggers ? `<span class="tag">${ic('flame', 'sm')} Sequência ${E.streak(state, m, d)}</span>` : ''}
      <span class="tag">Nível não muda a dificuldade</span>
    </div>
    ${acts}
    <button class="btn block quiet" style="margin-top:14px" data-act="edit-mission" data-id="${m.id}">${ic('scroll')} Editar, pausar ou arquivar</button>`);
}

function kindLabel(m) {
  if (m.kind === 'once') return 'Tarefa única';
  if (m.kind === 'habit') return m.triggers?.length ? 'Hábito com momentos planejados' : 'Hábito de oportunidade';
  return `Agendada · ${fmtDays(m.days)}`;
}

function busySheet() {
  const d = today();
  const items = E.agenda(state, d, d).filter((it) => it.status === 'pendente' || it.status === 'parcial');
  const busy = E.isBusy(state, d);
  const rows = items.map(({ m }) => {
    const opts = m.kind === 'scheduled' ? E.rescheduleOptions(state, m, d).slice(0, 3) : [];
    return `<div class="card" style="padding:12px;margin-top:12px"><div class="row">${ic(m.icon)}<b class="grow">${esc(m.name)}</b></div>
      <div class="chips" style="margin-top:10px">
        ${m.small ? `<button class="chip on" data-act="complete" data-variant="small" data-id="${m.id}" data-close="1">${ic('check', 'sm')} ${esc(m.small.name)} (+${m.small.xp})</button>` : ''}
        ${opts.map((o) => `<button class="chip" data-act="resched" data-id="${m.id}" data-to="${o}">→ ${WD_SHORT[weekday(o)]} ${fmtDayShort(o)}</button>`).join('')}
        <button class="chip" data-act="mission-free" data-id="${m.id}">${ic('rest', 'sm')} Liberar hoje</button>
      </div></div>`;
  }).join('');
  const tb = state.profile?.timeBusy;
  openSheet(`<h1>Hoje está corrido</h1>
    <p class="muted">${tb ? `Você disse que, num dia corrido, tem uns ${tb} min. ` : ''}Faça uma versão menor, reagende ou libere — nada disso quebra sequências.</p>
    <div class="toggle"><span>Mostrar versões menores hoje</span><button class="switch ${busy ? 'on' : ''}" data-act="toggle-busy" role="switch" aria-checked="${busy}" aria-label="Mostrar versões menores hoje"></button></div>
    ${rows || '<p style="margin-top:14px">Nenhuma missão pendente agora. 🙂</p>'}
    <button class="btn block quiet" style="margin-top:16px" data-act="toggle-free" data-close="1">${ic('rest')} Transformar hoje em dia livre</button>`);
}

function focusSheet(id) {
  const m = E.findMission(state, id);
  if (state.timer) { toastText('Já existe um bloco em andamento.'); return; }
  const def = m.minutes || 10;
  openSheet(`<h1>Bloco de foco</h1><p class="muted">Escolha uma tarefa e um bloco curto. Concluir vale ${m.xp} XP de ${E.attrName(m.attr, state)}.</p>
    <label class="field"><span>Tarefa</span><input class="input" id="f-task" maxlength="80" placeholder="Ex.: responder a proposta" value="${esc(state.settings.lastTask || '')}"></label>
    <div class="field"><span>Duração</span><div class="chips" id="f-min">${[5, 10, 15].map((n) => `<button class="chip ${n === def ? 'on' : ''}" data-pick="${n}">${n} min</button>`).join('')}</div></div>
    <button class="btn block" style="margin-top:18px" data-act="focus-start" data-id="${m.id}">${ic('play')} Começar</button>`, (sh) => {
    $$('#f-min .chip', sh).forEach((b) => b.addEventListener('click', () => { $$('#f-min .chip', sh).forEach((x) => x.classList.remove('on')); b.classList.add('on'); }));
  });
}

function freeLogSheet() {
  const sugg = ['Fui a pé em vez de pedir carro', 'Troquei o refrigerante por água', 'Subi de escada', 'Fui dormir mais cedo', 'Comi fruta no lugar do doce', 'Saí para caminhar'];
  openSheet(`<h1>Boa escolha inesperada</h1><p class="muted">Registre algo bom que não estava no plano. Vale 5 XP (até 3 por dia).</p>
    <label class="field"><span>O que você fez?</span><input class="input" id="fl-name" maxlength="80" placeholder="Descreva em poucas palavras"></label>
    <div class="chips" style="margin-top:10px">${sugg.map((s) => `<button class="chip" data-fill="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    <div class="field"><span>Atributo</span><div class="chips" id="fl-attr">${E.CORE_ATTRS.map((a, i) => `<button class="chip ${i === 1 ? 'on' : ''}" data-pick="${a}">${gl(a, 'sm')} ${E.ATTR_INFO[a].name}</button>`).join('')}</div></div>
    <button class="btn block" style="margin-top:18px" data-act="free-save">${ic('feather')} Registrar</button>`, (sh) => {
    $$('[data-fill]', sh).forEach((b) => b.addEventListener('click', () => { $('#fl-name', sh).value = b.dataset.fill; }));
    pickOne($('#fl-attr', sh));
  });
}

function pickOne(container) {
  $$('.chip', container).forEach((b) => b.addEventListener('click', () => { $$('.chip', container).forEach((x) => x.classList.remove('on')); b.classList.add('on'); }));
}
function pickMany(container) {
  $$('.chip', container).forEach((b) => b.addEventListener('click', () => b.classList.toggle('on')));
}
const picked = (c) => $('.chip.on', c)?.dataset.pick;
const pickedAll = (c) => $$('.chip.on', c).map((b) => b.dataset.pick);

function contextSheet(id) {
  const ctx = ['Depois de comer', 'Com amigos', 'Estresse', 'Tédio', 'Fim do expediente', 'Em casa'];
  openSheet(`<h1>Contexto (opcional)</h1><p class="muted">Ajuda a perceber padrões. Fica só neste aparelho.</p>
    <div class="chips" id="cx" style="margin-top:12px">${ctx.map((c) => `<button class="chip" data-pick="${c}">${c}</button>`).join('')}</div>
    <label class="field"><span>Observação</span><textarea class="input" id="cx-note" maxlength="300"></textarea></label>
    <button class="btn block" style="margin-top:16px" data-act="context-save" data-id="${esc(id)}">Salvar</button>`, (sh) => pickMany($('#cx', sh)));
}

function confirmSheet(title, text, actLabel, act, data = {}) {
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  openSheet(`<h1>${esc(title)}</h1><p style="margin:8px 0 16px">${text}</p>
    <div class="btn-row"><button class="btn" data-act="${act}" ${attrs}>${esc(actLabel)}</button><button class="btn quiet" data-act="sheet-close">Cancelar</button></div>`);
}

// ------------------------------------------------------------------ Missões

function viewMissoes() {
  const f = ui.missionFilter;
  const list = state.missions.filter((m) => (f === 'active' ? m.status === 'active' : m.status === f));
  const groups = f === 'active'
    ? [['Agendadas', list.filter((m) => m.kind === 'scheduled' || m.triggers?.length)], ['Hábitos de oportunidade', list.filter((m) => m.kind === 'habit' && !m.triggers?.length)], ['Tarefas únicas', list.filter((m) => m.kind === 'once')]]
    : [[f === 'paused' ? 'Pausadas' : 'Arquivadas', list]];
  const row = (m) => {
    const diff = E.difficulty(state, m, today());
    const done = E.onceDone(state, m);
    return `<div class="mission"><span class="ico">${ic(m.icon)}</span><button class="body" data-act="edit-mission" data-id="${m.id}">
      <div class="name">${esc(m.name)} ${done ? '<span class="st concluida">Feita</span>' : ''} ${m.legacy ? '<span class="tag">Trilha</span>' : ''}</div>
      <div class="sub"><span>${kindLabel(m)}</span><span class="gold">+${m.xp} ${E.attrName(m.attr, state)}</span>${m.kind === 'scheduled' ? `<span>${diff.label}</span>` : ''}</div></button>
      <button class="icon-btn" data-act="edit-mission" data-id="${m.id}" aria-label="Editar">${ic('right', 'sm')}</button></div>`;
  };
  let html = `<div class="chips" role="tablist">${[['active', 'Ativas'], ['paused', 'Pausadas'], ['archived', 'Arquivadas']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="mfilter" data-v="${k}">${l} (${state.missions.filter((m) => m.status === k).length})</button>`).join('')}</div>`;
  html += `<div class="btn-row" style="margin-top:14px"><button class="btn" data-act="new-mission">${ic('plus')} Nova missão</button><button class="btn ghost" data-act="catalog">${ic('book')} Sugestões</button></div>`;
  for (const [title, ms] of groups) {
    if (!ms.length) continue;
    html += `<div class="section-title"><h2>${title}</h2></div><section class="card">${ms.map(row).join('')}</section>`;
  }
  if (!list.length) html += `<p class="muted center" style="margin-top:24px">Nada por aqui.</p>`;
  if (f === 'active') html += challengeCard(today(), false) || '';
  html += `<p class="tiny muted center" style="margin-top:18px">Pausar e arquivar preservam todo o histórico e o XP.</p>`;
  return html;
}

function missionEditor(id) {
  const m = id ? E.findMission(state, id) : E.makeMission({ name: '', kind: 'scheduled', days: state.profile?.workDays?.length ? state.profile.workDays : [1, 2, 3, 4, 5] });
  const isNew = !id;
  const attrs = [...E.CORE_ATTRS, ...Object.keys(E.totals(state).byAttr).filter((a) => !E.CORE_ATTRS.includes(a) && E.totals(state).byAttr[a] > 0)];
  if (!attrs.includes(m.attr)) attrs.push(m.attr);
  const xps = [...new Set([5, 8, 10, 15, 20, m.xp])].sort((a, b) => a - b);
  openSheet(`<h1>${isNew ? 'Nova missão' : 'Editar missão'}</h1>
    <label class="field"><span>Nome</span><input class="input" id="ed-name" maxlength="60" value="${esc(m.name)}" placeholder="Ex.: Alongar 5 min depois do treino"></label>
    <div class="field"><span>Tipo</span><div class="chips" id="ed-kind">
      ${[['scheduled', 'Agendada'], ['habit', 'Quando acontecer'], ['once', 'Tarefa única']].map(([k, l]) => `<button class="chip ${m.kind === k ? 'on' : ''}" data-pick="${k}" ${m.focusTimer || m.sensitive ? 'disabled' : ''}>${l}</button>`).join('')}</div>
      <p class="tiny muted" style="margin-top:6px">Agendada: tem dias marcados. Quando acontecer: você registra na hora. Única: uma vez só.</p></div>
    <label class="field"><span>Critério simples de conclusão</span><input class="input" id="ed-crit" maxlength="140" value="${esc(m.criterion)}" placeholder="Como saber que está feito?"></label>
    <div class="field"><span>Atributo</span><div class="chips" id="ed-attr">${attrs.map((a) => `<button class="chip ${m.attr === a ? 'on' : ''}" data-pick="${a}">${gl(a, 'sm')} ${E.attrName(a, state)}</button>`).join('')}</div></div>
    <div class="field"><span>XP</span><div class="chips" id="ed-xp">${xps.map((x) => `<button class="chip ${m.xp === x ? 'on' : ''}" data-pick="${x}">${x}</button>`).join('')}</div></div>
    <div class="field" data-kinds="scheduled habit"><span>Dias</span><div class="chips" id="ed-days">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button class="chip day ${m.days.includes(d) ? 'on' : ''}" data-pick="${d}">${WD_SHORT[d]}</button>`).join('')}</div></div>
    <label class="field" data-kinds="habit"><span>Momentos planejados (um por linha, opcional)</span><textarea class="input" id="ed-trig" placeholder="Ex.: Na primeira pausa do expediente">${esc((m.triggers || []).join('\n'))}</textarea></label>
    <div class="field" data-kinds="scheduled habit"><span>Período</span><div class="chips" id="ed-per">${['manha', 'tarde', 'noite', 'qualquer'].map((p) => `<button class="chip ${m.period === p ? 'on' : ''}" data-pick="${p}">${PERIOD_LABEL[p]}</button>`).join('')}</div></div>
    <label class="field" data-kinds="scheduled"><span>Horário (opcional)</span><input class="input" id="ed-time" type="time" value="${esc(m.time || '')}"></label>
    <label class="field" data-kinds="scheduled"><span>Versão menor para dias corridos (opcional)</span><input class="input" id="ed-small" maxlength="60" value="${esc(m.small?.name || '')}" placeholder="Ex.: 5 min de alongamento"></label>
    <label class="field" data-kinds="once"><span>Data (opcional)</span><input class="input" id="ed-date" type="date" value="${esc(m.date || '')}"></label>
    <button class="btn block" style="margin-top:20px" data-act="save-mission" data-id="${isNew ? '' : m.id}">${ic('check')} Salvar</button>
    ${isNew ? '' : `<div class="btn-row" style="margin-top:12px">
      ${m.status === 'active' ? `<button class="btn ghost" data-act="mstatus" data-id="${m.id}" data-s="paused">${ic('pause', 'sm')} Pausar</button>` : `<button class="btn ghost" data-act="mstatus" data-id="${m.id}" data-s="active">${ic('play', 'sm')} Retomar</button>`}
      ${m.status !== 'archived' ? `<button class="btn quiet" data-act="mstatus" data-id="${m.id}" data-s="archived">${ic('archive', 'sm')} Arquivar</button>` : ''}
    </div><p class="tiny muted center" style="margin-top:10px">O histórico e o XP desta missão são mantidos.</p>`}`, (sh) => {
    const kindBox = $('#ed-kind', sh);
    const sync = () => {
      const k = picked(kindBox) || 'scheduled';
      $$('[data-kinds]', sh).forEach((el) => { el.hidden = !el.dataset.kinds.split(' ').includes(k); });
    };
    $$('.chip', kindBox).forEach((b) => b.addEventListener('click', () => { $$('.chip', kindBox).forEach((x) => x.classList.remove('on')); b.classList.add('on'); sync(); }));
    sync();
    for (const sel of ['#ed-attr', '#ed-xp', '#ed-per']) pickOne($(sel, sh));
    pickMany($('#ed-days', sh));
  });
}

function saveMission(id, sh) {
  const name = $('#ed-name', sh).value.trim();
  if (!name) { A.shake($('#ed-name', sh)); $('#ed-name', sh).focus(); return; }
  const kind = picked($('#ed-kind', sh)) || 'scheduled';
  const days = pickedAll($('#ed-days', sh)).map(Number);
  const xp = Number(picked($('#ed-xp', sh)) || 10);
  const triggers = $('#ed-trig', sh).value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6);
  if (kind === 'scheduled' && !days.length) { A.shake($('#ed-days', sh)); toastText('Escolha ao menos um dia.'); return; }
  const smallName = $('#ed-small', sh).value.trim();
  const patch = {
    name, kind, xp, attr: picked($('#ed-attr', sh)) || 'vitalidade', days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
    period: picked($('#ed-per', sh)) || 'qualquer', time: $('#ed-time', sh).value || null,
    criterion: $('#ed-crit', sh).value.trim(), date: $('#ed-date', sh).value || null,
    small: kind === 'scheduled' && smallName ? { name: smallName, xp: Math.max(2, Math.round(xp / 2)) } : null,
  };
  const next = clone(state);
  if (id) {
    const m = E.findMission(next, id);
    Object.assign(m, patch);
    if (m.focusTimer) m.rule = { group: 'foco', xp, cap: 4 };
    else if (m.sensitive) m.rule = { ...(m.rule || { group: 'impulso', cap: 1 }), xp };
    else if (kind === 'habit') { m.triggers = triggers.length ? triggers : null; m.rule = triggers.length ? null : { group: 'h:' + m.id, xp, cap: 1 }; }
    else { m.triggers = null; m.rule = null; }
    if (kind === 'scheduled' && !m.adaptive) m.adaptive = 'up';
  } else {
    const mid = uid('m');
    next.missions.push(E.makeMission({
      ...patch, id: mid, icon: kind === 'habit' ? 'star' : 'scroll', createdDay: today(), quick: kind === 'habit',
      triggers: kind === 'habit' && triggers.length ? triggers : null,
      rule: kind === 'habit' && !triggers.length ? { group: 'h:' + mid, xp, cap: 1 } : null,
      adaptive: kind === 'scheduled' ? 'up' : 'none', reason: 'Criada por você.', score: 40,
    }));
  }
  closeSheet();
  commit(next);
  toastText(id ? 'Missão atualizada.' : 'Missão criada.');
}

function catalogSheet() {
  const p = state.profile || {};
  const cat = E.catalog(p);
  const have = new Set(state.missions.filter((m) => m.status === 'active').map((m) => m.template));
  let html = '<h1>Sugestões</h1><p class="muted">Cada uma tem ação concreta, critério simples e um motivo.</p>';
  for (const a of E.AREA_KEYS) {
    const items = cat[a].map((f) => f()).filter((x) => !have.has(x.template));
    if (!items.length) continue;
    html += `<div class="section-title"><h2>${E.AREAS[a].label}</h2></div>`;
    html += items.map((x) => `<div class="mission"><span class="ico">${ic(x.icon)}</span><div class="body"><div class="name">${esc(x.name)}</div><div class="sub">${esc(x.criterion)}</div></div>
      <button class="seal" data-act="cat-add" data-area="${a}" data-t="${x.template}" aria-label="Adicionar ${esc(x.name)}">${ic('plus')}</button></div>`).join('');
  }
  for (const [t, n, s] of [['resist-cigarro', 'Tive vontade e não fumei', 'cigarro'], ['resist-alcool', 'Tive vontade e escolhi não beber', 'alcool']]) {
    if (have.has(t)) continue;
    html += `<div class="mission"><span class="ico">${ic('shield')}</span><div class="body"><div class="name">${n}</div><div class="sub">Privado. Um toque registra; a primeira escolha do dia vale 15 XP.</div></div>
      <button class="seal" data-act="track" data-k="${s}" data-on="1" aria-label="Ativar">${ic('plus')}</button></div>`;
  }
  openSheet(html);
}

function addFromCatalog(area, template) {
  const cat = E.catalog(state.profile || {});
  const x = cat[area].map((f) => f()).find((i) => i.template === template);
  if (!x) return;
  const next = clone(state);
  const id = `tpl-${template}`;
  const old = E.findMission(next, id);
  if (old) Object.assign(old, { status: 'active' });
  else next.missions.push(E.makeMission({ ...x, id, score: E.areaScore(state.profile || {}, area), createdDay: today() }));
  closeSheet();
  commit(next);
  toastText(`“${x.name}” adicionada.`);
}

function setTracking(kind, on) {
  const next = clone(state);
  next.profile = { ...(next.profile || {}), [kind === 'cigarro' ? 'trackSmoke' : 'trackAlcohol']: on };
  const id = `tpl-resist-${kind}`;
  const m = E.findMission(next, id);
  if (on) {
    if (m) m.status = 'active';
    else {
      const plan = E.generatePlan({ ...next.profile, trackSmoke: kind === 'cigarro', trackAlcohol: kind === 'alcool' }, today());
      const nm = plan.missions.find((x) => x.id === id);
      if (nm) next.missions.push(nm);
    }
  } else if (m) m.status = 'archived';
  commit(next);
}

function challengeSheet() {
  const ws = weekStart(today());
  const cur = state.challenges?.[ws] || E.suggestChallenge(state, today()) || {};
  const ms = state.missions.filter((m) => m.status === 'active' && m.kind !== 'once' && !m.sensitive);
  if (ms.length < 2) { toastText('Você precisa de ao menos duas missões ativas para montar um desafio.'); return; }
  const opt = (sel) => ms.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  openSheet(`<h1>Desafio da semana</h1><p class="muted">Combine duas ações que você escolheu. Conta o que você já registra — sem registro duplo.</p>
    <div class="field"><span>Tipo</span><div class="opt-list" id="ch-type">
      ${Object.entries(E.CHALLENGE_TYPES).map(([k, t]) => `<button class="opt ${cur.type === k ? 'on' : ''}" data-pick="${k}">${ic(t.icon)}<span><b>${t.name}</b><br><span class="small muted">${{ dupla: 'As duas ações no mesmo dia — constância.', variedade: 'Cada ação em dias diferentes — variedade.', retomada: 'Voltar depois de uma falha ou pausa — retomada.' }[k]}</span></span></button>`).join('')}
    </div></div>
    <label class="field"><span>Ação A</span><select class="input" id="ch-a">${opt(cur.a || ms[0].id)}</select></label>
    <label class="field"><span>Ação B</span><select class="input" id="ch-b">${opt(cur.b || ms[1].id)}</select></label>
    <div class="field"><span>Meta (vezes)</span><div class="chips" id="ch-n">${[1, 2, 3, 4, 5].map((n) => `<button class="chip ${(cur.n || 3) === n ? 'on' : ''}" data-pick="${n}">${n}</button>`).join('')}</div></div>
    <div class="field"><span>Recompensa: +${E.CHALLENGE_XP} XP em</span><div class="chips" id="ch-attr">${E.CORE_ATTRS.map((a) => `<button class="chip ${(cur.attr || 'disciplina') === a ? 'on' : ''}" data-pick="${a}">${E.ATTR_INFO[a].name}</button>`).join('')}</div></div>
    <button class="btn block" style="margin-top:18px" data-act="ch-save">${ic('check')} Assumir desafio</button>
    ${state.challenges?.[ws] ? '<button class="btn block quiet" style="margin-top:12px" data-act="ch-remove">Remover desafio</button>' : ''}`, (sh) => {
    $$('#ch-type .opt', sh).forEach((b) => b.addEventListener('click', () => { $$('#ch-type .opt', sh).forEach((x) => x.classList.remove('on')); b.classList.add('on'); }));
    pickOne($('#ch-n', sh)); pickOne($('#ch-attr', sh));
  });
}

// ------------------------------------------------------------------ Ficha

function medalSVG(pct) {
  const c = 2 * Math.PI * 56;
  const notches = Array.from({ length: 24 }, (_, i) => `<path transform="rotate(${i * 15} 66 66)" d="M66 2.5 V8" stroke="#a8743a" stroke-width="${i % 6 === 0 ? 3 : 1.4}"/>`).join('');
  return `<svg viewBox="0 0 132 132" aria-hidden="true">
    <circle cx="66" cy="66" r="62" fill="#0d1510" stroke="#6e4520" stroke-width="2"/>
    ${notches}
    <circle cx="66" cy="66" r="56" fill="none" stroke="#1a2a20" stroke-width="7"/>
    <circle cx="66" cy="66" r="56" fill="none" stroke="url(#g-gold)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct)).toFixed(1)}" transform="rotate(-90 66 66)"/>
    <circle cx="66" cy="66" r="47" fill="url(#g-bronze)" opacity=".25" stroke="#c9a24a" stroke-width="1"/>
    <path d="M66 22 l4 7 -4 7 -4 -7z M66 96 l4 7 -4 7 -4 -7z M22 66 l7 -4 7 4 -7 4z M96 66 l7 -4 7 4 -7 4z" fill="#c9a24a"/>
  </svg>`;
}

function viewFicha() {
  const t = E.totals(state);
  const li = E.levelInfo(t.total);
  const p = state.profile || {};
  const legacy = Object.keys(t.byAttr).filter((a) => !E.CORE_ATTRS.includes(a) && t.byAttr[a] > 0);
  const card = (a) => {
    const l = E.levelInfo(t.byAttr[a] || 0);
    return `<button class="attr" data-act="attr" data-a="${a}">
      <div class="glyph">${gl(a)}</div>
      <div class="an">${esc(E.attrName(a, state).toUpperCase())}</div>
      <div class="al">Nível ${l.level}</div>
      <div class="bar thin"><i style="width:${l.pct * 100}%"></i></div>
      <div class="af">${l.into}/100 · faltam ${l.remaining} XP</div></button>`;
  };
  const ins = E.insights(state, today());
  let html = `<section class="card ornate hero">
    <div class="medal">${medalSVG(li.pct)}<div class="num">${li.level}</div></div>
    <div class="name">${esc(p.name || 'Aventureiro')}</div>
    <div class="rank">${E.titleFor(li.level)}</div>
    <div class="bar thick"><i style="width:${li.pct * 100}%"></i></div>
    <div class="row small" style="margin-top:6px"><span class="grow" style="text-align:left">${t.total} XP no total</span><span class="gold">${li.into}/100 · faltam ${li.remaining} para o nível ${li.level + 1}</span></div>
  </section>
  <div class="section-title"><h2>Atributos</h2></div>
  <div class="attrs">${E.CORE_ATTRS.map(card).join('')}</div>`;
  if (legacy.length) html += `<div class="section-title"><h2>Herdados da Trilha</h2></div><div class="attrs">${legacy.map(card).join('')}</div>`;

  // Em que evoluí
  const evo = Object.entries(ins.evo).filter(([, v]) => v.now || v.before).sort((a, b) => b[1].now - a[1].now);
  html += `<div class="section-title"><h2>Em que você evoluiu</h2></div><section class="card">`;
  html += evo.length ? evo.map(([a, v]) => {
    const diff = v.now - v.before;
    return `<div class="stat-line"><span>${gl(a, 'sm')} ${esc(E.attrName(a, state))}</span><span><b class="gold">+${v.now} XP</b> <span class="small muted">em 28 dias${v.before ? ` (${diff >= 0 ? '▲' : '▼'} ${Math.abs(diff)} vs. 28 anteriores)` : ''}</span></span></div>`;
  }).join('') : '<p class="muted">Seus primeiros registros vão aparecer aqui.</p>';
  html += '</section>';

  html += `<div class="section-title"><h2>Hábitos que estão funcionando</h2></div><section class="card">`;
  html += ins.working.length ? ins.working.map((w) => `<div class="stat-line"><span>${ic(w.m.icon, 'sm')} ${esc(w.m.name)}</span><span class="gold">${w.done}/${w.planned} · ${Math.round(w.rate * 100)}%${w.streak > 1 ? ` · ${ic('flame', 'sm')}${w.streak}` : ''}</span></div>`).join('')
    : '<p class="muted">Com algumas semanas de registros, os hábitos com 70%+ de constância aparecem aqui.</p>';
  if (ins.struggling.length) html += `<hr class="divider"><p class="small muted">Pedindo ajuste: ${ins.struggling.map((s) => `<button class="link" data-act="mission-menu" data-id="${s.m.id}">${esc(s.m.name)} (${s.done}/${s.planned})</button>`).join(', ')}</p>`;
  html += '</section>';

  // Próximo desafio que faz sentido
  const rv = E.pendingReviews(state, today()).find((r) => r.kind === 'increase');
  const sug = E.suggestChallenge(state, today());
  html += `<div class="section-title"><h2>Desafio que faz sentido agora</h2></div><section class="card ornate">`;
  if (rv) html += `<p><b>${esc(rv.m.name)}</b>: você cumpriu ${rv.stats.done}/${rv.stats.planned} e achou tranquilo. Proposta: ${rv.to} por semana.</p><button class="btn small" style="margin-top:10px" data-act="tab" data-v="hoje">Ver proposta</button>`;
  else if (ins.struggling[0]) html += `<p><b>Retomada:</b> “${esc(ins.struggling[0].m.name)}” está em ${ins.struggling[0].done}/${ins.struggling[0].planned}. Que tal um dia diferente, um gatilho mais fácil ou a versão menor por uma semana?</p><button class="btn small" style="margin-top:10px" data-act="mission-menu" data-id="${ins.struggling[0].m.id}">Ajustar</button>`;
  else if (sug) html += `<p><b>${E.CHALLENGE_TYPES[sug.type].name}:</b> ${esc(E.challengeText(state, sug))}</p><button class="btn small" style="margin-top:10px" data-act="ch-edit">Montar desafio</button>`;
  else html += '<p class="muted">Adicione ao menos duas missões para receber um desafio.</p>';
  html += '</section>';
  html += `<p class="tiny muted center" style="margin-top:16px">Nível mostra XP acumulado (100 por nível). Dificuldade é outra coisa: depende do seu histórico recente e do esforço que você relata.</p>`;
  return html;
}

function attrSheet(a) {
  const t = E.totals(state);
  const l = E.levelInfo(t.byAttr[a] || 0);
  const logs = state.logs.filter((x) => x.attr === a).sort((x, y) => y.ts - x.ts);
  const groups = {};
  for (const x of logs) {
    const k = isHiddenLog(x) ? 'Escolhas de disciplina' : x.name;
    (groups[k] ||= { n: 0, xp: 0 }); groups[k].n++; groups[k].xp += x.xp || 0;
  }
  const g = Object.entries(groups).sort((x, y) => y[1].xp - x[1].xp);
  openSheet(`<div class="row"><span class="seal">${gl(a, 'lg')}</span><div class="grow"><h1>${esc(E.attrName(a, state))}</h1><div class="muted small">${esc(E.ATTR_INFO[a]?.hint || '')}</div></div></div>
    <div class="row" style="margin-top:14px"><b class="gold grow">Nível ${l.level}</b><span class="small">${l.into}/100 · faltam ${l.remaining} XP</span></div>
    <div class="bar thick" style="margin-top:6px"><i style="width:${l.pct * 100}%"></i></div>
    <div class="section-title"><h2>O que contribuiu</h2></div>
    ${g.length ? g.map(([n, v]) => `<div class="stat-line"><span>${esc(n)} <span class="muted small">×${v.n}</span></span><b class="gold">${v.xp} XP</b></div>`).join('') : '<p class="muted">Ainda sem registros.</p>'}
    ${logs.length ? `<div class="section-title"><h2>Recentes</h2></div>${logs.slice(0, 12).map((x) => `<div class="log"><span class="t">${fmtDayShort(x.day)}</span><span class="grow">${esc(isHiddenLog(x) ? 'Escolha de disciplina' : x.name)}</span><span class="xp ${x.xp ? '' : 'zero'}">+${x.xp}</span></div>`).join('')}` : ''}`);
}

// ------------------------------------------------------------------ Histórico

function viewHistorico() {
  const d = today();
  const ws = ui.histWeek || weekStart(d);
  const hide = state.settings.hideSensitive && !ui.revealSensitive;
  const sum = E.weekSummary(state, ws, d, { hideSensitive: hide });
  const end = addDays(ws, 6);
  const isCur = ws === weekStart(d);
  let html = `<section class="card ornate"><div class="wk-nav">
      <button class="icon-btn" data-act="hweek" data-v="-7" aria-label="Semana anterior">${ic('left')}</button>
      <div class="center"><h3>${isCur ? 'Esta semana' : 'Semana'}</h3><div class="small muted">${fmtDayShort(ws)} – ${fmtDayShort(end)}</div></div>
      <button class="icon-btn" data-act="hweek" data-v="7" ${isCur ? 'disabled style="opacity:.3"' : ''} aria-label="Próxima semana">${ic('right')}</button></div>
    <hr class="divider">
    ${sum.lines.length ? sum.lines.map((l) => `<div class="summary-line">${esc(l.text)}</div>`).join('') : '<p class="muted">Sem registros nesta semana.</p>'}
    <hr class="divider">
    <div class="row small"><span class="grow">${plural(sum.count, 'registro')}</span><b class="gold">${sum.xp} XP na semana</b></div>
    ${Object.entries(sum.xpBy).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([a, v]) => `<div class="row small" style="margin-top:8px">${gl(a, 'sm')}<span style="width:96px">${esc(E.attrName(a, state))}</span><div class="bar thin grow"><i style="width:${Math.min(100, (v / Math.max(...Object.values(sum.xpBy))) * 100)}%"></i></div><span class="gold" style="width:52px;text-align:right">${v}</span></div>`).join('')}
  </section>`;
  if (state.settings.hideSensitive) html += `<button class="btn small quiet" style="margin-top:12px" data-act="reveal">${ic(ui.revealSensitive ? 'eye-off' : 'eye', 'sm')} ${ui.revealSensitive ? 'Ocultar detalhes privados' : 'Mostrar detalhes privados'}</button>`;

  for (let i = 6; i >= 0; i--) {
    const day = addDays(ws, i);
    if (day > d) continue;
    const ag = E.agenda(state, day, d).filter((it) => !it.once);
    const logs = state.logs.filter((l) => l.day === day).sort((a, b) => b.ts - a.ts);
    const free = E.isFree(state, day);
    if (!ag.length && !logs.length && !free) {
      html += `<div class="day-h"><span>${day === d ? 'Hoje' : day === addDays(d, -1) ? 'Ontem' : fmtDayLong(day)}</span><span class="tiny muted">sem missão marcada</span></div>`;
      continue;
    }
    html += `<div class="day-h"><span>${day === d ? 'Hoje' : day === addDays(d, -1) ? 'Ontem' : fmtDayLong(day)}</span>${free ? '<span class="st livre">Dia livre</span>' : ''}</div><section class="card" style="padding:12px 14px">`;
    if (ag.length) html += `<div class="chips" style="margin-bottom:${logs.length ? 10 : 0}px">${ag.map((it) => `<span class="row" style="gap:6px;font-size:15px">${esc(shortName(it.m))} ${statusTag(it.status)}</span>`).join('')}</div>`;
    html += logs.map((l) => `<div class="log"><span class="t">${fmtTime(l.ts)}</span><span class="grow">${esc(isHiddenLog(l) ? 'Escolha de disciplina' : l.name)}${l.trigger ? `<span class="small muted"> · ${esc(l.trigger)}</span>` : ''}${l.type === 'small' ? ' <span class="tag">menor</span>' : ''}${l.bonus ? ' <span class="tag">fora do plano</span>' : ''}${l.meta?.task ? `<span class="small muted"> · ${esc(l.meta.task)}</span>` : ''}</span>
      <span class="xp ${l.xp ? '' : 'zero'}">${l.xp ? `+${l.xp}` : '0'} ${esc((E.attrName(l.attr, state)).slice(0, 4))}</span>
      ${l.type === 'challenge' ? '' : `<button class="icon-btn" style="width:36px;height:36px" data-act="undo-log" data-id="${esc(l.id)}" aria-label="Desfazer ${esc(l.name)}">${ic('undo', 'sm')}</button>`}</div>`).join('');
    html += '</section>';
  }
  return html;
}

// ------------------------------------------------------------------ Ajustes, backup e migração

function isStandalone() {
  return window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}

function settingsSheet() {
  const p = state.profile || {};
  const mig = state.migration;
  openSheet(`<h1>Ajustes</h1>
    <div class="section-title"><h2>Perfil e plano</h2></div>
    <button class="btn block ghost" data-act="redo-onb">${ic('scroll')} Rever minhas respostas e o plano</button>
    <p class="tiny muted" style="margin-top:6px">Missões que saírem do plano são arquivadas, nunca apagadas.</p>

    <div class="section-title"><h2>Privacidade</h2></div>
    <div class="toggle"><span>Acompanhar cigarro</span><button class="switch ${p.trackSmoke ? 'on' : ''}" data-act="track" data-k="cigarro" data-on="${p.trackSmoke ? 0 : 1}" role="switch" aria-checked="${!!p.trackSmoke}" aria-label="Acompanhar cigarro"></button></div>
    <div class="toggle"><span>Acompanhar álcool</span><button class="switch ${p.trackAlcohol ? 'on' : ''}" data-act="track" data-k="alcool" data-on="${p.trackAlcohol ? 0 : 1}" role="switch" aria-checked="${!!p.trackAlcohol}" aria-label="Acompanhar álcool"></button></div>
    <div class="toggle"><span>Ocultar detalhes de cigarro e álcool nos resumos</span><button class="switch ${state.settings.hideSensitive ? 'on' : ''}" data-act="set" data-k="hideSensitive" role="switch" aria-checked="${!!state.settings.hideSensitive}" aria-label="Ocultar detalhes"></button></div>

    <div class="section-title"><h2>Animações</h2></div>
    <div class="toggle"><span>Reduzir movimento no app<br><span class="tiny muted">O ajuste “Reduzir Movimento” do iPhone é sempre respeitado.</span></span><button class="switch ${state.settings.motion === 'reduce' ? 'on' : ''}" data-act="motion" role="switch" aria-checked="${state.settings.motion === 'reduce'}" aria-label="Reduzir movimento"></button></div>

    <div class="section-title"><h2>Backup</h2></div>
    <p class="small muted">Seus dados ficam só neste aparelho. Exporte de vez em quando e guarde no app Arquivos.</p>
    <div class="btn-row" style="margin-top:10px"><button class="btn" data-act="export">${ic('download')} Exportar</button><button class="btn ghost" data-act="import">${ic('upload')} Importar</button></div>
    <button class="btn block quiet" style="margin-top:12px" data-act="paste-import">Colar dados (texto JSON)</button>
    <input type="file" id="import-file" accept="application/json,.json,text/plain" hidden>

    <div class="section-title"><h2>Migração da Trilha</h2></div>
    <p class="small">${mig ? `<b class="gold">Migração realizada</b> em ${new Date(mig.at).toLocaleDateString('pt-BR')}: ${mig.logs ?? '—'} registros e ${mig.missions ?? '—'} missões trazidos${mig.auto ? ' automaticamente' : ''}.` : '<b class="gold">Compatibilidade preparada</b>, migração ainda não realizada.'}</p>
    <p class="small muted" style="margin-top:8px">O Crônica entende o formato antigo <code>trilha-v1</code> (missions, logs, profile) e preserva atributos como Inteligência e Prosperidade. Como este app está em outro endereço, ele <b>não consegue ler</b> o armazenamento do endereço antigo. Leve os dados por um backup JSON: se a Trilha tiver exportação, use-a e importe aqui; ou use o atalho abaixo.</p>
    <button class="btn block quiet" style="margin-top:10px" data-act="migration-help">Como copiar os dados da Trilha</button>

    <div class="section-title"><h2>Instalação</h2></div>
    <p class="small muted">${isStandalone() ? 'Você está usando o Crônica instalado na Tela de Início. Funciona offline.' : 'No Safari: Compartilhar → Adicionar à Tela de Início. Depois do primeiro carregamento, funciona offline.'}</p>

    <div class="section-title"><h2>Demonstração</h2></div>
    <p class="small muted">Abre uma cópia com dados de exemplo, separada dos seus dados.</p>
    <button class="btn block quiet" style="margin-top:8px" data-act="${S.isDemo() ? 'exit-demo' : 'open-demo'}">${S.isDemo() ? 'Sair da demonstração' : 'Abrir demonstração'}</button>

    <div class="section-title"><h2>Zona de cuidado</h2></div>
    <button class="btn block danger" data-act="wipe">Apagar dados deste aparelho</button>
    <p class="tiny muted center" style="margin-top:14px">Crônica ${VERSION} · sem conta, sem assinatura, sem servidor.</p>`, (sh) => {
    $('#import-file', sh).addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      handleImport(await f.text());
    });
  });
}

async function exportBackup() {
  const json = JSON.stringify(E.makeBackup(state), null, 1);
  const name = `cronica-backup-${today()}.json`;
  let file;
  try { file = new File([json], name, { type: 'application/json' }); } catch { file = null; }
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
  if (!p.ok) { openSheet(`<h1>Não deu para importar</h1><p>${esc(p.errors.join(' '))}</p><button class="btn block" style="margin-top:16px" data-act="sheet-close">Ok</button>`); return; }
  const preview = E.mergeState(state, p.state);
  pendingImport = p.state;
  const xpNew = E.totals(preview.state).total - E.totals(state).total;
  openSheet(`<h1>Importar ${p.kind === 'trilha' ? 'dados da Trilha' : 'backup do Crônica'}</h1>
    <div class="stat-line"><span>Registros no arquivo</span><b>${p.state.logs.length}</b></div>
    <div class="stat-line"><span>Novos (serão adicionados)</span><b class="gold">${preview.added}</b></div>
    <div class="stat-line"><span>Já existentes (ignorados)</span><b>${preview.skipped}</b></div>
    <div class="stat-line"><span>Missões novas</span><b>${preview.missionsAdded}</b></div>
    <div class="stat-line"><span>XP que entra</span><b class="gold">+${xpNew}</b></div>
    ${p.warnings.length ? `<p class="small muted" style="margin-top:8px">${esc(p.warnings.slice(0, 3).join(' '))}${p.warnings.length > 3 ? ` (+${p.warnings.length - 3})` : ''}</p>` : ''}
    ${p.kind === 'trilha' ? '<p class="small" style="margin-top:10px">Missões antigas entram <b>pausadas</b> (retome as que quiser). O XP e os atributos antigos são preservados.</p>' : ''}
    <button class="btn block" style="margin-top:16px" data-act="import-confirm" ${preview.added || preview.missionsAdded ? '' : 'disabled'}>${preview.added || preview.missionsAdded ? 'Importar' : 'Nada novo para importar'}</button>
    <button class="btn block quiet" style="margin-top:10px" data-act="sheet-close">Cancelar</button>`);
}

function migrationHelp() {
  const bm = "javascript:(()=>{const d=localStorage.getItem('trilha-v1');if(!d){alert('Nada salvo como trilha-v1 neste navegador.');return}navigator.clipboard.writeText(d).then(()=>alert('Dados da Trilha copiados. Abra o Crônica: Ajustes, Colar dados.'),()=>prompt('Copie este texto:',d))})()";
  openSheet(`<h1>Trazer dados da Trilha</h1>
    <p class="small">Cada endereço guarda seus próprios dados, e no iPhone o app da Tela de Início tem um armazenamento separado do Safari. Por isso a cópia precisa ser feita no lugar onde você usava a Trilha.</p>
    <p class="small" style="margin-top:10px"><b class="gold">1. Se a Trilha tiver exportação:</b> exporte o JSON e use <i>Importar</i> aqui.</p>
    <p class="small" style="margin-top:10px"><b class="gold">2. Se você usava pelo Safari:</b> crie um favorito, edite o endereço dele e cole o atalho abaixo. Abra a Trilha no Safari e toque nesse favorito: os dados vão para a área de transferência. Depois, aqui: <i>Colar dados</i>.</p>
    <textarea class="input tiny" readonly style="margin-top:8px;min-height:110px">${esc(bm)}</textarea>
    <button class="btn block ghost" style="margin-top:10px" data-act="copy" data-text="${esc(bm)}">Copiar atalho</button>
    <p class="small muted" style="margin-top:10px">Se os dados existem só no app da Tela de Início antigo e ele não tem exportação, o iPhone não permite lê-los de fora. Importar o mesmo conteúdo duas vezes não duplica XP.</p>`);
}

function pasteImportSheet() {
  openSheet(`<h1>Colar dados</h1><p class="small muted">Cole um backup do Crônica ou o conteúdo de <code>trilha-v1</code>.</p>
    <textarea class="input" id="paste-json" style="min-height:180px" placeholder='{"missions":[...],"logs":[...]}'></textarea>
    <button class="btn block" style="margin-top:14px" data-act="paste-go">Verificar</button>`);
}

// ------------------------------------------------------------------ conversa inicial

const STEPS = ['intro', 'prioridades', 'facil', 'dificil', 'treino', 'dias', 'fimdesemana', 'tempo', 'privado', 'ajustes', 'plano'];

function startOnboarding(profile) {
  const base = { name: '', priorities: [], easy: [], hard: [], workDays: [], periods: [], weekendDifferent: null, weekendPeriods: [], timeNormal: null, timeBusy: null, training: { perWeek: null, days: [], level: null }, trackSmoke: false, trackAlcohol: false, variants: {}, removed: [] };
  onb = { step: 0, p: { ...base, ...(profile ? clone(profile) : {}) }, editing: !!profile?.onboarded };
  onb.p.training = { ...base.training, ...(onb.p.training || {}) };
  onb.p.removed ||= onb.p.removedTemplates || []; onb.p.variants ||= {};
  persistOnb();
}

function areaOpts(sel, key, max) {
  return `<div class="opt-list">${E.AREA_KEYS.map((a) => {
    const i = sel.indexOf(a);
    return `<button class="opt ${i >= 0 ? 'on' : ''}" data-act="onb-toggle" data-k="${key}" data-v="${a}" ${max ? `data-max="${max}"` : ''}>
      <span class="ico">${ic(E.AREAS[a].icon)}</span><span>${E.AREAS[a].label}</span>${i >= 0 ? `<span class="badge">${max ? i + 1 : '✓'}</span>` : ''}</button>`;
  }).join('')}</div>`;
}
const chipSet = (key, values, sel, labels, multi = true) => `<div class="chips">${values.map((v, i) => {
  const on = multi ? (sel || []).includes(v) : sel === v;
  return `<button class="chip ${typeof v === 'number' && labels === WD_SHORT ? 'day' : ''} ${on ? 'on' : ''}" data-act="onb-chip" data-k="${key}" data-v="${v}" data-multi="${multi ? 1 : 0}" data-num="${typeof v === 'number' ? 1 : 0}">${labels ? (typeof labels === 'function' ? labels(v) : labels[v]) : v}</button>`;
}).join('')}</div>`;

function getPath(o, path) { return path.split('.').reduce((a, k) => (a ? a[k] : undefined), o); }
function setPath(o, path, v) { const ks = path.split('.'); let t = o; for (const k of ks.slice(0, -1)) t = t[k] ||= {}; t[ks[ks.length - 1]] = v; }

function onbRelevant(step) {
  const p = onb.p;
  if (step === 'ajustes') {
    const s = new Set([...(p.priorities || []), ...(p.hard || [])]);
    return s.has('hidratacao') || s.has('alimentacao') || s.has('sono') || s.has('recuperacao');
  }
  return true;
}

function renderOnboarding() {
  const step = STEPS[onb.step];
  const p = onb.p;
  let q = '', hint = '', body = '', next = 'Continuar', canSkip = true, canNext = true;
  const wd = [1, 2, 3, 4, 5, 6, 0];
  switch (step) {
    case 'intro':
      return `<div class="onb"><div class="content splash">
        <div class="big-crest" aria-hidden="true"></div>
        <h1>Crônica</h1>
        <p class="hint" style="margin-top:10px">Pequenas ações de saúde e performance, registradas como uma jornada. Algumas perguntas curtas — uma por tela — e o seu primeiro plano fica pronto.</p>
        <label class="field" style="text-align:left"><span>Como quer ser chamado? (opcional)</span><input class="input" id="onb-name" maxlength="30" value="${esc(p.name || '')}" placeholder="Seu nome"></label>
      </div>
      <div class="nav" style="flex-direction:column">
        <button class="btn block" data-act="onb-next">${onb.editing ? 'Rever respostas' : 'Começar'}</button>
        ${onb.editing ? '<button class="btn block quiet" data-act="onb-cancel">Cancelar</button>' : `<div class="row" style="justify-content:center"><button class="link" data-act="open-demo">Ver demonstração</button><button class="link" data-act="onb-import">Restaurar backup</button></div>`}
      </div><input type="file" id="import-file" accept="application/json,.json,text/plain" hidden></div>`;
    case 'prioridades':
      q = 'Quais são suas três prioridades agora?';
      hint = 'Toque na ordem de importância. A primeira pesa mais nas recomendações.';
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
      hint = 'Ex.: “treino eu mantenho, mas esqueço de beber água durante o dia”. Isso muda a ordem do plano.';
      body = areaOpts(p.hard, 'hard');
      break;
    case 'treino':
      q = 'Com que frequência você treina hoje?';
      hint = 'Confirme sua rotina atual — ela pode mudar, e você pode editar depois.';
      body = chipSet('training.perWeek', [0, 1, 2, 3, 4, 5, 6, 7], p.training.perWeek, (v) => (v === 0 ? 'Não treino agora' : `${v}×/sem`), false);
      if (p.training.perWeek > 0) {
        body += `<div class="field"><span>Em quais dias? (opcional)</span>${chipSet('training.days', wd, p.training.days, WD_SHORT)}</div>
          <div class="field"><span>Sua experiência</span>${chipSet('training.level', ['iniciante', 'intermediario', 'experiente'], p.training.level, { iniciante: 'Iniciante', intermediario: 'Intermediário', experiente: 'Experiente (hipertrofia)' }, false)}</div>
          <div class="field"><span>Período do treino (opcional)</span>${chipSet('training.period', ['manha', 'tarde', 'noite'], p.training.period, PERIOD_LABEL, false)}</div>`;
      }
      canNext = p.training.perWeek != null;
      break;
    case 'dias':
      q = 'Quais dias e períodos realmente funcionam para você?';
      hint = 'O plano só marca missões nesses dias. Os outros não quebram sequências.';
      body = `<div class="field"><span>Dias</span>${chipSet('workDays', wd, p.workDays, WD_SHORT)}</div>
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
      q = 'Quanto tempo você tem?';
      hint = 'Para missões que exigem tempo próprio (foco, recuperação, organização).';
      body = `<div class="field"><span>Em um dia normal</span>${chipSet('timeNormal', [5, 10, 20, 30, 45], p.timeNormal, (v) => `${v} min`, false)}</div>
        <div class="field"><span>Em um dia corrido</span>${chipSet('timeBusy', [2, 5, 10], p.timeBusy, (v) => `${v} min`, false)}</div>`;
      canNext = p.timeNormal != null;
      break;
    case 'privado':
      q = 'Quer acompanhar escolhas sobre cigarro ou álcool?';
      hint = 'Opções independentes, privadas e desligadas por padrão. Um toque registra quando você teve vontade e escolheu não fazer. Nada de metas de “sentir vontade” e nenhum XP é retirado por recaídas.';
      body = `<div class="toggle"><span>${ic('shield', 'sm')} Cigarro</span><button class="switch ${p.trackSmoke ? 'on' : ''}" data-act="onb-switch" data-k="trackSmoke" role="switch" aria-checked="${!!p.trackSmoke}" aria-label="Cigarro"></button></div>
        <div class="toggle"><span>${ic('shield', 'sm')} Álcool</span><button class="switch ${p.trackAlcohol ? 'on' : ''}" data-act="onb-switch" data-k="trackAlcohol" role="switch" aria-checked="${!!p.trackAlcohol}" aria-label="Álcool"></button></div>
        <div class="toggle"><span>Ocultar esses detalhes nos resumos</span><button class="switch ${state.settings.hideSensitive ? 'on' : ''}" data-act="set" data-k="hideSensitive" role="switch" aria-checked="${!!state.settings.hideSensitive}" aria-label="Ocultar nos resumos"></button></div>`;
      break;
    case 'ajustes': {
      q = 'Só alguns detalhes práticos';
      hint = 'Gatilhos reais funcionam melhor que lembretes genéricos.';
      const s = new Set([...(p.priorities || []), ...(p.hard || [])]);
      if (s.has('hidratacao')) {
        const opts = ['Na primeira pausa do expediente', 'Ao sentar para trabalhar', 'Ao voltar do almoço', 'Antes do treino', 'Ao chegar em casa', 'Ao acordar'];
        const cur = p.waterTriggers?.length ? p.waterTriggers : E.defaultWaterTriggers(p).slice(0, (p.priorities[0] === 'hidratacao' || p.hard.includes('hidratacao')) ? 2 : 1);
        if (!p.waterTriggers) p.waterTriggers = cur;
        body += `<div class="field"><span>Quando beber água? (gatilhos)</span><div class="chips">${opts.map((o) => `<button class="chip ${cur.includes(o) ? 'on' : ''}" data-act="onb-chip" data-k="waterTriggers" data-v="${esc(o)}" data-multi="1">${esc(o)}</button>`).join('')}</div>
          <p class="tiny muted" style="margin-top:6px">Cada gatilho cumprido vale 5 XP de Vitalidade. Beber mais vezes fica no histórico, sem pontos extras.</p></div>`;
      }
      if (s.has('alimentacao')) {
        const cand = (p.workDays.length ? p.workDays : [1, 2, 3, 4, 5]);
        if (!p.saladDays) { const c = cand.filter((d) => d >= 1 && d <= 5); const base = c.length >= 2 ? c : cand; p.saladDays = base.length >= 4 ? [base[1], base[3]] : base.slice(0, 2); }
        body += `<div class="field"><span>Salada no almoço: em quais dias? (comece com 2)</span>${chipSet('saladDays', wd, p.saladDays, WD_SHORT)}</div>`;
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
      const cat = E.catalog(p);
      const removedAreas = p.removed || [];
      body = `<p class="plan-sentence">${esc(plan.summary)}</p>
        <p class="small muted" style="margin:10px 0 4px">Troque ou remova qualquer sugestão. Tudo pode ser editado depois.</p>
        <section class="card" style="margin-top:12px">${plan.all.map((m) => {
          const removed = removedAreas.includes(m.template);
          const swappable = m.area && cat[m.area]?.length > 1 && !m.sensitive;
          return `<div class="mission" style="${removed ? 'opacity:.45' : ''}"><span class="ico">${ic(m.icon)}</span><div class="body">
            <div class="name">${esc(m.name)}</div>
            <div class="sub"><span>${kindLabel(m)}</span><span class="gold">+${m.xp} ${E.attrName(m.attr, state)}</span></div>
            <p class="small" style="margin-top:4px">${esc(m.criterion)}</p><p class="tiny muted" style="margin-top:2px">${esc(m.reason)}</p>
            <div class="row" style="margin-top:6px">${swappable && !removed ? `<button class="btn small ghost" data-act="onb-swap" data-area="${m.area}">Trocar</button>` : ''}
            <button class="btn small quiet" data-act="onb-remove" data-t="${m.template}">${removed ? 'Incluir' : 'Remover'}</button></div></div></div>`;
        }).join('')}</section>`;
      break;
    }
  }
  return `<div class="onb">
    <div class="progress" aria-label="Passo ${onb.step} de ${STEPS.length - 1}">${STEPS.slice(1).map((_, i) => `<i class="${i < onb.step ? 'on' : ''}"></i>`).join('')}</div>
    <div class="content"><div class="q">${q}</div>${hint ? `<p class="hint">${hint}</p>` : ''}${body}</div>
    <div class="nav">
      <button class="btn quiet" style="flex:0 0 auto" data-act="onb-back" aria-label="Voltar">${ic('left')}</button>
      ${canSkip ? '<button class="btn quiet" style="flex:0 0 auto" data-act="onb-skip">Pular</button>' : ''}
      <button class="btn" data-act="onb-next" ${canNext ? '' : 'disabled'}>${next}</button>
    </div></div>`;
}

function draftProfile() {
  const p = clone(onb.p);
  if (!p.workDays.length) p.workDays = [1, 2, 3, 4, 5];
  if (!p.periods.length) p.periods = ['manha', 'tarde'];
  if (p.timeNormal == null) p.timeNormal = 20;
  if (p.timeBusy == null) p.timeBusy = 5;
  if (p.training.perWeek == null) p.training.perWeek = 0;
  if (p.weekendDifferent == null) p.weekendDifferent = false;
  return p;
}

function planFromDraft() {
  const p = draftProfile();
  const plan = E.generatePlan(p, today());
  const removed = p.removed || [];
  return { all: plan.missions, missions: plan.missions.filter((m) => !removed.includes(m.template)), summary: E.planSummary(p, plan.missions.filter((m) => !removed.includes(m.template))) };
}

function onbNav(dir) {
  let s = onb.step + dir;
  while (s > 0 && s < STEPS.length - 1 && !onbRelevant(STEPS[s])) s += dir;
  if (s < 0) s = 0;
  if (dir < 0 && onb.step === 0) return;
  onb.step = Math.min(STEPS.length - 1, s);
  persistOnb();
  render();
  window.scrollTo(0, 0);
}

function finishOnboarding() {
  const p = draftProfile();
  const plan = planFromDraft();
  delete p.removed;
  const profile = { ...p, removedTemplates: onb.p.removed };
  let next = E.applyPlan(state, { missions: plan.missions }, profile);
  const wasEditing = onb.editing;
  onb = null;
  persistOnb();
  view = 'hoje';
  commit(next);
  toastText(wasEditing ? 'Plano atualizado. Histórico preservado.' : 'Sua Crônica começou. Boa jornada!');
}

// ------------------------------------------------------------------ demonstração

function demoState() {
  const p = { name: 'Demonstração', priorities: ['hidratacao', 'alimentacao', 'sono'], easy: ['treino'], hard: ['hidratacao'], workDays: [1, 2, 3, 4, 5], periods: ['manha', 'tarde'], weekendDifferent: false, timeNormal: 20, timeBusy: 5, training: { perWeek: 4, days: [1, 2, 4, 5], level: 'experiente' }, trackSmoke: true, windDown: '22:30', onboarded: true };
  const t = today();
  let s = E.applyPlan(E.emptyState(), E.generatePlan(p, addDays(t, -24)), p);
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let i = 24; i >= 1; i--) {
    const d = addDays(t, -i);
    for (const m of s.missions) {
      if (!E.isScheduled(s, m, d)) continue;
      const base = new Date(d + 'T09:00:00').getTime();
      if (m.triggers) m.triggers.forEach((_, k) => { if (rnd() < 0.75) s = E.logAction(s, { missionId: m.id, day: d, now: base + k * 5 * 3600e3, triggerIndex: k }).state; });
      else if (rnd() < 0.72) s = E.logAction(s, { missionId: m.id, day: d, now: base + 3 * 3600e3, meta: { effort: rnd() < 0.6 ? 'tranquilo' : 'ok' } }).state;
    }
    if (rnd() < 0.35) s = E.logAction(s, { missionId: 'tpl-resist-cigarro', day: d, now: new Date(d + 'T20:00:00').getTime() }).state;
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
  if (act === 'sheet-scrim' && e.target !== t) return;
  const id = t.dataset.id;
  const h = handlers[act];
  if (h) { e.preventDefault(); h(t, id); }
  if (t.dataset.close && act !== 'complete') closeSheet();
});

const handlers = {
  'sheet-scrim': () => closeSheet(),
  'sheet-close': () => closeSheet(),
  tab: (t) => { view = t.dataset.v; closeSheet(); render(); window.scrollTo(0, 0); },
  settings: () => settingsSheet(),
  'hide-install': () => commit({ ...state, settings: { ...state.settings, hideInstall: true } }),

  complete: (t, id) => {
    if (!guard('c' + id)) return;
    if (t.dataset.close) closeSheet();
    const target = t.dataset.close ? document.querySelector(`.seal[data-id="${id}"]`) || t : t;
    doLog({ missionId: id, variant: t.dataset.variant }, target);
  },
  quick: (t, id) => {
    if (!guard('q' + id)) return;
    if (t.dataset.close) closeSheet();
    doLog({ missionId: id }, t);
  },
  trigger: (t, id) => {
    if (!guard('t' + id + t.dataset.idx)) return;
    doLog({ missionId: id, triggerIndex: Number(t.dataset.idx) }, t);
  },
  'undo-trigger': (t, id) => {
    const lid = `t:${id}:${today()}:${t.dataset.idx}`;
    const l = state.logs.find((x) => x.id === lid);
    if (l) confirmSheet('Desfazer registro?', `“${esc(l.name)} — ${esc(l.trigger)}” (+${l.xp} XP). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id: lid });
  },
  'undo-mission': (t, id) => {
    const l = E.completionOf(state, id, today()) || state.logs.find((x) => x.missionId === id && x.type === 'complete');
    if (l) confirmSheet('Desfazer conclusão?', `“${esc(l.name)}” (+${l.xp} XP de ${esc(E.attrName(l.attr, state))}). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id: l.id });
  },
  'undo-log': (t, id) => {
    const l = state.logs.find((x) => x.id === id);
    if (!l) return;
    confirmSheet('Desfazer registro?', `“${esc(isHiddenLog(l) ? 'Escolha de disciplina' : l.name)}” em ${fmtDayShort(l.day)} (+${l.xp} XP). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id });
  },
  'undo-confirm': (t, id) => { closeSheet(); undo(id); },
  'toast-undo': (t, id) => { closeToast(); undo(id); },
  effort: (t, id) => {
    commit(E.updateLogMeta(state, id, { effort: t.dataset.e }), { noRender: true });
    closeToast(); toastText('Anotado. Isso ajusta a dificuldade — não o nível.');
  },
  context: (t, id) => { closeToast(); contextSheet(id); },
  'context-save': (t, id) => {
    const sh = $('.sheet');
    const meta = { context: pickedAll($('#cx', sh)), note: $('#cx-note', sh).value.trim() || undefined };
    closeSheet(); commit(E.updateLogMeta(state, id, meta)); toastText('Contexto salvo.');
  },

  'mission-menu': (t, id) => missionMenu(id),
  resched: (t, id) => {
    const d = today();
    closeSheet();
    commit(E.reschedule(state, id, d, t.dataset.to));
    toastText(`Reagendada para ${WD_SHORT[weekday(t.dataset.to)].toLowerCase()} (${fmtDayShort(t.dataset.to)}). A sequência continua.`);
  },
  'mission-free': (t, id) => { closeSheet(); commit(E.markMissionFree(state, id, today())); toastText('Liberada hoje. A sequência continua.'); },
  'clear-mark': (t, id) => { closeSheet(); commit(E.clearMark(state, id, today())); },
  'toggle-free': () => { const d = today(); commit(E.setFreeDay(state, d, !E.isFree(state, d))); },
  'toggle-busy': (t) => {
    const d = today(); const on = !E.isBusy(state, d);
    commit(E.setBusy(state, d, on));
    if ($('.sheet')) busySheet();
  },
  busy: () => busySheet(),

  focus: (t, id) => focusSheet(id),
  'focus-start': (t, id) => {
    const sh = $('.sheet');
    const minutes = Number(picked($('#f-min', sh)) || 10);
    const task = $('#f-task', sh).value.trim();
    const now = Date.now();
    const next = clone(state);
    next.timer = { id: uid('tm'), missionId: id, task, minutes, startedAt: now, endsAt: now + minutes * 60000 };
    next.settings.lastTask = task;
    closeSheet(); view = 'hoje'; commit(next); window.scrollTo(0, 0);
  },
  'timer-cancel': () => confirmSheet('Interromper o bloco?', 'O bloco não será registrado. Tudo bem — dá para começar outro mais curto.', 'Interromper', 'timer-cancel-ok'),
  'timer-cancel-ok': () => { closeSheet(); commit({ ...state, timer: null }); },

  'free-log': () => freeLogSheet(),
  'free-save': () => {
    const sh = $('.sheet');
    const name = $('#fl-name', sh).value.trim();
    if (!name) { A.shake($('#fl-name', sh)); return; }
    const attr = picked($('#fl-attr', sh)) || 'vitalidade';
    closeSheet();
    doLog({ free: { name, attr } }, document.querySelector('[data-act="free-log"] .seal') || null);
  },

  'rv-effort': (t, id) => commit(E.setReviewEffort(state, id, t.dataset.ws, t.dataset.e)),
  rv: (t, id) => {
    const d = t.dataset.d;
    commit(E.applyReview(state, id, t.dataset.ws, d));
    const m = E.findMission(state, id);
    toastText(d === 'increase' ? `Novo ritmo: ${m.days.length}× por semana (${fmtDays(m.days)}).` : d === 'reduce' ? `Ajustado para ${m.days.length}× por semana.` : 'Mantido. Constância vale mais que volume.');
  },
  'rv-swap': (t, id) => {
    const m = E.findMission(state, id);
    const allowed = [1, 2, 3, 4, 5, 6, 0];
    openSheet(`<h1>Trocar dia</h1><p class="muted">Qual dia não funcionou e qual tentar no lugar?</p>
      <div class="field"><span>Sair</span><div class="chips" id="sw-from">${m.days.map((d) => `<button class="chip day" data-pick="${d}">${WD_SHORT[d]}</button>`).join('')}</div></div>
      <div class="field"><span>Entrar</span><div class="chips" id="sw-to">${allowed.filter((d) => !m.days.includes(d)).map((d) => `<button class="chip day" data-pick="${d}">${WD_SHORT[d]}</button>`).join('')}</div></div>
      <button class="btn block" style="margin-top:16px" data-act="rv-swap-ok" data-id="${id}" data-ws="${t.dataset.ws}">Trocar</button>`, (sh) => { pickOne($('#sw-from', sh)); pickOne($('#sw-to', sh)); });
  },
  'rv-swap-ok': (t, id) => {
    const sh = $('.sheet');
    const from = picked($('#sw-from', sh)), to = picked($('#sw-to', sh));
    if (from == null || to == null) { toastText('Escolha os dois dias.'); return; }
    closeSheet(); commit(E.applyReview(state, id, t.dataset.ws, 'swap-day', { from: Number(from), to: Number(to) }));
  },
  'rv-trigger': (t, id) => {
    const m = E.findMission(state, id);
    openSheet(`<h1>Gatilho mais conveniente</h1><p class="muted">Ligue a missão a algo que já acontece no seu dia.</p>
      <label class="field"><span>Novo gatilho</span><input class="input" id="rv-trig" value="${esc(m.criterion)}" placeholder="Ex.: pedir salada junto com o prato principal"></label>
      <button class="btn block" style="margin-top:16px" data-act="rv-trigger-ok" data-id="${id}" data-ws="${t.dataset.ws}">Salvar</button>`);
  },
  'rv-trigger-ok': (t, id) => {
    const v = $('#rv-trig').value.trim();
    closeSheet(); commit(E.applyReview(state, id, t.dataset.ws, 'trigger', { trigger: v }));
  },

  'ch-accept': (t) => { const c = JSON.parse(t.dataset.c); commit(E.setChallenge(state, weekStart(today()), c)); toastText('Desafio assumido! Ele conta o que você já registra.'); },
  'ch-edit': () => challengeSheet(),
  'ch-save': () => {
    const sh = $('.sheet');
    const type = $('#ch-type .opt.on', sh)?.dataset.pick || 'dupla';
    const a = $('#ch-a', sh).value, b = $('#ch-b', sh).value;
    if (a === b) { toastText('Escolha duas ações diferentes.'); return; }
    closeSheet();
    commit(E.setChallenge(state, weekStart(today()), { type, a, b, n: Number(picked($('#ch-n', sh)) || 3), attr: picked($('#ch-attr', sh)) || 'disciplina' }));
  },
  'ch-remove': () => { closeSheet(); commit(E.setChallenge(state, weekStart(today()), null)); },

  mfilter: (t) => { ui.missionFilter = t.dataset.v; render(); },
  'new-mission': () => missionEditor(null),
  'edit-mission': (t, id) => missionEditor(id),
  'save-mission': (t) => saveMission(t.dataset.id || null, $('.sheet')),
  mstatus: (t, id) => {
    const next = clone(state);
    E.findMission(next, id).status = t.dataset.s;
    closeSheet(); commit(next);
    toastText({ paused: 'Missão pausada.', archived: 'Missão arquivada. Histórico mantido.', active: 'Missão retomada.' }[t.dataset.s]);
  },
  catalog: () => catalogSheet(),
  'cat-add': (t) => addFromCatalog(t.dataset.area, t.dataset.t),
  track: (t) => { const on = t.dataset.on === '1'; setTracking(t.dataset.k, on); if ($('.sheet')) { if ($('.sheet h1')?.textContent === 'Ajustes') settingsSheet(); else closeSheet(); } },

  attr: (t) => attrSheet(t.dataset.a),
  hweek: (t) => { const d = today(); const cur = ui.histWeek || weekStart(d); const n = addDays(cur, Number(t.dataset.v)); ui.histWeek = n > weekStart(d) ? weekStart(d) : n; render(); },
  reveal: () => { ui.revealSensitive = !ui.revealSensitive; render(); },

  set: (t) => {
    const k = t.dataset.k;
    commit({ ...state, settings: { ...state.settings, [k]: !state.settings[k] } });
    t.classList.toggle('on'); t.setAttribute('aria-checked', String(!!state.settings[k]));
  },
  motion: (t) => {
    const v = state.settings.motion === 'reduce' ? 'auto' : 'reduce';
    A.setReduce(v === 'reduce');
    commit({ ...state, settings: { ...state.settings, motion: v } });
    t.classList.toggle('on', v === 'reduce');
  },
  export: () => exportBackup(),
  import: () => $('#import-file')?.click(),
  'onb-import': () => {
    const f = $('#import-file');
    f.onchange = async (e) => { const file = e.target.files[0]; if (file) handleImport(await file.text()); };
    f.click();
  },
  'paste-import': () => pasteImportSheet(),
  'paste-go': () => { const v = $('#paste-json').value; closeSheet(); handleImport(v); },
  'import-confirm': () => {
    if (!pendingImport) return;
    const r = E.mergeState(state, pendingImport);
    if (pendingImport.migration && !state.migration) r.state.migration = { ...pendingImport.migration, at: Date.now() };
    pendingImport = null;
    closeSheet();
    if (onb && r.state.profile?.onboarded) { onb = null; persistOnb(); }
    commit(r.state);
    toastText(`${plural(r.added, 'registro adicionado', 'registros adicionados')}, ${r.skipped} já existia${r.skipped === 1 ? '' : 'm'} (ignorado${r.skipped === 1 ? '' : 's'}).`);
  },
  'migration-help': () => migrationHelp(),
  copy: async (t) => { try { await navigator.clipboard.writeText(t.dataset.text); toastText('Copiado.'); } catch { toastText('Selecione o texto e copie manualmente.'); } },
  'open-demo': () => { location.href = './?demo=1'; },
  'exit-demo': () => { location.href = './'; },
  wipe: () => openSheet(`<h1>Apagar dados deste aparelho</h1><p>Isso remove missões, registros e XP ${S.isDemo() ? 'da demonstração' : 'reais'} deste aparelho. Exporte um backup antes. Digite <b>APAGAR</b> para confirmar.</p>
    <input class="input" id="wipe-txt" style="margin-top:12px" autocomplete="off"><button class="btn block danger" style="margin-top:14px" data-act="wipe-ok">Apagar</button>`),
  'wipe-ok': () => {
    if ($('#wipe-txt').value.trim().toUpperCase() !== 'APAGAR') { A.shake($('#wipe-txt')); return; }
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
    const step = STEPS[onb.step];
    if (step === 'prioridades' && !onb.p.priorities.length) onb.p.priorities = ['hidratacao', 'sono', 'foco'];
    onbNav(1);
  },
  'onb-cancel': () => { onb = null; persistOnb(); render(); },
  'onb-toggle': (t) => {
    const k = t.dataset.k, v = t.dataset.v, max = Number(t.dataset.max || 0);
    const arr = onb.p[k];
    const i = arr.indexOf(v);
    if (i >= 0) arr.splice(i, 1);
    else if (!max || arr.length < max) arr.push(v);
    else { A.shake(t); toastText(`Escolha no máximo ${max}. Toque em uma para tirar.`); return; }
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
    } else setPath(onb.p, k, getPath(onb.p, k) === v ? null : v);
    persistOnb(); render();
  },
  'onb-set': (t) => { onb.p[t.dataset.k] = t.dataset.v === '1'; persistOnb(); render(); },
  'onb-switch': (t) => { onb.p[t.dataset.k] = !onb.p[t.dataset.k]; persistOnb(); render(); },
  'onb-swap': (t) => { const a = t.dataset.area; onb.p.variants[a] = (onb.p.variants[a] || 0) + 1; persistOnb(); render(); },
  'onb-remove': (t) => {
    const k = t.dataset.t; const r = onb.p.removed;
    const i = r.indexOf(k); if (i >= 0) r.splice(i, 1); else r.push(k);
    persistOnb(); render();
  },
};

boot();
