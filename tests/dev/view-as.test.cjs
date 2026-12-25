const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const system = path.resolve(__dirname, '../../published-system');

// Every real server file on an in-memory Admin_Users / System_Logs.
function setup() {
  const cache = new Map(), props = new Map(), sheets = {};
  const makeSheet = (rows) => ({
    rows,
    getLastRow: () => rows.length,
    getLastColumn: () => Math.max(...rows.map((r) => r.length), 0),
    appendRow: (r) => rows.push(r.slice()),
    getRange(row, col, h = 1, w = 1) {
      const read = () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (rows[row - 1 + i] || [])[col - 1 + j] ?? ''));
      const range = {
        setFontWeight: () => range, setBackground: () => range, setFontColor: () => range, setValue: () => range,
        getValues: read, getDisplayValues: () => read().map((r) => r.map(String)), getValue: () => read()[0][0], getRow: () => row,
        createTextFinder(text) {
          const finder = { matchCase: () => finder, matchEntireCell: () => finder, findNext() { const i = read().findIndex((r) => String(r[0]).toLowerCase() === text.toLowerCase()); return i < 0 ? null : { getRow: () => row + i }; } };
          return finder;
        },
      };
      return range;
    },
  });
  const ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = makeSheet([])), getSheets: () => Object.values(sheets) };
  sheets.Admin_Users = makeSheet([
    ['Username', 'Password', 'Name', 'Role'], ['boss', 'p', 'Boss', 'SUPER_ADMIN'], ['mint', 'p', 'Mint', 'MC'], ['opal', 'p', 'Opal', 'OP'],
    ['off', 'p', 'Off', 'DISABLED:MC'], ['boss2', 'p', 'Boss 2', 'SUPER_ADMIN'],
  ]);
  const store = { getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: (k) => props.delete(k), getProperties: () => Object.fromEntries(props) };
  const c = {
    console: { log() {}, warn() {}, error() {} }, Logger: { log() {} },
    SpreadsheetApp: { openById: () => ss },
    Session: { getScriptTimeZone: () => 'Asia/Bangkok' },
    PropertiesService: { getScriptProperties: () => store },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, String(v)), remove: (k) => cache.delete(k), removeAll: (ks) => ks.forEach((k) => cache.delete(k)), getAll: (ks) => Object.fromEntries(ks.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 'sha256' }, formatDate: () => '2026-12-25 10:00:00',
      computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(String(t)).digest()),
      base64EncodeWebSafe: (v) => Buffer.from(v).toString('base64url'),
    },
  };
  vm.createContext(c);
  fs.readdirSync(system).filter((f) => f.endsWith('.js') && f !== 'GuidePdf.js')
    .forEach((f) => vm.runInContext(fs.readFileSync(path.join(system, f), 'utf8'), c, { filename: f }));
  const login = (u) => c.loginUser(u, 'p', 'desktop').sessionToken;
  const forget = () => [...cache.keys()].filter((k) => /^ace_(role|viewok)_/.test(k)).forEach((k) => cache.delete(k)); // 60 s pass
  const view = (admin, u) => { c.setDevMode(true, admin); return c.startViewAs(u, admin); };
  return { c, sheets, login, forget, view, whoami: (t) => c.viewAsCall('validateSession', [t], t), actions: () => sheets.System_Logs.rows.map((r) => r[2]) };
}

test('developer mode is needed first, and only a SUPER_ADMIN gets it', () => {
  const s = setup(), boss = s.login('boss'), mint = s.login('mint');
  assert.equal(s.c.getDevMode(boss).on, false);
  assert.equal(s.c.getDevMode(boss).users, undefined);
  assert.match(s.c.startViewAs('mint', boss).message, /เปิดโหมดนักพัฒนาก่อน/);
  for (const f of ['getDevMode', 'stopViewAs', 'startViewAs', 'setDevMode']) {
    const r = f === 'getDevMode' ? s.c[f](mint) : s.c[f](f === 'setDevMode' ? true : 'opal', mint);
    assert.equal(r.success, false, f);
  }
  const on = s.c.setDevMode(true, boss);
  assert.deepEqual([on.on, on.users.map((u) => u.username).join()], [true, 'mint,opal']);
  assert.equal(JSON.stringify(on).includes('"p"'), false, 'no passwords');
  assert.equal(s.c.getDevMode(s.login('boss')).on, false, 'other devices stay off');
  for (const u of ['off', 'boss2', 'boss', 'nobody', '', null]) assert.equal(s.c.startViewAs(u, boss).success, false, String(u));
});

