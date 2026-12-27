// node test.js [published-system folder]: patches a copy and runs the real server files on in-memory sheets, with a stand-in for ACE Connect.
const { execFileSync } = require('child_process'), crypto = require('crypto'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const source = path.resolve(process.argv[2] || path.join(__dirname, '../published-system')), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ace-data-'));
fs.cpSync(source, dir, { recursive: true });
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
const apply = () => execFileSync('node', [path.join(__dirname, 'apply.js'), dir], { stdio: 'pipe' }).toString();
apply();
let again = ''; try { apply(); } catch (e) { again = String(e.stderr); }
ok('patch refuses to run twice', /already applied/.test(again));
const html = fs.readFileSync(path.join(dir, 'Index.html'), 'utf8');
let syntax = ''; for (const m of html.matchAll(/<script(?![^>]*(?:src=|type="(?!text\/javascript)))[^>]*>([\s\S]*?)<\/script>/g)) { if (/<\?/.test(m[1])) continue; try { new vm.Script(m[1]); } catch (e) { syntax += e.message; } }
ok('page scripts still parse', !syntax, syntax);

const pad = (n) => String(n).padStart(2, '0'), MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
const bkk = (d) => new Date(d.getTime() + 7 * 3600000);
const format = (d, tz, p) => { const t = bkk(d); return p.replace(/yyyy|MM|M|dd|d|HH|H|mm|ss|u/g, (k) => ({ yyyy: t.getUTCFullYear(), MM: pad(t.getUTCMonth() + 1), M: t.getUTCMonth() + 1, dd: pad(t.getUTCDate()), d: t.getUTCDate(), HH: pad(t.getUTCHours()), H: t.getUTCHours(), mm: pad(t.getUTCMinutes()), ss: pad(t.getUTCSeconds()), u: t.getUTCDay() || 7 }[k])); };
const cache = new Map(), props = new Map(), sheets = {};
const makeSheet = (name, rows) => (sheets[name] = {
  rows, getName: () => name, getSheetId: () => name.length, getLastRow: () => rows.length, getLastColumn: () => Math.max(...rows.map((r) => r.length), 0), getMaxRows: () => 1000, getMaxColumns: () => 50, isSheetHidden: () => false,
  appendRow: (r) => rows.push(r.slice()), getDataRange() { return this.getRange(1, 1, rows.length, this.getLastColumn()); },
  getRange(row, col, h = 1, w = 1) {
    const get = () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (rows[row - 1 + i] || [])[col - 1 + j] ?? ''));
    const r = new Proxy({ getValues: get, getDisplayValues: () => get().map((x) => x.map(String)), getValue: () => get()[0][0], getRow: () => row,
      createTextFinder(text) { const f = { matchCase: () => f, matchEntireCell: () => f, findNext() { const i = get().findIndex((x) => String(x[0]).toLowerCase() === text.toLowerCase()); return i < 0 ? null : { getRow: () => row + i }; } }; return f; } },
    { get: (t, k) => t[k] || (() => r) });
    return r;
  }
});
const ss = { getId: () => 'db', getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => makeSheet(n, []), getSheets: () => Object.values(sheets), getSpreadsheetTimeZone: () => 'Asia/Bangkok' };
makeSheet('Admin_Users', [['Username', 'Password', 'Name', 'Role'], ['boss', 'p', 'Boss', 'SUPER_ADMIN'], ['mint', 'p', 'Mint', 'MC'], ['opal', 'p', 'Opal', 'OP']]);
let triggers = [], calls = [], refuse = null, metrics = null; const store = {};
const c = vm.createContext({
  console: { log() {}, warn() {}, error() {} }, Logger: { log() {} }, SpreadsheetApp: { openById: () => ss, getActiveSpreadsheet: () => ss }, Session: { getScriptTimeZone: () => 'Asia/Bangkok' },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)), setProperties: (o) => Object.entries(o).forEach(([k, v]) => props.set(k, String(v))), deleteProperty: (k) => props.delete(k), getProperties: () => Object.fromEntries(props) }) },
  CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, String(v)), putAll: (o) => Object.entries(o).forEach(([k, v]) => cache.set(k, v)), remove: (k) => cache.delete(k), removeAll: (ks) => ks.forEach((k) => cache.delete(k)), getAll: (ks) => Object.fromEntries(ks.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])) }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, formatDate: format, computeDigest: (_a, t) => Array.from(crypto.createHash('sha256').update(String(t)).digest()), base64EncodeWebSafe: (v) => Buffer.from(v).toString('base64url') },
  ScriptApp: { getProjectTriggers: () => triggers.slice(), deleteTrigger: (t) => { triggers = triggers.filter((x) => x !== t); }, newTrigger: (h) => ({ timeBased: () => ({ everyHours: (n) => ({ create: () => triggers.push({ n, getHandlerFunction: () => h }) }) }) }) },
  UrlFetchApp: { fetch(url, o) {
    const b = JSON.parse(o.payload), route = url.replace('https://go.acecn.workers.dev/api/v1/systems/', ''); calls.push({ route, b, raw: o.payload });
    const answer = (code, body) => ({ getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body) });
    const no = refuse && refuse(route, b); if (no) return answer(...no);
    if (o.method !== 'put' || o.headers.Authorization !== 'Bearer ' + props.get('ACE_CONNECT_API_KEY')) return answer(401, { error: { code: 'INVALID_API_KEY' } });
    if (route === 'metrics') metrics = b.metrics;
    else {
      const valid = Object.keys(b).sort().join() === 'columns,dataset,date,label,period,records' && /^[a-z][a-z0-9_]{0,39}$/.test(b.dataset) && new Set(b.records.map((r) => r.person_id)).size === b.records.length && b.records.every((r) => r.person_id && r.person_name && Object.keys(r.values).join() === 'diamond' && typeof r.values.diamond === 'number');
      if (!valid) return answer(422, { error: { code: 'VALIDATION_ERROR' } });
      store[b.date] = b.records;
    }
    return answer(200, { success: true, data: {} });
  } }
});
fs.readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'GuidePdf.js').forEach((f) => vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), c, { filename: f }));

