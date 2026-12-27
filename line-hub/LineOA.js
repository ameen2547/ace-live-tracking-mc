/**
 * LINE Official Account webhook: link staff accounts and alert groups by chat.
 *
 * Setup (owner, once):
 *   1. Script Properties: LINE_CHANNEL_ACCESS_TOKEN (already used for push alerts).
 *   2. In the app: บัญชีของฉัน > LINE OA (SUPER_ADMIN) shows the webhook URL. Paste it in
 *      LINE Developers Console > Messaging API > Webhook URL, turn "Use webhook" on.
 *      The URL carries a secret key (Script Property LINE_WEBHOOK_KEY, made on first view)
 *      because Apps Script cannot read LINE's X-Line-Signature header.
 *
 * Chat commands to the OA:
 *   - "ผูก 123456" (code from บัญชีของฉัน) links the sender's LINE user to that app account.
 *     MC accounts are also added to the MC score reminder (MCT_REMIND.lineIds).
 *   - "ยกเลิกผูก" unlinks.
 *   - In a group: "ใช้กลุ่มนี้" by a linked SUPER_ADMIN adds the group to LINE_TO (alert recipients);
 *     "เลิกใช้กลุ่มนี้" removes it. "groupid" replies with the group ID.
 */

var LOA_LINKS_ = 'LINEOA_LINKS'; // JSON { username: { id, name, role, at } }

function doPost(e) {
  try {
    var props = PropertiesService.getScriptProperties();
    var key = props.getProperty('LINE_WEBHOOK_KEY');
    if (!key || !e || !e.parameter || e.parameter.k !== key) return loaOut_();
    var body = JSON.parse((e.postData && e.postData.contents) || '{}');
    (body.events || []).forEach(function (ev) {
      try { loaLogEvent_(ev); } catch (err) {}
      try { loaHandleEvent_(ev); } catch (err) { console.error('LINE OA event: ' + err); }
    });
  } catch (err) {
    console.error('LINE OA doPost: ' + err);
  }
  return loaOut_();
}

function loaOut_() {
  return ContentService.createTextOutput('OK').setMimeType(ContentService.MimeType.TEXT);
}

