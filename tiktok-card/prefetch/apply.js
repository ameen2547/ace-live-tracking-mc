// node apply.js <published-system folder>: fetches the TikTok cards ahead of time (hourly trigger) and adds the profile QR with its public page, on top of live v160 or newer. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-25-ttqr', edits = JSON.parse(fs.readFileSync(path.join(__dirname, 'edits.json'), 'utf8'));
const out = {}, read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const change = (f, fn) => { const raw = read(f), crlf = raw.includes('\r\n'), next = fn(raw.replace(/\r\n/g, '\n')); out[f] = crlf ? next.replace(/\n/g, '\r\n') : next; };
const once = (s, a, b, f) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times: ' + a.slice(0, 90)); return s.split(a).join(b); };
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1];
if (old === BUILD) throw new Error('already applied');
change('Index.html', (s) => {
  for (const [a, b] of edits['Index.html']) s = once(s, a, b, 'Index.html');
  s = once(s, "ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'", 'Index.html');
  return s.replace(/ACE_WEB_DEPLOY = (\d+)/, (_, n) => 'ACE_WEB_DEPLOY = ' + (+n + 1));
});
const main = fs.readdirSync(dir).find((f) => f.endsWith('.js') && /^function doGet\(e\) \{/m.test(read(f))); // the file with the Thai name
for (const [f, key] of [['Features.js', 'Features.js'], ['TikTokProfile.js', 'TikTokProfile.js'], ['WorkGrid.js', 'WorkGrid.js'], [main, 'doGet']]) change(f, (s) => edits[key].reduce((t, [a, b]) => once(t, a, b, f), s));
change('AppUpdate.js', (s) => once(once(s, "APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'", 'AppUpdate.js'), 'var APP_CHANGELOG_ = [\n',
  "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-25', items: ['ระบบดึงรูปและชื่อ TikTok ของทุกบัญชีเก็บไว้ล่วงหน้าทุกชั่วโมง ไม่ต้องกดดึงเอง', 'บัตรพนักงานและหน้าโปรไฟล์มี QR สแกนดูโปรไฟล์เต็มได้โดยไม่ต้องล็อกอิน'] },\n", 'AppUpdate.js'));
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + '; changed: ' + Object.keys(out).join(', '));
