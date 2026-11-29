// Pure computations over a snapshot: { following, followers, pending, received, unfollowed, has }
// where each list is [{ u: username, ts: unix seconds (0 = unknown) }].

const setOf = (xs) => new Set(xs.map((e) => e.u));

export function lists(snap, keep = new Set()) {
  const fr = setOf(snap.followers);
  const fw = setOf(snap.following);
  const notFollowingBack = snap.following.filter((e) => !fr.has(e.u));
  const has = snap.has || {};
  return {
    notBack: notFollowingBack.filter((e) => !keep.has(e.u)),
    kept: notFollowingBack.filter((e) => keep.has(e.u)),
    fans: snap.followers.filter((e) => !fw.has(e.u)),
    pending: has.pending ? snap.pending : null,
    received: has.received ? snap.received : null,
    unfollowed: has.unfollowed ? snap.unfollowed : null,
  };
}

export function diff(prev, cur) {
  const pf = setOf(prev.followers), cf = setOf(cur.followers);
  const pw = setOf(prev.following), cw = setOf(cur.following);
  return {
    lostFollowers: prev.followers.filter((e) => !cf.has(e.u)),
    newFollowers: cur.followers.filter((e) => !pf.has(e.u)),
    startedFollowing: cur.following.filter((e) => !pw.has(e.u)),
    stoppedFollowing: prev.following.filter((e) => !cw.has(e.u)),
  };
}

export function stats(snap, keep = new Set()) {
  const fr = setOf(snap.followers);
  const fw = setOf(snap.following);
  const mutual = snap.following.filter((e) => fr.has(e.u)).length;
  const allNotBack = snap.following.filter((e) => !fr.has(e.u));
  const notBackList = allNotBack.filter((e) => !keep.has(e.u));
  const dated = notBackList.filter((e) => e.ts > 0).sort((a, b) => a.ts - b.ts);
  const following = snap.following.length;
  const followers = snap.followers.length;
  return {
    following,
    followers,
    mutual,
    notBack: notBackList.length,
    kept: allNotBack.length - notBackList.length,
    fans: snap.followers.filter((e) => !fw.has(e.u)).length,
    mutualPct: following ? Math.round((mutual / following) * 100) : 0,
    ratio: following ? Math.round((followers / following) * 100) / 100 : null,
    oldestNotBack: dated[0] || null,
  };
}

export function followsPerYear(entries) {
  const counts = new Map();
  for (const e of entries) {
    if (!(e.ts > 0)) continue;
    const y = new Date(e.ts * 1000).getUTCFullYear();
    counts.set(y, (counts.get(y) || 0) + 1);
  }
  if (!counts.size) return [];
  const years = [...counts.keys()];
  const out = [];
  for (let y = Math.min(...years); y <= Math.max(...years); y++) out.push({ year: y, n: counts.get(y) || 0 });
  return out;
}

export function sortEntries(entries, mode) {
  const xs = [...entries];
  if (mode === 'oldest' || mode === 'newest') {
    const dir = mode === 'oldest' ? 1 : -1;
    return xs.sort((a, b) => {
      if (!a.ts !== !b.ts) return a.ts ? -1 : 1; // unknown dates last
      return (a.ts - b.ts) * dir || a.u.localeCompare(b.u);
    });
  }
  return xs.sort((a, b) => a.u.localeCompare(b.u));
}

const csvCell = (s) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function toCSV(entries) {
  const rows = ['username,profile_url,date'];
  for (const e of entries) {
    const date = e.ts > 0 ? new Date(e.ts * 1000).toISOString().slice(0, 10) : '';
    rows.push([csvCell(e.u), `https://www.instagram.com/${encodeURIComponent(e.u)}/`, date].join(','));
  }
  return rows.join('\n') + '\n';
}

// Share of the smaller following list that also appears in the other (0..1).
export function overlap(a, b) {
  if (!a.length || !b.length) return 0;
  const sb = setOf(b);
  const common = a.filter((e) => sb.has(e.u)).length;
  return common / Math.min(a.length, b.length);
}
