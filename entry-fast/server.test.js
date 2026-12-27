// node server.test.js <system before> <system after>: same answers as before, fewer sheet reads, fresh after every change.
const assert = require('node:assert/strict'), crypto = require('node:crypto'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const TEAMS = ['102 - ACE', '105-ACE', 'S-ACE', 'OLD-ACE'], MONTH = 'DECEMBER 2026';

function setup(dir) {
  const cache = new Map(), props = new Map(), S = {}, n = { calls: 0, cells: 0 };
  const hit = (c = 0) => { n.calls++; n.cells += c; };
  const add = (name, rows) => {
    const width = () => Math.max(...rows.map((r) => r.length), 1);
    const sh = {
      rows, getName: () => name, getLastRow: () => (hit(), rows.length), getLastColumn: () => (hit(), width()), getMaxRows: () => 5000, getMaxColumns: () => 60,
      appendRow: (r) => rows.push(r.slice()), setFrozenRows() {}, insertRowsAfter() {}, getDataRange: () => sh.getRange(1, 1, rows.length, width()),
      getRange(row, col, h = 1, w = 1) {
        const read = (f) => (hit(h * w), Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => f((rows[row - 1 + i] || [])[col - 1 + j] ?? ''))));
        const r = {
          getValues: () => read((v) => v), getDisplayValues: () => read(String), getValue: () => read((v) => v)[0][0], getDisplayValue: () => read(String)[0][0], getRow: () => row,
          getFormulas: () => read(() => ''), setValues(v) { v.forEach((x, i) => x.forEach((y, j) => { (rows[row - 1 + i] ||= [])[col - 1 + j] = y; })); return r; }, setValue(v) { return r.setValues([[v]]); },
          createTextFinder(t) { const f = { matchCase: () => f, matchEntireCell: () => f, findNext() { const i = read(String).findIndex((x) => x[0].toLowerCase() === t.toLowerCase()); return i < 0 ? null : { getRow: () => row + i }; } }; return f; },
        };
        return new Proxy(r, { get: (o, k) => (k in o ? o[k] : /^(set|clear)/.test(String(k)) ? () => r : undefined) });
      },
    };
    return (S[name] = sh);
  };
  const vjs = [], month = [['Team', 'x', 'x', 'x', 'VJ', ...Array.from({ length: 31 }, (_, i) => i + 1), 'Total']];
  TEAMS.forEach((t, ti) => {
    for (let i = 0; i < 6; i++) {
      const name = 'VJ' + ti + i; vjs.push([1, name, t, '', '', '', '', 'tt_' + ti + i, '', '', '', '', i === 5 ? 'ลาออก' : 'ทำงาน']);
      month.push([t, '', '', '', name, ...Array.from({ length: 31 }, (_, d) => (i === 5 ? (d < 10 ? 100 : '') : d < 20 ? (i === 2 && d % 7 === 0 ? 'OFF' : 1000 * ti + 10 * i + d) : '')), '']);
    }
    month.push([t, '', '', '', 'MC', ...Array.from({ length: 31 }, (_, d) => (d % 5 ? 'Mint' : '')), '']);
    month.push(['TOTAL', '', '', '', '', ...Array(31).fill(0), 0]);
  });
  add('Admin_Users', [['Username', 'Password', 'Name', 'Role'], ['boss', 'p', 'Boss', 'SUPER_ADMIN'], ['mint', 'p', 'Mint', 'MC'], ['opal', 'p', 'Opal', 'OP']]);
  add('NOVEMBER 2026', month.map((r) => r.slice())); add(MONTH, month); add('vj mc all', [Array(13).fill('h'), ...vjs]);
  add('Team Data', [['Team', 'Account', 'Logo', '', '', 'MC'], ...TEAMS.map((t, i) => [t, 'acc' + i, 'https://x/' + i + '.png', '', '', i % 2 ? 'Fern' : 'Mint'])]);
  add('Team_Status', [['Team', 'Status'], ['OLD-ACE', 'DISSOLVED'], ['S-ACE', 'ACTIVE']]);
  add('Team_MC_Studio_Settings', [Array(6).fill('h'), ['105-ACE', 'mint', 'Mint', 3, 'r1', '']]);
  add('Studio_Settings', [Array(7).fill('h'), [3, 'Room three', true, '', 'r', 'boss', false], [4, 'Gone', false, '', 'r', 'boss', true]]);
  add('OP_Team_Config', [Array(6).fill('h'), ['102 - ACE', 'Opal', true, true, '', '']]);
  add('Team_Moves', [Array(9).fill('h'), [MONTH, 'VJ00', '', '102 - ACE', '105-ACE', 12, '', '', '']]);
  add('ACEB_Export_Metadata', [Array(11).fill('h'), ...Array.from({ length: 40 }, (_, i) => [MONTH, 1 + (i % 20), TEAMS[i % 2], 3, 2, 8, i % 3 ? 'Beam' : 'Toey', 'Mint', '', '', 'acc' + (i % 2)])]);
  const ss = { getSheetByName: (x) => (hit(), S[x] || null), insertSheet: (x) => add(x, []), getSheets: () => (hit(), Object.values(S)) };
  const store = { getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: (k) => props.delete(k), getProperties: () => Object.fromEntries(props) };
  const c = {
    console: { log() {}, warn() {}, error() {} }, Logger: { log() {} }, SpreadsheetApp: { openById: () => (hit(), ss), flush() {} }, Session: { getScriptTimeZone: () => 'Asia/Bangkok' },
    PropertiesService: { getScriptProperties: () => store },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, String(v)), remove: (k) => cache.delete(k), removeAll: (ks) => ks.forEach((k) => cache.delete(k)), putAll: (o) => Object.entries(o).forEach(([k, v]) => cache.set(k, v)), getAll: (ks) => Object.fromEntries(ks.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 1 }, formatDate: (_d, _z, f) => ({ M: '12', yyyy: '2026' })[f] || '2026-12-27 10:00:00', computeDigest: (_a, t) => [...crypto.createHash('sha256').update(String(t)).digest()], base64EncodeWebSafe: (v) => Buffer.from(v).toString('base64url') },
  };
  vm.createContext(c);
  fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'GuidePdf.js').forEach((f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), c, { filename: f }));
  const count = (f) => { n.calls = n.cells = 0; let v; try { v = JSON.parse(JSON.stringify(f() ?? null)); } catch (e) { v = { thrown: e.message }; } return { v, calls: n.calls, cells: n.cells }; };
  return { c, S, cache, props, count, login: (u) => c.loginUser(u, 'p', 'desktop').sessionToken };
}
module.exports = { setup };
if (require.main !== module) return;
const [a, b] = process.argv.slice(2, 4).map(setup), A = {}, B = {};
for (const u of ['boss', 'mint', 'opal']) { A[u] = a.login(u); B[u] = b.login(u); }
const strip = (r) => { const x = { ...r }; delete x.opSuggestions; return x; };
let checked = 0;
for (const u of ['boss', 'mint', 'opal']) for (const m of ['', MONTH, 'NOVEMBER 2026', 'NOPE'])
  { assert.deepEqual(b.count(() => b.c.getDailyEntrySetup(m, B[u])).v, a.count(() => a.c.getDailyEntrySetup(m, A[u])).v, 'setup ' + u + m); checked++; }
