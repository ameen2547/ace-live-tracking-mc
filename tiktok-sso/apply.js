// node apply.js <published-system folder>: accept sign-ins from ACE Content TikTok Management System, on top of live v166 or later (made for v174).
// Also carries a sign-in ticket from a computer browser into the desktop app (1.4.0 or later). Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-27-tiktoksso', out = {};
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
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
if (read('Features.js').includes('function holdWorkTicket(')) throw new Error('already applied');

change('Features.js', [
  [' * Without ACE_SSO_SECRET this is off and the normal login is unchanged.\n */',
   ' * Without ACE_SSO_SECRET this is off and the normal login is unchanged.\n * ACE Content TikTok Management System opens this app the same way (iss "tiktok", people are "T:<username>").\n */'],
  ["data.v !== 1 || data.iss !== 'work' || data.aud !== ACE_SSO_SELF_ || !/^[AE]:.{1,200}$/.test(data.sub || '')",
   "data.v !== 1 || !aceSsoIssuer_(data.iss, data.sub) || data.aud !== ACE_SSO_SELF_"],
  ['/** Returns the ticket\'s payload, or null. A valid ticket is used up by this call. */',
   "/** Each system may only vouch for its own people: A:/E: from ACE WORK, T: from the TikTok system. */\nfunction aceSsoIssuer_(iss, sub) {\n  return (iss === 'work' && /^[AE]:.{1,200}$/.test(sub || '')) || (iss === 'tiktok' && /^T:.{1,200}$/.test(sub || ''));\n}\nfunction aceSsoFrom_(sub) { return String(sub).charAt(0) === 'T' ? 'ACE Content TikTok' : 'ACE WORK'; }\n\n/** Returns the ticket's payload, or null. A valid ticket is used up by this call. */"],
  ['/** SUPER_ADMIN here can only be opened from an administrator account in ACE WORK. */\nfunction aceSsoRoleAllowed_(subject, role) {\n  return !!role && (role !== \'SUPER_ADMIN\' || subject.charAt(0) === \'A\');\n}',
   "/** SUPER_ADMIN here can only be opened from an administrator account in ACE WORK, or a SUPER_ADMIN of the TikTok system. */\nfunction aceSsoRoleAllowed_(who, role) {\n  return !!role && (role !== 'SUPER_ADMIN' || who.sub.charAt(0) === 'A' || (who.sub.charAt(0) === 'T' && who.adm === 1));\n}\n\n" +
   "/**\n * Public: a computer browser cannot open this app, so the page swaps its ticket for a short code that fits in the\n * desktop app's link. The ticket itself is not used up here: it still works once and still ends after 2 minutes.\n */\nfunction holdWorkTicket(ticket) {\n  try {\n    if (!aceSsoSignedWith_(ticket, aceSsoSecret_())) return { success: false };\n    var code = Utilities.getUuid().replace(/-/g, '');\n    CacheService.getScriptCache().put('ACE_SSO_APP_' + code, String(ticket), 180);\n    return { success: true, code: code };\n  } catch (err) {\n    console.error('Work SSO hold: ' + err);\n    return { success: false };\n  }\n}\n/** The ticket behind a code from holdWorkTicket (used up by this call); anything else is returned as it is. */\nfunction aceSsoTicketOf_(ticket) {\n  if (!/^[a-f0-9]{32}$/i.test(String(ticket || ''))) return ticket;\n  var cache = CacheService.getScriptCache(), key = 'ACE_SSO_APP_' + ticket, held = cache.get(key);\n  cache.remove(key);\n  return held;\n}"],
  ['  appPlatform_ = normalizePlatform_(platform);\n  try {\n    if (!aceSsoSignedWith_(ticket, aceSsoSecret_())) return { success: false, setup: true, message: \'ACE Live Tracking ยังไม่มีรหัสเชื่อมที่ตรงกับ ACE WORK',
   "  appPlatform_ = normalizePlatform_(platform);\n  try {\n    var expired = { success: false, message: 'ลิงก์เข้าระบบหมดอายุหรือถูกใช้ไปแล้ว กรุณากดเปิดใหม่ หรือเข้าสู่ระบบตามปกติ' };\n    ticket = aceSsoTicketOf_(ticket);\n    if (!ticket) return expired;\n    if (!aceSsoSignedWith_(ticket, aceSsoSecret_())) return { success: false, setup: true, message: 'ACE Live Tracking ยังไม่มีรหัสเชื่อมที่ตรงกับระบบที่กดเปิดมา"],
  ["    if (!who) return { success: false, message: 'ลิงก์จาก ACE WORK หมดอายุหรือถูกใช้ไปแล้ว กรุณากดเปิดใหม่ หรือเข้าสู่ระบบตามปกติ' };\n", "    if (!who) return expired;\n    var from = aceSsoFrom_(who.sub);\n"],
  ["return { success: true, needLink: true, workName: String(who.name || ''), linkToken: aceSsoHold_('LINK', { sub: who.sub, name: who.name }) };",
   "return { success: true, needLink: true, from: from, workName: String(who.name || ''), linkToken: aceSsoHold_('LINK', { sub: who.sub, name: who.name, adm: who.adm }) };"],
  ["if (!aceSsoRoleAllowed_(who.sub, account.role)) return { success: false, message: 'บัญชีนี้เข้าจาก ACE WORK ไม่ได้", "if (!aceSsoRoleAllowed_(who, account.role)) return { success: false, message: 'บัญชีนี้เข้าจาก ' + from + ' ไม่ได้"],
  ["'เข้าจาก ACE WORK: ' + who.name", "'เข้าจาก ' + from + ': ' + who.name"],
  ["message: 'เข้าระบบจาก ACE WORK ไม่สำเร็จ กรุณาเข้าสู่ระบบตามปกติ'", "message: 'เข้าระบบต่อไม่สำเร็จ กรุณาเข้าสู่ระบบตามปกติ'"],
  ["message: 'หมดเวลาเชื่อมบัญชี กรุณาเปิดจาก ACE WORK ใหม่' };\n    if (!aceSsoRoleAllowed_(held.sub, user.role)) return { success: false, message: 'บัญชี SUPER_ADMIN เชื่อมได้กับบัญชีผู้ดูแลของ ACE WORK เท่านั้น' };",
   "message: 'หมดเวลาเชื่อมบัญชี กรุณากดเปิดจากระบบเดิมใหม่' };\n    var from = aceSsoFrom_(held.sub);\n    if (!aceSsoRoleAllowed_(held, user.role)) return { success: false, message: from === 'ACE WORK' ? 'บัญชี SUPER_ADMIN เชื่อมได้กับบัญชีผู้ดูแลของ ACE WORK เท่านั้น' : 'บัญชี SUPER_ADMIN เชื่อมได้กับบัญชี SUPER_ADMIN ของ ACE Content TikTok เท่านั้น' };"],
  ["'เชื่อมกับบัญชี ACE WORK: ' + held.name", "'เชื่อมกับบัญชี ' + from + ': ' + held.name"],
  ["message: 'เชื่อมบัญชีแล้ว ครั้งต่อไปเปิดจาก ACE WORK ได้เลย' };", "message: 'เชื่อมบัญชีแล้ว ครั้งต่อไปเปิดจาก ' + from + ' ได้เลย' };"]
]);

