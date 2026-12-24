/**
 * QR sign-up with expiry (append to END of Features.gs, or add as its own file).
 *
 * SUPER_ADMIN creates an invite: role, lifetime (hours) and max sign-ups.
 * The QR opens <exec url>?join=<code>. The new account is written to Admin_Users
 * DISABLED (role "DISABLED:<role>") until a SUPER_ADMIN approves it.
 * Invites live in Script Properties SIGNUP_INV_<code>.
 */
var SIGNUP_PREFIX_ = 'SIGNUP_INV_';

function signupProps_() { return PropertiesService.getScriptProperties(); }

function signupGet_(code) {
  code = String(code || '').trim();
  if (!/^[A-Za-z0-9]{16,40}$/.test(code)) return null;
  try { var v = JSON.parse(signupProps_().getProperty(SIGNUP_PREFIX_ + code) || 'null'); if (v) v.code = code; return v; } catch (e) { return null; }
}

function signupPut_(inv) {
  var copy = JSON.parse(JSON.stringify(inv)); delete copy.code;
  signupProps_().setProperty(SIGNUP_PREFIX_ + inv.code, JSON.stringify(copy));
}

function signupState_(inv) {
  if (!inv) return 'NOT_FOUND';
  if (inv.revoked) return 'REVOKED';
  if (Date.now() > inv.exp) return 'EXPIRED';
  if (inv.maxUses && inv.used >= inv.maxUses) return 'FULL';
  return 'ACTIVE';
}

function signupRoleLabel_(role) {
  var p = typeof featCustomRoleGet_ === 'function' ? featCustomRoleGet_(role) : null;
  if (p) return p.name;
  return role === 'ADMIN' ? 'ADMIN / MC' : role;
}

function signupUrl_(code) { return ScriptApp.getService().getUrl() + '?join=' + code; }

/** SUPER_ADMIN: create invite. opts = {role, hours, maxUses, note} */
function createSignupInvite(opts, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    opts = opts || {};
    var prof = featCustomRoleGet_(opts.role);
    var role = prof ? prof.key : normalizeRole_(opts.role);
    if (!role || role === 'SUPER_ADMIN' || role === 'VJ') throw new Error('เลือก Role ได้เฉพาะ ADMIN/MC, OP หรือ Role ที่กำหนดเอง');
    var hours = Math.min(24 * 30, Math.max(0.25, Number(opts.hours) || 24));
    var maxUses = Math.min(500, Math.max(0, Math.floor(Number(opts.maxUses) || 0)));
    var code = Utilities.getUuid().replace(/-/g, '').substring(0, 24);
    var inv = { code: code, role: role, exp: Date.now() + hours * 3600000, maxUses: maxUses, used: 0,
      note: String(opts.note || '').substring(0, 80), createdBy: me.username, createdAt: Date.now(), revoked: false, users: [] };
    signupPut_(inv);
    featAudit_('SIGNUP_INVITE_CREATE', me, 'Signup', 'สร้าง QR สมัคร ' + role + ' อายุ ' + hours + ' ชม. จำกัด ' + (maxUses || 'ไม่จำกัด') + ' คน');
    return { success: true, invite: signupPublic_(inv) };
  });
}

function signupPublic_(inv) {
  return { code: inv.code, role: inv.role, roleLabel: signupRoleLabel_(inv.role), exp: inv.exp, maxUses: inv.maxUses,
    used: inv.used, note: inv.note, createdBy: inv.createdBy, createdAt: inv.createdAt, state: signupState_(inv),
    url: signupUrl_(inv.code), users: inv.users || [] };
}

