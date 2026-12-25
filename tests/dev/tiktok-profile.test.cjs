const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { bangkok } = require('./gas-fakes.cjs');

const system = path.resolve(__dirname, '../../published-system');

/** A sheet that can be written to; a leading ' marks text, as in Google Sheets. */
function liveSheet(rows) {
  const width = () => Math.max(...rows.map((r) => r.length), 1);
  return {
    rows, getLastRow: () => rows.length, getLastColumn: width, setFrozenRows() {},
    getRange(r, c, h = 1, w = 1) {
      const read = () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => (rows[r - 1 + i] || [])[c - 1 + j] ?? ''));
      const write = (v, i, j) => { while (rows.length < r + i) rows.push([]); rows[r - 1 + i][c - 1 + j] = typeof v === 'string' ? v.replace(/^'/, '') : v; };
      const range = { getValues: read, getDisplayValues: () => read().map((x) => x.map(String)), getValue: () => read()[0][0], getDisplayValue: () => String(read()[0][0]),
        setValue: (v) => (write(v, 0, 0), range), setValues: (vs) => (vs.forEach((x, i) => x.forEach((v, j) => write(v, i, j))), range),
        setFontWeight: () => range, setBackground: () => range, setFontColor: () => range };
      return range;
    },
  };
}
const JPEG = [0xff, 0xd8, 1, 2, 3];
const page = (user, extra) => `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">${JSON.stringify({ __DEFAULT_SCOPE__: { 'webapp.user-detail': { statusCode: 0, userInfo: user && { user, stats: { followerCount: 1234 } }, ...extra } } })}</script>`;
const jya = { uniqueId: 'jy.aaaa', nickname: '=JyA', signature: 'hi', avatarMedium: 'https://p16.tiktokcdn.com/m.jpeg', avatarThumb: 'https://p16.tiktokcdn.com/t.jpeg' };

function load(web = {}) {
  const sheets = { Admin_Users: liveSheet([['Username', 'Password', 'Name', 'Role'], ['jya', 'p', 'JyA', 'MC'], ['bob', 'p', 'Bob', 'MC']]) };
  const props = new Map(), cache = new Map(), asked = [];
  const ss = { getSheetByName: (n) => sheets[n] || null, insertSheet: (n) => (sheets[n] = liveSheet([])), getSheets: () => Object.values(sheets) };
  const c = {
    console: { log() {}, warn() {}, error() {} },
    SpreadsheetApp: { openById: () => ss }, Session: { getScriptTimeZone: () => 'Asia/Bangkok' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, String(v)), deleteProperty: (k) => props.delete(k), getProperties: () => Object.fromEntries(props) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k), getAll: () => ({}), putAll() {}, removeAll() {} }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: (d, _z, p) => bangkok(d, p), getUuid: () => 'u', DigestAlgorithm: {}, computeDigest: () => [1], base64EncodeWebSafe: (b) => Buffer.from(b).toString('base64url'), computeHmacSha256Signature: (v, k) => require('node:crypto').createHmac('sha256', k).update(v).digest(), base64Encode: (b) => Buffer.from(b).toString('base64') },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/AKf-x_1/exec' }) },
    HtmlService: { createHtmlOutput: (html) => { const o = { html, setTitle: () => o, addMetaTag: () => o }; return o; } },
    UrlFetchApp: { fetch(url, options) {
      assert.ok(options.timeoutSeconds <= 10); // the default is 6 minutes
      asked.push(url);
      const hit = Object.keys(web).find((k) => url.startsWith(k)), v = hit ? web[hit] : 503;
      return { getResponseCode: () => (typeof v === 'number' ? v : 200), getContentText: () => String(v), getBlob: () => ({ getBytes: () => v }) };
    } },
  };
  vm.createContext(c);
  fs.readdirSync(system).filter((f) => f.endsWith('.js') && f !== 'GuidePdf.js').forEach((f) => vm.runInContext(fs.readFileSync(path.join(system, f), 'utf8'), c, { filename: f }));
  c.requireRole_ = (t) => { if (!t) throw new Error('no session'); return { username: t, name: t === 'jya' ? 'JyA' : 'Bob', role: t === 'boss' ? 'SUPER_ADMIN' : 'ADMIN' }; };
  c.withAppRequest_ = (_t, fn) => fn();
  return { c, sheets, asked, web };
}
const OK = { 'https://www.tiktok.com/@jy.aaaa': page(jya), 'https://p16.tiktokcdn.com/': JPEG };

