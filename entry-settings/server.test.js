// ACE_SYS=<patched published-system> SRV=<dev-harness/real-server/server.js reading ACE_SYS> node server.test.js : real server files on in-memory sheets
const { setup } = require(require('path').resolve(process.env.SRV));
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
function sheet(name, rows) {
  const w = Math.max(...rows.map((r) => r.length));
  const sh = { rows, getName: () => name, getSheetId: () => name.length, getLastRow: () => rows.length, getLastColumn: () => w, getMaxColumns: () => w, getMaxRows: () => 10000, appendRow: (r) => rows.push(r), getProtections: () => [], setFrozenRows() {}, deleteRow(r) { rows.splice(r - 1, 1); },
    getDataRange() { return this.getRange(1, 1, rows.length, w); },
    getRange(r, c, h = 1, n = 1) {
      const read = () => Array.from({ length: h }, (_, i) => Array.from({ length: n }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? ''));
      const g = { getValues: read, getDisplayValues: () => read().map((x) => x.map(String)), getValue: () => read()[0][0], getDisplayValue: () => String(read()[0][0]), getFormula: () => '', getFormulas: () => read().map((x) => x.map(() => '')),
        setValue(v) { rows[r - 1][c - 1] = v; return g; }, setValues(v) { v.forEach((x, i) => x.forEach((y, j) => { (rows[r - 1 + i] || (rows[r - 1 + i] = []))[c - 1 + j] = y; })); return g; }, setFontWeight: () => g, setNumberFormat: () => g, clearContent() { for (let i = 0; i < h; i++) for (let j = 0; j < n; j++) if (rows[r - 1 + i]) rows[r - 1 + i][c - 1 + j] = ''; return g; }, setBackground: () => g, setFontColor: () => g, getRow: () => r };
      return g;
    } };
  return sh;
}
const M = 'NOVEMBER 2026', day = (f) => Array.from({ length: 30 }, (_, i) => f(i + 1));
let clock = '2026-11-20T03:00:00Z'; // 10:00 Bangkok
function world() {
  const s = setup(), RealDate = Date;
  const ss = s.c.SpreadsheetApp.openById(); ss.getSheets = () => Object.values(s.sheets).filter((x) => x.getName);
  const ins = ss.insertSheet; ss.insertSheet = (n) => { ins(n); return (s.sheets[n] = sheet(n, [[]])); };
  s.c.SpreadsheetApp.flush = () => {};
  s.c.__now = () => +new RealDate(clock);
  require('vm').runInContext('Date = class extends Date { constructor(...a) { if (a.length) super(...a); else super(__now()); } static now() { return __now(); } }', s.c);
  s.c.Utilities.formatDate = (d, z, f) => {
    const x = new Date(+new Date(d) + 7 * 3600e3), i = x.toISOString(), v = { yyyy: i.slice(0, 4), MM: i.slice(5, 7), dd: i.slice(8, 10), HH: i.slice(11, 13), mm: i.slice(14, 16), ss: i.slice(17, 19), M: +i.slice(5, 7), d: +i.slice(8, 10), H: +i.slice(11, 13), m: +i.slice(14, 16), s: +i.slice(17, 19), u: x.getUTCDay() || 7 };
    return f.replace(/yyyy|MM|dd|HH|mm|ss|[MdHmsu]/g, (k) => v[k]);
  };
  s.sheets.Admin_Users.rows.splice(1, 99, ['boss', 'p', 'Boss', 'SUPER_ADMIN'], ['mint', 'p', 'Mint', 'MC']);
  s.sheets[M] = sheet(M, [['TEAM', '', '', '', 'VJ', 'x', ...day((d) => d)], ['ACE A', '', '', '', 'VJ1', '', ...day(() => '')],
    ['', '', '', '', 'MC', '', ...day((d) => (d === 5 ? 'MC_Nan' : d === 6 ? 'Mint / Nan' : d === 7 ? '' : d === 8 ? 'NO_MC' : 'Mint'))], ['', '', '', '', 'Total', '', ...day(() => '')]]);
  s.sheets['Team Data'] = sheet('Team Data', [['Team', '', '', '', '', 'MC'], ['ACE A', '', '', '', '', 'Mint']]);
  s.sheets['vj mc all'] = sheet('vj mc all', [Array(14).fill('h'), ...[['Mint', 'MC', ''], ['Nan', 'MC', ''], ['Ploy', 'MC', ''], ['Gone', 'MC', 'ลาออก'], ['VJ1', '', '']].map(([n, k, st]) => ['', n, 'ACE A', k, '', '', '', n, '', '', '', '', st, 'E'])]);
  return s;
}
if (require.main !== module) { module.exports = { world }; return; }
const s = world(), c = s.c, t = { boss: s.login('boss'), mint: s.login('mint') }, props = c.PropertiesService.getScriptProperties();
const fresh = () => { c.submissionAlertMemo_ = null; c.CacheService.getScriptCache().remove('entry_mc_auto1'); };
const cell = (d) => s.sheets[M].rows[2][5 + d];
c.requireEnabledDailyStudio_ = () => {}; let n = 0;
const save = (u, d, name, picked) => c.saveDailyDataImpl_({ targetSheetName: M, teamName: 'ACE A', date: d, mcName: name, mcPicked: picked, breakCount: 1, totalHours: 2 + n++, liveStudio: 1, accountName: 'a', opName: 'o', vjs: [{ row: 2, vjName: 'VJ1', value: '100' }] }, t[u]);

