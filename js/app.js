// Interface do Crônica.
import * as E from './engine.js';
import {
  dayKey, addDays, weekStart, weekday, fmtDayLong, fmtDayShort, fmtTime, fmtDays,
  WD_SHORT, PERIOD_LABEL, esc, uid, clone,
} from './util.js';
import * as S from './store.js';
import * as A from './anim.js';

const VERSION = '3.1.9';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ic = (n, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${esc(n)}"/></svg>`;
const gl = (attr, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#g-${E.ATTR_INFO[attr]?.glyph || 'outro'}"/></svg>`;
const today = () => dayKey(new Date());
const plural = (n, s, p) => `${n} ${n === 1 ? s : (p || s + 's')}`;
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const DURATIONS = [10, 15, 20, 30, 45, 60, 75, 90];
const isExercise = (m) => !!m?.activity && E.ACTIVITIES[m.activity]?.group === 'exercicio';
const modKey = (m) => ((m.id === 'tpl-treino' || m.id.startsWith('tpl-mod-')) && isExercise(m) ? m.activity : null);

let state;
let view = 'hoje';
let lastView = null;
let onb = null;
const ui = { histWeek: null, missionFilter: 'active', revealSensitive: false, justDone: null, drafts: {}, jfam: null, jdays: 30, jgroup: '', jex: '', cravingCtx: null };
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
  settleDay();
  checkApk();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { checkTimer(); render(); checkApk(); } });
  window.addEventListener('pageshow', () => checkTimer());
  // Filtros do Diário e teclado do iPhone: o campo em foco nunca fica escondido.
  document.addEventListener('change', (e) => {
    if (e.target.id === 'j-group') { ui.jgroup = e.target.value; render(); }
    if (e.target.id === 'j-ex') { ui.jex = e.target.value; render(); }
  });
  document.addEventListener('focusin', (e) => { if (e.target.closest?.('.sheet') && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'auto' }), 300); });
  // Outra aba do Crônica salvou: esta passa a mostrar os mesmos registros (nada de XP fantasma).
  window.addEventListener('storage', (e) => { if (e.key === S.activeKey()) { state = S.load().state; render(); } });
  checkTimer();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    // Versão nova publicada: recarrega sozinho quando for seguro — sem painel aberto e sem texto
    // sendo digitado. O cronômetro de foco fica salvo e continua depois de recarregar.
    const hadController = !!navigator.serviceWorker.controller;
    const onNew = () => { if (hadController) safeReload(); };
    navigator.serviceWorker.addEventListener('controllerchange', onNew);
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'cronica-atualizado') onNew(); });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      // Procura versão nova ao voltar para o app, ao reconectar e a cada 30 min de uso.
      const check = () => { if (!document.hidden && navigator.onLine !== false) reg.update().catch(() => {}); };
      document.addEventListener('visibilitychange', check);
      window.addEventListener('online', check);
      setInterval(check, 30 * 60 * 1000);
    }).catch(() => {});
  }
  S.requestPersistence();
  // Confirma a atualização uma vez, depois que a versão nova abriu.
  try {
    const seen = localStorage.getItem('cronica-versao');
    if (seen && seen !== VERSION) setTimeout(() => toastText(`Crônica atualizado para a versão ${VERSION}.`), 600);
    localStorage.setItem('cronica-versao', VERSION);
  } catch {}
}

let reloadPending = false;
function safeReload() {
  reloadPending = true;
  const busy = () => !!$('#sheet-root .scrim:not(.closing)') || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  const tryNow = () => { if (!busy() || document.hidden) location.reload(); else setTimeout(tryNow, 2000); };
  tryNow();
}

// Grava e só então confirma. Se o aparelho não salvar, nada é dado como conquistado.
function commit(next, opts = {}) {
  const prev = state;
  const cand = E.trackStatus(state, next, today()); // pausas/arquivamentos ganham data
  if (!S.save(cand)) {
    state = prev;
    render();
    toastText('Não foi possível salvar neste aparelho, então nada foi registrado. Libere espaço ou exporte um backup e tente de novo.');
    return false;
  }
  state = cand;
  if (opts.delay && !A.reduced()) setTimeout(render, opts.delay);
  else if (!opts.noRender) render();
  return true;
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
  syncReminders();
}

// Aparência conquistada: moldura do nível e emblema (só vale o que já foi desbloqueado).
const frameOf = () => (E.markEarned(state, 'frame', state.settings?.frame) ? state.settings.frame : 'bronze');
const emblemOf = () => E.EMBLEMS.find((x) => x.id === (E.markEarned(state, 'emblem', state.settings?.emblem) ? state.settings.emblem : 'cronica'));
function crestHTML() {
  const em = emblemOf();
  return `<div class="crest fr-${frameOf()} ${em.id !== 'cronica' ? 'em' : ''}" aria-hidden="true">${em.id !== 'cronica' ? ic(em.icon) : ''}</div>`;
}

function topbar() {
  const li = E.levelInfo(E.totals(state).total);
  const titles = { hoje: fmtDayLong(today()), missoes: 'Missões', ficha: 'Ficha', historico: 'Crônica dos dias' };
  return `<header class="topbar">
    ${crestHTML()}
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
// XP por atributo, com o símbolo de cada um: [Força +15] [Vitalidade +4]…
function xpChips(m, xp = m.xp) {
  const split = Object.entries(E.distribute(xp, E.weightsOf(m))).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const approx = isExercise(m) ? '~' : '+';
  return `<span class="axs" aria-label="${esc(split.map(([k, v]) => `${E.attrName(k, state)} ${approx}${v}`).join(', '))}">${split.map(([k, v]) => `<span class="ax ax-${esc(k)}">${gl(k, 'xs')}${approx}${v}</span>`).join('')}</span>`;
}
function weightText(w) {
  const tot = Object.values(w).reduce((a, b) => a + b, 0);
  return Object.entries(w).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${E.attrName(k, state)} ${Math.round((v / tot) * 100)}%`).join(' · ');
}

// ------------------------------------------------------------------ Hoje

const shortName = (m) => (m.impulse ? E.IMPULSES[m.impulse].short : m.name);

// Barra de baixo: só o que não está no checklist (vontades, atividade extra, boa escolha).
function renderDock() {
  // Vontade com "Um dia sem…" na lista de hoje já tem o botão lá; aqui só as outras.
  const inList = new Set(view === 'hoje' ? E.dayChecklist(state, today(), today()).filter((it) => it.m.quit).map((it) => it.m.quit) : []);
  const imp = state.missions.filter((m) => m.status === 'active' && m.impulse && !inList.has(m.impulse) && (!E.HABIT_WHEN[m.impulse] || E.habitToday(state.profile, m.impulse, today())));
  // treino nunca vira botão de um toque aqui: sessão extra entra por "Atividade", com o tempo real
  const habits = state.missions.filter((m) => m.status === 'active' && m.kind === 'habit' && !m.impulse && !m.triggers?.length && !E.isRetired(m) && E.ACTIVITIES[m.activity]?.group !== 'exercicio');
  const q = (m) => `<button class="qbtn" data-act="${m.impulse ? 'craving' : 'quick'}" data-id="${m.id}" aria-label="${esc(m.impulse ? E.IMPULSES[m.impulse].want : m.name)}"><span class="seal">${ic(m.icon)}</span><span class="lbl">${esc(shortName(m))}</span></button>`;
  const btns = habits.map(q);
  // Até 4 botões cabem inteiros; mais que isso, as vontades se juntam em "Vontade".
  if (imp.length && habits.length + imp.length + 2 <= 4) btns.push(...imp.map(q));
  else if (imp.length) btns.push(`<button class="qbtn" data-act="impulses" aria-label="Bateu uma vontade"><span class="seal">${ic('shield')}</span><span class="lbl">Vontade</span></button>`);
  btns.push(`<button class="qbtn" data-act="activity" aria-label="Registrar atividade física"><span class="seal">${ic('pulse')}</span><span class="lbl">Atividade</span></button>`);
  btns.push(`<button class="qbtn" data-act="free-log" aria-label="Registrar boa escolha"><span class="seal">${ic('feather')}</span><span class="lbl">Boa escolha</span></button>`);
  return `<div class="dock"><div class="dock-inner">${btns.join('')}</div></div>`;
}

const statusTag = (s) => (s ? `<span class="st ${s}">${E.STATUS_LABEL[s]}</span>` : '');

function missionSub(m, d, status) {
  const bits = [];
  if (status === 'reagendada') bits.push(statusTag(status), `<span>→ ${fmtDayShort(state.dayMarks[d]?.[m.id]?.to || d)}</span>`);
  const wk = isExercise(m) ? E.workoutFor(state, m, d) : null;
  if (wk?.name) bits.push(`<span>${esc(wk.name)}</span>`);
  const t = E.missionTime(m, d, state.profile);
  if (t) bits.push(`<span>${ic('clock', 'sm')} ${t}</span>`);
  else if (m.anchor) bits.push(`<span>${ic('clock', 'sm')} ${m.anchor}</span>`);
  if (status === 'recaida') bits.push(statusTag(status));
  bits.push(xpChips(m));
  const s = E.streak(state, m, d);
  if (s >= 2) bits.push(`<span>${ic('flame', 'sm')} ${s}</span>`);
  const prev = m.after && E.chainOf(state, m.id) ? E.findMission(state, m.after) : null;
  if (prev) bits.push(`<span>${ic('link', 'sm')} depois de ${esc(shortName(prev))}</span>`);
  if ((status === 'pendente' || status === 'parcial') && E.comebackDue(state, m, d)) bits.push(`<span class="gold">${ic('phoenix', 'sm')} de volta · +${E.COMEBACK_XP} XP</span>`);
  return bits.join('');
}

// Linha do checklist: caixa de marcar à esquerda, contador à direita quando há meta.
function checkRow({ m, status }, d, isNext, later = false) {
  if (isNext && ui.lastMain !== m.id) { ui.swapIn = !!ui.lastMain; ui.lastMain = m.id; } else ui.swapIn = false;
  const done = status === 'concluida' || status === 'menor';
  const gp = m.goal ? E.goalProgress(state, m, d) : null;
  let box;
  if (m.triggers?.length) box = '';
  else if (status === 'recaida') box = `<span class="cbox fail" aria-label="Recaída hoje">${ic('x')}</span>`;
  else if (done) box = `<button class="cbox done ${ui.justDone === m.id ? 'just' : ''}" data-act="undo-mission" data-id="${m.id}" aria-label="Feito. Tocar para desmarcar">${ic('check')}</button>`;
  else box = `<button class="cbox" data-act="${m.focusTimer ? 'focus' : 'complete'}" data-id="${m.id}" aria-label="Marcar ${esc(m.name)}">${ic('check')}</button>`;
  let side = '';
  if (gp && !done) side = `<button class="plus" data-act="add-goal" data-id="${m.id}" aria-label="Somar ${E.fmtAmount(gp.step, gp.unit)}">+${E.fmtAmount(gp.step, gp.unit)}</button>`;
  let extra = '';
  if (gp) extra = `<div class="gbar"><div class="bar thin"><i style="width:${gp.pct * 100}%"></i></div><span class="small">${E.fmtAmount(gp.value, gp.unit)} / ${E.fmtAmount(gp.target, gp.unit)}</span></div>`;
  if (m.triggers?.length) extra = `<div class="trig">${m.triggers.map((t, i) => {
    const on = E.triggerDone(state, m.id, d, i);
    return `<button class="chip ${on ? 'on' : ''}" data-act="${on ? 'undo-trigger' : 'trigger'}" data-id="${m.id}" data-idx="${i}">${on ? ic('check', 'sm') : ic(m.icon, 'sm')} ${esc(t)}</button>`;
  }).join('')}</div>`;
  return `<div class="check ${done ? 'is-done' : ''} ${isNext ? 'is-next' : ''} ${later ? 'later' : ''} ${isNext && ui.swapIn ? 'swap-in' : ''}">
    ${box}
    <button class="body" data-act="mission-menu" data-id="${m.id}">
      <div class="name">${esc(m.name)}${isNext ? ' <span class="now">agora</span>' : ''}${m.maintenance ? ' <span class="tag">já é seu · opcional</span>' : ''}</div>
      <div class="sub">${missionSub(m, d, status)}</div>
      ${extra}
      ${isNext ? `<div class="why-line">${esc(shortWhy(m))}</div>` : ''}
    </button>
    ${side}
  </div>`;
}

function viewHoje() {
  const d = today();
  const items = E.dayChecklist(state, d, d);
  const na = E.nextAction(state, new Date());
  const done = items.filter((it) => it.status === 'concluida' || it.status === 'menor').length;
  const full = items.length > 0 && done === items.length; // zerada (o bônus exige 2+ itens)
  const dayXP = E.tierOf(state).dayXP;
  let html = '';
  if (!isStandalone() && !state.settings.hideInstall) {
    html += `<div class="banner">${ic('download', 'sm')}<span class="grow small">Para instalar o Crônica: ${installHow()}.</span><button class="icon-btn sm" data-act="hide-install" aria-label="Fechar">${ic('x', 'sm')}</button></div>`;
  }
  if (state.timer) html += timerCard();
  const goal = E.goalsOf(state.profile).length ? E.goalsOf(state.profile).map((k) => E.GOALS[k].label).join(' · ') : null;
  if (!goal) html += `<section class="card ornate"><div class="kicker">Novo</div><p class="mt-s">Escolha seu objetivo e o Crônica monta sua quest diária de missões para ele.</p><button class="btn block mt" data-act="choose-goal">${ic('star')} Escolher objetivo</button></section>`;
  html += `<section class="card ornate daycard ${full ? 'full' : ''}">
    <div class="row"><div class="grow"><div class="kicker">Quest diária</div>
    <div class="dc-count"><b>${done}</b> de ${items.length} ${full ? '— zerada!' : 'feitas'}</div></div>
    <div class="dc-bonus ${full && items.length >= 2 ? 'on' : ''}">${ic('star')}<span>+${dayXP} XP</span></div></div>
    <div class="bar thick mt-s"><i style="width:${items.length ? (done / items.length) * 100 : 0}%"></i></div>
    <p class="tiny muted mt-s">${full ? (items.length >= 2 ? 'Quest diária zerada: bônus garantido.' : 'Quest diária zerada (bônus só com 2+ itens).') : items.length >= 2 ? `Zere a quest diária (todos os itens) para ganhar +${dayXP} XP de bônus.` : `Com 2 ou mais itens no dia, zerar a quest diária vale +${dayXP} XP.`}</p>
  </section>`;
  if (state.profile?.onboarded && !state.profile.obstaclesAsked && !S.isDemo()) {
    html += `<section class="card ornate ask-ob"><div class="kicker">Novo</div><p class="mt-s">O que costuma atrapalhar? Conte em poucos toques e suas missões se ajustam à sua realidade.</p>
      <div class="btn-row mt"><button class="btn small" data-act="obstacles">Responder</button><button class="btn small quiet" data-act="ob-skip">Agora não</button></div></section>`;
  }
  const f = E.todayFocus(state, new Date());
  const trial = E.trialsEnded(state, d)[0];
  const back = trial ? null : E.comeback(state, d);
  const wr = trial || back ? null : E.weekReviewDue(state, d);
  const off = trial || back || wr ? null : E.masteryOffers(state, d)[0];
  const sg = trial || back || wr || off ? null : E.learnSuggestions(state, d)[0];
  const wc = trial || back || wr || off || sg ? null : E.weeklyCard(state, d); // um convite por vez
  // Uma lista só: a de agora primeiro (com o porquê), depois as próximas, as feitas e as opcionais.
  const isDone = (it) => it.status === 'concluida' || it.status === 'menor' || it.status === 'recaida';
  const pending = chainOrder([f.main, ...f.second, ...f.rest.filter((it) => !isDone(it))].filter(Boolean));
  const quitOpen = f.quit.filter((it) => !isDone(it)), quitDone = f.quit.filter(isDone);
  const rows = [
    ...pending.map((it, i) => checkRow(it, d, it === f.main, i >= 3)),
    ...quitOpen.map(quitRow),
    ...f.rest.filter(isDone).map((it) => checkRow(it, d, false)),
    ...quitDone.map(quitRow),
    ...f.upkeep.map((it) => checkRow(it, d, false)),
  ];
  if (rows.length) html += `<section class="card list checklist-card">${rows.join('')}</section>`;
  else html += `<section class="card"><p class="muted">Nenhuma missão marcada para hoje. Use “Atividade” ou “Boa escolha” para registrar o que fizer.</p></section>`;
  if (trial) html += trialCard(trial);
  if (back) html += comebackCard(back);
  if (wr) html += `<section class="card ornate week-card"><div class="kicker">${wr === weekStart(d) ? 'Fim de semana' : 'Semana passada'}</div><p class="mt-s">Hora de olhar a semana: o que funcionou, como foi cada missão e qual capítulo você quer viver na próxima.</p>
    <button class="btn small mt" data-act="week-review" data-ws="${wr}">${ic('scroll', 'sm')} Revisar a semana</button></section>`;
  if (off) html += masteryCard(off);
  if (sg) html += learnCard(sg);
  if (wc) html += weekCardHTML(wc);
  // Quest e capítulo: uma linha aqui; o cartão completo fica em Missões.
  const hints = [questHint(d), E.chapterHint(state, d)?.text].filter(Boolean);
  if (hints.length) html += `<button class="card hints" data-act="tab" data-v="missoes">${hints.map((t) => `<span class="hint-line">${ic('flame', 'sm')} ${esc(t)}</span>`).join('')}</button>`;
  return html;
}

// Corrente: quem vem "depois de" outra pendente aparece logo abaixo dela (a de agora continua primeiro).
function chainOrder(list) {
  const ids = new Set(list.map((it) => it.m.id));
  const kids = new Map();
  for (const it of list) if (it.m.after && ids.has(it.m.after) && it !== list[0]) kids.set(it.m.after, it);
  const out = [], seen = new Set();
  const put = (it) => { if (!it || seen.has(it)) return; seen.add(it); out.push(it); put(kids.get(it.m.id)); };
  for (const it of list) if (!(it !== list[0] && it.m.after && ids.has(it.m.after))) put(it);
  for (const it of list) put(it);
  return out;
}

function questHint(d) {
  const q = state.quest;
  if (q?.status !== 'active') return null;
  const n = E.questProgress(state, q, d);
  return E.isDayComplete(state, d, d) ? `Quest de ${q.days} dias: ${n} de ${q.days}, hoje já conta.` : `Quest de ${q.days} dias: ${n} de ${q.days} — zere hoje para seguir.`;
}

function comebackCard(b) {
  if (!b.m) return `<section class="card ornate week-card"><div class="kicker">Bem-vindo de volta</div><p class="mt-s">Que bom te ver. Escolha uma coisa da lista abaixo — uma só já conta.</p>
    <button class="btn small quiet mt" data-act="comeback-ok">Vamos</button></section>`;
  const m = b.m;
  return `<section class="card ornate week-card"><div class="kicker">Bem-vindo de volta</div>
    <p class="mt-s">A última vez que você fez “${esc(pubName(m))}” foi por volta das ${b.hour}h. Quer usar esse horário hoje?</p>
    <div class="btn-row mt"><button class="btn small" data-act="mission-menu" data-id="${m.id}">Ver a missão</button><button class="btn small quiet" data-act="comeback-ok">Agora não</button></div></section>`;
}

// Nome que pode aparecer em público (avisos, animações): sensível fica oculto quando pedido.
const pubName = (m) => (state.settings.hideSensitive && E.isSensitiveMission(m) ? 'Escolha de disciplina' : m.name);
const pubCard = (c) => (state.settings.hideSensitive && E.IMPULSES[E.TRAILS[c.trail]?.impulse]?.sensitive ? 'Escolha de disciplina' : c.name);

function weekReviewSheet(ws) {
  const end = addDays(ws, 6);
  const sum = E.weekSummary(state, ws, today(), { hideSensitive: state.settings.hideSensitive });
  const strat = Object.keys(state.strategies || {}).filter((k) => !(state.settings.hideSensitive && E.IMPULSES[k]?.sensitive))
    .map((k) => ({ k, ins: E.strategyInsight(state, k) })).filter((x) => x.ins.kind === 'pattern');
  const ms = state.missions.filter((m) => m.status === 'active' && m.kind === 'scheduled' && !m.impulse && !m.quit && E.weekStats(state, m, ws, today()).planned > 0);
  const next = addDays(ws, 7);
  const proposals = ms.map((m) => E.reviewFor(state, m, next)).filter((r) => r && (r.kind === 'increase' || r.kind === 'adjust'));
  const sug = E.suggestChallenge(state, next);
  const nextC = state.challenges?.[next];
  openSheet(`<h1 id="wr-open">A semana de ${fmtDayShort(ws)} a ${fmtDayShort(end)}</h1>
    <div class="section-title"><h2>O que aconteceu</h2></div>${sum.lines.length ? sum.lines.map((l) => `<p class="small">${esc(l.text)}</p>`).join('') : '<p class="small muted">Poucos registros nesta semana.</p>'}
    ${strat.length ? `<div class="section-title"><h2>Estratégias que você avaliou</h2></div>${strat.map((x) => `<p class="small">${esc(E.IMPULSES[x.k].label)}: ${esc(x.ins.lines.join(' '))}</p>`).join('')}` : ''}
    ${ms.length ? `<div class="section-title"><h2>Como foi cada missão?</h2></div>${ms.map((m) => { const e = m.reviews?.[ws]?.effort; return `<div class="wr-row"><span class="small grow">${esc(pubName(m))}</span><span class="chips">${[['tranquilo', 'Fácil'], ['ok', 'Na medida'], ['puxado', 'Pesado']].map(([k, l]) => `<button class="chip ${e === k ? 'on' : ''}" data-act="rv-effort" data-id="${m.id}" data-ws="${ws}" data-e="${k}">${l}</button>`).join('')}</span></div>`; }).join('')}` : ''}
    ${proposals.length ? `<div class="section-title"><h2>Ajustes propostos</h2></div>${proposals.map(reviewCard).join('')}` : ''}
    <div class="section-title"><h2>Próximo capítulo</h2></div>
    ${nextC ? `<p class="small">“${esc(E.chapterName(state, nextC))}”: ${esc(E.challengeText(state, nextC))}</p>` : sug ? `<p class="small"><b>${esc(E.chapterName(state, sug))}</b> — ${esc(E.challengeText(state, sug))}</p>
      <div class="btn-row mt-s"><button class="btn small" data-act="wr-chapter" data-ws="${next}" data-c='${esc(JSON.stringify(sug))}'>Assumir</button><button class="btn small ghost" data-act="ch-edit" data-ws="${next}">Montar outro</button></div>` : '<p class="small muted">Com duas missões ativas, o Crônica sugere um capítulo.</p>'}
    <button class="btn block mt" data-act="wr-done" data-ws="${ws}">${ic('check')} Fechar a semana</button>`);
}

