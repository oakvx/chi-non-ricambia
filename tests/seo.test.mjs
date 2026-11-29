import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { STRINGS } from '../src/i18n.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const SITE = 'https://oakvx.github.io/chi-non-ricambia/';
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

test('every data-i18n element ships its Italian text in the static HTML (crawlable)', () => {
  const re = /<(\w+)[^>]*\sdata-i18n="([^"]+)"[^>]*>([\s\S]*?)<\/\1>/g;
  let m, n = 0;
  while ((m = re.exec(html))) {
    n++;
    assert.equal(decode(m[3].trim()), STRINGS.it[m[2]], `static text for ${m[2]}`);
  }
  assert.ok(n > 20, `found ${n} i18n elements`);
});

test('head has canonical, description, Open Graph and Twitter tags', () => {
  assert.match(html, new RegExp(`<link rel="canonical" href="${SITE}">`));
  assert.match(html, /<meta name="description" content="[^"]{70,170}">/);
  for (const p of ['og:title', 'og:description', 'og:url', 'og:image', 'og:type', 'og:locale']) {
    assert.match(html, new RegExp(`<meta property="${p}" content="[^"]+">`), p);
  }
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, new RegExp(`<meta property="og:image" content="${SITE}og-image.png">`));
  assert.ok(existsSync(new URL('../og-image.png', import.meta.url)));
});

test('title contains main keywords', () => {
  const t = html.match(/<title>([^<]+)<\/title>/)[1];
  assert.match(t, /Instagram/);
  assert.match(t, /non ti segue/i);
  assert.ok(t.length <= 65, `title length ${t.length}`);
});

test('JSON-LD WebApplication and FAQPage are valid JSON', () => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const types = blocks.flatMap((b) => (b['@graph'] || [b]).map((x) => x['@type']));
  assert.ok(types.includes('WebApplication'));
  assert.ok(types.includes('FAQPage'));
});

test('FAQ answers in JSON-LD match the visible FAQ text', () => {
  const ld = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  const faq = ld.flatMap((b) => b['@graph'] || [b]).find((x) => x['@type'] === 'FAQPage');
  for (const q of faq.mainEntity) {
    const key = Object.keys(STRINGS.it).find((k) => STRINGS.it[k] === q.name);
    assert.ok(key && key.startsWith('faqQ'), `question visible: ${q.name}`);
    assert.equal(q.acceptedAnswer.text, STRINGS.it[key.replace('faqQ', 'faqA')]);
  }
});

test('sitemap.xml lists the site URL', () => {
  // robots.txt is not used: on a project site crawlers only read it at the domain root.
  const sm = readFileSync(new URL('../sitemap.xml', import.meta.url), 'utf8');
  assert.ok(sm.includes(`<loc>${SITE}</loc>`));
});
