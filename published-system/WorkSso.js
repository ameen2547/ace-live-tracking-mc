/**
 * Sign-in handed over from ACE WORK ATTENDANCE (docs/work-sso.md).
 *
 * ACE WORK opens this app with ?sso=<ticket>, signed with the Script Property ACE_SSO_SECRET
 * (same value in both projects). A ticket works once, for 2 minutes, and holds no password.
 * Accounts here have no Employee ID, so nobody is matched by name: each person signs in with their
 * own account once and confirms the link. Roles still come from Admin_Users on every sign-in, and
 * accounts with two-step verification still need their code.
 * Without ACE_SSO_SECRET this is off and the normal login is unchanged.
 */
var ACE_SSO_SELF_ = 'live';
var ACE_SSO_SHEET_ = 'SSO_Links';

function aceSsoBase64_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }

/** True when the ticket was signed with this secret. Says nothing about its age or use. */
function aceSsoSignedWith_(ticket, secret) {
  var parts = String(ticket || '').split('.');
  if (secret.length < 32 || parts.length !== 2 || String(ticket).length > 2000 || !/^[\w-]+$/.test(parts[0]) || !/^[\w-]+$/.test(parts[1])) return false;
  var expected = aceSsoBase64_(Utilities.computeHmacSha256Signature(parts[0], secret, Utilities.Charset.UTF_8));
  if (expected.length !== parts[1].length) return false;
  var diff = 0;
  for (var i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ parts[1].charCodeAt(i);
  return !diff;
}
function aceSsoSecret_() { return String(PropertiesService.getScriptProperties().getProperty('ACE_SSO_SECRET') || '').trim(); }

/** Returns the ticket's payload, or null. A valid ticket is used up by this call. */
function aceSsoReadTicket_(ticket) {
  if (!aceSsoSignedWith_(ticket, aceSsoSecret_())) return null;
  var parts = String(ticket).split('.');
  var padded = parts[0] + '==='.slice((parts[0].length + 3) % 4);
  var data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(padded)).getDataAsString('UTF-8'));
  if (data.v !== 1 || data.iss !== 'work' || data.aud !== ACE_SSO_SELF_ || !/^[AE]:.{1,200}$/.test(data.sub || '') || !/^[a-f0-9]{32}$/i.test(data.jti || '')) return null;
  var left = Number(data.exp) - Date.now();
  if (!(left > 0 && left <= 5 * 60 * 1000)) return null;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return null;
  try {
    var cache = CacheService.getScriptCache(), usedKey = 'ACE_SSO_USED_' + data.jti;
    if (cache.get(usedKey)) return null;
    cache.put(usedKey, '1', 900);
  } finally { lock.releaseLock(); }
  return data;
}

/** Keeps a short-lived step (waiting for a sign-in or a one-time code) on the server; the page only gets a random key. */
function aceSsoHold_(kind, data) {
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  CacheService.getScriptCache().put('ACE_SSO_' + kind + '_' + token, JSON.stringify(data), 600);
  return token;
}
function aceSsoHeld_(kind, token) {
  if (!/^[a-f0-9]{64}$/i.test(String(token || ''))) return null;
  return JSON.parse(CacheService.getScriptCache().get('ACE_SSO_' + kind + '_' + token) || 'null');
}
function aceSsoDrop_(kind, token) { CacheService.getScriptCache().remove('ACE_SSO_' + kind + '_' + token); }

/** SSO_Links: which account here belongs to which ACE WORK person. Delete a row to unlink. */
function aceSsoFindLink_(ss, subject) {
  var sheet = ss.getSheetByName(ACE_SSO_SHEET_);
  if (!sheet || sheet.getLastRow() < 2) return null;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
  for (var i = 0; i < rows.length; i++) if (String(rows[i][0]) === subject) return { row: i + 2, type: String(rows[i][1]), account: String(rows[i][2]), employeeId: String(rows[i][3]).replace(/^id:/, '') };
  return null;
}
function aceSsoSaveLink_(ss, subject, type, account, employeeId, workName) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('ระบบกำลังทำงานอยู่ กรุณาลองใหม่');
  try {
    var sheet = ss.getSheetByName(ACE_SSO_SHEET_);
    if (!sheet) {
      sheet = ss.insertSheet(ACE_SSO_SHEET_);
      sheet.getRange(1, 1, 1, 6).setValues([['WorkAccount', 'AccountType', 'Account', 'EmployeeID', 'WorkName', 'LinkedAt']]);
    }
    var old = aceSsoFindLink_(ss, subject);
    var range = sheet.getRange(old ? old.row : sheet.getLastRow() + 1, 1, 1, 6);
    range.setNumberFormat('@');
    range.setValues([[subject, type, account, employeeId ? 'id:' + employeeId : '', String(workName || '').replace(/^[=+@-]+/, ''), new Date().toISOString()]]);
  } finally { lock.releaseLock(); }
}

