// ACE_SYS=<patched published-system> SRV=<dev-harness/real-server/server.js reading ACE_SYS> node server.test.js : real server files on in-memory sheets
const { setup } = require(require('path').resolve(process.env.SRV));
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
function sheet(name, rows) {
  const w = Math.max(...rows.map((r) => r.length));
  return { rows, getName: () => name, getLastRow: () => rows.length, getLastColumn: () => w, appendRow: (r) => rows.push(r),
    getDataRange() { return this.getRange(1, 1, rows.length, w); },
    getRange(r, c, h = 1, n = 1) {
      const read = () => Array.from({ length: h }, (_, i) => Array.from({ length: n }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? ''));
      const g = { getValues: read, getDisplayValues: () => read().map((x) => x.map(String)), getValue: () => read()[0][0], getDisplayValue: () => String(read()[0][0]), setValue(v) { rows[r - 1][c - 1] = v; return g; }, setFontWeight: () => g, getRow: () => r };
      return g;
    } };
}
function world() {
  const s = setup(), day = (f) => Array.from({ length: 30 }, (_, i) => f(i + 1));
  const ss = s.c.SpreadsheetApp.openById(); ss.getSheets = () => Object.values(s.sheets).filter((x) => x.getName); // months only
  s.c.SpreadsheetApp.flush = () => {};
  s.c.Utilities.formatDate = (d, z, f) => {
    const x = new Date(+new Date(d) + 7 * 3600e3).toISOString(), v = { yyyy: x.slice(0, 4), MM: x.slice(5, 7), dd: x.slice(8, 10), HH: x.slice(11, 13), mm: x.slice(14, 16), ss: x.slice(17, 19), M: +x.slice(5, 7), d: +x.slice(8, 10), H: +x.slice(11, 13), m: +x.slice(14, 16), s: +x.slice(17, 19) };
    return f.replace(/yyyy|MM|dd|HH|mm|ss|[MdHms]/g, (k) => v[k]);
  };
  const users = s.sheets.Admin_Users.rows; users.splice(1, 99, ['boss', 'p', 'Boss', 'SUPER_ADMIN'], ['mint', 'p', 'Mint', 'MC'], ['nan', 'p', 'Nan', 'MC'], ['ghost', 'p', 'Ghost', 'MC'], ['opal', 'p', 'Opal', 'OP']);
  // ACE A belongs to Mint: Nan covers day 5, both work day 6, day 7 is empty. ACE B belongs to Nan: Mint covers day 9.
  s.sheets['NOVEMBER 2026'] = sheet('NOVEMBER 2026', [
    ['TEAM', '', '', '', 'VJ', ...day((d) => d)],
    ['ACE A', '', '', '', 'VJ1', ...day(() => 100)], ['', '', '', '', 'MC', ...day((d) => (d === 5 ? 'MC_Nan' : d === 6 ? 'Mint / Nan' : d === 7 ? '' : 'Mint'))], ['', '', '', '', 'Total', ...day(() => 100)],
    ['ACE B', '', '', '', 'VJ2', ...day(() => 100)], ['', '', '', '', 'MC', ...day((d) => (d === 9 ? 'Mint' : 'Nan'))], ['', '', '', '', 'Total', ...day(() => 100)]]);
  s.sheets['Team Data'] = sheet('Team Data', [['Team', '', '', '', '', 'MC'], ['ACE A', '', '', '', '', 'Mint'], ['ACE B', '', '', '', '', 'Nan']]);
  s.sheets['vj mc all'] = sheet('vj mc all', [Array(14).fill('h'), ['', 'Mint', 'ACE A', 'MC', '', '', '', 'm', '', '', '', '', '', 'E1'], ['', 'Nan', 'ACE B', 'MC', '', '', '', 'n', '', '', '', '', '', 'E2']]);
  s.sheets.OP_Team_Config = sheet('OP_Team_Config', [['t', 'n', '', 'a', '', ''], ['ACE A', 'Opal', '', true, '', ''], ['ACE B', 'Opal', '', true, '', '']]);
  s.sheets.Overtime_Logs = sheet('Overtime_Logs', [['Date', 'Name', 'Team', 'Hours', 'Status', 'Role'], ['2026-11-05', 'Nan', 'ACE A', 3, 'Approved', 'MC'], ['2026-11-09', 'Mint', 'ACE B', 2, 'Approved', 'MC']]);
  s.c.PropertiesService.getScriptProperties().setProperty('HUB_ENABLED', 'true');
  return s;
}
if (require.main !== module) { module.exports = { world }; return; }
const M = 'NOVEMBER 2026', s = world(), t = {}; for (const u of ['boss', 'mint', 'nan', 'ghost', 'opal']) t[u] = s.login(u);
const has = (r, n) => new RegExp(n, 'i').test(JSON.stringify(r));
const sched = (u) => s.c.getMcSchedule(M, t[u]), extra = (u) => s.c.getMcScheduleExtra(M, t[u]), home = (u) => s.c.getMyHome(M, t[u]), hub = (u) => s.c.hubGetMcRoster(M, t[u]);
const save = (u, team, day, value) => { try { return s.c.saveMcScheduleCells(M, [{ team, day, value }], t[u]); } catch (e) { return { success: false, message: e.message }; } };
let r = sched('mint'); ok('Mint: one row, own', r.success && r.mcs.length === 1 && r.mcs[0].name === 'Mint' && !has(r, 'nan'), r);
ok('Mint: 28 days, day 9 also in ACE B', r.mcs[0].worked === 28 && r.mcs[0].days.some((d) => d.day === 9 && d.teams.includes('ACE B')), r.mcs[0]);
ok('Mint: only own team gap', JSON.stringify(r.unassigned) === '[{"day":7,"team":"ACE A"}]', r.unassigned);
r = extra('mint'); ok('Mint: grid own, no name of Nan anywhere', r.success && r.grid && r.grid.rows.length === 1 && r.grid.rows[0].name === 'Mint' && !has(r, 'nan') && r.ownOnly, r);
ok('Mint: covered days hidden, own kept, gap kept', r.teams['ACE A'][5] === r.otherMc && r.teams['ACE A'][6] === r.otherMc && r.teams['ACE A'][1] === 'Mint' && !r.teams['ACE A'][7] && !r.teams['ACE B'], r.teams);
ok('Mint: own OT only', r.ot.length === 1 && r.ot[0].name === 'Mint', r.ot);
r = home('mint'); ok('Mint: start page own', r.success && r.row && r.row.name === 'Mint' && !r.duty && !has(r, 'nan'), r);
r = hub('mint'); ok('Mint: hub own', r.success && r.mcs.length === 1 && !has(r, 'nan'), r);
r = extra('nan'); ok('Nan: sees the day they cover, not Mint', r.grid.rows.length === 1 && r.grid.rows[0].dayTeams[5].includes('ACE A') && !has(r, 'mint'), r);
for (const f of [sched, extra, home, hub]) { r = f('ghost'); ok('MC without a row sees nobody: ' + f, r.success && !has(r, 'mint|"nan') && !r.duty, r); }
for (const u of ['boss', 'opal']) { // getMcSchedule counts "MC_Nan" as a third name, as before
  ok(u + ' still sees everyone', sched(u).mcs.length === 3 && extra(u).grid.rows.length === 2 && extra(u).teams['ACE A'][5] === 'MC_Nan' && !extra(u).ownOnly && Object.keys(home(u).duty).length === 30 && hub(u).mcs.length === 3, [sched(u), extra(u)]); }
const v = s.view(t.boss, 'mint'); r = s.c.viewAsCall('getMcScheduleExtra', [M, v.sessionToken], v.sessionToken); ok('admin viewing as Mint sees what Mint sees', r.grid.rows.length === 1 && !has(r, 'nan'), r);
r = save('mint', 'ACE A', 5, 'Mint'); ok('Mint cannot overwrite a covered day', !r.success && !has(r, 'nan'), r); ok('nor a shared day', !save('mint', 'ACE A', 6, 'Mint').success);
ok('Mint fills an empty day', save('mint', 'ACE A', 7, 'Mint').changed === 1); ok('Mint hands over an own day', save('mint', 'ACE A', 8, 'Nan').changed === 1);
ok('and no longer sees it', extra('mint').teams['ACE A'][8] === extra('mint').otherMc); ok('boss may change it', save('boss', 'ACE A', 5, 'Mint').changed === 1);
console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
