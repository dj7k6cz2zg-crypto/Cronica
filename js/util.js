// Utilidades de data (sempre no fuso local do aparelho) e identificadores.

export const pad = (n) => String(n).padStart(2, '0');

export function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Meio-dia local evita problemas com horário de verão.
export function parseDay(k) {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function addDays(k, n) {
  const d = parseDay(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

export const weekday = (k) => parseDay(k).getDay(); // 0 = domingo

// Semana começa na segunda-feira.
export function weekStart(k) {
  return addDays(k, -((weekday(k) + 6) % 7));
}

export function diffDays(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / 86400000);
}

export function isDayKey(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && dayKey(parseDay(s)) === s;
}

export function uid(prefix = 'id') {
  const r = (typeof crypto !== 'undefined' && crypto.randomUUID)
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now().toString(36)}-${r}`;
}

// Hash estável (djb2) para gerar ids determinísticos de registros antigos.
export function hash(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const clone = (o) => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

export const WD_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
export const WD_LONG = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function fmtDayLong(k) {
  const d = parseDay(k);
  return `${WD_LONG[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
}
export function fmtDayShort(k) {
  const d = parseDay(k);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}
export function fmtTime(ts) {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// Lista de dias (seg→dom) em texto: "seg, qua e sex" / "todos os dias" / "seg a sex".
export function fmtDays(days) {
  const s = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (s.length === 7) return 'todos os dias';
  if (s.length === 5 && [1, 2, 3, 4, 5].every((d) => s.includes(d))) return 'seg a sex';
  if (s.length === 2 && s.includes(0) && s.includes(6)) return 'fins de semana';
  const names = s.map((d) => WD_SHORT[d].toLowerCase());
  if (names.length <= 1) return names.join('');
  return names.slice(0, -1).join(', ') + ' e ' + names[names.length - 1];
}

export function periodOf(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'manha';
  if (h >= 12 && h < 18) return 'tarde';
  return 'noite';
}

export const PERIOD_LABEL = { manha: 'manhã', tarde: 'tarde', noite: 'noite', qualquer: 'qualquer hora' };

export function stripAccents(s) {
  return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
