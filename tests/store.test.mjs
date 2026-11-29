import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, memoryKV, loadSettings, saveSettings } from '../src/store.js';

const E = (u, ts = 0) => ({ u, ts });
const snap = (at, fw, fr, extra = {}) => ({ at, following: fw.map((u) => E(u, 5)), followers: fr.map((u) => E(u)), pending: [], received: [], unfollowed: [], has: { pending: false, received: false, unfollowed: false }, ...extra });

test('addSnapshot stores per account and returns previous latest', () => {
  const s = createStore(memoryKV());
  assert.equal(s.addSnapshot('mario', snap(1, ['a'], ['a'])).prev, null);
  const r = s.addSnapshot('mario', snap(2, ['a', 'b'], ['a']));
  assert.equal(r.prev.at, 1);
  assert.deepEqual(s.latest('mario').following, [E('a', 5), E('b', 5)]);
  assert.equal(s.snapshots('mario').length, 2);
  assert.equal(s.latest('other'), null);
});

test('identical re-import does not add a snapshot and reports prev as the one before', () => {
  const s = createStore(memoryKV());
  s.addSnapshot('m', snap(1, ['a'], ['x']));
  s.addSnapshot('m', snap(2, ['a', 'b'], ['x']));
  const r = s.addSnapshot('m', snap(3, ['b', 'a'], ['x']));
  assert.equal(r.duplicate, true);
  assert.equal(s.snapshots('m').length, 2);
  assert.equal(r.prev.at, 1);
});

test('keeps at most 12 snapshots', () => {
  const s = createStore(memoryKV());
  for (let i = 1; i <= 15; i++) s.addSnapshot('m', snap(i, ['u' + i], []));
  const all = s.snapshots('m');
  assert.equal(all.length, 12);
  assert.equal(all[0].at, 4);
});

test('quota exceeded drops oldest snapshots and still saves', () => {
  const kv = memoryKV(600);
  const s = createStore(kv);
  const big = (i) => snap(i, Array.from({ length: 8 }, (_, k) => `user${i}_${k}`), []);
  let r;
  for (let i = 1; i <= 6; i++) r = s.addSnapshot('m', big(i));
  assert.equal(r.saved, true);
  assert.equal(s.latest('m').at, 6);
  assert.ok(s.snapshots('m').length < 6);
});

test('accounts lists ids sorted by most recent import', () => {
  const s = createStore(memoryKV());
  s.addSnapshot('a', snap(10, [], []));
  s.addSnapshot('b', snap(20, [], []));
  assert.deepEqual(s.accounts().map((x) => x.id), ['b', 'a']);
  assert.equal(s.accounts()[0].lastAt, 20);
});

test('keep and done are per account', () => {
  const s = createStore(memoryKV());
  s.setKeep('a', new Set(['x']));
  s.setDone('a', new Set(['y']));
  assert.deepEqual([...s.getKeep('a')], ['x']);
  assert.deepEqual([...s.getDone('a')], ['y']);
  assert.equal(s.getKeep('b').size, 0);
});

test('pruneDone drops marks for accounts no longer followed', () => {
  const s = createStore(memoryKV());
  s.setDone('a', new Set(['still', 'gone']));
  s.pruneDone('a', new Set(['still', 'other']));
  assert.deepEqual([...s.getDone('a')], ['still']);
});

test('v1 global done marks migrate into the first account that reads them', () => {
  const kv = memoryKV();
  kv.setItem('ignf.done', JSON.stringify(['old1', 'old2']));
  const s = createStore(kv);
  assert.deepEqual([...s.getDone('mario')].sort(), ['old1', 'old2']);
  assert.equal(kv.getItem('ignf.done'), null);
  assert.equal(s.getDone('luigi').size, 0);
});

test('today counter resets on a new day', () => {
  const s = createStore(memoryKV());
  assert.equal(s.incToday('2026-11-29'), 1);
  assert.equal(s.incToday('2026-11-29'), 2);
  assert.equal(s.today('2026-11-29'), 2);
  assert.equal(s.today('2026-11-30'), 0);
  assert.equal(s.incToday('2026-11-30'), 1);
});

test('clearAll removes all app data but not other keys', () => {
  const kv = memoryKV();
  kv.setItem('other', '1');
  const s = createStore(kv);
  s.addSnapshot('a', snap(1, ['x'], []));
  s.setKeep('a', new Set(['x']));
  s.clearAll();
  assert.equal(s.accounts().length, 0);
  assert.equal(kv.getItem('other'), '1');
});

