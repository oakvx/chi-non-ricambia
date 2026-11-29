import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLang, t, STRINGS } from '../src/i18n.js';
import { loadDone, saveDone } from '../src/storage.js';

const memStore = (init = {}) => { const d = { ...init }; return { getItem: (k) => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, d }; };

test('pickLang chooses it for italian locales, en otherwise', () => {
  assert.equal(pickLang('it-IT'), 'it');
  assert.equal(pickLang('it'), 'it');
  assert.equal(pickLang('en-US'), 'en');
  assert.equal(pickLang(undefined), 'en');
});

test('it and en have the same keys', () => {
  assert.deepEqual(Object.keys(STRINGS.it).sort(), Object.keys(STRINGS.en).sort());
});

test('t returns string for lang and falls back to key', () => {
  assert.equal(typeof t('it', 'title'), 'string');
  assert.notEqual(t('it', 'title'), t('en', 'title'));
  assert.equal(t('en', 'nope_missing'), 'nope_missing');
});

test('loadDone returns empty set on missing or corrupt storage', () => {
  assert.equal(loadDone(memStore()).size, 0);
  assert.equal(loadDone(memStore({ 'ignf.done': '{bad' })).size, 0);
  assert.equal(loadDone(memStore({ 'ignf.done': '"str"' })).size, 0);
});

test('saveDone then loadDone round-trips under key ignf.done', () => {
  const s = memStore();
  saveDone(s, new Set(['a', 'b']));
  assert.deepEqual(JSON.parse(s.d['ignf.done']).sort(), ['a', 'b']);
  assert.deepEqual([...loadDone(s)].sort(), ['a', 'b']);
});

test('loadDone survives a throwing storage', () => {
  const bad = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  assert.equal(loadDone(bad).size, 0);
  assert.doesNotThrow(() => saveDone(bad, new Set(['x'])));
});