/** SUPER_ADMIN: invites + accounts that signed up through them (with current status). */
function listSignupInvites(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var all = signupProps_().getProperties(), list = [];
    var users = featReadUsers_(featUsersSheet_());
    Object.keys(all).forEach(function (k) {
      if (k.indexOf(SIGNUP_PREFIX_) !== 0) return;
      var inv = signupGet_(k.substring(SIGNUP_PREFIX_.length));
      if (!inv) return;
      // drop invites dead for more than 30 days
      if (signupState_(inv) !== 'ACTIVE' && Date.now() - inv.exp > 30 * 86400000) { signupProps_().deleteProperty(k); return; }
      var p = signupPublic_(inv);
      p.users = (inv.users || []).map(function (s) {
        var u = featFindUser_(users, s.username);
        return { username: s.username, name: s.name, tiktok: s.tiktok || '', at: s.at, rejected: !!s.rejected,
          status: !u ? 'REMOVED' : (s.rejected ? 'REJECTED' : (u.disabled ? 'PENDING' : 'APPROVED')) };
      });
      list.push(p);
    });
    list.sort(function (a, b) { return b.createdAt - a.createdAt; });
    return { success: true, invites: list };
  });
}

function revokeSignupInvite(code, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    var inv = signupGet_(code); if (!inv) throw new Error('ไม่พบ QR นี้');
    inv.revoked = true; signupPut_(inv);
    featAudit_('SIGNUP_INVITE_REVOKE', me, 'Signup', 'ยกเลิก QR ' + code.substring(0, 6));
    return { success: true };
  });
}

/** SUPER_ADMIN: approve (enable) or reject (keep disabled) a signed-up account. */
function reviewSignupUser(code, username, approve, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    var inv = signupGet_(code); if (!inv) throw new Error('ไม่พบ QR นี้');
    var rec = null; (inv.users || []).forEach(function (s) { if (s.username === String(username).toLowerCase()) rec = s; });
    if (!rec) throw new Error('บัญชีนี้ไม่ได้สมัครผ่าน QR นี้');
    return featWithLock_(function () {
      var sheet = featUsersSheet_();
      var u = featFindUser_(featReadUsers_(sheet), rec.username);
      if (!u) throw new Error('ไม่พบบัญชีในชีต Admin_Users');
      if (approve) {
        sheet.getRange(u.row, 4).setValue(u.rawRole.replace(/^DISABLED:/i, ''));
        rec.rejected = false;
      } else {
        if (!u.disabled) sheet.getRange(u.row, 4).setValue(FEAT_DISABLED_PREFIX_ + u.rawRole);
        rec.rejected = true;
      }
      signupPut_(inv);
      featClearRoleCache_();
      featAudit_(approve ? 'SIGNUP_APPROVE' : 'SIGNUP_REJECT', me, 'Admin_Users', (approve ? 'อนุมัติ ' : 'ไม่อนุมัติ ') + rec.username);
      return { success: true };
    });
  });
}

/** Public (no login): what the QR is for. */
function getSignupInvite(code) {
  var inv = signupGet_(code), st = signupState_(inv);
  if (st !== 'ACTIVE') return { success: false, state: st };
  return { success: true, state: st, roleLabel: signupRoleLabel_(inv.role), exp: inv.exp,
    left: inv.maxUses ? inv.maxUses - inv.used : null };
}

/** Admin_Users column for TikTok ID (header "TikTok ID"); created at the end when create=true. */
function signupTikTokCol_(sheet, create) {
  var w = Math.max(1, sheet.getLastColumn());
  var h = sheet.getRange(1, 1, 1, w).getDisplayValues()[0];
  for (var i = 0; i < h.length; i++) if (String(h[i]).toLowerCase().replace(/[^a-z]/g, '').indexOf('tiktok') === 0) return i + 1;
  if (!create) return 0;
  sheet.getRange(1, w + 1).setValue('TikTok ID');
  return w + 1;
}