let r = c.getEntrySettings(t.boss); ok('automatic names: sheet spelling, no one who left, no VJ', r.success && r.names === null && r.auto.join() === 'MC_Nan,Mint,Ploy' && r.time === '08:00' && r.pick === 'all', r);
ok('settings closed to an MC', !c.getEntrySettings(t.mint).success && !c.saveEntrySettings({}, t.mint).success);
r = c.getDailyEntrySetup(M, t.mint); ok('page gets the names', r.success && r.entryRules && r.entryRules.mcOptions.length === 3 && r.entryRules.canPickMc, r);
r = save('mint', 1, 'Ploy', false); ok('old page or untouched field: schedule kept', r.success && cell(1) === 'Mint', [r, cell(1)]);
r = save('boss', 2, 'Ploy', undefined); ok('same for an admin', r.success && cell(2) === 'Mint', [r, cell(2)]);
r = save('mint', 3, 'Ploy', true); ok('MC picks another name: schedule follows', r.success && cell(3) === 'Ploy', [r, cell(3)]);
ok('change is in the log', s.sheets.System_Logs.rows.some((x) => /เปลี่ยน MC: Mint → Ploy/.test(x.join('|'))), s.sheets.System_Logs.rows.slice(-1));
r = save('mint', 3, 'Ploy', false); ok('saving again keeps it', r.success && cell(3) === 'Ploy', cell(3));
r = save('boss', 5, 'Nan', true); ok('same person in another spelling changes nothing', r.success && cell(5) === 'MC_Nan', cell(5));
r = save('mint', 6, 'Mint / Nan', false); ok('shared day kept', r.success && cell(6) === 'Mint / Nan', cell(6));
r = save('mint', 8, 'Ploy', true); ok('day without an MC can be given one', r.success && cell(8) === 'Ploy', [r, cell(8)]);
r = save('mint', 9, '=IMAGE("x")', true); ok('name outside the list refused, nothing written', !r.success && cell(9) === 'Mint' && s.sheets[M].rows[1][14] === '', [r, cell(9)]);
r = save('mint', 9, 'Gone', true); ok('someone who left refused', !r.success, r);

