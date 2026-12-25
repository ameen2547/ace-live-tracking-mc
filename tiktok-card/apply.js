// node apply.js <published-system folder>: puts the TikTok card on top of live v156. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-25-ttcard157', edits = JSON.parse(fs.readFileSync(path.join(__dirname, 'edits.json'), 'utf8'));
const out = {};
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const change = (f, fn) => { const raw = read(f), crlf = raw.includes('\r\n'), next = fn(raw.replace(/\r\n/g, '\n')); out[f] = crlf ? next.replace(/\n/g, '\r\n') : next; };
const once = (s, a, b, f) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times: ' + a.slice(0, 90)); return s.split(a).join(b); };
if (fs.existsSync(path.join(dir, 'TikTokProfile.js'))) throw new Error('already applied');
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1];
if (old !== '2026-12-25-desktop156') throw new Error('live build is ' + old + ', expected desktop156');
for (const f of ['WorkGrid.js', 'ViewAs.js', 'Index.html']) change(f, (s) => {
  for (const [a, b] of edits[f]) s = once(s, a, b, f);
  if (f === 'Index.html') {
    if (!/ACE_APP_BUILD\s*=\s*["']2026-12-25-desktop156["']/.test(s)) throw new Error('ACE_APP_BUILD not found');
    s = s.replace(/(ACE_APP_BUILD\s*=\s*["'])2026-12-25-desktop156(["'])/, '$1' + BUILD + '$2');
    s = once(s, 'ACE_WEB_DEPLOY = 91', 'ACE_WEB_DEPLOY = 92', f);
  }
  return s;
});
change('AppUpdate.js', (s) => once(once(s, "APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'", 'AppUpdate.js'), 'var APP_CHANGELOG_ = [\n',
  "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-25', items: ['บัตรพนักงาน: ดึงรูปและชื่อจาก TikTok ID และกดแก้ไขข้อมูลบนบัตรเองได้'] },\n", 'AppUpdate.js'));
out['TikTokProfile.js'] = fs.readFileSync(path.join(__dirname, '../published-system/TikTokProfile.js'), 'utf8');
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('changed: ' + Object.keys(out).join(', '));
