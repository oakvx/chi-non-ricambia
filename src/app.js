import { classifyFiles, nonFollowers } from './parser.js';
import { pickLang, t } from './i18n.js';
import { loadDone, saveDone } from './storage.js';

const $ = (id) => document.getElementById(id);
const store = window.localStorage;

let lang = (() => { try { return store.getItem('ignf.lang'); } catch { return null; } })() || pickLang(navigator.language);
let done = loadDone(store);
let data = null; // { following, followers, not }
let statusKey = '';

const RELEVANT = /(^|\/)(following|followers(_\d+)?)\.(json|html)$/i;

function applyLang() {
  document.documentElement.lang = lang;
  document.title = t(lang, 'pageTitle');
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(lang, el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => {
    el.placeholder = t(lang, el.dataset.i18nPh);
    el.setAttribute('aria-label', t(lang, el.dataset.i18nPh));
  });
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
  if (statusKey) setStatus(statusKey, $('status').classList.contains('error'));
  if (data) render();
}

function setStatus(key, isError = false) {
  statusKey = key;
  const el = $('status');
  el.textContent = key ? t(lang, key) : '';
  el.classList.toggle('error', isError);
}

async function readFiles(fileList) {
  const out = [];
  for (const file of fileList) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.zip')) {
      let zip;
      try { zip = await JSZip.loadAsync(file); } catch { throw new Error('ZIP'); }
      const entries = Object.values(zip.files).filter((e) => !e.dir && RELEVANT.test(e.name));
      for (const e of entries) {
        out.push({ name: e.name, text: e.name.toLowerCase().endsWith('.json') ? await e.async('string') : '' });
      }
    } else {
      out.push({ name: file.name, text: lower.endsWith('.json') ? await file.text() : '' });
    }
  }
  return out;
}

const ERRORS = { HTML_EXPORT: 'errHTML', NO_FILES: 'errNoFiles', BAD_JSON: 'errBadJSON', UNKNOWN_FORMAT: 'errUnknown', ZIP: 'errZip' };

async function handleFiles(fileList) {
  if (!fileList || !fileList.length) return;
  setStatus('reading');
  try {
    const files = await readFiles(fileList);
    const { following, followers } = classifyFiles(files);
    data = { following, followers, not: nonFollowers(following, followers) };
    setStatus('');
    $('intro').hidden = true;
    $('results').hidden = false;
    $('search').value = '';
    render();
    $('results').scrollIntoView({ block: 'start' });
  } catch (err) {
    setStatus(ERRORS[err.message] || 'errZip', true);
  } finally {
    $('file').value = '';
  }
}

function rowHTML(u) {
  const isDone = done.has(u);
  const safe = encodeURIComponent(u);
  return `<li class="row${isDone ? ' done' : ''}" data-u="${safe}">
    <span class="name"><span>@${escapeHTML(u)}</span></span>
    <a class="btn open" href="https://www.instagram.com/${safe}/" target="_blank" rel="noopener noreferrer">${t(lang, 'openProfile')}</a>
    <button type="button" class="btn toggle" aria-pressed="${isDone}">${isDone ? t(lang, 'undo') : '✓ ' + t(lang, 'markDone')}</button>
  </li>`;
}

function escapeHTML(s) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function render() {
  const q = $('search').value.trim().toLowerCase().replace(/^@/, '');
  const hide = $('hideDone').checked;
  $('nFollowing').textContent = data.following.length;
  $('nFollowers').textContent = data.followers.length;
  $('nNot').textContent = data.not.length;
  const shown = data.not.filter((u) => (!q || u.includes(q)) && !(hide && done.has(u)));
  $('list').innerHTML = shown.map(rowHTML).join('');
  const doneHere = data.not.filter((u) => done.has(u)).length;
  $('progress').textContent = data.not.length ? `${doneHere} / ${data.not.length} ${t(lang, 'doneCount')}` : '';
  const empty = $('emptyMsg');
  empty.hidden = shown.length > 0;
  empty.textContent = data.not.length === 0 ? t(lang, 'empty') : t(lang, 'noMatch');
  document.querySelector('.tools').hidden = data.not.length === 0;
}

function toggleDone(li) {
  const u = decodeURIComponent(li.dataset.u);
  if (done.has(u)) done.delete(u); else done.add(u);
  saveDone(store, done);
  const isDone = done.has(u);
  if (isDone && $('hideDone').checked) { render(); return; }
  li.classList.toggle('done', isDone);
  const b = li.querySelector('.toggle');
  b.setAttribute('aria-pressed', String(isDone));
  b.textContent = isDone ? t(lang, 'undo') : '✓ ' + t(lang, 'markDone');
  const doneHere = data.not.filter((x) => done.has(x)).length;
  $('progress').textContent = `${doneHere} / ${data.not.length} ${t(lang, 'doneCount')}`;
}

// Events
$('file').addEventListener('change', (e) => handleFiles(e.target.files));
const drop = document.querySelector('.drop');
['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('dragover'); }));
['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('dragover'); }));
drop.addEventListener('drop', (e) => handleFiles(e.dataTransfer.files));

$('list').addEventListener('click', (e) => {
  const btn = e.target.closest('.toggle');
  if (btn) toggleDone(btn.closest('.row'));
});
$('search').addEventListener('input', render);
$('hideDone').addEventListener('change', render);
$('newFile').addEventListener('click', () => {
  data = null;
  $('results').hidden = true;
  $('intro').hidden = false;
  window.scrollTo(0, 0);
});
$('resetDone').addEventListener('click', () => {
  if (!confirm(t(lang, 'resetConfirm'))) return;
  done = new Set();
  saveDone(store, done);
  render();
});
document.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
  lang = b.dataset.lang;
  try { store.setItem('ignf.lang', lang); } catch { /* ignore */ }
  applyLang();
}));

applyLang();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