function loaHandleEvent_(ev) {
  var src = ev.source || {};
  var userId = String(src.userId || '');
  var groupId = String(src.groupId || src.roomId || '');
  if (ev.type === 'join' && groupId) {
    return loaReply_(ev.replyToken, 'สวัสดีค่ะ ACE LIVE เข้ากลุ่มแล้ว\nให้ SUPER ADMIN ที่ผูกบัญชีแล้วพิมพ์ "ใช้กลุ่มนี้" เพื่อรับแจ้งเตือนของระบบในกลุ่มนี้');
  }
  if (ev.type === 'follow') {
    return loaReply_(ev.replyToken, 'สวัสดีค่ะ ผูกบัญชี ACE LIVE ได้โดยเปิดระบบ > บัญชีของฉัน > กดสร้างรหัส แล้วพิมพ์ "ผูก รหัส" ในแชทนี้');
  }
  if (ev.type !== 'message' || !ev.message || ev.message.type !== 'text') return;
  var text = String(ev.message.text || '').trim();
  var m;
  var extra = loaExtraCommand_(ev, text, userId, groupId);
  if (extra) return extra === true ? undefined : loaReply_(ev.replyToken, extra);

  if ((m = text.match(/^(?:ผูก|link)\s*(\d{6})$/i))) {
    if (!/^U[0-9a-f]{32}$/.test(userId)) return loaReply_(ev.replyToken, 'อ่าน LINE ID ไม่ได้ กรุณาพิมพ์ในแชทส่วนตัวกับ OA');
    var cache = CacheService.getScriptCache();
    var raw = cache.get('loa_code_' + m[1]);
    if (!raw) return loaReply_(ev.replyToken, 'รหัสไม่ถูกต้องหรือหมดอายุ (ใช้ได้ 10 นาที) กรุณาสร้างรหัสใหม่');
    cache.remove('loa_code_' + m[1]);
    var u = JSON.parse(raw);
    loaSaveLink_(u, userId);
    return loaReply_(ev.replyToken, '✅ ผูกบัญชีสำเร็จ: ' + u.name + ' (' + u.role + ')\nจากนี้จะได้รับแจ้งเตือนส่วนตัวผ่าน LINE นี้');
  }

  if (/^(?:ยกเลิกผูก|unlink)$/i.test(text)) {
    var n = loaRemoveByLineId_(userId);
    return loaReply_(ev.replyToken, n ? 'ยกเลิกการผูกบัญชีแล้ว' : 'LINE นี้ยังไม่ได้ผูกบัญชี');
  }

  if (groupId && /^groupid$/i.test(text)) return loaReply_(ev.replyToken, 'Group ID: ' + groupId);

  if (groupId && /^(เลิก)?ใช้กลุ่มนี้$/.test(text)) {
    var who = loaUserByLineId_(userId);
    if (!who || String(who.role).toUpperCase() !== 'SUPER_ADMIN')
      return loaReply_(ev.replyToken, 'คำสั่งนี้ใช้ได้เฉพาะ SUPER ADMIN ที่ผูกบัญชีแล้ว');
    var remove = text.indexOf('เลิก') === 0;
    var lock = LockService.getScriptLock();
    lock.waitLock(5000);
    try {
      var props = PropertiesService.getScriptProperties();
      var to = String(props.getProperty('LINE_TO') || '').split(/[\s,;]+/).filter(Boolean)
        .filter(function (x) { return x !== groupId; });
      if (!remove) to.push(groupId);
      props.setProperty('LINE_TO', to.join(','));
      if (!remove && props.getProperty('LINE_ENABLED') === null) props.setProperty('LINE_ENABLED', 'true');
    } finally { lock.releaseLock(); }
    loaLog_(who.username, (remove ? 'remove' : 'add') + ' alert group ' + groupId);
    return loaReply_(ev.replyToken, remove ? 'กลุ่มนี้จะไม่ได้รับแจ้งเตือนของระบบแล้ว' : '✅ กลุ่มนี้จะได้รับแจ้งเตือนและสรุปของระบบ');
  }

  if (!groupId && /^(?:ช่วย|help|\?)$/i.test(text)) {
    return loaReply_(ev.replyToken, 'คำสั่ง:\n• ผูก 123456 — ผูกบัญชี (รหัสจากหน้า บัญชีของฉัน)\n• ยกเลิกผูก\n• สถานะ — ดูบัญชีที่ผูกไว้\n• ปิดแจ้งเตือน / เปิดแจ้งเตือน\nในกลุ่ม: ใช้กลุ่มนี้ / เลิกใช้กลุ่มนี้ (SUPER ADMIN)');
  }
}

function loaReply_(replyToken, text) {
  var token = String(PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ACCESS_TOKEN') || '').trim();
  if (!token || !replyToken) return;
  loaLogMsg_('OUT', loaCurrentUser_, 'reply', text, true);
  UrlFetchApp.fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ replyToken: replyToken, messages: [{ type: 'text', text: String(text).slice(0, 4900) }] }),
    muteHttpExceptions: true
  });
}

function loaLinks_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(LOA_LINKS_) || '{}') || {}; }
  catch (e) { return {}; }
}

function loaUserByLineId_(lineId) {
  var links = loaLinks_();
  for (var k in links) if (links[k] && links[k].id === lineId) return { username: k, name: links[k].name, role: links[k].role };
  return null;
}

function loaSetMcReminderId_(name, lineId) {
  var props = PropertiesService.getScriptProperties();
  var r;
  try { r = JSON.parse(props.getProperty('MCT_REMIND') || '{}') || {}; } catch (e) { r = {}; }
  r.lineIds = r.lineIds || {};
  if (lineId) r.lineIds[String(name).trim().substring(0, 100)] = lineId;
  else delete r.lineIds[String(name).trim().substring(0, 100)];
  props.setProperty('MCT_REMIND', JSON.stringify(r));
}

function loaSaveLink_(u, lineId) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var links = loaLinks_();
    for (var k in links) if (links[k] && links[k].id === lineId && k !== u.username) delete links[k];
    links[u.username] = { id: lineId, name: u.name, role: u.role, at: new Date().toISOString() };
    PropertiesService.getScriptProperties().setProperty(LOA_LINKS_, JSON.stringify(links));
    if (String(u.role).toUpperCase() === 'ADMIN' && u.name) loaSetMcReminderId_(u.name, lineId);
  } finally { lock.releaseLock(); }
  loaLog_(u.username, 'linked LINE');
}

