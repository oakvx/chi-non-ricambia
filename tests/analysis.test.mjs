import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lists, diff, stats, followsPerYear, sortEntries, toCSV } from '../src/analysis.js';

const E = (u, ts = 0) => ({ u, ts });
const snap = {
  at: 1000,
  following: [E('anna', 10), E('bruno', 20), E('carla', 30), E('dario', 40)],
  followers: [E('anna'), E('dario'), E('zeta'), E('yuri')],
  pending: [E('p1')], received: [], unfollowed: [E('x1')],
  has: { pending: true, received: false, unfollowed: true },
};

test('lists computes notBack, fans, kept, and passes optional lists', () => {
  const l = lists(snap, new Set(['carla']));
  assert.deepEqual(l.notBack.map((e) => e.u), ['bruno']);
  assert.deepEqual(l.kept.map((e) => e.u), ['carla']);
  assert.deepEqual(l.fans.map((e) => e.u).sort(), ['yuri', 'zeta']);
  assert.deepEqual(l.pending.map((e) => e.u), ['p1']);
  assert.equal(l.received, null);
  assert.deepEqual(l.unfollowed.map((e) => e.u), ['x1']);
});

test('kept entries no longer followed are not listed as kept', () => {
  const l = lists(snap, new Set(['ghost']));
  assert.deepEqual(l.kept, []);
});

test('diff reports lost/new followers and started/stopped following', () => {
  const prev = { following: [E('anna'), E('old')], followers: [E('anna'), E('gone')] };
  const cur = { following: [E('anna'), E('newf')], followers: [E('anna'), E('fresh')] };
  const d = diff(prev, cur);
  assert.deepEqual(d.lostFollowers.map((e) => e.u), ['gone']);
  assert.deepEqual(d.newFollowers.map((e) => e.u), ['fresh']);
  assert.deepEqual(d.startedFollowing.map((e) => e.u), ['newf']);
  assert.deepEqual(d.stoppedFollowing.map((e) => e.u), ['old']);
});

test('diff of identical snapshots is empty', () => {
  const d = diff(snap, snap);
  assert.equal(d.lostFollowers.length + d.newFollowers.length + d.startedFollowing.length + d.stoppedFollowing.length, 0);
});

test('stats computes counts, mutual percent and ratio', () => {
  const s = stats(snap);
  assert.equal(s.following, 4);
  assert.equal(s.followers, 4);
  assert.equal(s.mutual, 2);
  assert.equal(s.notBack, 2);
  assert.equal(s.fans, 2);
  assert.equal(s.mutualPct, 50);
  assert.equal(s.ratio, 1);
  assert.deepEqual(s.oldestNotBack, E('bruno', 20));
});

test('stats handles zero following', () => {
  const s = stats({ following: [], followers: [E('a')] });
  assert.equal(s.mutualPct, 0);
  assert.equal(s.ratio, null);
  assert.equal(s.oldestNotBack, null);
});

test('followsPerYear groups by UTC year and skips missing timestamps', () => {
  const y2020 = Date.UTC(2020, 5, 1) / 1000, y2023 = Date.UTC(2023, 0, 1) / 1000;
  assert.deepEqual(followsPerYear([E('a', y2020), E('b', y2023), E('c', y2023), E('d', 0)]),
    [{ year: 2020, n: 1 }, { year: 2021, n: 0 }, { year: 2022, n: 0 }, { year: 2023, n: 2 }]);
  assert.deepEqual(followsPerYear([]), []);
});

test('sortEntries supports az, oldest, newest without mutating input', () => {
  const xs = [E('b', 2), E('a', 3), E('c', 1)];
  assert.deepEqual(sortEntries(xs, 'az').map((e) => e.u), ['a', 'b', 'c']);
  assert.deepEqual(sortEntries(xs, 'oldest').map((e) => e.u), ['c', 'b', 'a']);
  assert.deepEqual(sortEntries(xs, 'newest').map((e) => e.u), ['a', 'b', 'c']);
  assert.deepEqual(xs.map((e) => e.u), ['b', 'a', 'c']);
});

test('sortEntries puts missing timestamps last for date sorts', () => {
  assert.deepEqual(sortEntries([E('z', 0), E('a', 5)], 'oldest').map((e) => e.u), ['a', 'z']);
});

test('toCSV escapes and includes ISO date and profile url', () => {
  const csv = toCSV([E('anna', Date.UTC(2024, 0, 2) / 1000), E('we"ird', 0)]);
  const lines = csv.trim().split('\n');
  assert.equal(lines[0], 'username,profile_url,date');
  assert.equal(lines[1], 'anna,https://www.instagram.com/anna/,2024-01-02');
  assert.equal(lines[2], '"we""ird",https://www.instagram.com/we%22ird/,');
});

test('stats excludes kept accounts from notBack and reports kept', () => {
  const s = stats(snap, new Set(['bruno']));
  assert.equal(s.notBack, 1);
  assert.equal(s.kept, 1);
  assert.deepEqual(s.oldestNotBack, E('carla', 30));
});

test('overlap measures how much two following lists share', async () => {
  const { overlap } = await import('../src/analysis.js');
  assert.equal(overlap([E('a'), E('b'), E('c'), E('d')], [E('a'), E('b'), E('x'), E('y')]), 0.5);
  assert.equal(overlap([], [E('a')]), 0);
});