test('picture and name come from TikTok once, then from the sheet', () => {
  const s = load(OK), first = s.c.getTikTokProfile('@jy.aaaa', false, 'jya');
  assert.equal(first.name, '=JyA');
  assert.equal(first.followers, 1234);
  assert.equal(first.image, 'data:image/jpeg;base64,/9gBAgM=');
  const n = s.asked.length;
  assert.equal(s.c.getTikTokProfile('JY.AAAA', false, 'bob').image, first.image);
  assert.equal(s.asked.length, n);
  assert.equal(s.sheets.TikTok_Profiles.rows.length, 2);
});

test('TikTok refuses the server: unavatar, then the older copy, and a miss is not asked again', () => {
  const via = load({ 'https://www.tiktok.com/': 'please wait', 'https://unavatar.io/': JPEG });
  assert.match(via.c.getTikTokProfile('jy.aaaa', false, 'jya').image, /^data:image\/jpeg/);
  const none = load();
  const { why, ...nothing } = none.c.getTikTokProfile('jy.aaaa', false, 'jya');
  assert.deepEqual(nothing, { success: true, id: 'jy.aaaa', found: false, missing: false });
  assert.equal(why.tiktok, 'HTTP 503');
  const n = none.asked.length;
  none.c.getTikTokProfile('jy.aaaa', false, 'jya');
  assert.equal(none.asked.length, n);
  const s = load({ ...OK });
  s.c.getTikTokProfile('jy.aaaa', false, 'jya');
  Object.keys(s.web).forEach((k) => delete s.web[k]);
  const again = s.c.getTikTokProfile('jy.aaaa', 'tiktok', 'jya');
  assert.equal(again.stale, true);
  assert.ok(again.image);
});

test('unknown account, bad ID, foreign picture hosts and non-pictures', () => {
  assert.equal(load({ 'https://www.tiktok.com/': page(null, { statusCode: 10221 }) }).c.getTikTokProfile('nobody', false, 'jya').missing, true);
  assert.equal(load().c.getTikTokProfile('a/../b', false, 'jya').success, false);
  const s = load({ 'https://www.tiktok.com/': page({ ...jya, avatarMedium: 'https://evil.example/x', avatarThumb: 'https://evil.example/tiktokcdn.com/' }), 'https://unavatar.io/': [60, 104, 116, 109] });
  assert.equal(s.c.getTikTokProfile('jy.aaaa', false, 'jya').image, '');
  assert.ok(!s.asked.some((u) => u.includes('evil')));
});

test('own card: saved for this account only, system name untouched, ID not shared', () => {
  const s = load(), users = s.sheets.Admin_Users.rows;
  assert.equal(s.c.saveMyCard({ tiktokId: '@jy.aaaa', displayName: 'เจญ่า', contact: '081' }, 'jya').success, true);
  assert.deepEqual([users[1][2], users[1][4], users[2][4]], ['JyA', 'jy.aaaa', undefined]);
  assert.deepEqual({ ...s.c.ttpCard_({ username: 'jya' }) }, { displayName: 'เจญ่า', contact: '081' });
  assert.equal(s.c.ttpUserTikTok_({ username: 'jya' }), 'jy.aaaa');
  assert.match(s.c.saveMyCard({ tiktokId: 'JY.aaaa' }, 'bob').message, /มีบัญชีอื่นใช้อยู่แล้ว/);
  assert.equal(s.c.saveMyCard({ tiktokId: 'x y' }, 'bob').success, false);
  assert.equal(s.c.saveMyCard({ tiktokId: '', displayName: '', contact: '' }, 'jya').success, true);
  assert.deepEqual({ ...s.c.ttpCard_({ username: 'jya' }) }, { displayName: '', contact: '' });
  assert.equal(s.c.saveMyCard({}, '').success, false);
});

