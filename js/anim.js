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

export function stamp(el) {
  if (!el || reduced()) return;
  el.classList.remove('stamped');
  void el.offsetWidth;
  el.classList.add('stamped');
}

export function shake(el) {
  if (!el || reduced()) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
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

// Anima a barra do atributo usando o XP real: se passar do limite, enche até
// o fim, celebra e recomeça do zero até o excedente.
export async function animateBar(barEl, lvEl, before, after, onLevel) {
  const b = levelInfo(before), a = levelInfo(after);
  const set = (pct, info) => {
    barEl.style.width = (pct * 100).toFixed(1) + '%';
    if (lvEl) lvEl.textContent = `Nv ${info.level} · ${info.into}/${XP_PER_LEVEL}`;
  };
  if (reduced()) {
    set(a.pct, a);
    if (a.level > b.level && onLevel) await onLevel(a.level);
    return;
  }
  barEl.style.transition = 'none';
  set(b.pct, b);
  void barEl.offsetWidth;
  barEl.style.transition = '';
  await wait(120);
  if (a.level > b.level) {
    for (let lv = b.level; lv < a.level; lv++) {
      barEl.style.width = '100%';
      if (lvEl) lvEl.textContent = `Nv ${lv} · ${XP_PER_LEVEL}/${XP_PER_LEVEL}`;
      await wait(650);
      if (onLevel) await onLevel(lv + 1);
      barEl.style.transition = 'none';
      barEl.style.width = '0%';
      void barEl.offsetWidth;
      barEl.style.transition = '';
      await wait(60);
    }
    set(a.pct, a);
  } else if (a.level < b.level) {
    // Desfazer que volta um nível: esvazia e reaparece no nível anterior.
    barEl.style.width = '0%';
    await wait(450);
    barEl.style.transition = 'none';
    barEl.style.width = '100%';
    void barEl.offsetWidth;
    barEl.style.transition = '';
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
    const petals = Array.from({ length: 8 }, (_, i) =>
      `<path class="petal" style="--r:${i * 45}deg" d="M115 58 L128 92 L115 104 L102 92 Z"/>`).join('');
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
          <text x="115" y="126" text-anchor="middle" font-family="Cinzel, Georgia, serif" font-weight="700" font-size="32" fill="#2a1a08">${sub?.level ?? ''}</text>
        </g>
      </svg>
      <div class="msg">${title}</div>
      <div class="sub">${sub?.text ?? 'Toque para continuar'}</div>
    </div>`;
    let done = false;
    const close = () => { if (done) return; done = true; el.remove(); resolve(); };
    el.addEventListener('click', close);
    root.appendChild(el);
    setTimeout(close, reduced() ? 1800 : 2600);
  });
}
