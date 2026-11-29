import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExport, accountFromFilename, isZipBytes } from '../src/parser.js';

const e = (v, ts = 1700000000) => ({ title: '', media_list_data: [], string_list_data: [{ href: `https://www.instagram.com/${v}`, value: v, timestamp: ts }] });
const D = 'connections/followers_and_following/';
const j = (name, obj) => ({ name: D + name, text: JSON.stringify(obj) });

const base = [
  j('following.json', { relationships_following: [e('anna', 100), e('bruno', 200)] }),
  j('followers_1.json', [e('anna', 150), e('zeta', 300)]),
];

test('parseExport returns entries with username and timestamp', () => {
  const r = parseExport(base);
  assert.deepEqual(r.following, [{ u: 'anna', ts: 100 }, { u: 'bruno', ts: 200 }]);
  assert.deepEqual(r.followers, [{ u: 'anna', ts: 150 }, { u: 'zeta', ts: 300 }]);
});

test('parseExport reads optional pending, received and recently unfollowed lists', () => {
  const r = parseExport([...base,
    j('pending_follow_requests.json', { relationships_follow_requests_sent: [e('p1', 5)] }),
    j("follow_requests_you've_received.json", { relationships_follow_requests_received: [e('r1', 6)] }),
    j('recently_unfollowed_profiles.json', { relationships_unfollowed_users: [e('x1', 7)] }),
  ]);
  assert.deepEqual(r.pending, [{ u: 'p1', ts: 5 }]);
  assert.deepEqual(r.received, [{ u: 'r1', ts: 6 }]);
  assert.deepEqual(r.unfollowed, [{ u: 'x1', ts: 7 }]);
  assert.deepEqual(r.has, { pending: true, received: true, unfollowed: true });
});

test('optional lists missing are flagged, not errors', () => {
  const r = parseExport(base);
  assert.deepEqual(r.has, { pending: false, received: false, unfollowed: false });
  assert.deepEqual(r.pending, []);
});

test('files under followers_and_following are preferred over same-named files elsewhere', () => {
  const r = parseExport([{ name: 'other/following.json', text: JSON.stringify({ relationships_following: [e('wrong')] }) }, ...base]);
  assert.deepEqual(r.following.map((x) => x.u), ['anna', 'bruno']);
});

test('missing timestamp yields ts 0', () => {
  const r = parseExport([j('following.json', { relationships_following: [{ title: 'solo', string_list_data: [{ href: 'https://www.instagram.com/solo' }] }] }), base[1]]);
  assert.deepEqual(r.following, [{ u: 'solo', ts: 0 }]);
});

test('accountFromFilename extracts the username from instagram export zip names', () => {
  assert.equal(accountFromFilename('instagram-mario.rossi_-2026-11-29-AbCdEf.zip'), 'mario.rossi_');
  assert.equal(accountFromFilename('instagram-oakvx-2026-01-02-x1Y2z3 (1).zip'), 'oakvx');
  assert.equal(accountFromFilename('following.json'), null);
  assert.equal(accountFromFilename('download.zip'), null);
});

test('isZipBytes detects zip magic bytes', () => {
  assert.equal(isZipBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0])), true);
  assert.equal(isZipBytes(new Uint8Array([0x7b, 0x22])), false);
  assert.equal(isZipBytes(new Uint8Array([])), false);
});
