// Animações de recompensa. Tudo respeita "Reduzir Movimento".
import { levelInfo, XP_PER_LEVEL } from './engine.js';

let reduceOverride = false;
export function setReduce(v) {
  reduceOverride = v;
  document.documentElement.classList.toggle('reduce-motion', !!v);
}
export function reduced() {
  return reduceOverride || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function restart(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

export function stamp(el) {
  if (el && !reduced()) restart(el, 'stamped');
}

export function shake(el) {
  if (el && !reduced()) restart(el, 'shake');
}

// Faíscas douradas saindo do selo.
export function burst(el, n = 12) {
  if (!el || reduced()) return;
  const r = el.getBoundingClientRect();
  const root = document.getElementById('fx-root');
  for (let i = 0; i < n; i++) {
    const s = document.createElement('i');
    s.className = 'spark';
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const d = 28 + Math.random() * 26;
    s.style.left = r.left + r.width / 2 + 'px';
    s.style.top = r.top + r.height / 2 + 'px';
    s.style.setProperty('--dx', Math.cos(a) * d + 'px');
    s.style.setProperty('--dy', Math.sin(a) * d + 'px');
    s.style.animationDelay = Math.random() * 60 + 'ms';
    root.appendChild(s);
    setTimeout(() => s.remove(), 800);
  }
}

export function floatXP(el, text) {
  if (!el || reduced()) return;
  const r = el.getBoundingClientRect();
  const f = document.createElement('div');
  f.className = 'floatxp';
  f.textContent = text;
  f.style.left = r.left + r.width / 2 + 'px';
  f.style.top = r.top - 4 + 'px';
  document.getElementById('fx-root').appendChild(f);
  setTimeout(() => f.remove(), 1200);
}

export function countUp(el, from, to, ms = 650, fmt = (v) => v) {
  if (!el) return;
  if (reduced() || from === to) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(Math.round(from + (to - from) * e));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// Barra do atributo com o XP real: se passar do limite, enche, celebra e recomeça.
export async function animateBar(barEl, lvEl, before, after, onLevel) {
  const b = levelInfo(before), a = levelInfo(after);
  const set = (pct, info) => {
    barEl.style.width = (pct * 100).toFixed(1) + '%';
    if (lvEl) lvEl.textContent = `Nv ${info.level} · ${info.into}/${XP_PER_LEVEL}`;
  };
  const snap = (w) => { barEl.style.transition = 'none'; barEl.style.width = w; void barEl.offsetWidth; barEl.style.transition = ''; };
  if (reduced()) {
    set(a.pct, a);
    if (a.level > b.level && onLevel) for (let lv = b.level + 1; lv <= a.level; lv++) await onLevel(lv);
    return;
  }
  snap((b.pct * 100).toFixed(1) + '%');
  await wait(140);
  if (a.level > b.level) {
    for (let lv = b.level; lv < a.level; lv++) {
      barEl.style.width = '100%';
      if (lvEl) lvEl.textContent = `Nv ${lv} · ${XP_PER_LEVEL}/${XP_PER_LEVEL}`;
      barEl.parentElement?.classList.add('full');
      await wait(650);
      barEl.parentElement?.classList.remove('full');
      if (onLevel) await onLevel(lv + 1);
      snap('0%');
      await wait(60);
    }
    set(a.pct, a);
  } else if (a.level < b.level) {
    barEl.style.width = '0%';
    await wait(450);
    snap('100%');
    await wait(40);
    set(a.pct, a);
  } else set(a.pct, a);
}

// Runa de bronze que se abre em ouro.
export function levelUp(title, sub) {
  return new Promise((resolve) => {
    const root = document.getElementById('fx-root');
    const el = document.createElement('div');
    el.className = 'levelup';
    el.setAttribute('role', 'alert');
    const petals = Array.from({ length: 8 }, (_, i) => `<path class="petal" style="--r:${i * 45}deg" d="M115 58 L128 92 L115 104 L102 92 Z"/>`).join('');
    const runes = Array.from({ length: 12 }, (_, i) => {
      const a = (i * 30 * Math.PI) / 180, x = 115 + Math.cos(a) * 96, y = 115 + Math.sin(a) * 96;
      const g = ['M-4 -5 L0 5 L4 -5', 'M-4 5 L0 -5 L4 5 M-2 0 H2', 'M0 -6 V6 M0 -2 L4 -5', 'M-4 -4 L4 4 M4 -4 L-4 4'][i % 4];
      return `<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${i * 30 + 90})" d="${g}" stroke-width="1.6" fill="none"/>`;
    }).join('');
    el.innerHTML = `<div class="box">
      <svg viewBox="0 0 230 230" aria-hidden="true">
        <g class="rays" stroke="#ecd18c" stroke-width="2" opacity="0">${Array.from({ length: 16 }, (_, i) => `<path transform="rotate(${i * 22.5} 115 115)" d="M115 6 V26"/>`).join('')}</g>
        <g class="ring-outer" fill="none">
          <circle cx="115" cy="115" r="108" stroke-width="3"/>
          <circle cx="115" cy="115" r="84" stroke-width="1.5" stroke-dasharray="3 5"/>
          ${runes}
        </g>
        ${petals}
        <g class="core">
          <circle cx="115" cy="115" r="38" fill="url(#g-gold)" stroke="#f6e2a6" stroke-width="2"/>
          <circle cx="115" cy="115" r="31" fill="none" stroke="#6e4520" stroke-width="1.5"/>
          ${/^[a-z]+$/.test(String(sub?.icon || '')) ? `<use href="#i-${sub.icon}" x="96" y="96" width="38" height="38" fill="none" stroke="#2a1a08" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` : `<text x="115" y="126" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-weight="700" font-size="32" fill="#2a1a08">${/^(\d{1,3}|✓|★)$/.test(String(sub?.level)) ? sub.level : ''}</text>`}
        </g>
      </svg>
      <div class="msg"></div>
      <div class="sub"></div>
    </div>`;
    el.querySelector('.msg').textContent = title;
    el.querySelector('.sub').textContent = sub?.text ?? 'Toque para continuar';
    let done = false;
    const close = () => {
      if (done) return;
      done = true;
      if (reduced()) { el.remove(); resolve(); return; }
      el.classList.add('out');
      setTimeout(() => { el.remove(); resolve(); }, 220);
    };
    el.addEventListener('click', close);
    root.appendChild(el);
    setTimeout(close, reduced() ? 1800 : 2600);
  });
}