function loaRemoveUser_(username) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var links = loaLinks_(), x = links[username];
    if (!x) return 0;
    delete links[username];
    PropertiesService.getScriptProperties().setProperty(LOA_LINKS_, JSON.stringify(links));
    if (x.name) loaSetMcReminderId_(x.name, '');
  } finally { lock.releaseLock(); }
  loaLog_(username, 'unlinked LINE');
  return 1;
}

function loaRemoveByLineId_(lineId) {
  var u = loaUserByLineId_(lineId);
  return u ? loaRemoveUser_(u.username) : 0;
}

function loaLog_(username, action) {
  try { if (typeof logSystemData_ === 'function') logSystemData_('LINE_OA', username, 'LINE', action, 'SUCCESS'); } catch (e) {}
}

/** Personal push to a linked app user (used by other modules). Returns true when sent. */
function loaPushToUser_(username, text) {
  var x = loaLinks_()[username];
  if (!x || !x.id || typeof mctLinePush_ !== 'function') return false;
  if (loaPrefs_(username).mute) { loaLogMsg_('OUT', username, 'muted', text, false); return false; }
  var ok = mctLinePush_(x.id, text);
  loaLogMsg_('OUT', username, 'push', text, ok);
  return ok;
}

// ---------- Web app API (session token is the last argument) ----------

function getLineOaStatus(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var props = PropertiesService.getScriptProperties();
    var link = loaLinks_()[me.username] || null;
    var out = {
      success: true,
      linked: !!link,
      linkedAt: link ? link.at : '',
      tokenSet: !!props.getProperty('LINE_CHANNEL_ACCESS_TOKEN')
    };
    if (String(me.role).toUpperCase() === 'SUPER_ADMIN') {
      var key = props.getProperty('LINE_WEBHOOK_KEY');
      if (!key) {
        key = Utilities.getUuid().replace(/-/g, '');
        props.setProperty('LINE_WEBHOOK_KEY', key);
      }
      var url = ScriptApp.getService().getUrl() || '';
      out.webhookUrl = url ? url + '?k=' + key : '';
      var links = loaLinks_();
      out.links = Object.keys(links).map(function (k) {
        return { username: k, name: links[k].name, role: links[k].role, at: links[k].at };
      });
      out.groups = String(props.getProperty('LINE_TO') || '').split(/[\s,;]+/).filter(function (x) { return /^[CR]/.test(x); }).length;
    }
    return out;
  });
}

function createLineLinkCode(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var role = String(me.role).toUpperCase();
    if (role === 'VJ') throw new Error('ไม่มีสิทธิ์ใช้งานส่วนนี้');
    var cache = CacheService.getScriptCache(), code;
    for (var i = 0; i < 5; i++) {
      code = String(100000 + Math.floor(Math.random() * 900000));
      if (!cache.get('loa_code_' + code)) break;
    }
    cache.put('loa_code_' + code, JSON.stringify({ username: me.username, name: me.name || me.username, role: role }), 600);
    return { success: true, code: code, expiresIn: 600 };
  });
}

function unlinkLine(username, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var target = username ? String(username) : me.username;
    if (target !== me.username && String(me.role).toUpperCase() !== 'SUPER_ADMIN') throw new Error('ไม่มีสิทธิ์ใช้งานส่วนนี้');
    return { success: true, removed: loaRemoveUser_(target), message: 'ยกเลิกการผูก LINE แล้ว' };
  });
}

function resetLineWebhookKey(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    PropertiesService.getScriptProperties().deleteProperty('LINE_WEBHOOK_KEY');
    return { success: true, message: 'สร้าง URL ใหม่แล้ว ต้องไปใส่ใน LINE Developers Console อีกครั้ง' };
  });
}

// =====================================================================
// Per-user LINE OA: message log, personal settings, admin summary (2026-12-20)
// Sheet LINE_OA_Log: เวลา | ทิศทาง | username | ชื่อ | สิทธิ์ | ประเภท | ข้อความ | สำเร็จ
// Script Property LINEOA_PREFS: { username: { mute: bool } }
// =====================================================================

var LOA_LOG_SHEET_ = 'LINE_OA_Log';
var LOA_PREFS_ = 'LINEOA_PREFS';
var loaCurrentUser_ = ''; // username of the sender of the event being handled (for reply logs)