test('two sources asked at the same time add up in one row; "stored" never goes online', () => {
  const s = load({ ...OK, 'https://unavatar.io/': JPEG });
  assert.equal(s.c.getTikTokProfile('jy.aaaa', 'stored', 'jya').found, false);
  assert.equal(s.asked.length, 0);
  assert.equal(s.c.getTikTokProfile('jy.aaaa', 'unavatar', 'jya').name, '');
  assert.equal(s.c.getTikTokProfile('jy.aaaa', 'tiktok', 'jya').name, '=JyA');
  assert.equal(s.c.getTikTokProfile('jy.aaaa', 'unavatar', 'jya').name, '=JyA');
  assert.equal(s.sheets.TikTok_Profiles.rows.length, 2);
  assert.equal(s.c.getTikTokProfile('jy.aaaa', 'stored', 'jya').name, '=JyA');
});

test('SUPER_ADMIN edits the card of another account; others cannot, and the log names the admin', () => {
  const s = load();
  assert.match(s.c.saveMyCard({ username: 'jya', tiktokId: 'jy.aaaa' }, 'bob').message, /SUPER_ADMIN/);
  assert.equal(s.c.saveMyCard({ username: 'JYA', tiktokId: 'jy.aaaa', displayName: 'J', contact: 'c' }, 'boss').success, true);
  assert.equal(s.c.saveMyCard({ username: 'ghost', tiktokId: '' }, 'boss').success, false);
  assert.equal(s.sheets.Admin_Users.rows[1][4], 'jy.aaaa');
  const { tiktok, displayName, contact } = s.c.ttpAccountCard_({ username: 'jya', name: 'JyA' });
  assert.deepEqual([tiktok, displayName, contact], ['jy.aaaa', 'J', 'c']);
});

test('profile page refused: the embed page or oembed gives the name, and a nameless copy is asked again', () => {
  const embed = `<script id="__FRONTITY_CONNECT_STATE__" type="application/json">${JSON.stringify({ source: { data: { '/embed/@jy.aaaa': { userInfo: { uniqueId: 'jy.aaaa', nickname: 'JyA 🦊', followerCount: 5, followingCount: 6, heartCount: 7, avatarThumbUrl: 'https://p16.tiktokcdn.com/t.jpeg' } } } } })}</script>`;
  const s = load({ 'https://www.tiktok.com/@': 'please wait', 'https://unavatar.io/': JPEG });
  assert.equal(s.c.getTikTokProfile('jy.aaaa', false, 'jya').name, '');
  s.sheets.TikTok_Profiles.rows[1][4] = new Date(Date.now() - 2 * 3600e3);
  s.web['https://www.tiktok.com/embed/'] = embed;
  s.web['https://p16.tiktokcdn.com/'] = [0x89, 0x50, 1];
  const p = s.c.getTikTokProfile('jy.aaaa', false, 'jya');
  assert.deepEqual([p.name, p.followers, p.following, p.likes], ['JyA 🦊', 5, 6, 7]);
  assert.match(p.image, /^data:image\/jpeg/); // the 100 px picture does not replace a better one
  assert.equal(s.c.getTikTokProfile('jy.aaaa', 'stored', 'bob').likes, 7);
  assert.equal(s.sheets.TikTok_Profiles.rows.length, 2);
  const o = load({ 'https://www.tiktok.com/oembed': JSON.stringify({ author_name: 'JyA', author_url: 'https://www.tiktok.com/@jy.aaaa' }) });
  assert.equal(o.c.getTikTokProfile('jy.aaaa', 'embed', 'jya').name, 'JyA');
});

test('hourly run fetches active cards ahead of time, once, and skips disabled accounts', () => {
  const s = load({ ...OK });
  s.sheets.Admin_Users.rows.splice(0, 3, ['Username', 'Password', 'Name', 'Role', 'TikTok ID'], ['jya', 'p', 'JyA', 'MC', '@jy.aaaa'], ['bob', 'p', 'Bob', 'DISABLED:MC', 'bob.live'], ['eve', 'p', 'Eve', 'MC', 'JY.aaaa'], ['dan', 'p', 'Dan', 'MC', 'dan.gone']);
  assert.equal(s.c.ttpPrefetch_(), 2);
  assert.ok(!s.asked.some((u) => u.includes('bob.live')));
  assert.equal(s.sheets.TikTok_Profiles.rows.length, 2);
  const n = s.asked.length;
  assert.equal(s.c.ttpPrefetch_(), 0);
  assert.equal(s.c.getTikTokProfile('jy.aaaa', false, 'jya').name, '=JyA');
  assert.equal(s.asked.length, n);
});

