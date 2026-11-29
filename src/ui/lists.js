import { lists, sortEntries, toCSV } from '../analysis.js';
import { esc, avatar, profileUrl, fmtDate, debounce, toast, copyText, downloadBlob } from './dom.js';

const TABS = ['notBack', 'fans', 'pending', 'received', 'unfollowed', 'kept'];
const TAB_LABEL = { notBack: 'listNotBack', fans: 'listFans', pending: 'listPending', received: 'listReceived', unfollowed: 'listUnfollowed', kept: 'listKept' };
const TAB_DESC = { notBack: 'descNotBack', fans: 'descFans', pending: 'descPending', received: 'descReceived', unfollowed: 'descUnfollowed', kept: 'descKept' };
const PAGE = 250;

const ICON_PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const ICON_PIN_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

export function createListsView(root, ctx) {
  const st = { tab: 'notBack', q: '', sort: 'az', hideDone: false, limit: PAGE };

  function data() {
    return lists(ctx.snap, ctx.keep);
  }

  function visible(all) {
    const q = st.q.trim().toLowerCase().replace(/^@/, '');
    let xs = all || [];
    if (q) xs = xs.filter((e) => e.u.includes(q));
    if (st.tab === 'notBack' && st.hideDone) xs = xs.filter((e) => !ctx.done.has(e.u));
    return sortEntries(xs, st.sort);
  }

  function rowHTML(e) {
    const t = ctx.t;
    const u = e.u;
    const isDone = st.tab === 'notBack' && ctx.done.has(u);
    const since = e.ts ? `<span class="sub">${esc(t('since', { date: fmtDate(ctx.lang, e.ts) }))}</span>` : '';
    let acts = `<a class="btn open" href="${profileUrl(u)}" target="_blank" rel="noopener noreferrer">${esc(t('openProfile'))}</a>`;
    if (st.tab === 'notBack') {
      acts += `<button type="button" class="btn act-done" aria-pressed="${isDone}">${isDone ? esc(t('undo')) : '✓ ' + esc(t('markDone'))}</button>`;
      acts += `<button type="button" class="btn icon ghost act-keep" aria-label="${esc(t('keep'))}" title="${esc(t('keep'))}">${ICON_PIN}</button>`;
    } else if (st.tab === 'kept') {
      acts += `<button type="button" class="btn icon act-unkeep" aria-label="${esc(t('unkeep'))}" title="${esc(t('unkeep'))}">${ICON_PIN_ON}</button>`;
    }
    return `<li class="row${isDone ? ' done' : ''}" data-u="${encodeURIComponent(u)}">${avatar(u)}<span class="who"><span class="name"><span>@${esc(u)}</span></span>${since}</span><span class="acts">${acts}</span></li>`;
  }

  function progressHTML(d) {
    if (st.tab !== 'notBack') return '';
    const total = d.notBack.length;
    if (!total) return '';
    const n = d.notBack.filter((e) => ctx.done.has(e.u)).length;
    return `<p class="progress">${esc(ctx.t('doneCount', { n, total }))}</p><div class="bar"><i data-w="${Math.round((n / total) * 100)}"></i></div>`;
  }

  function render() {
    const t = ctx.t;
    const d = data();
    const all = d[st.tab];
    const chips = TABS.map((k) => {
      const v = d[k];
      if (k === 'kept' && !v.length) return '';
      const n = v ? v.length : '–';
      return `<button type="button" class="chip" data-tab="${k}" aria-pressed="${st.tab === k}">${esc(t(TAB_LABEL[k]))} <span class="n">${n}</span></button>`;
    }).join('');

    let body;
    if (all === null) {
      body = `<p class="note">${esc(t('notIncluded'))}</p>`;
    } else {
      const xs = visible(all);
      const shown = xs.slice(0, st.limit);
      const emptyMsg = all.length === 0 ? (st.tab === 'notBack' ? t('emptyNotBack') : t('empty')) : t('noMatch');
      body = `
        <div class="tools">
          <div class="tools-row main">
            <input class="search" type="search" autocomplete="off" placeholder="${esc(t('search'))}" aria-label="${esc(t('search'))}" value="${esc(st.q)}">
            <select class="select sort" aria-label="${esc(t('sortLabel'))}">
              <option value="az"${st.sort === 'az' ? ' selected' : ''}>${esc(t('sortAz'))}</option>
              <option value="oldest"${st.sort === 'oldest' ? ' selected' : ''}>${esc(t('sortOldest'))}</option>
              <option value="newest"${st.sort === 'newest' ? ' selected' : ''}>${esc(t('sortNewest'))}</option>
            </select>
          </div>
          <div class="tools-row">
            ${st.tab === 'notBack' ? `<label class="check"><input type="checkbox" class="hide-done"${st.hideDone ? ' checked' : ''}> ${esc(t('hideDone'))}</label>` : ''}
            <button type="button" class="link-btn act-copy">${esc(t('copy'))}</button>
            <button type="button" class="link-btn act-csv">${esc(t('csv'))}</button>
          </div>
          ${progressHTML(d)}
        </div>
        <ul class="list">${shown.map(rowHTML).join('')}</ul>
        ${shown.length ? '' : `<p class="empty">${esc(emptyMsg)}</p>`}
        ${xs.length > shown.length ? `<button type="button" class="btn ghost more">${esc(t('showMore', { n: Math.min(PAGE, xs.length - shown.length) }))}</button>` : ''}`;
    }

    root.innerHTML = `
      <div class="chips" role="group">${chips}</div>
      <div class="list-head"><h2>${esc(t(TAB_LABEL[st.tab]))}</h2><p>${esc(t(TAB_DESC[st.tab]))}</p></div>
      ${body}`;
    applyBars();
  }

  function applyBars() {
    root.querySelectorAll('.bar i[data-w]').forEach((i) => { i.style.width = i.dataset.w + '%'; });
  }

  function refreshListOnly() {
    // Re-render keeping focus in the search box.
    const search = root.querySelector('.search');
    const pos = search ? search.selectionStart : null;
    const focused = document.activeElement === search;
    render();
    if (focused) {
      const s = root.querySelector('.search');
      s.focus();
      if (pos != null) s.setSelectionRange(pos, pos);
    }
  }

  function updateProgress() {
    const d = data();
    const tools = root.querySelector('.tools');
    if (!tools) return;
    tools.querySelectorAll('.progress, .bar').forEach((n) => n.remove());
    tools.insertAdjacentHTML('beforeend', progressHTML(d));
    applyBars();
  }

  const onSearch = debounce(() => { st.limit = PAGE; refreshListOnly(); }, 120);

  root.addEventListener('input', (ev) => {
    if (ev.target.matches('.search')) { st.q = ev.target.value; onSearch(); }
  });
  root.addEventListener('change', (ev) => {
    if (ev.target.matches('.sort')) { st.sort = ev.target.value; st.limit = PAGE; render(); }
    if (ev.target.matches('.hide-done')) { st.hideDone = ev.target.checked; st.limit = PAGE; render(); }
  });
  root.addEventListener('click', async (ev) => {
    const chip = ev.target.closest('.chip');
    if (chip) { st.tab = chip.dataset.tab; st.q = ''; st.limit = PAGE; render(); return; }
    if (ev.target.closest('.more')) { st.limit += PAGE; render(); return; }
    if (ev.target.closest('.act-copy') || ev.target.closest('.act-csv')) {
      const all = data()[st.tab] || [];
      const xs = visible(all);
      if (ev.target.closest('.act-copy')) {
        if (await copyText(xs.map((e) => '@' + e.u).join('\n'))) toast(ctx.t('copied'));
      } else {
        downloadBlob(new Blob([toCSV(xs)], { type: 'text/csv' }), `${st.tab}-${ctx.account}.csv`);
      }
      return;
    }
    const row = ev.target.closest('.row');
    if (!row) return;
    const u = decodeURIComponent(row.dataset.u);
    if (ev.target.closest('.act-done')) {
      if (ctx.done.has(u)) ctx.done.delete(u); else ctx.done.add(u);
      ctx.saveDone();
      const isDone = ctx.done.has(u);
      if (isDone && st.hideDone) { row.remove(); updateProgress(); return; }
      row.classList.toggle('done', isDone);
      const b = row.querySelector('.act-done');
      b.setAttribute('aria-pressed', String(isDone));
      b.textContent = isDone ? ctx.t('undo') : '✓ ' + ctx.t('markDone');
      updateProgress();
    } else if (ev.target.closest('.act-keep')) {
      ctx.keep.add(u);
      ctx.saveKeep();
      render();
      toast(ctx.t('keptToast', { u }), { label: ctx.t('undo'), run: () => { ctx.keep.delete(u); ctx.saveKeep(); render(); } });
    } else if (ev.target.closest('.act-unkeep')) {
      ctx.keep.delete(u);
      ctx.saveKeep();
      if (!ctx.keep.size) st.tab = 'notBack';
      render();
    }
  });

  return { render, reset() { st.tab = 'notBack'; st.q = ''; st.limit = PAGE; } };
}
