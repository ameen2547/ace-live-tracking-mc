// ACE_SRC=<patched Index.html> ACE_SYS=<patched folder> H=<dev-harness real-server copy with node_modules> DATA=<months per VJ json> OUT=<folder> node page.test.js
// From v166 on the app checks the hash of html2pdf.js 0.14.0: give that file in HTML2PDF.
// The page against the real server files. DATA holds the figures of the sample report, so every total can be compared with it.
const path = require('path'), fs = require('fs'), H = path.resolve(process.env.H), O = process.env.OUT;
const { open, chromium, mock } = require(H + '/lib'), { setup } = require(H + '/server'), vm = require('vm');
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
const F = JSON.parse(fs.readFileSync(process.env.DATA)), E = F.expect, NAMES = ['MAY 2026', 'JUNE 2026', 'JULY 2026', 'AUGUST 2026', 'SEPTEMBER 2026', 'OCTOBER 2026', 'November 2026', 'DECEMBER 2026'], DAYS = [31, 30, 31, 31, 30, 31, 30, 31];
const s = setup(), ss = s.c.SpreadsheetApp.openById();
const fix = () => Object.keys(s.sheets).forEach((n) => { const sh = s.sheets[n]; sh.getName = () => n; sh.getDataRange = () => sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()); });
const targets = [['VJ', 'Target', 'By', 'At', 'Month']];
NAMES.forEach((name, m) => {
  const sh = ss.insertSheet(name), n = DAYS[m], used = m === 7 ? 24 : n;
  sh.appendRow(['TEAM', 'LIVE', 'OP', 'MC', 'VJ', ...Array.from({ length: n }, (_, i) => i + 1)]);
  F.vjs.forEach((v) => {
    const start = v.new ? 7 : v.v.findIndex((x) => x > 0);
    if (m < start) return; // a VJ with no score at all is listed in every month
    const each = Math.floor(v.v[m] / used), days = Array.from({ length: n }, (_, d) => (d < used && v.v[m] ? (d === used - 1 ? v.v[m] - each * (used - 1) : each) : ''));
    sh.appendRow([v.team[m], '', '', '', v.name, ...days]);
    if (m >= 6 && v.v[m]) targets.push([v.name, String(Math.ceil(v.v[m] / 90000) * 100000), '', '', name]);
  });
});
const GONE = F.vjs.filter((v) => v.v[0] + v.v[1] + v.v[2] > 0 && !v.v[7]).map((v) => v.name); // sample only: old VJs with no score in the last month
const staff = ss.insertSheet('vj mc all'); staff.appendRow(Array(13).fill('x')); F.vjs.forEach((v) => staff.appendRow(['', v.name, v.team[7] || '', '', '', '', '', '', '', '', '', '', GONE.includes(v.name) ? 'ลาออก' : 'ACTIVE']));
ss.insertSheet('KPI_Targets').rows.push(...targets); fix();
const w = { window: {}, sessionStorage: {} }; w.window.window = w.window; vm.createContext(w); vm.runInContext('(' + mock + ')()', w);
const R = w.window.__R; Object.keys(R).forEach((n) => { s.c[n] = (...a) => R[n](...a); });
s.c.recordExportActivity = (...a) => { (s.log = s.log || []).push(a.slice(0, 3)); return { success: true }; };
const gas = async (n, a) => { fix(); try { return JSON.stringify({ v: s.c[n](...JSON.parse(a)) }); } catch (e) { return JSON.stringify({ e: e.message }); } };
const names = Object.keys(s.c).filter((n) => typeof s.c[n] === 'function' && !n.endsWith('_'));
(async () => {
  const b = await chromium.launch(), token = s.login('boss'); fix();
  for (const [tag, o] of [['pc', { desktop: true, w: 1440, h: 900 }], ['phone', { w: 390, h: 844 }]].filter((x) => !process.env.ONLY || x[0] === process.env.ONLY)) {
    const p = await open(b, { ...o, dpr: 2, gas, names, token });
    const calm = () => p.evaluate(() => document.querySelectorAll('.fixed.inset-0').forEach((m) => /tatus|pendingAlert/.test(m.id) && m.classList.add('hidden')));
    await p.evaluate(() => switchNavPage('multiMonth')); await p.waitForSelector('#pageMultiMonth .mmk-t', { timeout: 15000 }); await p.waitForTimeout(1500); await calm();
    let r = await p.evaluate((E) => { const x = aceMultiMonth.compute(), g = (n) => x.teams.find((t) => t.name.replace(/\s/g, '') === n); return { grand: x.grand.total, by: x.grand.cells.map((c) => c.v), moved: x.moved, fresh: x.fresh, teams: x.teams.map((t) => [t.name, t.total, t.cells.map((c) => c.v), t.cells.map((c) => c.p)]), n: x.vjs.length, vjSum: x.vjs.reduce((a, v) => a + v.total, 0), mover: x.vjs.find((v) => v.name === E.mover), first: x.vjs[0].name }; }, E);
    ok(tag + ' grand total = team totals of the sample', Math.abs(r.grand - E.total) < 1 && Math.abs(r.vjSum - r.grand) < 1, [r.grand, r.vjSum]);
    ok(tag + ' moved and new', r.moved === E.moved && r.fresh === E.fresh, [r.moved, r.fresh]);
    const want = {}; Object.entries(F.teams).forEach(([k, v]) => { const n = k.replace(/\s/g, ''); want[n] = v.map((x, i) => x + (want[n] ? want[n][i] : 0)); });
    ok(tag + ' every team and month', r.teams.length === 16 && r.teams.every((t) => want[t[0].replace(/\s/g, '')].every((x, i) => Math.abs(x - (i < 8 ? t[2][i] : t[1])) < 1)), r.teams);
    const T = r.teams.find((t) => t[0] === E.team); ok(tag + ' MoM as in the sample', T[3].join() === E.mom, T);
    ok(tag + ' note of a move', r.mover.moves.length === 1 && r.mover.moves[0].join('>') === E.move && r.first === E.first, r.mover);
    r = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, tab: [...document.querySelectorAll('#aceMergedTabs button')].map((x) => x.textContent + (x.getAttribute('aria-current') || '')), kpi: mmkKpiBox.style.display, same: mmkSameText.textContent, rows: document.querySelectorAll('#mmkBody .mmk-note').length }));
    ok(tag + ' page', r.wide <= 0 && r.tab.includes('เทียบหลายเดือนpage') && r.kpi === '' && /1–\d+/.test(r.same) && r.rows === 60, r);
    await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300); await p.screenshot({ path: `${O}/${tag}-1.png` });
    await p.evaluate(() => { const c = document.querySelectorAll('#mmkBody section')[1]; c.scrollIntoView(); scrollBy(0, -140); document.querySelectorAll('#mmkBody .feat-table-wrap')[1].scrollLeft = 9999; }); await p.waitForTimeout(400); await p.screenshot({ path: `${O}/${tag}-2.png` });
    // filters
    r = await p.evaluate(async (E) => {
      const set = (id, v) => { const e = document.getElementById(id); if (e.type === 'checkbox') e.checked = v; else e.value = v; e.onchange ? e.onchange() : e.oninput(); }, out = {};
      set('mmkSame', true); let x = aceMultiMonth.compute(); out.same = x.grand.cells.map((c) => Math.round(c.v)); set('mmkSame', false);
      set('mmkFrom', '5'); x = aceMultiMonth.compute(); out.range = [x.months.length, x.grand.cells[0].p, x.teams.find((t) => t.name === E.team).cells[0].p, x.moved]; out.old = x.vjs.some((v) => !v.total && v.name !== E.idle);
      set('mmkTeam', E.one); x = aceMultiMonth.compute(); out.team = [x.teams.length, x.teams[0].total, x.vjs.reduce((a, v) => a + v.total, 0)]; set('mmkTeam', '');
      set('mmkFrom', '0'); document.querySelector('[data-mmk-kind=moved]').click(); out.kind = document.querySelectorAll('#mmkBody .mmk-note').length; document.querySelector('[data-mmk-kind=moved]').click();
      document.querySelector('[data-mmk-kind=resigned]').click(); out.gone = [document.querySelectorAll('#mmkBody .mmk-note').length, document.querySelectorAll('#mmkBody .mmk-n.rs').length, aceMultiMonth.compute().gone]; const sp = aceMultiMonth.specs()[1], at = sp.header.indexOf('สถานะ'); out.xls = sp.rows.filter((q) => q[at] === 'ลาออกแล้ว').length; document.querySelector('[data-mmk-kind=resigned]').click();
      set('mmkKpi', true); out.kpi = document.querySelectorAll('.mmk-k').length; set('mmkKpi', false); document.querySelector('[data-mmk-all]').click(); out.all = document.querySelectorAll('#mmkBody .mmk-note').length; return out;
    }, E);
    ok(tag + ' filters', r.same[7] === E.last && r.same[6] < E.prev && r.same[6] > E.prev / 2 && r.range[0] === 3 && r.range[1] === E.step && r.range[2] === 100 && Math.abs(r.team[1] - r.team[2]) < 1 && r.kind === E.moved && GONE.length > 0 && r.gone.concat(r.xls).every((n) => n === GONE.length) && r.kpi > 50 && r.all === F.vjs.length, r);
    // files
    r = await p.evaluate(() => { const h = document.createElement('div'); h.style.cssText = 'position:fixed;left:-10000px;top:0;width:297mm'; document.body.appendChild(h); const pg = aceMultiMonth.build(h); const out = { n: pg.length, rows: h.querySelectorAll('tbody tr').length, over: pg.filter((x) => x.firstChild.scrollHeight > x.firstChild.clientHeight + 1 || x.firstChild.scrollWidth > x.firstChild.clientWidth + 1).length, empty: [...h.querySelectorAll('tbody')].filter((x) => !x.children.length).length, cut: [...h.querySelectorAll('th,td')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent).slice(0, 9), moving: [...h.querySelectorAll('*')].filter((x) => { const c = getComputedStyle(x); return c.animationName !== 'none' || c.opacity !== '1' || c.letterSpacing !== 'normal'; }).length, tall: Math.max(...[...h.querySelectorAll('tr.tot')].map((x) => x.offsetHeight)) }; h.remove(); return out; });
    ok(tag + ' report pages', r.over === 0 && r.empty === 0 && !r.cut.length && r.moving === 0 && r.tall < 32 && r.rows === 16 + 1 + F.vjs.length + 1, r); console.log('   pages', r.n);
    if (tag === 'pc') {
      await p.route('**/html2pdf*', (q) => q.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(process.env.HTML2PDF || H + '/node_modules/html2pdf.js/dist/html2pdf.bundle.min.js') }));
      await p.route('**/exceljs*/**', (q) => q.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(H + '/node_modules/exceljs/dist/exceljs.min.js') }));
      await p.evaluate(() => { window.aceExportWatermark = null; });
      for (const kind of ['pdf', 'excel']) { const d = p.waitForEvent('download', { timeout: 120000 }); await p.click(`[data-mmk=${kind}]`); const f = await d; await f.saveAs(`${O}/report.${kind === 'pdf' ? 'pdf' : 'xlsx'}`); ok('download ' + f.suggestedFilename(), true); }
      await p.waitForTimeout(500); ok('exports logged', (s.log || []).map((x) => x[0]).join() === 'EXPORT_REPORT_PDF,EXPORT_REPORT_XLSX', s.log);
      await p.evaluate(() => { window.print = () => { window.__root = document.getElementById('arkPrintRoot').querySelectorAll('.mmr').length; window.dispatchEvent(new Event('beforeprint')); }; }); 
      await p.evaluate(() => { aceMultiMonth.print(); }); await p.waitForTimeout(300); fs.writeFileSync(`${O}/print.pdf`, await p.pdf({ preferCSSPageSize: true, printBackground: true })); await p.waitForTimeout(2000);
      ok('printout is not blank', fs.statSync(`${O}/print.pdf`).size > 50000, fs.statSync(`${O}/print.pdf`).size);
      ok('print root cleaned', await p.evaluate(() => window.__root > 3 && !document.getElementById('arkPrintRoot')));
    }
    ok(tag + ' no page errors', !p.errs.length, p.errs);
    await p.context().close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
