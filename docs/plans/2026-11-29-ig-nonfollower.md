# IG Non-Follower Implementation Plan


**Goal:** Static PWA that reads an Instagram data export in the browser and lists accounts you follow that don't follow back.

**Architecture:** No server. Pure ES-module logic (`src/parser.js`) tested with Node's built-in test runner; thin DOM layer (`src/app.js`) wires upload → parse → render. JSZip vendored locally to unzip the export.

**Tech Stack:** HTML/CSS/vanilla JS (ES modules), JSZip 3.x (vendored), `node --test`.

**Spec:** `docs/specs/2026-11-29-ig-nonfollower-design.md`

## Global Constraints
- No network requests with user data; no external CDN at runtime (JSZip in `vendor/`).
- No Instagram login, no automatic unfollow, never ask for a password.
- UI strings in Italian and English; default from `navigator.language` (it* → it, else en).
- "Fatto" state persisted in `localStorage` key `ignf.done` (JSON array of usernames).
- Profile link: `https://www.instagram.com/<username>/`, opens in new tab.

## Review Focus
- Export in HTML format instead of JSON → clear message telling user to re-export as JSON (test in Task 1).
- Zip with followers split across `followers_1.json`, `followers_2.json`… → all merged (Task 1).
- Newer export where username is in `title` and `string_list_data[0].value` missing/href only → still extracted (Task 1).
- Username case differences (`Mario` vs `mario`) → compared case-insensitively (Task 1).
- Zip with neither following nor followers file → error message, no crash (Task 1).

---

### Task 1: Parser (pure logic)

**Files:**
- Create: `src/parser.js`
- Test: `tests/parser.test.mjs`

**Interfaces:**
- Produces:
  - `extractUsernames(json: any): string[]` — accepts array (followers format) or object with `relationships_following` / `relationships_followers`; for each entry takes `string_list_data[0].value`, else `title`, else parses username from `string_list_data[0].href`; lowercased, deduped.
  - `classifyFiles(files: {name: string, text: string}[]): {following: string[], followers: string[]}` — `following.json` → following; `followers_*.json` / `followers.json` → followers (merged). Throws `Error('HTML_EXPORT')` if any name ends `.html` matching followers/following and no JSON ones; throws `Error('NO_FILES')` if neither found.
  - `nonFollowers(following: string[], followers: string[]): string[]` — sorted alphabetically.

- [ ] **Step 1: Write failing tests** — cases: old format (`value`), new format (`title` only), href-only, multi followers files merged, case-insensitive match, `HTML_EXPORT`, `NO_FILES`, `nonFollowers(['a','b','c'],['b'])` → `['a','c']`.
- [ ] **Step 2: Run** `node --test tests/` → FAIL (module missing).
- [ ] **Step 3: Implement** `src/parser.js`.
- [ ] **Step 4: Run** `node --test tests/` → all PASS.
- [ ] **Step 5: Commit** `feat: parser for instagram export`.

### Task 2: i18n + storage helpers

**Files:**
- Create: `src/i18n.js`, `src/storage.js`
- Test: `tests/helpers.test.mjs`

**Interfaces:**
- Produces: `pickLang(navLang: string): 'it'|'en'`; `t(lang, key): string` (same key set in both langs; test asserts key parity); `loadDone(store): Set<string>`, `saveDone(store, set)` where `store` has `getItem/setItem` (localStorage-compatible; corrupt JSON → empty set).

- [ ] Step 1: tests (pickLang('it-IT')→'it', 'en-US'→'en', key parity, corrupt storage → empty Set, round-trip).
- [ ] Step 2: run → FAIL. Step 3: implement. Step 4: run → PASS. Step 5: commit.

### Task 3: UI + PWA

**Files:**
- Create: `index.html`, `styles.css`, `src/app.js`, `manifest.webmanifest`, `sw.js`, `icon.svg`, `vendor/jszip.min.js`, `README.md`

**Interfaces:**
- Consumes: everything from Tasks 1–2; global `JSZip`.

Screens: (1) intro + step-by-step guide to "Download your information" (JSON format, Followers and following); (2) file input accepting `.zip,.json` (multiple); (3) results: counters (following / followers / not following back), search box, list rows `@user [Apri profilo] [✓ Fatto]`, toggle "nascondi fatti", reset button. Language toggle IT/EN. Mobile-first. Service worker caches app shell for offline.

- [ ] Step 1: build files.
- [ ] Step 2: Verify with Playwright: serve dir, upload a fixture zip built from Task 1 fixtures, assert counter and rows, click "Fatto", reload, assert persisted; upload HTML fixture → error message visible. Screenshot on mobile viewport.
- [ ] Step 3: commit `feat: ui and pwa`.
