// Parsing of the Instagram "Download your information" export (JSON format).
// Pure functions: no DOM, no network.

function usernameFromHref(href) {
  if (typeof href !== 'string') return '';
  const m = href.match(/instagram\.com\/(?:_u\/)?([^/?#]+)/i);
  if (!m) return '';
  try { return decodeURIComponent(m[1]); } catch { return m[1]; }
}

function entryUsername(entry) {
  const sld = Array.isArray(entry?.string_list_data) ? entry.string_list_data[0] : undefined;
  return (sld?.value || entry?.title || usernameFromHref(sld?.href) || '').trim().toLowerCase();
}

// Returns null when the JSON shape is not one we recognise.
function listOf(json) {
  if (Array.isArray(json)) return json;
  if (json && typeof json === 'object') {
    for (const k of ['relationships_following', 'relationships_followers']) {
      if (Array.isArray(json[k])) return json[k];
    }
  }
  return null;
}

function namesOf(list) {
  const out = new Set();
  for (const e of list) {
    const u = entryUsername(e);
    if (u) out.add(u);
  }
  return [...out];
}

export function extractUsernames(json) {
  return namesOf(listOf(json) || []);
}

const base = (name) => name.split('/').pop().toLowerCase();
const isFollowing = (b, ext) => b === `following.${ext}`;
const isFollowers = (b, ext) => new RegExp(`^followers(_\\d+)?\\.${ext}$`).test(b);

export function classifyFiles(files) {
  const following = new Set();
  const followers = new Set();
  let hasFollowing = false, hasFollowers = false, hasHtml = false, hasUnknown = false;
  for (const f of files) {
    const b = base(f.name);
    if (isFollowing(b, 'html') || isFollowers(b, 'html')) { hasHtml = true; continue; }
    const fw = isFollowing(b, 'json'), fr = isFollowers(b, 'json');
    if (!fw && !fr) continue;
    let json;
    try { json = JSON.parse(f.text); } catch { throw new Error('BAD_JSON'); }
    const list = listOf(json);
    // An unrecognised shape must not count as "file present": an empty followers
    // list would wrongly flag every followed account as a non-follower.
    if (!list) { hasUnknown = true; continue; }
    const names = namesOf(list);
    if (fw) { hasFollowing = true; names.forEach((n) => following.add(n)); }
    else { hasFollowers = true; names.forEach((n) => followers.add(n)); }
  }
  if (!hasFollowing || !hasFollowers) {
    if (hasUnknown) throw new Error('UNKNOWN_FORMAT');
    throw new Error(hasHtml && !hasFollowing && !hasFollowers ? 'HTML_EXPORT' : 'NO_FILES');
  }
  return { following: [...following], followers: [...followers] };
}

export function nonFollowers(following, followers) {
  const fr = new Set(followers);
  return following.filter((u) => !fr.has(u)).sort();
}
