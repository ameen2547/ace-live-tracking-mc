// ACE_SRC=<patched Index.html> LIB=<dev-harness/lib.js> OUT=<folder> DICT=<I18nDict.html> node page.test.js : phone and PC with a mocked server
const { open, chromium } = require(require('path').resolve(process.env.LIB)), O = process.env.OUT;
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
(async () => {
  const b = await chromium.launch(), dict = require('fs').readFileSync(process.env.DICT, 'utf8').trim();
  const html = require('fs').readFileSync(process.env.ACE_SRC, 'utf8').replace('<head>', () => '<head><script>window.__R&&(__R.getI18nDictionary=()=>({version:"x",json:' + JSON.stringify(dict).replace(/<\//g, '<\\/') + '}))</script>');
  const all = [['pc', { desktop: true, w: 1440, h: 900 }], ['phone', { w: 390, h: 844 }]].filter((x) => !process.env.ONLY || x[0] === process.env.ONLY); // ONLY=pc | phone
  for (const [tag, o] of all) {
    const p = await open(b, { ...o, dpr: 2, html });
    const calm = () => p.evaluate(() => document.querySelectorAll('.fixed.inset-0').forEach((m) => /tatus|pendingAlert|copyReport/.test(m.id) && m.classList.add('hidden')));
    await p.evaluate(() => {
      const names = ['เฟิร์น', 'น่าน', 'พลอย', 'บีม', 'มายด์', 'ต้นข้าว'], setup = __R.getDailyEntrySetup();
      window.__day = { 'ACE A': 'เฟิร์น', 'ACE B': 'น่าน' };
      window.__set = { success: true, time: '08:00', names: null, auto: names, autoError: '', pick: 'all' };
      const rules = (pick) => ({ mcOptions: __set.names || __set.auto, canPickMc: pick !== false });
      __R.getDailyEntrySetup = () => ({ ...setup, entryRules: rules(window.__may) });
      const vj = __R.getDailyEntryVJs; __R.getDailyEntryVJs = (t) => ({ ...vj(t), mcName: __day[t] || 'มีน', mcScheduleExplicit: !!__day[t] });
      __R.saveDailyData = (x) => { window.__saved = x; if (x.mcPicked) __day[x.teamName] = x.mcName; return { success: true, message: 'บันทึกสำเร็จ' }; };
      __R.getEntrySettings = () => JSON.parse(JSON.stringify(__set));
      { const al = __R.getTodaySubmissionAlert; __R.getTodaySubmissionAlert = () => ({ ...al(), updateTime: __set.time }); }
      __R.saveEntrySettings = (x) => { window.__sent = x; Object.assign(__set, x); return { success: true, time: x.time, message: 'บันทึกการตั้งค่าแล้ว' }; };
      __R.getMcToolsSettings = () => ({ success: true, anomaly: { enabled: true, highPct: 400, lowPct: 80, minHistory: 3, minTypical: 0, teams: {} }, remind: { enabled: false, hours: [23, 3, 6], useGroup: true, lineIds: {} }, teams: ['ACE A'], mcNames: [], lineConfigured: true, triggerInstalled: true });
      if (window.aceFastCache) aceFastCache.clear();
      switchNavPage('form'); loadInitialData('December 2026');
    });
    await p.waitForTimeout(1500); await calm();
    const team = async (t) => { await p.selectOption('#teamSelect', t); await p.waitForTimeout(900); await calm(); };
    const mc = () => p.evaluate(() => [mcInput.value, [...mcInput.options].map((x) => x.value).join(), mcPickNote.textContent, mcInput.disabled]);
    await team('ACE A'); let r = await mc();
    ok(tag + ' starts on the scheduled MC, others to choose', r[0] === 'เฟิร์น' && r[1] === ',เฟิร์น,น่าน,พลอย,บีม,มายด์,ต้นข้าว' && /ตามตาราง/.test(r[2]) && !r[3], r);
    await p.selectOption('#mcInput', 'พลอย'); r = await mc(); ok('hint says the schedule will change', /แก้ตาราง/.test(r[2]), r);
    await p.evaluate(() => mcInput.scrollIntoView({ block: 'center' })); await p.waitForTimeout(400); await p.screenshot({ path: `${O}/${tag}-entry.png` });
    r = await p.evaluate(() => { const s = getComputedStyle(mcInput), a = getComputedStyle(teamSelect), n = mcPickNote.getBoundingClientRect(); return [s.height === a.height, s.color === a.color, s.backgroundColor === a.backgroundColor, n.right <= innerWidth, document.documentElement.scrollWidth <= innerWidth]; });
    ok('looks like the team field, fits', r.every(Boolean), r);
    r = await p.evaluate(() => { const c = mcInput.parentNode, o = opNameInput.parentNode; return [c !== o, c.querySelectorAll('input').length === 0, /ชื่อ OP/.test(o.textContent), !/ชื่อ OP/.test(c.textContent)]; });
    ok('date and MC boxes line up', await p.evaluate(() => Math.abs(dateSelect.getBoundingClientRect().top - mcInput.getBoundingClientRect().top) < 2), await p.evaluate(() => [dateSelect.getBoundingClientRect().top, mcInput.getBoundingClientRect().top]));
    ok('the OP field keeps its own cell and label', r.every(Boolean), r);
    await team('ACE B'); r = await mc(); ok('other team: its own MC again', r[0] === 'น่าน' && /ตามตาราง/.test(r[2]), r);
    await team('ACE A'); r = await mc(); ok('unsaved choice is not carried along', r[0] === 'เฟิร์น', r);
    const send = async () => { await p.evaluate(() => { opNameInput.value = 'โอ'; liveAccountInput.value = 'ace.live.a'; breakCountInput.value = 1; totalHoursInput.value = 3; if (!liveStudioSelect.value) liveStudioSelect.selectedIndex = 1; window.__saved = null; saveData(); }); await p.waitForTimeout(700); await calm(); return p.evaluate(() => __saved); };
    r = await send(); ok('untouched: not marked as chosen', r && r.mcName === 'เฟิร์น' && r.mcPicked === false, r && [r.mcName, r.mcPicked]);
    await p.waitForFunction(() => !saveBtn.disabled); await p.waitForTimeout(3000); await calm(); await p.selectOption('#mcInput', 'บีม'); r = await send(); ok('chosen name is sent', r && r.mcName === 'บีม' && r.mcPicked === true, r && [r.mcName, r.mcPicked]);
    r = await mc(); ok('after saving it is the scheduled one', r[0] === 'บีม' && /ตามตาราง/.test(r[2]), r);
    await team('ACE C'); r = await mc(); ok('no schedule: usual MC kept although not in the list', r[0] === 'มีน' && /ประจำทีม/.test(r[2]), r);
    // settings
    await p.evaluate(() => switchNavPage('mcTools')); await p.waitForTimeout(900); await calm(); await p.evaluate(() => scrollTo(0, 0));
    r = await p.evaluate(() => [aerNames.children.length, aerMode.textContent, aerTime.value, aerAuto.classList.contains('hidden'), aerExample.textContent, !!document.getElementById('mctAOn')]); ok('settings card', r[0] === 6 && /อัตโนมัติ/.test(r[1]) && r[2] === '08:00' && r[3] && /กรอกได้ถึง 08:00/.test(r[4]) && r[5], r);
    await p.fill('#aerNew', 'หยก <b>'); await p.press('#aerNew', 'Enter'); await p.click('#aerNames button >> nth=0'); await p.fill('#aerTime', '09:30');
    r = await p.evaluate(() => [aerNames.children.length, !!aerNames.querySelector('b'), aerMode.textContent, aerExample.textContent]); ok('add, remove, time', r[0] === 6 && !r[1] && /กำหนดเอง/.test(r[2]) && /09:30/.test(r[3]), r);
    await p.evaluate(() => { const i = [...aerNames.querySelectorAll('.aer-chip')].findIndex((x) => /หยก/.test(x.textContent)); aerNames.querySelectorAll('button')[i].click(); });
    await p.fill('#aerNew', 'หยก'); await p.click('#aerAdd'); await p.evaluate(() => { document.activeElement.blur(); aceEntryRules_ = document.getElementById('aceEntryRules'); aceEntryRules_.scrollIntoView(); scrollBy(0, -110); }); await p.waitForTimeout(400); await p.screenshot({ path: `${O}/${tag}-settings.png` });
    r = await p.evaluate(() => { const h = document.getElementById('aceEntryRules'); return [...h.querySelectorAll('*')].filter((e) => { const x = e.getBoundingClientRect(); return x.width && (x.right > innerWidth + 1 || x.left < 0); }).length; }); ok('nothing cut off', r === 0, r);
    await p.click('#aerSave'); await p.waitForTimeout(700);
    r = await p.evaluate(() => [__sent.time, __sent.names.includes('หยก'), aceRound.time, localStorage.ace_round_time, headerResetCountdown.dataset.aceRound]); ok('saved and used at once', r[0] === '09:30' && r[1] && r.slice(2).every((x) => x === '09:30'), r);
    r = await p.evaluate(() => { const out = []; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (/08[:.]00/.test(n.nodeValue) && !/SCRIPT|STYLE|OPTION/.test(n.parentNode.tagName) && n.parentNode.id !== 'alertRoundTime') out.push(n.parentNode.id + '|' + n.parentNode.className + '|' + n.nodeValue.trim().slice(0, 80)); return [out, document.querySelector('#pageForm').textContent.includes('รอบอัปเดต 09.30 น.')]; }); ok('no 08:00 left on the page', !r[0].length && r[1], r);
    r = await p.evaluate(() => { const f = (h, m) => aceRound.before(new Date(2026, 11, 27, h, m)); return [f(9, 29), f(9, 30), f(8, 10)]; }); ok('day rule', r.join() === 'true,false,true', r);
    r = await p.evaluate(() => { switchNavPage('form'); const s = appLanguageSelect; s.value = 'en'; s.dispatchEvent(new Event('change', { bubbles: true })); return new Promise((d) => setTimeout(() => d([dateSelect.parentNode.textContent.replace(/\s+/g, ' ').slice(0, 60), mcPickNote.textContent, mcInput.options[0].textContent, mcInput.options[2].textContent]), 500)); });
    ok('english, names untouched', /09:30/.test(r[0]) && !/[ก-๙]/.test(r[0]) && !/[ก-๙]/.test(r[1] + r[2]) && /[ก-๙]/.test(r[3]), r);
    await p.evaluate(() => { const s = appLanguageSelect; s.value = 'th'; s.dispatchEvent(new Event('change', { bubbles: true })); window.__may = false; aceFastCache.clear(); loadInitialData('December 2026'); }); await p.waitForTimeout(1500); await team('ACE A');
    r = await mc(); ok('admin only: shown, not selectable', r[0] === 'บีม' && r[3], r);
    ok('no js errors', !p.errs.length, p.errs); await p.close();
  }
  await b.close(); console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