r = c.saveEntrySettings({ names: ['Ploy', ' New MC ', 'ploy', 'Mint'], pick: 'admin', time: '08:00' }, t.boss); ok('own list saved, doubles dropped', r.success && c.getEntrySettings(t.boss).names.join() === 'Mint,New MC,Ploy', [r, c.getEntrySettings(t.boss)]);
r = c.getDailyEntrySetup(M, t.mint); ok('MC may not choose now', r.entryRules.canPickMc === false, r.entryRules);
r = save('mint', 10, 'Ploy', true); ok('and the server refuses', !r.success && /เฉพาะแอดมิน/.test(r.message), r);
r = save('mint', 10, 'Mint', false); ok('but still saves the scheduled MC', r.success && cell(10) === 'Mint', r);
r = save('boss', 10, 'New MC', true); ok('admin may choose', r.success && cell(10) === 'New MC', [r, cell(10)]);
for (const x of [[], ['=1+1'], ['OFF'], ['a\nb'], ['<b>'], ['NO_MC'], Array.from({ length: 200 }, (_, i) => 'ชื่อยาวมากมากมาก' + i)]) ok('refused: ' + JSON.stringify(x).slice(0, 30), !c.saveEntrySettings({ names: x, pick: 'all', time: '08:00' }, t.boss).success);
ok('back to automatic', c.saveEntrySettings({ names: null, pick: 'all', time: '08:00' }, t.boss).success && c.getEntrySettings(t.boss).names === null);

const iso = (d) => c.featFormat_(d, 'yyyy-MM-dd'), at = (z) => { clock = '2026-11-' + z; return [iso(c.featOpenDay_()), iso(c.featLatestClosedDay_())].join(' '); };
ok('08:00 as before', at('20T00:59:00Z') === '2026-11-19 2026-11-18' && at('20T01:00:00Z') === '2026-11-20 2026-11-19', at('20T01:00:00Z'));
props.setProperty('FEAT_DAILY_SUMMARY_HOUR', '8'); props.setProperty('FEAT_DAILY_SUMMARY_ENABLED', 'true');
r = c.saveEntrySettings({ names: null, pick: 'all', time: '09:30' }, t.boss); ok('09:30 saved, daily summary moved after it', r.success && r.time === '09:30' && c.featGetSettings_().dailySummaryHour === 10 && /10:00/.test(r.message), r);
ok('day changes at 09:30', at('20T02:29:00Z') === '2026-11-19 2026-11-18' && at('20T02:30:00Z') === '2026-11-20 2026-11-19');
ok('popup, login page and settings agree', c.getPublicSystemInfo().updateTime === '09:30' && c.getSubmissionAlertTime(t.boss).time === '09:30');
r = c.saveEntrySettings({ names: null, pick: 'all', time: '25:00' }, t.boss); ok('bad time refused', !r.success && c.submissionAlertTime_() === '09:30', r);
const jobs = []; c.featRunJob_ = (k) => { jobs.push(k); return { ok: true }; }; c.thAutoFill_ = c.ttpPrefetch_ = () => {};
props.setProperty('FEAT_REMINDER_ENABLED', 'true'); props.setProperty('FEAT_REMINDER_HOUR', '7');
const run = (z) => { clock = '2026-11-' + z; jobs.length = 0; c.featuresHourlyWorker_(); return jobs.join(); };
ok('reminder at 7, summary at 10', run('20T00:10:00Z') === 'reminder' && run('20T02:40:00Z') === '' && run('20T03:05:00Z') === 'daily', jobs);
r = c.saveSubmissionAlertTime('06:00', t.boss); ok('popup setting still works', r.success && r.time === '06:00', r);
ok('early round: reminder moves to 5', run('22T22:10:00Z') === 'reminder', jobs); ok('and not after the round', run('23T23:30:00Z') === '', jobs);
c.submissionAlertMemo_ = null; props.deleteProperty('SUBMIT_ALERT_TIME'); ok('default stays 08:00', c.submissionAlertTime_() === '08:00');
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
