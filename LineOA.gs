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
    return loaReply_(ev.replyToken, 'คำสั่ง:\n• ผูก 123456 — ผูกบัญชี (รหัสจากหน้า บัญชีของฉัน)\n• ยกเลิกผูก\nในกลุ่ม: ใช้กลุ่มนี้ / เลิกใช้กลุ่มนี้ (SUPER ADMIN)');
  }
}

function loaReply_(replyToken, text) {
  var token = String(PropertiesService.getScriptProperties().getProperty('LINE_CHANNEL_ACCESS_TOKEN') || '').trim();
  if (!token || !replyToken) return;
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
  return mctLinePush_(x.id, text);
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