/** name -> TikTok ID for system users (MC/admin): Admin_Users "TikTok ID" column, else "vj mc all" col H by name. */
function signupUserTikTokMap_() {
  var out = {};
  try {
    var sheet = featUsersSheet_(), col = signupTikTokCol_(sheet, false), last = sheet.getLastRow();
    var master = {};
    try { getVJMasterRows_().forEach(function (r) { var n = String(r[0] || '').trim(); var t = String(r[6] || '').trim().replace(/^@/, ''); if (n && t) master[n.toLowerCase()] = t; }); } catch (e) {}
    if (last < 2) return out;
    var rows = sheet.getRange(2, 1, last - 1, Math.max(4, col || 4)).getValues();
    rows.forEach(function (r) {
      var name = String(r[2] || '').trim(), user = String(r[0] || '').trim();
      if (!name || String(r[3] || '').toUpperCase().indexOf('DISABLED:') === 0) return;
      var t = col ? String(r[col - 1] || '').trim().replace(/^@/, '') : '';
      if (!t) t = master[name.toLowerCase()] || master[user.toLowerCase()] || '';
      if (/^[A-Za-z0-9_.]{2,24}$/.test(t)) out[name] = t;
    });
  } catch (e) {}
  return out;
}

/** Hook for getAvatarIndex: users with a TikTok ID get their TikTok picture instead of the logo. */
function signupMergeUserTikTok_(vj, users) {
  var map = signupUserTikTokMap_();
  Object.keys(map).forEach(function (n) { if (!vj[n]) vj[n] = map[n]; });
  for (var i = users.length - 1; i >= 0; i--) if (vj[users[i]]) users.splice(i, 1);
}

/** Public (no login): sign up. form = {username, name, password, tiktok} */
function submitSignup(code, form) {
  try {
    form = form || {};
    var cache = CacheService.getScriptCache(), rk = 'SIGNUP_RL_' + String(code).substring(0, 40);
    var tries = Number(cache.get(rk) || 0);
    if (tries >= 20) throw new Error('มีการสมัครถี่เกินไป กรุณารอ 10 นาที');
    cache.put(rk, String(tries + 1), 600);
    var username = String(form.username || '').trim().toLowerCase();
    var name = String(form.name || '').trim();
    if (!/^[a-z0-9._@-]{3,64}$/.test(username)) throw new Error('ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - @ ยาว 3-64 ตัว');
    if (!name || name.length > 100) throw new Error('กรุณากรอกชื่อที่แสดง (ไม่เกิน 100 ตัว)');
    var pw = featValidatePassword_(form.password);
    var tiktok = featCleanTikTokId_(form.tiktok);
    return featWithLock_(function () {
      var inv = signupGet_(code), st = signupState_(inv);
      if (st !== 'ACTIVE') return { success: false, state: st, message: signupStateText_(st) };
      var sheet = featUsersSheet_();
      if (featFindUser_(featReadUsers_(sheet), username)) throw new Error('มีชื่อผู้ใช้นี้อยู่แล้ว');
      var row = sheet.getLastRow() + 1;
      sheet.getRange(row, 1, 1, 4).setValues([[sheetText_(username), "'" + pw, sheetText_(name), FEAT_DISABLED_PREFIX_ + inv.role]]);
      if (tiktok) sheet.getRange(row, signupTikTokCol_(sheet, true)).setValue(tiktok);
      inv.used += 1;
      inv.users = inv.users || [];
      inv.users.push({ username: username, name: name.substring(0, 100), tiktok: tiktok, at: Date.now() });
      if (inv.users.length > 200) inv.users = inv.users.slice(-200);
      signupPut_(inv);
      featAudit_('SIGNUP', { username: username, name: name }, 'Admin_Users', 'สมัครผ่าน QR ' + String(code).substring(0, 6) + ' (' + inv.role + ') รออนุมัติ');
      try { if (typeof featSendLine_ === 'function') featSendLine_('มีผู้สมัครใหม่ผ่าน QR: ' + name + ' (' + username + ') รอ SUPER_ADMIN อนุมัติ'); } catch (e) {}
      return { success: true };
    });
  } catch (err) {
    return { success: false, message: String((err && err.message) || err) };
  }
}

function signupStateText_(st) {
  return { EXPIRED: 'QR นี้หมดอายุแล้ว', REVOKED: 'QR นี้ถูกยกเลิกแล้ว', FULL: 'QR นี้มีผู้สมัครครบจำนวนแล้ว', NOT_FOUND: 'ไม่พบ QR นี้' }[st] || 'QR ใช้ไม่ได้';
}