function loaPrefsAll_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(LOA_PREFS_) || '{}') || {}; }
  catch (e) { return {}; }
}

function loaPrefs_(username) {
  var p = loaPrefsAll_()[username] || {};
  return { mute: !!p.mute, off: Array.isArray(p.off) ? p.off.slice(0, 30) : [] };
}

function loaSetPrefs_(username, prefs) {
  var lock = LockService.getScriptLock();
  lock.waitLock(5000);
  try {
    var all = loaPrefsAll_();
    var old = all[username] || {};
    all[username] = {
      mute: prefs && prefs.mute !== undefined ? !!prefs.mute : !!old.mute,
      off: prefs && Array.isArray(prefs.off)
        ? prefs.off.filter(function (k) { return LOA_KINDS_[k]; })
        : (Array.isArray(old.off) ? old.off : [])
    };
    PropertiesService.getScriptProperties().setProperty(LOA_PREFS_, JSON.stringify(all));
  } finally { lock.releaseLock(); }
  loaLog_(username, 'LINE prefs ' + JSON.stringify(loaPrefs_(username)));
}

function loaLogSheet_() {
  var ss = openAppSpreadsheet_();
  var sh = ss.getSheetByName(LOA_LOG_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(LOA_LOG_SHEET_);
    sh.appendRow(['เวลา', 'ทิศทาง', 'username', 'ชื่อ', 'สิทธิ์', 'ประเภท', 'ข้อความ', 'สำเร็จ']);
    sh.setFrozenRows(1);
  }
  return sh;
}

function loaSafe_(v) {
  var s = String(v == null ? '' : v).slice(0, 500);
  if (typeof sheetText_ === 'function') return sheetText_(s);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/** dir: IN / OUT. Never throws. */
function loaLogMsg_(dir, username, kind, text, ok) {
  try {
    var x = username ? (loaLinks_()[username] || {}) : {};
    loaLogSheet_().appendRow([new Date(), dir, loaSafe_(username || ''), loaSafe_(x.name || ''), loaSafe_(x.role || ''),
      loaSafe_(kind), loaSafe_(text), ok === false ? 'N' : 'Y']);
  } catch (e) { console.error('LINE OA log: ' + e); }
}

function loaLogEvent_(ev) {
  var src = ev.source || {};
  var who = src.userId ? loaUserByLineId_(String(src.userId)) : null;
  loaCurrentUser_ = who ? who.username : '';
  var where = src.groupId || src.roomId ? 'group' : 'chat';
  var text = ev.type === 'message' && ev.message
    ? (ev.message.type === 'text' ? String(ev.message.text || '') : '[' + ev.message.type + ']')
    : '[' + ev.type + ']';
  // Never store link codes in the log.
  text = text.replace(/^((?:ผูก|link)\s*)\d{6}$/i, '$1******');
  loaLogMsg_('IN', loaCurrentUser_, where + ':' + ev.type, text, true);
}

/** Extra chat commands. Returns reply text, true (handled, no reply) or '' (not handled). */
function loaExtraCommand_(ev, text, userId, groupId) {
  if (groupId) return '';
  var who = loaUserByLineId_(userId);
  if (/^(?:สถานะ|status|me)$/i.test(text)) {
    if (!who) return 'LINE นี้ยังไม่ได้ผูกบัญชี ACE LIVE\nเปิดระบบ > บัญชีของฉัน > สร้างรหัส แล้วพิมพ์ "ผูก รหัส"';
    var link = loaLinks_()[who.username] || {};
    return '👤 ' + who.name + ' (' + who.role + ')\nผูกเมื่อ ' + String(link.at || '').slice(0, 10) +
      '\nแจ้งเตือนส่วนตัว: ' + (loaPrefs_(who.username).mute ? 'ปิดอยู่' : 'เปิดอยู่');
  }
  if (/^(?:ยังไม่กรอก|คืนนี้|pending)$/i.test(text)) return loaPendingText_(who);
  if (/^(?:เมนู|menu)$/i.test(text)) return 'คำสั่ง ACE LIVE:\n• สถานะ\n• ยังไม่กรอก — ทีมที่ยังไม่กรอกคะแนนคืนนี้\n• ปิดแจ้งเตือน / เปิดแจ้งเตือน\n• ยกเลิกผูก';
  var m = text.match(/^(ปิด|เปิด)แจ้งเตือน$/) || text.match(/^(mute|unmute)$/i);
  if (m) {
    if (!who) return 'LINE นี้ยังไม่ได้ผูกบัญชี';
    var mute = m[1] === 'ปิด' || m[1].toLowerCase() === 'mute';
    loaSetPrefs_(who.username, { mute: mute });
    return mute ? '🔕 ปิดแจ้งเตือนส่วนตัวแล้ว (พิมพ์ "เปิดแจ้งเตือน" เพื่อเปิดอีกครั้ง)' : '🔔 เปิดแจ้งเตือนส่วนตัวแล้ว';
  }
  return '';
}

// ---------- Web app API ----------

function setLineOaPrefs(prefs, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    loaSetPrefs_(me.username, prefs || {});
    return { success: true, prefs: loaPrefs_(me.username), message: 'บันทึกแล้ว' };
  });
}

