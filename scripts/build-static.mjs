// Copies the Italian strings into index.html (so crawlers see real text without JS)
// and regenerates the JSON-LD block. Run after editing src/i18n.js: npm run build:static
import { readFileSync, writeFileSync } from 'node:fs';
import { STRINGS } from '../src/i18n.js';

const SITE = 'https://oakvx.github.io/chi-non-ricambia/';
const it = STRINGS.it;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const file = new URL('../index.html', import.meta.url);
let html = readFileSync(file, 'utf8');

html = html.replace(/(<(\w+)[^>]*\sdata-i18n="([^"]+)"[^>]*>)([\s\S]*?)(<\/\2>)/g,
  (_, open, _tag, key, _old, close) => `${open}${esc(it[key] ?? '')}${close}`);

const faqKeys = Object.keys(it).filter((k) => /^faqQ\d+$/.test(k));
const ld = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'WebApplication',
      name: it.title,
      url: SITE,
      description: it.tagline,
      applicationCategory: 'UtilitiesApplication',
      operatingSystem: 'Any (browser)',
      inLanguage: ['it', 'en'],
      isAccessibleForFree: true,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'EUR' },
    },
    {
      '@type': 'FAQPage',
      mainEntity: faqKeys.map((q) => ({
        '@type': 'Question',
        name: it[q],
        acceptedAnswer: { '@type': 'Answer', text: it[q.replace('faqQ', 'faqA')] },
      })),
    },
  ],
};
const block = `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
html = html.replace(/<!--LDJSON-->|<script type="application\/ld\+json">[\s\S]*?<\/script>/, block);

writeFileSync(file, html);
console.log('index.html updated');
