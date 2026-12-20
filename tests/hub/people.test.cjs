// node --test tests/hub/people.test.cjs — HUB_People dry run / sync / idempotency (mocked sheets)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), vm = require('vm'), path = require('path');
function fakeSheet(name, rows) {
  const s = { name, rows: rows.map(r => r.slice()),
    getLastRow() { return s.rows.length; }, getLastColumn() { return Math.max(0, ...s.rows.map(r => r.length)); },
    getRange(r, c, nr = 1, nc = 1) { return {
      getDisplayValues() { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(String((s.rows[r - 1 + i] || [])[c - 1 + j] ?? '')); o.push(row); } return o; },
      setValues(v) { v.forEach((row, i) => { s.rows[r - 1 + i] = s.rows[r - 1 + i] || []; row.forEach((x, j) => { s.rows[r - 1 + i][c - 1 + j] = x; }); }); return this; },
      setValue(x) { s.rows[r - 1] = s.rows[r - 1] || []; s.rows[r - 1][c - 1] = x; return this; },
      setFontWeight() { return this; } }; },
    setFrozenRows() {} };
  return s;
}
function load(sheets) {
  const ctx = { console, Logger: { log() {} }, Utilities: { formatDate: () => '2026-12-20 17:30' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k === 'HUB_ENABLED' ? 'true' : null), setProperty() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    CacheService: { getScriptCache: () => ({ get: () => null, put() {}, remove() {} }) } };
  vm.createContext(ctx);
  const root = path.join(__dirname, '..', '..');
  vm.runInContext(fs.readFileSync(root + '/published-system/Features.js', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(root + '/ops-hub/HubKpi.gs', 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(root + '/ops-hub/HubPeople.gs', 'utf8'), ctx);
  ctx.__ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = fakeSheet(n, [])) };
  vm.runInContext(`var __role='SUPER_ADMIN'; requireRole_=function(t,r){ if(r==='SUPER_ADMIN'&&__role!=='SUPER_ADMIN') throw new Error('no'); return {role:__role,name:'x'}; };
    mcAccessScope_=function(){return {all:true};}; openAppSpreadsheet_=function(){return __ss;}; featAudit_=function(){}; withAppRequest_=undefined;
    adminUsersColumns_=function(){return {username:1,name:3,role:4};};`, ctx);
  return ctx;
}
const row = (name, team, kind, tt, status, code) => ['', name, team, kind, '', '', '', tt, '', '', '', '', status, code];
function base() {
  return {
    'vj mc all': fakeSheet('vj mc all', [['h'], row('Lily', 'ACE STAR', 'VJ', '@lily', 'active', 'E001'), row('MC Beam', 'T-ACE', 'MC', '', 'active', 'E002'), row('=bad', 'T-ACE', 'VJ', '', 'active', '')]),
    Admin_Users: fakeSheet('Admin_Users', [['Username', 'Password', 'Name', 'Role'], ['beam', 'secret', 'MC Beam', 'ADMIN'], ['op1', 'pw', 'Op One', 'OP']])
  };
}
test('dry run writes nothing', () => {
  const sh = base(), c = load(sh);
  const r = c.hubPeopleDryRun('t');
  assert.strictEqual(r.success, true); assert.strictEqual(r.toAdd, 4); assert.strictEqual(sh.HUB_People, undefined);
});
test('sync creates ids, no passwords, formula-safe, idempotent', () => {
  const sh = base(), c = load(sh);
  const r = c.hubPeopleSync('t'); assert.strictEqual(r.added, 4);
  const rows = sh.HUB_People.rows;
  assert.deepStrictEqual(rows[1].slice(0, 4), ['E001', 'E001', 'Lily', 'VJ']);
  assert.match(rows.find(x => x[2] === 'Op One')[0], /^P-0000\d\d$/);
  assert.ok(!JSON.stringify(rows).includes('secret'));
  assert.ok(!rows.some(x => String(x[2]).startsWith('=')));
  assert.strictEqual(rows.find(x => x[2] === 'MC Beam')[6], 'beam');
  const again = c.hubPeopleSync('t'); assert.strictEqual(again.added, 0); assert.strictEqual(again.updated, 0);
});
test('rename keeps id via employee code, old name kept as alias', () => {
  const sh = base(), c = load(sh); c.hubPeopleSync('t');
  sh['vj mc all'].rows[1] = row('Lily Rose', 'ACE MOON', 'VJ', '@lily', 'active', 'E001');
  const r = c.hubPeopleSync('t'); assert.strictEqual(r.added, 0);
  const lily = sh.HUB_People.rows.find(x => x[0] === 'E001');
  assert.strictEqual(lily[2], 'Lily Rose'); assert.strictEqual(lily[4], 'ACE MOON'); assert.strictEqual(lily[8], 'Lily');
});
test('non super admin cannot sync; list works for MC', () => {
  const sh = base(), c = load(sh); c.hubPeopleSync('t');
  vm.runInContext("__role='ADMIN'", c);
  assert.strictEqual(c.hubPeopleSync('t').success, false);
  const l = c.hubListPeople({ kind: 'MC' }, 't'); assert.strictEqual(l.people.length, 1); assert.strictEqual(l.people[0].code, 'E002');
});