function getMyLineOaPrefs(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    return { success: true, prefs: loaPrefs_(me.username) };
  });
}

/** SUPER_ADMIN: everything about LINE OA per user. days = 1..90 */
function getLineOaAdminSummary(days, sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    days = Math.max(1, Math.min(90, Number(days) || 30));
    var props = PropertiesService.getScriptProperties();
    var links = loaLinks_(), prefs = loaPrefsAll_();
    var since = new Date(Date.now() - days * 864e5);
    var tz = typeof FEAT_TZ_ !== 'undefined' ? FEAT_TZ_ : 'Asia/Bangkok';

    var users = [];
    try { users = featReadUsers_(featUsersSheet_()); } catch (e) {}
    var per = {};
    function row(u) {
      if (!per[u]) per[u] = { inN: 0, outN: 0, failN: 0, mutedN: 0, lastIn: '', lastOut: '' };
      return per[u];
    }

    var daily = {}, recent = [], totals = { inN: 0, outN: 0, failN: 0, unknownIn: 0 };
    for (var d = days - 1; d >= 0; d--) daily[Utilities.formatDate(new Date(Date.now() - d * 864e5), tz, 'yyyy-MM-dd')] = { inN: 0, outN: 0 };
    var sh = openAppSpreadsheet_().getSheetByName(LOA_LOG_SHEET_);
    if (sh && sh.getLastRow() > 1) {
      var n = Math.min(sh.getLastRow() - 1, 8000);
      var vals = sh.getRange(sh.getLastRow() - n + 1, 1, n, 8).getValues();
      for (var i = 0; i < vals.length; i++) {
        var r = vals[i], t = r[0] instanceof Date ? r[0] : new Date(r[0]);
        if (!(t >= since)) continue;
        var u = String(r[2] || ''), dir = String(r[1]), kind = String(r[5]), ok = String(r[7]) !== 'N';
        var iso = t.toISOString(), key = Utilities.formatDate(t, tz, 'yyyy-MM-dd');
        if (dir === 'IN') {
          totals.inN++; if (daily[key]) daily[key].inN++;
          if (u) { row(u).inN++; row(u).lastIn = iso; } else totals.unknownIn++;
        } else {
          if (kind === 'muted') { if (u) row(u).mutedN++; continue; }
          totals.outN++; if (daily[key]) daily[key].outN++;
          if (!ok) totals.failN++;
          if (u) { var p = row(u); p.outN++; if (!ok) p.failN++; p.lastOut = iso; }
        }
      }
      recent = vals.slice(-150).reverse().map(function (r) {
        return { at: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), dir: r[1], username: r[2], name: r[3], role: r[4], kind: r[5], text: String(r[6]).slice(0, 200), ok: String(r[7]) !== 'N' };
      });
    }

    var seen = {};
    var list = users.filter(function (u) { return String(u.role).toUpperCase() !== 'VJ'; }).map(function (u) {
      seen[u.username] = 1;
      var l = links[u.username], s = per[u.username] || row(u.username);
      return { username: u.username, name: u.name || u.username, role: u.roleLabel || u.role, disabled: u.disabled,
        linked: !!l, linkedAt: l ? l.at : '', mute: !!(prefs[u.username] && prefs[u.username].mute),
        inN: s.inN, outN: s.outN, failN: s.failN, mutedN: s.mutedN, lastIn: s.lastIn, lastOut: s.lastOut };
    });
    Object.keys(links).forEach(function (k) {
      if (seen[k]) return;
      var s = per[k] || row(k);
      list.push({ username: k, name: links[k].name, role: links[k].role, orphan: true, linked: true, linkedAt: links[k].at,
        mute: !!(prefs[k] && prefs[k].mute), inN: s.inN, outN: s.outN, failN: s.failN, mutedN: s.mutedN, lastIn: s.lastIn, lastOut: s.lastOut });
    });

    var to = String(props.getProperty('LINE_TO') || '').split(/[\s,;]+/).filter(Boolean);
    var mctIds = {};
    try { mctIds = (JSON.parse(props.getProperty('MCT_REMIND') || '{}') || {}).lineIds || {}; } catch (e) {}
    return {
      success: true, days: days,
      tokenSet: !!props.getProperty('LINE_CHANNEL_ACCESS_TOKEN'),
      lineEnabled: props.getProperty('LINE_ENABLED') !== 'false',
      webhookReady: !!props.getProperty('LINE_WEBHOOK_KEY'),
      groups: to.filter(function (x) { return /^[CR]/.test(x); }).length,
      directRecipients: to.filter(function (x) { return /^U/.test(x); }).length,
      mcReminderIds: Object.keys(mctIds).length,
      users: list, totals: totals,
      daily: Object.keys(daily).map(function (k) { return { day: k, inN: daily[k].inN, outN: daily[k].outN }; }),
      recent: recent
    };
  });
}

