import { stats, followsPerYear } from '../analysis.js';
import { esc, fmtDate, downloadBlob } from './dom.js';

const W = 600, H = 220, PAD = { l: 34, r: 8, t: 18, b: 26 };

function niceMax(v) {
  if (v <= 5) return 5;
  const p = 10 ** Math.floor(Math.log10(v));
  return Math.ceil(v / p) * p;
}

// Bar with 4px rounded top corners, square at the baseline.
function barPath(x, y, w, h) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function gridAndAxis(max, fmt = (v) => v) {
  const ih = H - PAD.t - PAD.b;
  return [0, 0.5, 1].map((f) => {
    const y = PAD.t + ih - f * ih;
    return `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y}" y2="${y}"/><text class="axis-label" x="${PAD.l - 6}" y="${y + 4}" text-anchor="end">${esc(fmt(Math.round(max * f)))}</text>`;
  }).join('');
}

function barChart(data, label) {
  const max = niceMax(Math.max(...data.map((d) => d.n), 1));
  const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
  const slot = iw / data.length;
  const bw = Math.max(2, Math.min(36, slot - 2));
  const top = data.reduce((a, b) => (b.n > a.n ? b : a), data[0]);
  const every = Math.ceil(data.length / 8);
  const bars = data.map((d, i) => {
    const h = (d.n / max) * ih;
    const x = PAD.l + i * slot + (slot - bw) / 2;
    const y = PAD.t + ih - h;
    const lab = i % every === 0 || i === data.length - 1 ? `<text class="axis-label" x="${x + bw / 2}" y="${H - 8}" text-anchor="middle">${d.year}</text>` : '';
    const val = d === top && d.n > 0 ? `<text class="value-label" x="${x + bw / 2}" y="${y - 5}" text-anchor="middle">${d.n}</text>` : '';
    const mark = h > 0 ? `<path class="bar-mark" d="${barPath(x, y, bw, h)}"/>` : '';
    return `<g class="b" data-tip="${esc(`${d.year}: ${d.n} ${label}`)}">${mark}<rect class="hit" x="${PAD.l + i * slot}" y="${PAD.t}" width="${slot}" height="${ih}"/>${lab}${val}</g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${gridAndAxis(max)}${bars}</svg>`;
}

function lineChart(points, lang) {
  const vals = points.map((p) => p.v);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = Math.max(4, hi - lo);
  const min = Math.max(0, Math.floor(lo - span * 0.25)), max = Math.ceil(hi + span * 0.25);
  const iw = W - PAD.l - PAD.r, ih = H - PAD.t - PAD.b;
  const t0 = points[0].at, t1 = points[points.length - 1].at;
  const x = (at) => PAD.l + (t1 === t0 ? iw / 2 : ((at - t0) / (t1 - t0)) * iw);
  const y = (v) => PAD.t + ih - ((v - min) / (max - min)) * ih;
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.at).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const grid = [0, 0.5, 1].map((f) => {
    const v = min + (max - min) * f, yy = PAD.t + ih - f * ih;
    return `<line class="grid" x1="${PAD.l}" x2="${W - PAD.r}" y1="${yy}" y2="${yy}"/><text class="axis-label" x="${PAD.l - 6}" y="${yy + 4}" text-anchor="end">${Math.round(v)}</text>`;
  }).join('');
  const dots = points.map((p, i) => {
    const last = i === points.length - 1;
    const tip = `${fmtDate(lang, p.at, { day: 'numeric', month: 'short', year: 'numeric' })}: ${p.v}`;
    return `<g class="b" data-tip="${esc(tip)}"><circle class="dot" cx="${x(p.at)}" cy="${y(p.v)}" r="5"/><circle class="hit" cx="${x(p.at)}" cy="${y(p.v)}" r="16"/>${last ? `<text class="value-label" x="${x(p.at)}" y="${y(p.v) - 10}" text-anchor="end">${p.v}</text>` : ''}</g>`;
  }).join('');
  const lab = [points[0], points[points.length - 1]].map((p, i) =>
    `<text class="axis-label" x="${x(p.at)}" y="${H - 8}" text-anchor="${i ? 'end' : 'start'}">${esc(fmtDate(lang, p.at, { day: 'numeric', month: 'short' }))}</text>`).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img">${grid}<path class="line-mark" d="${d}"/>${dots}${lab}</svg>`;
}

function table(rows, h1, h2) {
  return `<table class="data-table"><thead><tr><th>${esc(h1)}</th><th>${esc(h2)}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</tbody></table>`;
}

async function drawShareCard(s, t) {
  const c = document.createElement('canvas');
  c.width = 1080; c.height = 1920;
  const g = c.getContext('2d');
  try { await document.fonts.load('800 100px Bricolage'); await document.fonts.load('500 40px Bricolage'); } catch { /* fallback font */ }
  const F = (w, px) => `${w} ${px}px Bricolage, system-ui, sans-serif`;
  g.fillStyle = '#1E2BC8'; g.fillRect(0, 0, 1080, 1920);
  // Logo arrows
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 14; g.strokeStyle = '#fff';
  g.beginPath(); g.moveTo(100, 190); g.lineTo(250, 190); g.moveTo(212, 152); g.lineTo(250, 190); g.lineTo(212, 228); g.stroke();
  g.globalAlpha = .42; g.beginPath(); g.moveTo(260, 270); g.lineTo(110, 270); g.moveTo(148, 232); g.lineTo(110, 270); g.lineTo(148, 308); g.stroke(); g.globalAlpha = 1;
  g.strokeStyle = '#F2E35B'; g.lineWidth = 20; g.beginPath(); g.moveTo(195, 320); g.lineTo(270, 245); g.stroke();
  g.fillStyle = '#fff';
  g.font = F(800, 96); g.fillText(t('shareCardTop'), 100, 470, 880);
  const rows = [
    [t('statFollowers'), s.followers],
    [t('statFollowing'), s.following],
    [t('statMutual'), `${s.mutualPct}%`],
  ];
  let y = 700;
  for (const [k, v] of rows) {
    g.font = F(500, 46); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(k, 100, y);
    g.font = F(800, 150); g.fillStyle = '#fff'; g.fillText(String(v), 100, y + 150);
    y += 290;
  }
  // Highlighted "not following back"
  g.font = F(500, 46); g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(t('statNotBack'), 100, y);
  g.font = F(800, 150);
  const txt = String(s.notBack), w = g.measureText(txt).width;
  g.fillStyle = '#F2E35B'; g.fillRect(90, y + 70, w + 24, 90);
  g.fillStyle = '#16182B'; g.fillText(txt, 100, y + 150);
  g.font = F(600, 40); g.fillStyle = 'rgba(255,255,255,.9)';
  g.fillText('oakvx.github.io/chi-non-ricambia', 100, 1810);
  return new Promise((res) => c.toBlob(res, 'image/png'));
}

export function createStatsView(root, ctx) {
  let showTable = { year: false, hist: false };
  let shareBlob = null;
  let shareUrl = null;

  function render() {
    const t = ctx.t;
    const s = stats(ctx.snap, ctx.keep);
    const per = followsPerYear(ctx.snap.following);
    const hist = ctx.history().map((h) => ({ at: h.at, v: h.followers.length }));
    const tiles = `
      <dl class="tiles">
        <div class="tile hero-tile"><dt>${esc(t('statNotBack'))}</dt><dd>${s.notBack}</dd></div>
        <div class="tile"><dt>${esc(t('statFollowers'))}</dt><dd>${s.followers}</dd></div>
        <div class="tile"><dt>${esc(t('statFollowing'))}</dt><dd>${s.following}</dd></div>
        <div class="tile"><dt>${esc(t('statMutual'))}</dt><dd>${s.mutual}</dd></div>
        <div class="tile"><dt>${esc(t('statFans'))}</dt><dd>${s.fans}</dd></div>
      </dl>
      <p class="fact">${esc(t('mutualPct', { p: s.mutualPct }))}${s.ratio != null ? ` · ${esc(t('statRatio'))}: <strong>${s.ratio}</strong>` : ''}</p>
      ${s.oldestNotBack ? `<p class="fact">${esc(t('oldestNotBack', { u: s.oldestNotBack.u, date: fmtDate(ctx.lang, s.oldestNotBack.ts, { day: 'numeric', month: 'long', year: 'numeric' }) }))}</p>` : ''}`;

    const perYear = per.length ? `
      <h3>${esc(t('perYearTitle'))}</h3>
      <div class="chart" data-chart="year">${showTable.year ? table(per.map((d) => [d.year, d.n]), t('year'), t('count')) : barChart(per, t('count').toLowerCase())}</div>
      <button type="button" class="link-btn act-table" data-k="year">${esc(t(showTable.year ? 'chartView' : 'tableView'))}</button>` : '';

    const history = `
      <h3>${esc(t('historyTitle'))}</h3>
      ${hist.length < 2 ? `<p class="sub">${esc(t('historyNeedMore'))}</p>` : `
        <div class="chart" data-chart="hist">${showTable.hist ? table(hist.map((p) => [fmtDate(ctx.lang, p.at, { day: 'numeric', month: 'short', year: 'numeric' }), p.v]), t('date'), t('statFollowers')) : lineChart(hist, ctx.lang)}</div>
        <button type="button" class="link-btn act-table" data-k="hist">${esc(t(showTable.hist ? 'chartView' : 'tableView'))}</button>`}`;

    const share = `
      <section class="share">
        <h3>${esc(t('shareTitle'))}</h3>
        <p class="sub">${esc(t('shareHint'))}</p>
        <div class="share-out"></div>
        <div class="tools-row"><button type="button" class="btn open act-share-make">${esc(t('shareBtn'))}</button></div>
      </section>`;

    root.innerHTML = `<h2>${esc(t('statsTitle'))}</h2>${tiles}${perYear}${history}${share}`;
    shareBlob = null;
  }

  // Tooltip layer
  let tip;
  function showTip(g) {
    const chart = g.closest('.chart');
    if (!chart) return;
    if (!tip || tip.parentNode !== chart) { tip?.remove(); tip = document.createElement('div'); tip.className = 'tip'; chart.appendChild(tip); }
    tip.textContent = g.dataset.tip;
    const r = g.getBoundingClientRect(), cr = chart.getBoundingClientRect();
    tip.style.left = `${r.left - cr.left + r.width / 2}px`;
    tip.style.top = `${Math.max(0, (g.querySelector('.bar-mark, .dot')?.getBoundingClientRect().top ?? r.top) - cr.top)}px`;
    root.querySelectorAll('.bar-mark.active').forEach((m) => m.classList.remove('active'));
    g.querySelector('.bar-mark')?.classList.add('active');
  }
  function hideTip() { tip?.remove(); tip = null; root.querySelectorAll('.bar-mark.active').forEach((m) => m.classList.remove('active')); }
  root.addEventListener('pointerover', (e) => { const g = e.target.closest('g.b'); if (g) showTip(g); });
  root.addEventListener('pointerleave', hideTip, true);
  root.addEventListener('click', async (e) => {
    const g = e.target.closest('g.b');
    if (g) { showTip(g); return; }
    const tb = e.target.closest('.act-table');
    if (tb) { showTable[tb.dataset.k] = !showTable[tb.dataset.k]; render(); return; }
    if (e.target.closest('.act-share-make')) {
      const s = stats(ctx.snap, ctx.keep);
      if (shareUrl) URL.revokeObjectURL(shareUrl);
      shareBlob = await drawShareCard(s, ctx.t);
      const out = root.querySelector('.share-out');
      const url = shareUrl = URL.createObjectURL(shareBlob);
      const file = new File([shareBlob], 'chi-non-ricambia.png', { type: 'image/png' });
      const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
      root.querySelector('.act-share-make').hidden = true;
      out.innerHTML = `<img alt="" src="${url}"><div class="tools-row">${canShare ? `<button type="button" class="btn open act-share-now">${esc(ctx.t('shareNow'))}</button>` : ''}<button type="button" class="btn act-share-dl">${esc(ctx.t('download'))}</button></div>`;
      return;
    }
    if (e.target.closest('.act-share-now') && shareBlob) {
      try { await navigator.share({ files: [new File([shareBlob], 'chi-non-ricambia.png', { type: 'image/png' })] }); } catch { /* cancelled */ }
      return;
    }
    if (e.target.closest('.act-share-dl') && shareBlob) downloadBlob(shareBlob, 'chi-non-ricambia.png');
  });

  return { render };
}
