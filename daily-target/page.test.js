// ACE_SRC=<Index.html> LIB=<dev-harness/lib.js> OUT=<folder> node page.test.js : phone and PC with a mocked server
const { open, chromium } = require(require('path').resolve(process.env.LIB)), O = process.env.OUT;
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
(async () => {
  const b = await chromium.launch();
  for (const [tag, o] of [['pc', { desktop: true, w: 1440, h: 900 }], ['phone', { w: 390, h: 844 }]]) {
    const p = await open(b, { ...o, dpr: 2 });
    const calm = () => p.evaluate(() => document.querySelectorAll('.fixed.inset-0').forEach((m) => /tatus|pendingAlert/.test(m.id) && m.classList.add('hidden')));
    await p.evaluate(() => {
      window.__cfg = { success: true, min: 5000, teams: {}, acts: [{ name: 'จับสลาก', note: 'เมื่อได้ยอด 20k ต่อวัน', min: 20000 }], by: 'มีน', at: '2026-12-25 21:50', canEditAll: true, editTeams: ['ACE A', 'ACE B', 'ACE C', 'ACE STAR', 'ACE NOVA', 'ACE LUNA'] };
      __R.getDailyTargets = () => window.__cfg; __R.saveDailyTargets = (x) => { window.__saved = x; const n = (v) => Number(String(v).replace(/,/g, '')) || 0; __cfg.min = n(x.min); __cfg.acts = x.acts.map((a) => ({ ...a, min: n(a.min) })); __cfg.teams = {}; for (const k in x.teams) if (x.teams[k]) __cfg.teams[k.toLowerCase()] = n(x.teams[k]); return { success: true, message: 'บันทึกเป้ารายวันแล้ว' }; };
      __R.accountHello = () => ({ success: true, expiresAt: window.__exp }); switchNavPage('form'); aceDailyTarget.reload();
    });
    await p.waitForTimeout(700); await calm();
    for (const [i, v] of [[3, '4200'], [4, '20k'], [5, '0'], [6, '5000']]) await p.fill('#vj_input_' + i, v);
    await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(300);
    let r = await p.evaluate(() => [...document.querySelectorAll('.vj-entry-card')].map((c) => c.dataset.dt + '|' + c.querySelector('.dt-chip').textContent));
    ok(tag + ' entry states', r[0] === 'hit|✓ ถึงเป้า' && r[2] === '|' && r[3] === 'miss|▼ ขาด 800' && r[4] === 'act|★ จับสลาก' && r[5] === 'miss|▼ ขาด 5,000' && r[6].startsWith('hit') && r[7] === '|', r);
    r = await p.evaluate(() => dtBar.innerText.replace(/\s+/g, ' ')); ok('bar counts', /5,000/.test(r) && /ถึง 4/.test(r) && /ไม่ถึง 2/.test(r), r);
    r = await p.evaluate(() => { const c = document.querySelectorAll('.vj-entry-card'), g = (e) => getComputedStyle(e); return [g(c[0]).boxShadow, g(c[3]).boxShadow, g(c[4]).boxShadow, g(c[5]).boxShadow, g(c[3].querySelector('.dt-chip')).color]; });
    ok('card colors win over the layout', /34, 197, 94/.test(r[0]) && /244, 63, 94/.test(r[1]) && /245, 158, 11/.test(r[2]) && /244, 63, 94/.test(r[3]) && r[4] === 'rgb(159, 18, 57)', r);
    r = await p.evaluate(() => currentVJs.map((v) => v.value).join()); ok('figures untouched', r === '12500,8300,OFF,4200,20k,0,5000,', r);
    await p.evaluate(() => dtBar.scrollIntoView({ block: 'center' })); await p.evaluate(() => scrollBy(0, 180)); await p.waitForTimeout(500); await p.screenshot({ path: `${O}/${tag}-entry.png` });
    await p.click('#dtBar button'); await p.waitForTimeout(300); await p.screenshot({ path: `${O}/${tag}-settings.png` });
    await p.fill('[data-team="ACE A"]', '9,000'); await p.click('[data-dt-add]'); await p.click('#dtSave'); await p.waitForTimeout(500);
    r = await p.evaluate(() => [!document.getElementById('dtDlg'), __saved.teams['ACE A'], __saved.acts.length, document.querySelectorAll('.vj-entry-card')[1].dataset.dt, teamSelect.value]); ok('team target saved and applied', r[0] && r[1] === '9,000' && r[2] === 1 && (r[4] !== 'ACE A' || r[3] === 'miss'), r);
    await p.click('#dtBar button'); await p.evaluate(() => { __R.saveDailyTargets = () => ({ success: false, message: 'ไม่ได้<b>' }); }); await p.click('#dtSave'); await p.waitForTimeout(400);
    ok('save error shown', await p.evaluate(() => dtErr.textContent.includes('ไม่ได้<b>'))); await p.click('[data-dt-close]');
    await p.evaluate(() => { __cfg.teams = {}; aceDailyTarget.reload(); switchNavPage('summary'); }); await p.waitForTimeout(1800); await calm();
    await p.evaluate(() => dtGrid.scrollIntoView({ block: 'start' })); await p.evaluate(() => scrollBy(0, -90)); await p.waitForTimeout(500); await p.screenshot({ path: `${O}/${tag}-dashboard.png` });
    r = await p.evaluate(() => { const rows = dtGrid.querySelectorAll('tbody tr'), v = currentSummaryData.allVJsDetailed; let wrong = 0; rows.forEach((tr, i) => { const hit = v[i].dailyBreakdown.filter((d) => d.value && Number(d.value) >= 5000).length, all = v[i].dailyBreakdown.filter((d) => d.value).length; if (tr.cells[1].textContent !== hit + '/' + all) wrong++; }); return [rows.length, wrong, dtGrid.querySelectorAll('.dt-miss').length, document.documentElement.scrollWidth, innerWidth]; });
    ok('grid matches data, page not wider', r[0] === 30 && !r[1] && r[2] > 1 && r[3] <= r[4], r);
    await p.selectOption('#dtGrid select', { index: 1 }); ok('team filter', await p.evaluate(() => dtGrid.querySelectorAll('tbody tr').length === 5));
    await p.evaluate(() => openVJProfileByIndex(0)); await p.waitForTimeout(500); ok('popup days colored', await p.evaluate(() => document.querySelectorAll('#vjProfileModalBody .dt-pill').length > 10)); await p.screenshot({ path: `${O}/${tag}-popup.png` });
    r = await p.evaluate(() => { document.getElementById('vjProfileModal').classList.add('hidden'); const s = appLanguageSelect; s.value = 'en'; s.dispatchEvent(new Event('change', { bubbles: true })); return new Promise((d) => setTimeout(() => d(dtGrid.innerText.slice(0, 40)), 300)); }); ok('english', /Daily figures against target/.test(r), r);
    // sign-in renewal in the browser
    r = await p.evaluate(async () => { window.__exp = Date.now() + 5 * 3600e3; loggedUserInfo.sessionExpiresAt = Date.now() + 1000 * 60 * 20; featState.helloAt = 0; __calls.length = 0; document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); await new Promise((d) => setTimeout(d, 300)); return [__calls.filter((c) => c === 'accountHello').length, loggedUserInfo.sessionExpiresAt === __exp, JSON.parse(localStorage.ace_session_v1).expiresAt === __exp]; });
    ok('renewed near expiry and stored', r[0] === 1 && r[1] && r[2], r);
    ok('logos shown', await p.evaluate(() => !document.querySelector('img[data-ace-logo]') && FEAT_LOGO_DATA.length > 11000 && document.querySelector('#appHeader img').naturalWidth > 0));
    ok('no js errors', !p.errs.length, p.errs); await p.close();
  }
  await b.close(); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})();