function reviewCard(rv) {
  const m = rv.m, st = rv.stats;
  const base = `Semana passada: ${st.done} de ${st.planned}${st.extra ? ` (+${st.extra} fora do plano)` : ''}.`;
  const a = `data-id="${m.id}" data-ws="${rv.ws}"`;
  let body;
  if (rv.kind === 'ask') {
    body = `<p>${base} Como foi manter?</p><div class="chips">
      <button class="chip" data-act="rv-effort" data-e="tranquilo" ${a}>Fácil</button>
      <button class="chip" data-act="rv-effort" data-e="ok" ${a}>Na medida</button>
      <button class="chip" data-act="rv-effort" data-e="puxado" ${a}>Pesado</button></div>`;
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

// Frase curta que explica por que a missão está ali.
const shortWhy = (m) => E.whyShort(state, m, today());

const stageTrack = (stage) => `<div class="stage-track">${E.STAGES.map((x, i) => `<span class="${i < stage ? 'done' : ''} ${i === stage ? 'cur' : ''}">${x.name}</span>`).join('')}</div>`;
const EFFORT_LABEL = { tranquilo: 'fácil', ok: 'na medida', puxado: 'pesado' };

function weekCardHTML(c) {
  const t = E.TRAILS[c.trail];
  return `<section class="card ornate week-card"><div class="kicker">Carta da semana · ${esc(t.label)}</div>
    <div class="row mt-s"><span class="seal">${ic(E.ACTIVITIES[c.activity]?.icon || t.icon)}</span><div class="grow"><h3>${esc(c.name)}</h3><p class="small muted">${esc(c.criterion)}</p></div></div>
    <p class="tiny muted mt-s">${esc(c.why)}</p>
    <div class="btn-row mt"><button class="btn small" data-act="wc" data-v="accept" data-c="${c.id}">Experimentar 7 dias</button><button class="btn small ghost" data-act="wc" data-v="other" data-c="${c.id}">Outra</button><button class="btn small quiet" data-act="wc" data-v="dismiss" data-c="${c.id}">Agora não</button></div></section>`;
}

function trialCard(m) {
  const x = E.mastery(state, m, today());
  return `<section class="card ornate week-card"><div class="kicker">Fim da semana de teste</div>
    <h3 class="mt-s">${esc(m.name)}</h3><p class="small">Você fez ${x.done} de ${x.planned}. Fica no seu dia?</p>
    <div class="btn-row mt"><button class="btn small" data-act="trial" data-v="keep" data-id="${m.id}">Ficar com ela</button><button class="btn small quiet" data-act="trial" data-v="drop" data-id="${m.id}">Tirar</button></div></section>`;
}

// "Quando você costuma beber/fumar?" — as missões dessa área só aparecem nesses dias.
function whenHTML(p, k, mode) {
  const w = p.when?.[k] || {};
  const H = E.HABIT_WHEN[k];
  const chip = (v, label, on, extra = '') => mode === 'onb'
    ? `<button class="chip ${on ? 'on' : ''}" data-act="onb-chip" data-k="when.${k}.${extra ? 'days' : 'mode'}" data-v="${v}" data-multi="${extra ? 1 : 0}" data-num="${extra ? 1 : 0}">${label}</button>`
    : `<button class="chip ${on ? 'on' : ''}" data-act="${extra ? 'when-day' : 'when-mode'}" data-k="${k}" data-v="${v}">${label}</button>`;
  return `<div class="when" data-k="${k}"><div class="lbl">${esc(H.q)}</div><div class="chips">${Object.entries(H.modes).map(([v, l]) => chip(v, esc(l), w.mode === v)).join('')}</div>
    ${w.mode === 'dias' ? `<div class="chips mt-s">${WEEK.map((d) => chip(d, WD_SHORT[d], (w.days || []).includes(d), 'd')).join('')}</div>` : ''}</div>`;
}

const careHTML = () => `<div class="care mt"><p class="small">${esc(E.ALCOHOL_CARE)}</p>${E.ALCOHOL_CARE_SRC.map((k) => `<a class="tiny src" href="${esc(E.SOURCES[k].url)}" target="_blank" rel="noopener">${esc(E.SOURCES[k].label)} ↗</a>`).join('<br>')}</div>`;

function masteryCard({ m, x }) {
  const next = E.STAGES[x.stage + 1];
  return `<section class="card review evo"><div class="kicker">Domínio do hábito · ${esc(m.name)}</div>
    ${stageTrack(x.stage)}
    <p class="mt-s">${x.done} de ${x.planned} oportunidades nas últimas semanas${x.effort ? `, e você achou ${EFFORT_LABEL[x.effort]}` : ''}. Pronto para <b>${next.name}</b>: ${esc(next.hint.toLowerCase())}</p>
    <div class="btn-row mt"><button class="btn small" data-act="ms" data-d="accept" data-id="${m.id}">Avançar</button><button class="btn small ghost" data-act="ms" data-d="keep" data-id="${m.id}">Manter</button><button class="btn small quiet" data-act="ms" data-d="later" data-id="${m.id}">Adiar</button></div></section>`;
}

function routeSheet(id) {
  const m = E.findMission(state, id);
  const rs = E.routeOptions(state, m);
  openSheet(`<div class="kicker">Domínio · Adaptar</div><h1 class="mt-s">${esc(m.name)}</h1>
    <p class="muted small">Você repete com constância. Escolha como levar o hábito adiante — a nova missão entra no seu dia.</p>
    <div class="opt-list mt">${rs.map((r) => `<button class="opt" data-act="route-pick" data-id="${m.id}" data-c="${r.card.id}"><span class="grow"><span class="tiny gold">${esc(r.kind)}</span><br><b>${esc(r.card.name)}</b><br><span class="small muted">${esc(r.card.criterion)}</span></span></button>`).join('')}</div>
    <button class="btn block quiet mt" data-act="route-pick" data-id="${m.id}">Só avançar, sem nova missão</button>`);
}

function keepSheet(id) {
  const m = E.findMission(state, id);
  openSheet(`<div class="kicker">Domínio · Manter</div><h1 class="mt-s">${esc(m.name)}</h1>
    <p class="muted small">Já é seu. Sai das prioridades do dia, sem cobrança de falta, e continua acessível (ainda rende XP). Abre espaço no Hoje para outro desafio.</p>
    <label class="field"><span>Qual é a sua versão favorita? (fica no Grimório)</span><input class="input" id="keep-fav" maxlength="120" value="${esc(m.favorite || '')}" placeholder="Ex.: salada de grão-de-bico do restaurante da esquina"></label>
    <button class="btn block mt" data-act="keep-done" data-id="${m.id}">${ic('check')} Guardar e manter</button>`);
}

// "Um dia sem fumar/beber": vontade, estratégia favorita e fechamento do dia no mesmo cartão.
function quitRow({ m, status }) {
  const k = m.quit, im = E.IMPULSES[k];
  const resist = state.missions.find((x) => x.impulse === k && x.status === 'active');
  const fav = resist ? E.favoriteSwap(state, k) : null;
  const ins = E.strategyInsight(state, k);
  const closed = status === 'concluida' || status === 'recaida';
  const txt = status === 'concluida' ? `Dia fechado: ${esc(im.sum)}.` : status === 'recaida' ? 'Dia fechado com honestidade. Amanhã é outro dia.' : `A partir das ${E.CLOSE_FROM}h, marque o quadrado para fechar o dia — sem vontade também conta.`;
  const box = status === 'concluida' ? `<button class="cbox done" data-act="undo-mission" data-id="${m.id}" aria-label="Fechado. Tocar para desfazer">${ic('check')}</button>`
    : status === 'recaida' ? `<span class="cbox fail" aria-label="Fechado com recaída">${ic('x')}</span>`
    : `<button class="cbox" data-act="close-day" data-id="${m.id}" aria-label="Fechar meu dia">${ic('check')}</button>`;
  return `<div class="check quit-row ${closed ? 'is-done' : ''}">
    ${box}
    <div class="body"><button class="name-btn" data-act="mission-menu" data-id="${m.id}"><div class="name">${esc(m.name)}</div></button>
      <div class="sub"><span>${txt}</span></div>
      ${resist ? `<div class="btn-row mt-s"><button class="btn small" data-act="craving" data-id="${resist.id}">${ic('flame', 'sm')} Bateu vontade agora</button></div>` : ''}
      ${fav ? `<button class="chip fav mt-s" data-act="swap-pick" data-id="${resist.id}" data-swap="${fav.id}">★ ${esc(fav.name)}</button>` : ''}
      ${ins.kind === 'pattern' ? `<p class="tiny muted mt-s">${ins.lines.map(esc).join(' ')}</p>` : ''}
      ${k === 'alcool' && E.needsCare(state.profile) ? `<button class="link tiny" data-act="alcohol-care">Bebe quase todo dia? Leia antes de parar</button>` : ''}
    </div></div>`;
}

function closeDaySheet(id) {
  const m = E.findMission(state, id);
  const k = m.quit, im = E.IMPULSES[k];
  const early = new Date().getHours() < E.CLOSE_FROM;
  openSheet(`<h1>Fechar meu dia</h1><p class="muted small">Como foi hoje com ${esc(im.label.toLowerCase())}?${early ? ` “Passei sem” fica disponível a partir das ${E.CLOSE_FROM}h.` : ''}</p>
    <div class="opt-list mt">
      <button class="opt" data-act="close-pick" data-id="${id}" data-o="sem-vontade" ${early ? 'disabled' : ''}><b>Não tive vontade</b><span class="small gold grow right">+${m.xp} XP</span></button>
      <button class="opt" data-act="close-pick" data-id="${id}" data-o="venci" ${early ? 'disabled' : ''}><b>Tive vontade e passei</b><span class="small gold grow right">+${m.xp} XP</span></button>
      <button class="opt" data-act="close-pick" data-id="${id}" data-o="cedi"><b>${esc(E.LAPSE_NAME[k])}</b><span class="small muted grow right">registro honesto · 0 XP</span></button>
    </div>
    <p class="tiny muted mt">Registrar que cedeu não custa XP e não apaga nada do que você já conquistou. Um deslize é temporário: perceba o que o provocou e recomece.</p>`);
}

function obstaclesHTML(p, act) {
  return E.relevantTrails(p).map((t) => `<div class="ob-group" data-t="${t}"><div class="lbl">${ic(E.TRAILS[t].icon, 'sm')} ${E.TRAILS[t].label}</div><div class="chips">${E.OBSTACLES[t].map((o) => `<button class="chip ${(p.obstacles?.[t] || []).includes(o.k) ? 'on' : ''}" data-act="${act}" data-t="${t}" data-k="${o.k}">${esc(o.label)}</button>`).join('')}</div></div>`).join('');
}
function obstaclesSheet() {
  const p = E.normProfile(state.profile);
  openSheet(`<h1 id="ob-open">O que costuma atrapalhar?</h1><p class="muted small">Até 2 por área. O Crônica troca as missões pelas que respondem ao seu obstáculo e explica a escolha. “Já faço” marca o hábito como seu: ele fica opcional e ainda rende XP.</p>
    ${obstaclesHTML(p, 'ob-chip')}
    ${Object.keys(E.HABIT_WHEN).filter((k) => p.track[k]).map((k) => `<div class="ob-group">${whenHTML(p, k, 'set')}</div>`).join('')}
    ${p.workDays?.length ? `<div class="ob-group"><div class="lbl">${ic('briefcase', 'sm')} No trabalho você fica mais</div><div class="chips">${Object.entries(E.WORK_STYLES).map(([k, v]) => `<button class="chip ${p.workStyle === k ? 'on' : ''}" data-act="ob-one" data-g="workStyle" data-k="${k}">${esc(v)}</button>`).join('')}</div></div>` : ''}
    <div class="ob-group"><div class="lbl">${ic('dumbbell', 'sm')} Seu treino</div><div class="chips">${Object.entries(E.EXPERIENCE).map(([k, v]) => `<button class="chip ${p.experience === k ? 'on' : ''}" data-act="ob-one" data-g="experience" data-k="${k}">${esc(v.label)}</button>`).join('')}</div>
      <div class="chips mt-s">${Object.entries(E.PLACES).map(([k, v]) => `<button class="chip ${p.place === k ? 'on' : ''}" data-act="ob-one" data-g="place" data-k="${k}">${esc(v.label)}</button>`).join('')}</div></div>
    <button class="btn block mt" data-act="ob-save">${ic('check')} Ajustar minhas missões</button>`);
}


function challengeCard(d, withEdit = false) {
  const ws = weekStart(d);
  const c = state.challenges?.[ws];
  if (!c) return '';
  const p = E.challengeProgress(state, c, ws);
  const lbl = (x) => (x.mid ? esc(shortName(E.findMission(state, x.mid) || { name: '?' })) : x.label);
  return `<div class="section-title"><h2>Capítulo da semana</h2></div><section class="card ornate">
    <div class="row">${ic(E.CHALLENGE_TYPES[c.type].icon, 'lg')}<div class="grow"><h3>${E.CHALLENGE_TYPES[c.type].name} ${p.done ? '<span class="st concluida">Cumprido</span>' : ''}</h3>
    <p class="small">${esc(E.challengeText(state, c))}</p></div></div>
    ${bossHTML(E.chapterBoss(state, c, ws, d))}
    <div class="row small mt-s"><span class="grow muted">${p.parts.map((x) => `${lbl(x)}: ${Math.min(x.v, x.n)}/${x.n}`).join(' · ')}</span><span class="gold">+${E.CHALLENGE_XP} XP</span></div>
    ${withEdit ? `<button class="btn small ghost mt" data-act="ch-edit">Alterar</button>` : ''}</section>`;
}

// Chefe do capítulo: cada ação que conta é um golpe. Se a semana acabar antes, ele só foge.
function bossHTML(b) {
  if (!b) return '';
  const state_ = b.defeated ? 'Derrotado!' : b.fled ? 'Fugiu — sem custo' : `${b.hp} de ${b.max} de vida`;
  return `<div class="boss mt ${b.defeated ? 'down' : ''}"><span class="seal sm">${ic(b.icon, 'sm')}</span><div class="grow"><div class="row small"><b class="grow">${esc(b.name)}</b><span class="${b.defeated ? 'gold' : 'muted'}">${state_}</span></div>
    <div class="bar hp mt-s"><i style="width:${b.max ? (b.hp / b.max) * 100 : 0}%"></i></div></div></div>`;
}

// ------------------------------------------------------------------ quest de sequência

function questCard() {
  if (!state.profile?.onboarded) return '';
  const q = state.quest, d = today();
  if (!q || q.status !== 'active') {
    return `<section class="card quest-card idle"><div class="row"><span class="seal">${ic('flame')}</span><div class="grow"><h3>Quest</h3>
      <p class="small muted">Zere a quest diária por 5, 10, 15, 30 ou 60 dias seguidos e ganhe um selo.${q?.status === 'done' ? ` Última: <span class="gold">${q.days} dias concluída</span>.` : ''}</p></div></div>
      <button class="btn small block mt" data-act="quest-new">${ic('flame')} Firmar quest</button></section>`;
  }
  const n = E.questProgress(state, q, d);
  const todayDone = E.isDayComplete(state, d, d);
  const track = q.days <= 15
    ? `<div class="q-dots" style="--n:${q.days}">${Array.from({ length: q.days }, (_, i) => `<i class="${i < n ? 'on' : i === n ? 'now' : ''}"></i>`).join('')}</div>`
    : `<div class="bar thick mt-s"><i style="width:${(n / q.days) * 100}%"></i></div>`;
  return `<section class="card ornate quest-card ${todayDone ? 'lit' : ''}">
    <button class="row q-head" data-act="quest-menu"><span class="seal">${ic('flame')}</span><div class="grow left"><div class="kicker">Quest · ${q.days} dias${q.attempt > 1 ? ` · tentativa ${q.attempt}` : ''}</div>
    <div class="dc-count"><b>${n}</b> de ${q.days} dias</div></div><span class="gold small">+${E.questXP(q.days)} XP<br>+ selo</span></button>
    ${track}
    <p class="tiny ${todayDone ? 'gold' : 'muted'} mt-s">${todayDone ? 'Hoje já conta. Amanhã, mais um dia.' : `Zere a quest diária de hoje. Se um dia passar sem zerar, a quest recomeça (sem perder XP).`}</p></section>`;
}

const sealUnlocks = (n) => [...E.FRAMES.map((x) => ({ ...x, k: 'moldura' })), ...E.EMBLEMS.map((x) => ({ ...x, k: 'emblema' }))].filter((x) => x.req?.seal === n).map((x) => `${x.k} ${x.name}`);

function questNewSheet() {
  if (state.quest?.status === 'active') { questMenu(); return; }
  openSheet(`<h1>Firmar quest</h1><p class="muted small">Zere a quest diária — todos os itens do dia — por dias seguidos. Se um dia passar sem zerar, a quest recomeça do zero — nada do que você conquistou é perdido. Completou, ganha um selo e o XP.</p>
    <div class="opt-list" id="q-len">${E.QUEST_LENGTHS.map((n) => `<button class="opt ${n === 5 ? 'on' : ''}" data-pick="${n}"><b>${n} dias</b><span class="small muted grow right">+${E.questXP(n)} XP · selo${sealUnlocks(n).length ? ` · ${sealUnlocks(n).join(', ')}` : ''}</span></button>`).join('')}</div>
    <p class="preview" id="q-prev"></p>
    <button class="btn block mt" data-act="quest-start">${ic('flame')} Firmar quest</button>`, (sh) => {
    const upd = () => { const n = Number(picked($('#q-len', sh))); $('#q-prev', sh).innerHTML = `Começa hoje. Um dia sem zerar a quest diária faz a contagem voltar ao dia 1.`; };
    pickOne($('#q-len', sh), upd); upd();
  });
}

function questMenu() {
  const q = state.quest;
  if (!q || q.status !== 'active') { questNewSheet(); return; }
  const n = E.questProgress(state, q, today());
  openSheet(`<h1>Quest de ${q.days} dias</h1>
    <div class="lv-big mt-s"><b>${n}</b> de ${q.days} dias</div>
    <div class="bar thick mt-s"><i style="width:${(n / q.days) * 100}%"></i></div>
    <div class="stat-line mt"><span>Tentativa</span><b>${q.attempt}</b></div>
    <div class="stat-line"><span>Melhor sequência</span><b>${Math.max(q.best || 0, n)} dias</b></div>
    <div class="stat-line"><span>Recompensa</span><b class="gold">+${E.questXP(q.days)} XP e selo</b></div>
    <div class="stat-line"><span>Se um dia passar sem zerar</span><b>recomeça do dia 1</b></div>
    <button class="btn block quiet mt" data-act="quest-quit">Desistir da quest</button>`);
}


// ================================================================== diário: registrar, detalhar, reaproveitar
// Registrar é um toque. Detalhar é opcional e usa sempre a mesma ficha, de qualquer aba.

const fmtDayRel = (d) => (d === today() ? 'hoje' : d === addDays(today(), -1) ? 'ontem' : `${WD_SHORT[weekday(d)].toLowerCase()}, ${fmtDayShort(d)}`);
const groupsText = (gs) => (gs || []).map((g) => E.MUSCLES[g].toLowerCase()).join(', ');
const numIn = (id, label, val, ph = '', mode = 'decimal') => `<label class="tfield"><span>${label}</span><input class="input" id="${id}" inputmode="${mode}" value="${val ?? ''}" placeholder="${ph}"></label>`;

// Rascunho: fechar o painel sem querer não descarta o que foi escrito.
function saveDraft(key, sh) {
  if (!key || !sh) return;
  const d = { inputs: {}, chips: {}, ex: readExercises(sh) };
  $$('input[id], textarea[id], select[id]', sh).forEach((el) => { if (el.type === 'checkbox') d.inputs[el.id] = el.checked; else d.inputs[el.id] = el.value; });
  $$('[id].chips, [id].opt-list', sh).forEach((c) => { d.chips[c.id] = $$('.on', c).map((b) => b.dataset.pick).filter(Boolean); });
  ui.drafts[key] = d;
}
// Só o que a pessoa mexeu vira rascunho (abrir a ficha não cria rascunho).
function trackDraft(key, sh) {
  sh.addEventListener('input', () => saveDraft(key, sh));
  sh.addEventListener('click', (e) => { if (e.target.closest('.chip, .opt, input, select') && !e.target.closest('[data-act^="w-save"], [data-act="log-save"], [data-act="activity-save"]')) setTimeout(() => saveDraft(key, sh), 0); });
}
function restoreDraft(key, sh) {
  const d = ui.drafts[key];
  if (!d) return false;
  for (const [id, v] of Object.entries(d.inputs)) { const el = sh.querySelector('#' + CSS.escape(id)); if (!el) continue; if (el.type === 'checkbox') el.checked = v; else el.value = v; }
  for (const [id, ps] of Object.entries(d.chips)) { const c = sh.querySelector('#' + CSS.escape(id)); if (c) $$('[data-pick]', c).forEach((b) => b.classList.toggle('on', ps.includes(b.dataset.pick))); }
  if (d.ex?.length && $('#tf-ex', sh)) $('#tf-ex', sh).innerHTML = d.ex.map(exRow).join('');
  return true;
}

// ---------- treino
function exRow(e = {}) {
  return `<div class="ex-row"><input class="input ex-n" placeholder="Exercício" value="${esc(e.name || '')}" list="ex-names">
    <div class="ex-grid">${['sets', 'reps', 'load'].map((k) => `<input class="input ex-${k}" inputmode="decimal" placeholder="${{ sets: 'séries', reps: 'reps', load: 'carga' }[k]}" value="${e[k] ?? ''}">`).join('')}
    <select class="input ex-u">${Object.entries(E.LOAD_UNITS).map(([k, v]) => `<option value="${k}" ${(e.unit || 'kg') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <label class="ex-h"><input type="checkbox" class="ex-hand" ${e.perHand ? 'checked' : ''}> carga por halter/lado</label></div>`;
}
function readExercises(sh) {
  return $$('.ex-row', sh).map((r) => ({ name: $('.ex-n', r).value, sets: $('.ex-sets', r).value, reps: $('.ex-reps', r).value, load: $('.ex-load', r).value, unit: $('.ex-u', r).value, perHand: $('.ex-hand', r).checked })).filter((e) => e.name.trim());
}
const ESFORCO = { leve: 'Leve — dava para conversar', moderada: 'Moderado — falar custava', intensa: 'Intenso — quase sem fôlego' };
const withGroups = (a) => ['musculacao', 'funcional', 'luta', 'pilates', 'yoga'].includes(a);
const withKm = (a) => ['corrida', 'caminhada', 'ciclismo', 'natacao'].includes(a);
const withRegion = (a) => ['mobilidade', 'yoga', 'pilates'].includes(a);

// A ficha de treino: a mesma para "Fiz diferente", "Registrar treino" e corrigir no Histórico.
function trainingFormHTML(pre, mode) {
  const a = pre.activity || 'musculacao';
  const cap = pre.cap || '';
  const tpls = E.templatesOf(state, 'treino');
  const recent = [...new Set(E.journal(state, { family: 'treino' }).map((l) => l.detail?.name).filter(Boolean))].filter((n) => !tpls.some((t) => t.name === n)).slice(0, 3);
  const g = pre.groups || [];
  return `<div class="tf" data-mode="${mode}" data-activity="${a}" data-cap="${cap}">
    ${mode !== 'edit' && (tpls.length || recent.length) ? `<div class="field"><span>Repetir</span><div class="chips">${tpls.map((t) => `<button class="chip" data-act="tf-use" data-tpl="${t.id}">${ic('scroll', 'sm')} ${esc(t.name)}</button>`).join('')}${recent.map((n) => `<button class="chip" data-act="tf-use" data-name="${esc(n)}">${esc(n)}</button>`).join('')}</div></div>` : ''}
    ${mode === 'free' ? `<div class="field"><span>Modalidade</span><div class="chips" id="tf-act">${[...E.EXERCISES, 'outra'].map((k) => `<button class="chip ${k === a ? 'on' : ''}" data-pick="${k}">${ic(E.ACTIVITIES[k].icon, 'sm')} ${E.ACTIVITIES[k].name}</button>`).join('')}</div></div>` : ''}
    <label class="field"><span>Nome (opcional)</span><input class="input" id="tf-name" maxlength="60" value="${esc(pre.name || '')}" placeholder="Ex.: Treino B, Superiores, Futebol de quarta"></label>
    <div class="field tf-groups" ${withGroups(a) ? '' : 'hidden'}><span>Grupos musculares (opcional)</span>
      <div class="chips">${Object.entries(E.MUSCLE_SETS).map(([k, v]) => `<button class="chip quiet" data-act="tf-set" data-v="${k}">${v.label}</button>`).join('')}</div>
      <div class="chips mt-s" id="tf-g">${Object.entries(E.MUSCLES).map(([k, v]) => `<button class="chip ${g.includes(k) ? 'on' : ''}" data-pick="${k}">${v}</button>`).join('')}</div>
      <p class="tiny gold" id="tf-sug" hidden></p></div>
    <div class="field"><span>Duração</span>${chipsHTML('tf-min', [...new Set([...DURATIONS, pre.minutes || 0].filter(Boolean))].sort((x, y) => x - y), pre.minutes || 45, (v) => `${v} min`)}</div>
    <div class="field"><span>Esforço</span><div class="opt-list" id="tf-int">${Object.entries(ESFORCO).map(([k, v]) => `<button class="opt ${k === (pre.intensity || 'moderada') ? 'on' : ''}" data-pick="${k}"><b>${v}</b></button>`).join('')}</div></div>
    ${mode === 'planned' || (mode === 'edit' && pre.as) ? `<div class="field"><span>Como foi</span>${chipsHTML('tf-as', ['changed', 'partial'], pre.as === 'partial' ? 'partial' : 'changed', (v) => E.WORKOUT_AS[v])}</div>` : ''}
    <details class="more" ${pre.exercises?.length || pre.note || pre.km != null || pre.region ? 'open' : ''}><summary>Mais detalhes (exercícios, distância, região, nota)</summary>
      <div id="tf-ex">${(pre.exercises?.length ? pre.exercises : [{}]).map(exRow).join('')}</div>
      <button class="btn small quiet" data-act="ex-add">${ic('plus', 'sm')} Exercício</button>
      <datalist id="ex-names">${E.exerciseNames(state).map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <div class="tgrid mt-s tf-km" ${withKm(a) ? '' : 'hidden'}>${numIn('tf-km', 'Distância (km)', pre.km != null ? E.fmtNum(pre.km) : '', 'ex.: 5,2')}</div>
      <label class="field tf-region" ${withRegion(a) ? '' : 'hidden'}><span>Região trabalhada</span><input class="input" id="tf-region" maxlength="40" value="${esc(pre.region || '')}" placeholder="ex.: quadril e ombros"></label>
      <label class="field"><span>Nota</span><textarea class="input" id="tf-note" maxlength="280" rows="2" placeholder="O que vale lembrar desta sessão?">${esc(pre.note || '')}</textarea></label>
    </details>
    ${mode !== 'edit' ? `<button class="chip mt" id="tf-save-tpl">${ic('scroll', 'sm')} Salvar como modelo</button>` : ''}
    <p class="preview" id="tf-prev"></p>
  </div>`;
}
function mountTrainingForm(sh, onChange) {
  const tf = $('.tf', sh);
  if (!tf) return;
  const upd = () => {
    const a = $('#tf-act', sh) ? picked($('#tf-act', sh)) : tf.dataset.activity;
    tf.dataset.activity = a;
    $('.tf-groups', sh).hidden = !withGroups(a);
    if ($('.tf-km', sh)) $('.tf-km', sh).hidden = !withKm(a);
    if ($('.tf-region', sh)) $('.tf-region', sh).hidden = !withRegion(a);
    const chosen = $$('#tf-g .on', sh).map((b) => b.dataset.pick);
    const sug = E.suggestGroups(readExercises(sh).map((e) => e.name).join(' ')).filter((x) => !chosen.includes(x));
    const p = $('#tf-sug', sh);
    if (p) { p.hidden = !sug.length || !withGroups(a); p.innerHTML = sug.length ? `Pelos exercícios: ${esc(groupsText(sug))}. <button class="link" data-act="tf-confirm" data-v="${sug.join(',')}">Confirmar</button>` : ''; }
    const min = Number(picked($('#tf-min', sh))), cap = Number(tf.dataset.cap) || min;
    const xp = E.activityXP(a, Math.min(min, cap), picked($('#tf-int', sh)));
    if ($('#tf-prev', sh)) $('#tf-prev', sh).innerHTML = `Vale <b>${xp} XP</b> · ${esc(splitText(xp, E.ACTIVITIES[a].attrs))}${cap < min ? `<br><span class="tiny">O XP conta até o tempo planejado (${cap} min).</span>` : ''}`;
    onChange?.();
  };
  if ($('#tf-act', sh)) pickOne($('#tf-act', sh), upd);
  pickMany($('#tf-g', sh), () => { tf.dataset.groupsFrom = 'declarado'; upd(); });
  pickOne($('#tf-min', sh), upd); pickOne($('#tf-int', sh), upd);
  if ($('#tf-as', sh)) pickOne($('#tf-as', sh));
  $('#tf-save-tpl', sh)?.addEventListener('click', (e) => e.currentTarget.classList.toggle('on'));
  sh.addEventListener('input', (e) => { if (e.target.classList.contains('ex-n')) upd(); });
  upd();
}
function readTraining(sh) {
  const tf = $('.tf', sh);
  const groups = $$('#tf-g .on', sh).map((b) => b.dataset.pick);
  const activity = tf.dataset.activity;
  const detail = { name: $('#tf-name', sh).value, groups: withGroups(activity) ? groups : [], groupsFrom: groups.length ? tf.dataset.groupsFrom || 'declarado' : undefined,
    exercises: readExercises(sh), km: $('#tf-km', sh)?.value, region: withRegion(activity) ? $('#tf-region', sh)?.value : undefined, note: $('#tf-note', sh).value, template: tf.dataset.template || undefined };
  if ($('#tf-as', sh)) detail.as = picked($('#tf-as', sh));
  return { activity, minutes: Number(picked($('#tf-min', sh))), intensity: picked($('#tf-int', sh)), detail, saveTpl: $('#tf-save-tpl', sh)?.classList.contains('on') };
}
function fillTraining(sh, src) {
  const tf = $('.tf', sh);
  $('#tf-name', sh).value = src.name || '';
  $$('#tf-g .chip', sh).forEach((b) => b.classList.toggle('on', (src.groups || []).includes(b.dataset.pick)));
  tf.dataset.groupsFrom = 'declarado';
  if (src.exercises?.length) { $('#tf-ex', sh).innerHTML = src.exercises.map(exRow).join(''); $('details.more', sh).open = true; }
  if (src.id) tf.dataset.template = src.id; else delete tf.dataset.template;
  if (src.minutes) $$('#tf-min .chip', sh).forEach((c) => c.classList.toggle('on', Number(c.dataset.pick) === src.minutes));
  sh.dispatchEvent(new Event('input'));
}

// Treino planejado: concluir como planejado (um toque) ou "Fiz diferente".
function workoutSheet(id) {
  const m = E.findMission(state, id);
  const d = today();
  const plan = E.plannedWorkout(state, m, d);
  const last = E.lastWithGroups(state, plan.groups, d);
  const key = `w:${id}:${d}`;
  const inName = E.groupsInName(plan.name);
  // plano sem modelo, mas há um modelo seu com os mesmos grupos ou o mesmo nome: oferecer, sem trocar nada sozinho
  const same = (a, b) => a.length && a.length === b.length && a.every((x) => b.includes(x));
  const offer = plan.template ? null : E.templatesOf(state, 'treino').find((t) => (plan.name && t.name.toLowerCase() === plan.name.toLowerCase()) || same(t.groups || [], plan.groups));
  const showGroups = plan.groups.length && !plan.groups.every((g) => inName.includes(g));
  openSheet(`<div class="row"><span class="seal">${ic(m.icon)}</span><div class="grow"><h1>${esc(m.name)}</h1>
      ${plan.name || plan.groups.length ? `<div class="gold small">Planejado: ${esc(plan.name || '')}${showGroups ? `${plan.name ? ' · ' : ''}${esc(groupsText(plan.groups))}` : ''}</div>` : ''}</div></div>
    ${plan.items ? `<p class="small muted mt-s">${esc(plan.items).replace(/\n/g, ' · ')}</p>` : ''}
    ${last ? `<button class="link small mt-s" data-act="log-open" data-id="${esc(last.id)}">Último treino marcado como ${esc(groupsText(plan.groups))}: ${fmtDayRel(last.day)}</button>` : ''}
    ${offer ? `<button class="chip mt-s" data-act="tpl-use" data-tpl="${offer.id}">${ic('scroll', 'sm')} Quer repetir seu modelo “${esc(offer.name)}”?</button>` : ''}
    <div class="btn-row mt" id="w-choice"><button class="btn" data-act="w-plan" data-id="${m.id}">${ic('check')} Concluir como planejado</button><button class="btn ghost" data-act="w-diff" data-id="${m.id}">Fiz diferente</button></div>
    <div id="w-form" hidden>${trainingFormHTML({ activity: m.activity, name: plan.name, groups: plan.groups, minutes: m.minutes, cap: m.minutes, exercises: plan.template?.exercises, as: 'changed' }, 'planned')}
      <div class="sheet-actions"><button class="btn block" data-act="w-save" data-id="${m.id}">${ic('check')} Salvar treino</button></div></div>`, (sh) => {
    const had = restoreDraft(key, sh);
    mountTrainingForm(sh);
    if (plan.template && !had) $('.tf', sh).dataset.template = plan.template.id;
    if (had) { $('#w-form', sh).hidden = false; $('#w-choice', sh).hidden = true; toastText('Rascunho recuperado.'); }
    trackDraft(key, sh);
  });
}

// Registrar treino ou outra atividade na hora (fora do plano ou antes dele).
function activitySheet() {
  const d = today();
  const pending = state.missions.find((m) => m.status === 'active' && E.familyOf(m) === 'treino' && E.dayStatus(state, m, d, d) === 'pendente');
  const my = state.missions.filter((m) => m.status === 'active' && E.ACTIVITIES[m.activity]?.group === 'exercicio').map((m) => m.activity);
  const sel = my[0] || 'musculacao';
  const key = `a:${d}`;
  openSheet(`<h1>Registrar treino</h1><p class="muted small">Só o que você fez. Os detalhes são opcionais.</p>
    ${trainingFormHTML({ activity: sel, minutes: E.ACTIVITIES[sel].minutes }, 'free')}
    ${pending ? `<button class="chip on mt" id="a-link" data-id="${pending.id}">${ic('link', 'sm')} É a sessão planejada de hoje (${esc(E.plannedWorkout(state, pending, d).name || pending.name)})</button>` : ''}
    <p class="tiny muted mt-s">Meditação, leitura ou estudo? Marque a missão em Hoje ou use “Boa escolha”.</p>
    <div class="sheet-actions"><button class="btn block" data-act="activity-save">${ic('check')} Registrar</button></div>`, (sh) => {
    const had = restoreDraft(key, sh);
    mountTrainingForm(sh);
    $('#a-link', sh)?.addEventListener('click', (e) => e.currentTarget.classList.toggle('on'));
    if (had) toastText('Rascunho recuperado.');
    trackDraft(key, sh);
  });
}

// ---------- outras famílias: os 2–3 campos mais úteis, o resto recolhido
const chipsOpt = (id, set, sel, multi = false) => `<div class="chips" id="${id}" ${multi ? 'data-multi="1"' : ''}>${Object.entries(E.OPTIONS[set]).map(([k, v]) => `<button class="chip ${(multi ? (sel || []).includes(k) : sel === k) ? 'on' : ''}" data-pick="${k}">${v}</button>`).join('')}</div>`;
const tIn = (id, label, val, ph = '') => `<label class="field"><span>${label}</span><input class="input" id="${id}" maxlength="120" value="${esc(val || '')}" placeholder="${ph}"></label>`;
const timeIn = (id, label, val) => `<label class="tfield"><span>${label}</span><input class="input" type="time" id="${id}" value="${val || ''}"></label>`;
function familyFormHTML(fam, d = {}, m = null) {
  const favs = E.templatesOf(state, fam);
  switch (fam) {
    case 'agua': {
      const cont = state.prefs?.containers || [];
      const prep = m?.ctype === 'preparar';
      return `<div class="field"><span>${prep ? 'O que você deixou pronto' : 'Quando'}</span>${prep ? `<button class="chip ${d.filled !== false ? 'on' : ''}" id="df-filled">Enchi / deixei à mão (não conta como beber)</button>` : chipsOpt('df-occ', 'aguaOcasiao', d.occasion || state.prefs?.defaults?.[m?.id]?.occasion)}</div>
        <div class="field"><span>Quanto (opcional)</span><div class="chips" id="df-cont">${cont.map((c) => `<button class="chip ${d.container === c.name ? 'on' : ''}" data-pick="${esc(c.name)}" data-ml="${c.ml}">${esc(c.name)} · ${E.fmtAmount(c.ml, 'ml')}</button>`).join('')}</div>
          ${cont.length ? `<div class="chips mt-s" id="df-frac">${[['1', 'Inteira'], ['0.5', 'Metade'], ['0.25', 'Um pouco']].map(([v, l]) => `<button class="chip" data-pick="${v}">${l}</button>`).join('')}</div>` : ''}
          <div class="tgrid mt-s">${numIn('df-ml', 'ml', d.ml ?? '', 'ex.: 300', 'numeric')}</div></div>
        <details class="more"><summary>Novo recipiente</summary><div class="tgrid">${tIn('df-cn', 'Nome', '', 'Garrafa azul')}${numIn('df-cml', 'Capacidade (ml)', '', '600', 'numeric')}</div></details>`;
    }
    case 'refeicao':
      return `${favs.length ? `<div class="field"><span>Suas favoritas</span><div class="chips">${favs.map((t) => `<button class="chip" data-act="df-fav" data-food="${esc(t.name)}" data-where="${t.where || ''}">★ ${esc(t.name)}</button>`).join('')}</div></div>` : ''}
        ${tIn('df-food', 'O que você comeu ou preparou', d.food, 'Ex.: cenoura com repolho')}
        <div class="field"><span>Onde</span>${chipsOpt('df-where', 'refeicaoOnde', d.where || (m?.card === 'a-restaurante' ? 'restaurante' : undefined))}</div>
        <details class="more" ${d.meal || d.actions?.length ? 'open' : ''}><summary>Mais (refeição, o que fez)</summary>
          <div class="field"><span>Refeição</span>${chipsOpt('df-meal', 'refeicao', d.meal)}</div>
          <div class="field"><span>O que fez</span>${chipsOpt('df-act', 'refeicaoAcao', d.actions, true)}</div></details>
        <button class="chip mt" id="df-savefav">★ Salvar como favorita</button>`;
    case 'movimento':
      return `<div class="field"><span>Motivo</span>${chipsOpt('df-reason', 'movimentoMotivo', d.reason)}</div>
        <div class="tgrid">${numIn('df-min', 'Minutos (opcional)', d.minutes ?? '', '', 'numeric')}${numIn('df-km', 'Km (opcional)', d.km != null ? E.fmtNum(d.km) : '')}</div>`;
    case 'sono': {
      const r = favs[0];
      return `<div class="tgrid">${timeIn('df-bed', 'Fui para a cama', d.bed)}${timeIn('df-wake', 'Acordei', d.wake)}</div>
        <div class="field"><span>Como se sentiu</span>${chipsOpt('df-feel', 'sonoSensacao', d.feel)}</div>
        <details class="more" ${d.actions?.length || d.asleep || d.windDown ? 'open' : ''}><summary>Mais (desacelerar, adormecer, rotina)</summary>
          <div class="tgrid">${timeIn('df-wd', 'Comecei a desacelerar', d.windDown)}${timeIn('df-asleep', 'Acho que adormeci', d.asleep)}</div>
          <div class="field"><span>O que você fez${r ? ` <button class="link" data-act="df-routine">usar minha rotina</button>` : ''}</span>${chipsOpt('df-sact', 'sonoAcoes', d.actions, true)}</div>
          <button class="chip" id="df-nap" ${d.nap ? 'class="chip on"' : ''}>Foi um cochilo</button></details>
        <p class="tiny muted mt-s">Registre só o que você sabe. Tempo na cama não é o mesmo que tempo dormindo.</p>`;
    }
    case 'foco':
      return `${tIn('df-task', 'Tarefa ou projeto', d.task)}${tIn('df-next', 'Próximo passo', d.nextStep, 'Onde você vai retomar')}`;
    case 'leitura':
      return `${tIn('df-book', 'Livro ou texto', d.book)}${tIn('df-page', 'Onde parou', d.page, 'Ex.: pág. 120, cap. 4')}`;
    case 'aprendizado':
      return `${tIn('df-subj', 'Assunto', d.subject)}${tIn('df-prac', 'O que praticou', d.practice)}${tIn('df-next', 'Próxima etapa', d.nextStep)}`;
    case 'organizacao':
      return `${tIn('df-ready', 'O que ficou pronto para amanhã', d.ready)}${tIn('df-next', 'Próximo passo', d.nextStep)}`;
    case 'disciplina':
      return `<div class="field"><span>Ocasião</span>${chipsOpt('df-ctx', 'vontadeOcasiao', d.context)}</div>`;
    default:
      return `${tIn('df-what', 'O que você fez', d.what)}<div class="tgrid">${numIn('df-min', 'Minutos (opcional)', d.minutes ?? '', '', 'numeric')}</div>`;
  }
}
function mountFamilyForm(sh) {
  $$('.chips[id]', sh).forEach((c) => (c.dataset.multi ? pickMany(c) : pickOne(c)));
  ['#df-filled', '#df-savefav', '#df-nap'].forEach((s) => $(s, sh)?.addEventListener('click', (e) => e.currentTarget.classList.toggle('on')));
  // garrafa favorita + fração → ml
  const syncMl = () => { const c = $('#df-cont .on', sh), f = $('#df-frac .on', sh); if (c && f) $('#df-ml', sh).value = Math.round(Number(c.dataset.ml) * Number(f.dataset.pick)); };
  $$('#df-cont .chip, #df-frac .chip', sh).forEach((b) => b.addEventListener('click', syncMl));
}
function readFamilyForm(fam, sh) {
  const p = (id) => (sh.querySelector('#' + id) ? picked(sh.querySelector('#' + id)) : undefined);
  const many = (id) => $$(`#${id} .on`, sh).map((b) => b.dataset.pick);
  const v = (id) => sh.querySelector('#' + id)?.value;
  const d = {};
  if (fam === 'agua') { if ($('#df-filled', sh)) d.filled = $('#df-filled', sh).classList.contains('on'); d.occasion = p('df-occ'); d.ml = v('df-ml'); d.container = p('df-cont'); }
  if (fam === 'refeicao') { d.food = v('df-food'); d.where = p('df-where'); d.meal = p('df-meal'); d.actions = many('df-act'); }
  if (fam === 'movimento') { d.reason = p('df-reason'); d.km = v('df-km'); }
  if (fam === 'sono') { d.bed = v('df-bed'); d.wake = v('df-wake'); d.feel = p('df-feel'); d.windDown = v('df-wd'); d.asleep = v('df-asleep'); d.actions = many('df-sact'); d.nap = $('#df-nap', sh)?.classList.contains('on'); }
  if (fam === 'foco') { d.task = v('df-task'); d.nextStep = v('df-next'); }
  if (fam === 'leitura') { d.book = v('df-book'); d.page = v('df-page'); }
  if (fam === 'aprendizado') { d.subject = v('df-subj'); d.practice = v('df-prac'); d.nextStep = v('df-next'); }
  if (fam === 'organizacao') { d.ready = v('df-ready'); d.nextStep = v('df-next'); }
  if (fam === 'disciplina') d.context = p('df-ctx');
  if (fam === 'generico') d.what = v('df-what');
  const min = fam === 'movimento' || fam === 'generico' ? E.parseNum(v('df-min')) : undefined;
  return { detail: d, minutes: min, note: v('df-note'), newContainer: v('df-cn') && E.parseNum(v('df-cml')) ? { name: v('df-cn').trim(), ml: E.parseNum(v('df-cml')) } : null, saveFav: $('#df-savefav', sh)?.classList.contains('on') };
}

// Um registro (de qualquer aba): ver, detalhar, corrigir, desfazer.
function logSheet(id) {
  const l = state.logs.find((x) => x.id === id);
  if (!l) return;
  const m = l.missionId ? E.findMission(state, l.missionId) : null;
  const fam = E.familyOf(m || l.activity || {});
  const hidden = isHiddenLog(l);
  const d = l.detail || {};
  const key = `log:${id}`;
  const train = fam === 'treino';
  const summary = detailSummary(l);
  openSheet(`<div class="kicker">${fmtDayLong(l.day)} · ${fmtTime(l.ts)}</div><h1 class="mt-s">${esc(hidden ? 'Escolha de disciplina' : d.name || l.name)}</h1>
    <p class="small gold">${train && l.minutes ? `${l.minutes} min · ` : ''}${l.xp > 0 ? `+${l.xp} XP` : l.xp < 0 ? `${l.xp} XP` : 'Registrado'}${l.type === 'small' ? ' · versão menor' : ''}${d.planned?.name && d.name !== d.planned.name ? ` · planejado era ${esc(d.planned.name)}` : ''}</p>
    ${summary && !hidden ? `<p class="small mt-s">${esc(summary)}</p>` : ''}
    ${hidden ? '<p class="small muted mt">Detalhes ocultos (Ajustes › Ocultar cigarro e álcool).</p>' : `<div class="section-title"><h2>Detalhar ou corrigir</h2></div>
      ${train ? trainingFormHTML({ activity: l.activity || m?.activity, name: d.name, groups: d.groups, minutes: l.minutes, intensity: l.intensity, exercises: d.exercises, km: d.km, region: d.region, note: d.note, as: d.as || (d.planned ? 'changed' : undefined) }, 'edit')
        : `${familyFormHTML(fam, d, m)}<label class="field"><span>Algo que quer lembrar</span><textarea class="input" id="df-note" maxlength="280" rows="2">${esc(d.note || l.meta?.note || '')}</textarea></label>`}
      <div class="sheet-actions"><button class="btn block" data-act="log-save" data-id="${esc(id)}">${ic('check')} Salvar</button></div>
      ${E.canUndo(l, today()) && l.type !== 'swap' ? `<button class="btn block quiet mt" data-act="undo-log" data-id="${esc(id)}">${ic('undo', 'sm')} Desfazer registro</button>` : ''}`}`, (sh) => {
    const had = restoreDraft(key, sh);
    if (train) { mountTrainingForm(sh); $('.tf', sh).dataset.groupsFrom = d.groupsFrom || 'declarado'; } else mountFamilyForm(sh);
    if (had) toastText('Rascunho recuperado.');
    trackDraft(key, sh);
  });
}

// Uma linha factual sobre o que foi registrado (o que não foi informado não aparece).
function detailSummary(l) {
  const d = l.detail;
  if (!d) return l.meta?.note || '';
  const b = [];
  // o nome já é o título de quem mostra o resumo; grupos que o nome já diz não se repetem
  const inName = E.groupsInName(d.name);
  if (d.groups?.length && !d.groups.every((g) => inName.includes(g))) b.push(groupsText(d.groups));
  if (d.exercises?.length) b.push(d.exercises.map((e) => `${e.name}${e.sets && e.reps ? ` ${E.fmtNum(e.sets)}×${E.fmtNum(e.reps)}` : ''}${e.load != null ? ` ${E.fmtNum(e.load)} ${E.LOAD_UNITS[e.unit] || ''}${e.perHand ? ' por lado' : ''}` : ''}`).join('; '));
  if (d.km != null) b.push(`${E.fmtNum(d.km)} km`);
  if (d.region) b.push(d.region);
  if (d.occasion) b.push(E.OPTIONS.aguaOcasiao[d.occasion].toLowerCase());
  if (d.filled) b.push('preparou (não conta como beber)');
  if (d.ml) b.push(E.fmtAmount(d.ml, 'ml'));
  if (d.food) b.push(d.food);
  if (d.where) b.push(E.OPTIONS.refeicaoOnde[d.where].toLowerCase());
  if (d.reason) b.push(E.OPTIONS.movimentoMotivo[d.reason].toLowerCase());
  const sf = E.sleepFacts(d);
  if (sf?.inBed) b.push(`${E.fmtHM(sf.inBed)} na cama`);
  if (sf?.asleep) b.push(`sono estimado ${E.fmtHM(sf.asleep)}`);
  if (d.feel) b.push(E.OPTIONS.sonoSensacao[d.feel].toLowerCase());
  if (d.task) b.push(d.task);
  if (d.planMin && l.minutes && l.minutes < d.planMin) b.push(`${l.minutes} de ${d.planMin} min`);
  if (d.nextStep) b.push(`próximo passo: ${d.nextStep}`);
  if (d.book) b.push(`${d.book}${d.page ? ` (${d.page})` : ''}`);
  if (d.subject) b.push(d.subject);
  if (d.ready) b.push(`pronto para amanhã: ${d.ready}`);
  if (d.context) b.push(E.OPTIONS.vontadeOcasiao[d.context].toLowerCase());
  if (d.what) b.push(d.what);
  if (d.note) b.push(`“${d.note}”`);
  return b.join(' · ');
}

// "Continuar de onde parei" e favoritos a um toque, no detalhe da missão.
function missionMemory(m) {
  const fam = E.familyOf(m);
  const ld = E.lastDetail(state, m.id);
  const out = [];
  if (ld && ['leitura', 'aprendizado', 'foco', 'organizacao'].includes(fam)) {
    const s = detailSummary(ld);
    if (s) out.push(`<p class="small mt-s"><span class="gold">Da última vez (${fmtDayRel(ld.day)}):</span> ${esc(s)}</p>`);
  }
  const doneToday = !!E.completionOf(state, m.id, today());
  if (fam === 'refeicao' && !doneToday && m.status === 'active') {
    const favs = E.templatesOf(state, 'refeicao');
    const where = m.card === 'a-restaurante' ? 'restaurante' : null;
    const pick = favs.filter((t) => !where || t.where === where || !t.where);
    if (pick.length) out.push(`<div class="field"><span>${where === 'restaurante' ? 'No restaurante, sua opção salva' : 'Suas favoritas'}</span><div class="chips">${pick.slice(0, 4).map((t) => `<button class="chip" data-act="use-fav" data-id="${m.id}" data-food="${esc(t.name)}" data-where="${t.where || ''}">★ Usar hoje: ${esc(t.name)}</button>`).join('')}</div></div>`);
  }
  return out.join('');
}

// Sugestões aprendidas: uma por vez, com o porquê, e controles com consequência real.
function offerTemplateUpdate(tpl, r) {
  ui.pendingTpl = r;
  showToast(`<div class="head">${ic('scroll')}<div class="grow"><div class="small">Você mudou o treino em relação ao modelo “${esc(tpl.name)}”. Atualizar o modelo?</div><div class="tiny muted">Os treinos já feitos não mudam.</div></div></div>
    <div class="acts"><button class="chip" data-act="tpl-update" data-tpl="${tpl.id}">Atualizar modelo</button><button class="chip" data-act="toast-close">Manter como está</button></div>`, 9000);
}
// O que você recusou pode voltar: cartas tiradas e sugestões que pediu para não repetir.
function decisionsHTML() {
  const declined = (state.profile?.declined || []).map((k) => ({ k, name: E.CARD[k]?.name || state.missions.find((m) => m.template === k)?.name })).filter((x) => x.name);
  const never = Object.entries(state.prefs?.suggest || {}).filter(([, v]) => v.never);
  if (!declined.length && !never.length) return '';
  return `<div class="section-title"><h2>Decisões que você tomou</h2></div><section class="card list">
    ${declined.map((x) => `<div class="stat-line"><span class="small">Não sugerir: ${esc(x.name)}</span><button class="link small" data-act="revive" data-kind="card" data-k="${esc(x.k)}">Voltar a sugerir</button></div>`).join('')}
    ${never.map(([k, v]) => `<div class="stat-line"><span class="small">${esc(v.text || 'Sugestão recusada')}</span><button class="link small" data-act="revive" data-kind="sug" data-k="${esc(k)}">Voltar a sugerir</button></div>`).join('')}</section>`;
}

// Histórico › Diário: consultar o que você registrou, com filtros, e abrir o mesmo detalhe.
function journalHTML() {
  const hide = state.settings.hideSensitive && !ui.revealSensitive;
  const fams = Object.keys(E.FAMILY_LABEL).filter((f) => E.journal(state, { family: f }).some((l) => l.detail) && !(hide && f === 'disciplina'));
  if (!fams.length) return '';
  const f = ui.jfam && fams.includes(ui.jfam) ? ui.jfam : null;
  let h = `<div class="section-title"><h2>Diário</h2></div><section class="card"><div class="chips">${fams.map((k) => `<button class="chip ${f === k ? 'on' : ''}" data-act="jfam" data-v="${k}">${E.FAMILY_LABEL[k]}</button>`).join('')}</div>`;
  if (!f) return h + '<p class="tiny muted mt-s">Escolha uma área para ver seus registros com detalhes.</p></section>';
  h += `<div class="chips mt-s">${[[7, '7 dias'], [30, '30 dias'], [90, '3 meses'], [3650, 'Tudo']].map(([v, l]) => `<button class="chip ${ui.jdays === v ? 'on' : ''}" data-act="jdays" data-v="${v}">${l}</button>`).join('')}</div>`;
  if (f === 'treino') {
    const ex = E.exerciseNames(state);
    h += `<div class="tgrid mt-s"><label class="tfield"><span>Grupo</span><select class="input" id="j-group"><option value="">Todos</option>${Object.entries(E.MUSCLES).map(([k, v]) => `<option value="${k}" ${ui.jgroup === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      ${ex.length ? `<label class="tfield"><span>Exercício</span><select class="input" id="j-ex"><option value="">Todos</option>${ex.map((n) => `<option ${ui.jex === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}</div>`;
  }
  const list = E.journal(state, { family: f, days: ui.jdays, group: ui.jgroup || undefined, exercise: ui.jex || undefined }).filter((l) => l.detail || f === 'treino');
  if (f === 'agua') {
    const w = E.waterSummary(state, addDays(today(), -(ui.jdays - 1)), today());
    h += `<p class="small mt-s">${plural(w.occasions, 'ocasião registrada', 'ocasiões registradas')}; ${w.informed ? `volume informado em ${w.informed} (${E.fmtAmount(w.ml, 'ml')})` : 'volume não informado'}.</p>`;
  }
  if (f === 'treino' && ui.jex) {
    const hist = E.exerciseHistory(state, ui.jex);
    if (hist.length) h += `<div class="mt-s">${hist.map((g) => `<p class="tiny muted">${esc(ui.jex)} · ${esc(g.unit ? E.LOAD_UNITS[g.unit] : 'sem unidade')}${g.perHand ? ' por lado' : ''}: ${g.list.slice(0, 4).map((r) => `${fmtDayShort(r.day)} ${r.load != null ? E.fmtNum(r.load) : '—'}${r.sets && r.reps ? ` (${E.fmtNum(r.sets)}×${E.fmtNum(r.reps)})` : ''}`).join(' · ')}</p>`).join('')}<p class="tiny muted">Só registros medidos do mesmo jeito são comparados.</p></div>`;
  }
  h += list.length ? `<div class="mt-s">${list.slice(0, 40).map((l) => `<button class="log jl" data-act="log-open" data-id="${esc(l.id)}"><span class="t">${fmtDayShort(l.day)}</span><span class="grow left">${esc(isHiddenLog(l) ? 'Escolha de disciplina' : l.detail?.name || l.name)}${!isHiddenLog(l) && detailSummary(l) ? `<br><span class="tiny muted">${esc(detailSummary(l))}</span>` : ''}</span>${ic('right', 'sm')}</button>`).join('')}</div>`
    : '<p class="small muted mt-s">Nada neste período.</p>';
  return h + '</section>';
}

function learnCard(sg) {
  return `<section class="card ornate week-card"><div class="kicker">O Crônica percebeu</div><p class="mt-s">${esc(sg.text)}</p>
    <p class="tiny muted">Por que isto apareceu? ${esc(sg.why)}</p>
    <div class="btn-row mt"><button class="btn small" data-act="sg" data-v="accept" data-id="${esc(sg.id)}">Sim</button><button class="btn small ghost" data-act="sg" data-v="later" data-id="${esc(sg.id)}">Agora não</button><button class="btn small quiet" data-act="sg" data-v="never" data-id="${esc(sg.id)}">Não sugerir de novo</button></div></section>`;
}

// ------------------------------------------------------------------ cronômetro de foco

function timerCard() {
  const t = state.timer;
  return `<section class="card ornate timer" aria-label="Bloco de foco em andamento">
    <div class="kicker">Bloco de foco · ${t.minutes} min</div>
    <div class="ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#0a110c" stroke-width="7"/><circle id="timer-arc" cx="50" cy="50" r="44" fill="none" stroke="url(#g-gold)" stroke-width="7" stroke-linecap="round" stroke-dasharray="276.5" stroke-dashoffset="0"/></svg><div class="clock" id="timer-clock">--:--</div></div>
    <p class="small">${esc(t.task || 'Foco')}${t.pausedAt ? ' · <b class="gold">pausado</b>' : ''}${t.interruptions ? ` · ${plural(t.interruptions, 'interrupção', 'interrupções')}` : ''}</p>
    <p class="tiny muted">${t.pausedAt ? 'Pausado: o intervalo não conta.' : 'Pode bloquear a tela ou trocar de aplicativo: o tempo continua contando.'}</p>
    <div class="btn-row mt">${t.pausedAt ? `<button class="btn small" data-act="timer-resume">${ic('play', 'sm')} Continuar</button>` : `<button class="btn small ghost" data-act="timer-pause">${ic('pause', 'sm')} Pausar</button>`}
      <button class="btn small ghost" data-act="timer-int">Fui interrompido</button>
      <button class="btn small quiet" data-act="timer-end">Encerrar</button></div>
  </section>`;
}

function updateTimerUI() {
  const t = state?.timer;
  if (!t) return;
  const rem = Math.max(0, t.minutes * 60000 - E.timerElapsed(t, Date.now()));
  const c = $('#timer-clock');
  if (c) c.textContent = `${String(Math.floor(rem / 60000)).padStart(2, '0')}:${String(Math.floor((rem % 60000) / 1000)).padStart(2, '0')}`;
  const arc = $('#timer-arc');
  if (arc) arc.setAttribute('stroke-dashoffset', String(276.5 * (1 - rem / (t.minutes * 60000))));
}

function tick() {
  if (state?.timer) { updateTimerUI(); checkTimer(); }
  if (state && tick.day && tick.day !== today()) { render(); settleDay(); }
  tick.day = today();
}

// APK desatualizado não roda: compara com a última versão publicada e exige atualizar.
const APK_RELEASES = 'https://api.github.com/repos/dj7k6cz2zg-crypto/Cronica/releases/latest';
async function checkApk() {
  if (!window.CronicaAndroid || navigator.onLine === false) return;
  const now = Date.now();
  if (checkApk.last && now - checkApk.last < 5 * 60 * 1000 && !$('#apk-update')) return;
  checkApk.last = now;
  try {
    const res = await fetch(APK_RELEASES, { cache: 'no-store' });
    if (!res.ok) return;
    const rel = await res.json();
    const latest = Number(String(rel.tag_name || '').replace(/\D/g, '')) || 0;
    const mine = typeof window.CronicaAndroid.getVersionCode === 'function' ? Number(window.CronicaAndroid.getVersionCode()) : 0; // APKs antigos não sabem informar
    const asset = (rel.assets || []).find((a) => a.name === 'cronica.apk');
    const box = $('#apk-update');
    if (latest > mine && asset) { if (!box) showApkUpdate(asset.browser_download_url, latest); }
    else if (box) box.remove();
  } catch { /* sem rede: tenta de novo na próxima abertura */ }
}

function showApkUpdate(url, latest) {
  const auto = typeof window.CronicaAndroid?.updateApk === 'function';
  const el = document.createElement('div');
  el.id = 'apk-update';
  el.className = 'force-update';
  el.innerHTML = `<div class="card ornate fu-card">
    <div class="big-crest" aria-hidden="true"></div>
    <h1 class="center">Atualize o Crônica</h1>
    <p class="center mt-s">Saiu a versão 1.${latest} do Crônica para Android. Para continuar, instale a atualização — seus dados continuam no aparelho.</p>
    ${auto ? `<button class="btn block mt" id="fu-go">${ic('download')} Atualizar agora</button>
      <p class="tiny muted center mt-s">O Crônica baixa a versão nova e abre o instalador: toque em <b>Instalar</b>.</p>`
    : `<a class="btn block mt" href="${esc(url)}">${ic('download')} Baixar a versão nova</a>
      <p class="tiny muted center mt-s">Abra o arquivo baixado e toque em <b>Instalar</b> (por cima do Crônica que você já tem).</p>`}
  </div>`;
  document.body.appendChild(el);
  const go = $('#fu-go', el);
  if (go) go.addEventListener('click', () => { window.CronicaAndroid.updateApk(url); go.textContent = 'Baixando…'; setTimeout(() => { go.innerHTML = `${ic('download')} Atualizar agora`; }, 15000); });
}

// Vira o dia: a quest de sequência expira se um dia passou sem zerar (sem custo de XP).
async function settleDay() {
  if (!state.profile?.onboarded || S.isDemo()) return;
  const r = E.applyPenalties(state, today());
  const qs = E.settleQuest(r.state, today());
  if (r.state.penaltiesSince !== state.penaltiesSince || JSON.stringify(qs.state.quest) !== JSON.stringify(state.quest)) commit(qs.state);
  const b = qs.events.filter((e) => e.type === 'broke').pop();
  if (b) setTimeout(() => toastText(`Sua quest de ${b.days} dias expirou${b.count ? ` no dia ${b.count + 1}` : ''}${b.info ? '' : ' (um dia ficou sem registro)'}. Nada do que você conquistou foi perdido — ela recomeça hoje, e o melhor resultado fica guardado.`), 700);
  await progress();
}

// Patente nova e marcos novos: aplica e celebra.
async function progress() {
  if (!state.profile?.onboarded || S.isDemo()) return;
  const t = E.applyTier(state, today());
  const m = E.claimMilestones(t.state);
  if (!t.tier && !m.fresh.length) return;
  commit(m.state);
  if (t.tier) {
    await A.levelUp(`Nova patente: ${t.tier.name}`, { level: '★', text: `Quest diária zerada passa a valer +${t.tier.dayXP} XP e faltar pesa um pouco mais. Suas missões não mudam sozinhas: a evolução delas é você quem aceita.` });
  }
  if (m.fresh.length && state.profile?.onboarded) {
    await A.levelUp(m.fresh.length > 1 ? 'Novos marcos' : 'Novo marco', { level: '★', text: `${m.fresh.map((x) => `${x.kind === 'frame' ? 'Moldura' : 'Emblema'} ${x.name}`).join(' · ')} — escolha em Ficha › Aparência.` });
  }
}

function checkTimer() {
  const t = state?.timer;
  if (!t || t.pausedAt || Date.now() < t.endsAt) return; // pausado não termina sozinho
  finishFocus(t.endsAt);
}
function finishFocus(now, nextStep) {
  const r = E.finishTimer(state, now, { nextStep });
  if (!commit(r.state)) return;
  if (r.ok) gainToast(r, { title: r.log.minutes < (state.logs.find((l) => l.id === r.log.id)?.detail?.planMin || 0) ? 'Bloco encerrado' : 'Bloco concluído' });
  else toastText(r.dup === 'curto' ? 'Menos de 1 minuto: nada foi registrado.' : 'A missão de foco não está mais ativa — nada foi registrado.');
}

// ------------------------------------------------------------------ registro e retorno visual

function guard(key) {
  const now = Date.now();
  if (tapGuard[key] && now - tapGuard[key] < 700) return false;
  tapGuard[key] = now;
  return true;
}

function sealOf(el) {
  return el?.closest?.('.qbtn')?.querySelector('.seal') || el?.closest?.('.seal, .cbox, .plus, .chip, .btn') || el;
}

function doLog(opts, el, pre) {
  const r = pre || E.logAction(state, { ...opts, day: opts.day || today(), now: Date.now() });
  if (!r.ok) {
    A.shake(sealOf(el));
    toastText({ rapid: 'Já registrado.', id: 'Isso já foi registrado.', inactive: 'Missão pausada ou arquivada: retome para registrar.', relapse: 'Hoje teve recaída registrada — esse dia não conta. Amanhã é outro dia.' }[r.dup] || 'Não foi possível registrar.');
    return null;
  }
  const seal = sealOf(el);
  A.stamp(seal);
  if (r.log.xp > 0) { A.burst(seal); A.floatXP(seal, `+${r.log.xp} XP`); }
  ui.justDone = r.log.missionId;
  if (!commit(r.state, { delay: 420 })) return null; // sem gravação, sem comemoração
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
    if (log.swap && log.impulse) acts.push(...[['helped', 'Ajudou'], ['indif', 'Indiferente'], ['not', 'Não ajudou'], ['fav', log.meta?.context?.[0] && E.OPTIONS.vontadeOcasiao[log.meta.context[0]] ? `★ Favorita ${E.OPTIONS.vontadeOcasiao[log.meta.context[0]].toLowerCase()}` : '★ Favorita']].map(([v, l]) => `<button class="chip" data-act="rate-swap" data-imp="${log.impulse}" data-swap="${esc(log.swap)}" data-ctx="${esc(log.meta?.context?.[0] || '')}" data-v="${v}">${l}</button>`));
    else if (log.missionId && log.type !== 'relapse' && log.type !== 'habit' && log.type !== 'progress' && !isHiddenLog(log)) acts.push(`<button class="chip" data-act="log-open" data-id="${esc(log.id)}">${ic('feather', 'sm')} Detalhar</button>`);
    const nx = log.missionId && log.type !== 'relapse' ? E.chainNext(state, log.missionId, log.day) : null;
    if (nx) acts.unshift(`<button class="chip on" data-act="mission-menu" data-id="${nx.id}">${ic('link', 'sm')} Agora: ${esc(shortName(nx))}</button>`);
  }
  const bonus = (r.bonus?.granted || []).map((b) => `<div class="small gold">${ic(b.type === 'chain' ? 'link' : 'phoenix', 'sm')} ${b.type === 'chain' ? 'Corrente completa' : 'De volta depois de uma falta'} · +${b.xp} XP</div>`).join('');
  const li = E.levelInfo(main.before);
  const name = isHiddenLog(log) ? 'Escolha de disciplina' : log.name;
  const head = opts.undo ? `Desfeito${delta ? ` · ${delta > 0 ? '+' : ''}${delta} XP` : ''}` : log.type === 'relapse' ? 'Registrado com honestidade · 0 XP' : delta > 0 ? `<span id="toast-xp">+0</span> XP` : delta < 0 ? `<span class="neg">${delta} XP</span>` : 'Registrado · sem XP extra hoje';
  const t = showToast(`<div class="head"><span class="seal sm">${gl(main.attr)}</span>
      <div class="grow"><div class="gain">${opts.title ? esc(opts.title) + ' · ' : ''}${head}</div>
      <div class="small muted">${esc(name)}</div></div>
      <span class="lv" id="toast-lv">Nv ${li.level} · ${li.into}/100</span></div>
    ${bonus}${split ? `<div class="split">${esc(split)}</div>` : ''}
    <button class="bar toast-bar" data-act="attr" data-a="${esc(main.attr)}" aria-label="O que fez ${esc(E.attrName(main.attr, state))} subir"><i id="toast-bar" style="width:${li.pct * 100}%"></i></button>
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
    setTimeout(() => showToast(`<div class="head">${ic('star', 'lg')}<div class="grow"><div class="gain">Capítulo da semana concluído!</div><div class="small muted">+${r.reward.granted.xp} XP · ${esc(splitText(r.reward.granted.xp, r.reward.granted.w))}</div></div></div>`, 5000), 400);
  }
  if (r.reward?.revoked && seq === toastSeq) setTimeout(() => toastText('A recompensa do capítulo saiu porque a meta deixou de estar cumprida.'), 400);
  if (r.dayDone?.granted && seq === toastSeq) await A.levelUp('Quest diária zerada!', { level: '✓', text: `+${r.dayDone.granted.xp} XP · ${splitText(r.dayDone.granted.xp, r.dayDone.granted.w)}${state.quest?.status === 'active' ? ` · Quest: ${E.questProgress(state, state.quest, today())}/${state.quest.days} dias` : ''}` });
  if (r.dayDone?.granted && r.relic && seq === toastSeq) {
    const n = E.relics(state)[r.relic.id]?.count || 1;
    await A.levelUp(`Baú aberto: ${r.relic.name}`, { icon: r.relic.icon, text: `${E.RARITY[r.relic.r].name}${n > 1 ? ` · você já tem ${n}` : ' · nova na coleção'} — ${r.relic.lore}` });
  }
  if (r.dayDone?.revoked && seq === toastSeq) setTimeout(() => toastText('Quest diária incompleta de novo: o bônus saiu.'), 300);
  if (r.quest?.done) await A.levelUp(`Quest de ${r.quest.done.days} dias concluída!`, { level: r.quest.done.days, text: `Selo de ${r.quest.done.days} dias conquistado · +${r.quest.log.xp} XP` });
  if (r.quest?.undone) setTimeout(() => toastText('A quest voltou a ficar em andamento: o selo saiu.'), 300);
  if (!opts.undo) await progress();
}

function undo(id) {
  const r = E.undoLog(state, id, today());
  if (!r.ok) return;
  commit(r.state);
  gainToast(r, { undo: true });
}

function isHiddenLog(l) {
  if (!state.settings.hideSensitive || ui.revealSensitive) return false;
  const m = E.findMission(state, l.missionId);
  const k = l.sensitive || l.impulse || m?.impulse || m?.quit || E.TRAILS[m?.trail]?.impulse;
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



function impulsesSheet() {
  const ms = state.missions.filter((m) => m.status === 'active' && m.impulse);
  openSheet(`<h1>Bateu uma vontade?</h1><p class="muted small">Escolha qual. O Crônica te dá uma troca para atravessar os próximos minutos.</p>
    <div class="opt-list mt">${ms.map((m) => `<button class="opt" data-act="craving" data-id="${m.id}">${ic(m.icon)} <span>${esc(E.IMPULSES[m.impulse].want)}</span></button>`).join('')}</div>`);
}

// Vontade: o app propõe trocas concretas para atravessar a onda.
function cravingSheet(id) {
  const m = E.findMission(state, id);
  const im = E.IMPULSES[m.impulse];
  const ctx = ui.cravingCtx;
  const fav = E.favoriteSwap(state, m.impulse, ctx) || E.favoriteSwap(state, m.impulse);
  const order = fav ? [fav, ...im.swaps.filter((x) => x.id !== fav.id)] : im.swaps;
  const ins = E.strategyInsight(state, m.impulse);
  openSheet(`<div class="row"><span class="seal">${ic(m.icon)}</span><div class="grow"><h1>${esc(im.title)}</h1></div></div>
    <p class="crave-tip mt">${esc(im.tip)}</p>
    <div class="field"><span>Quando? (opcional)</span><div class="chips">${Object.entries(E.OPTIONS.vontadeOcasiao).map(([k, v]) => `<button class="chip ${ctx === k ? 'on' : ''}" data-act="crave-ctx" data-id="${m.id}" data-v="${k}">${v}</button>`).join('')}</div></div>
    ${ins.kind === 'pattern' ? `<p class="small gold mt-s">${ins.lines.map(esc).join(' ')}</p>` : ''}
    <div class="opt-list mt">${order.map((sw) => `<button class="opt swap ${fav?.id === sw.id ? 'fav' : ''}" data-act="swap-pick" data-id="${m.id}" data-swap="${sw.id}">
      <span class="ico">${ic(sw.icon)}</span><span class="grow">${fav?.id === sw.id ? `<span class="tiny gold">★ Sua favorita${ctx && E.favoriteSwap(state, m.impulse, ctx)?.id === sw.id ? ` ${esc(E.OPTIONS.vontadeOcasiao[ctx].toLowerCase())}` : ''}</span><br>` : ''}<b>${esc(sw.name)}</b><br><span class="small muted">${esc(sw.why)}</span></span>
      <span class="swap-meta">${sw.minutes ? `<span class="tag">${sw.minutes} min</span>` : ''}${swapChips(sw)}</span></button>`).join('')}</div>
    <button class="btn block ghost mt" data-act="quick" data-id="${m.id}" data-close="1">${ic('check')} ${esc(im.chose)}</button>
    <button class="btn block quiet mt" data-act="gave-in" data-id="${m.id}">Cedi desta vez</button>`);
}

function swapChips(sw) {
  const split = Object.entries(E.distribute(E.SWAP_XP, sw.attrs)).filter(([, v]) => v > 0);
  return `<span class="axs">${split.map(([k, v]) => `<span class="ax ax-${esc(k)}">${gl(k, 'xs')}+${v}</span>`).join('')}</span>`;
}

let swapTimer = null;
function swapSheet(id, swapId) {
  const m = E.findMission(state, id);
  const im = E.IMPULSES[m.impulse];
  const sw = im.swaps.find((x) => x.id === swapId);
  clearInterval(swapTimer);
  openSheet(`<div class="kicker">${esc(im.title)} · sua troca</div>
    <h1 class="mt-s">${esc(sw.name)}</h1>
    <p class="mt-s">${esc(sw.how)}</p>
    <p class="small muted mt-s">${esc(sw.why)}</p>
    ${sw.minutes ? `<div class="ring mt"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" fill="none" stroke="#0a110c" stroke-width="7"/><circle id="sw-arc" cx="50" cy="50" r="44" fill="none" stroke="url(#g-gold)" stroke-width="7" stroke-linecap="round" stroke-dasharray="276.5" stroke-dashoffset="276.5"/></svg><div class="clock" id="sw-clock">${String(sw.minutes).padStart(2, '0')}:00</div></div>
      <button class="btn block ghost" id="sw-start">${ic('play')} Começar ${sw.minutes} min</button>` : ''}
    <p class="preview mt">Vencer a vontade: +15 XP na primeira vontade vencida do dia (${esc(weightText(im.attrs))}) e mais +${E.SWAP_XP} XP da troca: ${swapChips(sw)}</p>
    <button class="btn block mt" data-act="swap-done" data-id="${m.id}" data-swap="${sw.id}">${ic('check')} A vontade passou</button>
    <div class="btn-row mt"><button class="btn quiet" data-act="craving" data-id="${m.id}">Outra troca</button><button class="btn quiet" data-act="gave-in" data-id="${m.id}">Cedi desta vez</button></div>`, (sh) => {
    const start = $('#sw-start', sh);
    if (!start) return;
    start.addEventListener('click', () => {
      const end = Date.now() + sw.minutes * 60000;
      start.hidden = true;
      const tickSw = () => {
        const c = $('#sw-clock'), arc = $('#sw-arc');
        if (!c) { clearInterval(swapTimer); return; } // painel fechado
        const rem = Math.max(0, end - Date.now());
        c.textContent = `${String(Math.floor(rem / 60000)).padStart(2, '0')}:${String(Math.floor((rem % 60000) / 1000)).padStart(2, '0')}`;
        arc.setAttribute('stroke-dashoffset', String(276.5 * (rem / (sw.minutes * 60000))));
        if (!rem) { clearInterval(swapTimer); c.textContent = 'Passou?'; $('[data-act=swap-done]')?.classList.add('pulse'); }
      };
      tickSw();
      swapTimer = setInterval(tickSw, 500);
    });
  });
}

function missionMenu(id) {
  const m = E.findMission(state, id);
  if (!m) return;
  const d = today();
  const st = E.dayStatus(state, m, d, d);
  const mk = state.dayMarks[d]?.[m.id];
  const done = m.kind === 'once' ? E.onceDone(state, m) : st === 'concluida' || st === 'menor';
  const why = [m.reason, m.activity && E.ACTIVITIES[m.activity].why].filter(Boolean).join(' ');
  const wk = isExercise(m) ? E.workoutFor(state, m, d) : null;
  let acts = '';
  if (m.status !== 'active') {
    acts = `<p class="small muted">${m.status === 'paused' ? 'Pausada' : 'Arquivada'}: não aparece no dia e não gera XP. O histórico continua.</p>
      <button class="btn block mt" data-act="mstatus" data-id="${m.id}" data-s="active">${ic('play')} Retomar</button>`;
  } else if (m.kind === 'scheduled' || m.kind === 'once') {
    if (!done && m.goal) {
      const gp = E.goalProgress(state, m, d);
      acts += `<div class="gbar big"><div class="bar thick"><i style="width:${gp.pct * 100}%"></i></div><span>${E.fmtAmount(gp.value, gp.unit)} / ${E.fmtAmount(gp.target, gp.unit)}</span></div>
        <div class="btn-row mt"><button class="btn" data-act="add-goal" data-id="${m.id}" data-close="1">+${E.fmtAmount(gp.step, gp.unit)}</button><button class="btn ghost" data-act="complete" data-id="${m.id}" data-close="1">${ic('check')} Bati a meta</button></div>
        ${gp.unit === 'ml' && (state.prefs?.containers || []).length ? `<div class="field"><span>Dos seus recipientes</span><div class="chips">${state.prefs.containers.flatMap((c) => [[1, 'inteira'], [0.5, 'metade']].map(([f, l]) => `<button class="chip" data-act="add-goal" data-id="${m.id}" data-close="1" data-amount="${Math.round(c.ml * f)}">${esc(c.name)} ${l} · ${E.fmtAmount(Math.round(c.ml * f), 'ml')}</button>`)).join('')}</div></div>` : ''}
        ${gp.value ? `<button class="btn block quiet mt" data-act="undo-progress" data-id="${m.id}">${ic('undo')} Desfazer último registro</button>` : ''}`;
    } else if (!done && m.focusTimer) {
      acts += `<button class="btn block" data-act="focus" data-id="${m.id}">${ic('play')} Iniciar bloco</button>`;
    } else if (!done) {
      acts += `<button class="btn block" data-act="complete" data-id="${m.id}" data-close="1">${ic('check')} ${isExercise(m) ? 'Concluir treino' : `Concluir · +${m.xp} XP`}</button>`;
      if (m.min) acts += `<button class="btn block ghost mt" data-act="small-done" data-id="${m.id}">Fiz a versão mínima: ${esc(m.min)} · +${Math.max(1, Math.round(m.xp / 2))} XP</button>`;
    } else {
      const l = E.completionOf(state, m.id, d) || state.logs.find((x) => x.missionId === m.id && x.type === 'complete');
      if (l) acts += `<button class="btn block ghost" data-act="log-open" data-id="${esc(l.id)}">${ic('feather')} Detalhar ou corrigir o registro</button>`;
    }
  }
  if (m.status === 'active' && m.kind === 'scheduled' && (st === 'pendente' || st === 'parcial')) {
    const opts = E.rescheduleOptions(state, m, d);
    if (opts.length) acts += `<div class="field"><span>Reagendar para</span><div class="chips">${opts.map((o) => `<button class="chip" data-act="resched" data-id="${m.id}" data-to="${o}">${WD_SHORT[weekday(o)]} ${fmtDayShort(o)}</button>`).join('')}</div></div>`;
  }
  if (mk && ['rescheduled', 'moved-in'].includes(mk.type)) {
    acts += `<button class="btn block quiet mt" data-act="clear-mark" data-id="${m.id}">${ic('undo')} Desfazer reagendamento</button>`;
  }
  if (m.status === 'active' && m.impulse) acts += `<button class="btn block" data-act="craving" data-id="${m.id}">${ic(m.icon)} ${esc(E.IMPULSES[m.impulse].want)}</button>`;
  else if (m.status === 'active' && m.kind === 'habit' && !m.focusTimer && !m.triggers?.length) acts += `<button class="btn block" data-act="quick" data-id="${m.id}" data-close="1">${ic('plus')} Registrar agora</button>`;
  if (m.status === 'active' && m.maintenance) acts += `<p class="small muted mt">Já é seu: fica opcional no seu dia, não cobra falta e ainda rende XP.</p><button class="btn block quiet mt" data-act="ms" data-d="resume" data-id="${m.id}">Voltar ao dia a dia</button>`;
  const mk2 = modKey(m);
  const w = E.whyOf(m);
  const whyBox = `<div class="why-box mt"><div class="kicker">Por que esta missão?</div>
    ${m.because ? `<p class="small"><b>${esc(m.because)}</b></p>` : ''}
    <p class="small">${esc(w?.why || why || 'Missão criada por você.')}</p>
    ${w?.source ? `<a class="tiny src" href="${esc(w.source.url)}" target="_blank" rel="noopener">Fonte: ${esc(w.source.label)} ↗</a>` : ''}
    <p class="tiny muted mt-s">XP, patentes, etapas e emblemas são regras de jogo do Crônica, não recomendações de saúde. O Crônica acompanha hábitos; não faz diagnóstico nem tratamento.</p></div>`;
  const mx = m.kind === 'scheduled' && !m.impulse && !m.quit ? E.mastery(state, m, d) : null;
  const domBox = mx ? `<div class="dom mt"><div class="kicker">Domínio do hábito</div>${stageTrack(mx.stage)}<p class="tiny muted mt-s">${esc(E.STAGES[mx.stage].hint)} · ${mx.done} de ${mx.planned} nas últimas semanas</p></div>` : '';
  const alts = m.status === 'active' && m.id.startsWith('tpl-') ? E.swapCards(state, m) : [];
  const chainBox = m.status === 'active' && m.kind === 'scheduled' && !m.impulse && !m.quit ? chainHTML(m) : '';
  const cardActs = m.status === 'active' && m.id.startsWith('tpl-') && !m.impulse && !m.quit && !mk2
    ? `<button class="btn block quiet mt" data-act="adjust" data-id="${m.id}">Ajustar esta sugestão</button>` : '';
  openSheet(`<div class="row"><span class="seal">${ic(m.icon)}</span><div class="grow"><h1>${esc(m.name)}</h1>
    <div class="small muted">${m.ctype ? `${E.CARD_TYPES[m.ctype]} · ` : ''}${kindLabel(m)}${st ? ' · ' + E.STATUS_LABEL[st] : ''}</div></div></div>
    ${wk ? `<div class="workout mt"><b class="gold">${esc(wk.name || 'Treino de hoje')}</b>${wk.items ? `<p class="small">${esc(wk.items).replace(/\n/g, '<br>')}</p>` : ''}</div>` : ''}
    <p class="xpline">${isExercise(m) ? `~${m.xp} XP em ${m.minutes} min (intensidade moderada)` : `${m.xp} XP`}, divididos assim:</p>
    ${m.impulse ? '<p class="small muted mt-s">Registrar que cedeu não custa XP: é informação para você, não punição.</p>' : ''}
    <div class="axlist">${Object.entries(E.distribute(m.xp, E.weightsOf(m))).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="axrow">${gl(k)}<span class="grow">${esc(E.attrName(k, state))}</span><b class="gold">${isExercise(m) ? '~' : '+'}${v}</b></div>`).join('')}</div>
    ${m.criterion ? `<p class="mt-s"><b class="gold">Critério:</b> ${esc(m.criterion)}</p>` : ''}
    ${missionMemory(m)}${whyBox}${domBox}${chainBox}
    <div class="mt">${acts}</div>${cardActs}
    <button class="btn block quiet mt" data-act="${mk2 ? 'modality' : 'edit-mission'}" data-id="${m.id}" ${mk2 ? `data-k="${mk2}"` : ''}>${ic('scroll')} ${mk2 ? 'Frequência, dias e treinos' : 'Editar, pausar ou arquivar'}</button>`);
}

// Corrente de hábitos: "faço isto logo depois de…". Completar a corrente inteira no dia vale um bônus.
function chainHTML(m) {
  const c = E.chainOf(state, m.id);
  const opts = state.missions.filter((o) => o.id !== m.id && o.status === 'active' && o.kind === 'scheduled' && !o.impulse && !o.quit && o.days.some((x) => m.days.includes(x)));
  if (!opts.length) return '';
  const name = (id) => esc(shortName(E.findMission(state, id) || { name: '?' }));
  return `<div class="chain-box mt"><div class="kicker">${ic('link', 'sm')} Corrente</div>
    ${c ? `<p class="small"><b>${c.map(name).join(' → ')}</b></p><p class="tiny muted">Tudo da corrente feito no mesmo dia: +${E.CHAIN_XP} XP.</p>` : `<p class="small">Prenda esta missão a outra que você já faz: uma puxa a outra. Corrente inteira feita no dia vale +${E.CHAIN_XP} XP.</p>`}
    <div class="field"><span>Faço logo depois de</span><div class="chips">
      <button class="chip ${m.after ? '' : 'on'}" data-act="chain-set" data-id="${m.id}" data-after="">Nada</button>
      ${opts.map((o) => `<button class="chip ${m.after === o.id ? 'on' : ''}" data-act="chain-set" data-id="${m.id}" data-after="${o.id}">${ic(o.icon, 'sm')} ${esc(shortName(o))}</button>`).join('')}</div></div></div>`;
}

function kindLabel(m) {
  if (m.kind === 'once') return 'Tarefa única';
  if (m.kind === 'habit') return m.triggers?.length ? 'Momentos planejados' : 'Quando acontecer';
  return m.days.length === 7 ? 'Todo dia' : `${m.days.length}×/sem · ${fmtDays(m.days)}`;
}

function focusSheet(id) {
  const m = E.findMission(state, id);
  if (state.timer) { toastText('Já existe um bloco em andamento.'); return; }
  const def = [5, 10, 15, 25].includes(m.minutes) ? m.minutes : 10;
  openSheet(`<h1>Bloco de foco</h1><p class="muted small">Escolha uma tarefa e um bloco curto. Cada bloco concluído vale ${m.xp} XP de Foco (até 4 por dia).</p>
    ${(() => { const lf = E.lastFocus(state, m.id); return lf?.detail?.nextStep ? `<button class="chip on mt" data-act="f-continue" data-task="${esc(lf.detail.task)}">${ic('play', 'sm')} Continuar de onde parei: ${esc(lf.detail.task)} — ${esc(lf.detail.nextStep)}</button>` : ''; })()}
    <label class="field"><span>Tarefa</span><input class="input" id="f-task" maxlength="80" placeholder="Ex.: responder a proposta" value="${esc(E.lastFocus(state, m.id)?.detail?.task || state.settings.lastTask || '')}"></label>
    <div class="field"><span>Duração</span>${chipsHTML('f-min', [5, 10, 15, 25], def, (v) => `${v} min`)}</div>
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
    <div class="field"><span>Em quais dias? (opcional — senão o Crônica distribui)</span>${chipsHTML('md-days', WEEK, cfg.days || [], (d) => WD_SHORT[d], 'day')}</div>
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
      <div class="sub"><span>${kindLabel(m)}</span>${xpChips(m)}</div></button></div>`;
  let html = `<div class="chips">${[['active', 'Ativas'], ['paused', 'Pausadas'], ['archived', 'Arquivadas']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-act="mfilter" data-v="${k}">${l} · ${state.missions.filter((m) => m.status === k).length}</button>`).join('')}</div>`;
  html += `<div class="btn-row mt"><button class="btn" data-act="new-mission">${ic('plus')} Nova</button><button class="btn ghost" data-act="catalog">${ic('book')} Sugestões</button></div>`;
  for (const [title, ms] of groups) if (ms.length) html += `<div class="section-title"><h2>${title}</h2></div><section class="card list">${ms.map(row).join('')}</section>`;
  if (!list.length) html += `<p class="muted center mt">Nada por aqui.</p>`;
  if (f === 'active') {
    html += `<div class="section-title"><h2>Quest</h2></div>${questCard()}`;
    if (state.challenges?.[weekStart(today())]) html += challengeCard(today(), true);
    else {
      const sug = E.suggestChallenge(state, today());
      if (sug) html += `<div class="section-title"><h2>Capítulo da semana</h2></div><section class="card ornate"><div class="row">${ic(E.CHALLENGE_TYPES[sug.type].icon, 'lg')}<div class="grow"><h3>${E.CHALLENGE_TYPES[sug.type].name}</h3><p class="small">${esc(E.challengeText(state, sug))}</p><p class="small gold">+${E.CHALLENGE_XP} XP divididos pelos atributos das duas ações</p></div></div>
        <div class="btn-row mt"><button class="btn small" data-act="ch-accept" data-c='${esc(JSON.stringify(sug))}'>Aceitar</button><button class="btn small ghost" data-act="ch-edit">Escolher outro</button></div></section>`;
    }
  }
  return html;
}

function activityOptions(sel) {
  const groups = [['Exercício', E.EXERCISES], ['Mente', ['meditacao', 'leitura', 'estudo', 'idioma', 'capacitacao']],
    ['Trabalho', ['carreira', 'projeto', 'rapidas', 'comunicacao', 'contatos', 'organizacao', 'financas', 'tarefa']],
    ['Hábitos', ['hidratacao', 'alimentacao', 'fruta', 'proteina', 'sono', 'cafeina', 'luz']]];
  const listed = new Set(groups.flatMap(([, ks]) => ks));
  if (sel && !listed.has(sel) && E.ACTIVITIES[sel]) groups.push(['Atual', [sel]]); // nunca cai no primeiro da lista por engano
  return `${sel ? '' : '<option value="">Escolha o tipo…</option>'}${groups.map(([g, ks]) => `<optgroup label="${g}">${ks.map((k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${E.ACTIVITIES[k].name}</option>`).join('')}</optgroup>`).join('')}`;
}

function missionEditor(id) {
  const m = id ? E.findMission(state, id) : null;
  const d = m || { name: '', kind: 'scheduled', days: [0, 1, 2, 3, 4, 5, 6], period: 'qualquer', activity: null, minutes: 30, triggers: null, goal: null, criterion: '', time: null, date: null };
  const water = d.goal?.unit === 'ml';
  const goalOpts = water ? [1500, 2000, 2500, 3000, 3500] : [1, 2, 3, 4, 5, 6];
  const goalSel = water ? d.goal.target : d.goal?.target || 1;
  const locked = m && (m.impulse || m.focusTimer || m.quit);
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
    <div class="field" data-kinds="scheduled"><span>${water ? 'Meta de água por dia' : 'Quantas vezes por dia'}</span>${chipsHTML('ed-goal', goalOpts, goalSel, (v) => (water ? E.fmtAmount(v, 'ml') : v === 1 ? '1 (marcar)' : `${v}× (contador)`))}</div>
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
    pickOne($('#ed-kind', sh), sync); pickOne($('#ed-per', sh)); pickOne($('#ed-min', sh), sync); pickOne($('#ed-goal', sh)); pickMany($('#ed-days', sh));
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
  if (old && (old.impulse || old.focusTimer || old.quit)) {
    Object.assign(E.findMission(next, id), { name, criterion: crit, edited: true });
    closeSheet(); commit(next); toastText('Missão atualizada.'); return;
  }
  const activity = $('#ed-act', sh).value || null;
  if (!activity && !old) { A.shake($('#ed-act', sh)); toastText('Escolha o tipo de atividade.'); return; }
  const kind = picked($('#ed-kind', sh)) || 'scheduled';
  const days = pickedAll($('#ed-days', sh)).map(Number);
  if (kind === 'scheduled' && !days.length) { A.shake($('#ed-days', sh)); toastText('Escolha ao menos um dia.'); return; }
  const triggers = $('#ed-trig', sh).value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 6);
  const gsel = Number(picked($('#ed-goal', sh)) || 1);
  const goal = kind !== 'scheduled' ? null : old?.goal?.unit === 'ml' ? { ...old.goal, target: gsel } : gsel > 1 ? { target: gsel, step: 1, unit: 'x' } : null;
  const fields = {
    name, kind, activity, criterion: crit, days: days.length ? days : [0, 1, 2, 3, 4, 5, 6],
    minutes: activity && E.isTimed(activity) ? Number(picked($('#ed-min', sh))) : 0,
    period: picked($('#ed-per', sh)) || 'qualquer', time: $('#ed-time', sh).value || null, date: $('#ed-date', sh).value || null,
    goal,
    triggers: kind === 'habit' && triggers.length ? triggers : null,
    edited: true,
  };
  // Mudou o horário: vale para todos os dias (a hora da folga gerada pelo plano sai).
  if (old && fields.time !== (old.time || null)) { fields.offTime = null; fields.weekendTime = null; if (!fields.time) fields.anchor = null; }
  // Nomes com número acompanham a edição ("Desacelere às 22:30", "Beba 2 L de água").
  if (old?.template === 'sono' && fields.time && /^Desacelere às \d\d:\d\d$/.test(name)) fields.name = `Desacelere às ${fields.time}`;
  if (old?.template === 'agua' && goal && /^Beba .+ de água$/.test(name)) fields.name = `Beba ${E.fmtAmount(goal.target, 'ml')} de água`;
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
  let html = '<h1>Sugestões</h1><p class="muted small">Escolha uma ação para colocar no seu dia.</p>';
  const back = [];
  for (const [t, cs] of Object.entries(E.trailCatalog(state))) {
    back.push(...cs.filter((x) => x.declined));
    const list = cs.filter((x) => !x.declined);
    if (!list.length) continue;
    html += `<div class="section-title"><h2>${E.TRAILS[t].label}</h2></div>`;
    html += list.map(({ card: c }) => `<div class="mission"><span class="ico">${ic(E.ACTIVITIES[c.activity]?.icon || E.TRAILS[t].icon)}</span><div class="body"><div class="name">${esc(c.name)}</div><div class="sub">${esc(c.criterion)}</div></div>
      <button class="seal" data-act="cat-card" data-c="${c.id}" aria-label="Adicionar ${esc(c.name)}">${ic('plus')}</button></div>`).join('');
  }
  for (const a of E.AREA_KEYS) {
    if (a === 'treino') continue;
    const items = cat[a].map((f) => f()).filter((x) => !have.has(x.template));
    if (!items.length) continue;
    html += `<div class="section-title"><h2>${E.AREAS[a].label}</h2></div>`;
    html += items.map((x) => `<div class="mission"><span class="ico">${ic(E.ACTIVITIES[x.activity]?.icon || 'shield')}</span><div class="body"><div class="name">${esc(x.name)}</div><div class="sub">${esc(x.criterion)}</div></div>
      <button class="seal" data-act="cat-add" data-area="${a}" data-t="${x.template}" aria-label="Adicionar ${esc(x.name)}">${ic('plus')}</button></div>`).join('');
  }
  if (back.length) html += `<div class="section-title"><h2>Que você tirou</h2></div>${back.map(({ card: c }) => `<div class="mission"><span class="ico">${ic(E.TRAILS[c.trail].icon)}</span><div class="body"><div class="name">${esc(c.name)}</div><div class="sub">Não cabia na sua realidade. Mudou? Traga de volta.</div></div>
    <button class="seal" data-act="cat-card" data-c="${c.id}" aria-label="Trazer de volta ${esc(c.name)}">${ic('undo')}</button></div>`).join('')}`;
  html += `<div class="section-title"><h2>Atividade física</h2></div><button class="btn block ghost" data-act="modality">${ic('plus')} Adicionar luta, yoga, corrida…</button>`;
  const off = E.TRACKABLE.filter((k) => !p.track[k]);
  if (off.length) html += `<div class="section-title"><h2>Vontades</h2></div>${off.map((k) => `<div class="mission"><span class="ico">${ic(E.IMPULSES[k].icon)}</span><div class="body"><div class="name">${E.IMPULSES[k].want}</div><div class="sub">${E.IMPULSES[k].sensitive ? 'Privado · ' : ''}${E.IMPULSES[k].swaps.length} trocas sugeridas</div></div>
    <button class="seal" data-act="track" data-k="${k}" data-on="1" data-close="1" aria-label="Acompanhar">${ic('plus')}</button></div>`).join('')}`;
  openSheet(html);
}

function addFromCatalog(area, template) {
  const x = E.catalog(E.normProfile(state.profile))[area].map((f) => f()).find((i) => i.template === template);
  if (!x) return;
  const next = clone(state);
  const id = `tpl-${template}`;
  const old = E.findMission(next, id);
  if (old) { old.status = 'active'; old.edited = true; } // escolhida por você: refazer o plano não tira
  else next.missions.push(...E.scheduleMissions(next.profile, [E.makeMission({ ...x, id, score: E.areaScore(state.profile || {}, area), createdDay: today(), edited: true })]));
  if (next.profile?.declined) next.profile = { ...next.profile, declined: next.profile.declined.filter((k) => k !== template) };
  closeSheet(); commit(next);
  toastText(`“${x.name}” adicionada.`);
}

// Muda quando a pessoa costuma beber/fumar e reencaixa as missões dessas áreas.
function setWhen(k, fn) {
  const p = E.normProfile(state.profile);
  const w = fn(p.when?.[k] || {});
  const when = { ...(p.when || {}) };
  if (w.mode) when[k] = w; else delete when[k];
  const np = { ...state.profile, when };
  commit(E.applyPlan(state, E.generatePlan(np, today()), np));
  if ($('#settings-open')) settingsSheet();
  else if ($('#ob-open')) obstaclesSheet();
  if (k === 'alcool' && w.mode === 'diario') handlers['alcohol-care']();
}

function setTracking(key, on) {
  const next = clone(state);
  next.profile = { ...E.normProfile(next.profile), onboarded: state.profile?.onboarded ?? true };
  next.profile.track = { ...next.profile.track, [key]: on };
  const m = E.findMission(next, `tpl-resist-${key}`);
  if (on) { if (m) m.status = 'active'; else next.missions.push(E.impulseMission(key, next.profile, today())); }
  else if (m) m.status = 'archived';
  // Com o objetivo "parar", o hábito também tem o item diário "Um dia sem…".
  const q = E.findMission(next, `tpl-limpo-${key}`);
  if (on && E.goalsOf(next.profile).includes('parar')) { if (q) q.status = 'active'; else next.missions.push(...E.scheduleMissions(next.profile, [E.quitMission(key, next.profile, today())])); }
  else if (!on && q) q.status = 'archived';
  commit(next);
}

function challengeSheet(ws = weekStart(today())) {
  const cur = state.challenges?.[ws] || E.suggestChallenge(state, ws > today() ? ws : today()) || {};
  const ms = state.missions.filter((m) => m.status === 'active' && m.kind !== 'once' && !m.impulse && !m.quit);
  if (ms.length < 2) { toastText('São necessárias ao menos duas missões ativas para um capítulo da semana.'); return; }
  const opt = (sel) => ms.map((m) => `<option value="${m.id}" ${m.id === sel ? 'selected' : ''}>${esc(pubName(m))}</option>`).join('');
  openSheet(`<h1>${ws > today() ? 'Capítulo da próxima semana' : 'Capítulo da semana'}</h1><p class="muted small">Combine duas ações suas. Conta o que você já registra — sem registro duplo.</p>
    <div class="field"><span>Tipo</span><div class="opt-list" id="ch-type">${Object.entries(E.CHALLENGE_TYPES).map(([k, t]) => `<button class="opt ${cur.type === k ? 'on' : ''}" data-pick="${k}">${ic(t.icon)}<span><b>${t.name}</b><br><span class="small muted">${t.hint}</span></span></button>`).join('')}</div></div>
    <label class="field"><span>Ação A</span><select class="input" id="ch-a">${opt(cur.a || ms[0].id)}</select></label>
    <label class="field"><span>Ação B</span><select class="input" id="ch-b">${opt(cur.b || ms[1].id)}</select></label>
    <div class="field"><span>Meta</span>${chipsHTML('ch-n', [1, 2, 3, 4, 5], cur.n || 3, (n) => `${n}×`)}</div>
    <p class="preview">Recompensa: +${E.CHALLENGE_XP} XP, divididos pelos atributos das duas ações.</p>
    <button class="btn block mt" data-act="ch-save" data-ws="${ws}">${ic('check')} Abrir capítulo</button>
    ${state.challenges?.[ws] ? `<button class="btn block quiet mt" data-act="ch-remove" data-ws="${ws}">Remover capítulo</button>` : ''}`, (sh) => { pickOne($('#ch-type', sh)); pickOne($('#ch-n', sh)); });
}

// ------------------------------------------------------------------ Ficha

const FRAME_LOOK = {
  bronze: { rim: '#6e4520', notch: '#a8743a', inner: '#c9a24a', bg: '#0d1510' },
  aco: { rim: '#5d666b', notch: '#b9c4ca', inner: '#d6dde1', bg: '#0e1314' },
  esmeralda: { rim: '#1f5a3a', notch: '#4fbf83', inner: '#7fe0a8', bg: '#08140d' },
  ouro: { rim: '#a8743a', notch: '#ecd18c', inner: '#f6e2a6', bg: '#140f07' },
  runico: { rim: '#2c4a6e', notch: '#7fb2e6', inner: '#a9cff5', bg: '#0a0f16', runes: true },
  chama: { rim: '#7a2a12', notch: '#f08a3c', inner: '#ffc070', bg: '#150906' },
  estelar: { rim: '#3b2a6e', notch: '#b9a6f5', inner: '#e6dcff', bg: '#0c0a18', stars: true },
  lendario: { rim: '#c9a24a', notch: '#fff1c2', inner: '#fff1c2', bg: '#120d05', runes: true, stars: true },
};
function medalSVG(pct, frame = 'bronze') {
  const L = FRAME_LOOK[frame] || FRAME_LOOK.bronze;
  const c = 2 * Math.PI * 56;
  const glyphs = ['M-3 -4 L0 4 L3 -4', 'M-3 4 L0 -4 L3 4 M-1.5 0 H1.5', 'M0 -4 V4 M0 -1 L3 -4', 'M-3 -3 L3 3 M3 -3 L-3 3'];
  const notches = Array.from({ length: 24 }, (_, i) => (L.runes && i % 2
    ? `<path transform="rotate(${i * 15} 66 66) translate(66 5.5)" d="${glyphs[i % 4]}" stroke="${L.notch}" stroke-width="1.1" fill="none"/>`
    : `<path transform="rotate(${i * 15} 66 66)" d="M66 2.5 V8" stroke="${L.notch}" stroke-width="${i % 6 === 0 ? 3 : 1.4}"/>`)).join('');
  const stars = L.stars ? Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${i * 45 + 22.5} 66 66)" d="M66 17 l1.4 3 3 1.4 -3 1.4 -1.4 3 -1.4 -3 -3 -1.4 3 -1.4z" fill="${L.inner}" opacity=".85"/>`).join('') : '';
  return `<svg viewBox="0 0 132 132" aria-hidden="true">
    <circle cx="66" cy="66" r="62" fill="${L.bg}" stroke="${L.rim}" stroke-width="2.5"/>${notches}
    <circle cx="66" cy="66" r="56" fill="none" stroke="#1a2a20" stroke-width="7"/>
    <circle class="medal-arc" cx="66" cy="66" r="56" fill="none" stroke="url(#g-gold)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - pct)).toFixed(1)}" style="--c:${c.toFixed(1)}" transform="rotate(-90 66 66)"/>
    <circle cx="66" cy="66" r="47" fill="${L.rim}" fill-opacity=".22" stroke="${L.inner}" stroke-width="1"/>${stars}
    <path d="M66 22 l4 7 -4 7 -4 -7z M66 96 l4 7 -4 7 -4 -7z M22 66 l7 -4 7 4 -7 4z M96 66 l7 -4 7 4 -7 4z" fill="${L.inner}"/>
  </svg>`;
}

function looksSheet() {
  const fr = frameOf(), em = emblemOf().id;
  const item = (kind, x, on, art) => {
    const ok = E.markEarned(state, kind, x.id);
    return `<button class="look ${on ? 'on' : ''}" data-act="look" data-k="${kind}" data-v="${x.id}" ${ok ? '' : 'disabled'} aria-pressed="${on}">
      <span class="look-art">${art}</span><b>${x.name}</b><span class="tiny ${ok ? 'gold' : 'muted'}">${ok ? (on ? 'Em uso' : 'Conquistado') : `🔒 ${E.reqText(x.req)}`}</span></button>`;
  };
  openSheet(`<h1>Aparência</h1><p class="muted small">Molduras e emblemas são conquistados subindo de nível e completando quests. Uma vez conquistados, ficam seus.</p>
    <div class="field"><span>Moldura do nível</span><div class="look-grid">${E.FRAMES.map((f) => item('frame', f, f.id === fr, `<span class="mini-medal fr-${f.id}">${medalSVG(0.7, f.id)}</span>`)).join('')}</div></div>
    <div class="field"><span>Emblema</span><div class="look-grid">${E.EMBLEMS.map((x) => item('emblem', x, x.id === em, `<span class="mini-emb">${ic(x.icon, 'lg')}</span>`)).join('')}</div></div>`);
}

// Domínio do hábito: o que você aprendeu a fazer na vida real.
function dominioHTML() {
  const ms = state.missions.filter((m) => m.status === 'active' && m.kind === 'scheduled' && !m.impulse && !m.quit)
    .map((m) => ({ m, x: E.mastery(state, m, today()) })).sort((a, b) => b.x.stage - a.x.stage || (b.m.score || 0) - (a.m.score || 0));
  if (!ms.length) return '';
  return `<div class="section-title"><h2>Domínio dos hábitos</h2></div><p class="tiny muted sec-hint">Descobrir → Repetir → Adaptar → Manter. Você aceita cada passo.</p>
    <section class="card list">${ms.map(({ m, x }) => `<button class="dom-row" data-act="mission-menu" data-id="${m.id}"><span class="ico">${ic(m.icon)}</span><span class="grow left"><span class="name">${esc(pubName(m))}</span><span class="stage-mini">${E.STAGES.map((_, i) => `<i class="${i <= x.stage ? 'on' : ''}"></i>`).join('')}<b>${E.STAGES[x.stage].name}</b>${x.ready ? '<em>pronto para evoluir</em>' : ''}</span></span>${ic('right', 'sm')}</button>`).join('')}</section>`;
}

function grimoireHTML() {
  const g = E.grimoire(state);
  return `<div class="section-title"><h2>Grimório</h2></div>
    <section class="card list grimoire">${g.length ? g.slice(0, ui.grimAll ? 99 : 6).map((e) => `<button class="grim-row" data-act="grim" data-id="${esc(e.id)}"><span class="ico">${ic(e.icon || 'book')}</span>
      <span class="grow left"><span class="name">${esc(hiddenGrim(e) ? 'Estratégia de disciplina' : e.title)}</span><span class="tiny muted">${e.day ? fmtDayShort(e.day) + ' · ' : ''}${plural(e.logs.length, 'ação', 'ações')}</span></span>${ic('right', 'sm')}</button>`).join('')
      : '<p class="muted small">Selos, etapas de domínio e estratégias favoritas viram páginas aqui — com as ações que as originaram e o que você aprendeu.</p>'}
    ${g.length > 6 && !ui.grimAll ? `<button class="link small" data-act="grim-all">Ver as ${g.length} páginas</button>` : ''}</section>`;
}

const hiddenGrim = (e) => e.sensitive && state.settings.hideSensitive && !ui.revealSensitive;
function grimSheet(id) {
  const e = E.grimoire(state).find((x) => x.id === id);
  if (!e) return;
  const byId = new Map(state.logs.map((l) => [l.id, l]));
  const logs = e.logs.map((x) => byId.get(x)).filter(Boolean).slice(-12).reverse();
  openSheet(`<div class="row"><span class="seal">${ic(e.icon || 'book')}</span><div class="grow"><div class="kicker">Grimório${e.day ? ` · ${fmtDayShort(e.day)}` : ''}</div><h1>${esc(hiddenGrim(e) ? 'Estratégia de disciplina' : e.title)}</h1></div></div>
    <div class="section-title"><h2>O que você aprendeu</h2></div>${hiddenGrim(e) ? '<p class="small muted">Detalhes ocultos (Ajustes › Ocultar cigarro e álcool).</p>' : e.learned.map((t) => `<p class="small">${esc(t)}</p>`).join('')}
    <label class="field"><span>Sua anotação</span><textarea class="input" id="grim-note" maxlength="280" rows="2" placeholder="O que vale lembrar daqui a algumas semanas?">${esc(state.notes?.[e.id] || '')}</textarea></label>
    <button class="btn small ghost" data-act="grim-save" data-id="${esc(e.id)}">${ic('feather', 'sm')} Guardar anotação</button>
    ${e.kind === 'modelo' ? `<div class="btn-row mt">${e.family === 'treino' ? `<button class="btn small" data-act="tpl-use" data-tpl="${e.template}">${ic('play', 'sm')} Usar este modelo</button>` : ''}<button class="btn small quiet" data-act="tpl-del" data-tpl="${e.template}">Apagar</button></div>` : ''}
    ${logs.length ? `<div class="section-title"><h2>Ações que a originaram</h2></div>${logs.map((l) => `<div class="log"><span class="t">${fmtDayShort(l.day)}</span><span class="grow">${esc(isHiddenLog(l) ? 'Escolha de disciplina' : l.name)}${l.meta?.note && !isHiddenLog(l) ? `<span class="small muted"> · ${esc(l.meta.note)}</span>` : ''}</span><span class="xp">${l.xp > 0 ? '+' + l.xp : l.xp || ''}</span></div>`).join('')}` : ''}`);
}

// Patente, quest, selos e marcos.
function fichaProgress(level) {
  const ti = state.tier || 0, T = E.tierOf(state), N = E.TIERS[ti + 1];
  let h = `<div class="section-title"><h2>Patente</h2></div><section class="card ornate">
    <div class="tier-track">${E.TIERS.map((x, i) => `<span class="${i <= ti ? 'on' : ''} ${i === ti ? 'cur' : ''}"><b>${x.name}</b><i>Nv ${x.min}</i></span>`).join('')}</div>
    <p class="small mt">Quest diária zerada vale <b class="gold">+${T.dayXP} XP</b>. Patente mede sua participação no jogo, não sua saúde.</p>
    ${N ? `<p class="small muted mt-s">Nível ${N.min}: patente ${N.name} — bônus de +${N.dayXP} XP e novos visuais.${level < N.min ? ` Faltam ${N.min - level} níveis.` : ''} As missões só evoluem quando você aceita.</p>` : '<p class="small gold mt-s">Patente máxima.</p>'}</section>`;
  const q = state.quest;
  const seals = [...(state.seals || [])].sort((a, b) => b.days - a.days || (a.day < b.day ? 1 : -1));
  h += `<div class="section-title"><h2>Quests e selos</h2></div><section class="card">`;
  if (q?.status === 'active') { const n = E.questProgress(state, q, today()); h += `<button class="stat-line link-row" data-act="quest-menu"><span>${ic('flame', 'sm')} Quest de ${q.days} dias</span><b class="gold">${n}/${q.days}</b></button>`; }

  h += `<div class="seals mt">${E.QUEST_LENGTHS.map((n) => { const c = seals.filter((x) => x.days === n).length; const last = seals.find((x) => x.days === n); return last ? `<button class="seal-badge on" data-act="grim" data-id="${esc(last.id)}" aria-label="Selo de ${n} dias no Grimório"><b>${n}</b><i>dias</i>${c > 1 ? `<em>×${c}</em>` : ''}</button>` : `<span class="seal-badge"><b>${n}</b><i>dias</i></span>`; }).join('')}</div>
    <p class="tiny muted mt-s">${seals.length ? `${plural(seals.length, 'selo conquistado', 'selos conquistados')}.` : 'Complete uma quest para ganhar o primeiro selo.'}</p></section>`;
  const col = E.relics(state);
  const owned = Object.keys(col).length;
  h += `<div class="section-title"><h2>Relíquias · ${owned}/${E.RELICS.length}</h2></div><section class="card">
    <div class="relics">${E.RELICS.map((x) => col[x.id] ? `<button class="relic r-${x.r}" data-act="relic" data-k="${x.id}" aria-label="${esc(x.name)}">${ic(x.icon)}<span class="nm">${esc(x.name)}</span>${col[x.id].count > 1 ? `<b class="n">×${col[x.id].count}</b>` : ''}</button>` : `<span class="relic locked" aria-label="Relíquia ainda não encontrada">${ic('star')}<span class="nm">?</span></span>`).join('')}</div>
    <p class="tiny muted mt-s">${owned ? 'Cada quest diária zerada abre um baú. Relíquias são coleção: não valem XP.' : 'Zere a quest diária para abrir o primeiro baú. Relíquias são coleção: não valem XP.'}</p></section>`;
  const ms = E.milestones(state);
  h += `<div class="section-title"><h2>Marcos · ${ms.filter((x) => x.done).length}/${ms.length}</h2></div><div class="card marcos">${ms.map((x) => `<button class="marco ${x.done ? 'on' : ''}" data-act="marco" data-k="${x.key}" aria-label="${esc(x.name)}${x.done ? ', conquistado' : ', bloqueado'}">
    <span class="look-art">${x.kind === 'emblem' ? `<span class="mini-emb">${ic(x.icon)}</span>` : `<span class="mini-medal fr-${x.id}">${medalSVG(0.7, x.id)}</span>`}</span>
    <b>${x.name}</b><span class="tiny ${x.done ? 'gold' : 'muted'}">${x.done ? 'Conquistado' : `🔒 ${E.reqText(x.req)}`}</span></button>`).join('')}
    <button class="btn small ghost marcos-cta" data-act="looks">${ic('shield', 'sm')} Mudar aparência</button></div>`;
  return h;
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
  let html = `<section class="card ornate hero">
    <div class="medal fr-${frameOf()}">${medalSVG(li.pct, frameOf())}<div class="num">${li.level}</div>${emblemOf().id !== 'cronica' ? `<span class="emb">${ic(emblemOf().icon, 'sm')}</span>` : ''}</div>
    <div class="tiny muted">Nível geral · sua jornada inteira</div><div class="name">${esc(p.name || 'Aventureiro')}</div><div class="rank">${E.titleFor(li.level)} · patente ${E.tierOf(state).name}</div>
    <div class="bar thick grow-in"><i style="width:${li.pct * 100}%"></i></div>
    <div class="row small mt-s"><span class="grow left">${t.total} XP no total</span><span class="gold">${li.into}/100 · faltam ${li.remaining}</span></div>
  </section>
  <div class="section-title"><h2>Atributos</h2></div><p class="tiny muted sec-hint">100 XP por nível. Toque em um para ver as escolhas que o fizeram subir.</p><div class="attrs">${E.CORE_ATTRS.map(card).join('')}</div>`;
  html += dominioHTML() + grimoireHTML() + fichaProgress(li.level);
  if (legacy.length) html += `<div class="section-title"><h2>Herdados da Trilha</h2></div><div class="attrs">${legacy.map(card).join('')}</div>`;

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
    ${contrib.length ? `<div class="section-title"><h2>Recentes</h2></div>${contrib.slice(0, 12).map(({ x, v }) => `<div class="log"><span class="t">${fmtDayShort(x.day)}</span><span class="grow">${esc(isHiddenLog(x) ? 'Escolha de disciplina' : x.name)}</span><span class="xp ${v < 0 ? 'neg' : ''}">${v > 0 ? '+' : ''}${v}</span></div>`).join('')}` : ''}`);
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
    ${ws === weekStart(d) && E.patterns(state, d).length ? `<div class="patterns"><div class="kicker">Padrões das últimas 4 semanas</div>${E.patterns(state, d).map((t) => `<p class="small">${esc(t)}</p>`).join('')}<p class="tiny muted">Observações dos seus registros, não explicações.</p></div>` : ''}
    <hr class="divider">
    <div class="row small"><span class="grow">${plural(sum.count, 'registro')}</span><b class="gold">${sum.xp} XP</b></div>
    ${Object.entries(sum.xpBy).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([a, v]) => `<div class="row small mt-s">${gl(a, 'sm')}<span class="w96">${esc(E.attrName(a, state))}</span><div class="bar thin grow grow-in"><i style="width:${(v / maxXP) * 100}%"></i></div><span class="gold w44">${v}</span></div>`).join('')}
  </section>`;
  if (state.settings.hideSensitive) html += `<button class="btn small quiet mt" data-act="reveal">${ic(ui.revealSensitive ? 'eye-off' : 'eye', 'sm')} ${ui.revealSensitive ? 'Ocultar privados' : 'Mostrar privados'}</button>`;

  html += journalHTML();
  for (let i = 6; i >= 0; i--) {
    const day = addDays(ws, i);
    if (day > d) continue;
    const ag = day === d ? [] : E.dayChecklist(state, day, d); // hoje já está na tela Hoje; aqui só os registros
    const logs = state.logs.filter((l) => l.day === day).sort((a, b) => b.ts - a.ts);
    if (day === d && !logs.length) continue;
    const label = day === d ? 'Hoje' : day === addDays(d, -1) ? 'Ontem' : fmtDayLong(day);
    if (!ag.length && !logs.length) { html += `<div class="day-h"><span>${label}</span><span class="tiny muted">sem missão</span></div>`; continue; }
    const nDone = ag.filter((it) => it.status === 'concluida' || it.status === 'menor').length;
    const fullDay = (ag.length > 0 || day === d) && E.isDayComplete(state, day, today());
    html += `<div class="day-h"><span>${label}</span>${day === d && fullDay ? '<span class="st concluida">Zerada</span>' : ''}${ag.length ? `<span class="${fullDay ? 'st concluida' : 'tiny muted'}">${fullDay ? 'Zerada' : E.dayHasInfo(state, day) ? `${nDone}/${ag.length}` : 'sem registro'}</span>` : ''}</div><section class="card compact">`;
    if (ag.length) html += `<div class="hist-check">${ag.map((it) => {
      const ok = it.status === 'concluida' || it.status === 'menor';
      const gp = it.m.goal ? E.goalProgress(state, it.m, day) : null;
      const mark = ok ? 'ok' : it.status === 'perdida' || it.status === 'recaida' ? 'miss' : it.status === 'reagendada' ? 'moved' : 'todo';
      const cl = ok ? E.completionOf(state, it.m.id, day) : null;
      return `<${cl ? `button data-act="log-open" data-id="${esc(cl.id)}"` : 'div'} class="hc ${mark}"><span class="hc-box">${ok ? ic('check', 'sm') : mark === 'miss' ? ic('x', 'sm') : mark === 'moved' ? ic('right', 'sm') : ''}</span><span class="grow">${esc(it.m.name)}${gp && !ok && gp.value ? ` <span class="small muted">${E.fmtAmount(gp.value, gp.unit)}/${E.fmtAmount(gp.target, gp.unit)}</span>` : ''}</span></${cl ? 'button' : 'div'}>`;
    }).join('')}</div>`;
    // Itens do checklist já aparecem acima; contadores (copos) não poluem a lista.
    const extraLogs = logs.filter((l) => l.type !== 'progress' && l.type !== 'day' && !ag.some((it) => it.m.id === l.missionId && (l.type === 'complete' || l.type === 'focus')));
    if (extraLogs.length && ag.length) html += `<div class="kicker mt">Registros</div>`;
    html += extraLogs.map((l) => `<div class="log"><span class="t">${fmtTime(l.ts)}</span><span class="grow ${['day', 'challenge', 'quest', 'penalty', 'chain', 'comeback'].includes(l.type) ? '' : 'tap'}" ${['day', 'challenge', 'quest', 'penalty', 'swap', 'chain', 'comeback'].includes(l.type) ? '' : `data-act="log-open" data-id="${esc(l.id)}" role="button" tabindex="0"`}>${esc(isHiddenLog(l) ? 'Escolha de disciplina' : l.name)}${l.trigger ? `<span class="small muted"> · ${esc(l.trigger)}</span>` : ''}${l.minutes && l.type !== 'focus' ? `<span class="small muted"> · ${l.minutes} min</span>` : ''}${l.intensity ? ` <span class="tag">${E.INTENSITY[l.intensity].label.toLowerCase()}</span>` : ''}${l.type === 'small' ? ' <span class="tag">menor</span>' : ''}${l.bonus ? ' <span class="tag">extra</span>' : ''}</span>
      <span class="xp ${l.xp > 0 ? '' : l.xp < 0 ? 'neg' : 'zero'}">${l.xp > 0 ? `+${l.xp}` : l.xp}</span>
      ${l.type === 'swap' || !E.canUndo(l, today()) ? '' : `<button class="icon-btn sm" data-act="undo-log" data-id="${esc(l.id)}" aria-label="Desfazer">${ic('undo', 'sm')}</button>`}</div>`).join('');
    html += '</section>';
  }
  return html;
}

// ------------------------------------------------------------------ Ajustes, backup e migração

function isStandalone() {
  return !!window.CronicaAndroid || window.navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
}
const isAndroid = () => /Android/i.test(navigator.userAgent);
// Como instalar, conforme o aparelho.
const installHow = () => (isAndroid() ? 'no Chrome, toque em ⋮ → <b>Instalar app</b> (ou baixe o APK nos Ajustes)' : 'no Safari, Compartilhar → <b>Adicionar à Tela de Início</b>');

// ------------------------------------------------------------------ lembretes
// Android (APK): o Crônica manda ao aparelho os lembretes dos próximos 7 dias, e ele toca sozinho,
// mesmo fechado. Cada mudança (marcar feito, mudar o plano) reenvia; o que já foi feito não toca.
// iPhone e navegador: os mesmos lembretes vão para o Calendário, que avisa com tudo fechado.
const nativeReminders = () => typeof window.CronicaAndroid?.setReminders === 'function';
const notifState = () => { try { return window.CronicaAndroid.notificationState(); } catch { return 'ok'; } };
function syncReminders(force) {
  if (S.isDemo()) return;
  if (!nativeReminders()) { pushSync(); return; }
  clearTimeout(syncReminders.t);
  syncReminders.t = setTimeout(() => {
    const json = JSON.stringify(E.reminderPlan(state, Date.now(), 7));
    if (!force && json === syncReminders.last && Date.now() - (syncReminders.at || 0) < 3600e3) return;
    try { window.CronicaAndroid.setReminders(json); syncReminders.last = json; syncReminders.at = Date.now(); } catch {}
  }, force ? 0 : 800);
}
// iPhone: lembretes pelo app gratuito ntfy. O Crônica agenda no ntfy as próximas 24 h (o ntfy entrega
// na hora, mesmo com tudo fechado). Canal e lista do que já foi enviado ficam só neste aparelho.
const NTFY = 'https://ntfy.sh';
const APPSTORE_NTFY = 'https://apps.apple.com/app/ntfy/id1625396347';
const pushGet = () => { try { return JSON.parse(localStorage.getItem('cronica-ntfy') || '{}'); } catch { return {}; } };
const pushSet = (v) => { try { localStorage.setItem('cronica-ntfy', JSON.stringify(v)); } catch {} };
function newTopic() {
  const a = new Uint8Array(15); crypto.getRandomValues(a);
  return 'cronica-' + [...a].map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
}
async function pushSend(body) {
  const res = await fetch(NTFY + '/', { method: 'POST', body: JSON.stringify(body) });
  if (!res.ok) throw new Error('ntfy ' + res.status);
}
function pushSync() {
  const loc = pushGet();
  if (!loc.on || !loc.topic || !E.reminderSettings(state).on || navigator.onLine === false || pushSync.busy) return;
  clearTimeout(pushSync.t);
  pushSync.t = setTimeout(async () => {
    pushSync.busy = true;
    try {
      const cfg = E.reminderSettings(state);
      const { send, keep } = E.pushBatch(E.reminderPlan(state, Date.now(), 2), loc.sent || {}, Date.now(), { topic: loc.topic, names: cfg.names !== false, url: location.href.split('#')[0].split('?')[0] });
      for (const x of send) { await pushSend(x.body); keep[x.id] = x.at; pushSet({ ...pushGet(), sent: keep }); }
      pushSet({ ...pushGet(), sent: keep, ok: Date.now() });
    } catch { /* sem rede ou ntfy fora: tenta de novo na próxima abertura */ } finally { pushSync.busy = false; }
  }, 1500);
}
function pushSetupSheet() {
  const loc = pushGet();
  if (!loc.topic) pushSet({ ...loc, topic: newTopic() });
  const topic = pushGet().topic;
  openSheet(`<h1>Notificações no iPhone</h1>
    <p class="small">O iPhone só deixa um site avisar com tudo fechado por meio de um serviço de envio. O Crônica usa o <b>ntfy</b>, gratuito e sem cadastro.</p>
    <p class="small mt"><b class="gold">1.</b> Instale o app <b>ntfy</b>.</p>
    <a class="btn block ghost mt-s" href="${APPSTORE_NTFY}" target="_blank" rel="noopener">${ic('download')} Abrir na App Store</a>
    <p class="small mt"><b class="gold">2.</b> No ntfy, toque em <b>+</b>, cole o canal abaixo e toque em <b>Subscribe</b>. Permita as notificações.</p>
    <div class="row mt-s"><code class="grow small" id="ntfy-topic" style="user-select:all;word-break:break-all">${esc(topic)}</code><button class="btn small ghost" data-act="ntfy-copy">Copiar</button></div>
    <p class="small mt"><b class="gold">3.</b> Mande um teste e veja se chegou.</p>
    <button class="btn block mt-s" data-act="ntfy-test">${ic('clock')} Mandar um teste</button>
    <div id="ntfy-ok" hidden><button class="btn block mt-s" data-act="ntfy-on">${ic('check')} Chegou: ligar os lembretes</button></div>
    <p class="tiny muted mt">Os lembretes passam pelo ntfy.sh com o título da missão e o horário (dá para esconder o nome depois). Cigarro e álcool nunca vão. O canal é um código aleatório: só quem tem o código recebe.</p>`);
}
function copyText(t) {
  (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => toastText('Copiado.'), () => toastText('Toque no código, selecione e copie.'));
}

// resposta do Android depois de pedir permissão
window.cronicaNotificacoes = () => { syncReminders(true); if ($('#settings-open')) settingsSheet(); };

function remindersHTML() {
  const cfg = E.reminderSettings(state);
  const hasWater = state.missions.some((m) => m.status === 'active' && m.goal && E.familyOf(m) === 'agua');
  const what = 'Na hora de cada missão e, se você acompanha água, alguns toques ao longo do dia. Nunca no horário de sono, nunca sobre cigarro ou álcool, e o que você já fez não toca.';
  if (!nativeReminders()) {
    const loc = pushGet();
    const whatPush = 'Na hora de cada missão e, se você acompanha água, alguns toques ao longo do dia. Nunca no horário de sono e nunca sobre cigarro ou álcool.';
    const on = cfg.on && loc.on && loc.topic;
    if (!on) return `<div class="section-title"><h2>Lembretes</h2></div>
      <p class="small muted">${whatPush}</p>
      ${isAndroid() ? '<p class="small mt-s">No Android, o APK do Crônica avisa sozinho, sem instalar mais nada.</p>' : ''}
      <button class="btn block mt" data-act="rem-ics">${ic('clock')} Lembretes no Calendário${isAndroid() ? '' : ' do iPhone'}</button>
      <p class="tiny muted mt-s">Sem instalar nada: o Calendário avisa na hora, mesmo com o Crônica fechado.</p>
      <button class="btn block quiet mt-s" data-act="ntfy-setup">Usar o app ntfy</button>`;
    const next = E.reminderPlan(state, Date.now(), 2)[0];
    const fmtN = (x) => { const d = new Date(x.at); return `${dayKey(d) === today() ? 'hoje' : 'amanhã'}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · ${x.title}`; };
    return `<div class="section-title"><h2>Lembretes</h2></div>
      <div class="toggle"><span>Notificações pelo ntfy<br><span class="tiny muted">${whatPush}</span></span><button class="switch on" data-act="ntfy-off" role="switch" aria-checked="true" aria-label="Notificações pelo ntfy"></button></div>
      <div class="chips mt-s"><button class="chip ${cfg.missions ? 'on' : ''}" data-act="rem-opt" data-k="missions">Missões na hora marcada</button>${hasWater ? `<button class="chip ${cfg.water ? 'on' : ''}" data-act="rem-opt" data-k="water">Água ao longo do dia</button>` : ''}<button class="chip ${cfg.names !== false ? 'on' : ''}" data-act="rem-opt" data-k="names">Mostrar o nome da missão</button></div>
      <p class="tiny muted mt-s">${next ? `Próximo: ${esc(fmtN(next))}` : 'Nenhum lembrete nos próximos dois dias.'}${loc.ok ? '' : ' · ainda não enviado: abra o Crônica com internet'}</p>
      <p class="tiny muted mt-s">O Crônica agenda as próximas 24 h a cada abertura. Um lembrete já agendado toca mesmo se você fizer antes da hora.</p>
      <button class="btn block quiet mt-s" data-act="ntfy-setup">Ver o canal e mandar um teste</button>`;
  }
  const st = cfg.on ? notifState() : 'ok';
  const next = cfg.on && st === 'ok' ? E.reminderPlan(state, Date.now(), 2)[0] : null;
  const fmtNext = (x) => { const d = new Date(x.at); return `${dayKey(d) === today() ? 'hoje' : 'amanhã'}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} · ${x.title}`; };
  return `<div class="section-title"><h2>Lembretes</h2></div>
    <div class="toggle"><span>Lembretes no celular<br><span class="tiny muted">${what}</span></span><button class="switch ${cfg.on ? 'on' : ''}" data-act="rem-on" role="switch" aria-checked="${cfg.on}" aria-label="Lembretes no celular"></button></div>
    ${cfg.on ? `${st === 'blocked' ? `<p class="small mt-s">As notificações do Crônica estão desligadas no Android.</p><button class="btn block ghost mt-s" data-act="rem-android">Ligar nos ajustes do Android</button>` : ''}
      <div class="chips mt-s"><button class="chip ${cfg.missions ? 'on' : ''}" data-act="rem-opt" data-k="missions">Missões na hora marcada</button>${hasWater ? `<button class="chip ${cfg.water ? 'on' : ''}" data-act="rem-opt" data-k="water">Água ao longo do dia</button>` : ''}</div>
      ${st === 'ok' ? `<p class="tiny muted mt-s">${next ? `Próximo: ${esc(fmtNext(next))}` : 'Nenhum lembrete nos próximos dois dias.'}</p>` : ''}` : ''}`;
}
function setReminders(patch) {
  const next = structuredClone(state);
  next.settings = { ...next.settings, reminders: { ...E.reminderSettings(state), ...patch } };
  if (commit(next, { noRender: true })) { syncReminders(true); settingsSheet(); }
}
function remindersToCalendar() {
  const { text, count } = E.reminderICS(state);
  if (!count) { toastText('Nenhuma missão com horário para lembrar.'); return; }
  const file = new File([text], 'cronica-lembretes.ics', { type: 'text/calendar' });
  const url = URL.createObjectURL(file);
  openSheet(`<h1>Lembretes no Calendário</h1>
    <p class="small">${plural(count, 'lembrete semanal', 'lembretes semanais')}, cada um com alerta na hora. O Calendário avisa mesmo com o Crônica fechado.</p>
    <a class="btn block mt" href="${url}">${ic('clock')} Abrir no Calendário</a>
    ${navigator.canShare?.({ files: [file] }) ? `<button class="btn block ghost mt-s" data-act="rem-ics-share">Salvar o arquivo</button>
    <p class="small muted mt">Se “Abrir” não mostrar o Calendário: toque em “Salvar o arquivo”, guarde no app Arquivos e abra o arquivo por lá. Escolha “Adicionar tudo”.</p>` : '<p class="small muted mt">No Calendário, escolha “Adicionar tudo”.</p>'}
    <p class="small muted mt-s">O Calendário não sabe o que você já fez. Se mudar o plano, apague os eventos antigos e adicione de novo.</p>`);
  remindersToCalendar.file = file;
}

function settingsSheet() {
  const p = E.normProfile(state.profile);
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
    ${E.TRACKABLE.map((k) => `<div class="toggle"><span>${ic(E.IMPULSES[k].icon, 'sm')} ${E.IMPULSES[k].label}${E.IMPULSES[k].sensitive ? ' <span class="tag">privado</span>' : ''}</span><button class="switch ${p.track[k] ? 'on' : ''}" data-act="track" data-k="${k}" data-on="${p.track[k] ? 0 : 1}" role="switch" aria-checked="${!!p.track[k]}" aria-label="${E.IMPULSES[k].label}"></button></div>${p.track[k] && E.HABIT_WHEN[k] ? whenHTML(p, k, 'set') : ''}`).join('')}
    <div class="toggle"><span>Ocultar cigarro e álcool nos resumos</span><button class="switch ${state.settings.hideSensitive ? 'on' : ''}" data-act="set" data-k="hideSensitive" role="switch" aria-checked="${!!state.settings.hideSensitive}" aria-label="Ocultar detalhes"></button></div>

    ${decisionsHTML()}
    <div class="section-title"><h2>Perfil e plano</h2></div>
    <button class="btn block ghost" data-act="obstacles">${ic('compass')} O que costuma atrapalhar</button>
    <button class="btn block ghost mt" data-act="redo-onb">${ic('scroll')} Rever respostas e plano</button>

    ${S.isDemo() ? '' : remindersHTML()}

    <div class="section-title"><h2>Animações</h2></div>
    <div class="toggle"><span>Reduzir movimento<br><span class="tiny muted">O ajuste do iPhone é sempre respeitado.</span></span><button class="switch ${state.settings.motion === 'reduce' ? 'on' : ''}" data-act="motion" role="switch" aria-checked="${state.settings.motion === 'reduce'}" aria-label="Reduzir movimento"></button></div>

    <div class="section-title"><h2>Backup</h2></div>
    <p class="small muted">Seus dados ficam só neste aparelho. Exporte de vez em quando e guarde no app Arquivos.</p>
    <div class="btn-row mt"><button class="btn" data-act="export">${ic('download')} Exportar</button><button class="btn ghost" data-act="import">${ic('upload')} Importar</button></div>
    <button class="btn block quiet mt" data-act="paste-import">Colar dados (texto)</button>
    <input type="file" id="import-file" accept="application/json,.json,text/plain" hidden>

    <div class="section-title"><h2>Mais</h2></div>
    <button class="btn block quiet" data-act="${S.isDemo() ? 'exit-demo' : 'open-demo'}">${S.isDemo() ? 'Sair da demonstração' : 'Abrir demonstração'}</button>
    <button class="btn block danger mt" data-act="wipe">Apagar dados deste aparelho</button>
    <p class="tiny muted center mt">Crônica ${VERSION} · ${isStandalone() ? 'instalado · funciona offline' : installHow().replace(/<\/?b>/g, '')}</p>
    ${isAndroid() && !window.CronicaAndroid ? `<a class="btn block quiet mt" href="https://github.com/dj7k6cz2zg-crypto/Cronica/releases/latest/download/cronica.apk">${ic('download')} Baixar o APK para Android</a>` : ''}`, (sh) => {
    $('#import-file', sh).addEventListener('change', async (e) => { const f = e.target.files[0]; if (f) handleImport(await f.text()); });
  });
}

async function exportBackup() {
  const json = JSON.stringify(E.makeBackup(state), null, 1);
  const name = `cronica-backup-PRIVADO-${today()}.json`; // contém dados pessoais e de saúde
  // Dentro do APK: o Android pergunta onde salvar o arquivo.
  if (window.CronicaAndroid?.saveBackup) { window.CronicaAndroid.saveBackup(name, json); return; }
  let file = null;
  try { file = new File([json], name, { type: 'application/json' }); } catch {}
  if (file && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Backup do Crônica' }); toastText('Backup pronto. Ele tem seus dados pessoais e de saúde: guarde num lugar só seu (ex.: app Arquivos).'); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toastText('Backup exportado. Ele tem seus dados pessoais e de saúde: guarde num lugar só seu.');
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

function pasteImportSheet() {
  openSheet(`<h1>Colar dados</h1><p class="small muted">Cole o texto de um backup do Crônica (ou da Trilha).</p>
    <textarea class="input mt-s" id="paste-json" rows="8" placeholder='{"missions":[...],"logs":[...]}'></textarea>
    <button class="btn block mt" data-act="paste-go">Verificar</button>`);
}

// ------------------------------------------------------------------ conversa inicial

const STEPS = ['intro', 'objetivo', 'prioridades', 'facil', 'dificil', 'treino', 'rotina', 'trabalho', 'vontades', 'atrapalha', 'ajustes', 'plano'];

function startOnboarding(profile) {
  const base = { name: '', priorities: [], easy: [], hard: [], workDays: [1, 2, 3, 4, 5], wake: '07:00', sleep: '23:00', workStart: '09:00', workEnd: '18:00', wakeOff: '', sleepOff: '', goal: null, training: { mods: {}, period: null }, track: {}, variants: {}, removed: [] };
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

function freeSummaryHTML(p) {
  const fmt = (wins) => { const tot = E.freeTotal(wins); return `${E.fmtWindows(wins)} <b>(${Math.floor(tot / 60)}h${tot % 60 ? String(tot % 60).padStart(2, '0') : ''})</b>`; };
  const work = (p.workDays || []).length;
  const r = E.routine(p);
  const awake = (w, s) => { let a = E.toMin(s) - E.toMin(w); if (a <= 0) a += 1440; return a; };
  const odd = [awake(r.wake, r.sleep), awake(r.wakeOff, r.sleepOff)].some((a) => a > 20 * 60 || a < 12 * 60);
  return `<div class="kicker">Seu tempo livre</div>
    ${work ? `<p class="small mt-s">Dia de trabalho: ${fmt(E.freeWindows(p, true))}</p>` : ''}
    <p class="small mt-s">Dia de folga: ${r.offWakeVaries || r.offSleepVaries ? 'horário variável, ' : ''}${fmt(E.freeWindows(p, false))}${r.offWakeVaries || r.offSleepVaries ? ' <span class="muted">(estimativa)</span>' : ''}</p>
    ${odd ? '<p class="small warn mt-s">Confira os horários de acordar e dormir: a conta deu menos de 12h ou mais de 20h acordado.</p>' : ''}`;
}

function onbRelevant(step) {
  if (step === 'trabalho') return (onb.p.goals || []).includes('carreira'); // só com o objetivo de trabalho
  return true;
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
        <figure class="epigraph mt"><blockquote>“Toda lenda começa do nível 1”</blockquote><figcaption>— Matheus Sousa</figcaption></figure>
        <label class="field left"><span>Como quer ser chamado? (opcional)</span><input class="input" id="onb-name" maxlength="30" value="${esc(p.name || '')}" placeholder="Seu nome"></label>
      </div>
      <div class="nav col">
        <button class="btn block" data-act="onb-next">${onb.editing ? 'Rever respostas' : 'Começar'}</button>
        ${onb.editing ? '<button class="btn block quiet" data-act="onb-cancel">Cancelar</button>' : `<div class="row center-x"><button class="link" data-act="open-demo">Ver demonstração</button><button class="link" data-act="onb-import">Restaurar backup</button></div>`}
      </div><input type="file" id="import-file-onb" accept="application/json,.json,text/plain" hidden></div>`;
    case 'objetivo':
      q = 'Quais são seus objetivos?';
      hint = 'Escolha até 3, na ordem de importância. O Crônica junta as missões sem repetir — dá para trocar qualquer item depois.';
      p.goals ||= p.goal ? [p.goal] : [];
      body = `<div class="opt-list">${Object.entries(E.GOALS).map(([k, g]) => { const i = p.goals.indexOf(k); return `<button class="opt ${i >= 0 ? 'on' : ''}" data-act="onb-set-goal" data-v="${k}"><span><b>${g.label}</b><br><span class="small muted">${g.hint}</span></span>${i >= 0 ? `<span class="badge">${i + 1}</span>` : ''}</button>`; }).join('')}</div>`;
      canNext = p.goals.length > 0; canSkip = false;
      break;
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
      body += `<div class="field"><span>Sua experiência com treino</span>${chipSet('experience', Object.keys(E.EXPERIENCE), p.experience || null, (k) => E.EXPERIENCE[k].label, false)}</div>
        <div class="field"><span>Onde costuma treinar?</span>${chipSet('place', Object.keys(E.PLACES), p.place || null, (k) => E.PLACES[k].label, false)}</div>`;
      if (Object.keys(mods).length) body += `<div class="field"><span>Quando prefere treinar?</span>${chipSet('training.period', ['manha', 'noite'], p.training.period || 'noite', { manha: 'Antes do trabalho', noite: 'Depois do trabalho' }, false)}</div>`;
      next = Object.keys(mods).length ? 'Continuar' : 'Não pratico agora';
      break;
    }
    case 'rotina': {
      q = 'Como é a sua rotina?';
      hint = 'O Crônica calcula seu tempo livre e encaixa cada missão num horário. Criar hábito é encaixar na vida real — sem dia de folga das metas.';
      const t = (k, label) => `<label class="tfield"><span>${label}</span><input class="input" type="time" data-onb-input="${k}" value="${esc(p[k] || '')}"></label>`;
      // Folga: cada horário pode ser "Varia".
      const tv = (k, flag, label) => `<div class="tfield"><span>${label}</span>${p[flag]
        ? `<button class="input varia on" data-act="onb-varia" data-k="${flag}">Varia</button>`
        : `<input class="input" type="time" data-onb-input="${k}" value="${esc(p[k] || '')}" placeholder="igual">`}
        <button class="varia-toggle ${p[flag] ? 'on' : ''}" data-act="onb-varia" data-k="${flag}">${p[flag] ? 'Definir horário' : 'Varia'}</button></div>`;
      body = `<div class="field"><span>Dias de trabalho</span>${chipSet('workDays', WEEK, p.workDays, WD_SHORT)}
          <p class="tiny muted mt-s">${p.workDays.length ? 'Toque para tirar ou pôr dias.' : 'Nenhum dia marcado: todos os dias contam como livres.'}</p></div>
        ${p.workDays.length ? `<div class="field"><span>Horário de trabalho</span><div class="tgrid">${t('workStart', 'Começo')}${t('workEnd', 'Fim')}</div></div>
          <div class="field"><span>No trabalho você fica mais</span>${chipSet('workStyle', Object.keys(E.WORK_STYLES), p.workStyle || null, (k) => E.WORK_STYLES[k], false)}</div>` : ''}
        <div class="field"><span>Sono</span><div class="tgrid">${t('wake', 'Acordo às')}${t('sleep', 'Durmo às')}</div></div>
        <div class="field"><span>Nos dias de folga</span><div class="tgrid">${tv('wakeOff', 'offWakeVaries', 'Acordo às')}${tv('sleepOff', 'offSleepVaries', 'Durmo às')}</div>
          <p class="tiny muted mt-s">Deixe em branco se for igual aos dias de trabalho. “Varia”: os itens da noite ficam como “antes de dormir”, sem hora fixa.</p></div>
        <div class="freebox" id="free-sum">${freeSummaryHTML(p)}</div>`;
      canNext = !!(p.wake && p.sleep && (!p.workDays.length || (p.workStart && p.workEnd)));
      break;
    }
    case 'trabalho': {
      q = 'No trabalho, o que você quer melhorar?';
      hint = 'Cada frente vira uma missão no seu checklist, encaixada no expediente (contatos 2× por semana; aprender da área no tempo livre).';
      p.workFocus ||= [...E.WORK_DEFAULT];
      body = `<div class="opt-list">${Object.entries(E.WORK_FOCUS).map(([k, w]) => { const on = p.workFocus.includes(k); return `<button class="opt ${on ? 'on' : ''}" data-act="onb-work" data-v="${k}"><span><b>${w.label}</b><br><span class="small muted">${w.hint}</span></span>${on ? '<span class="badge">✓</span>' : ''}</button>`; }).join('')}</div>`;
      canNext = p.workFocus.length > 0; canSkip = false;
      break;
    }
    case 'vontades': {
      const quitting = (p.goals || []).includes('parar');
      q = quitting ? 'Qual hábito você quer parar?' : 'Quer acompanhar alguma vontade?';
      hint = 'Quando a vontade bater, toque no botão (ex.: “Quero fumar”) e o Crônica te dá uma troca concreta — água com gás, uma caminhada, uma fruta — para atravessar os minutos difíceis. Opções independentes e desligadas por padrão. Vencer a vontade soma XP; registrar que cedeu vale 0 XP — é informação honesta, não punição.';
      body = E.TRACKABLE.map((k) => `<div class="toggle"><span>${ic(E.IMPULSES[k].icon, 'sm')} ${E.IMPULSES[k].label}${E.IMPULSES[k].sensitive ? ' <span class="tag">privado</span>' : ''}</span><button class="switch ${p.track[k] ? 'on' : ''}" data-act="onb-track" data-k="${k}" role="switch" aria-checked="${!!p.track[k]}" aria-label="${E.IMPULSES[k].label}"></button></div>`).join('')
        + `<div class="toggle"><span>Ocultar cigarro e álcool nos resumos</span><button class="switch ${state.settings.hideSensitive ? 'on' : ''}" data-act="set" data-k="hideSensitive" role="switch" aria-checked="${!!state.settings.hideSensitive}" aria-label="Ocultar nos resumos"></button></div>`;
      p.when ||= {};
      for (const k of Object.keys(E.HABIT_WHEN)) if (p.track[k]) body += whenHTML(p, k, 'onb');
      if (E.needsCare(p)) body += careHTML();
      if (quitting) {
        hint = 'Marque um ou mais. Cada um vira um cartão diário (“Um dia sem fumar”) com o botão “Bateu vontade agora” e o “Fechar meu dia”. Registrar que cedeu vale 0 XP e não apaga nada.';
        canNext = E.TRACKABLE.some((k) => p.track[k]); canSkip = false;
      }
      break;
    }
    case 'atrapalha':
      q = 'O que costuma atrapalhar?';
      hint = 'Até 2 por área. Quem almoça fora recebe uma missão diferente de quem esquece de comprar — e “já faço” marca o hábito como seu, opcional.';
      p.obstacles ||= {};
      body = obstaclesHTML(p, 'onb-ob');
      break;
    case 'ajustes': {
      q = 'Só alguns detalhes práticos';
      hint = 'Ajustes finos do plano. Dá para mudar tudo depois.';
      const s = new Set([...(p.priorities || []), ...(p.hard || [])]);
      const gks = (p.goals?.length ? p.goals : [p.goal]).filter((k) => E.GOALS[k]);
      const g = { items: gks.flatMap((k) => E.GOALS[k].items) };
      if (!p.waterTarget) p.waterTarget = Math.max(2000, ...gks.map((k) => E.GOALS[k].water));
      body += `<div class="field"><span>Meta de água por dia</span>${chipSet('waterTarget', [1500, 2000, 2500, 3000, 3500], p.waterTarget, (v) => E.fmtAmount(v, 'ml'), false)}
        <p class="tiny muted mt-s">Você toca +250 ml a cada copo; bateu a meta, o item do checklist conclui.</p></div>`;
      if (s.has('alimentacao') || g.items.includes('salada')) {
        if (!p.saladDays) p.saladDays = p.workDays.length ? [...p.workDays] : [1, 2, 3, 4, 5];
        body += `<div class="field"><span>Salada: em quais dias?</span>${chipSet('saladDays', WEEK, p.saladDays, WD_SHORT)}</div>`;
      }
      if (s.has('sono') || s.has('recuperacao') || g.items.includes('sono')) {
        const def = E.toTime(E.toMin(p.sleep || '23:00') - 30);
        body += `<label class="field"><span>Horário para começar a desacelerar</span><input class="input" type="time" data-onb-input="windDown" value="${esc(p.windDown || def)}"></label>
          <p class="tiny muted">Sugestão: 30 min antes de dormir (${def}).</p>`;
      }
      break;
    }
    case 'plano': {
      const plan = planFromDraft();
      const dp = draftProfile();
      q = 'Seu plano de ação';
      canSkip = false;
      next = onb.editing ? 'Salvar plano' : 'Começar minha Crônica';
      const t = E.totals(state);
      const proj = E.planProjection(plan.missions, { ...t.byAttr, total: t.total }, E.tierOf(state));
      const goals = E.goalsOf(dp).map((k) => E.GOALS[k].label);
      // Um dia típico de trabalho (ou de folga, se não trabalha) como linha do tempo.
      const r = E.routine(dp);
      const wd = r.workDays.length ? r.workDays[0] : 6;
      const dayKeyFor = (w) => { let d = today(); while (weekday(d) !== w) d = addDays(d, 1); return d; };
      const dTyp = dayKeyFor(wd);
      const daily = plan.missions.filter((m) => !m.impulse && m.kind !== 'habit');
      const onTyp = daily.filter((m) => m.days.includes(wd));
      const other = daily.filter((m) => !m.days.includes(wd));
      const tm = (m) => { const x = E.missionTime(m, dTyp, dp); return x ? E.toMin(x) : m.anchor === 'ao acordar' ? -1 : m.anchor === 'antes de dormir' ? 9000 : 9999; };
      const row = (m) => { const x = E.missionTime(m, dTyp, dp) || (m.anchor || 'ao longo do dia');
        return `<div class="tl-row"><span class="tl-time">${esc(x)}</span><span class="tl-name">${esc(m.name)}</span>${xpChips(m)}</div>`; };
      const workOnly = daily.filter((m) => m.days.every((d) => r.workDays.includes(d)));
      body = `${goals.length ? `<div class="chips">${goals.map((g, i) => `<span class="tag gold">${i + 1}. ${esc(g)}</span>`).join('')}</div>` : ''}
        <section class="card ornate lvcard mt">
          <div class="kicker">Para subir de nível</div>
          <div class="lv-big"><b>~${proj.perDay} XP</b> por dia</div>
          <p class="small muted">zerando a quest diária, já com +${E.tierOf(state).dayXP} XP do bônus</p>
          <p class="small muted mt-s">Faltou um item? Você não perde o que já conquistou — só o bônus do dia. Registrar que cedeu a uma vontade é informação honesta, com 0 XP.</p>
          <div class="lv-rows">
            <div class="lv-row lv-all">${ic('star', 'sm')}<span class="grow">Nível geral ${proj.overall.level}</span><b>${proj.overall.days === 1 ? 'amanhã' : `em ~${proj.overall.days} dias`}</b></div>
            ${proj.attrs.map((a) => `<div class="lv-row">${gl(a.attr, 'sm')}<span class="grow">${esc(E.attrName(a.attr, state))} ${a.level}</span><b>${a.days === 1 ? 'amanhã' : `em ~${a.days} dias`}</b></div>`).join('')}
          </div>
        </section>
        <div class="section-title"><h2>${r.workDays.length ? 'Seu dia de trabalho' : 'Seu dia'}</h2></div>
        <section class="card timeline">${[...onTyp].sort((a, b) => tm(a) - tm(b)).map(row).join('')}</section>
        ${other.length ? `<p class="small mt-s"><b class="gold">Em outros dias:</b> ${other.map((m) => `${esc(m.name)} (${fmtDays(m.days)})`).join(' · ')}</p>` : ''}
        ${r.workDays.length && workOnly.length ? `<p class="small mt-s"><b class="gold">Na folga ficam de fora:</b> ${workOnly.map((m) => esc(m.name)).join(' · ')}.</p>` : ''}
        <details class="freedet mt"><summary>Seu tempo livre</summary>${freeSummaryHTML(dp).replace('<div class="kicker">Seu tempo livre</div>', '')}</details>
        <div class="section-title"><h2>Ajustar itens</h2></div>
        <section class="card list">${plan.all.map((m) => {
          const removed = p.removed.includes(m.template);
          const key = m.variantOf || E.itemKeyOf(m.template);
          const inPlan = new Set(plan.all.map((x) => E.itemKeyOf(x.template)));
          const swappable = !m.impulse && !m.quit && E.swapOptions(dp, key).filter((k) => k === key || k === E.itemKeyOf(m.template) || !inPlan.has(k)).length > 1;
          const fixed = m.impulse || m.quit; // ligadas/desligadas na pergunta das vontades
          return `<div class="mission adj ${removed ? 'faded' : ''}"><span class="ico">${ic(m.icon)}</span><div class="body">
            <div class="name">${esc(m.name)}</div>
            <p class="tiny muted">${esc(m.reason)}</p></div>
            <div class="adj-btns">${swappable && !removed ? `<button class="btn small ghost" data-act="onb-swap" data-k="${esc(key)}">Trocar</button>` : ''}
            ${fixed ? '' : `<button class="btn small quiet" data-act="onb-remove" data-t="${m.template}">${removed ? 'Incluir' : 'Tirar'}</button>`}</div></div>`;
        }).join('')}</section>`;
      break;
    }
  }
  return `<div class="onb ${onb.anim ? 'enter' : ''}">
    ${(() => { const vis = STEPS.slice(1).filter((st) => onbRelevant(st)); const at = vis.indexOf(STEPS[onb.step]); return `<div class="progress" aria-label="Passo ${at + 1} de ${vis.length}">${vis.map((_, i) => `<i class="${i <= at ? 'on' : ''}"></i>`).join('')}</div>`; })()}
    <div class="content"><div class="q">${q}</div>${hint ? `<p class="hint">${hint}</p>` : ''}${body}</div>
    <div class="nav">
      <button class="btn quiet narrow" data-act="onb-back" aria-label="Voltar">${ic('left')}</button>
      ${canSkip ? '<button class="btn quiet narrow" data-act="onb-skip">Pular</button>' : ''}
      <button class="btn" data-act="onb-next" ${canNext ? '' : 'disabled'}>${next}</button>
    </div></div>`;
}

function draftProfile() {
  const p = clone(onb.p);
  for (const k of ['wakeOff', 'sleepOff']) if (!p[k]) delete p[k];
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
  const p = { name: 'Demonstração', goal: 'gordura', priorities: ['hidratacao', 'alimentacao', 'sono'], easy: ['treino'], hard: ['hidratacao'], workDays: [1, 2, 3, 4, 5], wake: '06:30', sleep: '23:00', workStart: '08:00', workEnd: '17:30',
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
      if (m.goal) { const n = Math.ceil((m.goal.target / m.goal.step) * (0.5 + rnd() * 0.6)); for (let k = 0; k < n; k++) s = E.logAction(s, { missionId: m.id, day: d, now: base + k * 3600e3 }).state; }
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
  if (k && onb) {
    onb.p[k] = e.target.value; persistOnb();
    const box = $('#free-sum');
    if (box && /^\d\d:\d\d$/.test(e.target.value)) box.innerHTML = freeSummaryHTML(onb.p);
  }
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
  if (isExercise(m)) { workoutSheet(id); return; }
  if (m.focusTimer) { focusSheet(id); return; }
  if (!guard('c' + id)) return;
  if (t.dataset.close) closeSheet();
  // Atalho fixado (ex.: água na pausa da tarde): o toque já leva a ocasião.
  const occ = state.prefs?.defaults?.[id]?.occasion;
  doLog({ missionId: id, complete: !!m.goal, ...(occ && !m.goal ? { detail: { occasion: occ } } : {}) }, t.dataset.close ? $(`.cbox[data-id="${id}"]`) || t : t);
}

const handlers = {
  'sheet-close': () => closeSheet(),
  tab: (t) => {
    closeSheet();
    if (view === t.dataset.v) { window.scrollTo({ top: 0, behavior: A.reduced() ? 'auto' : 'smooth' }); return; } // mesma aba: volta ao topo
    view = t.dataset.v; render(); window.scrollTo(0, 0);
  },
  settings: () => settingsSheet(),
  'hide-install': () => commit({ ...state, settings: { ...state.settings, hideInstall: true } }),

  complete: completeAction,
  obstacles: () => obstaclesSheet(),
  'ob-skip': () => commit({ ...state, profile: { ...state.profile, obstaclesAsked: true } }),
  'ob-chip': (t) => {
    const g = t.closest('.ob-group');
    if (!t.classList.contains('on') && $$('.chip.on', g).length >= 2) { A.shake(t); toastText('Até 2 por área. Toque em um para tirar.'); return; }
    t.classList.toggle('on');
  },
  'ob-save': () => {
    const sh = openSheetEl();
    const obstacles = {};
    for (const c of $$('.chip.on[data-t]', sh)) (obstacles[c.dataset.t] ||= []).push(c.dataset.k);
    const p = { ...state.profile, obstacles, obstaclesAsked: true };
    for (const g of ['experience', 'place', 'workStyle']) { const c = $(`.chip.on[data-g="${g}"]`, sh); if (c) p[g] = c.dataset.k; else delete p[g]; }
    const before = new Set(state.missions.filter((m) => m.status === 'active').map((m) => m.id));
    const next = E.applyPlan(state, E.generatePlan(p, today()), p);
    const added = next.missions.filter((m) => m.status === 'active' && !before.has(m.id));
    const kept = next.missions.filter((m) => m.maintenance && m.status === 'active' && !E.findMission(state, m.id)?.maintenance);
    closeSheet(); commit(next);
    toastText(added.length || kept.length ? [added.length && `Novas: ${added.map((m) => m.name).join(', ')}`, kept.length && `Já são seus (opcionais): ${kept.map((m) => m.name).join(', ')}`].filter(Boolean).join('. ') + '.' : 'Suas missões já respondem a isso.');
  },

  ms: async (t, id) => {
    const d = t.dataset.d, m = E.findMission(state, id);
    if (!m) return;
    if (d === 'accept') {
      const st = Math.min(3, (m.stage || 0) + 1);
      if (st === 2) { routeSheet(id); return; }
      if (st === 3) { keepSheet(id); return; }
      commit(E.applyMastery(state, id, 'accept', today()));
      await A.levelUp(`Domínio: ${E.STAGES[st].name}`, { level: '★', text: `${pubName(m)} — ${E.STAGES[st].hint}` });
    } else if (d === 'resume') {
      closeSheet(); commit(E.applyMastery(state, id, 'resume', today())); toastText('De volta às prioridades do dia.');
    } else {
      commit(E.applyMastery(state, id, d, today()));
      toastText(d === 'keep' ? 'Mantido nesta etapa. Proponho de novo em duas semanas.' : 'Adiado por 3 dias.');
    }
  },
  'route-pick': async (t, id) => {
    const m = E.findMission(state, id);
    let next = E.applyMastery(state, id, 'accept', today());
    const c = t.dataset.c && E.CARD[t.dataset.c];
    if (c) next = E.chooseRoute(next, id, c.id, today());
    closeSheet(); commit(next);
    await A.levelUp('Domínio: Adaptar', { level: '★', text: c ? `${pubName(m)} — nova rota: ${pubCard(c)}.` : pubName(m) });
  },
  'keep-done': async (t, id) => {
    const m = E.findMission(state, id);
    const fav = $('#keep-fav', openSheetEl())?.value.trim();
    closeSheet(); commit(E.applyMastery(state, id, 'accept', today(), { favorite: fav }));
    await A.levelUp('Domínio: Manter', { level: '★', text: `${pubName(m)} já é seu. Espaço aberto no Hoje para um novo desafio.` });
  },
  'close-day': (t, id) => closeDaySheet(id),
  'toast-close': () => closeToast(),
  'tpl-use': (t) => {
    const tpl = (state.templates || []).find((x) => x.id === t.dataset.tpl);
    if (!tpl) return;
    const m = state.missions.find((x) => x.status === 'active' && E.familyOf(x) === 'treino' && E.dayStatus(state, x, today(), today()) === 'pendente');
    if (m) { workoutSheet(m.id); const sh = openSheetEl(); $('#w-form', sh).hidden = false; $('#w-choice', sh).hidden = true; fillTraining(sh, tpl); }
    else { activitySheet(); fillTraining(openSheetEl(), tpl); }
  },
  jfam: (t) => { ui.jfam = ui.jfam === t.dataset.v ? null : t.dataset.v; ui.jgroup = ''; ui.jex = ''; render(); },
  jdays: (t) => { ui.jdays = Number(t.dataset.v); render(); },
  'w-plan': (t, id) => {
    if (!guard('c' + id)) return;
    const m = E.findMission(state, id);
    const plan = E.plannedWorkout(state, m, today());
    closeSheet();
    ui.drafts[`w:${id}:${today()}`] = null;
    doLog({ missionId: id, minutes: m.minutes, intensity: 'moderada', detail: { name: plan.name, groups: plan.groups, groupsFrom: plan.groups.length ? 'plano' : undefined, as: 'planned', template: plan.template?.id, exercises: plan.template?.exercises } }, $(`.cbox[data-id="${id}"]`));
  },
  'w-diff': () => { const sh = openSheetEl(), f = $('#w-form', sh); f.hidden = false; $('#w-choice', sh).hidden = true; f.scrollIntoView({ block: 'start', behavior: A.reduced() ? 'auto' : 'smooth' }); },
  'w-save': (t, id) => {
    const sh = openSheetEl();
    const m = E.findMission(state, id);
    const plan = E.plannedWorkout(state, m, today());
    const r = readTraining(sh);
    if (!guard('c' + id)) return;
    let next = state;
    const res = E.logAction(next, { missionId: id, day: today(), now: Date.now(), minutes: r.minutes, intensity: r.intensity, partial: r.detail.as === 'partial', detail: { ...r.detail, planned: { name: plan.name, groups: plan.groups } } });
    if (!res.ok) { toastText(res.dup === 'id' ? 'Este treino já foi registrado hoje.' : 'Não foi possível registrar.'); return; }
    next = res.state;
    if (r.saveTpl) next = E.saveTemplate(next, { ...r.detail, family: 'treino', activity: m.activity, minutes: r.minutes }, today()).state;
    closeSheet(); ui.drafts[`w:${id}:${today()}`] = null;
    doLog({}, $(`.cbox[data-id="${id}"]`), { ...res, state: next });
    if (plan.template && r.detail.template === plan.template.id && JSON.stringify(r.detail.groups) !== JSON.stringify(plan.template.groups)) setTimeout(() => offerTemplateUpdate(plan.template, r), 1200);
  },
  'activity-save': () => {
    const sh = openSheetEl();
    const r = readTraining(sh);
    const link = $('#a-link', sh);
    if (!guard('a' + r.activity)) return;
    const res = E.logAction(state, { activity: { key: r.activity, minutes: r.minutes, intensity: r.intensity }, separate: link ? !link.classList.contains('on') : false, day: today(), now: Date.now(), detail: r.detail });
    if (!res.ok) { toastText(res.dup === 'rapid' ? 'Já registrado.' : 'Não foi possível registrar.'); return; }
    let next = res.state;
    if (r.saveTpl) next = E.saveTemplate(next, { ...r.detail, family: 'treino', activity: r.activity, minutes: r.minutes }, today()).state;
    closeSheet(); ui.drafts[`a:${today()}`] = null;
    doLog({}, $('[data-act="activity"]'), { ...res, state: next });
  },
  'tf-use': (t) => {
    const sh = openSheetEl();
    const tpl = t.dataset.tpl && (state.templates || []).find((x) => x.id === t.dataset.tpl);
    const last = !tpl && E.journal(state, { family: 'treino' }).find((l) => l.detail?.name === t.dataset.name);
    fillTraining(sh, tpl || { ...(last?.detail || {}), minutes: last?.minutes, id: null });
    $$('[data-act="tf-use"]', sh).forEach((b) => b.classList.toggle('on', b === t));
    toastText(tpl ? `Modelo “${tpl.name}” carregado. Ajuste o que mudou hoje.` : 'Treino anterior carregado. Ajuste o que mudou hoje.');
  },
  'tf-set': (t) => {
    const sh = openSheetEl();
    const gs = E.MUSCLE_SETS[t.dataset.v].groups;
    const all = gs.every((g) => $(`#tf-g [data-pick="${g}"]`, sh).classList.contains('on'));
    gs.forEach((g) => $(`#tf-g [data-pick="${g}"]`, sh).classList.toggle('on', !all));
    $('.tf', sh).dataset.groupsFrom = 'declarado';
    sh.dispatchEvent(new Event('input'));
  },
  'tf-confirm': (t) => {
    const sh = openSheetEl();
    t.dataset.v.split(',').forEach((g) => $(`#tf-g [data-pick="${g}"]`, sh)?.classList.add('on'));
    $('.tf', sh).dataset.groupsFrom = 'confirmado';
    sh.dispatchEvent(new Event('input'));
  },
  'ex-add': () => { const sh = openSheetEl(); $('#tf-ex', sh).insertAdjacentHTML('beforeend', exRow()); $$('.ex-n', sh).pop().focus(); },
  'log-open': (t, id) => { closeToast(); logSheet(id); },
  'log-save': (t, id) => {
    const sh = openSheetEl();
    const l = state.logs.find((x) => x.id === id);
    const m = l?.missionId ? E.findMission(state, l.missionId) : null;
    const fam = E.familyOf(m || l?.activity || {});
    let res, next;
    if (fam === 'treino') {
      const r = readTraining(sh);
      res = E.editLog(state, id, { minutes: r.minutes, intensity: r.intensity, as: r.detail.as, detail: r.detail }, today());
    } else {
      const r = readFamilyForm(fam, sh);
      res = E.editLog(state, id, { detail: { ...r.detail, note: r.note }, ...(r.minutes ? { minutes: r.minutes } : {}) }, today());
      next = res.state;
      if (r.newContainer) next = { ...next, prefs: { ...(next.prefs || {}), containers: [...(next.prefs?.containers || []).filter((c) => c.name !== r.newContainer.name), r.newContainer] } };
      if (r.saveFav && r.detail.food) next = E.saveTemplate(next, { family: 'refeicao', food: r.detail.food, where: r.detail.where }, today()).state;
    }
    if (!res.ok) return;
    closeSheet(); ui.drafts[`log:${id}`] = null;
    if (commit(next || res.state)) { const dx = res.gains.total.after - res.gains.total.before; toastText(dx ? `Registro corrigido · ${dx > 0 ? '+' : ''}${dx} XP` : 'Registro atualizado.'); }
  },
  'df-fav': (t) => { const sh = openSheetEl(); $('#df-food', sh).value = t.dataset.food; if (t.dataset.where) $$('#df-where .chip', sh).forEach((c) => c.classList.toggle('on', c.dataset.pick === t.dataset.where)); },
  'df-routine': () => { const sh = openSheetEl(); const r = E.templatesOf(state, 'sono')[0]; $$('#df-sact .chip', sh).forEach((c) => c.classList.toggle('on', (r?.actions || []).includes(c.dataset.pick))); },
  'use-fav': (t, id) => {
    if (!guard('c' + id)) return;
    closeSheet();
    doLog({ missionId: id, detail: { food: t.dataset.food, ...(t.dataset.where ? { where: t.dataset.where } : {}) } }, $(`.cbox[data-id="${id}"]`));
  },
  'f-continue': (t) => { $('#f-task', openSheetEl()).value = t.dataset.task; },
  'crave-ctx': (t, id) => { ui.cravingCtx = ui.cravingCtx === t.dataset.v ? null : t.dataset.v; cravingSheet(id); },
  sg: (t, id) => {
    const sg = E.learnSuggestions(state, today()).find((x) => x.id === id);
    if (!sg) return;
    const v = t.dataset.v;
    if (v === 'accept' && ['modelo', 'refeicao', 'sono'].includes(sg.kind)) {
      openSheet(`<h1>Guardar no Grimório</h1><p class="small muted">${esc(sg.text)}</p>
        <label class="field"><span>Nome</span><input class="input" id="sg-name" maxlength="60" value="${esc(sg.kind === 'sono' ? 'Minha rotina da noite' : sg.name)}"></label>
        <div class="sheet-actions"><button class="btn block" data-act="sg-save" data-id="${esc(id)}">${ic('check')} Salvar</button></div>`);
      return;
    }
    commit(E.answerSuggestion(state, sg, v, today()));
    toastText(v === 'accept' ? 'Feito.' : v === 'later' ? 'Pergunto de novo daqui a uma semana.' : 'Não sugiro mais. Dá para rever em Ajustes.');
  },
  'sg-save': (t, id) => {
    const sg = E.learnSuggestions(state, today()).find((x) => x.id === id);
    const name = $('#sg-name', openSheetEl()).value.trim() || sg.name;
    closeSheet();
    commit(E.answerSuggestion(state, sg, 'accept', today(), { name }));
    toastText(`“${name}” está no seu Grimório.`);
  },
  revive: (t) => {
    commit(t.dataset.kind === 'card' ? E.reviveCard(state, t.dataset.k) : E.reviveSuggestion(state, t.dataset.k));
    settingsSheet();
    toastText('Pode voltar a aparecer.');
  },
  'tpl-del': (t) => { closeSheet(); commit(E.deleteTemplate(state, t.dataset.tpl)); toastText('Modelo apagado. Os registros antigos continuam como estavam.'); },
  'tpl-update': (t) => { const r = ui.pendingTpl; closeToast(); if (!r) return; commit(E.saveTemplate(state, { ...r.detail, id: t.dataset.tpl, family: 'treino', minutes: r.minutes }, today()).state); toastText('Modelo atualizado. Os treinos antigos continuam como foram.'); },
  marco: (t) => {
    const k = t.dataset.k, x = E.milestones(state).find((y) => y.key === k);
    const story = E.marcoStory(state, k);
    const [kind, id] = k.split(':');
    openSheet(`<div class="kicker">${kind === 'frame' ? 'Moldura' : 'Emblema'}</div><h1 class="mt-s">${esc(x.name)}</h1>
      ${x.done ? `<p class="small gold mt-s">Conquistado${story.at ? ` em ${fmtDayShort(story.at)}` : ''}.</p>${story.lines.map((l) => `<p class="small">${esc(l)}</p>`).join('')}
        <button class="btn block mt" data-act="look" data-k="${kind}" data-v="${id}">${ic('check')} Usar ${kind === 'frame' ? 'esta moldura' : 'este emblema'}</button>`
      : `<p class="small mt-s">Ainda bloqueado. Como conquistar: ${esc(E.reqText(x.req).toLowerCase())}.</p>`}`);
  },
  'small-done': (t, id) => { if (!guard('c' + id)) return; closeSheet(); doLog({ missionId: id, small: true }, $(`.cbox[data-id="${id}"]`)); },
  adjust: (t, id) => {
    const m = E.findMission(state, id);
    const alts = E.swapCards(state, m);
    openSheet(`<h1>Ajustar esta sugestão</h1><p class="muted small">“${esc(m.name)}”. O que acontece?</p>
      <div class="opt-list mt">
        <button class="opt" data-act="${alts.length ? 'card-swap' : 'card-decline-ok'}" data-id="${id}"><span class="grow"><b>Não cabe no meu dia</b><br><span class="small muted">${alts.length ? 'Escolho outra da mesma área.' : 'Sai do seu dia e não volta a ser sugerida.'}</span></span></button>
        <button class="opt" data-act="skip-today" data-id="${id}"><span class="grow"><b>Não cabe hoje</b><br><span class="small muted">Só hoje: sai da lista sem contar como falta.</span></span></button>
        ${state.profile?.workDays?.length && m.days.some((x) => state.profile.workDays.includes(x)) && m.days.some((x) => !state.profile.workDays.includes(x)) ? `<button class="opt" data-act="not-workdays" data-id="${id}"><span class="grow"><b>Não funciona em dias de trabalho</b><br><span class="small muted">Fica só nas folgas.</span></span></button>` : ''}
        <button class="opt" data-act="already-do" data-id="${id}"><span class="grow"><b>Já faço isso</b><br><span class="small muted">Vira “já é seu”: opcional, sem falta, ainda rende XP.</span></span></button>
        <button class="opt" data-act="card-decline-ok" data-id="${id}"><span class="grow"><b>Não quero acompanhar</b><br><span class="small muted">Sai do seu dia e não volta a ser sugerida. O histórico fica.</span></span></button>
      </div>`);
  },
  'skip-today': (t, id) => { closeSheet(); commit(E.skipToday(state, id, today())); toastText('Fora de hoje, sem contar como falta. Amanhã ela volta.'); },
  'not-workdays': (t, id) => { closeSheet(); commit(E.notOnWorkdays(state, id)); toastText('Combinado: só nos dias de folga.'); },
  'already-do': (t, id) => { closeSheet(); commit(E.alreadyDo(state, id, today())); toastText('Anotado: já é seu. Fica opcional na sua lista.'); },
  'week-review': (t) => weekReviewSheet(t.dataset.ws),
  'wr-chapter': (t) => { commit(E.setChallenge(state, t.dataset.ws, JSON.parse(t.dataset.c), today())); weekReviewSheet(addDays(t.dataset.ws, -7)); },
  'wr-done': async (t) => { closeSheet(); commit(E.finishWeekReview(state, t.dataset.ws, today())); toastText('Semana fechada. A próxima começa com o que você aprendeu nesta.'); },
  'comeback-ok': () => commit({ ...state, comebackSeen: today() }),
  'when-mode': (t) => setWhen(t.dataset.k, (w) => ({ mode: w.mode === t.dataset.v ? null : t.dataset.v, days: w.days || [] })),
  'when-day': (t) => setWhen(t.dataset.k, (w) => { const d = Number(t.dataset.v); const days = (w.days || []).includes(d) ? w.days.filter((x) => x !== d) : [...(w.days || []), d]; return { ...w, days }; }),
  'ob-one': (t) => { const on = t.classList.contains('on'); $$(`.chip[data-g="${t.dataset.g}"]`, openSheetEl()).forEach((c) => c.classList.toggle('on', false)); if (!on) t.classList.add('on'); },
  'alcohol-care': () => openSheet(`<h1>Antes de parar de beber</h1>${careHTML()}<p class="small muted mt">Com acompanhamento, a interrupção é mais segura. O Crônica continua ao seu lado com as estratégias e o “Fechar meu dia”.</p>`),
  wc: (t) => {
    const v = t.dataset.v, c = E.CARD[t.dataset.c];
    if (!guard('wc' + c.id)) return;
    if (v === 'accept') A.stamp(t);
    commit(E.answerWeekCard(state, c.id, v, today()), { delay: v === 'accept' ? 300 : 0 });
    if (v === 'accept') toastText(`“${pubCard(c)}” entrou no seu dia por 7 dias. No fim, você decide se fica.`);
  },
  trial: (t, id) => {
    const m = E.findMission(state, id);
    commit(E.endTrial(state, id, t.dataset.v === 'keep'));
    toastText(t.dataset.v === 'keep' ? `“${pubName(m)}” agora é sua.` : `“${pubName(m)}” saiu. Ela continua em Sugestões, se quiser voltar.`);
  },
  'close-pick': (t, id) => {
    if (!guard('cd' + id)) return;
    const o = t.dataset.o;
    const r = E.closeDay(state, id, o, { day: today(), now: Date.now() });
    const seal = $(`.quit-row .cbox[data-id="${id}"]`) || $('.quit-row .cbox');
    closeSheet();
    if (!r.ok) { toastText(r.dup === 'early' ? `O dia sem se fecha a partir das ${E.CLOSE_FROM}h, quando ele já aconteceu. Até lá, use “Bateu vontade agora” se precisar.` : r.dup === 'relapse' ? 'Hoje já foi fechado com uma recaída registrada.' : 'O dia já está fechado.'); return; }
    doLog({}, seal, r);
  },
  'rate-swap': (t) => {
    let next = E.rateStrategy(state, t.dataset.imp, t.dataset.swap, t.dataset.v);
    if (t.dataset.v === 'fav' && t.dataset.ctx) next = E.setFavoriteFor(next, t.dataset.imp, t.dataset.ctx, t.dataset.swap);
    commit(next, { noRender: true });
    const row = t.closest('.acts');
    if (row) row.innerHTML = `<span class="small gold">${t.dataset.v === 'fav' ? '★ Favorita: fica a um toque na próxima vontade.' : 'Anotado. Isso alimenta suas observações.'}</span>`;
    render();
  },
  'card-swap': (t, id) => {
    const m = E.findMission(state, id);
    openSheet(`<h1>Trocar por outra</h1><p class="muted small">Da trilha ${esc(E.TRAILS[E.trailOf(m)].label)}. “${esc(m.name)}” sai e não volta a ser sugerida.</p>
      <div class="opt-list mt">${E.swapCards(state, m).map((c) => `<button class="opt" data-act="card-swap-pick" data-id="${m.id}" data-c="${c.id}"><span class="grow"><b>${esc(c.name)}</b><br><span class="small muted">${esc(c.criterion)}</span></span></button>`).join('')}</div>`);
  },
  'card-swap-pick': (t, id) => {
    const m = E.findMission(state, id);
    const c = E.CARD[t.dataset.c];
    closeSheet();
    commit(E.addCard(E.declineMission(state, id), c.id, today(), { score: m.score, because: `Você trocou “${m.name}” por esta.` }));
    toastText(`“${pubCard(c)}” entrou no lugar.`);
  },
  'card-decline-ok': (t, id) => { closeSheet(); commit(E.declineMission(state, id)); toastText('Tirada. Não será sugerida de novo — dá para trazer de volta em Sugestões.'); },
  'cat-card': (t) => {
    const c = E.CARD[t.dataset.c];
    closeSheet(); commit(E.addCard(state, c.id, today()));
    toastText(`“${pubCard(c)}” adicionada.`);
  },
  grim: (t, id) => grimSheet(id),
  'grim-all': () => { ui.grimAll = true; render(); },
  'grim-save': (t, id) => { commit(E.setNote(state, id, $('#grim-note', openSheetEl())?.value), { noRender: true }); toastText('Anotação guardada no Grimório.'); },
  'quest-new': () => questNewSheet(),
  'quest-menu': () => questMenu(),
  'quest-start': () => {
    const n = Number(picked($('#q-len', openSheetEl())));
    closeSheet();
    commit(E.startQuest(state, n, today()));
    A.levelUp(`Quest de ${n} dias firmada`, { level: n, text: 'Zere a quest diária todos os dias. Um dia falho zera a contagem.' });
  },
  'quest-quit': () => {
    const q = state.quest;
    confirmSheet('Desistir da quest?', 'A contagem se encerra, sem custo de XP. Seu melhor resultado fica guardado.', 'Desistir', 'quest-quit-ok');
  },
  'quest-quit-ok': () => { closeSheet(); commit(E.abandonQuest(state, today())); toastText('Quest encerrada. Firme outra quando quiser.'); },
  looks: () => looksSheet(),
  look: (t) => {
    const k = t.dataset.k, v = t.dataset.v;
    if (!E.markEarned(state, k, v)) return;
    commit({ ...state, settings: { ...state.settings, [k]: v } });
    $$(`.look[data-k="${k}"]`, openSheetEl()).forEach((b) => { const on = b === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); const lab = b.querySelector('.tiny'); if (lab && !b.disabled) lab.textContent = on ? 'Em uso' : 'Conquistado'; });
  },
  quick: (t, id) => {
    if (!guard('q' + id)) return;
    if (t.dataset.close) closeSheet();
    const im = E.findMission(state, id)?.impulse;
    doLog({ missionId: id, ...(im && ui.cravingCtx ? { meta: { context: [ui.cravingCtx] } } : {}) }, t.dataset.close ? $(`.qbtn[data-id="${id}"]`) || $('[data-act="impulses"]') || t : t);
    ui.cravingCtx = null;
  },
  trigger: (t, id) => { if (guard('t' + id + t.dataset.idx)) doLog({ missionId: id, triggerIndex: Number(t.dataset.idx) }, t); },
  'undo-trigger': (t, id) => {
    const lid = `t:${id}:${today()}:${t.dataset.idx}`;
    const l = state.logs.find((x) => x.id === lid);
    if (l) confirmSheet('Desfazer registro?', `“${esc(l.name)} — ${esc(l.trigger)}” (+${l.xp} XP). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id: lid });
  },
  'undo-mission': (t, id) => {
    const l = E.completionOf(state, id, today()) || (E.findMission(state, id)?.kind === 'once' ? state.logs.find((x) => x.missionId === id && x.type === 'complete') : null);
    if (l) confirmSheet('Desfazer conclusão?', `“${esc(l.name)}” (+${l.xp} XP). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id: l.id });
  },
  'undo-log': (t, id) => {
    const l = state.logs.find((x) => x.id === id);
    if (l) confirmSheet('Desfazer registro?', `“${esc(isHiddenLog(l) ? 'Escolha de disciplina' : l.name)}” em ${fmtDayShort(l.day)} (${l.xp > 0 ? '+' : ''}${l.xp} XP). Totais, barras e níveis serão corrigidos.`, 'Desfazer', 'undo-confirm', { id });
  },
  'undo-confirm': (t, id) => { closeSheet(); undo(id); },
  'toast-undo': (t, id) => { closeToast(); undo(id); },

  'mission-menu': (t, id) => missionMenu(id),
  relic: (t) => {
    const x = E.RELIC[t.dataset.k], c = E.relics(state)[t.dataset.k];
    if (!x || !c) return;
    openSheet(`<div class="row"><span class="seal">${ic(x.icon, 'lg')}</span><div class="grow"><h1>${esc(x.name)}</h1><div class="small gold">${E.RARITY[x.r].name}</div></div></div>
      <p class="mt">${esc(x.lore)}</p>
      <p class="small muted mt">${c.count > 1 ? `Encontrada ${c.count} vezes · primeira em ${fmtDayShort(c.first)}, última em ${fmtDayShort(c.last)}.` : `Encontrada em ${fmtDayShort(c.first)}, num dia de quest diária zerada.`}</p>`);
  },
  'chain-set': (t, id) => {
    const after = t.dataset.after || null;
    const next = E.setAfter(state, id, after);
    if (after && next === state) { toastText('Assim a corrente daria a volta em si mesma. Escolha outra.'); return; }
    if (!commit(next)) return;
    missionMenu(id);
    toastText(after ? `Corrente: ${E.chainOf(state, id).map((x) => shortName(E.findMission(state, x))).join(' → ')}` : 'Saiu da corrente.');
  },
  resched: (t, id) => {
    closeSheet();
    commit(E.reschedule(state, id, today(), t.dataset.to));
    toastText(`Reagendada para ${WD_SHORT[weekday(t.dataset.to)].toLowerCase()} (${fmtDayShort(t.dataset.to)}). A sequência continua.`);
  },
  'clear-mark': (t, id) => { closeSheet(); commit(E.clearMark(state, id, today())); },
  'add-goal': (t, id) => {
    if (t.dataset.close) closeSheet();
    doLog({ missionId: id, ...(t.dataset.amount ? { amount: Number(t.dataset.amount) } : {}) }, t.dataset.close ? $(`.plus[data-id="${id}"]`) || $(`.cbox[data-id="${id}"]`) : t);
  },
  'undo-progress': (t, id) => {
    const l = state.logs.filter((x) => x.missionId === id && x.day === today() && x.type === 'progress').sort((a, b) => b.ts - a.ts)[0];
    if (l) { closeSheet(); undo(l.id); }
  },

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
  'timer-pause': () => commit(E.pauseTimer(state, Date.now())),
  'timer-resume': () => commit(E.resumeTimer(state, Date.now())),
  'timer-int': () => { commit(E.interruptTimer(state)); toastText('Anotado. Quando voltar, retome pela mesma tarefa.'); },
  'timer-end': () => {
    const t = state.timer;
    const done = Math.round(E.timerElapsed(t, Date.now()) / 60000);
    openSheet(`<h1>Encerrar o bloco</h1><p class="small">Você fez ${plural(done, 'minuto')} de ${t.minutes}. Eles ficam guardados.</p>
      <label class="field"><span>Próximo passo (opcional)</span><input class="input" id="te-next" maxlength="120" placeholder="Onde você vai retomar"></label>
      <div class="sheet-actions"><button class="btn block" data-act="timer-end-ok">${ic('check')} Encerrar e guardar</button>
      <button class="btn block quiet mt-s" data-act="timer-discard">Descartar o bloco</button></div>`);
  },
  'timer-end-ok': () => { const n = $('#te-next', openSheetEl())?.value.trim(); closeSheet(); finishFocus(Date.now(), n || undefined); },
  'timer-discard': () => { closeSheet(); commit({ ...state, timer: null }); toastText('Bloco descartado.'); },

  activity: () => activitySheet(),

  impulses: () => impulsesSheet(),
  craving: (t, id) => cravingSheet(id),
  'swap-pick': (t, id) => swapSheet(id, t.dataset.swap),
  'swap-done': (t, id) => {
    if (!guard('sw' + id)) return;
    const sw = t.dataset.swap;
    clearInterval(swapTimer);
    closeSheet();
    doLog({ missionId: id, swap: sw, ...(ui.cravingCtx ? { meta: { context: [ui.cravingCtx] } } : {}) }, $(`.qbtn[data-id="${id}"]`) || $('[data-act="impulses"]'));
    ui.cravingCtx = null;
  },
  'gave-in': (t, id) => {
    clearInterval(swapTimer);
    const m = E.findMission(state, id);
    const k = m.impulse;
    const quit = state.missions.find((x) => x.quit === k && x.status === 'active');
    openSheet(`<h1>Registrar que cedeu?</h1>
      <p class="mt-s">${esc(E.LAPSE_NAME[k])}: registro honesto, <b>0 XP</b> — nada é descontado e o que você já conquistou continua.${quit ? ` “${esc(quit.name)}” de hoje fica fechado assim.` : ''}</p>
      <p class="small muted mt-s">Um deslize é temporário. Registrar mostra seus padrões; a próxima vontade é uma nova chance.</p>
      <button class="btn block ghost mt" data-act="relapse" data-id="${id}">Registrar</button>
      <button class="btn block quiet mt" data-act="craving" data-id="${id}">Voltar e tentar uma troca</button>`);
  },
  relapse: (t, id) => {
    if (!guard('rl' + id)) return;
    closeSheet();
    doLog({ missionId: id, relapse: true }, $(`.qbtn[data-id="${id}"]`) || $('[data-act="impulses"]'));
  },
  'free-log': () => freeLogSheet(),
  'free-save': () => {
    const sh = openSheetEl();
    const name = $('#fl-name', sh).value.trim();
    if (!name) { A.shake($('#fl-name', sh)); $('#fl-name', sh).focus(); toastText('Descreva o que você fez ou toque em uma sugestão.'); return; }
    const cat = picked($('#fl-cat', sh));
    closeSheet();
    doLog({ free: { name, cat } }, $('[data-act="free-log"]'));
  },

  'rv-effort': (t, id) => { commit(E.setReviewEffort(state, id, t.dataset.ws, t.dataset.e)); if ($('#wr-open')) weekReviewSheet(t.dataset.ws); },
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

  'ch-accept': (t) => { commit(E.setChallenge(state, weekStart(today()), JSON.parse(t.dataset.c), today())); toastText('Capítulo aberto! Ele conta o que você já registra — sem registro duplo.'); },
  'ch-edit': (t) => challengeSheet(t.dataset.ws || weekStart(today())),
  'ch-save': (t) => {
    const sh = openSheetEl();
    const a = $('#ch-a', sh).value, b = $('#ch-b', sh).value;
    if (a === b) { toastText('Escolha duas ações diferentes.'); return; }
    const c = { type: picked($('#ch-type', sh)) || 'dupla', a, b, n: Number(picked($('#ch-n', sh)) || 3) };
    const ws = t.dataset.ws || weekStart(today());
    closeSheet(); commit(E.setChallenge(state, ws, c, today()));
    toastText(ws > today() ? 'Capítulo da próxima semana escolhido.' : 'Capítulo aberto! Ele conta o que você já registra — sem registro duplo.');
  },
  'ch-remove': (t) => { closeSheet(); commit(E.setChallenge(state, t.dataset.ws || weekStart(today()), null)); toastText('Capítulo removido.'); },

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
  'rem-on': () => {
    const on = !E.reminderSettings(state).on;
    setReminders({ on });
    if (on) { try { window.CronicaAndroid.requestNotifications(); } catch {} }
  },
  'rem-opt': (t) => setReminders({ [t.dataset.k]: !E.reminderSettings(state)[t.dataset.k] }),
  'rem-android': () => { try { window.CronicaAndroid.openNotificationSettings(); } catch {} },
  'rem-ics': () => remindersToCalendar(),
  'ntfy-setup': () => pushSetupSheet(),
  'ntfy-copy': () => copyText(pushGet().topic || ''),
  'ntfy-test': async (t) => {
    t.disabled = true;
    try {
      await pushSend({ topic: pushGet().topic, title: 'Crônica', message: 'Teste: se você está vendo isto, os lembretes vão chegar.', tags: ['bell'] });
      toastText('Enviado. Chegou no ntfy?');
      const ok = $('#ntfy-ok'); if (ok) ok.hidden = false;
    } catch { toastText('Não foi possível enviar agora. Confira a internet e tente de novo.'); }
    t.disabled = false;
  },
  'ntfy-on': () => {
    pushSet({ ...pushGet(), on: true, sent: {}, ok: 0 });
    const next = structuredClone(state);
    next.settings = { ...next.settings, reminders: { ...E.reminderSettings(state), on: true } };
    if (commit(next, { noRender: true })) { syncReminders(true); settingsSheet(); toastText('Lembretes ligados.'); }
  },
  'ntfy-off': () => {
    pushSet({ ...pushGet(), on: false, sent: {} });
    settingsSheet();
    toastText('Desligado. O que já estava agendado para as próximas horas ainda pode tocar.');
  },
  'rem-ics-share': async () => { try { await navigator.share({ files: [remindersToCalendar.file], title: 'Lembretes do Crônica' }); } catch {} },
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
  'open-demo': () => { location.href = './?demo=1'; },
  'exit-demo': () => { location.href = './'; },
  wipe: () => openSheet(`<h1>Apagar dados deste aparelho</h1><p>Remove missões, registros e XP ${S.isDemo() ? 'da demonstração ' : ''}deste aparelho. Exporte um backup antes. Digite <b>APAGAR</b> para confirmar.</p>
    <input class="input mt" id="wipe-txt" autocomplete="off"><button class="btn block danger mt" data-act="wipe-ok">Apagar</button>`),
  'wipe-ok': () => {
    if ($('#wipe-txt', openSheetEl()).value.trim().toUpperCase() !== 'APAGAR') { A.shake($('#wipe-txt')); return; }
    closeSheet(); onb = null; persistOnb(); commit(E.emptyState());
  },
  'redo-onb': () => { closeSheet(); startOnboarding(state.profile); render(); },
  'choose-goal': () => { startOnboarding(state.profile); onb.step = 1; persistOnb(); render(); window.scrollTo(0, 0); },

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
    if (k === 'waterTarget') onb.p.waterTargetSet = true;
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
  'onb-ob': (t) => {
    const ob = (onb.p.obstacles ||= {});
    const arr = (ob[t.dataset.t] ||= []);
    const i = arr.indexOf(t.dataset.k);
    if (i >= 0) arr.splice(i, 1); else if (arr.length < 2) arr.push(t.dataset.k); else { A.shake(t); toastText('Até 2 por área. Toque em um para tirar.'); return; }
    onb.p.obstaclesAsked = true;
    persistOnb(); render();
  },
  'onb-track': (t) => { onb.p.track = { ...onb.p.track, [t.dataset.k]: !onb.p.track[t.dataset.k] }; persistOnb(); render(); },
  'onb-work': (t) => {
    const w = (onb.p.workFocus ||= [...E.WORK_DEFAULT]);
    const i = w.indexOf(t.dataset.v);
    if (i >= 0) w.splice(i, 1); else w.push(t.dataset.v);
    persistOnb(); render();
  },
  'onb-varia': (t) => { const k = t.dataset.k; onb.p[k] = !onb.p[k]; if (onb.p[k]) onb.p[k === 'offWakeVaries' ? 'wakeOff' : 'sleepOff'] = ''; persistOnb(); render(); },
  'onb-set-goal': (t) => {
    const g = (onb.p.goals ||= onb.p.goal ? [onb.p.goal] : []);
    const k = t.dataset.v, i = g.indexOf(k);
    if (i >= 0) g.splice(i, 1);
    else if (g.length < 3) g.push(k);
    else { A.shake(t); toastText('No máximo 3 objetivos. Toque em um para tirar.'); return; }
    onb.p.goal = g[0] || null;
    if (!onb.p.waterTargetSet) onb.p.waterTarget = g.length ? Math.max(...g.map((x) => E.GOALS[x].water)) : null; // não desfaz escolha manual
    persistOnb(); render();
  },
  'onb-swap': (t) => {
    const k = t.dataset.k; // chave do item original do plano (a missão trocada lembra de onde veio)
    onb.p.variants[k] = (onb.p.variants[k] || 0) + 1;
    persistOnb(); render();
  },
  'onb-remove': (t) => {
    const k = t.dataset.t, r = onb.p.removed, i = r.indexOf(k);
    if (i >= 0) r.splice(i, 1); else r.push(k);
    persistOnb(); render();
  },
};

boot();