/** Reads the account as it is now; null when it no longer exists or its name is not unique. */
function aceSsoAccount_(ss, username) {
  var sheet = ss.getSheetByName('Admin_Users');
  if (!sheet || sheet.getLastRow() < 2) return null;
  var key = String(username || '').trim().toLowerCase();
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues().filter(function (r) { return key && String(r[0]).trim().toLowerCase() === key; });
  if (rows.length !== 1) return null;
  var stored = String(rows[0][0]).trim();
  return { username: stored, name: String(rows[0][2] || '').trim() || stored, role: normalizeRole_(rows[0][3]), profile: featCustomRoleForAssignment_(rows[0][3]) };
}

/** Called when an account is deleted. */
function aceSsoUnlinkAccount_(username) {
  try {
    var sheet = openAppSpreadsheet_().getSheetByName(ACE_SSO_SHEET_);
    if (!sheet) return;
    for (var row = sheet.getLastRow(); row >= 2; row--) {
      if (String(sheet.getRange(row, 3).getValue()).toLowerCase() === String(username).toLowerCase()) sheet.deleteRow(row);
    }
  } catch (err) { console.error('Work SSO unlink: ' + err); }
}

/** SUPER_ADMIN here can only be opened from an administrator account in ACE WORK. */
function aceSsoRoleAllowed_(subject, role) {
  return !!role && (role !== 'SUPER_ADMIN' || subject.charAt(0) === 'A');
}

/** Public: called once when the page is opened with ?sso=… */
function signInWithWorkTicket(ticket, platform) {
  appPlatform_ = normalizePlatform_(platform);
  try {
    if (!aceSsoSignedWith_(ticket, aceSsoSecret_())) return { success: false, setup: true, message: 'ACE Live Tracking ยังไม่มีรหัสเชื่อมที่ตรงกับ ACE WORK ให้เข้าสู่ระบบตามปกติ ถ้าเป็น SUPER_ADMIN จะใส่รหัสได้หลังเข้าสู่ระบบ' };
    var who = aceSsoReadTicket_(ticket);
    if (!who) return { success: false, message: 'ลิงก์จาก ACE WORK หมดอายุหรือถูกใช้ไปแล้ว กรุณากดเปิดใหม่ หรือเข้าสู่ระบบตามปกติ' };
    var ss = openAppSpreadsheet_();
    var link = aceSsoFindLink_(ss, who.sub);
    var account = link && aceSsoAccount_(ss, link.account);
    if (!account) return { success: true, needLink: true, workName: String(who.name || ''), linkToken: aceSsoHold_('LINK', { sub: who.sub, name: who.name }) };
    if (!aceSsoRoleAllowed_(who.sub, account.role)) return { success: false, message: 'บัญชีนี้เข้าจาก ACE WORK ไม่ได้ กรุณาเข้าสู่ระบบด้วยรหัสผ่าน' };
    logSystemData_('SSO_LOGIN', account.name, 'System', 'เข้าจาก ACE WORK: ' + who.name + ' (' + who.sub + ')', 'SUCCESS');
    return featTwoFactorGate_(account.username, account.name, account.role, account.profile && account.profile.key) ||
      createLoginSession_(account.username, account.name, account.role, account.profile);
  } catch (err) {
    console.error('Work SSO: ' + err);
    return { success: false, message: 'เข้าระบบจาก ACE WORK ไม่สำเร็จ กรุณาเข้าสู่ระบบตามปกติ' };
  }
}

/**
 * Saves the shared code from inside the app: this project has more script properties than Google's settings page can edit.
 * The code must match the ticket ACE WORK just sent, so a wrong or cut-off code is never saved.
 */
function saveWorkSsoSecret(secret, ticket, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    var code = String(secret || '').trim();
    if (!/^[\x21-\x7E]{32,200}$/.test(code) || !aceSsoSignedWith_(ticket, code)) return { success: false, message: 'รหัสไม่ตรงกับ ACE WORK ตรวจว่าคัดลอกครบทั้งรหัส แล้วลองใหม่' };
    PropertiesService.getScriptProperties().setProperty('ACE_SSO_SECRET', code);
    featAudit_('SSO_SECRET_SAVED', user, 'ACE_SSO_SECRET', 'บันทึกรหัสเชื่อมกับ ACE WORK');
    return { success: true, message: 'บันทึกรหัสเชื่อมแล้ว เปิดจาก ACE WORK อีกครั้งเพื่อเชื่อมบัญชี' };
  });
}

/** Remembers the signed-in account for the ACE WORK person, after they confirm on screen. */
function linkWorkAccount(linkToken, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    var held = aceSsoHeld_('LINK', linkToken);
    if (!held) return { success: false, message: 'หมดเวลาเชื่อมบัญชี กรุณาเปิดจาก ACE WORK ใหม่' };
    if (!aceSsoRoleAllowed_(held.sub, user.role)) return { success: false, message: 'บัญชี SUPER_ADMIN เชื่อมได้กับบัญชีผู้ดูแลของ ACE WORK เท่านั้น' };
    aceSsoSaveLink_(openAppSpreadsheet_(), held.sub, user.role, user.username, '', held.name);
    aceSsoDrop_('LINK', linkToken);
    featAudit_('SSO_LINKED', user, 'Admin_Users', 'เชื่อมกับบัญชี ACE WORK: ' + held.name + ' (' + held.sub + ')');
    return { success: true, message: 'เชื่อมบัญชีแล้ว ครั้งต่อไปเปิดจาก ACE WORK ได้เลย' };
  });
}
