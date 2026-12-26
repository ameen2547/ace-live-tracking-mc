// ACE_SYS=<patched published-system> SERVER=<dev-harness real-server/server.js> node server.test.js : the real server files on in-memory sheets
const { setup } = require(require('path').resolve(process.env.SERVER)), assert = require('node:assert/strict');
const day = (days, at) => Array.from({ length: days }, (_, i) => (at[i + 1] == null ? '' : at[i + 1]));
const head = (n) => ['TEAM', 'LIVE', 'OP', 'MC', 'VJ', ...Array.from({ length: n }, (_, i) => i + 1)];
const row = (team, vj, n, at) => [team, '', '', '', vj, ...day(n, at)];
const s = setup();
const named = () => Object.keys(s.sheets).forEach((n) => { const sh = s.sheets[n]; sh.getName = () => n; sh.getDataRange = () => sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()); });
named();
const add = (name, rows) => { const sh = s.c.SpreadsheetApp.openById().insertSheet(name); rows.forEach((r) => sh.appendRow(r)); named(); return sh; };
// Two closed months and the month in progress, whatever today is.
const now = new Date(Date.now() + 7 * 3600e3), EN = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const closed = s.c.featParts_(s.c.featLatestClosedDay_()), name = (back) => { const d = new Date(Date.UTC(closed.y, closed.m - back, 1)); return EN[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
const [M0, M1, M2] = [name(2), name(1), name(0)];
add(M1, [head(28), row('105-ACE', 'Mina', 28, { 1: 100, 28: 900 }), row('A-ACE', 'Kim', 28, { 2: '1,000', 3: 'OFF', 4: '2k' }), row('A-ACE', 'Swap', 28, { 1: 10, 9: 10 }), row('B-ACE', 'Swap', 28, { 10: 5 }), row('Total', '', 28, { 1: 99999 })]);
add(M0, [head(28), row('105 - ACE', 'Mina', 28, { 1: 500 }), row('A-ACE', 'OldKim', 28, { 1: 700 }), row('A-ACE', 'OldKim', 28, { 2: 50 })]);
add(M2, [head(28), row('105-ACE', 'Mina', 28, { 1: 50 }), row('B-ACE', 'New', 28, { 1: 7 }), row('C-ACE', 'Kim', 28, { 1: 1 })]);
add('KPI_Targets', [['VJ', 'Target', 'By', 'At', 'Month'], ['Kim', '6000', '', '', M1]]);
s.c.PropertiesService.getScriptProperties().setProperty('VJ_ALIASES', JSON.stringify({ OldKim: 'Kim' }));
s.c.PropertiesService.getScriptProperties().setProperty('TEAM_ALIASES', JSON.stringify({ 'C-ACE': 'A-ACE' }));
// Column B = name, H = TikTok ID, M = status. OldKim left the name behind, Kim is the one that counts.
const staff = (name, status) => ['', name, 'A-ACE', '', '', '', '', name.toLowerCase() + 'id', '', '', '', '', status];
add('vj mc all', [Array(13).fill('x'), staff('Mina', 'ลาออก'), staff('Kim', 'ACTIVE'), staff('Swap', 'Resigned'), staff('New', '')]);
const plain = (x) => JSON.parse(JSON.stringify(x)), boss = s.login('boss');
named(); // signing in makes the log sheet
const r = plain(s.c.getMultiMonthKpi(boss)), vj = (n) => r.vjs.find((v) => v.name === n);
assert.equal(r.success, true, r.message);
assert.deepEqual(r.months.map((m) => m.name), [M0, M1, M2]);
assert.deepEqual(vj('Mina').months, { 0: [['105-ace', 500, 500, 1, 1]], 1: [['105-ace', 1000, closed.d >= 28 ? 1000 : 100, 1, 28]], 2: [['105-ace', 50, 50, 1, 1]] }, 'two spellings are one team');
assert.deepEqual(Object.keys(r.teams).sort(), ['105-ace', 'a-ace', 'b-ace']);
assert.deepEqual(vj('Kim').months[0], [['a-ace', 750, closed.d >= 2 ? 750 : 700, 1, 2]], 'two rows in one month are added, and the old name follows the rename');
assert.equal(vj('Kim').months[1][0][1], 3000, 'commas, k and OFF');
assert.equal(vj('Kim').months[2][0][0], 'a-ace', 'renamed team is not a move');
assert.deepEqual(r.vjs.filter((v) => v.resigned).map((v) => v.name).sort(), ['Mina', 'Swap'], 'resigned');
assert.deepEqual(vj('Kim').targets, { 1: 6000 });
assert.equal(vj('Swap').months[1].length, 2);
// Access: an MC sees only the teams assigned to them, a bad token sees nothing.
assert.equal(plain(s.c.getMultiMonthKpi('x'.repeat(64))).success, false);
add('Team Data', [['Team', '', '', '', '', 'MC'], ['B-ACE', '', '', '', '', 'Mint']]);
const mint = s.login('mint'), opal = s.login('opal'); named();
const mc = plain(s.c.getMultiMonthKpi(mint));
assert.deepEqual(Object.keys(mc.teams || {}), ['b-ace'], 'MC scope: ' + JSON.stringify(mc).slice(0, 200));
assert.ok(!JSON.stringify(mc).includes('Kim'));
assert.deepEqual([mc.vjs.find((v) => v.name === 'Swap').first, mc.vjs.find((v) => v.name === 'New').first], [1, 2]);
assert.equal(vj('Kim').first, 0);
const op = plain(s.c.getMultiMonthKpi(opal)); assert.ok(!JSON.stringify(op).includes('Kim'));
console.log('server ok; MC sees teams', Object.keys(mc.teams || {}), mc.message || '', '| OP', op.message || Object.keys(op.teams));
