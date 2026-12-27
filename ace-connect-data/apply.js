// node apply.js <published-system folder>: adds "send daily diamonds to ACE Connect" on top of the live code.
// Independent of ../ace-connect (PR 30): either can go first. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-27-acedata', out = {};
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
if (fs.existsSync(path.join(dir, 'AceConnectData.js'))) throw new Error('already applied');
// each [old, new] must be there exactly once
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b]) => {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times, expected 1: ' + a.slice(0, 90));
    return s.split(a).join(b);
  }, raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
const page = fs.readFileSync(path.join(__dirname, 'page.js'), 'utf8');

change('Index.html', [
  ['/* ---------- change password ---------- */\n', page + '/* ---------- change password ---------- */\n'],
  ["function featLoadAutomation() {\n  featLoading('featAutoStatus');\n", "function featLoadAutomation() {\n  acdLoad();\n  featLoading('featAutoStatus');\n"],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)]
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-27', items: ['SUPER_ADMIN เปิดส่งยอดรายวันของ VJ ไป ACE Connect ได้ที่หน้าแจ้งเตือนอัตโนมัติและสำรองข้อมูล'] },\n"]
]);
out['AceConnectData.js'] = fs.readFileSync(path.join(__dirname, 'AceConnectData.js'), 'utf8');
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
