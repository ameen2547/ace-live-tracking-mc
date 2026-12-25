const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SECRET = 'test-secret-'.repeat(4);
const system = path.resolve(__dirname, '../../published-system');
const signed = (bytes) => Array.from(bytes).map((b) => (b > 127 ? b - 256 : b));
const raw = (v) => (Array.isArray(v) ? Buffer.from(v.map((b) => (b + 256) % 256)) : Buffer.from(String(v)));

// Real Features.js (which holds the ACE WORK sign-in) and main server file on in-memory sheets.
function setup() {
  const cache = new Map(), props = new Map([['ACE_SSO_SECRET', SECRET]]), sheets = {};
  const makeSheet = (rows) => ({
    rows,
    getLastRow: () => rows.length,
    getLastColumn: () => Math.max(...rows.map((r) => r.length), 0),
    appendRow: (r) => rows.push(r.slice()),
    deleteRow: (n) => rows.splice(n - 1, 1),
    getRange(row, col, h = 1, w = 1) {
      if (typeof row === 'string') return { setFontWeight() { return this; }, setBackground() { return this; }, setFontColor() { return this; } };
      const read = () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (rows[row - 1 + i] || [])[col - 1 + j] ?? ''));
      const range = {
        getValues: read, getDisplayValues: () => read().map((r) => r.map(String)), getValue: () => read()[0][0], getRow: () => row,
        setNumberFormat: () => range,
        setValues(v) { v.forEach((r, i) => r.forEach((x, j) => { (rows[row - 1 + i] ||= [])[col - 1 + j] = x; })); return range; },
        createTextFinder(text) {
          const finder = { matchCase: () => finder, matchEntireCell: () => finder, findNext() { const i = read().findIndex((r) => String(r[0]).toLowerCase() === text.toLowerCase()); return i < 0 ? null : { getRow: () => row + i }; } };
          return finder;
        },
      };
      return range;
    },
  });
  const ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = makeSheet([])), getSheets: () => Object.values(sheets) };
  sheets.Admin_Users = makeSheet([['Username', 'Password', 'Name', 'Role'], ['mint', 'p', 'Mint', 'MC'], ['boss', 'p', 'Boss', 'SUPER_ADMIN'], ['off', 'p', 'Off', 'MC']]);
  const store = { getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: (k) => props.delete(k), getProperties: () => Object.fromEntries(props) };
  const c = {
    console: { log() {}, warn() {}, error() {} }, Logger: { log() {} },
    SpreadsheetApp: { openById: () => ss },
    PropertiesService: { getScriptProperties: () => store },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, String(v)), remove: (k) => cache.delete(k), removeAll: (ks) => ks.forEach((k) => cache.delete(k)) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    Utilities: {
      getUuid: () => crypto.randomUUID(), Charset: { UTF_8: 'utf8' }, DigestAlgorithm: { SHA_256: 'sha256' }, formatDate: () => '2026-12-24',
      computeDigest: (_a, t) => signed(crypto.createHash('sha256').update(String(t)).digest()),
      computeHmacSha256Signature: (t, k) => signed(crypto.createHmac('sha256', k).update(t).digest()),
      base64EncodeWebSafe: (v) => raw(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64DecodeWebSafe: (t) => { if (t.length % 4) throw new Error('bad padding'); return signed(Buffer.from(t, 'base64url')); },
      newBlob: (v) => ({ getDataAsString: () => raw(v).toString('utf8') }),
    },
  };
  vm.createContext(c);
  ['รหัส.js', 'Features.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(system, f), 'utf8'), c, { filename: f }));
  const login = (u) => c.loginUser(u, 'p', 'mobile').sessionToken;
  return { c, sheets, props, login, open: (t) => c.signInWithWorkTicket(t, 'mobile') };
}
// Same format as signSsoTicket_ in ACE WORK ATTENDANCE (Code.gs).
function ticket(over, secret) {
  const body = Buffer.from(JSON.stringify({ v: 1, iss: 'work', aud: 'live', sub: 'E:EMP1', name: 'มิ้นท์', exp: Date.now() + 120000, jti: crypto.randomBytes(16).toString('hex'), ...over })).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', secret || SECRET).update(body).digest('base64url');
}

