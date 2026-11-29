// End-to-end check: serves the app, uploads fixture exports, asserts UI behaviour.
const { chromium, devices } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert/strict');
// vendor/*.js is treated as ESM (package type=module); load the UMD bundle manually.
const JSZip = (() => { const m = { exports: {} }; new Function('module', 'exports', fs.readFileSync(path.join(__dirname, '../../vendor/jszip.min.js'), 'utf8'))(m, m.exports); return m.exports; })();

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

const Y = (y) => Date.UTC(y, 3, 1) / 1000;
const e = (v, ts = Y(2022)) => ({ title: '', media_list_data: [], string_list_data: [{ href: `https://www.instagram.com/${v}`, value: v, timestamp: ts }] });
const D = 'connections/followers_and_following/';

async function makeZip(name, kind) {
  const z = new JSZip();
  if (kind === 'html') {
    z.file(D + 'following.html', '<html></html>');
    z.file(D + 'followers_1.html', '<html></html>');
  } else if (kind === 'v1') {
    z.file(D + 'following.json', JSON.stringify({ relationships_following: [e('anna', Y(2019)), e('Bruno', Y(2020)), e('carla', Y(2023)), e('dario', Y(2021)), e('<img src=x onerror=alert(1)>', Y(2024))] }));
    z.file(D + 'followers_1.json', JSON.stringify([e('anna'), e('lost1')]));
    z.file(D + 'followers_2.json', JSON.stringify([e('dario'), e('zeta')]));
    z.file(D + 'pending_follow_requests.json', JSON.stringify({ relationships_follow_requests_sent: [e('privato1')] }));
    z.file(D + 'recently_unfollowed_profiles.json', JSON.stringify({ relationships_unfollowed_users: [e('exfriend')] }));
  } else if (kind === 'huge') {
    z.file(D + 'following.json', JSON.stringify({ relationships_following: Array.from({ length: 3000 }, (_, i) => e('persona_lunga_' + i)) }));
    z.file(D + 'followers_1.json', JSON.stringify([e('persona_lunga_1')]));
  } else if (kind === 'v2') {
    z.file(D + 'following.json', JSON.stringify({ relationships_following: [e('anna', Y(2019)), e('Bruno', Y(2020)), e('carla', Y(2023)), e('dario', Y(2021)), e('nuovo', Y(2026))] }));
    z.file(D + 'followers_1.json', JSON.stringify([e('anna'), e('dario'), e('zeta'), e('fresh')]));
  }
  const f = path.join(out, name);
  fs.writeFileSync(f, await z.generateAsync({ type: 'nodebuffer' }));
  return f;
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/`;
  const html = await makeZip('export-html.zip', 'html');
  const v1 = await makeZip('instagram-mario.rossi-2026-11-20-AbC123.zip', 'v1');
  const v2 = await makeZip('instagram-mario.rossi-2026-11-29-XyZ789.zip', 'v2');
  const noExt = path.join(out, 'download_no_extension');
  fs.copyFileSync(v1, noExt);

  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'it-IT', acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (er) => errors.push(er.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  const shot = (n) => page.screenshot({ path: path.join(out, n), fullPage: false });
  const count = (sel) => page.$$eval(sel, (r) => r.length);

  await page.goto(url);
  assert.equal(await page.textContent('h1'), 'Chi non ricambia');
  assert.equal(await page.getAttribute('.btn-ig', 'href'), 'https://accountscenter.instagram.com/info_and_permissions/dyi/');
  await page.screenshot({ path: path.join(out, 'v2-1-landing.png'), fullPage: true });

  // HTML export → error
  await page.setInputFiles('#file', html);
  await page.waitForSelector('#status.error');
  assert.match(await page.textContent('#status'), /formato HTML/);

  // Zip without .zip extension is recognised; first import
  await page.setInputFiles('#file', noExt);
  await page.waitForSelector('#app:not([hidden])');
  assert.equal(await page.textContent('.chip[data-tab="notBack"] .n'), '3');
  assert.equal(await page.textContent('.chip[data-tab="fans"] .n'), '2');
  assert.equal(await page.textContent('.chip[data-tab="pending"] .n'), '1');
  assert.equal(await page.textContent('.chip[data-tab="received"] .n'), '–');
  const names = await page.$$eval('#view-lists .row .name', (els) => els.map((x) => x.textContent.trim()));
  assert.deepEqual(names, ['@<img src=x onerror=alert(1)>', '@bruno', '@carla']);

  // Re-import with account filename: the unnamed account is adopted (no split), duplicate → no new snapshot
  await page.click('#refreshBtn');
  await page.setInputFiles('#file', v1);
  await page.waitForSelector('#app:not([hidden])');
  assert.equal(await page.isVisible('.account'), false, 'still a single account');

  // Sort oldest first
  await page.selectOption('#view-lists .sort', 'oldest');
  assert.deepEqual(await page.$$eval('#view-lists .row .name', (els) => els.map((x) => x.textContent.trim())), ['@bruno', '@carla', '@<img src=x onerror=alert(1)>']);

  // Done + progress
  await page.click('.row[data-u="bruno"] .act-done');
  assert.ok(await page.$('.row[data-u="bruno"].done'));
  assert.match(await page.textContent('#view-lists .progress'), /^1 \/ 3/);

  // Keep with undo, then keep for real
  await page.click('.row[data-u="carla"] .act-keep');
  assert.equal(await page.$('.row[data-u="carla"]'), null);
  assert.equal(await page.textContent('.chip[data-tab="kept"] .n'), '1');
  await page.click('#toast button');
  assert.ok(await page.$('.row[data-u="carla"]'));
  await page.click('.row[data-u="carla"] .act-keep');
  await page.waitForTimeout(300);
  await shot('v2-2-lists.png');

  // Search
  await page.click('#view-lists .search');
  await page.keyboard.type('@bru');
  await page.waitForTimeout(250);
  assert.equal(await count('#view-lists .row'), 1);
  assert.ok(await page.evaluate(() => document.activeElement?.classList.contains('search')), 'search keeps focus');
  await page.fill('#view-lists .search', '');
  await page.waitForTimeout(250);

  // CSV download
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#view-lists .act-csv')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  assert.match(csv, /^username,profile_url,date\n/);

  // Optional list not included
  await page.click('.chip[data-tab="received"]');
  assert.ok(await page.$('#view-lists .note'));
  await page.click('.chip[data-tab="unfollowed"]');
  assert.equal(await count('#view-lists .row'), 1);

  // No horizontal overflow on mobile
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'no horizontal scroll');

  // Persistence: reload shows data without re-upload
  await page.reload();
  await page.waitForSelector('#app:not([hidden])');
  assert.ok(await page.$('.row[data-u="bruno"].done'));
  assert.equal(await page.textContent('.chip[data-tab="kept"] .n'), '1');

  // Quick mode
  await page.click('#tabbar [data-view="fast"]');
  assert.match(await page.textContent('#view-fast .fast-meta'), /1 rimasti/);
  await page.click('#view-fast .act-skip');
  await page.click('#view-fast .act-unskip');
  assert.match(await page.textContent('#view-fast .fast-meta'), /1 rimasti/);
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.click('#view-fast .act-open')]);
  await popup.close();
  await page.waitForSelector('#view-fast .act-yes');
  await shot('v2-3-fast.png');
  await page.click('#view-fast .act-yes');
  assert.match(await page.textContent('#view-fast .card'), /Finito/);
  assert.match(await page.textContent('#view-fast .fast-meta'), /Oggi: 1/);

  // Second export → changes
  await page.click('#refreshBtn');
  await page.setInputFiles('#file', v2);
  await page.waitForSelector('#toast:not([hidden])');
  assert.match(await page.textContent('#toast'), /1 hanno smesso di seguirti/);
  await page.click('#toast button');
  await page.waitForSelector('#view-changes:not([hidden])');
  const groups = await page.$$eval('#view-changes .group', (gs) => gs.map((g) => g.querySelector('h3 span').textContent + ':' + [...g.querySelectorAll('.name')].map((n) => n.textContent.trim()).join(',')));
  assert.deepEqual(groups, ['Hanno smesso di seguirti:@lost1', 'Nuovi follower:@fresh', 'Hai smesso di seguire:@<img src=x onerror=alert(1)>', 'Hai iniziato a seguire:@nuovo']);
  await shot('v2-4-changes.png');

  // Stats
  await page.click('#tabbar [data-view="stats"]');
  assert.equal(await page.textContent('#view-stats .hero-tile dd'), '2', 'kept accounts are not counted');
  assert.ok(await page.$('#view-stats [data-chart="year"] .bar-mark'));
  assert.ok(await page.$('#view-stats [data-chart="hist"] .line-mark'));
  await page.click('#view-stats [data-chart="year"] g.b');
  assert.ok(await page.$('#view-stats .tip'));
  await page.click('#view-stats .act-table[data-k="year"]');
  assert.ok(await page.$('#view-stats .data-table'));
  await page.click('#view-stats .act-share-make');
  await page.waitForSelector('#view-stats .share-out img');
  await page.screenshot({ path: path.join(out, 'v2-5-stats.png'), fullPage: true });

  // Settings: dark theme + English
  await page.click('#settingsBtn');
  await page.click('button[data-theme="dark"]');
  await page.click('button[data-lang="en"]');
  assert.equal(await page.getAttribute('html', 'data-theme'), 'dark');
  await page.click('#settings .primary');
  assert.equal(await page.textContent('#tabbar [data-view="stats"] span'), 'Stats');
  await page.click('#tabbar [data-view="lists"]');
  await shot('v2-6-dark.png');

  // Loose JSON files from a different person do not land in @mario.rossi
  const looseF = path.join(out, 'following.json'), looseR = path.join(out, 'followers_1.json');
  fs.writeFileSync(looseF, JSON.stringify({ relationships_following: [e('q1'), e('q2'), e('q3')] }));
  fs.writeFileSync(looseR, JSON.stringify([e('q1')]));
  await page.click('#refreshBtn');
  await page.setInputFiles('#file', [looseF, looseR]);
  await page.waitForSelector('#app:not([hidden])');
  assert.equal(await page.isVisible('.account'), true, 'second account created');
  assert.equal(await page.$eval('#account', (s) => s.options.length), 2);
  await page.selectOption('#account', 'mario.rossi');
  assert.equal(await page.textContent('.chip[data-tab="notBack"] .n'), '2');

  // Device storage full: a new account's export still opens (session only) with a warning
  await page.evaluate(() => {
    let i = 0;
    for (const size of [262144, 16384, 1024, 64, 1]) {
      const chunk = 'x'.repeat(size);
      try { for (;;) localStorage.setItem('filler' + i++, chunk); } catch { /* next smaller size */ }
    }
  });
  const otherZip = await makeZip('instagram-luigi-2026-11-29-Q1w2E3.zip', 'huge');
  await page.click('#refreshBtn');
  await page.setInputFiles('#file', otherZip);
  await page.waitForSelector('#app:not([hidden])');
  assert.match(await page.textContent('#toast'), /Storage full/);
  assert.equal(await page.textContent('.chip[data-tab="notBack"] .n'), '2999');
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('filler')) localStorage.removeItem(k); });
  await page.reload();
  await page.waitForSelector('#app:not([hidden])');
  await page.selectOption('#account', 'mario.rossi');

  // Remember off keeps this session's history; reload then shows landing
  await page.click('#settingsBtn');
  await page.uncheck('#remember');
  await page.click('#settings .primary');
  await page.click('#tabbar [data-view="stats"]');
  assert.ok(await page.$('#view-stats [data-chart="hist"]'), 'history survives turning remember off');
  await page.reload();
  assert.equal(await page.isVisible('#landing'), true);
  assert.equal(await page.isVisible('#app'), false);

  assert.deepEqual(errors, []);
  await browser.close();
  server.close();
  console.log('E2E OK');
})().catch((err) => { console.error(err); process.exit(1); });
