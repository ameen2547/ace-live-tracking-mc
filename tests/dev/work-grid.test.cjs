const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const system = path.resolve(__dirname, '../../published-system');
const { bangkok, sheet, book } = require('./gas-fakes.cjs');

/** December 2026, 31 days. Teams A and B; sheet filled up to day 6; day 6 is HOLIDAY for the VJs. */
function load({ user = { role: 'SUPER_ADMIN', name: 'Boss', username: 'boss' }, scope = { all: true }, attendance, attendanceError } = {}) {
  const parsed = {
    vjs: [1, 2, 3, 4].map((n) => ({ team: 'A', vj: 'V' + n, days: { 1: 500, 5: 'OFF', 6: n < 4 ? 'HOLIDAY' : 900 } })),
    mcRows: { A: 10, B: 20 },
    mcDays: {
      A: { 1: 'Ann', 2: 'Ann / MC_bob', 3: 'Bob', 4: 'Ann', 5: 'LEAVE', 6: 'Ann' },
      B: { 1: 'Ann', 2: 'bob', 3: 'HOLIDAY', 4: 'Cat' },
    },
  };
  const live = book({
    'vj mc all': sheet([
      ['Shift', 'Name', 'Team', 'Kind', '', '', '', 'TikTok', '', '', '', '', 'Status', 'Code'],
      ['', 'Ann', 'MC', 'MC', '', '', '', '@ann_mc', '', '', '', '', '', 'E-1'],
      ['', 'Bob', 'MC', 'MC', '', '', '', '', '', '', '', '', '', 'E-2'],
      ['', 'Dan', 'MC', 'MC', '', '', '', '', '', '', '', '', '', 'E-4'],
      ['', 'Old', 'MC', 'MC', '', '', '', '', '', '', '', '', 'ลาออก', 'E-5'],
    ]),
  });
  const work = attendance || {
    Holidays: sheet([['Date', 'Name', 'Team'], ['2026-12-05', 'วันพ่อ', 'ALL'], ['2026-11-05', 'other month', 'ALL']]),
    Leave_Requests: sheet([
      ['LeaveID', 'EmployeeID', 'StageName', 'Team', 'LeaveType', 'StartDate', 'EndDate', 'Reason', 'Status'],
      ['1', 'e-2', 'Bob', 'MC', 'SICK', '2026-12-04', '2026-12-05', 'private reason', 'Approved'],
      ['2', 'E-1', 'Ann', 'MC', 'SICK', '2026-12-03', '2026-12-03', 'private reason', 'Pending'],
    ]),
    Overtime_Logs: sheet([
      ['OTID', 'Date', 'Name', 'Team', 'Hours', 'Status'],
      ['1', new Date('2026-12-01T17:00:00Z'), 'Ann', 'MC', '2.5', 'Approved'], // 2 Dec 00:00 in Bangkok
      ['2', '2026-12-03', 'Ann', 'MC', 4, 'Pending'],
      ['3', '2026-12-04', 'Ann', 'MC', 9, 'Rejected'],
    ]),
    Workgrid_Edits: sheet([
      ['PERIOD', 'ROLE', 'NAME_KEY', 'STAGE_NAME', 'DAY', 'STATUS', 'OT_HOURS', 'NOTE'],
      ['2026-12', 'MC', 'dan', 'Dan', 2, 'W', 1, 'private note'],
      ['2026-12', 'VJ', 'dan', 'Dan', 3, 'W', 1, ''],
    ]),
    Shift_Settings: sheet([['TEAM', 'WORK_START', 'WORK_END', 'LATE_THRESHOLD'], ['MC', '08:30:00', '17:30:00', '08:45:00']]),
  };
  const context = {
    CacheService: { getScriptCache: () => ({ get: () => null, put() {} }) },
    SpreadsheetApp: { openById: () => { if (attendanceError) throw new Error(attendanceError); return book(work); } },
    mspOtWorkbookId_: () => 'attendance',
    mspDateParts_: (v) => {
      const s = v instanceof Date ? bangkok(v, 'yyyy-MM-dd') : String(v);
      const m = s.match(/^(\d{4})-(\d\d)-(\d\d)/);
      return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null;
    },
    featFormat_: bangkok,
    featParts_: () => ({ y: 2026, m: 11, d: 5 }),
    featMcNames_: (v) => String(v || '').split('/').map((x) => x.trim()).filter((x) => x && !/^(off|holiday|-)$/i.test(x)),
    featSheetMonth_: () => ({ y: 2026, m: 11 }),
    featDaysInMonth_: () => 31,
    featMonthSheetByName_: () => ({ getName: () => 'DECEMBER 2026' }),
    getMonthlySheets_: () => [{ getName: () => 'DECEMBER 2026' }],
    openAppSpreadsheet_: () => live,
    mspParseAll_: () => parsed,
    signupUserTikTokMap_: () => ({}),
    featIsSuper_: (u) => u.role === 'SUPER_ADMIN',
    featRun_: (_t, fn) => { try { return fn(); } catch (e) { return { success: false, message: e.message }; } },
    requireRole_: () => user,
    mcAccessScope_: () => scope,
    mcCanSeeTeam_: (s, team) => s.all || (s.teams || []).includes(team),
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(system, 'WorkGrid.js'), 'utf8'), context, { filename: 'WorkGrid.js' });
  const plain = (x) => JSON.parse(JSON.stringify(x));
  return {
    grid: () => plain(context.wgForUser_(user, scope, { getName: () => 'DECEMBER 2026' }, parsed)),
    home: () => plain(context.getMyHome('', 'token')),
  };
}
const row = (grid, name) => grid.rows.find((r) => r.name === name);
const marks = (r) => r.marks.slice(0, 7).map((m) => m || '.').join('');

