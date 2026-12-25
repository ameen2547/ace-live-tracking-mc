// node mobile-login/apply.js <Index.html>   Installs block.html and removes the older phone sign-in style of mobile-v3.
const fs = require('fs'), path = require('path');
const file = process.argv[2];
let s = fs.readFileSync(file, 'utf8');
const crlf = s.includes('\r\n');
if (crlf) s = s.replace(/\r\n/g, '\n');
const block = fs.readFileSync(path.join(__dirname, 'block.html'), 'utf8').trim() + '\n';
const old = /<script id="ace-mobile-login-js">[\s\S]*?<\/script>\n/;
if (old.test(s)) s = s.replace(old, () => block);
else {
  const from = s.indexOf('  /** Sign-in on phones: the form fits the first screen');
  const call = '\n  loginCss();\n', end = s.indexOf(call, from);
  if (from < 0 || end < 0 || end - from > 6000) throw new Error('mobile-v3 sign-in style not found');
  s = s.slice(0, from) + s.slice(end + call.length).replace(/^\n+/, '');
  const at = s.lastIndexOf('</body>');
  s = s.slice(0, at) + block + s.slice(at);
}
fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s);
