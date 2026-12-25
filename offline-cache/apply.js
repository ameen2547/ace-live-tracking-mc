// node apply.js <published-system folder> [build name]: puts the offline copy and the header picture on top of the live files (v157 or later). Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = process.argv[3] || '2026-12-25-offline159';
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
const block = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n').trimEnd();
const once = (s, a, b) => { const n = s.split(a).length - 1; if (n !== 1) throw new Error('anchor found ' + n + ' times: ' + a.slice(0, 90)); return s.split(a).join(b); };
const OLD = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1];
const out = {};
const change = (f, fn) => { const raw = read(f), crlf = raw.includes('\r\n'), next = fn(raw.replace(/\r\n/g, '\n')); out[f] = crlf ? next.replace(/\n/g, '\r\n') : next; };

change('Index.html', (s) => {
  if (s.includes('ace-offline-js')) throw new Error('already applied');
  // 1. data layer
  const from = s.indexOf('<script id="aceFastCache">'), to = s.indexOf('</script>', from) + 9;
  if (from < 0 || !s.slice(from, to).includes("LS_KEY = 'ace_fast_cache_v1'")) throw new Error('aceFastCache block not found');
  s = s.slice(0, from) + block('cache-block.html') + s.slice(to);
  // 2. files are made from server answers only
  s = once(s, 'serverRun().withSuccessHandler(resolve).withFailureHandler(reject).getSummaryData(sheetName)', 'aceFastCache.fresh();serverRun().withSuccessHandler(resolve).withFailureHandler(reject).getSummaryData(sheetName)');
  s = once(s, 'serverRun().withSuccessHandler(function(res){if(restoreButton(),!res||!res.success)return showToast("โหลดข้อมูลรายวันไม่สำเร็จ: ', 'aceFastCache.fresh();serverRun().withSuccessHandler(function(res){if(restoreButton(),!res||!res.success)return showToast("โหลดข้อมูลรายวันไม่สำเร็จ: ');
  s = once(s, "  featCall('getSummaryData', [month], done,", "  aceFastCache.fresh();\n  featCall('getSummaryData', [month], done,");
  // 3. phones and browsers also open from the startup copy (was the desktop app only)
  s = once(s, 'return !!(bridge || window.__TAURI__ ||', 'return !!(window.indexedDB || bridge || window.__TAURI__ ||');
  // 4. scores saved without a connection: before sending, make sure nobody changed the same cells meanwhile
  s = once(s, 'l.push({ id: Date.now().toString(36), at: Date.now(), p: payload, tries: 0 });',
    "var seen = aceFastCache.peek('getDailyEntryVJs', [payload.teamName, payload.date, payload.targetSheetName]), base = seen && seen.vjs ? {} : null;\n" +
    "        if (base) seen.vjs.forEach(function (v) { base[v.row] = v.value == null ? '' : v.value; });\n" +
    '        l.push({ id: Date.now().toString(36), at: Date.now(), p: payload, tries: 0, base: base });');
  s = once(s, '{ delete x.err; x.tries = 0; }', '{ delete x.err; delete x.base; x.tries = 0; }');
  s = once(s, 'OB.sending = true; obBadge();\n        realRun({ status: false }).withSuccessHandler(function (res) {',
    'OB.sending = true; obBadge();\n        if (item.base) return void obCheck(item);\n        realRun({ status: false }).withSuccessHandler(function (res) {');
  s = once(s, '      function flush() {\n        var l = obList();', block('outbox-check.js') + '\n      function flush() {\n        var l = obList();');
  // 5. profile picture on the account button (computer and phone)
  s = once(s, '  window.aceWorkDialog = dialog;', block('my-picture.js') + '\n  window.aceWorkDialog = dialog;');
  s = once(s, "put($('adAvatar'), '<span>' + esc((Array.from(name)[0] || '?').toUpperCase()) + '</span>", "put($('adAvatar'), '<span>' + esc((Array.from(name)[0] || '?').toUpperCase()) + (window.aceMyPicture ? window.aceMyPicture() : '') + '</span>");
  s = once(s, "    $('amAvatar').setAttribute('aria-label', t('acc'));", "    var pic = window.aceMyPicture ? window.aceMyPicture() : '', av = $('amAvatar');\n    if (av._pic !== pic) { av._pic = pic; while (av.childNodes.length > 1) av.lastChild.remove(); av.insertAdjacentHTML('beforeend', pic); }\n    $('amAvatar').setAttribute('aria-label', t('acc'));");
  s = once(s, "'<div class=\"am-user\"><div class=\"av\">' + esc($('amAvatar').firstChild.textContent) + '</div>", "'<div class=\"am-user\"><div class=\"av\">' + esc($('amAvatar').firstChild.textContent) + (window.aceMyPicture ? window.aceMyPicture() : '') + '</div>");
  s = once(s, "r('#adAvatar > span', 'flex:none;", "r('#adAvatar > span', 'position:relative;overflow:hidden;flex:none;");
  s = once(s, "r('#amAvatar', 'display:block;grid-area", "r('#amAvatar', 'display:block;position:relative;overflow:hidden;grid-area");
  s = once(s, "r('#amAcc .av', 'flex:none;", "r('#amAcc .av', 'position:relative;overflow:hidden;flex:none;");
  // 6. visible part and build numbers
  const end = s.lastIndexOf('</body>'); if (end < 0) throw new Error('</body> not found');
  s = s.slice(0, end) + block('ui-block.html') + '\n' + s.slice(end);
  if (!new RegExp("ACE_APP_BUILD\\s*=\\s*[\"']" + OLD + "[\"']").test(s)) throw new Error('live build is not ' + OLD);
  s = s.replace(new RegExp("(ACE_APP_BUILD\\s*=\\s*[\"'])" + OLD + "([\"'])"), '$1' + BUILD + '$2');
  const no = s.match(/ACE_WEB_DEPLOY = (\d+)/); if (!no) throw new Error('ACE_WEB_DEPLOY not found');
  return once(s, no[0], 'ACE_WEB_DEPLOY = ' + (Number(no[1]) + 1));
});
change('AppUpdate.js', (s) => once(once(s, "APP_BUILD_ = '" + OLD + "'", "APP_BUILD_ = '" + BUILD + "'"), 'var APP_CHANGELOG_ = [\n',
  "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-25', items: ['เก็บข้อมูลไว้ในเครื่อง: หน้าที่เคยเปิดขึ้นทันทีแล้วอัปเดตตามหลัง และดูได้ตอนเน็ตหลุด', 'เน็ตหลุดก็เปิดทีมที่เคยเปิดไว้เพื่อกรอกยอดได้ และตรวจยอดซ้อนก่อนส่ง', 'รูปโปรไฟล์ขึ้นที่ปุ่มบัญชี'] },\n"));
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('changed: ' + Object.keys(out).join(', '));