test('first open asks to link; later opens sign straight in with the current role', () => {
  const s = setup();
  const first = s.open(ticket());
  assert.equal(first.needLink, true, first.message);
  assert.equal(first.workName, 'มิ้นท์');
  assert.equal(first.sessionToken, undefined);
  assert.equal(s.c.linkWorkAccount(first.linkToken, 'x'.repeat(72)).success, false, 'needs a real session');
  const done = s.c.linkWorkAccount(first.linkToken, s.login('mint'));
  assert.equal(done.success, true, done.message);
  assert.equal(s.c.linkWorkAccount(first.linkToken, s.login('mint')).success, false, 'one use');
  const next = s.open(ticket());
  assert.deepEqual([next.success, next.user.username, next.user.role], [true, 'mint', 'ADMIN']);
  assert.equal(s.c.requireRole_(next.sessionToken, 'ADMIN').username, 'mint');
  s.sheets.Admin_Users.rows[1][3] = 'VJ';
  assert.equal(s.open(ticket()).user.role, 'VJ');
  s.sheets.Admin_Users.rows[1][3] = 'DISABLED:MC';
  assert.equal(s.open(ticket()).success, false, 'closed account');
});

test('a ticket works once and only when genuine, current and for this system', () => {
  const s = setup(), good = ticket();
  assert.equal(s.open(good).success, true);
  assert.equal(s.open(good).success, false, 'reuse');
  const bad = [ticket({}, 'x'.repeat(40)), ticket({ exp: Date.now() - 1 }), ticket({ exp: Date.now() + 3600000 }), ticket({ aud: 'portal' }), ticket({ sub: 'X:1' }), 'a.b', '', null, ticket().replace('.', 'A.')];
  bad.forEach((t, i) => assert.equal(s.open(t).success, false, 'bad ticket ' + i));
  s.props.delete('ACE_SSO_SECRET');
  assert.equal(s.open(ticket()).success, false, 'off without the shared secret');
});

test('SUPER_ADMIN opens only from an ACE WORK administrator account', () => {
  const s = setup();
  assert.equal(s.c.linkWorkAccount(s.open(ticket()).linkToken, s.login('boss')).success, false);
  assert.equal(s.c.linkWorkAccount(s.open(ticket()).linkToken, s.login('mint')).success, true);
  s.sheets.Admin_Users.rows[1][3] = 'SUPER_ADMIN';
  assert.equal(s.open(ticket()).success, false, 'promoted later');
  const admin = { sub: 'A:somchai', name: 'Somchai' };
  assert.equal(s.c.linkWorkAccount(s.open(ticket(admin)).linkToken, s.login('boss')).success, true);
  assert.equal(s.open(ticket(admin)).user.role, 'SUPER_ADMIN');
});

test('two-step verification is still asked, and deleting an account removes its link', () => {
  const s = setup();
  s.c.linkWorkAccount(s.open(ticket()).linkToken, s.login('mint'));
  s.props.set(s.c.feat2faProp_('mint'), JSON.stringify({ on: true, s: 'JBSWY3DPEHPK3PXP' }));
  const res = s.open(ticket());
  assert.equal(res.otpRequired, true);
  assert.equal(res.sessionToken, undefined);
  assert.equal(s.c.verifyLoginOtp(res.otpTicket, '000000', 'mobile').sessionToken, undefined);
  s.props.delete(s.c.feat2faProp_('mint'));
  const removed = s.c.deleteManagedUser('mint', s.login('boss'));
  assert.equal(removed.success, true, removed.message);
  s.sheets.Admin_Users.rows.push(['mint', 'p', 'Someone else', 'MC']);
  assert.equal(s.open(ticket()).needLink, true);
});

test('a SUPER_ADMIN can save the shared code, only when it matches the ticket', () => {
  const s = setup(), old = ticket({}, 'n'.repeat(40));
  assert.equal(s.open(ticket({ exp: Date.now() - 1 })).setup, undefined, 'an old ticket is not a setup problem');
  assert.equal(s.open(old).setup, true, 'code differs');
  s.props.delete('ACE_SSO_SECRET');
  const used = ticket();
  assert.equal(s.open(used).setup, true, 'no code yet');
  assert.equal(s.c.saveWorkSsoSecret(SECRET, used, s.login('mint')).success, false, 'not a SUPER_ADMIN');
  assert.equal(s.c.saveWorkSsoSecret(SECRET, used, 'x'.repeat(72)).success, false, 'no session');
  assert.equal(s.c.saveWorkSsoSecret(SECRET.slice(0, 40), used, s.login('boss')).success, false, 'cut off');
  assert.equal(s.c.saveWorkSsoSecret('', '', s.login('boss')).success, false);
  assert.equal(s.props.has('ACE_SSO_SECRET'), false);
  const saved = s.c.saveWorkSsoSecret(' ' + SECRET + '\n', used, s.login('boss'));
  assert.equal(saved.success, true, saved.message);
  assert.equal(JSON.stringify(s.sheets).includes(SECRET), false, 'never written to a sheet');
  assert.equal(s.open(ticket()).needLink, true);
});