test('corrupt stored data is treated as empty', () => {
  const kv = memoryKV();
  kv.setItem('ignf.snaps.a', '{nope');
  kv.setItem('ignf.accounts', '[1,2');
  const s = createStore(kv);
  assert.deepEqual(s.snapshots('a'), []);
  assert.deepEqual(s.accounts(), []);
});

test('settings have defaults and persist', () => {
  const kv = memoryKV();
  assert.deepEqual(loadSettings(kv), { remember: true, theme: 'auto', lang: null });
  saveSettings(kv, { remember: false, theme: 'dark', lang: 'en' });
  assert.deepEqual(loadSettings(kv), { remember: false, theme: 'dark', lang: 'en' });
});

test('a new account can save when other accounts fill storage (their oldest snapshots are dropped)', () => {
  const kv = memoryKV(700);
  const s = createStore(kv);
  const big = (i, p) => snap(i, Array.from({ length: 8 }, (_, k) => `${p}${i}_${k}`), []);
  for (let i = 1; i <= 4; i++) s.addSnapshot('a', big(i, 'a'));
  const r = s.addSnapshot('b', big(10, 'b'));
  assert.equal(r.saved, true);
  assert.equal(s.latest('b').at, 10);
  assert.ok(s.latest('a'), 'account a keeps at least its newest snapshot');
});

test('when nothing can be saved, the account is not registered and old data is not shown as new', () => {
  const s = createStore(memoryKV(50));
  const r = s.addSnapshot('b', snap(1, ['averyveryverylongusername1', 'averyveryverylongusername2'], []));
  assert.equal(r.saved, false);
  assert.deepEqual(s.accounts(), []);
});

test('duplicate import refreshes the snapshot date and optional lists', () => {
  const s = createStore(memoryKV());
  s.addSnapshot('m', snap(1, ['a'], ['x']));
  const r = s.addSnapshot('m', snap(5, ['a'], ['x'], { pending: [E('p')], has: { pending: true, received: false, unfollowed: false } }));
  assert.equal(r.duplicate, true);
  assert.equal(s.latest('m').at, 5);
  assert.deepEqual(s.latest('m').pending, [E('p')]);
  assert.equal(s.snapshots('m').length, 1);
});

test('v1 done marks are kept when the migration write fails', () => {
  const kv = memoryKV(20); // legacy value (15 chars) fits, a second copy does not
  kv.setItem('ignf.done', JSON.stringify(['old1', 'old2']));
  const s = createStore(kv);
  assert.deepEqual([...s.getDone('mario')].sort(), ['old1', 'old2']);
  assert.notEqual(kv.getItem('ignf.done'), null);
});

test('renameAccount moves snapshots, keep and done to the new id', () => {
  const s = createStore(memoryKV());
  s.addSnapshot('me', snap(1, ['a'], []));
  s.setKeep('me', new Set(['k']));
  s.setDone('me', new Set(['d']));
  assert.equal(s.renameAccount('me', 'mario'), true);
  assert.equal(s.latest('me'), null);
  assert.equal(s.latest('mario').at, 1);
  assert.deepEqual([...s.getKeep('mario')], ['k']);
  assert.deepEqual([...s.getDone('mario')], ['d']);
  assert.deepEqual(s.accounts().map((a) => a.id), ['mario']);
});

test('renameAccount refuses when the target already exists', () => {
  const s = createStore(memoryKV());
  s.addSnapshot('me', snap(1, ['a'], []));
  s.addSnapshot('mario', snap(2, ['b'], []));
  assert.equal(s.renameAccount('me', 'mario'), false);
});

test('a failed save does not destroy other accounts snapshots', () => {
  const kv = memoryKV(700);
  const s = createStore(kv);
  const big = (i, p, n = 8) => snap(i, Array.from({ length: n }, (_, k) => `${p}${i}_${k}`), []);
  s.addSnapshot('a', big(1, 'a'));
  s.addSnapshot('a', big(2, 'a'));
  const before = s.snapshots('a').length;
  const r = s.addSnapshot('b', big(3, 'b', 200));
  assert.equal(r.saved, false);
  assert.equal(s.snapshots('a').length, before);
});
