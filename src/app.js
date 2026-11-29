import { parseExport, accountFromFilename, isZipBytes } from './parser.js';
import { pickLang, t as tr } from './i18n.js';
import { createStore, memoryKV, loadSettings, saveSettings } from './store.js';
import { diff, overlap } from './analysis.js';
import { $, esc, fmtDate, toast } from './ui/dom.js';
import { createListsView } from './ui/lists.js';
import { createFastView } from './ui/fast.js';
import { createChangesView } from './ui/changes.js';
import { createStatsView } from './ui/stats.js';

const LS = (() => { try { const k = '__ignf'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch { return memoryKV(); } })();
const MAX_MB = 300;
const RELEVANT = /(^|\/)(following|followers(_\d+)?|pending_follow_requests|follow_requests_you['’]ve_received|recently_unfollowed_profiles)\.(json|html)$/i;
const VIEWS = ['lists', 'fast', 'changes', 'stats'];

let settings = loadSettings(LS);
let lang = settings.lang || pickLang(navigator.language);

const ctx = {
  get lang() { return lang; },
  t: (k, v) => tr(lang, k, v),
  store: createStore(settings.remember ? LS : memoryKV()),
  account: null,
  snap: null,
  prev: null,
  duplicate: false,
  keep: new Set(),
  done: new Set(),
  saveKeep() { if (!ctx.store.setKeep(ctx.account, ctx.keep)) warnNotSaved(); },
  saveDone() { if (!ctx.store.setDone(ctx.account, ctx.done)) warnNotSaved(); },
  history() { return ctx.store.snapshots(ctx.account); },
};

const views = {
  lists: createListsView($('view-lists'), ctx),
  fast: createFastView($('view-fast'), ctx),
  changes: createChangesView($('view-changes'), ctx),
  stats: createStatsView($('view-stats'), ctx),
};
let current = 'lists';
let warned = false;
function warnNotSaved() { if (!warned) { warned = true; toast(ctx.t('notSaved')); } }
let statusKey = null, statusVars = null;

/* ---------- Theme & language ---------- */
function applyTheme() {
  const root = document.documentElement;
  if (settings.theme === 'auto') root.removeAttribute('data-theme'); else root.dataset.theme = settings.theme;
  document.querySelectorAll('[data-theme]').forEach((b) => b.tagName === 'BUTTON' && b.setAttribute('aria-pressed', String(b.dataset.theme === settings.theme)));
}

function applyLang() {
  document.documentElement.lang = lang;
  document.title = ctx.t('pageTitle');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = ctx.t(el.dataset.i18n); });
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  if (statusKey) setStatus(statusKey, $('status').classList.contains('error'), statusVars);
  renderAccountSelect();
  if (ctx.snap) { renderInfo(); views[current].render(); }
}

function setStatus(key, isError = false, vars = null) {
  statusKey = key; statusVars = vars;
  const el = $('status');
  el.textContent = key ? ctx.t(key, vars) : '';
  el.classList.toggle('error', isError);
}

/* ---------- Navigation ---------- */
function show(view) {
  if (!VIEWS.includes(view)) view = 'lists';
  current = view;
  VIEWS.forEach((v) => { $('view-' + v).hidden = v !== view; });
  document.querySelectorAll('#tabbar [data-view]').forEach((b) => {
    if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  views[view].render();
  if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
}

function enterApp(view = 'lists') {
  $('landing').hidden = true;
  $('app').hidden = false;
  $('tabbar').hidden = false;
  $('refreshBtn').hidden = false;
  document.body.classList.add('has-app');
  renderInfo();
  renderAccountSelect();
  show(view);
  window.scrollTo(0, 0);
}

function showLanding() {
  $('landing').hidden = false;
  $('app').hidden = true;
  $('tabbar').hidden = true;
  $('refreshBtn').hidden = true;
  $('backToApp').hidden = !ctx.snap;
  document.body.classList.remove('has-app');
  window.scrollTo(0, 0);
}

function renderInfo() {
  if (!ctx.snap) return;
  const days = Math.floor((Date.now() / 1000 - ctx.snap.at) / 86400);
  const date = fmtDate(lang, ctx.snap.at, { day: 'numeric', month: 'long', year: 'numeric' });
  $('dataInfo').innerHTML = esc(ctx.t('updatedAt', { date })) + (days >= 7 ? `<span class="stale">${esc(ctx.t('staleHint', { days }))}</span>` : '');
}

function renderAccountSelect() {
  const accts = ctx.store.accounts();
  const wrap = document.querySelector('.account');
  wrap.hidden = accts.length < 2;
  const sel = $('account');
  sel.innerHTML = accts.map((a) => `<option value="${esc(a.id)}"${a.id === ctx.account ? ' selected' : ''}>${esc(/^me\d*$/.test(a.id) ? ctx.t('accountDefault') + (a.id.slice(2) ? ' ' + a.id.slice(2) : '') : '@' + a.id)}</option>`).join('');
}

/* ---------- Account loading ---------- */
function loadAccount(id, { prev, duplicate } = {}) {
  const snaps = ctx.store.snapshots(id);
  if (!snaps.length) return false;
  ctx.account = id;
  ctx.snap = snaps[snaps.length - 1];
  ctx.prev = prev !== undefined ? prev : (snaps.length > 1 ? snaps[snaps.length - 2] : null);
  ctx.duplicate = !!duplicate;
  ctx.keep = ctx.store.getKeep(id);
  ctx.done = ctx.store.getDone(id);
  ctx.store.setLast(id);
  views.lists.reset();
  views.fast.reset();
  return true;
}

/* ---------- Import ---------- */
async function readFiles(fileList) {
  const out = [];
  let zipName = null;
  for (const file of fileList) {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    if (isZipBytes(head)) {
      if (file.size > MAX_MB * 1024 * 1024) throw Object.assign(new Error('TOO_BIG'), { mb: Math.round(file.size / 1048576) });
      zipName = zipName || file.name;
      let zip;
      try { zip = await JSZip.loadAsync(file); } catch { throw new Error('ZIP'); }
      const entries = Object.values(zip.files).filter((e) => !e.dir && RELEVANT.test(e.name) && !e.name.includes('__MACOSX'));
      for (const e of entries) out.push({ name: e.name, text: e.name.toLowerCase().endsWith('.json') ? await e.async('string') : '' });
    } else {
      out.push({ name: file.name, text: /\.json$/i.test(file.name) ? await file.text() : '' });
    }
  }
  return { files: out, zipName };
}

// Which account does this export belong to?
// Named zip → that account (adopting the unnamed "me" account if it's clearly the same person).
// Loose files → the open account only if the following lists largely overlap, else a new one.
function resolveAccount(named, parsed) {
  const accts = ctx.store.accounts();
  const similar = (id) => { const l = ctx.store.latest(id); return l && overlap(l.following, parsed.following) >= 0.5; };
  if (named) {
    if (!accts.some((a) => a.id === named) && accts.some((a) => a.id === 'me') && similar('me')) ctx.store.renameAccount('me', named);
    return named;
  }
  const open = ctx.account || ctx.store.getLast();
  if (open && similar(open)) return open;
  const match = accts.find((a) => similar(a.id));
  if (match) return match.id;
  if (!accts.some((a) => a.id === 'me')) return 'me';
  let n = 2;
  while (accts.some((a) => a.id === 'me' + n)) n++;
  return 'me' + n;
}

const ERRORS = { HTML_EXPORT: 'errHTML', NO_FILES: 'errNoFiles', BAD_JSON: 'errBadJSON', UNKNOWN_FORMAT: 'errUnknown', ZIP: 'errZip', TOO_BIG: 'errTooBig' };

async function handleFiles(fileList) {
  if (!fileList || !fileList.length) return;
  setStatus('reading');
  try {
    const { files, zipName } = await readFiles([...fileList]);
    const parsed = parseExport(files);
    const id = resolveAccount(accountFromFilename(zipName || fileList[0].name), parsed);
    const snap = { at: Math.floor(Date.now() / 1000), ...parsed };
    let res = ctx.store.addSnapshot(id, snap);
    if (!res.saved) {
      // Device storage is full: keep working with this export for this session only.
      const prevSnap = ctx.store.latest(id);
      const mem = createStore(memoryKV());
      if (prevSnap) mem.addSnapshot(id, prevSnap);
      mem.setKeep(id, ctx.store.getKeep(id));
      mem.setDone(id, ctx.store.getDone(id));
      res = { ...mem.addSnapshot(id, snap), saved: false };
      ctx.store = mem;
    }
    ctx.store.pruneDone(id, new Set(parsed.following.map((e) => e.u)));
    loadAccount(id, { prev: res.prev, duplicate: res.duplicate });
    setStatus(null);
    enterApp('lists');
    if (!res.saved) toast(ctx.t('notSaved'));
    else if (res.prev && !res.duplicate) {
      const lost = diff(res.prev, ctx.snap).lostFollowers.length;
      if (lost) toast(ctx.t('changesToast', { n: lost }), { label: ctx.t('seeChanges'), run: () => show('changes') });
    }
  } catch (err) {
    if (!ERRORS[err.message]) console.warn(err);
    setStatus(ERRORS[err.message] || 'errGeneric', true, err.mb ? { mb: err.mb } : null);
  } finally {
    $('file').value = '';
  }
}

/* ---------- Events ---------- */
$('file').addEventListener('change', (e) => handleFiles(e.target.files));

// Drop anywhere: never let the browser navigate away to the file.
let dragDepth = 0;
window.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; document.body.classList.add('dragging'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  if (e.dataTransfer?.files?.length) { showLanding(); handleFiles(e.dataTransfer.files); }
});

$('tabbar').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) { show(b.dataset.view); window.scrollTo(0, 0); } });
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (ctx.snap && VIEWS.includes(v) && v !== current) show(v); });
$('refreshBtn').addEventListener('click', showLanding);
$('backToApp').addEventListener('click', () => enterApp(current));
$('account').addEventListener('change', (e) => { if (loadAccount(e.target.value)) enterApp(current); });

