// Index.html is one 2 MB file because Apps Script serves it that way. This splits it into one file per code block for editing and puts it back.
//   node web-parts/parts.js split <Index.html> <folder>   -> 001-html.html, 002-aceFastCache.html, ... + order.json
//   node web-parts/parts.js build <folder> <Index.html>   -> the same file, byte for byte when nothing was edited
const fs = require('fs'), path = require('path');
const [, , cmd, from, to] = process.argv;
const BIG = 1500; // smaller blocks stay with the HTML around them

function split(html) {
  const parts = [], block = /<(script|style)\b([^>]*)>[\s\S]*?<\/\1>/g; let last = 0, m;
  const add = (name, text) => { if (text) parts.push({ name, text }); };
  while ((m = block.exec(html))) {
    if (m[0].length < BIG) continue;
    add('html', html.slice(last, m.index));
    const id = (m[2].match(/\bid=["']([^"']+)["']/) || [])[1], note = (m[0].match(/\/\*+\s*([^*\n]{4,60})/) || [])[1];
    add(id || m[1] + (note ? '-' + note.trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 40) : ''), m[0]);
    last = block.lastIndex;
  }
  add('html', html.slice(last));
  return parts;
}
const build = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'order.json'), 'utf8')).map((f) => fs.readFileSync(path.join(dir, f), 'latin1')).join('');

if (cmd === 'split' && from && to) {
  if (fs.existsSync(to) && fs.readdirSync(to).some((f) => !/^(\d{3}-.*\.html|order\.json)$/.test(f))) throw new Error(to + ' holds other files; choose an empty folder');
  fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true });
  const html = fs.readFileSync(from, 'latin1'); // latin1 keeps every byte
  const order = split(html).map((p, i) => { const f = String(i + 1).padStart(3, '0') + '-' + p.name.replace(/[^\w-]/g, '') + '.html'; fs.writeFileSync(path.join(to, f), p.text, 'latin1'); return f; });
  fs.writeFileSync(path.join(to, 'order.json'), JSON.stringify(order, null, 1) + '\n');
  if (build(to) !== html) throw new Error('round trip failed');
  console.log(order.length + ' files');
} else if (cmd === 'build' && from && to) {
  fs.writeFileSync(to, build(from), 'latin1'); console.log('built ' + to);
} else { console.error('usage: parts.js split <Index.html> <folder> | build <folder> <Index.html>'); process.exit(2); }
