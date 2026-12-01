// Persistência local. Dados reais e demonstração ficam em chaves separadas.
import { emptyState, parseBackup, mergeState, upgradeState } from './engine.js';

export const KEY = 'cronica-v2';
export const DEMO_KEY = 'cronica-demo';
export const LEGACY_KEY = 'trilha-v1';

export const isDemo = () => new URLSearchParams(location.search).has('demo');
const activeKey = () => (isDemo() ? DEMO_KEY : KEY);

function safeGet(k) {
  try { return localStorage.getItem(k); } catch { return null; }
}

export function load() {
  const raw = safeGet(activeKey());
  if (raw) {
    try {
      const st = JSON.parse(raw);
      if (st && st.app === 'cronica' && Array.isArray(st.logs)) return { state: upgradeState({ ...emptyState(), ...st }), fresh: false };
    } catch { /* cai para estado vazio, sem apagar o bruto */ try { localStorage.setItem(activeKey() + '-corrompido-' + Date.now(), raw); } catch {} }
  }
  let state = { ...emptyState(), upgraded: 3 };
  // Mesmo domínio da Trilha? Migra de verdade, sem apagar a chave antiga.
  if (!isDemo()) {
    const old = safeGet(LEGACY_KEY);
    if (old) {
      const p = parseBackup(old);
      if (p.ok) {
        state = mergeState(state, p.state).state;
        state.migration = { ...(state.migration || {}), from: 'trilha-v1', auto: true, at: Date.now() };
      }
    }
  }
  return { state, fresh: true };
}

export function save(state) {
  try {
    localStorage.setItem(activeKey(), JSON.stringify(state));
    return true;
  } catch (e) {
    console.error('Falha ao salvar', e);
    return false;
  }
}

export function hasLegacyHere() {
  return !!safeGet(LEGACY_KEY);
}

export async function requestPersistence() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {}
}
