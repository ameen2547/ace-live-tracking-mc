// ACE_CHANNEL=chrome (optional, uses the installed Chrome) node page.test.js <folder with node_modules: playwright @fontsource/ibm-plex-sans-thai @fortawesome/fontawesome-free@6.4.0 chart.js> <system before> <system after>: the page with the real server files on sample sheets.
// Every server call takes DELAY ms, so the times show the calls that wait for each other, not Google's own speed.
const path = require('path');
process.env.ACE_NM = path.resolve(process.argv[2], 'node_modules').replace(/\\/g, '/') + '/';
const { open, chromium, mock } = require('./page-lib.js'), { setup } = require('./server.test.js'), DELAY = 1000;
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
(async () => {
  const b = await chromium.launch(process.env.ACE_CHANNEL ? { channel: process.env.ACE_CHANNEL } : {}), times = {}, forms = {};
  const one = async (ver, dir, tag, o) => {
    const s = setup(dir), token = s.login('mint'), name = ver + ' ' + tag, log = [];
    let down = false;
    const gas = async (n, a) => { log.push(n); await new Promise((r) => setTimeout(r, DELAY)); if (down) return JSON.stringify({ e: 'NetworkError: HTTP 0' }); try { return JSON.stringify({ v: s.c[n](...JSON.parse(a)) }); } catch (e) { return JSON.stringify({ e: e.message }); } };
    const names = Object.keys(s.c).filter((n) => typeof s.c[n] === 'function' && !n.endsWith('_'));
    process.env.ACE_SRC = path.join(dir, 'Index.html');
    const fs = require('fs'), p = await open(b, { ...o, login: true, gas, names, token, html: fs.readFileSync(path.join(dir, 'Index.html'), 'utf8') });
    await p.evaluate(() => { localStorage.setItem('ace_selected_team', '105-ACE'); dateSelect.value = '12'; });
    const entryCalls = () => log.filter((n) => /^getDailyEntry(VJs|Setup|Start|OPS)|^getAppStartup/.test(n));
    const state = () => p.evaluate(() => ({ team: teamSelect.value, day: dateSelect.value, names: currentVJs.map((v) => v.vjName + '=' + v.value).join(), op: opNameInput.value, mc: mcInput.value, room: liveStudioSelect.value, acc: liveAccountInput.value, opts: opNameSuggestions.children.length }));
    const ready = (t, op) => p.waitForFunction(([t, op]) => teamSelect.value === t && currentVJs.length && !vjContainer.classList.contains('hidden') && opNameInput.value !== '' && (!op || opNameSuggestions.children.length), [t, op], { timeout: 15000, polling: 20 }).catch(async (e) => { console.log(name, 'STUCK', t, JSON.stringify(await state()), log.join(), p.errs); await p.screenshot({ path: path.join(process.argv[2], 'stuck.png') }); throw e; });
    let t0 = Date.now();
    await p.evaluate((tok) => { showMainApp({ role: 'ADMIN', name: 'Mint', username: 'mint', sessionToken: tok }); }, token);
    await ready('105-ACE', true); times[name + ' open'] = Date.now() - t0; const first = await state(), c1 = entryCalls().slice(); await p.waitForTimeout(2500);
    log.length = 0; t0 = Date.now();
    await p.evaluate(() => { opNameSuggestions.innerHTML = ''; teamSelect.value = '102 - ACE'; onTeamOrDateChange(); });
    await ready('102 - ACE', true); times[name + ' switch'] = Date.now() - t0; const second = await state(), c2 = entryCalls().slice();
    await p.waitForTimeout(1500); log.length = 0; t0 = Date.now();
    await p.evaluate(() => { opNameSuggestions.innerHTML = ''; currentVJs = []; headerSheetSelect.value = 'NOVEMBER 2026'; onHeaderSheetChange(); });
    await ready('102 - ACE', true); times[name + ' month'] = Date.now() - t0; const third = await state(), c3 = entryCalls().slice();
    console.log(name, JSON.stringify([c1, c2, c3]));
    forms[name] = JSON.stringify([first, second, third]);
    if (ver === 'after') {
      await p.waitForTimeout(1500);
      // an answer that came along is not used once something was saved after it was asked for
      let r = await p.evaluate(() => { const e = { team: teamSelect.value, date: dateSelect.value, sheetName: headerSheetSelect.value, started: Date.now(), vjs: { success: true } }; const x = !!aceEntry.use(e); aceFastCache.clear(); return [x, !!aceEntry.use(e), !!aceEntry.use({ ...e, started: Date.now() + 5, team: 'x' })]; });
      ok(tag + ' late answers refused', r.join() === 'true,false,false', r);
      // connection lost: the copy that came with the combined answer is shown
      await p.waitForTimeout(100); down = true; await p.context().setOffline(true);
      await p.evaluate(() => { currentVJs = []; loadInitialData('NOVEMBER 2026'); });
      await p.waitForTimeout(1500); r = await state(); ok(tag + ' offline copy', r.names === third.names, r);
      await p.context().setOffline(false); down = false;
      // the combined call alone fails: the older calls take over
      const real = s.c.getDailyEntryStart; s.c.getDailyEntryStart = () => { throw Error('boom'); };
      await p.evaluate(() => { currentVJs = []; loadInitialData('DECEMBER 2026'); }); await p.waitForTimeout(4500); r = await state(); ok(tag + ' falls back', r.names.length > 10, r); s.c.getDailyEntryStart = real;
      ok(tag + ' no scores in the start-up copy', await p.evaluate(() => !Object.keys(localStorage).some((k) => /startup/.test(k) && /entryStart/.test(localStorage[k]))));
      await p.screenshot({ path: path.join(process.argv[2], tag + '.png') });
    }
    ok(name + ' no page errors', !p.errs.length, p.errs); await p.close();
  };
  const kinds = [['pc', { desktop: true, w: 1440, h: 900 }], ['phone', { w: 390, h: 844 }]];
  await Promise.all(kinds.flatMap(([tag, o]) => [one('before', process.argv[3], tag, o), one('after', process.argv[4], tag, o)]));
  for (const [tag] of kinds) ok(tag + ' shows the same form', forms['before ' + tag] === forms['after ' + tag], forms);
  console.log(times); await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error('ERR', e); process.exit(1); });
