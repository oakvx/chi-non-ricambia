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

  const touchAccount = (id, at) => {
    const accts = getAccounts().filter((a) => a.id !== id);
    accts.push({ id, lastAt: at });
    write(kv, P + 'accounts', accts);
  };
  // Drop the single oldest snapshot among other accounts (never their last one). Returns what was removed, or null.
  const dropOldestElsewhere = (id) => {
    let best = null;
    for (const a of getAccounts()) {
      if (a.id === id) continue;
      const xs = rawSnaps(a.id);
      if (xs.length > 1 && (!best || xs[0].at < best.xs[0].at)) best = { id: a.id, xs };
    }
    if (!best) return null;
    const removed = best.xs.shift();
    return write(kv, snapKey(best.id), best.xs) ? { id: best.id, removed } : null;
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
        // Same people: refresh date and optional lists, but don't create a new snapshot.
        all[all.length - 1] = encode(snap);
        const saved = write(kv, snapKey(id), all);
        if (saved) touchAccount(id, snap.at);
        return { prev: all.length > 1 ? decode(all[all.length - 2]) : null, duplicate: true, saved };
      }
      all.push(encode(snap));
      while (all.length > MAX_SNAPSHOTS) all.shift();
      let saved = write(kv, snapKey(id), all);
      // Free space: first this account's oldest snapshots, then other accounts' oldest ones.
      while (!saved && all.length > 1) { all.shift(); saved = write(kv, snapKey(id), all); }
      const dropped = [];
      while (!saved) {
        const d = dropOldestElsewhere(id);
        if (!d) break;
        dropped.push(d);
        saved = write(kv, snapKey(id), all);
      }
      // Nothing gained: put back what we removed from other accounts.
      if (!saved) for (const d of dropped.reverse()) write(kv, snapKey(d.id), [d.removed, ...rawSnaps(d.id)]);
      if (saved) touchAccount(id, snap.at);
      return { prev: last, duplicate: false, saved };
    },
    renameAccount(from, to) {
      if (from === to || rawSnaps(to).length || !rawSnaps(from).length) return false;
      const moves = [[snapKey(from), snapKey(to)], [`${P}keep.${from}`, `${P}keep.${to}`], [`${P}done.${from}`, `${P}done.${to}`]];
      for (const [a, b] of moves) {
        const v = kv.getItem(a);
        if (v == null) continue;
        try { kv.setItem(b, v); } catch { return false; }
      }
      for (const [a] of moves) { try { kv.removeItem(a); } catch { /* ignore */ } }
      const accts = getAccounts().map((x) => (x.id === from ? { ...x, id: to } : x));
      write(kv, P + 'accounts', accts);
      if (read(kv, P + 'last', null) === from) write(kv, P + 'last', to);
      return true;
    },
    getKeep: (id) => setFor('keep', id),
    setKeep: (id, set) => write(kv, `${P}keep.${id}`, [...set]),
    getDone(id) {
      const s = setFor('done', id);
      const legacy = read(kv, P + 'done', null);
      if (Array.isArray(legacy)) {
        legacy.forEach((u) => typeof u === 'string' && s.add(u));
        // Only drop the old key once the new one is safely written.
        if (write(kv, `${P}done.${id}`, [...s])) { try { kv.removeItem(P + 'done'); } catch { /* ignore */ } }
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
