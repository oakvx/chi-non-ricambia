// Device-local persistence over a localStorage-like key/value store.
// All keys are prefixed "ignf.". Data is per Instagram account.

const P = 'ignf.';
const MAX_SNAPSHOTS = 12;
const DEFAULT_SETTINGS = { remember: true, theme: 'auto', lang: null };

export function memoryKV(quota = Infinity) {
  const d = new Map();
  const size = () => [...d.values()].reduce((n, v) => n + v.length, 0);
  return {
    getItem: (k) => (d.has(k) ? d.get(k) : null),
    setItem(k, v) {
      v = String(v);
      const next = size() - (d.get(k)?.length || 0) + v.length;
      if (next > quota) { const e = new Error('QuotaExceededError'); e.name = 'QuotaExceededError'; throw e; }
      d.set(k, v);
    },
    removeItem: (k) => { d.delete(k); },
    key: (i) => [...d.keys()][i] ?? null,
    get length() { return d.size; },
  };
}

function read(kv, key, fallback) {
  try {
    const raw = kv.getItem(key);
    if (raw == null) return fallback;
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch { return fallback; }
}

function write(kv, key, value) {
  try { kv.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export function loadSettings(kv) {
  const s = read(kv, P + 'settings', {});
  return { ...DEFAULT_SETTINGS, ...(s && typeof s === 'object' ? s : {}) };
}

export function saveSettings(kv, s) {
  write(kv, P + 'settings', { ...DEFAULT_SETTINGS, ...s });
}

// Compact encoding: entries as [u, ts] pairs.
const pack = (xs) => xs.map((e) => (e.ts ? [e.u, e.ts] : [e.u]));
const unpack = (xs) => (Array.isArray(xs) ? xs : []).map((p) => ({ u: String(p[0]), ts: Number(p[1]) || 0 }));
const encode = (s) => ({ at: s.at, fw: pack(s.following), fr: pack(s.followers), p: pack(s.pending || []), r: pack(s.received || []), x: pack(s.unfollowed || []), has: s.has || {} });
const decode = (c) => ({
  at: c.at, following: unpack(c.fw), followers: unpack(c.fr), pending: unpack(c.p), received: unpack(c.r), unfollowed: unpack(c.x),
  has: { pending: !!c.has?.pending, received: !!c.has?.received, unfollowed: !!c.has?.unfollowed },
});
const sig = (s) => JSON.stringify([s.following.map((e) => e.u).sort(), s.followers.map((e) => e.u).sort()]);

export function createStore(kv) {
  const snapKey = (id) => `${P}snaps.${id}`;
  const rawSnaps = (id) => {
    const v = read(kv, snapKey(id), []);
    return Array.isArray(v) ? v.filter((c) => c && typeof c === 'object' && 'at' in c) : [];
  };
  const getAccounts = () => {
    const v = read(kv, P + 'accounts', []);
    return Array.isArray(v) ? v.filter((a) => a && typeof a.id === 'string') : [];
  };
  const setFor = (kind, id) => {
    const v = read(kv, `${P}${kind}.${id}`, []);
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  };

  const api = {
    accounts() {
      return getAccounts().sort((a, b) => b.lastAt - a.lastAt);
    },
    snapshots(id) {
      return rawSnaps(id).map(decode);
    },
    latest(id) {
      const all = rawSnaps(id);
      return all.length ? decode(all[all.length - 1]) : null;
    },
    addSnapshot(id, snap) {
      const all = rawSnaps(id);
      const last = all.length ? decode(all[all.length - 1]) : null;
      if (last && sig(last) === sig(snap)) {
        return { prev: all.length > 1 ? decode(all[all.length - 2]) : null, duplicate: true, saved: true };
      }
      all.push(encode(snap));
      while (all.length > MAX_SNAPSHOTS) all.shift();
      let saved = write(kv, snapKey(id), all);
      while (!saved && all.length > 1) { all.shift(); saved = write(kv, snapKey(id), all); }
      const accts = getAccounts().filter((a) => a.id !== id);
      accts.push({ id, lastAt: snap.at });
      write(kv, P + 'accounts', accts);
      return { prev: last, duplicate: false, saved };
    },
    getKeep: (id) => setFor('keep', id),
    setKeep: (id, set) => write(kv, `${P}keep.${id}`, [...set]),
    getDone(id) {
      const s = setFor('done', id);
      const legacy = read(kv, P + 'done', null);
      if (Array.isArray(legacy)) {
        legacy.forEach((u) => typeof u === 'string' && s.add(u));
        write(kv, `${P}done.${id}`, [...s]);
        try { kv.removeItem(P + 'done'); } catch { /* ignore */ }
      }
      return s;
    },
    setDone: (id, set) => write(kv, `${P}done.${id}`, [...set]),
    pruneDone(id, followingSet) {
      const s = api.getDone(id);
      for (const u of [...s]) if (!followingSet.has(u)) s.delete(u);
      api.setDone(id, s);
    },
    today(date) {
      const t = read(kv, P + 'today', {});
      return t && t.date === date ? Number(t.n) || 0 : 0;
    },
    incToday(date) {
      const n = api.today(date) + 1;
      write(kv, P + 'today', { date, n });
      return n;
    },
    getLast: () => read(kv, P + 'last', null),
    setLast: (id) => write(kv, P + 'last', id),
    clearAll() {
      const keys = [];
      for (let i = 0; i < kv.length; i++) { const k = kv.key(i); if (k && k.startsWith(P) && k !== P + 'settings') keys.push(k); }
      keys.forEach((k) => { try { kv.removeItem(k); } catch { /* ignore */ } });
    },
  };
  return api;
}