test('QR page: shows the card without sign-in, only for a valid code, and ends when the account is disabled', () => {
  const s = load({ ...OK }), users = s.sheets.Admin_Users.rows;
  s.c.getTikTokProfile('jy.aaaa', false, 'jya');
  s.c.saveMyCard({ tiktokId: 'jy.aaaa', displayName: '<b>JyA</b>', contact: '081' }, 'jya');
  const url = s.c.ttpCardUrl_({ username: 'jya', role: 'ADMIN' }), code = url.split('?card=')[1];
  assert.match(url, /^https:\/\/script\.google\.com\/[A-Za-z0-9_.\/-]+\?card=[A-Za-z0-9_-]{16}$/);
  assert.notEqual(code, s.c.ttpCardUrl_({ username: 'bob', role: 'ADMIN' }).split('?card=')[1]);
  const html = s.c.doGet({ parameter: { card: code } }).html;
  assert.ok(html.includes('&#60;b&#62;JyA') && !html.includes('<b>JyA') && html.includes('081') && html.includes('1,234') && html.includes('data:image/jpeg'));
  assert.ok(!/jya/.test(html)); // no username
  for (const bad of ['', 'jya', code.slice(0, 15) + (code[15] === 'A' ? 'B' : 'A'), '<script>']) assert.equal(s.c.ttpPublicCard_(bad), null);
  assert.ok(s.c.doGet({ parameter: { card: 'jya' } }).html.includes('ไม่พบโปรไฟล์นี้'));
  users[1][3] = 'DISABLED:MC';
  assert.equal(s.c.ttpPublicCard_(code), null);
});

test('all public details: page and embed page add up, survive a refresh, and a refused source says why', () => {
  const user = { ...jya, createTime: 1702226806, verified: true, language: 'th', bioLink: { link: 'https://www.instagram.com/jya' } };
  const html = page(user).replace('"followerCount":1234', '"followerCount":1234,"videoCount":27,"friendCount":932');
  const embed = `<script id="__FRONTITY_CONNECT_STATE__">${JSON.stringify({ source: { data: { x: { userInfo: { uniqueId: 'jy.aaaa', nickname: 'JyA' }, videoList: [{ id: '7300000000000000000', desc: 'old', playCount: 1 }, { id: '7708676039291030804', desc: '<b>new', playCount: 7148 }, { id: '7708676039291030805', privateItem: true }, { id: 'x' }] } } } })}</script>`;
  const s = load({ 'https://www.tiktok.com/@jy.aaaa': html, 'https://www.tiktok.com/embed/': embed, 'https://p16.tiktokcdn.com/': JPEG });
  const m = s.c.getTikTokProfile('jy.aaaa', false, 'jya').more;
  assert.deepEqual([m.videos, m.friends, m.joined, m.verified, m.lang, m.link], [27, 932, 1702226806, true, 'th', 'https://www.instagram.com/jya']);
  assert.deepEqual(Array.from(m.list, (v) => [v.title, v.plays]), [['<b>new', 7148], ['old', 1]]);
  assert.equal(new Date(m.list[0].at * 1000).toISOString().slice(0, 10), '2026-11-16');
  s.c.getTikTokProfile('jy.aaaa', 'tiktok', 'jya');
  const kept = s.c.getTikTokProfile('jy.aaaa', 'stored', 'jya');
  assert.equal(kept.more.list.length, 2);
  assert.equal(kept.name, '=JyA');
  s.c.saveMyCard({ tiktokId: 'jy.aaaa' }, 'jya');
  const out = s.c.doGet({ parameter: { card: s.c.ttpCardCode_('jya') } }).html;
  assert.ok(out.includes('&#60;b&#62;new') && out.includes('7,148') && out.includes('/video/7708676039291030804') && out.includes('instagram.com/jya'));
  assert.equal(load({ 'https://www.tiktok.com/': page({ ...jya, bioLink: { link: 'javascript:alert(1)' } }), 'https://p16.tiktokcdn.com/': JPEG }).c.getTikTokProfile('jy.aaaa', false, 'jya').more.link, undefined);
  assert.equal(load().c.getTikTokProfile('jy.aaaa', 'tiktok', 'jya').why.tiktok, 'HTTP 503');
});
