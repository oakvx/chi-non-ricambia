const KEY = 'ignf.done';

export function loadDone(store) {
  try {
    const v = JSON.parse(store.getItem(KEY));
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveDone(store, set) {
  try { store.setItem(KEY, JSON.stringify([...set])); } catch { /* storage unavailable (private mode) */ }
}
