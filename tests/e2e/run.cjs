// End-to-end check: serves the app, uploads fixture exports, asserts UI behaviour.
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
// vendor/*.js is treated as ESM (package type=module); load the UMD bundle manually.
const JSZip = (() => { const m = { exports: {} }; new Function('module', 'exports', fs.readFileSync(path.join(__dirname, '../../vendor/jszip.min.js'), 'utf8'))(m, m.exports); return m.exports; })();
const assert = require('assert/strict');

const root = path.resolve(__dirname, '../..');
const out = path.resolve(process.argv[2] || path.join(root, '.e2e-output'));
fs.mkdirSync(out, { recursive: true });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});

const e = (v, title) => ({ title: title || '', media_list_data: [], string_list_data: [v ? { href: `https://www.instagram.com/${v}`, value: v, timestamp: 1 } : { href: `https://www.instagram.com/_u/${title}`, timestamp: 1 }] });

async function makeZip(kind) {
  const z = new JSZip();
  const dir = 'connections/followers_and_following/';
  if (kind === 'html') {
    z.file(dir + 'following.html', '<html></html>');
    z.file(dir + 'followers_1.html', '<html></html>');
  } else {
    z.file(dir + 'following.json', JSON.stringify({ relationships_following: [e('anna'), e('Bruno'), e(null, 'carla'), e('dario'), e('<img src=x onerror=alert(1)>')] }));
    z.file(dir + 'followers_1.json', JSON.stringify([e('anna')]));
    z.file(dir + 'followers_2.json', JSON.stringify([e('dario'), e('zeta')]));
  }
  const f = path.join(out, `fixture-${kind}.zip`);
  fs.writeFileSync(f, await z.generateAsync({ type: 'nodebuffer' }));
  return f;
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/`;
  const good = await makeZip('json');
  const bad = await makeZip('html');
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'it-IT' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (er) => errors.push(er.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());

  await page.goto(url);
  assert.equal(await page.textContent('h1'), 'Chi non ricambia');
  await page.screenshot({ path: path.join(out, 'shot-1-intro.png'), fullPage: true });

  // HTML export → error
  await page.setInputFiles('#file', bad);
  await page.waitForSelector('#status.error');
  assert.match(await page.textContent('#status'), /formato HTML/);

  // JSON export → results
  await page.setInputFiles('#file', good);
  await page.waitForSelector('#results:not([hidden])');
  assert.equal(await page.textContent('#nFollowing'), '5');
  assert.equal(await page.textContent('#nFollowers'), '3');
  assert.equal(await page.textContent('#nNot'), '3');
  const names = await page.$$eval('.row .name', (els) => els.map((x) => x.textContent.trim()));
  assert.deepEqual(names, ['@<img src=x onerror=alert(1)>', '@bruno', '@carla']);
  assert.equal(await page.getAttribute('.row[data-u="bruno"] a.open', 'href'), 'https://www.instagram.com/bruno/');

  // Mark done + persist
  await page.click('.row[data-u="bruno"] .toggle');
  assert.ok(await page.$('.row[data-u="bruno"].done'));
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(out, 'shot-2-results.png'), fullPage: true });

  // Search
  await page.fill('#search', '@car');
  assert.equal(await page.$$eval('.row', (r) => r.length), 1);
  await page.fill('#search', '');

  // Hide done
  await page.check('#hideDone');
  assert.equal(await page.$('.row[data-u="bruno"]'), null);
  await page.uncheck('#hideDone');

  // Reload: done mark persisted
  await page.reload();
  await page.setInputFiles('#file', good);
  await page.waitForSelector('#results:not([hidden])');
  assert.ok(await page.$('.row[data-u="bruno"].done'));
  assert.match(await page.textContent('#progress'), /^1 \/ 3/);

  // Language switch
  await page.click('[data-lang="en"]');
  assert.equal(await page.textContent('h1'), 'Not Following Back');
  assert.equal(await page.textContent('.row[data-u="carla"] a.open'), 'Open profile');

  // Reset
  await page.click('#resetDone');
  assert.equal(await page.$('.row.done'), null);

  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('E2E OK');
})().catch((err) => { console.error(err); process.exit(1); });
