import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickLang, t, STRINGS } from '../src/i18n.js';

// eslint-disable-next-line no-unused-vars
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

test('t interpolates {vars}', () => {
  assert.equal(t('it', 'fastLeft', { n: 3 }), '3 rimasti');
  assert.equal(t('en', 'doneCount', { n: 1, total: 4 }), '1 / 4 done');
});