/** SUPER_ADMIN: send a personal LINE message to one linked user. */
function sendLineOaToUser(username, text, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    text = String(text || '').trim();
    if (!text) throw new Error('กรุณาพิมพ์ข้อความ');
    var x = loaLinks_()[String(username)];
    if (!x) throw new Error('ผู้ใช้นี้ยังไม่ได้ผูก LINE');
    var ok = typeof mctLinePush_ === 'function' && mctLinePush_(x.id, '📢 จาก ' + (me.name || me.username) + ':\n' + text);
    loaLogMsg_('OUT', String(username), 'admin:' + me.username, text, ok);
    if (!ok) throw new Error('ส่งไม่สำเร็จ (ตรวจ LINE token หรือผู้ใช้บล็อก OA)');
    return { success: true, message: 'ส่งแล้ว' };
  });
}


// =====================================================================
// LINE notification routes: one OA for every alert (2026-12-27)
// Every featSendLine_(text, kind) call goes through loaRoute_(kind, text):
//   group    -> alert groups in LINE_TO (old behaviour, default on)
//   roles    -> personal push to every linked user of those roles
//   involved -> personal push to linked users whose display name is in the message
// Script Property LINE_ROUTES: { kind: { group: bool, roles: [..], involved: bool } }
// =====================================================================

var LOA_ROUTES_ = 'LINE_ROUTES';
var LOA_KINDS_ = {
  reminder:      { label: 'เตือนทีมที่ยังไม่ส่งยอด', involved: true },
  mcReminder:    { label: 'เตือน MC กรอกคะแนน (MC ที่ยังไม่ผูก LINE)', involved: true },
  dailySummary:  { label: 'สรุปยอดรายวัน' },
  weeklySummary: { label: 'สรุปยอดรายสัปดาห์' },
  opsReturn:     { label: 'OP ส่งยอดกลับให้แก้', involved: true },
  opsWeekly:     { label: 'สรุปงาน OP รายสัปดาห์' },
  swapRequest:   { label: 'คำขอแลกกะ MC', involved: true },
  swapResult:    { label: 'ผลอนุมัติแลกกะ MC', involved: true },
  signup:        { label: 'มีผู้สมัครใหม่ผ่าน QR' },
  health:        { label: 'ตรวจสุขภาพระบบ' },
  summary:       { label: 'สรุปอื่น ๆ' }
};
var LOA_ROLES_ = ['SUPER_ADMIN', 'ADMIN', 'OP'];

function loaRoutesAll_() {
  var saved = {};
  try { saved = JSON.parse(PropertiesService.getScriptProperties().getProperty(LOA_ROUTES_) || '{}') || {}; } catch (e) {}
  var out = {};
  Object.keys(LOA_KINDS_).forEach(function (k) {
    var r = saved[k] || {};
    out[k] = {
      group: r.group !== false,
      roles: Array.isArray(r.roles) ? r.roles.filter(function (x) { return LOA_ROLES_.indexOf(x) >= 0; }) : [],
      involved: r.involved !== undefined ? !!r.involved : !!LOA_KINDS_[k].involved
    };
  });
  return out;
}

