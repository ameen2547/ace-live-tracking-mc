// Usage: node merged-pages-patch.js <Index.html that already has nav-fix> <output>
// Merges 10 menu entries into 3 (MC schedule, KPI, reports). Writes nothing unless every target matches once.
const fs = require('fs'), path = require('path');
const [, , src, out] = process.argv;
let s = fs.readFileSync(src, 'utf8');
function die(m) { console.error('NOT APPLIED: ' + m); process.exit(1); }
function rep(name, from, to) {
  const n = s.split(from).length - 1;
  if (n !== 1) die('"' + name + '" matched ' + n + ' times');
  s = s.replace(from, () => to);
}
if (!s.includes('function acePageEl_(')) die('run nav-fix-patch.js first');
if (s.includes('ace-merged-pages-js')) die('already merged');
const HID = "!b.classList.contains('hidden')", SHOWN = HID + " && !b.classList.contains('ace-merged-nav')";
rep('group count', "n.textContent = mine.filter(function (b) { return " + HID + "; }).length;", "n.textContent = mine.filter(function (b) { return " + SHOWN + "; }).length;");
rep('group heading', 'visible=items.some(item=>!item.classList.contains("hidden"));', 'visible=items.some(item=>!item.classList.contains("hidden")&&!item.classList.contains("ace-merged-nav"));');
rep('phone menu', 'if(item.classList.contains("hidden"))return;const clone=item.cloneNode(!0);', 'if(item.classList.contains("hidden")||item.classList.contains("ace-merged-nav"))return;const clone=item.cloneNode(!0);');
// The bonus page opens on its bonus tab; the schedule now has its own tab next to it.
rep('bonus start tab', 'BonusModule.init("schedule")', 'BonusModule.init("mc")');
const nb = s.indexOf('id="navBtnBonus"'), ne = s.indexOf('</button>', nb), nav = s.slice(nb, ne);
if (nb < 0 || !nav.includes('<span>ตารางงาน MC</span>')) die('"bonus menu name"');
s = s.slice(0, nb) + nav.replace('<span>ตารางงาน MC</span>', '<span>โบนัส MC / VJ</span>') + s.slice(ne);
// To-do count of a merged page sits on the menu entry that stands for it.
rep('todo badge', "      setBadge(document.getElementById(TABS[k]), Number(tabs[k]) || 0);", "      setBadge(window.aceMergedButton && window.aceMergedButton(k) || document.getElementById(TABS[k]), Number(tabs[k]) || 0);");
rep('todo count', "  function mergeNotifications() {", "  window.aceTodoCount = function (k) { return Number(last && last.tabs && last.tabs[k]) || 0; };\n  function mergeNotifications() {");
rep('share label', "    var b = document.querySelector('[onclick=\"switchNavPage(\\'' + id + '\\')\"]');", "    var merged = window.aceMergedLabel && window.aceMergedLabel(id); if (merged) return merged;\n    var b = document.querySelector('[onclick=\"switchNavPage(\\'' + id + '\\')\"]');");
rep('quick search label', "          out.push({ type: 'menu', label: label,", "          label = window.aceMergedLabel && window.aceMergedLabel(m[1]) || label;\n          out.push({ type: 'menu', label: label,");
const at = s.lastIndexOf('</body>'); if (at < 0) die('no </body>');
s = s.slice(0, at) + fs.readFileSync(path.join(__dirname, 'merged-pages-block.html'), 'utf8') + s.slice(at);
fs.writeFileSync(out, s);
console.log('OK: 3 merged pages applied');