test('the view shows the other account and its permissions', () => {
  const s = setup(), boss = s.login('boss'), v = s.view(boss, 'mint');
  assert.equal(v.success, true, v.message);
  assert.deepEqual([v.user.username, v.user.role], ['mint', 'ADMIN']);
  assert.equal(s.whoami(v.sessionToken).user.username, 'mint');
  assert.equal(s.c.viewAsCall('getMyShortcuts', [v.sessionToken], v.sessionToken).success, true);
  const op = s.c.startViewAs('opal', boss);
  assert.match(s.c.viewAsCall('getEditHistory', [{}, op.sessionToken], op.sessionToken).message, /ไม่มีสิทธิ์/);
  assert.equal(s.c.getAccountOverview('mint', boss).sessions.length, 0, 'not listed as a device of the user');
});

test('nothing can be changed with a view token', () => {
  const s = setup(), v = s.view(s.login('boss'), 'mint').sessionToken;
  assert.throws(() => s.c.requireRole_(v, 'SESSION'), /ดูได้อย่างเดียว/);
  assert.equal(s.c.validateSession(v).success, false);
  assert.equal(s.c.saveMyShortcuts({}, v).success, false);
  assert.equal(s.c.changeMyPassword('p', 'newpass1', v).success, false);
  assert.equal(s.c.setDevMode(true, v).success, false);
  for (const n of ['saveDailyData', 'saveMyShortcuts', 'changeMyPassword', 'startViewAs', 'viewAsCall', 'requireRole_', 'constructor', '__proto__', 'toString'])
    assert.equal(s.c.viewAsCall(n, [v], v).viewAsBlocked, true, n);
  assert.throws(() => s.c.requireRole_(v, 'SESSION'), /ดูได้อย่างเดียว/, 'closed again after a call');
  const reads = Object.keys(s.c.viewAsReads_());
  assert.deepEqual(reads.filter((n) => !/^(get|list|validateSession$|bonusGet|hubGet|hubStatus$|hubList)/.test(n)), []);
  assert.deepEqual(reads.filter((n) => typeof s.c.viewAsReads_()[n] !== 'function'), []);
});

test('viewAsCall refuses normal and unknown tokens', () => {
  const s = setup();
  for (const t of [s.login('boss'), s.login('mint'), 'x'.repeat(72), '', null]) assert.equal(s.whoami(t).viewAsEnded, true);
});

test('the view ends when the admin leaves, signs out, loses the role or turns developer mode off', () => {
  const ends = {
    leave: (s, boss, v) => s.c.stopViewAs(v, boss),
    signOut: (s, boss) => s.c.logoutSession(boss),
    devOff: (s, boss) => s.c.setDevMode(false, boss),
    demoted: (s) => { s.sheets.Admin_Users.rows[1][3] = 'MC'; s.forget(); },
    closed: (s) => { s.sheets.Admin_Users.rows[2][3] = 'DISABLED:MC'; s.forget(); },
  };
  for (const [name, end] of Object.entries(ends)) {
    const s = setup(), boss = s.login('boss'), v = s.view(boss, 'mint').sessionToken;
    assert.equal(s.whoami(v).success, true, name);
    end(s, boss, v);
    assert.equal(s.whoami(v).viewAsEnded, true, name);
  }
  const s = setup(), v = s.view(s.login('boss'), 'mint').sessionToken;
  s.c.stopViewAs(v, s.login('boss2'));
  assert.equal(s.whoami(v).success, true, 'another admin cannot close it');
});

test('every step is in the log under the admin name', () => {
  const s = setup(), boss = s.login('boss'), v = s.view(boss, 'mint').sessionToken;
  s.c.stopViewAs(v, boss); s.c.setDevMode(false, boss);
  const rows = s.sheets.System_Logs.rows.filter((r) => /VIEW_AS|DEV_MODE/.test(r[2]));
  assert.deepEqual(rows.map((r) => r[1] + ' ' + r[2]), ['Boss DEV_MODE_ON', 'Boss VIEW_AS_START', 'Boss VIEW_AS_END', 'Boss DEV_MODE_OFF']);
  assert.equal(rows[1][3], 'mint');
});
