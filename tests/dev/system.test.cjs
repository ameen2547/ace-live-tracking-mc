const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '../..');
const system = path.join(root, 'published-system');
const read = (name) => fs.readFileSync(path.join(system, name), 'utf8');

function loadDayLock(overrides = {}) {
  const stubs = {
    featRun_: (_token, callback) => callback(),
    requireRole_: () => ({ role: 'SUPER_ADMIN', name: 'Test Admin' }),
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    getTargetSheet_: () => ({ getName: () => 'January 2026' }),
    dayLockRead_: () => ({ '5': { by: 'Test Admin', total: 10, teams: {} } }),
    dayLockWrite_: () => {},
    dayLockProtect_: () => {},
    featParseMonth_: () => ({ dayCols: {} }),
    featAudit_: () => {},
  };
  const context = { ...stubs };
  vm.createContext(context);
  vm.runInContext(read('DayLock.js'), context, { filename: 'DayLock.js' });
  Object.assign(context, stubs, overrides);
  return context;
}

function loadFeatures(overrides = {}) {
  const stubs = {
    featRun_: (_token, callback) => callback(),
    requireRole_: () => ({ role: 'SUPER_ADMIN', name: 'Test Admin' }),
    mcAccessScope_: () => ({ all: true, vj: false }),
    openAppSpreadsheet_: () => ({}),
    featMonthSheetByName_: (_ss, month) => ({ getName: () => month }),
    featParseMonth_: () => ({ mcRows: {}, mcDays: {} }),
    featSheetMonth_: () => ({ y: 2026, m: 0 }),
    featDaysInMonth_: () => 31,
    featClosedDaysInMonth_: () => 2,
    featKey_: (name) => String(name).trim().toLowerCase(),
    featMcNames_: (cell) => String(cell || '').split('/').map((x) => x.trim()).filter(Boolean),
    getMonthlySheets_: () => [],
  };
  const context = { ...stubs };
  vm.createContext(context);
  vm.runInContext(read('Features.js'), context, { filename: 'Features.js' });
  Object.assign(context, stubs, overrides);
  return context;
}

test('unlock rejects a missing or too-short reason before touching lock state', () => {
  const context = loadDayLock();
  assert.throws(() => context.unlockDay('January 2026', 5, '  ', 'session'), /กรุณาระบุเหตุผล/);
  assert.throws(() => context.unlockDay('January 2026', 5, 'no', 'session'), /กรุณาระบุเหตุผล/);
});

test('unlock records the reason, removes the lock, and releases the script lock', () => {
  let persisted;
  let audit;
  let released = false;
  const context = loadDayLock({
    dayLockWrite_: (_month, value) => { persisted = value; },
    featAudit_: (...args) => { audit = args; },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => { released = true; } }) },
  });
  const result = context.unlockDay('January 2026', 5, 'แก้ยอดผิด', 'session');
  assert.equal(result.success, true);
  assert.equal(Object.keys(persisted).includes('5'), false);
  assert.match(audit[3], /เหตุผล: แก้ยอดผิด/);
  assert.equal(released, true);
});

test('only SUPER_ADMIN can unlock a locked day', () => {
  const context = loadDayLock({ requireRole_: () => { throw new Error('ไม่มีสิทธิ์'); } });
  assert.throws(() => context.unlockDay('January 2026', 5, 'เหตุผลเพียงพอ', 'session'), /ไม่มีสิทธิ์/);
});

test('locked day guard prevents writes and names the approver', () => {
  const context = loadDayLock();
  assert.throws(() => context.dayLockAssertOpen_('January 2026', 5), /ปิดยอดและล็อกแล้ว.*Test Admin/);
  assert.doesNotThrow(() => context.dayLockAssertOpen_('January 2026', 6));
});

test('MC schedule includes historical team rows and reports unassigned days', () => {
  const parsed = {
    mcRows: { 'Closed Team': 4, 'Current Team': 5 },
    mcDays: {
      'Closed Team': { 1: 'Mali' },
      'Current Team': { 1: 'Nok', 2: '' },
    },
  };
  const context = loadFeatures({ featParseMonth_: () => parsed });
  const result = context.getMcSchedule('January 2026', 'session');
  assert.equal(result.success, true);
  assert.ok(result.mcs.some((mc) => mc.name === 'Mali' && mc.teams.includes('Closed Team')));
  assert.ok(result.mcs.some((mc) => mc.name === 'Nok' && mc.teams.includes('Current Team')));
  assert.ok(result.unassigned.some((row) => row.day === 2 && row.team === 'Current Team'));
});

test('unlock dialog requires a reason and passes it to the server call', () => {
  const html = read('Index.html');
  assert.match(html, /id="dlUnlockReason"/);
  assert.match(html, /reason\.length\s*<\s*3/);
  assert.match(html, /featCall\('unlockDay',\s*\[dlState\.month,\s*day,\s*reason\]/);
});

test('calculator summary has readable contrast and responsive width safeguards', () => {
  const html = read('Index.html');
  assert.match(html, /\.cz-bar small\{[^}]*color:#f5f3ff/);
  assert.match(html, /\.cz-bar\{[^}]*flex-wrap:wrap[^}]*min-width:0[^}]*box-sizing:border-box/);
  assert.match(html, /\.cz-send\{[^}]*max-width:100%/);
  assert.match(html, /\.cz-cards\{grid-template-columns:minmax\(0,1fr\)\}/);
});

test('sidebar keeps the four ver 117 groups and their names', () => {
  const html = read('Index.html');
  const config = html.match(/var G = \[([\s\S]*?)\n\s*\];/);
  assert.ok(config, 'menu group configuration is present');
  const groups = Array.from(config[1].matchAll(/^\s*\['([^']+)', '([^']+)', \[[^\]]*\]\],?$/gm), (match) => [match[1], match[2]]);
  assert.deepEqual(groups, [
    ['daily', 'งานหลัก'],
    ['reports', 'รายงานและวิเคราะห์'],
    ['tracking', 'ติดตามและผู้ใช้'],
    ['settings', 'ตั้งค่าระบบ'],
  ]);
});

test('development backend modules parse as Apps Script V8 JavaScript', () => {
  const manifest = JSON.parse(read('appsscript.json'));
  assert.equal(manifest.runtimeVersion, 'V8');
  for (const file of fs.readdirSync(system).filter((name) => /\.(?:js|gs)$/.test(name))) {
    assert.doesNotThrow(() => new vm.Script(read(file), { filename: file }), file);
  }
});