const day = (n) => new Date(Date.parse(format(c.featOpenDay_(), '', 'yyyy-MM-dd') + 'T05:00:00Z') - n * 86400000), key = (n) => format(day(n), '', 'yyyy-MM-dd');
const sheetFor = (n) => { const t = bkk(day(n)), name = MONTHS[t.getUTCMonth()] + ' ' + t.getUTCFullYear(); return sheets[name] || makeSheet(name, [['TEAM', 'VJ', ...Array.from({ length: 31 }, (_, i) => String(i + 1))], ['ALPHA', 'Ann'], ['ALPHA', 'Bee'], ['BRAVO', 'Ann'], ['', '']]); };
const put = (n, row, v) => { sheetFor(n).rows[row][1 + bkk(day(n)).getUTCDate()] = v; cache.forEach((_, k) => { if (!/^ace_(sess|role|viewok)|session/i.test(k)) cache.delete(k); }); };
[0, 31, 62].forEach(sheetFor);
put(0, 1, '1,500'); put(0, 2, 0); put(1, 1, 100); put(1, 3, 300); put(30, 1, 30); put(31, 1, 31);
const boss = c.loginUser('boss', 'p', 'desktop').sessionToken, mint = c.loginUser('mint', 'p', 'desktop').sessionToken, opal = c.loginUser('opal', 'p', 'desktop').sessionToken;
const set = (a, t = boss) => { calls = []; return c.setAceConnectData(a, t); }, dates = () => calls.filter((x) => x.route === 'records').map((x) => x.b.date);
let r;
ok('other roles are refused', [mint, opal, '', null].every((t) => !set('on', t ?? 'x').success && !c.getAceConnectData(t).success) && !calls.length);
r = set('on'); ok('no key: not turned on, nothing sent', r.success && !r.on && !r.ready && !r.ok && !calls.length, r);
props.set('ACE_CONNECT_API_KEY', 'ace_test_key');
refuse = () => [403, { error: { code: 'FORBIDDEN' } }]; r = set('on'); ok('key without a system: says what to do, stays off, one request', !r.on && /ระบบ ACE/.test(r.text) && calls.length === 1 && !triggers.length, r);
refuse = () => [502, '<html>']; r = set('on'); ok('ACE Connect down', !r.on && /ติดต่อ/.test(r.text), r);
refuse = null; r = set('on'); ok('turned on with one hourly trigger', r.on && r.ok && triggers.length === 1 && triggers[0].n === 1, r);
ok('the last 31 days that have figures', JSON.stringify(Object.keys(store).sort()) === JSON.stringify([key(30), key(1), key(0)]), Object.keys(store));
ok('figures, with 0 kept and empty left out', JSON.stringify(store[key(0)]) === JSON.stringify([{ person_id: 'alpha|ann', person_name: 'Ann', team: 'ALPHA', values: { diamond: 1500 } }, { person_id: 'alpha|bee', person_name: 'Bee', team: 'ALPHA', values: { diamond: 0 } }]), store[key(0)]);
ok('same name in two teams stays two people', store[key(1)].map((x) => x.person_id).join() === 'alpha|ann,bravo|ann', store[key(1)]);
ok('totals of the latest day', metrics.map((m) => m.value).join() === '1500,2', metrics);
set('send'); ok('nothing changed: totals only', calls.map((x) => x.route).join() === 'metrics', calls);
put(1, 3, 301); set('send'); ok('a corrected day alone is sent', dates().join() === key(1), dates());
put(30, 1, ''); set('send'); ok('a removed figure disappears', dates().join() === key(30) && store[key(30)].length === 0, dates());
put(0, 1, 1); put(1, 1, 1); refuse = (_, b) => b.date === key(1) ? [503, { error: { code: 'QUOTA_PROTECTED' } }] : null;
r = set('send'); ok('refused half way: reported, still on', !r.ok && r.on && /โควตา/.test(r.text), r);
refuse = null; calls = []; c.aceConnectDataWorker_(); ok('the next hour sends what was missing', dates().join() === key(1) && c.getAceConnectData(boss).ok, dates());
ok('the key is never shown', !JSON.stringify(c.getAceConnectData(boss)).includes('ace_test_key'));
set('on'); ok('turned on twice: one trigger', triggers.length === 1);
r = set('off'); calls = []; c.aceConnectDataWorker_(); ok('off: trigger gone, nothing sent', !r.on && !triggers.length && !calls.length, r);
fs.rmSync(dir, { recursive: true });
console.log(bad ? 'FAILED ' + bad : 'all passed'); process.exit(bad ? 1 : 0);
