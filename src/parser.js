// Parsing of the Instagram "Download your information" export (JSON format).
// Pure functions: no DOM, no network.

function usernameFromHref(href) {
  if (typeof href !== 'string') return '';
  const m = href.match(/instagram\.com\/(?:_u\/)?([^/?#]+)/i);
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

function entryOf(entry) {
  const sld = Array.isArray(entry?.string_list_data) ? entry.string_list_data[0] : undefined;
  const u = (sld?.value || entry?.title || usernameFromHref(sld?.href) || '').trim().toLowerCase();
  const ts = Number(sld?.timestamp) || 0;
  return { u, ts };
}

const KNOWN_KEYS = [
  'relationships_following',
  'relationships_followers',
  'relationships_follow_requests_sent',
  'relationships_follow_requests_received',
  'relationships_unfollowed_users',
  'relationships_permanent_follow_requests',
];

// Returns null when the JSON shape is not one we recognise.
function listOf(json) {
  if (Array.isArray(json)) return json;
  if (json && typeof json === 'object') {
    for (const k of KNOWN_KEYS) if (Array.isArray(json[k])) return json[k];
  }
  return null;
}

function entriesOf(list) {
  const seen = new Map();
  for (const raw of list) {
    const e = entryOf(raw);
    if (e.u && !seen.has(e.u)) seen.set(e.u, e);
  }
  return [...seen.values()];
}

export function extractUsernames(json) {
  return entriesOf(listOf(json) || []).map((e) => e.u);
}

const base = (name) => name.split('/').pop().toLowerCase();
const KINDS = {
  following: /^following\.json$/,
  followers: /^followers(_\d+)?\.json$/,
  pending: /^pending_follow_requests\.json$/,
  received: /^follow_requests_you['’]ve_received\.json$/,
  unfollowed: /^recently_unfollowed_profiles\.json$/,
};
const HTML_RE = /^(following|followers(_\d+)?)\.html$/;
const PREFERRED = /followers_and_following\//i;

function kindOf(name) {
  const b = base(name);
  for (const [k, re] of Object.entries(KINDS)) if (re.test(b)) return k;
  return null;
}

export function parseExport(files) {
  let hasHtml = false;
  const byKind = {};
  for (const f of files) {
    if (HTML_RE.test(base(f.name))) { hasHtml = true; continue; }
    const k = kindOf(f.name);
    if (k) (byKind[k] ||= []).push(f);
  }
  const out = { following: [], followers: [], pending: [], received: [], unfollowed: [] };
  const found = {};
  let hasUnknown = false;
  for (const [k, group] of Object.entries(byKind)) {
    // Prefer the real Instagram folder when same-named files exist elsewhere (e.g. Threads).
    const pref = group.filter((f) => PREFERRED.test(f.name));
    const use = pref.length ? pref : group;
    const merged = new Map();
    for (const f of use) {
      let json;
      try { json = JSON.parse(f.text); } catch { throw new Error('BAD_JSON'); }
      const list = listOf(json);
      // An unrecognised shape must not count as "file present": an empty followers
      // list would wrongly flag every followed account as a non-follower.
      if (!list) { hasUnknown = true; continue; }
      found[k] = true;
      for (const e of entriesOf(list)) if (!merged.has(e.u)) merged.set(e.u, e);
    }
    out[k] = [...merged.values()];
  }
  if (!found.following || !found.followers) {
    if (hasUnknown) throw new Error('UNKNOWN_FORMAT');
    throw new Error(hasHtml && !byKind.following && !byKind.followers ? 'HTML_EXPORT' : 'NO_FILES');
  }
  out.has = { pending: !!found.pending, received: !!found.received, unfollowed: !!found.unfollowed };
  return out;
}

export function classifyFiles(files) {
  const r = parseExport(files);
  return { following: r.following.map((e) => e.u), followers: r.followers.map((e) => e.u) };
}

export function nonFollowers(following, followers) {
  const fr = new Set(followers);
  return following.filter((u) => !fr.has(u)).sort();
}

export function accountFromFilename(name) {
  const m = /^instagram-(.+?)-\d{4}-\d{2}-\d{2}-/i.exec(base(name || ''));
  return m ? m[1].toLowerCase() : null;
}

export function isZipBytes(bytes) {
  return !!bytes && bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}