test('marks follow the sheet, holidays, approved leave and corrections', () => {
  const g = load().grid();
  assert.equal(g.until, 6);
  assert.equal(marks(row(g, 'Ann')), 'WWOWHW.');
  assert.equal(marks(row(g, 'Bob')), 'OWWLLH.'); // spelled MC_bob and bob in the sheet; leave wins over the holiday
  assert.equal(marks(row(g, 'Dan')), 'OWOOHH.'); // on the roster, not in the sheet, one corrected day
  assert.equal(marks(row(g, 'Cat')), 'OOOWHH.');
  assert.equal(row(g, 'Old'), undefined);
  assert.equal(row(g, 'Cat').onRoster, false);
});

test('totals: off includes leave, OT counts approved hours and work on a holiday', () => {
  const g = load().grid();
  const { worked, off, leave, holiday, otDays, otHours, pending, holidayWork } = row(g, 'Ann');
  assert.deepEqual({ worked, off, leave, holiday, otDays, otHours, pending, holidayWork },
    { worked: 4, off: 1, leave: 0, holiday: 1, otDays: 2, otHours: 2.5, pending: { 3: 4 }, holidayWork: [6] });
  assert.equal(row(g, 'Bob').off, 3);
  assert.equal(row(g, 'Bob').leave, 2);
  assert.deepEqual(row(g, 'Ann').dayTeams[1], ['A', 'B']);
});

test('leave of other people, leave details and notes are not sent', () => {
  const mc = { user: { role: 'ADMIN', name: 'Ann', username: 'ann' }, scope: { all: false, teams: ['A'] } };
  const g = load(mc).grid();
  assert.deepEqual(g.rows.map((r) => r.name).sort(), ['Ann', 'Bob']);
  assert.equal(marks(row(g, 'Bob')), 'OWWOHH.');
  assert.equal(row(g, 'Bob').leave, 0);
  assert.deepEqual(row(g, 'Bob').dayTeams[2], ['A']);
  assert.deepEqual(row(g, 'Ann').dayTeams[1], ['A', 'B']); // her own teams stay complete
  assert.equal(g.leaveVisible, false);
  for (const out of [g, load(mc).home(), load().grid()]) assert.doesNotMatch(JSON.stringify(out), /private|SICK/);
});

test('start page: own row and card, or who is on duty when there is no own row', () => {
  const ann = load({ user: { role: 'ADMIN', name: 'Ann', username: 'x' }, scope: { all: false, teams: ['A'] } }).home();
  assert.equal(ann.row.name, 'Ann');
  assert.equal(ann.duty, null);
  assert.deepEqual(ann.profile, { name: 'Ann', team: 'MC', code: 'E-1', tiktok: 'ann_mc', shift: { start: '08:30', end: '17:30', late: '08:45' } });
  assert.equal(ann.today, 5);
  const boss = load().home();
  assert.equal(boss.row, null);
  assert.deepEqual(boss.duty[2], [['A', 'Ann, Bob'], ['B', 'Bob']]);
  assert.equal(boss.profile.shift, null);
  const limited = load({ user: { role: 'OP', name: 'Op', username: 'op', customRolePages: ['op'] } }).home();
  assert.equal(limited.duty, null);
  assert.equal(load({ user: { role: 'VJ', name: 'V1' } }).home().success, false);
});

test('without the attendance workbook the table still shows the sheet and says what is missing', () => {
  const g = load({ attendanceError: 'no access' }).grid();
  assert.equal(marks(row(g, 'Ann')), 'WWOWOW.');
  assert.match(g.error, /no access/);
  assert.equal(load({ attendanceError: 'x', user: { role: 'ADMIN', name: 'Ann' } }).home().profile.shift, null);
});