change('Index.html', [
  // desktop gate: with a ticket in the link, the hand-over below opens the app instead of the plain launch
  ["google.script.url.getLocation(function(l){if(l&&l.parameter&&l.parameter.web==='1')", "google.script.url.getLocation(function(l){if(l&&l.parameter&&l.parameter.sso)window.ACE_SSO_HANDOFF=true;if(l&&l.parameter&&l.parameter.web==='1')"],
  ["setTimeout(function(){try{if(window.ACE_DESKTOP_GATED)document.getElementById('aceGateOpen').click();}catch(e){}},1500);", "setTimeout(function(){try{if(window.ACE_DESKTOP_GATED&&!window.ACE_SSO_HANDOFF)document.getElementById('aceGateOpen').click();}catch(e){}},1500);"],
  // aceSso is not a page: it carries the code of a sign-in
  ["if (!p || !p.page || !/^[A-Za-z]{2,30}$/.test(p.page)) return;", "if (!p || !p.page || p.page === 'aceSso' || !/^[A-Za-z]{2,30}$/.test(p.page)) return;"],
  ["panel('เชื่อมกับ ACE WORK ครั้งแรก: ", "panel('เชื่อมกับ ' + res.from + ' ครั้งแรก: "],
  ["'\" กับบัญชี ACE WORK \"' + res.workName + '\" ไหม? ผู้ใช้บัญชี ACE WORK นี้", "'\" กับบัญชี ' + res.from + ' \"' + res.workName + '\" ไหม? ผู้ใช้บัญชี ' + res.from + ' นี้"],
  ["          var ticket = loc && loc.parameter && loc.parameter.sso;\n",
   "          var p = loc && loc.parameter || {}, ticket = p.sso;\n          /* Opened by the desktop app with the code of a ticket (see handOver). */\n          if (!ticket && p.page === 'aceSso' && /^[a-f0-9]{32}$/i.test(p.from || '')) ticket = p.from;\n"],
  ["          /* On a computer the desktop-app gate stays in charge: the ticket is only used once the gate is gone. */\n",
   "          /* On a computer the desktop-app gate stays in charge and the ticket goes on to the app. */\n          if (window.ACE_DESKTOP_GATED && p.web !== '1') { handOver(String(ticket)); return; }\n"],
  ["panel('กำลังเข้าสู่ระบบด้วยบัญชี ACE WORK...');", "panel('กำลังเข้าสู่ระบบด้วยบัญชีที่เชื่อมไว้...');"],
  ["        if (!window.google || !google.script || !google.script.url) return;\n        google.script.url.getLocation(function (loc) {\n",
   "        /* Computer browser: the app's link has room for a page name and 60 characters, so it gets a code in place of the ticket. */\n        function handOver(ticket) {\n          call('holdWorkTicket', [ticket], function (res) {\n            var open = el('aceGateOpen'), hint = el('aceGateHint');\n            if (!open) return;\n            if (res.success) {\n              open.href = 'acelive://open?page=aceSso&from=' + res.code;\n              setTimeout(function () { open.href = 'acelive://open'; }, 110000); /* the ticket has ended */\n            } else if (hint) hint.textContent = 'เข้าระบบต่อไม่สำเร็จ เปิดแอปแล้วเข้าสู่ระบบตามปกติได้';\n            open.click();\n          });\n        }\n        if (!window.google || !google.script || !google.script.url) return;\n        google.script.url.getLocation(function (loc) {\n"],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)]
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-27', items: ['เปิดจาก ACE Content TikTok Management System แล้วเข้าระบบได้เลย (เชื่อมบัญชีครั้งแรกครั้งเดียว)', 'บนคอมพิวเตอร์ การเปิดจากระบบอื่นพาเข้าแอปพร้อมเข้าสู่ระบบให้'] },\n"]
]);
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