// Settings
const dlg = $('settings');
$('settingsBtn').addEventListener('click', () => { $('remember').checked = settings.remember; applyTheme(); applyLang(); dlg.showModal(); });
dlg.addEventListener('click', (e) => {
  const lb = e.target.closest('[data-lang]');
  if (lb) { lang = lb.dataset.lang; settings.lang = lang; saveSettings(LS, settings); applyLang(); return; }
  const tb = e.target.closest('button[data-theme]');
  if (tb) { settings.theme = tb.dataset.theme; saveSettings(LS, settings); applyTheme(); }
});
$('remember').addEventListener('change', (e) => {
  settings.remember = e.target.checked;
  saveSettings(LS, settings);
  const target = createStore(settings.remember ? LS : memoryKV());
  // Copy the open account's data into the new store first, then wipe the device copy if needed.
  if (ctx.account) {
    ctx.store.snapshots(ctx.account).forEach((s) => target.addSnapshot(ctx.account, s));
    target.setKeep(ctx.account, ctx.keep);
    target.setDone(ctx.account, ctx.done);
    target.setLast(ctx.account);
  }
  if (!settings.remember) createStore(LS).clearAll();
  ctx.store = target;
  renderAccountSelect();
});
$('clearAll').addEventListener('click', () => {
  if (!confirm(ctx.t('clearConfirm'))) return;
  ctx.store.clearAll();
  createStore(LS).clearAll();
  Object.assign(ctx, { account: null, snap: null, prev: null, keep: new Set(), done: new Set() });
  dlg.close();
  showLanding();
  $('backToApp').hidden = true;
  toast(ctx.t('cleared'));
});

/* ---------- Start ---------- */
applyTheme();
applyLang();
const last = ctx.store.getLast() || ctx.store.accounts()[0]?.id;
if (last && loadAccount(last)) enterApp(location.hash.slice(1) || 'lists');

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
