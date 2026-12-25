// node apply.js <published-system folder>: faster TikTok lookup on top of live v157 or newer. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-25-ttfast', edits = JSON.parse(fs.readFileSync(path.join(__dirname, 'edits.json'), 'utf8'));
const out = {}, read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const change = (f, fn) => { const raw = read(f), crlf = raw.includes('\r\n'), next = fn(raw.replace(/\r\n/g, '\n')); out[f] = crlf ? next.replace(/\n/g, '\r\n') : next; };
const once = (s, a, b, f) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times: ' + a.slice(0, 90)); return s.split(a).join(b); };
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1];
if (old === BUILD) throw new Error('already applied');
if (!/function getTikTokProfile\(tiktokId, force, sessionToken\)/.test(read('TikTokProfile.js'))) throw new Error('TikTokProfile.js is not the v157 text');
change('Index.html', (s) => {
  for (const [a, b] of edits) s = once(s, a, b, 'Index.html');
  s = once(s, "ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'", 'Index.html');
  return s.replace(/ACE_WEB_DEPLOY = (\d+)/, (_, n) => 'ACE_WEB_DEPLOY = ' + (+n + 1));
});
change('AppUpdate.js', (s) => once(once(s, "APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'", 'AppUpdate.js'), 'var APP_CHANGELOG_ = [\n',
  "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-25', items: ['บัตรพนักงาน: ดึงข้อมูลจาก TikTok เร็วขึ้น'] },\n", 'AppUpdate.js'));
out['TikTokProfile.js'] = fs.readFileSync(path.join(__dirname, '../../published-system/TikTokProfile.js'), 'utf8');
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + '; changed: ' + Object.keys(out).join(', '));
