import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractUsernames, classifyFiles, nonFollowers } from '../src/parser.js';

const entry = (sld, title) => ({ title: title ?? '', media_list_data: [], string_list_data: sld });

test('old followers format uses string_list_data value', () => {
  const json = [entry([{ href: 'https://www.instagram.com/mario', value: 'mario', timestamp: 1 }])];
  assert.deepEqual(extractUsernames(json), ['mario']);
});

test('following object format with relationships_following', () => {
  const json = { relationships_following: [entry([{ value: 'anna' }])] };
  assert.deepEqual(extractUsernames(json), ['anna']);
});

test('new format with username only in title', () => {
  const json = { relationships_following: [entry([{ href: 'https://www.instagram.com/_u/luca', timestamp: 1 }], 'luca')] };
  assert.deepEqual(extractUsernames(json), ['luca']);
});

test('href-only entry parses username from url', () => {
  const json = [entry([{ href: 'https://www.instagram.com/_u/giulia.b/' }])];
  assert.deepEqual(extractUsernames(json), ['giulia.b']);
  const json2 = [entry([{ href: 'https://www.instagram.com/paolo_x' }])];
  assert.deepEqual(extractUsernames(json2), ['paolo_x']);
});

test('usernames are lowercased and deduped', () => {
  const json = [entry([{ value: 'Mario' }]), entry([{ value: 'mario' }])];
  assert.deepEqual(extractUsernames(json), ['mario']);
});

test('classifyFiles merges multiple followers files', () => {
  const f = [
    { name: 'connections/followers_and_following/following.json', text: JSON.stringify({ relationships_following: [entry([{ value: 'a' }]), entry([{ value: 'b' }])] }) },
    { name: 'connections/followers_and_following/followers_1.json', text: JSON.stringify([entry([{ value: 'a' }])]) },
    { name: 'connections/followers_and_following/followers_2.json', text: JSON.stringify([entry([{ value: 'c' }])]) },
  ];
  const r = classifyFiles(f);
  assert.deepEqual(r.following.sort(), ['a', 'b']);
  assert.deepEqual(r.followers.sort(), ['a', 'c']);
});

test('classifyFiles ignores unrelated json like close_friends', () => {
  const f = [
    { name: 'following.json', text: JSON.stringify({ relationships_following: [entry([{ value: 'a' }])] }) },
    { name: 'followers_1.json', text: JSON.stringify([]) },
    { name: 'close_friends.json', text: JSON.stringify({ relationships_close_friends: [entry([{ value: 'zzz' }])] }) },
  ];
  assert.deepEqual(classifyFiles(f), { following: ['a'], followers: [] });
});

test('classifyFiles throws HTML_EXPORT for html export', () => {
  const f = [{ name: 'connections/followers_and_following/following.html', text: '<html>' },
             { name: 'connections/followers_and_following/followers_1.html', text: '<html>' }];
  assert.throws(() => classifyFiles(f), { message: 'HTML_EXPORT' });
});

test('classifyFiles throws NO_FILES when nothing relevant', () => {
  assert.throws(() => classifyFiles([{ name: 'media/photo.json', text: '{}' }]), { message: 'NO_FILES' });
  assert.throws(() => classifyFiles([]), { message: 'NO_FILES' });
});

test('classifyFiles throws NO_FILES when only one of the two lists is present', () => {
  assert.throws(() => classifyFiles([{ name: 'following.json', text: '{"relationships_following":[]}' }]), { message: 'NO_FILES' });
});

test('nonFollowers returns sorted difference', () => {
  assert.deepEqual(nonFollowers(['c', 'b', 'a'], ['b']), ['a', 'c']);
});

test('classifyFiles throws BAD_JSON for corrupt json file', () => {
  assert.throws(() => classifyFiles([{ name: 'following.json', text: '{oops' }]), { message: 'BAD_JSON' });
});

test('unrecognised followers shape does not produce an empty followers list', () => {
  const f = [
    { name: 'following.json', text: JSON.stringify({ relationships_following: [entry([{ value: 'a' }])] }) },
    { name: 'followers_1.json', text: JSON.stringify({ relationships_followers_v2: [entry([{ value: 'a' }])] }) },
  ];
  assert.throws(() => classifyFiles(f), { message: 'UNKNOWN_FORMAT' });
});

test('unrecognised stray following.json elsewhere is ignored when real files exist', () => {
  const f = [
    { name: 'threads/following.json', text: JSON.stringify({ text_post_app_following: [entry([{ value: 'x' }])] }) },
    { name: 'connections/followers_and_following/following.json', text: JSON.stringify({ relationships_following: [entry([{ value: 'a' }])] }) },
    { name: 'connections/followers_and_following/followers_1.json', text: JSON.stringify([entry([{ value: 'a' }])]) },
  ];
  assert.deepEqual(classifyFiles(f), { following: ['a'], followers: ['a'] });
});

test('malformed percent-escape in href does not crash', () => {
  const json = [entry([{ href: 'https://www.instagram.com/ab%E0%A4%A' }])];
  assert.deepEqual(extractUsernames(json), ['ab%e0%a4%a']);
});