/** Called by featSendLine_. Returns { group: bool, personal: n }. Never sends the same text twice to one person. */
function loaRoute_(kind, text) {
  var r = loaRoutesAll_()[kind];
  if (!r) return { group: true, personal: 0 };
  var links = loaLinks_(), prefs = loaPrefsAll_(), sent = 0, seenIds = {};
  var body = String(text || '');
  Object.keys(links).forEach(function (u) {
    var x = links[u];
    if (!x || !x.id || seenIds[x.id]) return;
    var role = String(x.role || '').toUpperCase();
    var byRole = r.roles.indexOf(role) >= 0;
    var name = String(x.name || '').trim();
    var byName = r.involved && name.length >= 2 && body.indexOf(name) >= 0;
    if (!byRole && !byName) return;
    var p = prefs[u] || {};
    if (Array.isArray(p.off) && p.off.indexOf(kind) >= 0) return;
    seenIds[x.id] = 1;
    if (loaPushToUser_(u, body)) sent++;
  });
  return { group: r.group, personal: sent };
}

function loaPendingText_(who) {
  if (!who) return 'LINE นี้ยังไม่ได้ผูกบัญชี ACE LIVE';
  if (typeof mctMissingTonight_ !== 'function') return 'ยังใช้คำสั่งนี้ไม่ได้';
  var info = mctMissingTonight_();
  var role = String(who.role).toUpperCase();
  var teams = info.teams;
  if (role === 'ADMIN') teams = teams.filter(function (t) { return (t.mcs || []).indexOf(who.name) >= 0; });
  if (!teams.length) return '✅ คืนวันที่ ' + info.dateLabel + (role === 'ADMIN' ? ' ทีมของคุณกรอกครบแล้ว' : ' ทุกทีมกรอกครบแล้ว');
  return '⏳ ยังไม่กรอก คืนวันที่ ' + info.dateLabel + '\n' + teams.slice(0, 40).map(function (t) {
    return '• ' + t.team + ' — ' + (t.none ? 'ยังไม่ส่ง' : 'ขาด ' + t.missing + ' คน') + (role !== 'ADMIN' && t.mcs.length ? ' (MC: ' + t.mcs.join(', ') + ')' : '');
  }).join('\n');
}

function getLineRoutes(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var routes = loaRoutesAll_(), role = String(me.role).toUpperCase();
    var kinds = Object.keys(LOA_KINDS_).map(function (k) { return { key: k, label: LOA_KINDS_[k].label }; });
    if (role === 'SUPER_ADMIN') return { success: true, kinds: kinds, routes: routes, roles: LOA_ROLES_ };
    // Everyone else: only the kinds that can reach them personally (for their own on/off switches)
    return { success: true, kinds: kinds.filter(function (k) { var r = routes[k.key]; return r.roles.indexOf(role) >= 0 || r.involved; }) };
  });
}

function saveLineRoutes(routes, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    var clean = {};
    Object.keys(LOA_KINDS_).forEach(function (k) {
      var r = (routes && routes[k]) || {};
      clean[k] = {
        group: r.group !== false,
        roles: (Array.isArray(r.roles) ? r.roles : []).filter(function (x) { return LOA_ROLES_.indexOf(x) >= 0; }),
        involved: !!r.involved
      };
    });
    PropertiesService.getScriptProperties().setProperty(LOA_ROUTES_, JSON.stringify(clean));
    loaLog_(me.username, 'save LINE routes');
    return { success: true, routes: loaRoutesAll_(), message: 'บันทึกเส้นทางแจ้งเตือนแล้ว' };
  });
}

/** SUPER_ADMIN: send a test message along one route. */
function testLineRoute(kind, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (!LOA_KINDS_[kind]) throw new Error('ไม่พบประเภทแจ้งเตือน');
    var r = featSendLine_('🧪 ทดสอบแจ้งเตือน: ' + LOA_KINDS_[kind].label + '\nส่งโดย ' + (me.name || me.username), kind);
    return { success: true, message: 'ส่งเข้ากลุ่ม ' + (r.sent || 0) + ' · ส่วนตัว ' + (r.personal || 0) + (r.skipped ? ' (' + r.skipped + ')' : '') };
  });
}
