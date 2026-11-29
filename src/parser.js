// Parsing of the Instagram "Download your information" export (JSON format).
// Pure functions: no DOM, no network.

function usernameFromHref(href) {
  if (typeof href !== 'string') return '';
  const m = href.match(/instagram\.com\/(?:_u\/)?([^/?#]+)/i);
  return m ? decodeURIComponent(m[1]) : '';
}

function entryUsername(entry) {
  const sld = Array.isArray(entry?.string_list_data) ? entry.string_list_data[0] : undefined;
  return (sld?.value || entry?.title || usernameFromHref(sld?.href) || '').trim().toLowerCase();
}

export function extractUsernames(json) {
  let list = [];
  if (Array.isArray(json)) list = json;
  else if (json && typeof json === 'object') {
    list = json.relationships_following || json.relationships_followers || [];
  }
  const out = new Set();
  for (const e of list) {
    const u = entryUsername(e);
    if (u) out.add(u);
  }
  return [...out];
}

const base = (name) => name.split('/').pop().toLowerCase();
const isFollowing = (b, ext) => b === `following.${ext}`;
const isFollowers = (b, ext) => new RegExp(`^followers(_\\d+)?\\.${ext}$`).test(b);

export function classifyFiles(files) {
  const following = new Set();
  const followers = new Set();
  let hasFollowing = false, hasFollowers = false, hasHtml = false;
  for (const f of files) {
    const b = base(f.name);
    if (isFollowing(b, 'html') || isFollowers(b, 'html')) { hasHtml = true; continue; }
    const fw = isFollowing(b, 'json'), fr = isFollowers(b, 'json');
    if (!fw && !fr) continue;
    let json;
    try { json = JSON.parse(f.text); } catch { throw new Error('BAD_JSON'); }
    const names = extractUsernames(json);
    if (fw) { hasFollowing = true; names.forEach((n) => following.add(n)); }
    else { hasFollowers = true; names.forEach((n) => followers.add(n)); }
  }
  if (!hasFollowing || !hasFollowers) {
    throw new Error(hasHtml && !hasFollowing && !hasFollowers ? 'HTML_EXPORT' : 'NO_FILES');
  }
  return { following: [...following], followers: [...followers] };
}

export function nonFollowers(following, followers) {
  const fr = new Set(followers);
  return following.filter((u) => !fr.has(u)).sort();
}
