import { diff } from '../analysis.js';
import { esc, avatar, profileUrl, fmtDate } from './dom.js';

const GROUPS = [
  ['lostFollowers', 'lost'],
  ['newFollowers', ''],
  ['stoppedFollowing', ''],
  ['startedFollowing', ''],
];

export function createChangesView(root, ctx) {
  function render() {
    const t = ctx.t;
    const opts = { day: 'numeric', month: 'short', year: 'numeric' };
    if (!ctx.prev) {
      root.innerHTML = `<h2>${esc(t('changesTitle'))}</h2><p class="note">${esc(t('changesNone'))}</p>`;
      return;
    }
    if (ctx.duplicate) {
      root.innerHTML = `<h2>${esc(t('changesTitle'))}</h2><p class="note">${esc(t('duplicateImport'))}</p>`;
      return;
    }
    const d = diff(ctx.prev, ctx.snap);
    const total = GROUPS.reduce((n, [k]) => n + d[k].length, 0);
    const head = `<h2>${esc(t('changesTitle'))}</h2>
      <p class="sub">${esc(t('changesSince', { from: fmtDate(ctx.lang, ctx.prev.at, opts), to: fmtDate(ctx.lang, ctx.snap.at, opts) }))}</p>
`;
    if (!total) { root.innerHTML = head + `<p class="empty">${esc(t('changesSame'))}</p>`; return; }
    root.innerHTML = head + GROUPS.map(([k, cls]) => {
      const xs = [...d[k]].sort((a, b) => a.u.localeCompare(b.u));
      if (!xs.length) return '';
      return `<section class="group ${cls}"><h3><span>${esc(t(k))}</span><span class="n">${xs.length}</span></h3>
        <ul class="list">${xs.map((e) => `<li class="row">${avatar(e.u)}<span class="who"><span class="name"><span>@${esc(e.u)}</span></span></span><span class="acts"><a class="btn open" href="${profileUrl(e.u)}" target="_blank" rel="noopener noreferrer">${esc(t('openProfile'))}</a></span></li>`).join('')}</ul></section>`;
    }).join('');
  }
  return { render };
}