for (const u of ['boss', 'mint', 'opal']) for (const t of [...TEAMS, 'NOPE', '']) for (const d of ['1', '9', '11', '12', '25', '31', '32']) for (const m of [MONTH, 'NOVEMBER 2026']) {
  const x = a.count(() => a.c.getDailyEntryVJs(t, d, m, A[u])).v, y = b.count(() => b.c.getDailyEntryVJs(t, d, m, B[u])).v;
  assert.deepEqual(strip(y), x, [u, t, d, m].join()); checked++;
  if (y.success) assert.deepEqual(y.opSuggestions, a.count(() => a.c.getDailyEntryOPSuggestions(t, m, A[u])).v);
}
console.log('same answers:', checked);
// one call = the three old calls
const st = b.count(() => b.c.getDailyEntryStart('', { team: '105-ACE', date: '12' }, B.mint)).v;
assert.deepEqual(st.setup, a.count(() => a.c.getDailyEntrySetup('', A.mint)).v);
assert.deepEqual(strip(st.entry.vjs), a.count(() => a.c.getDailyEntryVJs('105-ACE', '12', MONTH, A.mint)).v);
assert.equal(b.c.getDailyEntryStart('', { team: 'GONE', date: '12' }, B.boss).entry.team, '102 - ACE');
assert.equal(b.c.getDailyEntryStart('', null, B.boss).entry, null);
assert.ok(b.count(() => b.c.getDailyEntryStart("", { team: "", date: "1" }, B.opal)).v.thrown);
// start-up: new page, and a page loaded before the update
let r = b.count(() => b.c.getAppStartupData({ team: 'S-ACE', date: '3' }, B.boss)).v; assert.equal(r.data.entryStart.team, 'S-ACE');
r = b.count(() => b.c.getAppStartupData(B.boss)).v; assert.ok(r.success && r.data.entrySetup.success && !r.data.entryStart);
assert.equal(b.count(() => b.c.getAppStartupData({}, B.opal)).v.data.entrySetup, undefined);
// scores are live, settings follow a change in the app
const vj = () => b.c.getDailyEntryVJs('102 - ACE', '25', MONTH, B.mint);
b.S[MONTH].rows[2][5 + 24] = 777; assert.equal(vj().vjs.find((v) => v.vjName === 'VJ01').value, '777');
const rev = b.props.get('ENTRY_SETTINGS_REV');
b.c.invalidateRevenueCache_(true); assert.equal(b.props.get('ENTRY_SETTINGS_REV'), rev);
b.S['vj mc all'].rows[2][12] = 'ลาออก'; assert.equal(vj().vjs.length, 4 + 1 - 1); // still the kept list (VJ00 has moved, VJ05 left)
b.c.invalidateRevenueCache_(); assert.ok(vj().success); assert.notEqual(b.props.get('ENTRY_SETTINGS_REV'), rev);
const s0 = b.c.saveStudioSetting({ id: 3, name: 'New name', note: '', enabled: true, expectedRevision: 'r' }, B.boss); assert.ok(s0.success, s0.message);
assert.equal(vj().studioOptions.find((x) => x.id === 3).name, 'New name');
// saving looks at the sheets, not at the kept copy
b.S['vj mc all'].rows[1 + 6 + 3][12] = 'ลาออก'; // VJ13 resigns by another script: the kept copy does not know
const list = b.c.getDailyEntryVJs('105-ACE', '25', MONTH, B.mint).vjs; assert.ok(list.some((v) => v.vjName === 'VJ13'));
const save = b.c.saveDailyData({ teamName: '105-ACE', date: '25', targetSheetName: MONTH, vjs: list.map((v) => ({ ...v, value: '5' })), liveStudio: 3, breakCount: 1, totalHours: 8, accountName: 'acc1', opName: 'Beam' }, B.mint);
assert.ok(!save.success && /ลาออก/.test(save.message), JSON.stringify(save));
// a failed status read is not kept
b.c.invalidateRevenueCache_(); const g = b.S.Team_Status.getRange; let fail = true; b.S.Team_Status.getRange = (...x) => { if (fail) throw Error('service'); return g(...x); };
b.c.getDailyEntrySetup('', B.boss); fail = false; assert.ok(!b.c.getDailyEntrySetup('', B.boss).teams.includes('OLD-ACE'));
console.log('all checks passed');
// cost
const cold = () => { for (const s of [a, b]) [...s.cache.keys()].filter((k) => /^(app_|entry_set)/.test(k)).forEach((k) => s.cache.delete(k)); };
const show = (name, o, w) => console.log(name.padEnd(34), 'before', String(o.calls).padStart(4), 'sheet calls', String(o.cells).padStart(6), 'cells | after', String(w.calls).padStart(4), String(w.cells).padStart(6));
const page = (s, T) => { s.c.getDailyEntrySetup('', T); s.c.getDailyEntryVJs('105-ACE', '20', MONTH, T); s.c.getDailyEntryOPSuggestions('105-ACE', MONTH, T); };
const sw = (s, T) => { s.c.getDailyEntryVJs('S-ACE', '20', MONTH, T); s.c.getDailyEntryOPSuggestions('S-ACE', MONTH, T); };
for (const u of ['mint', 'boss']) for (const warm of [0, 1]) {
  if (!warm) cold();
  show(u + ' open page ' + (warm ? 'warm' : 'cold'), a.count(() => page(a, A[u])), b.count(() => b.c.getDailyEntryStart('', { team: '105-ACE', date: '20' }, B[u]))); 
  show(u + ' switch team ' + (warm ? 'warm' : 'cold'), a.count(() => sw(a, A[u])), b.count(() => b.c.getDailyEntryVJs('S-ACE', '20', MONTH, B[u])));
}
