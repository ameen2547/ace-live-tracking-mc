// Usage: node shortcuts-patch.js <live Index.html> <output>
// Hands the old fixed shortcuts over to the settings block, then adds the block before the last </body>.
// Every target must match exactly once, otherwise nothing is written. Works with LF and CRLF text.
const fs = require('fs'), path = require('path');
const [, , src, out] = process.argv;
let s = fs.readFileSync(src, 'utf8');
function die(m) { console.error('NOT APPLIED: ' + m); process.exit(1); }
function rep(name, from, to) {
  const n = s.split(from).length - 1;
  if (n !== 1) die('"' + name + '" matched ' + n + ' times');
  s = s.replace(from, () => to);
}
if (s.includes('ace-shortcuts-js')) die('already installed');
rep('Ctrl+K', "if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === 'k' || k === 'K'))", "if (!window.aceKeys && (e.ctrlKey || e.metaKey) && !e.altKey && (k === 'k' || k === 'K'))");
rep('Ctrl+S', "if ((e.ctrlKey || e.metaKey) && (k === 's' || k === 'S') && onForm()", "if (!window.aceKeys && (e.ctrlKey || e.metaKey) && (k === 's' || k === 'S') && onForm()");
rep('/ and ?', "if (!isTyping(t) && !e.ctrlKey && !e.metaKey && !e.altKey) {", "if (!window.aceKeys && !isTyping(t) && !e.ctrlKey && !e.metaKey && !e.altKey) {");
rep('Alt+1..9', "if (!e.altKey || e.ctrlKey || e.metaKey) return;", "if (window.aceKeys || !e.altKey || e.ctrlKey || e.metaKey) return;");
rep('hint timer', "setInterval(function () { chip(); fab(); saveKey(); navBadges(); }, 1500);", "setInterval(function () { chip(); fab(); if (!window.aceKeys) { saveKey(); navBadges(); } }, 1500);");
const at = s.lastIndexOf('</body>'); if (at < 0) die('no </body>');
s = s.slice(0, at) + fs.readFileSync(path.join(__dirname, 'shortcuts-block.html'), 'utf8') + s.slice(at);
fs.writeFileSync(out, s);
console.log('OK: shortcuts settings applied');
