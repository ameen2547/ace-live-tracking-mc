// node apply.js <published-system folder>: the "ส่งข้อมูล USER" menu opens TikTok User Management already signed in.
// Works on live v166 or later, before or after tiktok-sso/apply.js. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-27-tiktokopen', out = {};
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8'), part = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n');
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
if (read('Features.js').includes('function getTikTokTicket(')) throw new Error('already applied');
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];

change('Features.js', [['\n// shortcuts\n', part('server.js') + '\n\n// shortcuts\n']]);
change('Index.html', [
  ['id="navBtnSendUser"', 'id="navBtnSendUser"'], // the menu item the block listens to
  ['    <script id="ace-work-sso-js">\n', part('block.html') + '    <script id="ace-work-sso-js">\n'],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)]
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-27', items: ['เมนู ส่งข้อมูล USER เปิด TikTok User Management โดยไม่ต้องใส่รหัสซ้ำ (เชื่อมบัญชีครั้งแรกครั้งเดียว)'] },\n"]
]);
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
