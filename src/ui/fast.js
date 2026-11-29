import { lists, sortEntries } from '../analysis.js';
import { esc, avatar, profileUrl, fmtDate, todayStr } from './dom.js';

const PAUSE_EVERY = 30;

export function createFastView(root, ctx) {
  const st = { sort: 'oldest', skipped: new Set(), awaiting: false, session: 0, paused: false };

  const queue = () => sortEntries(lists(ctx.snap, ctx.keep).notBack, st.sort)
    .filter((e) => !ctx.done.has(e.u) && !st.skipped.has(e.u));

  function render() {
    const t = ctx.t;
    const q = queue();
    const today = ctx.store.today(todayStr());
    const meta = `<div class="fast-meta"><span>${esc(t('fastLeft', { n: q.length }))}</span><span>${esc(t('fastToday', { n: today }))}</span></div>`;
    let card;
    if (st.paused) {
      card = `<div class="card pause"><p>${esc(t('fastPause', { n: st.session }))}</p><button type="button" class="big primary act-resume">${esc(t('fastPauseOk'))}</button></div>`;
    } else if (!q.length) {
      card = `<div class="card"><p class="ask">${esc(t('fastDone'))}</p>${st.skipped.size ? `<button type="button" class="big act-unskip">${esc(t('fastSkipped', { n: st.skipped.size }))}</button>` : ''}</div>`;
    } else {
      const e = q[0];
      const since = e.ts ? `<span class="sub">${esc(t('since', { date: fmtDate(ctx.lang, e.ts) }))}</span>` : '';
      const ask = st.awaiting
        ? `<p class="ask">${esc(t('fastAsk', { u: e.u }))}</p>
           <div class="big-row"><button type="button" class="big primary act-yes">${esc(t('fastYes'))}</button><button type="button" class="big act-keep">${esc(t('fastKeep'))}</button></div>`
        : '';
      card = `<div class="card" data-u="${encodeURIComponent(e.u)}">
          ${avatar(e.u)}
          <span class="name">@${esc(e.u)}</span>${since}
          ${st.awaiting ? ask : `<a class="big primary act-open" href="${profileUrl(e.u)}" target="_blank" rel="noopener noreferrer">${esc(t('fastOpen'))}</a>`}
          <span class="tools-row">${st.awaiting ? `<a class="link-btn act-open" href="${profileUrl(e.u)}" target="_blank" rel="noopener noreferrer">${esc(t('fastReopen'))}</a>` : ''}<button type="button" class="link-btn act-skip">${esc(t('fastSkip'))}</button></span>
        </div>`;
    }
    root.innerHTML = `
      <div class="fast">
        <div><h2>${esc(t('fastTitle'))}</h2><p class="sub">${esc(t('fastIntro'))}</p></div>
        <label class="fast-from">${esc(t('fastFrom'))}
          <select class="select fast-sort">
            <option value="oldest"${st.sort === 'oldest' ? ' selected' : ''}>${esc(t('sortOldest'))}</option>
            <option value="newest"${st.sort === 'newest' ? ' selected' : ''}>${esc(t('sortNewest'))}</option>
            <option value="az"${st.sort === 'az' ? ' selected' : ''}>${esc(t('sortAz'))}</option>
          </select>
        </label>
        ${meta}
        ${card}
      </div>`;
  }

  function current() {
    const c = root.querySelector('.card[data-u]');
    return c ? decodeURIComponent(c.dataset.u) : null;
  }

  root.addEventListener('change', (ev) => {
    if (ev.target.matches('.fast-sort')) { st.sort = ev.target.value; st.awaiting = false; render(); }
  });
  root.addEventListener('click', (ev) => {
    const u = current();
    if (ev.target.closest('.act-open')) {
      // Let the link open; then ask on next paint.
      setTimeout(() => { st.awaiting = true; render(); root.querySelector('.card')?.scrollIntoView({ block: 'nearest' }); }, 50);
      return;
    }
    if (ev.target.closest('.act-resume')) { st.paused = false; render(); return; }
    if (ev.target.closest('.act-unskip')) { st.skipped.clear(); render(); return; }
    if (!u) return;
    if (ev.target.closest('.act-yes')) {
      ctx.done.add(u);
      ctx.saveDone();
      ctx.store.incToday(todayStr());
      st.session++;
      st.awaiting = false;
      if (st.session % PAUSE_EVERY === 0) st.paused = true;
      render();
    } else if (ev.target.closest('.act-keep')) {
      ctx.keep.add(u);
      ctx.saveKeep();
      st.awaiting = false;
      render();
    } else if (ev.target.closest('.act-skip')) {
      st.skipped.add(u);
      st.awaiting = false;
      render();
    }
  });

  return { render, reset() { st.skipped.clear(); st.awaiting = false; st.paused = false; st.session = 0; } };
}
