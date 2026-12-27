/**
 * ACE LIVE Tracking - Feature pack (v8.12)
 *
 * Kept in its own file so it can evolve without touching the large Code.gs.
 * Depends on helpers defined in Code.gs (requireRole_, mcAccessScope_, getMonthlySheets_, ...).
 *
 *  1. User management + change own password      (listManagedUsers, saveManagedUser, ...)
 *  2. Nightly spreadsheet backup                  (runBackupNow, listBackups, ...)
 *  3. Daily-entry edit history + anomaly checks   (getEditHistory, checkDailyAnomalies)
 *  4. Pending-team reminder before 08:00 (LINE / email)
 *  5. Daily / weekly summary email (+ LINE)
 *  6. Month-end forecast vs KPI, "my performance", leaderboard + streak
 *
 * Scheduled jobs run from ONE hourly trigger (featuresHourlyWorker_). Install it with
 * installFeatureTriggers (SUPER_ADMIN, from the web app) or by running
 * authorizeFeatures once from the Apps Script editor as the deployment owner.
 * All public functions take sessionToken as their LAST argument, like Code.gs.
 */

var FEAT_TZ_ = 'Asia/Bangkok';
var FEAT_EDIT_SHEET_ = 'Edit_History';
var FEAT_DISABLED_PREFIX_ = 'DISABLED:';
var FEAT_DEFAULTS_ = {
  reportEmails: '',
  reminderEnabled: false,
  reminderHour: 7,
  reminderLine: true,
  reminderEmail: true,
  dailySummaryEnabled: false,
  dailySummaryHour: 8,
  weeklySummaryEnabled: false,
  summaryLine: false,
  summaryEmail: true,
  summaryShowResigned: false,
  backupEnabled: false,
  backupHour: 2,
  backupKeepDays: 30
};

/* ------------------------------------------------------------------ */
/* Shared helpers                                                       */
/* ------------------------------------------------------------------ */

function featRun_(sessionToken, fn) {
  var run = function () {
    try {
      return fn();
    } catch (err) {
      return { success: false, message: String((err && err.message) || err) };
    }
  };
  return typeof withAppRequest_ === 'function' ? withAppRequest_(sessionToken, run) : run();
}

function featProps_() {
  return PropertiesService.getScriptProperties();
}

function featFormat_(date, pattern) {
  return Utilities.formatDate(date, FEAT_TZ_, pattern);
}

/** Calendar parts of a Date in Bangkok time. */
function featParts_(date) {
  var p = featFormat_(date, 'yyyy-M-d-H-u').split('-');
  return { y: +p[0], m: +p[1] - 1, d: +p[2], h: +p[3], dow: +p[4] };
}

function featDateOnly_(y, m, d) {
  return new Date(Date.UTC(y, m, d, 5, 0, 0)); // 12:00 Bangkok, safe for formatting
}

function featAddDays_(date, days) {
  return new Date(date.getTime() + days * 86400000);
}

function featDaysInMonth_(y, m) {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
}

/** The latest day whose figures are final (the daily cutoff is 08:00 the next morning). */
function featLatestClosedDay_(now) {
  var p = featParts_(now || new Date());
  var back = p.h >= 8 ? 1 : 2;
  var day = featAddDays_(featDateOnly_(p.y, p.m, p.d), -back);
  return day;
}

/** The day teams are currently filling in (before 08:00 this is still yesterday). */
function featOpenDay_(now) {
  var p = featParts_(now || new Date());
  return featAddDays_(featDateOnly_(p.y, p.m, p.d), p.h >= 8 ? 0 : -1);
}

function featNum_(value) {
  if (typeof parseDiamondAmount_ === 'function') return parseDiamondAmount_(value);
  var n = Number(String(value == null ? '' : value).replace(/,/g, ''));
  return value === '' || value == null || !isFinite(n) || n < 0 ? null : n;
}

function featFmt_(n) {
  return Math.round(Number(n) || 0).toLocaleString('en-US');
}

function featKey_(value) {
  return typeof accessIdentityKey_ === 'function'
    ? accessIdentityKey_(value)
    : String(value || '').trim().toLowerCase();
}

function featIsSuper_(user) {
  return user && user.role === 'SUPER_ADMIN';
}

/** Find the monthly sheet for a given calendar date (Bangkok). */
function featSheetForDate_(ss, date) {
  var p = featParts_(date);
  var sheets = getMonthlySheets_(ss);
  for (var i = 0; i < sheets.length; i++) {
    var name = sheets[i].getName();
    if (getMonthIndexFromSheetName_(name) === p.m && name.indexOf(String(p.y)) !== -1)
      return sheets[i];
  }
  return null;
}

/** Month/year of a monthly sheet name like "DECEMBER 2026". */
function featSheetMonth_(name) {
  var m = getMonthIndexFromSheetName_(name);
  var y = String(name).match(/20\d{2}/);
  return m < 0 || !y ? null : { y: +y[0], m: m };
}

/**
 * Parse a monthly sheet into VJ rows. Each VJ: { team, vj, row, days: {1: raw, ...} }.
 * Returns a compact structure (no raw grid) so it fits in CacheService: memoised per request
 * and cached for a few minutes across requests. The cache key carries the revenue data
 * version, which saveDailyData bumps, so a save is visible on the next request.
 */
var FEAT_MONTH_CACHE_SECONDS_ = 300;
function featParseMonth_(sheet) {
  var name = sheet.getName();
  var load = function () {
    var lastRow = sheet.getLastRow(),
      lastCol = sheet.getLastColumn();
    var out = { name: name, dayCols: {}, vjs: [], teams: [], mcRows: {}, mcDays: {} };
    if (lastRow < 2 || lastCol < 2) return out;
    var data = appReadGrid_(sheet, lastRow, lastCol);
    var cols = detectTeamAndVJColumns_(data);
    out.dayCols = featDayCols_(data, cols, lastCol);
    var teamCursor = '',
      seenTeams = {};
    var cell = function (v) {
      return v instanceof Date ? featFormat_(v, 'yyyy-MM-dd') : v === undefined ? '' : v;
    };
    for (var i = 1; i < data.length; i++) {
      var team = String(data[i][cols.teamCol] == null ? '' : data[i][cols.teamCol]).trim();
      var vj = String(data[i][cols.vjCol] == null ? '' : data[i][cols.vjCol]).trim();
      if (team && !isHeaderOrReserved_(team) && !isTotalRow_(team)) teamCursor = team;
      if (!teamCursor || !vj || isHeaderOrReserved_(vj) || isTotalRow_(vj) || isTotalRow_(team))
        continue;
      if (team && team !== teamCursor) continue;
      if (!team) continue; // VJ rows always carry their team in column A in this workbook
      var days = {};
      for (var d in out.dayCols) days[d] = cell(data[i][out.dayCols[d]]);
      out.vjs.push({ team: teamCursor, vj: vj, row: i + 1, days: days });
      if (!seenTeams[teamCursor]) {
        seenTeams[teamCursor] = true;
        out.teams.push(teamCursor);
      }
    }
    out.teams.forEach(function (t) {
      var r = findMCRowForTeam_(data, cols, t);
      if (r > 0) {
        out.mcRows[t] = r;
        var who = {};
        for (var d in out.dayCols) {
          var v = data[r - 1] ? data[r - 1][out.dayCols[d]] : '';
          if (v !== '' && v != null) who[d] = String(v);
        }
        out.mcDays[t] = who;
      }
    });
    return out;
  };
  var cached = function () {
    if (typeof appCachedRead_ !== 'function') return load();
    try {
      return appCachedRead_('featmonth', name, FEAT_MONTH_CACHE_SECONDS_, load);
    } catch (e) {
      return load();
    }
  };
  return typeof appMemo_ === 'function' ? appMemo_('feat_month_' + name, cached) : cached();
}

function featDayCols_(data, cols, lastCol) {
  var best = {},
    bestCount = 0;
  for (var r = 0; r < Math.min(5, data.length); r++) {
    var cand = {};
    for (var c = Math.min(cols.vjCol + 1, 5); c < Math.min(lastCol, 60); c++) {
      var label = String(data[r][c] == null ? '' : data[r][c]).trim();
      if (/^\d{1,2}$/.test(label) && +label >= 1 && +label <= 31 && cand[+label] == null)
        cand[+label] = c;
    }
    if (Object.keys(cand).length > bestCount) {
      best = cand;
      bestCount = Object.keys(cand).length;
    }
  }
  return best;
}

/** Can this user see the given VJ row? Mirrors the rules used by the summary pages. */
function featCanSee_(scope, team, vj) {
  if (scope.all) return true;
  if (scope.vj) {
    var profiles = typeof getVJProfilesMap_ === 'function' ? getVJProfilesMap_() : {};
    return revenueOwnVJ_(scope, vj, profiles[String(vj).toLowerCase()] || {});
  }
  if (scope.opConfigured && typeof mcCanSeeVJ_ === 'function') {
    var prof = (typeof getVJProfilesMap_ === 'function' ? getVJProfilesMap_() : {})[String(vj).toLowerCase()] || {};
    return mcCanSeeVJ_(scope, vj, team, prof.tiktokId || '');
  }
  return mcCanSeeTeam_(scope, team);
}

function featMonthSheetByName_(ss, monthName) {
  if (monthName) {
    var s = getTargetSheet_(monthName);
    if (!s) throw new Error('ไม่พบชีตรายเดือนที่ระบุ');
    return s;
  }
  return featSheetForDate_(ss, featLatestClosedDay_()) || getTargetSheet_();
}

/** Number of days of the month that are closed (final) as of now. */
function featClosedDaysInMonth_(month) {
  var closed = featParts_(featLatestClosedDay_());
  var total = featDaysInMonth_(month.y, month.m);
  if (closed.y > month.y || (closed.y === month.y && closed.m > month.m)) return total;
  if (closed.y < month.y || (closed.y === month.y && closed.m < month.m)) return 0;
  return closed.d;
}

/** KPI targets for a month, keyed by kpiNameKey_(vj). */
function featKpiMap_(monthName) {
  try {
    return getKPIDataMap_(monthName) || {};
  } catch (e) {
    return {};
  }
}

function featKpiFor_(kpis, vj) {
  var key = typeof kpiNameKey_ === 'function' ? kpiNameKey_(vj) : featKey_(vj);
  return Number(kpis[key]) || 0;
}

function featAudit_(action, user, target, details) {
  try {
    logSystemData_(action, (user && (user.name || user.username)) || 'System', target, details, 'SUCCESS');
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* 1. User management + change own password                            */
/* ------------------------------------------------------------------ */

function featUsersSheet_() {
  var sheet = openAppSpreadsheet_().getSheetByName('Admin_Users');
  if (!sheet) throw new Error('ไม่พบชีต "Admin_Users"');
  return sheet;
}

/** Login reads fixed columns A=username, B=password, C=name, D=role (see loginUser). */
function featReadUsers_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var cols = adminUsersColumns_(sheet);
  var width = Math.max(4, cols.isOp || 0);
  return sheet
    .getRange(2, 1, last - 1, width)
    .getValues()
    .map(function (r, i) {
      var rawRole = String(r[3] || '').trim();
      var disabled = rawRole.toUpperCase().indexOf(FEAT_DISABLED_PREFIX_) === 0;
      var baseRole = disabled ? rawRole.substring(FEAT_DISABLED_PREFIX_.length) : rawRole;
      var roleProfile = featCustomRoleGet_(baseRole);
      return {
        row: i + 2,
        username: String(r[0] || '').trim(),
        name: String(r[2] || '').trim(),
        role: normalizeRole_(baseRole) || '',
        assignedRole: roleProfile ? roleProfile.key : normalizeRole_(baseRole),
        roleLabel: roleProfile ? roleProfile.name : (normalizeRole_(baseRole) === 'ADMIN' ? 'ADMIN / MC' : normalizeRole_(baseRole)),
        customRoleKey: roleProfile ? roleProfile.key : '',
        customRoleName: roleProfile ? roleProfile.name : '',
        customRolePages: roleProfile ? roleProfile.pages : null,
        rawRole: rawRole,
        disabled: disabled,
        isOp: cols.isOp ? isOPFlagEnabled_(r[cols.isOp - 1]) : false,
        hasPassword: String(r[1] || '') !== ''
      };
    })
    .filter(function (u) {
      return u.username;
    });
}

function featFindUser_(users, username) {
  var key = String(username || '').trim().toLowerCase();
  for (var i = 0; i < users.length; i++) if (users[i].username.toLowerCase() === key) return users[i];
  return null;
}

function featTempPassword_() {
  var chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    Utilities.getUuid() + Date.now()
  );
  var out = '';
  for (var i = 0; i < 10; i++) out += chars.charAt((bytes[i] + 256) % chars.length);
  return out;
}

function featValidatePassword_(pw) {
  pw = String(pw == null ? '' : pw);
  if (pw.length < 8) throw new Error('รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร');
  if (pw.length > 128) throw new Error('รหัสผ่านยาวเกินไป');
  if (/^\s|\s$/.test(pw)) throw new Error('รหัสผ่านต้องไม่ขึ้นต้นหรือลงท้ายด้วยช่องว่าง');
  return pw;
}

/** Write a password as literal text (keeps leading zeros, never parsed as a formula). */
function featWritePassword_(sheet, row, pw) {
  sheet.getRange(row, 2).setValue("'" + pw);
}

function featWithLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('ระบบกำลังบันทึกข้อมูลอื่น กรุณาลองใหม่');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function featClearRoleCache_() {
  // Code.gs caches roles for up to 60 s; changes apply within that window.
  try {
    if (typeof invalidateRevenueCache_ === 'function') invalidateRevenueCache_();
  } catch (e) {}
}

function listManagedUsers(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    var users = featReadUsers_(featUsersSheet_()).map(function (u) {
      return {
        username: u.username,
        name: u.name,
        role: u.role,
        assignedRole: u.assignedRole,
        roleLabel: u.roleLabel,
        customRoleKey: u.customRoleKey,
        customRoleName: u.customRoleName,
        customRolePages: u.customRolePages,
        disabled: u.disabled,
        isOp: u.isOp,
        hasPassword: u.hasPassword,
        isMe: u.username.toLowerCase() === String(me.username).toLowerCase()
      };
    });
    var profiles = Object.keys(featProps_().getProperties()).filter(function (k) { return k.indexOf(FEAT_CUSTOM_ROLE_PREFIX_) === 0; }).map(function (k) { try { return JSON.parse(featProps_().getProperty(k)); } catch (e) { return null; } }).filter(function (r) { return r && r.active !== false; });
    var roles = [{value:'SUPER_ADMIN',label:'SUPER_ADMIN'},{value:'ADMIN',label:'ADMIN / MC'},{value:'OP',label:'OP'},{value:'VJ',label:'VJ'}].concat(profiles.map(function (r) { return {value:r.key,label:r.name + ' · ' + r.baseRole,baseRole:r.baseRole,custom:true}; }));
    return { success: true, users: users, roles: roles };
  });
}

/**
 * Create or update an account. user = {username, name, role, password?, isNew}.
 * New accounts without a password get a temporary one, returned once.
 */
function saveManagedUser(user, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    user = user || {};
    var username = String(user.username || '').trim().toLowerCase();
    var name = String(user.name || '').trim();
    var roleProfile = featCustomRoleGet_(user.role);
    var role = roleProfile ? roleProfile.baseRole : normalizeRole_(user.role);
    var assignedRole = roleProfile ? roleProfile.key : role;
    if (!/^[a-z0-9._@-]{3,64}$/.test(username))
      throw new Error('ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - @ ยาว 3-64 ตัว');
    if (!role) throw new Error('กรุณาเลือก Role: SUPER_ADMIN, ADMIN, OP หรือ VJ');
    if (!name || name.length > 100) throw new Error('กรุณากรอกชื่อที่แสดง (ไม่เกิน 100 ตัว)');
    return featWithLock_(function () {
      var sheet = featUsersSheet_();
      var users = featReadUsers_(sheet);
      var existing = featFindUser_(users, username);
      var tempPassword = '';
      if (user.isNew) {
        if (existing) throw new Error('มีชื่อผู้ใช้นี้อยู่แล้ว');
        var pw = user.password ? featValidatePassword_(user.password) : (tempPassword = featTempPassword_());
        var row = sheet.getLastRow() + 1;
        sheet.getRange(row, 1, 1, 4).setValues([[sheetText_(username), "'" + pw, sheetText_(name), assignedRole]]);
        featAudit_('USER_CREATE', me, 'Admin_Users', 'สร้างบัญชี ' + username + ' (' + role + ')');
      } else {
        if (!existing) throw new Error('ไม่พบบัญชีนี้');
        if (existing.username.toLowerCase() === String(me.username).toLowerCase() && role !== 'SUPER_ADMIN')
          throw new Error('ไม่สามารถลดสิทธิ์บัญชีของตัวเองได้');
        if (existing.role === 'SUPER_ADMIN' && role !== 'SUPER_ADMIN') featRequireAnotherSuper_(users, existing);
        var storedRole = existing.disabled ? FEAT_DISABLED_PREFIX_ + assignedRole : assignedRole;
        sheet.getRange(existing.row, 3, 1, 2).setValues([[sheetText_(name), storedRole]]);
        featAudit_(
          'USER_UPDATE',
          me,
          'Admin_Users',
          'แก้บัญชี ' + username + ': ชื่อ "' + name + '" Role ' + existing.role + ' → ' + role
        );
      }
      featClearRoleCache_();
      return {
        success: true,
        message: user.isNew ? 'สร้างบัญชีแล้ว' : 'บันทึกบัญชีแล้ว',
        tempPassword: tempPassword
      };
    });
  });
}

function featRequireAnotherSuper_(users, except) {
  var others = users.filter(function (u) {
    return u.role === 'SUPER_ADMIN' && !u.disabled && u.username !== except.username;
  });
  if (!others.length) throw new Error('ต้องมี SUPER_ADMIN ที่ใช้งานได้อย่างน้อย 1 บัญชี');
}

/** Disable keeps the row but prefixes the role, so login and every server call are refused. */
function setManagedUserDisabled(username, disabled, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    return featWithLock_(function () {
      var sheet = featUsersSheet_();
      var users = featReadUsers_(sheet);
      var u = featFindUser_(users, username);
      if (!u) throw new Error('ไม่พบบัญชีนี้');
      if (u.username.toLowerCase() === String(me.username).toLowerCase())
        throw new Error('ไม่สามารถปิดบัญชีของตัวเองได้');
      if (disabled && u.role === 'SUPER_ADMIN') featRequireAnotherSuper_(users, u);
      var base = u.disabled ? u.rawRole.substring(FEAT_DISABLED_PREFIX_.length) : u.rawRole;
      sheet.getRange(u.row, 4).setValue(disabled ? FEAT_DISABLED_PREFIX_ + base : base);
      featClearRoleCache_();
      featAudit_(disabled ? 'USER_DISABLE' : 'USER_ENABLE', me, 'Admin_Users', u.username);
      return {
        success: true,
        message: disabled
          ? 'ปิดบัญชีแล้ว ผู้ใช้จะถูกออกจากระบบภายใน 1 นาที'
          : 'เปิดใช้บัญชีแล้ว'
      };
    });
  });
}

function resetManagedUserPassword(username, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    return featWithLock_(function () {
      var sheet = featUsersSheet_();
      var u = featFindUser_(featReadUsers_(sheet), username);
      if (!u) throw new Error('ไม่พบบัญชีนี้');
      var pw = featTempPassword_();
      featWritePassword_(sheet, u.row, pw);
      featRevokeSessions_(u.username, null);
      featAudit_('USER_RESET_PASSWORD', me, 'Admin_Users', 'รีเซ็ตรหัสผ่าน ' + u.username);
      return {
        success: true,
        tempPassword: pw,
        message: 'รีเซ็ตแล้ว ส่งรหัสชั่วคราวให้ผู้ใช้ และให้เปลี่ยนเองหลังเข้าสู่ระบบ'
      };
    });
  });
}

function deleteManagedUser(username, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    return featWithLock_(function () {
      var sheet = featUsersSheet_();
      var users = featReadUsers_(sheet);
      var u = featFindUser_(users, username);
      if (!u) throw new Error('ไม่พบบัญชีนี้');
      if (u.username.toLowerCase() === String(me.username).toLowerCase())
        throw new Error('ไม่สามารถลบบัญชีของตัวเองได้');
      if (u.role === 'SUPER_ADMIN') featRequireAnotherSuper_(users, u);
      sheet.deleteRow(u.row);
      featClearRoleCache_();
      aceSsoUnlinkAccount_(u.username); // a new account with the same name must not inherit the ACE WORK link
      featAudit_('USER_DELETE', me, 'Admin_Users', 'ลบบัญชี ' + u.username + ' (' + u.role + ')');
      return { success: true, message: 'ลบบัญชีแล้ว' };
    });
  });
}

/** Any signed-in user can change their own password after confirming the current one. */
/* Session revocation: a password change/reset signs the account out everywhere (within ~60s,
   the role-cache window in requireRole_). Sessions keep living in CacheService; we only record
   the time of the last revocation per account and compare it with the session's issue time. */
function featSessionKey_(token) {
  return (
    'ace_session_' +
    Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(token || ''))
    ).substring(0, 40)
  );
}

function featRevokeProp_(username) {
  return 'FEAT_REVOKE_' + featKey_(username).replace(/[^a-z0-9_.@-]/g, '_').substring(0, 80);
}

function featRevokeSessions_(username, keepToken) {
  var now = Date.now();
  featProps_().setProperty(featRevokeProp_(username), String(now));
  if (!keepToken) return;
  try {
    var cache = CacheService.getScriptCache();
    var key = featSessionKey_(keepToken);
    var raw = cache.get(key);
    if (!raw) return;
    var u = JSON.parse(raw);
    u.featIssuedAt = now + 1;
    var ttl = Math.max(60, Math.min(21600, Math.floor((Number(u.sessionExpiresAt) - now) / 1000) || 21600));
    cache.put(key, JSON.stringify(u), ttl);
  } catch (e) {}
}

/** Called by requireRole_ (Code.gs) whenever it re-reads the account. */
function featSessionRevoked_(user) {
  try {
    var at = Number(featProps_().getProperty(featRevokeProp_(user.username)) || 0);
    if (!at) return false;
    var issued = Number(user.featIssuedAt) || Number(user.sessionExpiresAt) - 21600 * 1000;
    return issued < at;
  } catch (e) {
    return false;
  }
}

function changeMyPassword(currentPassword, newPassword, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var cache = CacheService.getScriptCache();
    var key = 'feat_pwchg_' + String(me.username).toLowerCase().substring(0, 60);
    var tries = Number(cache.get(key) || 0);
    if (tries >= 5) throw new Error('ลองหลายครั้งเกินไป กรุณารอ 10 นาที');
    var pw = featValidatePassword_(newPassword);
    return featWithLock_(function () {
      var sheet = featUsersSheet_();
      var u = featFindUser_(featReadUsers_(sheet), me.username);
      if (!u) throw new Error('ไม่พบบัญชีนี้');
      var stored = String(sheet.getRange(u.row, 2).getValue() || '');
      if (stored !== String(currentPassword == null ? '' : currentPassword)) {
        cache.put(key, String(tries + 1), 600);
        throw new Error('รหัสผ่านปัจจุบันไม่ถูกต้อง');
      }
      if (stored === pw) throw new Error('รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสเดิม');
      featWritePassword_(sheet, u.row, pw);
      featRevokeSessions_(u.username, sessionToken); // sign out other devices, keep this one
      cache.remove(key);
      featAudit_('USER_CHANGE_PASSWORD', me, 'Admin_Users', 'เปลี่ยนรหัสผ่านตัวเอง');
      return { success: true, message: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว' };
    });
  });
}

/* ------------------------------------------------------------------ */
/* 2. Nightly backup                                                    */
/* ------------------------------------------------------------------ */

function featBackupFolder_() {
  var props = featProps_();
  var id = props.getProperty('FEAT_BACKUP_FOLDER_ID');
  if (id) {
    try {
      var existing = DriveApp.getFolderById(id);
      if (!existing.isTrashed()) return existing;
    } catch (e) {}
  }
  var folder = DriveApp.createFolder('ACE LIVE Backups');
  props.setProperty('FEAT_BACKUP_FOLDER_ID', folder.getId());
  return folder;
}

function featRunBackup_() {
  var settings = featGetSettings_();
  var folder = featBackupFolder_();
  var source = DriveApp.getFileById(SPREADSHEET_ID);
  var name = 'ACE LIVE Backup ' + featFormat_(new Date(), 'yyyy-MM-dd HHmm');
  var copy = source.makeCopy(name, folder);
  var cutoff = Date.now() - Math.max(1, settings.backupKeepDays) * 86400000;
  var removed = 0;
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (f.getId() !== copy.getId() && /^ACE LIVE Backup /.test(f.getName()) && f.getDateCreated().getTime() < cutoff) {
      f.setTrashed(true);
      removed++;
    }
  }
  featProps_().setProperty('FEAT_BACKUP_LAST', new Date().toISOString() + '|' + copy.getId());
  featAudit_('BACKUP', null, 'Drive', 'สำรอง ' + name + ' ลบไฟล์เก่า ' + removed + ' ไฟล์');
  return { name: name, url: copy.getUrl(), removed: removed };
}

function runBackupNow(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var r = featRunBackup_();
    return { success: true, message: 'สำรองข้อมูลแล้ว: ' + r.name, backup: r };
  });
}

function listBackups(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var folder = featBackupFolder_();
    var list = [];
    var files = folder.getFiles();
    while (files.hasNext()) {
      var f = files.next();
      list.push({ name: f.getName(), url: f.getUrl(), created: f.getDateCreated().toISOString() });
    }
    list.sort(function (a, b) {
      return a.created < b.created ? 1 : -1;
    });
    return { success: true, folderUrl: folder.getUrl(), backups: list.slice(0, 60) };
  });
}

/* ------------------------------------------------------------------ */
/* 3. Edit history + anomaly checks                                     */
/* ------------------------------------------------------------------ */

/**
 * Typical daily amount for a VJ row this month, excluding the day being edited.
 * Uses the median of positive amounts so one odd day doesn't skew it.
 */
function featTypicalAmount_(rowValues, dayCols, excludeDay) {
  // rowValues: a raw sheet row (with dayCols = {day: column}) or a {day: value} map (dayCols null).
  var nums = [];
  for (var d in dayCols || rowValues) {
    if (+d === +excludeDay) continue;
    var n = featNum_(dayCols ? rowValues[dayCols[d]] : rowValues[d]);
    if (n !== null && n > 0) nums.push(n);
  }
  if (nums.length < 3) return null;
  nums.sort(function (a, b) {
    return a - b;
  });
  var mid = Math.floor(nums.length / 2);
  return nums.length % 2 ? nums[mid] : (nums[mid - 1] + nums[mid]) / 2;
}

/** Returns a Thai warning, or '' when the amount looks normal. */
function featAnomalyReason_(amount, typical) {
  if (amount === null || typical === null || typical < 100) return '';
  if (amount >= typical * 5 && amount - typical >= 1000) {
    var ratio = amount / typical;
    var zeros = ratio >= 8 && ratio <= 12 ? ' (อาจพิมพ์ 0 เกินมา 1 ตัว)' : '';
    return 'สูงกว่าปกติ ' + ratio.toFixed(1) + ' เท่า (ปกติประมาณ ' + featFmt_(typical) + ')' + zeros;
  }
  if (amount > 0 && amount <= typical / 5) {
    return 'ต่ำกว่าปกติมาก (ปกติประมาณ ' + featFmt_(typical) + ')';
  }
  return '';
}

/**
 * Called by saveDailyDataImpl_ (Code.gs) just before the sheet write.
 * Returns the changed cells and anomaly warnings; never throws.
 */
function featuresPrepareDailyAudit_(sheet, currentData, cols, dateColIndex, patches, teamName, day) {
  try {
    var lastCol = currentData.length ? currentData[0].length : 0;
    var dayCols = featDayCols_(currentData, cols, lastCol);
    var changes = [],
      anomalies = [];
    patches.forEach(function (p) {
      var rowValues = currentData[p.row - 1] || [];
      var oldVal = rowValues[p.col - 1];
      var oldText = oldVal == null ? '' : String(oldVal);
      var newText = p.value == null ? '' : String(p.value);
      var vj = String(rowValues[cols.vjCol] || '').trim();
      var isMcRow = !vj || isHeaderOrReserved_(vj) || isTotalRow_(vj);
      var note = '';
      if (!isMcRow) {
        var amount = featNum_(p.value);
        var reason = featAnomalyReason_(amount, featTypicalAmount_(rowValues, dayCols, day));
        if (reason) {
          anomalies.push({ vjName: vj, row: p.row, value: amount, reason: reason });
          note = '⚠️ ' + reason;
        }
      }
      if (oldText !== newText) {
        changes.push({
          vj: isMcRow ? 'MC (' + teamName + ')' : vj,
          oldValue: oldText,
          newValue: newText,
          kind: oldText === '' ? 'NEW' : 'EDIT',
          note: note
        });
      }
    });
    return { sheetName: sheet.getName(), day: day, team: teamName, changes: changes, anomalies: anomalies };
  } catch (e) {
    return null;
  }
}

function featEditSheet_(ss) {
  var sheet = ss.getSheetByName(FEAT_EDIT_SHEET_);
  if (!sheet) {
    sheet = ss.insertSheet(FEAT_EDIT_SHEET_);
    sheet.appendRow(['Timestamp', 'User', 'Month', 'Day', 'Team', 'VJ / Row', 'Old', 'New', 'Type', 'Note', 'Platform']);
    sheet.getRange('A1:K1').setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  } else if (sheet.getLastColumn() < 11 || !sheet.getRange(1, 11).getValue()) {
    sheet.getRange(1, 11).setValue('Platform').setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
  }
  return sheet;
}

/** Called by saveDailyDataImpl_ after a successful write (script lock still held). */
function featuresCommitDailyAudit_(ss, audit, user) {
  try {
    if (!audit || !audit.changes.length) return;
    var now = featFormat_(new Date(), 'yyyy-MM-dd HH:mm:ss');
    var who = String((user && (user.name || user.username)) || 'System');
    var rows = audit.changes.map(function (c) {
      return [
        now,
        sheetText_(who, 200),
        sheetText_(audit.sheetName, 50),
        Number(audit.day) || audit.day,
        sheetText_(String(audit.team), 200),
        sheetText_(String(c.vj), 200),
        sheetText_(c.oldValue, 100),
        sheetText_(c.newValue, 100),
        c.kind,
        sheetText_(c.note, 300),
        appPlatform_ || '-'
      ];
    });
    var sheet = featEditSheet_(ss);
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 11).setValues(rows);
  } catch (e) {
    Logger.log('Edit history error: ' + e);
  }
}

/**
 * Edit history for the history page. filters = {month, team, vj, editsOnly, limit}.
 * SUPER_ADMIN sees all teams; MC/OP see only their teams.
 */
function getEditHistory(filters, sessionToken) {
  return featRun_(sessionToken, function () {
    var scope = mcAccessScope_(requireRole_(sessionToken, 'ADMIN'));
    filters = filters || {};
    var limit = Math.max(1, Math.min(1000, Number(filters.limit) || 300));
    var sheet = openAppSpreadsheet_().getSheetByName(FEAT_EDIT_SHEET_);
    if (!sheet || sheet.getLastRow() < 2) return { success: true, rows: [] };
    var last = sheet.getLastRow();
    var start = Math.max(2, last - 5000 + 1);
    var data = sheet.getRange(start, 1, last - start + 1, 10).getDisplayValues();
    var month = String(filters.month || '').trim().toUpperCase();
    var team = String(filters.team || '').trim().toLowerCase();
    var vj = String(filters.vj || '').trim().toLowerCase();
    var out = [];
    for (var i = data.length - 1; i >= 0 && out.length < limit; i--) {
      var r = data[i];
      if (!mcCanSeeTeam_(scope, r[4])) continue;
      if (month && String(r[2]).toUpperCase() !== month) continue;
      if (team && String(r[4]).toLowerCase() !== team) continue;
      if (vj && String(r[5]).toLowerCase().indexOf(vj) < 0) continue;
      if (filters.editsOnly && r[8] !== 'EDIT') continue;
      out.push({
        time: r[0],
        user: r[1],
        month: r[2],
        day: r[3],
        team: r[4],
        vj: r[5],
        oldValue: r[6],
        newValue: r[7],
        type: r[8],
        note: r[9]
      });
    }
    return { success: true, rows: out };
  });
}

/**
 * Pre-save check for the daily entry form. payload is the same object passed to saveDailyData.
 * Returns { anomalies: [{vjName, value, reason}] } without writing anything.
 */
function checkDailyAnomalies(payload, sessionToken) {
  return featRun_(sessionToken, function () {
    requireDailyEntryAdmin_(sessionToken);
    payload = payload || {};
    var sheet = getTargetSheet_(payload.targetSheetName || payload.sheetName);
    if (!sheet) return { success: true, anomalies: [] };
    var parsed = featParseMonth_(sheet);
    // McTools.gs: configurable thresholds (per team, on/off) when that file is installed.
    if (typeof mcAnomalyCheck_ === 'function') return mcAnomalyCheck_(payload, parsed);
    var byRow = {};
    parsed.vjs.forEach(function (v) {
      byRow[v.row] = v;
    });
    var anomalies = [];
    (payload.vjs || []).slice(0, 1000).forEach(function (item) {
      var v = byRow[Number(item && item.row)];
      if (!v) return;
      var amount = featNum_(item.value);
      var reason = featAnomalyReason_(
        amount,
        featTypicalAmount_(v.days, null, payload.date)
      );
      if (reason) anomalies.push({ vjName: v.vj, row: v.row, value: amount, reason: reason });
    });
    return { success: true, anomalies: anomalies };
  });
}

/* ------------------------------------------------------------------ */
/* 4 + 5. Reminders and summaries (LINE + email)                        */
/* ------------------------------------------------------------------ */

function featBool_(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  return value === 'true';
}

function featGetSettings_() {
  var p = featProps_().getProperties();
  var d = FEAT_DEFAULTS_;
  var hour = function (v, def, max) {
    var n = parseInt(v, 10);
    return isFinite(n) && n >= 0 && n <= max ? n : def;
  };
  return {
    reportEmails: p.FEAT_REPORT_EMAILS || d.reportEmails,
    reminderEnabled: featBool_(p.FEAT_REMINDER_ENABLED, d.reminderEnabled),
    reminderHour: hour(p.FEAT_REMINDER_HOUR, d.reminderHour, 7),
    reminderLine: featBool_(p.FEAT_REMINDER_LINE, d.reminderLine),
    reminderEmail: featBool_(p.FEAT_REMINDER_EMAIL, d.reminderEmail),
    dailySummaryEnabled: featBool_(p.FEAT_DAILY_SUMMARY_ENABLED, d.dailySummaryEnabled),
    dailySummaryHour: hour(p.FEAT_DAILY_SUMMARY_HOUR, d.dailySummaryHour, 23),
    weeklySummaryEnabled: featBool_(p.FEAT_WEEKLY_SUMMARY_ENABLED, d.weeklySummaryEnabled),
    summaryLine: featBool_(p.FEAT_SUMMARY_LINE, d.summaryLine),
    summaryEmail: featBool_(p.FEAT_SUMMARY_EMAIL, d.summaryEmail),
    summaryShowResigned: featBool_(p.FEAT_SUMMARY_SHOW_RESIGNED, d.summaryShowResigned),
    backupEnabled: featBool_(p.FEAT_BACKUP_ENABLED, d.backupEnabled),
    backupHour: hour(p.FEAT_BACKUP_HOUR, d.backupHour, 23),
    backupKeepDays: Math.max(1, Math.min(365, parseInt(p.FEAT_BACKUP_KEEP_DAYS, 10) || d.backupKeepDays))
  };
}

function featEmailList_(text) {
  var list = String(text || '')
    .split(/[\s,;]+/)
    .map(function (e) {
      return e.trim().toLowerCase();
    })
    .filter(Boolean);
  list.forEach(function (e) {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw new Error('อีเมลไม่ถูกต้อง: ' + e);
  });
  if (list.length > 50) throw new Error('ใส่อีเมลได้ไม่เกิน 50 รายการ');
  return list;
}

function getAutomationSettings(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var s = featGetSettings_();
    var props = featProps_();
    var lastBackup = String(props.getProperty('FEAT_BACKUP_LAST') || '').split('|')[0];
    s.lastBackup = lastBackup || '';
    s.lineConfigured = !!(
      props.getProperty('LINE_CHANNEL_ACCESS_TOKEN') && props.getProperty('LINE_TO')
    );
    s.triggerInstalled = featTriggerInstalled_();
    s.jobStatus = featJobStatus_();
    s.emailQuotaRemaining = (function () {
      try {
        return MailApp.getRemainingDailyQuota();
      } catch (e) {
        return null;
      }
    })();
    return { success: true, settings: s };
  });
}

function saveAutomationSettings(settings, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    settings = settings || {};
    var emails = featEmailList_(settings.reportEmails);
    var b = function (v) {
      return v ? 'true' : 'false';
    };
    var h = function (v, def, max) {
      var n = parseInt(v, 10);
      return String(isFinite(n) && n >= 0 && n <= max ? n : def);
    };
    featProps_().setProperties({
      FEAT_REPORT_EMAILS: emails.join(','),
      FEAT_REMINDER_ENABLED: b(settings.reminderEnabled),
      FEAT_REMINDER_HOUR: h(settings.reminderHour, 7, 7),
      FEAT_REMINDER_LINE: b(settings.reminderLine),
      FEAT_REMINDER_EMAIL: b(settings.reminderEmail),
      FEAT_DAILY_SUMMARY_ENABLED: b(settings.dailySummaryEnabled),
      FEAT_DAILY_SUMMARY_HOUR: h(settings.dailySummaryHour, 8, 23),
      FEAT_WEEKLY_SUMMARY_ENABLED: b(settings.weeklySummaryEnabled),
      FEAT_SUMMARY_LINE: b(settings.summaryLine),
      FEAT_SUMMARY_EMAIL: b(settings.summaryEmail),
      FEAT_SUMMARY_SHOW_RESIGNED: b(settings.summaryShowResigned),
      FEAT_BACKUP_ENABLED: b(settings.backupEnabled),
      FEAT_BACKUP_HOUR: h(settings.backupHour, 2, 23),
      FEAT_BACKUP_KEEP_DAYS: String(Math.max(1, Math.min(365, parseInt(settings.backupKeepDays, 10) || 30)))
    });
    var anyOn = settings.reminderEnabled || settings.dailySummaryEnabled || settings.weeklySummaryEnabled || settings.backupEnabled;
    var trigger = anyOn ? featEnsureTrigger_() : false;
    featAudit_('AUTOMATION_SETTINGS', me, 'Script Properties', 'อัปเดตการแจ้งเตือน/สรุป/สำรองข้อมูล');
    return {
      success: true,
      message: 'บันทึกการตั้งค่าแล้ว' + (anyOn && !trigger ? ' (ยังติดตั้งตัวตั้งเวลาไม่สำเร็จ)' : ''),
      triggerInstalled: featTriggerInstalled_()
    };
  });
}

function featTriggerInstalled_() {
  try {
    return ScriptApp.getProjectTriggers().some(function (t) {
      return t.getHandlerFunction() === 'featuresHourlyWorker_';
    });
  } catch (e) {
    return false;
  }
}

function featEnsureTrigger_() {
  try {
    if (featTriggerInstalled_()) return true;
    ScriptApp.newTrigger('featuresHourlyWorker_').timeBased().everyHours(1).create();
    return true;
  } catch (e) {
    Logger.log('Trigger install failed: ' + e);
    return false;
  }
}

function installFeatureTriggers(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    return { success: featEnsureTrigger_(), triggerInstalled: featTriggerInstalled_() };
  });
}

/**
 * Run ONCE from the Apps Script editor as the deployment owner. It asks Google for the
 * Drive / Mail / external-request permissions the new jobs need and installs the trigger.
 */
function authorizeFeatures() {
  // Safe to call from anywhere: it only requests permissions, records the UrlFetch flag and
  // installs one idempotent hourly trigger. Every job stays off until SUPER_ADMIN enables it.
  DriveApp.getFileById(SPREADSHEET_ID).getName();
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch('https://www.google.com/generate_204', { muteHttpExceptions: true });
  featProps_().setProperty('CHAT_URLFETCH_AUTHORIZED', 'true');
  featEnsureTrigger_();
  // Also the on-edit trigger that refreshes caches when someone edits the sheet directly.
  try {
    if (typeof setupPerformanceCacheTrigger_ === 'function') setupPerformanceCacheTrigger_();
  } catch (e) {
    Logger.log('Edit trigger not installed: ' + e);
  }
  Logger.log('อนุญาตสิทธิ์และติดตั้งตัวตั้งเวลาแล้ว');
  return 'อนุญาตสิทธิ์และติดตั้งตัวตั้งเวลาแล้ว';
}

var FEAT_JOBS_ = {
  backup: 'สำรองข้อมูล',
  reminder: 'เตือนทีมที่ยังไม่ส่งยอด',
  daily: 'สรุปรายวัน',
  weekly: 'สรุปรายสัปดาห์'
};

/** Short Thai summary of a job result, plus whether anything failed. */
function featDescribeResult_(result) {
  var parts = [],
    failed = false;
  var channel = function (label, r) {
    if (!r) return;
    if (r.skipped) parts.push(label + ': ' + r.skipped);
    else parts.push(label + ': ส่ง ' + (r.sent || 0));
    if (r.error || (r.errors && r.errors.length)) {
      failed = true;
      parts.push(label + ' ผิดพลาด ' + String(r.error || r.errors.join(', ')).substring(0, 150));
    }
  };
  if (result && typeof result === 'object') {
    if (result.name && result.url) parts.push('ไฟล์ ' + result.name + (result.removed ? ' · ลบของเก่า ' + result.removed : ''));
    if (result.skipped) parts.push(String(result.skipped));
    channel('LINE', result.line);
    channel('อีเมล', result.email);
  }
  return { ok: !failed, text: parts.join(' · ') || 'ทำงานแล้ว' };
}

/** Last run of each job, shown on the automation page. */
function featRecordJob_(kind, ok, text, trigger) {
  try {
    featProps_().setProperty(
      'FEAT_LAST_' + kind.toUpperCase(),
      JSON.stringify({ at: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'), ok: !!ok, text: String(text || '').substring(0, 300), by: trigger || 'auto' })
    );
  } catch (e) {}
}

function featJobStatus_() {
  var props = featProps_().getProperties(),
    out = {};
  Object.keys(FEAT_JOBS_).forEach(function (k) {
    try {
      out[k] = JSON.parse(props['FEAT_LAST_' + k.toUpperCase()] || 'null');
    } catch (e) {
      out[k] = null;
    }
  });
  return out;
}

/** Run one job with error capture; never throws. */
function featRunJob_(kind, trigger) {
  var fn = { backup: featRunBackup_, reminder: featSendReminder_, daily: featSendDailySummary_, weekly: featSendWeeklySummary_ }[kind];
  try {
    var result = fn();
    var d = featDescribeResult_(result);
    featRecordJob_(kind, d.ok, d.text, trigger);
    if (!d.ok) featAudit_('AUTOMATION_ERROR', null, kind, d.text);
    return { ok: d.ok, result: result, text: d.text };
  } catch (e) {
    var msg = String(e && e.message ? e.message : e);
    featRecordJob_(kind, false, msg, trigger);
    try {
      featAudit_('AUTOMATION_ERROR', null, kind, msg);
    } catch (e2) {}
    return { ok: false, error: msg, text: msg };
  }
}

/**
 * Hourly trigger. Each job runs once per day at its hour or, if Google skipped or delayed that
 * hour's trigger, at the next run the same day. A failed job is retried once an hour later.
 * The 08:00 reminder only runs before the cutoff, so it never fires after the deadline.
 */
function featuresHourlyWorker_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  var jobs = [];
  try {
    var s = featGetSettings_();
    var now = new Date();
    var p = featParts_(now);
    var today = featFormat_(now, 'yyyy-MM-dd');
    var props = featProps_();
    var due = function (kind, enabled, hour, until) {
      if (!enabled || p.h < hour || (until != null && p.h >= until)) return false;
      var key = 'FEAT_RAN_' + kind.toUpperCase();
      var mark = String(props.getProperty(key) || '');
      if (mark === today || mark === today + '|retry') return false;
      props.setProperty(key, mark === today + '|failed' ? today + '|retry' : today);
      return true;
    };
    if (due('backup', s.backupEnabled, s.backupHour)) jobs.push('backup');
    if (due('reminder', s.reminderEnabled, s.reminderHour, 8)) jobs.push('reminder');
    if (due('daily', s.dailySummaryEnabled, s.dailySummaryHour)) jobs.push('daily');
    // Weekly summary: Monday (ISO day 1) at the daily-summary hour.
    if (p.dow === 1 && due('weekly', s.weeklySummaryEnabled, s.dailySummaryHour)) jobs.push('weekly');
  } finally {
    lock.releaseLock();
  }
  jobs.forEach(function (kind) {
    var r = withAppRequest_('feat-worker', function () {
      return featRunJob_(kind, 'auto');
    });
    if (r && !r.ok) {
      var key = 'FEAT_RAN_' + kind.toUpperCase();
      var today = featFormat_(new Date(), 'yyyy-MM-dd');
      // First failure today: allow one retry on the next hourly run.
      if (featProps_().getProperty(key) === today) featProps_().setProperty(key, today + '|failed');
    }
  });
  try { withAppRequest_('feat-worker', ttpPrefetch_); } catch (e) { console.warn('TikTok cards: ' + e); }
}

/** LINE push to the recipients configured on the existing notification settings page. */
function featSendLine_(text) {
  var props = featProps_();
  if (props.getProperty('LINE_ENABLED') === 'false') return { sent: 0, skipped: 'LINE ปิดอยู่' };
  var token = String(props.getProperty('LINE_CHANNEL_ACCESS_TOKEN') || '').trim();
  var to = String(props.getProperty('LINE_TO') || '').split(/[\s,;]+/).filter(Boolean);
  if (!token || !to.length) return { sent: 0, skipped: 'ยังไม่ได้ตั้งค่า LINE' };
  var sent = 0,
    errors = [];
  to.forEach(function (recipient) {
    try {
      var res = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
        method: 'post',
        contentType: 'application/json',
        headers: { Authorization: 'Bearer ' + token },
        payload: JSON.stringify({ to: recipient, messages: [{ type: 'text', text: String(text).substring(0, 4900) }] }),
        muteHttpExceptions: true
      });
      if (res.getResponseCode() < 300) sent++;
      else errors.push('HTTP ' + res.getResponseCode());
    } catch (e) {
      errors.push(String(e.message || e));
    }
  });
  return { sent: sent, errors: errors };
}

function featSendEmail_(subject, text, html) {
  var list = featEmailList_(featGetSettings_().reportEmails);
  if (!list.length) return { sent: 0, skipped: 'ยังไม่ได้ใส่อีเมลผู้รับ' };
  var quota = null;
  try {
    quota = MailApp.getRemainingDailyQuota();
  } catch (e) {}
  if (quota !== null && quota < list.length) return { sent: 0, error: 'โควตาอีเมลวันนี้เหลือ ' + quota + ' ฉบับ ไม่พอส่ง ' + list.length + ' คน' };
  try {
    MailApp.sendEmail({ to: list.join(','), subject: subject, body: text, htmlBody: html, name: 'ACE LIVE Tracking' });
  } catch (e) {
    return { sent: 0, error: String(e && e.message ? e.message : e) };
  }
  return { sent: list.length };
}

function featEsc_(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/**
 * Submission status of a day. A team is "pending" when none of its VJs has a figure yet and
 * "partial" when some VJs still have an empty cell (OFF/HOLIDAY count as sent). Unscoped:
 * for scheduled jobs only.
 */
function featPendingTeams_(day) {
  var ss = openAppSpreadsheet_();
  var sheet = featSheetForDate_(ss, day);
  if (!sheet) return { sheetName: '', day: featParts_(day).d, pending: [], partial: [], submitted: [], missingVjs: 0 };
  var parsed = featParseMonth_(sheet);
  var d = featParts_(day).d;
  var col = parsed.dayCols[d];
  var teams = {},
    order = [];
  var showResigned = featGetSettings_().summaryShowResigned;
  parsed.vjs.forEach(function (v) {
    // Resigned VJs count only through their last recorded day this month.
    if (!showResigned && featIsResignedVj_(v.vj) && d > featVjLastDay_(v)) return;
    if (!teams[v.team]) {
      teams[v.team] = { team: v.team, sent: 0, missing: [] };
      order.push(v.team);
    }
    var raw = col === undefined ? '' : v.days[d];
    if (raw !== '' && raw !== null && raw !== undefined && String(raw).trim() !== '') teams[v.team].sent++;
    else teams[v.team].missing.push(v.vj);
  });
  var mcOf = function (t) {
    try {
      return getMCNameFromTeamData_(ss, t) || '';
    } catch (e) {
      return '';
    }
  };
  var pending = [],
    partial = [],
    submitted = [],
    missingVjs = 0;
  order.forEach(function (t) {
    var x = teams[t];
    missingVjs += x.missing.length;
    if (!x.sent) pending.push({ team: t, mc: mcOf(t), vjs: x.missing });
    else if (x.missing.length) partial.push({ team: t, mc: mcOf(t), vjs: x.missing });
    else submitted.push(t);
  });
  return { sheetName: sheet.getName(), day: d, pending: pending, partial: partial, submitted: submitted, missingVjs: missingVjs };
}

/** "ชื่อ1, ชื่อ2 ... +N" for LINE/email. */
function featNameList_(names, max) {
  max = max || 12;
  var shown = names.slice(0, max).join(', ');
  return names.length > max ? shown + ' และอีก ' + (names.length - max) + ' คน' : shown;
}

function featSendReminder_() {
  var s = featGetSettings_();
  var day = featOpenDay_();
  var r = featPendingTeams_(day);
  if (!r.pending.length && !r.partial.length) return { sent: false, skipped: 'ทุกทีมส่งยอดครบแล้ว' };
  var dateLabel = featFormat_(day, 'd/M/yyyy');
  var text = [
    '⏰ ACE LIVE — เตือนส่งยอดก่อนตัดรอบ 08:00',
    'ยอดวันที่ ' + dateLabel,
    'ยังไม่ส่งทั้งทีม ' + r.pending.length + ' ทีม · ส่งไม่ครบ ' + r.partial.length + ' ทีม · VJ ที่ยังไม่มียอด ' + r.missingVjs + ' คน'
  ];
  if (r.pending.length) {
    text.push('', '❌ ยังไม่ส่งทั้งทีม');
    r.pending.forEach(function (p, i) {
      text.push(i + 1 + '. ' + p.team + (p.mc ? ' (MC: ' + p.mc + ')' : '') + ' — ' + p.vjs.length + ' คน');
    });
  }
  if (r.partial.length) {
    text.push('', '⚠️ ส่งแล้วแต่ยังขาด VJ');
    r.partial.forEach(function (p, i) {
      text.push(i + 1 + '. ' + p.team + (p.mc ? ' (MC: ' + p.mc + ')' : '') + ': ' + featNameList_(p.vjs));
    });
  }
  text = text.join('\n');
  var result = {};
  if (s.reminderLine) result.line = featSendLine_(text);
  if (s.reminderEmail) {
    var rows = function (list, withNames) {
      return list
        .map(function (p) {
          return '<li><b>' + featEsc_(p.team) + '</b>' + (p.mc ? ' — MC: ' + featEsc_(p.mc) : '') +
            (withNames ? '<br><span style="color:#6b21a8">' + featEsc_(featNameList_(p.vjs, 40)) + '</span>' : ' (' + p.vjs.length + ' คน)') + '</li>';
        })
        .join('');
    };
    var html =
      '<div style="font-family:sans-serif;max-width:640px"><h3>⏰ เตือนส่งยอดก่อนตัดรอบ 08:00</h3><p>ยอดวันที่ <b>' + featEsc_(dateLabel) +
      '</b> · VJ ที่ยังไม่มียอด <b>' + r.missingVjs + '</b> คน</p>' +
      (r.pending.length ? '<h4>❌ ยังไม่ส่งทั้งทีม (' + r.pending.length + ')</h4><ol>' + rows(r.pending, false) + '</ol>' : '') +
      (r.partial.length ? '<h4>⚠️ ส่งแล้วแต่ยังขาด VJ (' + r.partial.length + ')</h4><ol>' + rows(r.partial, true) + '</ol>' : '') +
      '</div>';
    result.email = featSendEmail_('[ACE LIVE] ยังไม่ส่งยอด ' + (r.pending.length + r.partial.length) + ' ทีม (' + dateLabel + ')', text, html);
  }
  return result;
}

/** Totals per VJ/team for a date range (inclusive), across monthly sheets. Unscoped. */
function featCollectRange_(start, end) {
  var ss = openAppSpreadsheet_();
  var byVj = {},
    byTeam = {},
    byDay = {},
    total = 0;
  for (var day = start; day.getTime() <= end.getTime(); day = featAddDays_(day, 1)) {
    var sheet = featSheetForDate_(ss, day);
    var label = featFormat_(day, 'yyyy-MM-dd');
    byDay[label] = 0;
    if (!sheet) continue;
    var parsed = featParseMonth_(sheet);
    var d = featParts_(day).d;
    parsed.vjs.forEach(function (v) {
      var n = featNum_(v.days[d]);
      var key = v.team + '\u0000' + v.vj;
      if (!byVj[key]) byVj[key] = { team: v.team, vj: v.vj, total: 0, days: {} };
      if (n === null) return;
      byVj[key].total += n;
      byVj[key].days[label] = n;
      byTeam[v.team] = (byTeam[v.team] || 0) + n;
      byDay[label] += n;
      total += n;
    });
  }
  return { byVj: byVj, byTeam: byTeam, byDay: byDay, total: total };
}

function featTop_(map, n) {
  return Object.keys(map)
    .map(function (k) {
      return map[k];
    })
    .filter(function (x) {
      return x.total > 0;
    })
    .sort(function (a, b) {
      return b.total - a.total;
    })
    .slice(0, n);
}

/** Last day of the month with any value for this VJ row (0 = none). */
function featVjLastDay_(v) {
  var last = 0;
  for (var d in v.days) {
    var raw = v.days[d];
    if (raw !== '' && raw !== null && raw !== undefined && String(raw).trim() !== '') last = Math.max(last, Number(d));
  }
  return last;
}

function featIsResignedVj_(name) {
  try {
    var key = String(name || '').trim().replace(/^@/, '').toLowerCase();
    return !!key && getVJInactiveStatusMap_()[key] === true;
  } catch (e) {
    return false;
  }
}

function featSummaryReport_(start, end, title) {
  // Daily summary hides resigned VJs; longer summaries keep them marked.
  var isDaily = Math.round((end - start) / 86400000) === 0;
  // Backend switch (SUPER_ADMIN): show resigned VJs in the daily summary, marked.
  var hideResigned = isDaily && !featGetSettings_().summaryShowResigned;
  var range = featCollectRange_(start, end);
  var prevLen = Math.round((end - start) / 86400000) + 1;
  var prev = featCollectRange_(featAddDays_(start, -prevLen), featAddDays_(start, -1));
  var change = prev.total ? ((range.total - prev.total) / prev.total) * 100 : null;
  var teams = Object.keys(range.byTeam)
    .map(function (t) {
      return { team: t, total: range.byTeam[t] };
    })
    .sort(function (a, b) {
      return b.total - a.total;
    });
  var topVjs = featTop_(range.byVj, 5)
    .filter(function (v) {
      v.resigned = featIsResignedVj_(v.vj);
      return true; // had a value in the period, so within their last recorded day
    })
    .slice(0, 5);
  var vjLabel = function (v) {
    return v.vj + (v.resigned ? ' (ลาออกแล้ว)' : '');
  };

  // Month forecast vs KPI for the month of `end`.
  var forecast = null;
  try {
    var sheet = featSheetForDate_(openAppSpreadsheet_(), end);
    if (sheet) forecast = featForecast_(sheet, { all: true, teams: {} });
  } catch (e) {}
  var behind = forecast
    ? forecast.vjs
        .filter(function (v) {
          return v.target > 0 && v.status === 'behind' && !(hideResigned && featIsResignedVj_(v.vj));
        })
        .slice(0, 10)
    : [];

  var period =
    featFormat_(start, 'd/M/yyyy') + (prevLen > 1 ? ' - ' + featFormat_(end, 'd/M/yyyy') : '');
  var changeText = change === null ? '' : ' (' + (change >= 0 ? '+' : '') + change.toFixed(1) + '% จากช่วงก่อน)';
  // Resigned VJs stay in the grand total; their share is also shown separately.
  var resignedVjs = Object.keys(range.byVj)
    .map(function (k) { return range.byVj[k]; })
    .filter(function (v) { return v.total > 0 && featIsResignedVj_(v.vj); })
    .sort(function (a, b) { return b.total - a.total; });
  var resignedTotal = resignedVjs.reduce(function (sum, v) { return sum + v.total; }, 0);
  var splitText = resignedTotal
    ? 'แยก: คนที่ยังทำงาน ' + featFmt_(range.total - resignedTotal) + ' · คนลาออก ' + featFmt_(resignedTotal) + ' (' + resignedVjs.length + ' คน)'
    : '';
  var text = ['📊 ACE LIVE — ' + title + ' ' + period, 'ยอดรวม: ' + featFmt_(range.total) + ' 💎' + changeText, '', '🏆 ทีมท็อป 5'];
  if (splitText) text.splice(2, 0, splitText);
  teams.slice(0, 5).forEach(function (t, i) {
    text.push(i + 1 + '. ' + t.team + ' ' + featFmt_(t.total));
  });
  text.push('', '⭐ VJ ท็อป 5');
  topVjs.forEach(function (v, i) {
    text.push(i + 1 + '. ' + vjLabel(v) + ' (' + v.team + ') ' + featFmt_(v.total));
  });
  if (forecast) {
    text.push(
      '',
      '🎯 คาดการณ์สิ้นเดือน ' +
        forecast.sheetName +
        ': ' +
        featFmt_(forecast.overall.projected) +
        (forecast.overall.target ? ' / เป้า ' + featFmt_(forecast.overall.target) + ' (' + forecast.overall.projectedPct + '%)' : '')
    );
  }
  if (behind.length) {
    text.push('', '⚠️ VJ ที่มีแนวโน้มไม่ถึงเป้า');
    behind.forEach(function (v) {
      text.push('- ' + v.vj + ' (' + v.team + ') คาด ' + v.projectedPct + '% ต้องทำวันละ ' + featFmt_(v.requiredPerDay));
    });
  }
  if (resignedVjs.length) {
    text.push('', '👋 สรุปคนลาออก (รวมอยู่ในยอดรวมแล้ว) ' + featFmt_(resignedTotal));
    resignedVjs.forEach(function (v) {
      text.push('- ' + v.vj + ' (' + v.team + ') ' + featFmt_(v.total));
    });
  }

  var row = function (cells) {
    return '<tr>' + cells.map(function (c) {
      return '<td style="padding:4px 10px;border-bottom:1px solid #eee">' + c + '</td>';
    }).join('') + '</tr>';
  };
  var html =
    '<div style="font-family:sans-serif;max-width:640px"><h2>📊 ' + featEsc_(title) + ' ' + featEsc_(period) + '</h2>' +
    '<p style="font-size:18px">ยอดรวม <b>' + featFmt_(range.total) + '</b> 💎' + featEsc_(changeText) + '</p>' +
    (splitText ? '<p>' + featEsc_(splitText) + '</p>' : '') +
    '<h3>🏆 ทีมท็อป 5</h3><table>' +
    teams.slice(0, 5).map(function (t, i) {
      return row([i + 1, featEsc_(t.team), featFmt_(t.total)]);
    }).join('') +
    '</table><h3>⭐ VJ ท็อป 5</h3><table>' +
    topVjs.map(function (v, i) {
      return row([i + 1, featEsc_(vjLabel(v)), featEsc_(v.team), featFmt_(v.total)]);
    }).join('') +
    '</table>' +
    (resignedVjs.length
      ? '<h3>👋 สรุปคนลาออก (รวมอยู่ในยอดรวมแล้ว) ' + featFmt_(resignedTotal) + '</h3><table>' +
        resignedVjs.map(function (v) {
          return row([featEsc_(v.vj), featEsc_(v.team), featFmt_(v.total)]);
        }).join('') + '</table>'
      : '') +
    (forecast
      ? '<h3>🎯 คาดการณ์สิ้นเดือน ' + featEsc_(forecast.sheetName) + '</h3><p>' + featFmt_(forecast.overall.projected) +
        (forecast.overall.target ? ' / เป้า ' + featFmt_(forecast.overall.target) + ' (' + forecast.overall.projectedPct + '%)' : '') + '</p>'
      : '') +
    (behind.length
      ? '<h3>⚠️ VJ ที่มีแนวโน้มไม่ถึงเป้า</h3><table>' +
        behind.map(function (v) {
          return row([featEsc_(v.vj), featEsc_(v.team), v.projectedPct + '%', 'ต้องทำวันละ ' + featFmt_(v.requiredPerDay)]);
        }).join('') + '</table>'
      : '') +
    '</div>';
  return { text: text.join('\n'), html: html, period: period, total: range.total };
}

function featDeliverSummary_(report, subject) {
  var s = featGetSettings_();
  var result = {};
  if (s.summaryEmail) result.email = featSendEmail_(subject, report.text, report.html);
  if (s.summaryLine) result.line = featSendLine_(report.text);
  return result;
}

function featSendDailySummary_() {
  var day = featLatestClosedDay_();
  var r = featSummaryReport_(day, day, 'สรุปยอดรายวัน');
  // Morning executive summary: also who has not sent the day's figures, and goal progress.
  [featSubmissionBlock_(day), featGoalSummaryBlock_(day)].forEach(function (block) {
    if (!block) return;
    r.text += '\n' + block.text;
    r.html = r.html.replace(/<\/div>$/, block.html + '</div>');
  });
  return featDeliverSummary_(r, '[ACE LIVE] สรุปยอดวันที่ ' + r.period);
}

function featSendWeeklySummary_() {
  // OpsExec.gs: same summary plus charts (email) and text bars (LINE).
  if (typeof opsWeeklySummary_ === 'function') return opsWeeklySummary_();
  var end = featLatestClosedDay_();
  var r = featSummaryReport_(featAddDays_(end, -6), end, 'สรุปยอดรายสัปดาห์');
  return featDeliverSummary_(r, '[ACE LIVE] สรุปยอดรายสัปดาห์ ' + r.period);
}

/** SUPER_ADMIN test button: kind = 'reminder' | 'daily' | 'weekly' | 'backup'. */
function runAutomationNow(kind, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (!Object.prototype.hasOwnProperty.call(FEAT_JOBS_, kind)) throw new Error('ไม่รู้จักงานนี้');
    var r = featRunJob_(kind, me.name || me.username);
    featAudit_('AUTOMATION_TEST', me, kind, r.text);
    return { success: r.ok, result: r.result, message: (r.ok ? 'ทำงานแล้ว: ' : 'ทำงานไม่สำเร็จ: ') + r.text, status: featJobStatus_() };
  });
}

/* ------------------------------------------------------------------ */
/* 6. Forecast, my performance, leaderboard + streak                    */
/* ------------------------------------------------------------------ */

function featProject_(mtd, target, closedDays, daysInMonth) {
  var remaining = Math.max(0, daysInMonth - closedDays);
  var avg = closedDays ? mtd / closedDays : 0;
  var projected = Math.round(mtd + avg * remaining);
  var out = {
    mtd: mtd,
    target: target,
    avgPerDay: Math.round(avg),
    projected: projected,
    remainingDays: remaining,
    mtdPct: target ? Math.round((mtd / target) * 100) : null,
    projectedPct: target ? Math.round((projected / target) * 100) : null,
    requiredPerDay: target && remaining ? Math.max(0, Math.ceil((target - mtd) / remaining)) : 0,
    status: 'no_target'
  };
  if (target) {
    if (mtd >= target) out.status = 'achieved';
    else if (projected >= target) out.status = 'on_track';
    else if (projected >= target * 0.9) out.status = 'at_risk';
    else out.status = 'behind';
  }
  return out;
}

function featForecast_(sheet, scope) {
  var parsed = featParseMonth_(sheet);
  var month = featSheetMonth_(sheet.getName());
  var dim = month ? featDaysInMonth_(month.y, month.m) : Object.keys(parsed.dayCols).length;
  var closed = month ? featClosedDaysInMonth_(month) : dim;
  var kpis = featKpiMap_(sheet.getName());
  var vjs = [],
    teams = {},
    overall = { mtd: 0, target: 0 };
  parsed.vjs.forEach(function (v) {
    if (!featCanSee_(scope, v.team, v.vj)) return;
    var mtd = 0;
    for (var d in v.days) {
      var n = featNum_(v.days[d]);
      if (n !== null) mtd += n;
    }
    var target = featKpiFor_(kpis, v.vj);
    var f = featProject_(mtd, target, closed, dim);
    f.vj = v.vj;
    f.team = v.team;
    vjs.push(f);
    if (!teams[v.team]) teams[v.team] = { team: v.team, mtd: 0, target: 0, vjCount: 0 };
    teams[v.team].mtd += mtd;
    teams[v.team].target += target;
    teams[v.team].vjCount++;
    overall.mtd += mtd;
    overall.target += target;
  });
  var teamList = Object.keys(teams).map(function (t) {
    var f = featProject_(teams[t].mtd, teams[t].target, closed, dim);
    f.team = t;
    f.vjCount = teams[t].vjCount;
    return f;
  });
  var order = { behind: 0, at_risk: 1, on_track: 2, achieved: 3, no_target: 4 };
  vjs.sort(function (a, b) {
    return order[a.status] - order[b.status] || (a.projectedPct || 0) - (b.projectedPct || 0);
  });
  teamList.sort(function (a, b) {
    return b.projected - a.projected;
  });
  return {
    sheetName: sheet.getName(),
    daysInMonth: dim,
    closedDays: closed,
    overall: featProject_(overall.mtd, overall.target, closed, dim),
    teams: teamList,
    vjs: vjs
  };
}

/** Month-end projection vs KPI for the teams/VJs the user may see. */
function getMonthForecast(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var scope = mcAccessScope_(requireRole_(sessionToken, 'TEAM_READ'));
    var sheet = featMonthSheetByName_(openAppSpreadsheet_(), monthName);
    var f = featForecast_(sheet, scope);
    f.success = true;
    return f;
  });
}

/**
 * Consecutive closed days (ending at the latest closed day) where the VJ reached the daily
 * goal: monthly KPI / days in month, or any diamonds when no KPI is set.
 */
function featStreaks_(ss, scope, endDay, maxDays) {
  var streak = {},
    alive = {},
    kpiCache = {};
  for (var i = 0; i < maxDays; i++) {
    var day = featAddDays_(endDay, -i);
    var sheet = featSheetForDate_(ss, day);
    if (!sheet) break;
    var parsed = featParseMonth_(sheet);
    var p = featParts_(day);
    var dim = featDaysInMonth_(p.y, p.m);
    var kpis = kpiCache[sheet.getName()] || (kpiCache[sheet.getName()] = featKpiMap_(sheet.getName()));
    var anyAlive = false;
    parsed.vjs.forEach(function (v) {
      var key = featKey_(v.vj);
      if (i === 0) {
        if (!featCanSee_(scope, v.team, v.vj)) return;
        alive[key] = true;
        streak[key] = 0;
      }
      if (!alive[key]) return;
      var n = featNum_(v.days[p.d]);
      var target = featKpiFor_(kpis, v.vj);
      var goal = target ? target / dim : 1;
      if (n !== null && n >= goal && n > 0) {
        streak[key]++;
        anyAlive = true;
      } else alive[key] = false;
    });
    if (i > 0 && !anyAlive) break;
  }
  return streak;
}

/**
 * Leaderboard. period = 'week' (last 7 closed days) or 'month' (month to date).
 * VJ accounts get only their own rank, not other people's figures.
 */
function getLeaderboard(period, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    var ss = openAppSpreadsheet_();
    var end = featLatestClosedDay_();
    var start =
      period === 'month' ? featDateOnly_(featParts_(end).y, featParts_(end).m, 1) : featAddDays_(end, -6);
    var range = featCollectRange_(start, end);
    var all = featTop_(range.byVj, 100000);
    var streaks = featStreaks_(ss, scope.vj ? { all: true, teams: {} } : scope, end, 62);
    var ranked = all.map(function (v, i) {
      return { rank: i + 1, vj: v.vj, team: v.team, total: v.total, streak: streaks[featKey_(v.vj)] || 0 };
    });
    var teams = Object.keys(range.byTeam)
      .map(function (t) {
        return { team: t, total: range.byTeam[t] };
      })
      .sort(function (a, b) {
        return b.total - a.total;
      })
      .map(function (t, i) {
        t.rank = i + 1;
        return t;
      });
    var base = {
      success: true,
      period: period === 'month' ? 'month' : 'week',
      from: featFormat_(start, 'yyyy-MM-dd'),
      to: featFormat_(end, 'yyyy-MM-dd'),
      participants: ranked.length
    };
    if (scope.vj) {
      base.me = ranked.filter(function (r) {
        return featCanSee_(scope, r.team, r.vj);
      })[0] || null;
      base.vjs = [];
      base.teams = [];
      return base;
    }
    base.vjs = ranked.filter(function (r) {
      return featCanSee_(scope, r.team, r.vj);
    }).slice(0, 100);
    base.teams = teams.filter(function (t) {
      return mcCanSeeTeam_(scope, t.team);
    });
    base.topStreaks = base.vjs
      .filter(function (r) {
        return r.streak > 0;
      })
      .sort(function (a, b) {
        return b.streak - a.streak;
      })
      .slice(0, 10);
    return base;
  });
}

/**
 * "My performance". VJ: own daily figures, forecast vs KPI, rank, streak, last months.
 * MC/OP/SUPER_ADMIN: their teams' forecast plus the days the MC was on duty.
 */
function getMyPerformance(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    var ss = openAppSpreadsheet_();
    var sheet = featMonthSheetByName_(ss, monthName);
    var parsed = featParseMonth_(sheet);
    var forecast = featForecast_(sheet, scope);
    var out = {
      success: true,
      role: user.role,
      name: user.name,
      sheetName: sheet.getName(),
      allSheets: getMonthlySheets_(ss).map(function (s) {
        return s.getName();
      }),
      forecast: forecast
    };

    if (scope.vj) {
      var mine = parsed.vjs.filter(function (v) {
        return featCanSee_(scope, v.team, v.vj);
      });
      out.linked = mine.length > 0;
      out.daily = {};
      mine.forEach(function (v) {
        for (var d in v.days) {
          var n = featNum_(v.days[d]);
          var raw = v.days[d] == null ? '' : String(v.days[d]).trim();
          out.daily[d] = n !== null ? (out.daily[d] || 0) + n : out.daily[d] != null ? out.daily[d] : raw;
        }
      });
      out.me = forecast.vjs[0] || null;
      out.history = featHistory_(ss, scope, sheet, 3);
      var board = featLeaderboardFor_(ss, scope, sheet);
      out.rank = board.rank;
      out.participants = board.participants;
      out.streak = board.streak;
      return out;
    }

    // MC view: days on duty (MC row contains the user's name) and team results those days.
    var ids = scope.identities || [featKey_(user.name), featKey_(user.username)];
    var duty = [];
    Object.keys(parsed.mcRows).forEach(function (team) {
      if (!mcCanSeeTeam_(scope, team)) return;
      var mcDays = (parsed.mcDays && parsed.mcDays[team]) || {};
      for (var d in parsed.dayCols) {
        var who = featKey_(mcDays[d]);
        if (!who || ids.indexOf(who) < 0) continue;
        var total = 0;
        parsed.vjs.forEach(function (v) {
          if (v.team !== team) return;
          var n = featNum_(v.days[d]);
          if (n !== null) total += n;
        });
        duty.push({ day: +d, team: team, total: total });
      }
    });
    duty.sort(function (a, b) {
      return a.day - b.day;
    });
    out.dutyDays = duty;
    out.dutyTotal = duty.reduce(function (s, x) {
      return s + x.total;
    }, 0);
    out.dutyAvg = duty.length ? Math.round(out.dutyTotal / duty.length) : 0;
    out.teamDaily = featTeamDaily_(parsed, scope);
    return out;
  });
}

function featTeamDaily_(parsed, scope) {
  var out = {};
  parsed.vjs.forEach(function (v) {
    if (!featCanSee_(scope, v.team, v.vj)) return;
    var t = out[v.team] || (out[v.team] = {});
    for (var d in v.days) {
      var n = featNum_(v.days[d]);
      if (n !== null) t[d] = (t[d] || 0) + n;
    }
  });
  return out;
}

function featHistory_(ss, scope, sheet, months) {
  var sheets = getMonthlySheets_(ss);
  var idx = -1;
  for (var i = 0; i < sheets.length; i++) if (sheets[i].getName() === sheet.getName()) idx = i;
  var out = [];
  for (var j = Math.max(0, idx - months); j <= idx; j++) {
    var p = featParseMonth_(sheets[j]);
    var kpis = featKpiMap_(sheets[j].getName());
    var total = 0,
      target = 0;
    p.vjs.forEach(function (v) {
      if (!featCanSee_(scope, v.team, v.vj)) return;
      for (var d in v.days) {
        var n = featNum_(v.days[d]);
        if (n !== null) total += n;
      }
      target += featKpiFor_(kpis, v.vj);
    });
    out.push({ month: sheets[j].getName(), total: total, target: target });
  }
  return out;
}

function featLeaderboardFor_(ss, scope, sheet) {
  var parsed = featParseMonth_(sheet);
  var totals = {};
  parsed.vjs.forEach(function (v) {
    var key = featKey_(v.vj);
    for (var d in v.days) {
      var n = featNum_(v.days[d]);
      if (n !== null) totals[key] = (totals[key] || 0) + n;
    }
    if (totals[key] === undefined) totals[key] = 0;
  });
  var mine = parsed.vjs.filter(function (v) {
    return featCanSee_(scope, v.team, v.vj);
  })[0];
  var keys = Object.keys(totals).sort(function (a, b) {
    return totals[b] - totals[a];
  });
  var res = { rank: null, participants: keys.length, streak: 0 };
  if (!mine) return res;
  var myKey = featKey_(mine.vj);
  res.rank = keys.indexOf(myKey) + 1;
  res.streak = featStreaks_(ss, scope, featLatestClosedDay_(), 62)[myKey] || 0;
  return res;
}

/* ------------------------------------------------------------------ */
/* Home-screen install                                                  */
/* ------------------------------------------------------------------ */

/** Called from doGet: meta tags so the app opens full-screen from a phone home screen. */
function featuresDecorateOutput_(output) {
  [
    ['mobile-web-app-capable', 'yes'],
    ['apple-mobile-web-app-capable', 'yes']
  ].forEach(function (tag) {
    try {
      output.addMetaTag(tag[0], tag[1]);
    } catch (e) {}
  });
  // Mobile app (GitHub Pages home-screen wrapper) embeds /exec in an iframe.
  try {
    output.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  } catch (e) {}
  try {
    var icon = featAppIconUrl_();
    if (icon) output.setFaviconUrl(icon);
  } catch (e) {}
  return output;
}

/* ACE logo: tab icon and installed-app icon unless App_Config app_icon_url sets another. */
var FEAT_DEFAULT_ICON_ = 'https://i.postimg.cc/brCBjNLY/424dd7460a4a5bc4c2f6af9bf82404f6.png';

function featAppIconUrl_() {
  var cached = CacheService.getScriptCache().get('feat_icon_url2');
  if (cached !== null) return cached;
  var url = '';
  try {
    var sheet = openAppSpreadsheet_().getSheetByName('App_Config');
    if (sheet && sheet.getLastRow()) {
      sheet
        .getRange(1, 1, sheet.getLastRow(), 2)
        .getDisplayValues()
        .forEach(function (r) {
          if (String(r[0]).trim().toLowerCase() === 'app_icon_url') url = String(r[1]).trim();
        });
    }
  } catch (e) {}
  if (!/^https:\/\/[^\s"'<>]+\.(png|ico)(\?[^\s"'<>]*)?$/i.test(url)) url = FEAT_DEFAULT_ICON_;
  CacheService.getScriptCache().put('feat_icon_url2', url, 3600);
  return url;
}

/* ------------------------------------------------------------------ */
/* 7. Profiles: photo + nickname + contact + note for VJ, USER, TEAM    */
/* ------------------------------------------------------------------ */

var FEAT_PROFILE_SHEET_ = 'Profiles';
var FEAT_PROFILE_HEADERS_ = ['Type', 'Key', 'Display Name', 'Image', 'Nickname', 'Contact', 'Note', 'Updated By', 'Updated At', 'Thumb'];
var FEAT_THUMB_MAX_ = 16000; // 96px avatar used by every page; the full photo stays in column D
var FEAT_PROFILE_TYPES_ = ['VJ', 'USER', 'TEAM'];
var FEAT_IMAGE_MAX_ = 45000; // a sheet cell holds 50,000 characters
// meen (2026-12-11): profile pictures come from the TikTok ID only. Uploaded photos already in the
// Profiles sheet are kept but ignored, and new uploads are refused. Set true to bring uploads back.
var FEAT_PROFILE_PHOTOS_ = false;

function featProfileSheet_(create) {
  var ss = openAppSpreadsheet_();
  var sheet = ss.getSheetByName(FEAT_PROFILE_SHEET_);
  if (!sheet && create) {
    sheet = ss.insertSheet(FEAT_PROFILE_SHEET_);
    sheet.getRange(1, 1, 1, FEAT_PROFILE_HEADERS_.length).setValues([FEAT_PROFILE_HEADERS_]);
    sheet.getRange(1, 1, 1, FEAT_PROFILE_HEADERS_.length).setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

/**
 * All stored profiles keyed "TYPE|key", with the small thumbnail only (never the full photo),
 * so the map stays small enough for CacheService and for page payloads.
 * Cached for 6 hours under its own revision: daily saves don't evict it, only saveProfile does.
 */
function featProfiles_() {
  var load = function () {
    var out = {};
    var sheet = featProfileSheet_(false);
    if (!sheet || sheet.getLastRow() < 2) return out;
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, FEAT_PROFILE_HEADERS_.length)
      .getValues()
      .forEach(function (r, i) {
        var type = String(r[0] || '').trim().toUpperCase();
        var key = featKey_(r[1]);
        if (FEAT_PROFILE_TYPES_.indexOf(type) < 0 || !key) return;
        var image = String(r[3] || ''),
          thumb = String(r[9] || '');
        if (!featValidImage_(thumb, FEAT_THUMB_MAX_)) thumb = featValidImage_(image) ? image : '';
        out[type + '|' + key] = {
          row: i + 2,
          type: type,
          key: key,
          displayName: String(r[2] || ''),
          image: FEAT_PROFILE_PHOTOS_ ? thumb : '',
          nickname: String(r[4] || ''),
          contact: String(r[5] || ''),
          note: String(r[6] || ''),
          updatedBy: String(r[7] || ''),
          updatedAt: r[8] instanceof Date ? featFormat_(r[8], 'yyyy-MM-dd HH:mm') : String(r[8] || '')
        };
      });
    return out;
  };
  var cached = function () {
    var key = 'feat_prof' + (FEAT_PROFILE_PHOTOS_ ? '_' : '_tt_') + featProfileRev_();
    var hit = typeof revenueCacheRead_ === 'function' ? revenueCacheRead_(key) : null;
    if (hit) return hit;
    var fresh = load();
    if (typeof revenueCacheWrite_ === 'function') revenueCacheWrite_(key, fresh, 21600);
    return fresh;
  };
  return typeof appMemo_ === 'function' ? appMemo_('feat_profiles', cached) : cached();
}

function featProfileRev_() {
  return featProps_().getProperty('FEAT_PROFILE_REV') || '0';
}

function featValidImage_(value, max) {
  var s = String(value || '');
  return !!s && s.length <= (max || FEAT_IMAGE_MAX_) && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s);
}

function featProfileImage_(type, key) {
  var p = featProfiles_()[type + '|' + featKey_(key)];
  return p && p.image ? p.image : '';
}

/**
 * Called from getVJProfilesMap_ (Code.gs): an uploaded VJ photo replaces the TikTok avatar,
 * so every existing page (KPI, dashboard, bonus, revenue, OP) shows it without other changes.
 */
function featuresApplyProfileImages_(map) {
  try {
    var profiles = featProfiles_();
    if (!Object.keys(profiles).length) return map;
    Object.keys(map).forEach(function (k) {
      var p = map[k];
      if (!p || p.featApplied) return;
      var image = '';
      [p.nameB, p.nameH, p.tiktokId && String(p.tiktokId).replace(/^@/, '')].some(function (name) {
        var hit = name && profiles['VJ|' + featKey_(name)];
        // A short reference instead of the photo itself: summary payloads list every VJ up to
        // three times, so inlining photos would add megabytes. The page resolves it from the
        // image map it already holds (getProfileImages, cached in the browser).
        if (hit && hit.image) image = featImageRef_('VJ', hit.key);
        return !!image;
      });
      if (image) p.profilePic = image;
      p.featApplied = true;
    });
  } catch (e) {}
  return map;
}

function featImageRef_(type, key) {
  return 'ace-img:' + type + ':' + encodeURIComponent(featKey_(key));
}

/** Turns an ace-img: reference back into the stored thumbnail (server-side consumers). */
function featResolveImageRef_(value) {
  var m = /^ace-img:(VJ|USER|TEAM):(.+)$/.exec(String(value || ''));
  if (!m) return String(value || '');
  try {
    return featProfileImage_(m[1], decodeURIComponent(m[2]));
  } catch (e) {
    return '';
  }
}

/** Called from getTeamProfileImages (Code.gs): an uploaded team logo wins over URL/TikTok. */
function featuresTeamLogo_(team) {
  try {
    return featProfileImage_('TEAM', team);
  } catch (e) {
    return '';
  }
}

/** Who may edit which profile. */
function featCanEditProfile_(user, scope, type, key, team) {
  if (featIsSuper_(user)) return true;
  if (type === 'USER') return featKey_(key) === featKey_(user.username);
  if (type === 'TEAM') return false;
  if (type === 'VJ') {
    if (scope.vj) return featCanSee_(scope, team || '', key);
    if (user.role === 'ADMIN') return !!team && mcCanSeeTeam_(scope, team);
  }
  return false;
}

/** VJ roster used by the profile page: current month sheet + master list. */
function featVjRoster_(scope) {
  var roster = {},
    out = [];
  try {
    var sheet = getTargetSheet_();
    if (sheet)
      featParseMonth_(sheet).vjs.forEach(function (v) {
        var k = featKey_(v.vj);
        if (!roster[k]) roster[k] = { name: v.vj, team: v.team, tiktokId: '' };
      });
  } catch (e) {}
  try {
    getVJMasterRows_().forEach(function (r) {
      var name = String(r[0] || '').trim();
      if (!name) return;
      var k = featKey_(name);
      if (!roster[k]) roster[k] = { name: name, team: String(r[1] || '').trim(), tiktokId: '' };
      roster[k].tiktokId = String(r[6] || '').trim();
      if (!roster[k].team) roster[k].team = String(r[1] || '').trim();
    });
  } catch (e) {}
  Object.keys(roster).forEach(function (k) {
    var v = roster[k];
    if (!featCanSee_(scope, v.team, v.name)) return;
    out.push(v);
  });
  out.sort(function (a, b) {
    return (a.team + a.name).localeCompare(b.team + b.name);
  });
  return out;
}

/** TikTok username without "@": letters, digits, "_" and ".", up to 24 characters. '' clears it. */
function featCleanTikTokId_(value) {
  var id = String(value == null ? '' : value).normalize('NFKC').trim().replace(/^@+/, '');
  if (/^(?:-|—|–|n\/?a|none|null|undefined)?$/i.test(id)) return '';
  if (!/^[A-Za-z0-9_.]{2,24}$/.test(id)) throw new Error('TikTok ID ใช้ได้เฉพาะ a-z, 0-9, _ และ . ยาว 2–24 ตัว (ไม่ต้องใส่ @)');
  return id;
}

/** Writes column H of "vj mc all" for this VJ. Caller holds the script lock. Returns an audit note. */
function featWriteTikTokId_(vjName, id) {
  var master = openAppSpreadsheet_().getSheetByName('vj mc all');
  if (!master || master.getLastRow() < 2) throw new Error('ไม่พบชีต vj mc all');
  var rows = master.getRange(2, 2, master.getLastRow() - 1, 7).getDisplayValues(); // B..H
  var target = 0,
    old = '';
  for (var i = 0; i < rows.length; i++) {
    var name = String(rows[i][0] || '').trim(),
      tt = featKey_(String(rows[i][6] || '').replace(/^@/, ''));
    if (name && featKey_(name) === featKey_(vjName)) {
      if (target) throw new Error('ชื่อ VJ นี้ซ้ำหลายแถวในชีต vj mc all กรุณาแก้ในชีตโดยตรง');
      target = i + 2;
      old = String(rows[i][6] || '');
    } else if (id && tt && tt === featKey_(id)) {
      throw new Error('TikTok ID @' + id + ' เป็นของ ' + (name || 'VJ คนอื่น') + ' อยู่แล้ว');
    }
  }
  if (!target) throw new Error('ไม่พบ VJ นี้ในชีต vj mc all (เพิ่มรายชื่อในชีตก่อน)');
  master.getRange(target, 8).setValue(/^\d+$/.test(id) ? "'" + id : sheetText_(id)); // keep digits-only IDs as text
  return ' (TikTok ID: ' + (old || '-') + ' → ' + (id || '-') + ')';
}

function featPublicProfile_(p, withPrivate) {
  if (!p) return null;
  return {
    image: p.image,
    nickname: p.nickname,
    displayName: p.displayName,
    contact: withPrivate ? p.contact : '',
    note: withPrivate ? p.note : '',
    updatedBy: withPrivate ? p.updatedBy : '',
    updatedAt: p.updatedAt
  };
}

/**
 * Everything the profile page and avatars need, scoped to the caller:
 *  me (own USER profile), vjs (visible VJs with profiles), teams (logos), users (SUPER_ADMIN).
 */
function getProfileDirectory(sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    var scope = mcAccessScope_(user);
    var profiles = featProfiles_();
    var priv = featIsSuper_(user) || user.role === 'ADMIN';
    var tiktokAvatar = function (id, name) {
      return typeof fetchTikTokAvatar_ === 'function' ? fetchTikTokAvatar_(id || '-', name) : '';
    };
    var vjs = featVjRoster_(scope).map(function (v) {
      var p = profiles['VJ|' + featKey_(v.name)];
      return {
        key: v.name,
        team: v.team,
        tiktokId: v.tiktokId,
        fallback: tiktokAvatar(v.tiktokId, v.name),
        profile: featPublicProfile_(p, priv || scope.vj),
        canEdit: featCanEditProfile_(user, scope, 'VJ', v.name, v.team)
      };
    });
    var teams = {};
    vjs.forEach(function (v) {
      if (v.team) teams[v.team] = true;
    });
    var teamList = Object.keys(teams)
      .sort()
      .map(function (t) {
        return { key: t, profile: featPublicProfile_(profiles['TEAM|' + featKey_(t)], priv), canEdit: featIsSuper_(user) };
      });
    var users = [];
    if (featIsSuper_(user)) {
      featReadUsers_(featUsersSheet_()).forEach(function (u) {
        users.push({ key: u.username, name: u.name, role: u.role, disabled: u.disabled, profile: featPublicProfile_(profiles['USER|' + featKey_(u.username)], true), canEdit: true });
      });
    }
    var mine = profiles['USER|' + featKey_(user.username)];
    return {
      success: true,
      role: user.role,
      me: { key: user.username, name: user.name, role: user.role, profile: featPublicProfile_(mine, true), avatar: scope.vj && vjs.length === 1 ? vjs[0].fallback : '', tiktokId: scope.vj ? (vjs.length === 1 ? vjs[0].tiktokId : '') : ttpAccountCard_(user).tiktok, qr: ttpCardUrl_(user) },
      photosEnabled: FEAT_PROFILE_PHOTOS_,
      vjs: vjs,
      teams: teamList,
      users: users
    };
  });
}

/**
 * Small map of thumbnails for avatars across the new pages: {VJ: {key: img}, USER: {...}, TEAM: {...}}.
 * The browser keeps the last map with its revision; when knownRev still matches, nothing is resent.
 */
function getProfileImages(knownRev, sessionToken) {
  if (sessionToken === undefined && typeof knownRev === 'string' && !/^\d+$/.test(knownRev)) {
    sessionToken = knownRev; // old clients call getProfileImages(token)
    knownRev = null;
  }
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SESSION');
    var rev = featProfileRev_();
    if (knownRev != null && String(knownRev) === rev) return { success: true, rev: rev, unchanged: true };
    var out = { VJ: {}, USER: {}, TEAM: {} };
    var profiles = featProfiles_();
    Object.keys(profiles).forEach(function (k) {
      var p = profiles[k];
      if (p.image) out[p.type][p.key] = p.image;
    });
    return { success: true, rev: rev, images: out };
  });
}

/**
 * Create/update a profile. profile = {type, key, team?, image?, removeImage?, nickname, contact, note, displayName?}
 * The browser resizes photos to a small JPEG before sending (see Index.html).
 */
function saveProfile(profile, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    var scope = mcAccessScope_(user);
    profile = profile || {};
    var type = String(profile.type || '').toUpperCase();
    var key = String(profile.key || '').trim();
    if (FEAT_PROFILE_TYPES_.indexOf(type) < 0 || !key || key.length > 150) throw new Error('ข้อมูลโปรไฟล์ไม่ถูกต้อง');
    var team = String(profile.team || '').trim();
    if (type === 'VJ') {
      // Trust the roster, not the browser, for the VJ's team.
      var found = featVjRoster_({ all: true, teams: {} }).filter(function (v) {
        return featKey_(v.name) === featKey_(key);
      })[0];
      if (!found) throw new Error('ไม่พบ VJ นี้ในระบบ');
      team = found.team;
      key = found.name;
    }
    if (type === 'USER' && !featFindUser_(featReadUsers_(featUsersSheet_()), key)) throw new Error('ไม่พบบัญชีนี้');
    if (!featCanEditProfile_(user, scope, type, key, team)) throw new Error('ไม่มีสิทธิ์แก้ไขโปรไฟล์นี้');
    if (!FEAT_PROFILE_PHOTOS_) {
      profile.image = null; // pictures come from the TikTok ID only
      profile.removeImage = false;
    }
    var image = profile.image == null ? null : String(profile.image);
    if (image && !featValidImage_(image)) throw new Error('รูปต้องเป็น JPG/PNG/WebP ขนาดไม่เกิน 32 KB หลังย่อ');
    // TikTok ID (vj mc all, column H). It is also the identity used for VJ revenue access
    // (revenueOwnVJ_), so only SUPER_ADMIN may change it and it must not belong to another VJ.
    var newTiktok = null;
    if (type === 'VJ' && profile.tiktokId != null) {
      newTiktok = featCleanTikTokId_(profile.tiktokId);
      var currentTiktok = featCleanTikTokId_(found.tiktokId);
      if (newTiktok === currentTiktok) newTiktok = null;
      else if (!featIsSuper_(user)) throw new Error('เฉพาะ SUPER_ADMIN เท่านั้นที่แก้ TikTok ID ได้');
    }
    var thumb = image && profile.thumb && featValidImage_(profile.thumb, FEAT_THUMB_MAX_) ? String(profile.thumb) : image;
    var text = function (v, max) {
      return sheetText_(String(v == null ? '' : v).trim().substring(0, max));
    };
    return featWithLock_(function () {
      var sheet = featProfileSheet_(true);
      var current = featProfiles_()[type + '|' + featKey_(key)];
      // Re-read the row number directly: the cached map may be stale inside this lock.
      var row = 0;
      if (sheet.getLastRow() > 1) {
        var keys = sheet.getRange(2, 1, sheet.getLastRow() - 1, 2).getValues();
        for (var i = 0; i < keys.length; i++) {
          if (String(keys[i][0]).toUpperCase() === type && featKey_(keys[i][1]) === featKey_(key)) {
            row = i + 2;
            break;
          }
        }
      }
      if (String(sheet.getRange(1, 10).getValue() || '') !== 'Thumb') sheet.getRange(1, 10).setValue('Thumb');
      // Keep the stored photo when no new one was sent (the cached map only has thumbnails).
      var kept = row ? sheet.getRange(row, 4, 1, 7).getValues()[0] : [];
      var keepImage = featValidImage_(kept[0]) ? String(kept[0]) : '';
      var keepThumb = featValidImage_(kept[6], FEAT_THUMB_MAX_) ? String(kept[6]) : keepImage;
      var finalImage = profile.removeImage ? '' : image || keepImage;
      var finalThumb = profile.removeImage ? '' : image ? thumb : keepThumb;
      var values = [
        type,
        sheetText_(key),
        text(profile.displayName || (current && current.displayName) || key, 100),
        finalImage,
        text(profile.nickname, 60),
        text(profile.contact, 200),
        text(profile.note, 500),
        sheetText_(String(user.name || user.username)),
        new Date(),
        finalThumb
      ];
      var tiktokNote = '';
      if (newTiktok !== null) {
        tiktokNote = featWriteTikTokId_(key, newTiktok);
        featProps_().setProperty('FEAT_CACHE_SALT', Date.now() + '.' + Utilities.getUuid().substring(0, 8)); // exports show TikTok IDs
      }
      if (row) sheet.getRange(row, 1, 1, values.length).setValues([values]);
      else sheet.getRange(sheet.getLastRow() + 1, 1, 1, values.length).setValues([values]);
      // Monotonic revision: names the profile cache entry and the browsers' image cache.
      featProps_().setProperty('FEAT_PROFILE_REV', String(Math.max(Date.now(), (Number(featProfileRev_()) || 0) + 1)));
      if (typeof appRequest_ !== 'undefined' && appRequest_ && appRequest_.memo) {
        delete appRequest_.memo.feat_profiles;
        appRequest_.profiles = null;
      }
      try {
        if (typeof invalidateRevenueCache_ === 'function') invalidateRevenueCache_();
      } catch (e) {}
      featAudit_('PROFILE_SAVE', user, FEAT_PROFILE_SHEET_, type + ' ' + key + (image ? ' (อัปโหลดรูปใหม่)' : profile.removeImage ? ' (ลบรูป)' : '') + tiktokNote);
      return { success: true, message: 'บันทึกโปรไฟล์แล้ว', image: finalThumb, rev: featProfileRev_() };
    });
  });
}

/* ------------------------------------------------------------------ */
/* 8. System health + cache reset (SUPER_ADMIN)                         */
/* ------------------------------------------------------------------ */

var FEAT_CELL_WARN_ = 300000; // appReadGrid_ refuses reads above 500,000 cells
var FEAT_WORKBOOK_LIMIT_ = 10000000; // Google Sheets limit per spreadsheet

function getSystemHealth(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var started = Date.now();
    var ss = openAppSpreadsheet_();
    var sheets = [],
      totalCells = 0,
      warnings = [];
    ss.getSheets().forEach(function (sh) {
      var rows = sh.getLastRow(),
        cols = sh.getLastColumn(),
        maxCells = (sh.getMaxRows ? sh.getMaxRows() : rows) * (sh.getMaxColumns ? sh.getMaxColumns() : cols);
      totalCells += maxCells;
      var used = rows * cols;
      var item = { name: sh.getName(), rows: rows, cols: cols, cells: used, allocated: maxCells, level: 'ok' };
      if (used > FEAT_CELL_WARN_) {
        item.level = used > 500000 ? 'bad' : 'warn';
        warnings.push('ชีต ' + item.name + ' มี ' + used.toLocaleString() + ' เซลล์ ' + (used > 500000 ? 'เกินขีดที่ระบบอ่านได้ (500,000)' : 'ใกล้ขีดที่ระบบอ่านได้ (500,000)') + ' ควรย้ายข้อมูลเก่าไปเก็บ');
      }
      sheets.push(item);
    });
    sheets.sort(function (a, b) {
      return b.cells - a.cells;
    });
    if (totalCells > FEAT_WORKBOOK_LIMIT_ * 0.7)
      warnings.push('ไฟล์ใช้ ' + Math.round((totalCells / FEAT_WORKBOOK_LIMIT_) * 100) + '% ของขีดจำกัด 10 ล้านเซลล์ ควรลบแถว/คอลัมน์ว่าง หรือย้ายเดือนเก่าไปไฟล์อื่น');

    var handlers = [];
    try {
      handlers = ScriptApp.getProjectTriggers().map(function (t) {
        return t.getHandlerFunction();
      });
    } catch (e) {}
    var triggers = {
      featuresHourlyWorker_: handlers.indexOf('featuresHourlyWorker_') >= 0,
      invalidateRevenueFromEdit_: handlers.indexOf('invalidateRevenueFromEdit_') >= 0,
      all: handlers
    };
    if (!triggers.featuresHourlyWorker_) warnings.push('ยังไม่ได้ติดตั้งตัวตั้งเวลางานอัตโนมัติ: เจ้าของสคริปต์รัน authorizeFeatures ใน Apps Script editor');
    if (!triggers.invalidateRevenueFromEdit_)
      warnings.push('ยังไม่มีตัวจับการแก้ไขชีต: ถ้าแก้ยอดในชีตโดยตรง หน้าเว็บจะอัปเดตช้าสุด ~5 นาที (หรือกด "ล้างแคช") รัน authorizeFeatures เพื่อติดตั้ง');

    var jobs = featJobStatus_();
    Object.keys(jobs).forEach(function (k) {
      if (jobs[k] && !jobs[k].ok) warnings.push('งาน ' + FEAT_JOBS_[k] + ' ล่าสุดไม่สำเร็จ: ' + jobs[k].text);
    });

    var profiles = featProfiles_(),
      profileCount = 0,
      withPhoto = 0;
    Object.keys(profiles).forEach(function (k) {
      profileCount++;
      if (profiles[k].image) withPhoto++;
    });
    var oldPhotos = 0;
    try {
      var ps = featProfileSheet_(false);
      if (ps && ps.getLastRow() > 1)
        ps.getRange(2, 4, ps.getLastRow() - 1, 7)
          .getValues()
          .forEach(function (r) {
            if (r[0] && !r[6]) oldPhotos++;
          });
    } catch (e) {}
    if (oldPhotos && FEAT_PROFILE_PHOTOS_) warnings.push(oldPhotos + ' โปรไฟล์ยังใช้รูปแบบเก่า (ไม่มีรูปย่อ) อัปโหลดรูปใหม่อีกครั้งจะโหลดเร็วขึ้น');

    var quota = null;
    try {
      quota = MailApp.getRemainingDailyQuota();
    } catch (e) {}
    var props = featProps_();
    var readStart = Date.now(),
      readMs = null,
      current = '';
    try {
      var target = getTargetSheet_();
      if (target) {
        current = target.getName();
        appReadGrid_(target, target.getLastRow(), target.getLastColumn());
        readMs = Date.now() - readStart;
      }
    } catch (e) {}
    return {
      success: true,
      checkedAt: featFormat_(new Date(), 'yyyy-MM-dd HH:mm:ss'),
      warnings: warnings,
      sheets: sheets,
      totalCells: totalCells,
      workbookLimit: FEAT_WORKBOOK_LIMIT_,
      triggers: triggers,
      jobs: jobs,
      profiles: { count: profileCount, withPhoto: withPhoto, withoutThumb: oldPhotos },
      emailQuotaRemaining: quota,
      lineConfigured: !!(props.getProperty('LINE_CHANNEL_ACCESS_TOKEN') && props.getProperty('LINE_TO')),
      currentSheet: current,
      currentSheetReadMs: readMs,
      revenueRev: typeof revenueCacheVersion_ === 'function' ? revenueCacheVersion_() : null,
      profileRev: featProfileRev_(),
      elapsedMs: Date.now() - started
    };
  });
}

/** Forget every cached read (after editing sheets directly, or if a page looks stale). */
function clearAppCaches(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (typeof invalidateRevenueCache_ === 'function') invalidateRevenueCache_();
    featProps_().setProperty('FEAT_PROFILE_REV', String(Math.max(Date.now(), (Number(featProfileRev_()) || 0) + 1)));
    featProps_().setProperty('FEAT_CACHE_SALT', Date.now() + '.' + Utilities.getUuid().substring(0, 8));
    CacheService.getScriptCache().remove('feat_icon_url2');
    featAudit_('CACHE_CLEAR', me, 'Cache', 'ล้างแคชข้อมูลทั้งหมด');
    return { success: true, message: 'ล้างแคชแล้ว หน้าเว็บจะอ่านข้อมูลล่าสุดจากชีต' };
  });
}

/** Called by invalidateRevenueFromEdit_ (Code.gs): a direct edit of the Profiles sheet refreshes avatars. */
function featuresOnSheetEdit_(event) {
  featLogSheetEdit_(event);
  try {
    var sheet = event && event.range && event.range.getSheet ? event.range.getSheet() : null;
    if (sheet) featBumpMonthRev_(sheet.getName());
    if (sheet && sheet.getName() === FEAT_PROFILE_SHEET_)
      featProps_().setProperty('FEAT_PROFILE_REV', String(Math.max(Date.now(), (Number(featProfileRev_()) || 0) + 1)));
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* 9. Duplicate save guard (called by saveDailyData in Code.gs)         */
/* ------------------------------------------------------------------ */

var FEAT_SAVE_GUARD_SECONDS_ = 20;

function featSaveGuardBegin_(payload, sessionToken) {
  try {
    var text = String(sessionToken || '') + '|' + JSON.stringify(payload || {});
    var key =
      'feat_save_' +
      Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text)).substring(0, 40);
    var cache = CacheService.getScriptCache();
    var state = cache.get(key);
    if (state === 'PENDING')
      return { key: key, response: { success: false, duplicate: true, message: 'กำลังบันทึกคำขอเดิมอยู่ ไม่ต้องกดซ้ำ กรุณารอสักครู่' } };
    if (state && state.indexOf('DONE|') === 0)
      return { key: key, response: { success: true, duplicate: true, message: 'บันทึกยอดชุดนี้ไปแล้วเมื่อ ' + state.substring(5) + ' (ข้ามการกดซ้ำ)' } };
    cache.put(key, 'PENDING', 120);
    return { key: key };
  } catch (e) {
    return null; // never block a save because of the guard
  }
}

function featSaveGuardEnd_(guard, result) {
  try {
    var cache = CacheService.getScriptCache();
    if (result && result.success) cache.put(guard.key, 'DONE|' + featFormat_(new Date(), 'HH:mm:ss'), FEAT_SAVE_GUARD_SECONDS_);
    else cache.remove(guard.key);
  } catch (e) {}
}

/* ------------------------------------------------------------------ */
/* 10. Per-month cache (monthly exports)                                */
/* ------------------------------------------------------------------ */

function featMonthRevKey_(month) {
  return 'FEAT_MREV_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(month || '').trim().toLowerCase())).substring(0, 16);
}

/** Called after a successful daily save and on direct sheet edits. */
function featBumpMonthRev_(month) {
  try {
    if (month) featProps_().setProperty(featMonthRevKey_(month), Date.now() + '.' + Utilities.getUuid().substring(0, 8));
  } catch (e) {}
}

/**
 * Like appCachedRead_, but keyed by this month's own revision instead of the global data version,
 * so saving December does not throw away the cached November export.
 */
function featMonthCachedRead_(namespace, month, key, seconds, loader) {
  var cacheKey = null;
  try {
    var props = featProps_();
    var rev = (props.getProperty(featMonthRevKey_(month)) || '0') + '|' + (props.getProperty('FEAT_CACHE_SALT') || '0');
    cacheKey =
      'fm_' + namespace + '_' +
      Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, rev + '|' + key)).substring(0, 40);
    var hit = revenueCacheRead_(cacheKey);
    if (hit != null) return hit;
  } catch (e) {
    cacheKey = null;
  }
  var fresh = loader();
  if (cacheKey && fresh && fresh.success !== false) revenueCacheWrite_(cacheKey, fresh, seconds || 3600);
  return fresh;
}

/* ------------------------------------------------------------------ */
/* 11. Account page: signed-in devices                                 */
/* ------------------------------------------------------------------ */
/* Sessions live in CacheService (Code.gs). Each browser reports itself with accountHello();
   we keep a small per-account list in Script Properties: an opaque id, the session's cache key
   (server side only, never sent to the browser), the device label, sign-in time and last activity.
   A session is listed only while its cache entry still exists and it was not revoked, so logout,
   expiry, password changes and "sign out" all drop it from the list. Apps Script cannot see the
   visitor's IP address, so "location" is the device's own time zone. */
var FEAT_SESS_MAX_ = 15;

function featSessProp_(username) {
  return 'FEAT_SESS_' + featKey_(username).replace(/[^a-z0-9_.@-]/g, '_').substring(0, 80);
}

function featSessRead_(username) {
  try {
    var list = JSON.parse(featProps_().getProperty(featSessProp_(username)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch (e) {
    return [];
  }
}

function featSessWrite_(username, list) {
  var prop = featSessProp_(username);
  if (!list.length) featProps_().deleteProperty(prop);
  else featProps_().setProperty(prop, JSON.stringify(list.slice(0, FEAT_SESS_MAX_)));
}

function featSessId_(cacheKey) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, 'sess|' + cacheKey)
  ).substring(0, 16);
}

function featSessClean_(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().substring(0, max);
}

/** Keep only sessions that are still alive (cached, not expired, not revoked). */
function featSessAlive_(username, list) {
  if (!list.length) return [];
  var keys = list.map(function (s) { return s.k; });
  var cached = CacheService.getScriptCache().getAll(keys);
  var now = Date.now();
  return list.filter(function (s) {
    var raw = cached[s.k];
    if (!raw) return false;
    try {
      var u = JSON.parse(raw);
      if (String(u.username || '').toLowerCase() !== String(username).toLowerCase()) return false;
      if (u.sessionExpiresAt && now >= Number(u.sessionExpiresAt)) return false;
      if (typeof featSessionRevoked_ === 'function' && featSessionRevoked_(u)) return false;
      s.exp = Number(u.sessionExpiresAt) || 0;
      return true;
    } catch (e) {
      return false;
    }
  });
}

function featSessView_(list, currentId) {
  return list
    .map(function (s) {
      return { id: s.id, device: s.d || 'อุปกรณ์ไม่ทราบชื่อ', zone: s.z || '', signedIn: s.a || 0, lastActive: s.l || s.a || 0, expires: s.exp || 0, current: s.id === currentId };
    })
    .sort(function (a, b) { return (b.current - a.current) || (b.lastActive - a.lastActive); });
}

/** Longest time one sign-in can be kept alive by using the app. */
var FEAT_SESS_LONGEST_MS_ = 24 * 3600 * 1000;

/**
 * Give a session that is in use another 6 hours, up to 24 hours after sign-in. Returns the new expiry, or 0 when nothing changed.
 * Call inside the script lock: a session that was signed out meanwhile is gone from the cache and must stay gone.
 */
function featSessRenew_(key) {
  var cache = CacheService.getScriptCache(), raw = cache.get(key), now = Date.now();
  if (!raw) return 0;
  var u = JSON.parse(raw), exp = Number(u.sessionExpiresAt);
  if (u.viewAs || !exp || exp <= now || exp - now > 5 * 3600 * 1000) return 0;
  var signedIn = Number(u.signedInAt) || exp - 21600 * 1000;
  var next = Math.min(now + 21600 * 1000, signedIn + FEAT_SESS_LONGEST_MS_);
  if (next - exp < 60000 || featSessionRevoked_(u)) return 0;
  u.signedInAt = signedIn;
  u.featIssuedAt = Number(u.featIssuedAt) || signedIn; // a password change must still end this session
  u.sessionExpiresAt = next;
  cache.put(key, JSON.stringify(u), Math.min(21600, Math.floor((next - now) / 1000)));
  return next;
}

/** Called by the browser after sign-in and every few minutes while the app is open. info.active = used in the last 30 minutes. */
function accountHello(info, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var key = featSessionKey_(sessionToken), id = featSessId_(key), now = Date.now();
    info = info || {};
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(3000)) return { success: true, skipped: true };
    try {
      var until = info.active === true ? featSessRenew_(key) : 0;
      var list = featSessRead_(me.username), found = null;
      for (var i = 0; i < list.length; i++) if (list[i].id === id) found = list[i];
      if (found && now - Number(found.l || 0) < 120000) return { success: true, id: id, expiresAt: until };
      if (!found) {
        found = { id: id, k: key, a: now };
        list.unshift(found);
        list = featSessAlive_(me.username, list);
      }
      found.d = featSessClean_(info.device, 80) || found.d || '';
      found.z = featSessClean_(info.zone, 40) || found.z || '';
      found.l = now;
      featSessWrite_(me.username, list);
      return { success: true, id: id, expiresAt: until };
    } finally {
      lock.releaseLock();
    }
  });
}

/** Account info + signed-in devices. SUPER_ADMIN may pass another username. */
function getAccountOverview(username, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var target = String(username || '').trim() || me.username;
    var self = target.toLowerCase() === String(me.username).toLowerCase();
    if (!self && !featIsSuper_(me)) throw new Error('ดูอุปกรณ์ของบัญชีอื่นได้เฉพาะ SUPER_ADMIN');
    var users = featReadUsers_(featUsersSheet_());
    var account = featFindUser_(users, target);
    if (!account) throw new Error('ไม่พบบัญชีนี้');
    var list = featSessAlive_(account.username, featSessRead_(account.username));
    var currentId = self ? featSessId_(featSessionKey_(sessionToken)) : '';
    var out = {
      success: true,
      account: { username: account.username, name: account.name || account.username, role: account.role, disabled: !!account.disabled },
      self: self,
      sessions: featSessView_(list, currentId)
    };
    try { out.card = ttpAccountCard_(account); } catch (e) {} // TikTokProfile.gs: what the edit dialog of this page needs
    if (featIsSuper_(me)) {
      out.users = users.map(function (u) { return { username: u.username, name: u.name || u.username, role: u.role }; });
    }
    return out;
  });
}

/** Sign out one device (id) or every other device (id = 'OTHERS'). */
function accountSignOut(username, id, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var target = String(username || '').trim() || me.username;
    var self = target.toLowerCase() === String(me.username).toLowerCase();
    if (!self && !featIsSuper_(me)) throw new Error('ออกจากระบบอุปกรณ์ของบัญชีอื่นได้เฉพาะ SUPER_ADMIN');
    var currentId = self ? featSessId_(featSessionKey_(sessionToken)) : '';
    return featWithLock_(function () {
      var list = featSessAlive_(target, featSessRead_(target));
      var drop = list.filter(function (s) { return id === 'OTHERS' ? s.id !== currentId : s.id === String(id || ''); });
      if (!drop.length) throw new Error('ไม่พบอุปกรณ์นี้ หรือออกจากระบบไปแล้ว');
      var keys = [];
      drop.forEach(function (s) { keys.push(s.k, s.k.replace('ace_session_', 'ace_role_')); });
      CacheService.getScriptCache().removeAll(keys);
      // "Sign out everywhere else" also covers sessions that never reported in (old tabs).
      if (id === 'OTHERS') featRevokeSessions_(target, self ? sessionToken : null);
      var ids = drop.map(function (s) { return s.id; });
      featSessWrite_(target, list.filter(function (s) { return ids.indexOf(s.id) < 0; }));
      featAudit_('ACCOUNT_SIGN_OUT', me, 'Admin_Users',
        (self ? 'ออกจากระบบอุปกรณ์ของตัวเอง ' : 'ออกจากระบบอุปกรณ์ของ ' + target + ' ') + drop.length + ' เครื่อง');
      return { success: true, count: drop.length, message: 'ออกจากระบบ ' + drop.length + ' อุปกรณ์แล้ว' };
    });
  });
}

/* ------------------------------------------------------------------ */
/* 12. Copy page link: the web app's own URL (deep links add ?page=)  */
/* ------------------------------------------------------------------ */
function getAppLinkBase(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SESSION');
    var url = '';
    try { url = (ScriptApp.getService().getUrl() || '').split(/[?#]/)[0]; } catch (e) {}
    var cfg = featAppConfig_(['desktop_exe_url', 'desktop_dmg_url', 'android_apk_url']);
    var ok = function (u) { return /^https:\/\/[^\s"'<>]+$/i.test(u || '') ? u : ''; };
    var currentReleaseLink = function (configured, fallback, tag) {
      var link = ok(configured);
      return !link || (link.indexOf('/releases/download/') >= 0 && link.indexOf('/' + tag + '/') < 0)
        ? fallback
        : link;
    };
    return {
      success: true,
      url: url,
      exe: currentReleaseLink(cfg.desktop_exe_url, FEAT_DESKTOP_EXE_, 'desktop-v1.5.0'),
      dmg: currentReleaseLink(cfg.desktop_dmg_url, FEAT_DESKTOP_DMG_, 'desktop-v1.5.0'),
      apk: currentReleaseLink(cfg.android_apk_url, FEAT_ANDROID_APK_, 'desktop-v1.4.1')
    };
  });
}

/* App installers. App_Config can override these links; desktop release URLs are kept on the current tag. */
var FEAT_DESKTOP_EXE_ = 'https://github.com/ameen2547/ace-live-tracking-mc/releases/download/desktop-v1.5.0/ACE-LIVE-Tracking-Setup-1.5.0.exe';
var FEAT_DESKTOP_DMG_ = 'https://github.com/ameen2547/ace-live-tracking-mc/releases/download/desktop-v1.5.0/ACE-LIVE-Tracking-1.5.0.dmg';
var FEAT_ANDROID_APK_ = 'https://github.com/ameen2547/ace-live-tracking-mc/releases/download/desktop-v1.4.1/ACE-LIVE-Android-1.1.0.apk';
function featAppConfig_(keys) {
  var out = {};
  try {
    var sheet = openAppSpreadsheet_().getSheetByName('App_Config');
    if (sheet && sheet.getLastRow()) {
      sheet.getRange(1, 1, sheet.getLastRow(), 2).getDisplayValues().forEach(function (r) {
        var k = String(r[0]).trim().toLowerCase();
        if (keys.indexOf(k) >= 0) out[k] = String(r[1]).trim();
      });
    }
  } catch (e) {}
  return out;
}

/* ------------------------------------------------------------------ */
/* MC work schedule: days on duty / days off per MC for a month        */
/* ------------------------------------------------------------------ */

/** Names written in a team's MC row cell ("A", "A/B", "A, B"); OFF/holiday marks are skipped. */
function featMcNames_(value) {
  var text = String(value == null ? '' : value).trim();
  if (!text) return [];
  return text
    .split(/\s*(?:\/|,|\+|&|\n|และ)\s*/)
    .map(function (s) {
      return s.trim();
    })
    .filter(function (s) {
      return s && !/^(off|holiday|หยุด|ลา|-+|0|x|n\/?a)$/i.test(s) && !/^\d+(\.\d+)?$/.test(s);
    });
}

/**
 * For each MC found in the MC rows of a monthly sheet: which days they worked (any team),
 * how many, and how many days off within the counted days (closed days for the current
 * month, whole month for past months).
 */
function getMcSchedule(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    if (scope.vj) throw new Error('role นี้ไม่มีสิทธิ์ดูตารางงาน MC');
    var ss = openAppSpreadsheet_();
    var sheet = featMonthSheetByName_(ss, monthName);
    var parsed = mspParseAll_(sheet);
    var month = featSheetMonth_(sheet.getName());
    var daysInMonth = month ? featDaysInMonth_(month.y, month.m) : 31;
    var counted = month ? featClosedDaysInMonth_(month) : daysInMonth;
    var mcs = {},
      unassigned = [];
    Object.keys(parsed.mcRows).forEach(function (team) {
      if (!scope.all && !mcCanSeeTeam_(scope, team)) return;
      var mcDays = (parsed.mcDays && parsed.mcDays[team]) || {};
      for (var d = 1; d <= daysInMonth; d++) {
        var names = featMcNames_(mcDays[d]);
        if (!names.length && d <= counted) unassigned.push({ day: d, team: team });
        names.forEach(function (name) {
          var key = featKey_(name);
          var m = mcs[key] || (mcs[key] = { name: name, days: {}, teams: {} });
          (m.days[d] || (m.days[d] = [])).push(team);
          m.teams[team] = true;
        });
      }
    });
    var list = Object.keys(mcs).map(function (key) {
      var m = mcs[key];
      var days = Object.keys(m.days)
        .map(Number)
        .sort(function (a, b) {
          return a - b;
        });
      var worked = days.filter(function (d) {
        return d <= counted;
      }).length;
      return {
        name: m.name,
        teams: Object.keys(m.teams),
        days: days.map(function (d) {
          return { day: d, teams: m.days[d] };
        }),
        worked: worked,
        planned: days.length - worked,
        off: Math.max(0, counted - worked)
      };
    });
    list.sort(function (a, b) {
      return b.worked - a.worked || String(a.name).localeCompare(String(b.name));
    });
    return {
      success: true,
      sheetName: sheet.getName(),
      allSheets: getMonthlySheets_(ss).map(function (s) {
        return s.getName();
      }),
      year: month ? month.y : null,
      month: month ? month.m : null,
      daysInMonth: daysInMonth,
      countedDays: counted,
      mcs: list,
      unassigned: unassigned
    };
  });
}

/* ------------------------------------------------------------------ */
/* 14. Team / overall goals with progress bars on the dashboard        */
/* ------------------------------------------------------------------ */
// Per-VJ goals are the existing KPI sheet (KPI page). Team goals and an overall company goal
// are stored per month in Script Properties. A team without its own goal uses the sum of its
// VJs' KPI, so the bars work before anyone sets a team goal.

function featGoalsKey_(monthName) {
  return 'FEAT_GOALS_' + String(monthName || '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_').substring(0, 60);
}

function featReadGoals_(monthName) {
  try {
    var g = JSON.parse(featProps_().getProperty(featGoalsKey_(monthName)) || 'null');
    if (g && typeof g === 'object') return { teams: g.teams || {}, overall: Number(g.overall) || 0, by: g.by || '', at: g.at || '' };
  } catch (e) {}
  return { teams: {}, overall: 0, by: '', at: '' };
}

/** Progress for one month, limited to what scope may see. */
function featGoalProgress_(sheet, scope) {
  var f = featForecast_(sheet, scope);
  var goals = featReadGoals_(sheet.getName());
  var month = featSheetMonth_(sheet.getName());
  var dim = f.daysInMonth,
    closed = f.closedDays;
  var teamGoal = {};
  Object.keys(goals.teams).forEach(function (t) {
    teamGoal[featKey_(t)] = Number(goals.teams[t]) || 0;
  });
  var sumTarget = 0,
    sumMtd = 0;
  var teams = f.teams.map(function (t) {
    var own = teamGoal[featKey_(t.team)] || 0;
    var target = own || t.target;
    var p = featProject_(t.mtd, target, closed, dim);
    p.team = t.team;
    p.vjCount = t.vjCount;
    p.source = own ? 'team' : t.target ? 'kpi' : 'none';
    p.kpiSum = t.target;
    sumTarget += target;
    sumMtd += t.mtd;
    return p;
  });
  teams.sort(function (a, b) {
    return (b.mtdPct || -1) - (a.mtdPct || -1) || b.mtd - a.mtd;
  });
  var overallTarget = scope.all && goals.overall ? goals.overall : sumTarget;
  var overall = featProject_(sumMtd, overallTarget, closed, dim);
  overall.source = scope.all && goals.overall ? 'overall' : 'teams';
  overall.expectedPct = dim ? Math.round((closed / dim) * 100) : 0;
  var vjs = f.vjs.filter(function (v) {
    return v.target > 0;
  });
  return {
    sheetName: f.sheetName,
    daysInMonth: dim,
    closedDays: closed,
    expectedPct: overall.expectedPct,
    overall: overall,
    teams: teams,
    vjs: vjs,
    vjsWithoutKpi: f.vjs.length - vjs.length,
    updatedBy: goals.by,
    updatedAt: goals.at,
    month: month
  };
}

/** Dashboard goal panel. VJs see only themselves; MC/OP see their teams. */
function getGoalProgress(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(me);
    var sheet = featMonthSheetByName_(openAppSpreadsheet_(), monthName);
    var g = featGoalProgress_(sheet, scope);
    var role = String(me.role || '');
    var out = {
      success: true,
      sheetName: g.sheetName,
      daysInMonth: g.daysInMonth,
      closedDays: g.closedDays,
      expectedPct: g.expectedPct,
      overall: g.overall,
      teams: g.teams,
      vjsWithoutKpi: g.vjsWithoutKpi,
      updatedBy: g.updatedBy,
      updatedAt: g.updatedAt,
      canEdit: role === 'SUPER_ADMIN' || role === 'ADMIN',
      canEditOverall: role === 'SUPER_ADMIN'
    };
    if (role === 'VJ') {
      out.mine = g.vjs;
      out.teams = [];
    } else {
      // Furthest behind first (featForecast_ already sorts that way), then the best.
      out.behind = g.vjs.filter(function (v) { return v.status === 'behind' || v.status === 'at_risk'; }).slice(0, 8);
      out.top = g.vjs.slice().sort(function (a, b) { return (b.mtdPct || 0) - (a.mtdPct || 0); }).slice(0, 5);
    }
    return out;
  });
}

/**
 * goals = { teams: {team: number}, overall: number }. 0 or empty clears a goal.
 * SUPER_ADMIN sets any team and the overall goal; MC (ADMIN) only their own teams.
 */
function saveTeamGoals(monthName, goals, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'ADMIN');
    var scope = mcAccessScope_(me);
    var sheet = featMonthSheetByName_(openAppSpreadsheet_(), monthName);
    var name = sheet.getName();
    var known = {};
    featParseMonth_(sheet).teams.forEach(function (t) {
      known[featKey_(t)] = t;
    });
    goals = goals || {};
    var num = function (v) {
      var n = Number(String(v == null ? '' : v).replace(/,/g, ''));
      if (!isFinite(n) || n < 0 || n > 1e12) throw new Error('เป้าหมายต้องเป็นตัวเลข 0 ขึ้นไป');
      return Math.round(n);
    };
    return featWithLock_(function () {
      var cur = featReadGoals_(name);
      var changes = [];
      Object.keys(goals.teams || {}).slice(0, 300).forEach(function (t) {
        var team = known[featKey_(t)];
        if (!team) throw new Error('ไม่พบทีม ' + t + ' ในเดือน ' + name);
        if (!mcCanSeeTeam_(scope, team)) throw new Error('ตั้งเป้าได้เฉพาะทีมของตัวเอง: ' + team);
        var n = num(goals.teams[t]);
        var old = Number(cur.teams[team]) || 0;
        if (n === old) return;
        if (n) cur.teams[team] = n;
        else delete cur.teams[team];
        changes.push(team + ' ' + featFmt_(old) + ' → ' + featFmt_(n));
      });
      if (goals.overall !== undefined && goals.overall !== null && goals.overall !== '') {
        if (!featIsSuper_(me)) throw new Error('เป้ารวมทั้งบริษัทตั้งได้เฉพาะ SUPER_ADMIN');
        var o = num(goals.overall);
        if (o !== cur.overall) changes.push('เป้ารวม ' + featFmt_(cur.overall) + ' → ' + featFmt_(o));
        cur.overall = o;
      }
      if (!changes.length) return { success: true, message: 'ไม่มีการเปลี่ยนแปลง' };
      cur.by = me.name || me.username;
      cur.at = featFormat_(new Date(), 'yyyy-MM-dd HH:mm');
      var json = JSON.stringify(cur);
      if (json.length > 8500) throw new Error('จำนวนทีมมากเกินไปสำหรับการเก็บเป้าหมาย');
      featProps_().setProperty(featGoalsKey_(name), json);
      featAudit_('GOAL_UPDATE', me, name, changes.join(' · ').substring(0, 1800));
      return { success: true, message: 'บันทึกเป้าหมายแล้ว ' + changes.length + ' รายการ' };
    });
  });
}

/** Text + HTML block for the morning summary. */
function featGoalSummaryBlock_(day) {
  try {
    var sheet = featSheetForDate_(openAppSpreadsheet_(), day);
    if (!sheet) return null;
    var g = featGoalProgress_(sheet, { all: true, teams: {} });
    if (!g.overall.target && !g.teams.some(function (t) { return t.target; })) return null;
    var bar = function (pct) {
      var n = Math.max(0, Math.min(10, Math.round((Number(pct) || 0) / 10)));
      return '▰▰▰▰▰▰▰▰▰▰'.substring(0, n) + '▱▱▱▱▱▱▱▱▱▱'.substring(0, 10 - n);
    };
    var text = ['', '🎯 ความคืบหน้าเป้าหมาย ' + g.sheetName + ' (ผ่านไป ' + g.closedDays + '/' + g.daysInMonth + ' วัน = ' + g.expectedPct + '%)'];
    if (g.overall.target) text.push('รวม ' + bar(g.overall.mtdPct) + ' ' + g.overall.mtdPct + '% (' + featFmt_(g.overall.mtd) + ' / ' + featFmt_(g.overall.target) + ')');
    var withTarget = g.teams.filter(function (t) { return t.target; });
    withTarget.slice(0, 15).forEach(function (t) {
      text.push((t.mtdPct >= g.expectedPct ? '🟢 ' : t.status === 'behind' ? '🔴 ' : '🟡 ') + t.team + ' ' + bar(t.mtdPct) + ' ' + t.mtdPct + '%');
    });
    var row = function (t) {
      var pct = Math.max(0, Math.min(100, t.mtdPct || 0));
      var color = t.mtdPct >= g.expectedPct ? '#16a34a' : t.status === 'behind' ? '#dc2626' : '#d97706';
      return '<tr><td style="padding:4px 8px;white-space:nowrap">' + featEsc_(t.team || 'รวม') + '</td><td style="padding:4px 8px;width:60%">' +
        '<div style="background:#ede9fe;border-radius:6px;height:12px;overflow:hidden"><div style="background:' + color + ';height:12px;width:' + pct + '%"></div></div></td>' +
        '<td style="padding:4px 8px;text-align:right;white-space:nowrap">' + t.mtdPct + '% · ' + featFmt_(t.mtd) + ' / ' + featFmt_(t.target) + '</td></tr>';
    };
    var html = '<h3>🎯 ความคืบหน้าเป้าหมาย ' + featEsc_(g.sheetName) + '</h3><p style="color:#6b7280">ผ่านไป ' + g.closedDays + '/' + g.daysInMonth +
      ' วัน (ควรได้ประมาณ ' + g.expectedPct + '%)</p><table style="width:100%;border-collapse:collapse">' +
      (g.overall.target ? row({ team: 'รวมทั้งหมด', mtdPct: g.overall.mtdPct, mtd: g.overall.mtd, target: g.overall.target, status: g.overall.status }) : '') +
      withTarget.slice(0, 30).map(row).join('') + '</table>';
    return { text: text.join('\n'), html: html };
  } catch (e) {
    return null;
  }
}

/** "Who still hasn't sent" block for the morning summary (the day being summarized). */
function featSubmissionBlock_(day) {
  try {
    var r = featPendingTeams_(day);
    var total = r.pending.length + r.partial.length + r.submitted.length;
    if (!total) return null;
    var text = ['', '📝 การส่งยอด: ส่งครบ ' + r.submitted.length + '/' + total + ' ทีม'];
    var lines = r.pending.map(function (p) { return '❌ ' + p.team + (p.mc ? ' (MC: ' + p.mc + ')' : '') + ' ยังไม่ส่ง'; })
      .concat(r.partial.map(function (p) { return '⚠️ ' + p.team + ' ขาด ' + p.vjs.length + ' คน: ' + featNameList_(p.vjs, 6); }));
    text = text.concat(lines.slice(0, 20));
    var html = '<h3>📝 การส่งยอด</h3><p>ส่งครบ <b>' + r.submitted.length + '/' + total + '</b> ทีม</p>' +
      (lines.length ? '<ul>' + lines.slice(0, 40).map(function (l) { return '<li>' + featEsc_(l) + '</li>'; }).join('') + '</ul>' : '');
    return { text: text.join('\n'), html: html };
  } catch (e) {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 15. Audit log: one timeline of who changed what, and when           */
/* ------------------------------------------------------------------ */
// Sources: System_Logs (logins, user management, settings, KPI, goals, profiles ...),
// Edit_History (every daily figure saved through the app) and direct edits in the
// spreadsheet itself (recorded by featuresOnSheetEdit_ into Edit_History as SHEET_EDIT).

var FEAT_AUDIT_SKIP_SHEETS_ = ['System_Logs', 'Edit_History'];

function featAuditTime_(v) {
  if (v instanceof Date) return featFormat_(v, 'yyyy-MM-dd HH:mm:ss');
  return String(v == null ? '' : v);
}

/** Records a direct spreadsheet edit (installable on-edit trigger). Never throws. */
function featLogSheetEdit_(event) {
  try {
    var range = event && event.range;
    if (!range || !range.getSheet) return;
    var sheet = range.getSheet();
    var name = sheet.getName();
    if (FEAT_AUDIT_SKIP_SHEETS_.indexOf(name) >= 0) return;
    var cells = range.getNumRows() * range.getNumColumns();
    var who = '';
    try { who = (event.user && event.user.getEmail && event.user.getEmail()) || ''; } catch (e) {}
    if (!who) { try { who = Session.getActiveUser().getEmail() || ''; } catch (e) {} }
    var secret = name === 'Admin_Users' && range.getColumn() <= 2 && range.getLastColumn() >= 2;
    var oldV = cells === 1 ? event.oldValue : '';
    var newV = cells === 1 ? (event.value !== undefined ? event.value : range.getDisplayValue()) : '';
    if (secret) { oldV = oldV ? '••••' : ''; newV = newV ? '••••' : ''; }
    var note = cells === 1 ? 'แก้ในชีตโดยตรง' : 'แก้ในชีตโดยตรง ' + cells + ' เซลล์';
    var target = range.getA1Notation();
    // Monthly sheets: name the VJ row and the team when the edit is inside one row.
    var team = '';
    if (range.getNumRows() === 1 && range.getRow() > 1 && typeof getMonthIndexFromSheetName_ === 'function' && getMonthIndexFromSheetName_(name) >= 0) {
      var ab = sheet.getRange(range.getRow(), 1, 1, 2).getDisplayValues()[0];
      team = ab[0];
      if (ab[1]) target = ab[1] + ' (' + target + ')';
    }
    var log = featEditSheet_(sheet.getParent());
    log.appendRow([
      featFormat_(new Date(), 'yyyy-MM-dd HH:mm:ss'),
      sheetText_(who || 'แก้ในชีต (ไม่ทราบบัญชี)', 200),
      sheetText_(name, 50),
      '',
      sheetText_(String(team || ''), 200),
      sheetText_(String(target), 200),
      sheetText_(String(oldV == null ? '' : oldV), 100),
      sheetText_(String(newV == null ? '' : newV), 100),
      'SHEET_EDIT',
      note,
      'Google Sheets'
    ]);
  } catch (e) {
    Logger.log('Sheet edit log error: ' + e);
  }
}

/**
 * filters = { from: 'yyyy-MM-dd', to: 'yyyy-MM-dd', user, kind: ''|'data'|'sheet'|'system'|'login', q, limit }.
 * SUPER_ADMIN sees everything. MC (ADMIN) sees figure edits of their own teams and their own actions.
 */
function getAuditLog(filters, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'ADMIN');
    var scope = mcAccessScope_(me);
    var isSuper = featIsSuper_(me);
    filters = filters || {};
    var limit = Math.max(20, Math.min(1000, Number(filters.limit) || 300));
    var from = /^\d{4}-\d{2}-\d{2}$/.test(filters.from || '') ? filters.from : '';
    var to = /^\d{4}-\d{2}-\d{2}$/.test(filters.to || '') ? filters.to + ' 99' : '';
    var who = String(filters.user || '').trim().toLowerCase();
    var q = String(filters.q || '').trim().toLowerCase();
    var kind = String(filters.kind || '');
    var myNames = [String(me.username || '').toLowerCase(), String(me.name || '').toLowerCase()];
    var ss = openAppSpreadsheet_();
    var out = [],
      users = {};
    var inRange = function (t) {
      return (!from || t >= from) && (!to || t <= to);
    };
    var keep = function (e) {
      users[e.user] = true;
      if (!inRange(e.time)) return;
      if (who && String(e.user).toLowerCase().indexOf(who) < 0) return;
      if (kind && e.kind !== kind) return;
      if (filters.platform && String(e.platform || '') !== String(filters.platform)) return;
      if (q && (e.action + ' ' + e.target + ' ' + e.detail + ' ' + (e.platform || '') + ' ' + e.oldValue + ' ' + e.newValue).toLowerCase().indexOf(q) < 0) return;
      out.push(e);
    };
    var tail = function (sheet, cols) {
      if (!sheet || sheet.getLastRow() < 2) return [];
      var last = sheet.getLastRow(),
        start = Math.max(2, last - 4000 + 1);
      return sheet.getRange(start, 1, last - start + 1, cols).getValues();
    };
    tail(ss.getSheetByName(FEAT_EDIT_SHEET_), 11).forEach(function (r) {
      var sheetEdit = r[8] === 'SHEET_EDIT';
      if (!isSuper && (sheetEdit || !mcCanSeeTeam_(scope, r[4]))) return;
      keep({
        time: featAuditTime_(r[0]),
        user: String(r[1] || ''),
        kind: sheetEdit ? 'sheet' : 'data',
        action: sheetEdit ? 'แก้ในชีต' : r[8] === 'EDIT' ? 'แก้ยอด' : 'บันทึกยอด',
        target: [r[2], r[3] ? 'วันที่ ' + r[3] : '', r[4], r[5]].filter(function (x) { return x !== '' && x != null; }).join(' · '),
        oldValue: String(r[6] == null ? '' : r[6]),
        newValue: String(r[7] == null ? '' : r[7]),
        detail: String(r[9] || ''),
        platform: String(r[10] || (sheetEdit ? 'Google Sheets' : '')),
        status: 'SUCCESS'
      });
    });
    tail(ss.getSheetByName('System_Logs'), 7).forEach(function (r) {
      var user = String(r[1] || 'System');
      if (!isSuper && myNames.indexOf(user.toLowerCase()) < 0) return;
      var action = String(r[2] || '');
      keep({
        time: featAuditTime_(r[0]),
        user: user,
        kind: /^LOGIN|LOGOUT|2FA_LOGIN|ACCOUNT_SIGN_OUT/.test(action) ? 'login' : 'system',
        action: action,
        target: String(r[3] || ''),
        oldValue: '',
        newValue: '',
        detail: String(r[4] || ''),
        platform: String(r[6] && r[6] !== '-' ? r[6] : ''),
        status: String(r[5] || 'SUCCESS')
      });
    });
    out.sort(function (a, b) { return a.time < b.time ? 1 : a.time > b.time ? -1 : 0; });
    return {
      success: true,
      rows: out.slice(0, limit),
      total: out.length,
      users: Object.keys(users).filter(Boolean).sort().slice(0, 300),
      isSuper: isSuper
    };
  });
}

/* ------------------------------------------------------------------ */
/* 16. Two-step verification (TOTP, e.g. Google Authenticator)         */
/* ------------------------------------------------------------------ */
// Optional per account for ADMIN and SUPER_ADMIN. The secret lives in Script Properties
// (FEAT_2FA_<username>), never in the sheet. loginUser (Code.gs) calls featTwoFactorGate_
// after the password matches; the browser then sends the 6-digit code to verifyLoginOtp.

var FEAT_2FA_ROLES_ = ['ADMIN', 'SUPER_ADMIN'];
var FEAT_B32_ = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function feat2faProp_(username) {
  return 'FEAT_2FA_' + String(username || '').trim().toLowerCase().replace(/[^a-z0-9._@-]+/g, '_').substring(0, 80);
}

function feat2faRead_(username) {
  try {
    var v = JSON.parse(featProps_().getProperty(feat2faProp_(username)) || 'null');
    return v && v.s ? v : null;
  } catch (e) {
    return null;
  }
}

function featB32Encode_(bytes) {
  var bits = 0, value = 0, out = '';
  for (var i = 0; i < bytes.length; i++) {
    value = (value << 8) | (bytes[i] & 255);
    bits += 8;
    while (bits >= 5) {
      out += FEAT_B32_.charAt((value >>> (bits - 5)) & 31);
      bits -= 5;
    }
  }
  if (bits > 0) out += FEAT_B32_.charAt((value << (5 - bits)) & 31);
  return out;
}

function featB32Decode_(text) {
  var clean = String(text || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  var bits = 0, value = 0, out = [];
  for (var i = 0; i < clean.length; i++) {
    value = (value << 5) | FEAT_B32_.indexOf(clean.charAt(i));
    bits += 5;
    if (bits >= 8) {
      var b = (value >>> (bits - 8)) & 255;
      out.push(b > 127 ? b - 256 : b);
      bits -= 8;
    }
  }
  return out;
}

function featNewSecret_() {
  var seed = Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random();
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed).slice(0, 20);
  return featB32Encode_(bytes);
}

/** RFC 6238 code (SHA-1, 30 s, 6 digits) for a time-step counter. */
function featTotp_(secret, counter) {
  var msg = [];
  for (var i = 7; i >= 0; i--) {
    var b = i >= 4 ? 0 : Math.floor(counter / Math.pow(256, i)) & 255;
    msg.push(b > 127 ? b - 256 : b);
  }
  var h = Utilities.computeHmacSignature(Utilities.MacAlgorithm.HMAC_SHA_1, msg, featB32Decode_(secret));
  var off = h[19] & 15;
  var bin = ((h[off] & 127) << 24) | ((h[off + 1] & 255) << 16) | ((h[off + 2] & 255) << 8) | (h[off + 3] & 255);
  return ('000000' + (bin % 1000000)).slice(-6);
}

/** Returns the matching time step (±1 step for clock drift) or -1. */
function featTotpCheck_(secret, code, lastUsed) {
  code = String(code || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) return -1;
  var now = Math.floor(Date.now() / 30000);
  for (var d = -1; d <= 1; d++) {
    var step = now + d;
    if (lastUsed && step <= lastUsed) continue; // a code works once
    if (featTotp_(secret, step) === code) return step;
  }
  return -1;
}

function featTicketKey_(ticket) {
  return 'feat_otp_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(ticket))).substring(0, 40);
}

/** Called by loginUser after the password matched. Returns null when no code is needed. */
function featTwoFactorGate_(username, name, role, roleKey) {
  var cfg = feat2faRead_(username);
  if (!cfg || !cfg.on) return null;
  var ticket = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put(featTicketKey_(ticket), JSON.stringify({ u: username, n: name, r: role, k: roleKey || "", tries: 0 }), 300);
  return {
    success: false,
    otpRequired: true,
    otpTicket: ticket,
    message: 'กรอกรหัส 6 หลักจากแอป Authenticator'
  };
}

/** Second login step. No session yet, so it takes (ticket, code) only. */
function verifyLoginOtp(ticket, code, platform) {
  appPlatform_ = normalizePlatform_(platform);
  try {
    ticket = String(ticket || '');
    if (ticket.length < 40 || ticket.length > 200) return { success: false, message: 'หมดเวลา กรุณาเข้าสู่ระบบใหม่', restart: true };
    var cache = CacheService.getScriptCache();
    var key = featTicketKey_(ticket);
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var pending = JSON.parse(cache.get(key) || 'null');
      if (!pending) return { success: false, message: 'หมดเวลา กรุณาเข้าสู่ระบบใหม่', restart: true };
      var cfg = feat2faRead_(pending.u);
      if (!cfg || !cfg.on) {
        cache.remove(key);
        return createLoginSession_(pending.u, pending.n, pending.r, featCustomRoleGet_(pending.k));
      }
      var step = featTotpCheck_(cfg.s, code, Number(cfg.last) || 0);
      if (step < 0) {
        pending.tries = (pending.tries || 0) + 1;
        logSystemData_('2FA_FAILED', pending.n || pending.u, 'System', 'รหัสยืนยัน 2 ชั้นไม่ถูกต้อง ครั้งที่ ' + pending.tries, 'FAILED');
        if (pending.tries >= 5) {
          cache.remove(key);
          return { success: false, message: 'กรอกรหัสผิดหลายครั้ง กรุณาเข้าสู่ระบบใหม่', restart: true };
        }
        cache.put(key, JSON.stringify(pending), 300);
        return { success: false, message: 'รหัสไม่ถูกต้อง หรือหมดอายุแล้ว (เหลือ ' + (5 - pending.tries) + ' ครั้ง)' };
      }
      cache.remove(key);
      cfg.last = step;
      featProps_().setProperty(feat2faProp_(pending.u), JSON.stringify(cfg));
    } finally {
      lock.releaseLock();
    }
    return createLoginSession_(pending.u, pending.n, pending.r, featCustomRoleGet_(pending.k));
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + String((err && err.message) || err) };
  }
}

/** 2FA status of an account. SUPER_ADMIN may pass another username. */
function getTwoFactorStatus(username, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var target = String(username || '').trim() || me.username;
    var self = target.toLowerCase() === String(me.username).toLowerCase();
    if (!self && !featIsSuper_(me)) throw new Error('ดูได้เฉพาะบัญชีของตัวเอง');
    var cfg = feat2faRead_(target);
    var role = self ? me.role : ((featFindUser_(featReadUsers_(featUsersSheet_()), target) || {}).role || '');
    return {
      success: true,
      username: target,
      self: self,
      available: FEAT_2FA_ROLES_.indexOf(String(role)) >= 0,
      enabled: !!(cfg && cfg.on),
      since: (cfg && cfg.on && cfg.at) || '',
      canReset: !self && featIsSuper_(me) && !!(cfg && cfg.on)
    };
  });
}

/** Step 1 of turning 2FA on: new secret (not active until confirmed with a code). */
function beginTwoFactorSetup(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'ADMIN');
    var cfg = feat2faRead_(me.username);
    if (cfg && cfg.on) throw new Error('บัญชีนี้เปิดยืนยันตัวตน 2 ชั้นอยู่แล้ว');
    var secret = featNewSecret_();
    CacheService.getScriptCache().put('feat_2fa_setup_' + feat2faProp_(me.username), secret, 900);
    var label = 'ACE LIVE:' + me.username;
    return {
      success: true,
      secret: secret,
      uri: 'otpauth://totp/' + encodeURIComponent(label) + '?secret=' + secret + '&issuer=' + encodeURIComponent('ACE LIVE') + '&digits=6&period=30'
    };
  });
}

/** Step 2: the first code from the app turns 2FA on. */
function confirmTwoFactorSetup(code, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'ADMIN');
    var secret = CacheService.getScriptCache().get('feat_2fa_setup_' + feat2faProp_(me.username));
    if (!secret) throw new Error('หมดเวลาตั้งค่า กรุณากดเริ่มใหม่');
    var step = featTotpCheck_(secret, code, 0);
    if (step < 0) throw new Error('รหัสไม่ถูกต้อง ตรวจว่าเวลาในมือถือตรง แล้วลองรหัสใหม่');
    featProps_().setProperty(feat2faProp_(me.username), JSON.stringify({ s: secret, on: true, at: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'), last: step }));
    CacheService.getScriptCache().remove('feat_2fa_setup_' + feat2faProp_(me.username));
    featAudit_('2FA_ENABLE', me, 'Admin_Users', 'เปิดยืนยันตัวตน 2 ชั้น');
    return { success: true, message: 'เปิดยืนยันตัวตน 2 ชั้นแล้ว ครั้งหน้าที่เข้าสู่ระบบจะถามรหัส 6 หลัก' };
  });
}

/** Turn off for yourself (needs a current code), or SUPER_ADMIN resets another account (lost phone). */
function disableTwoFactor(username, code, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var target = String(username || '').trim() || me.username;
    var self = target.toLowerCase() === String(me.username).toLowerCase();
    var cfg = feat2faRead_(target);
    if (!cfg || !cfg.on) return { success: true, message: 'บัญชีนี้ไม่ได้เปิดยืนยันตัวตน 2 ชั้น' };
    if (self) {
      if (featTotpCheck_(cfg.s, code, Number(cfg.last) || 0) < 0) throw new Error('รหัส 6 หลักไม่ถูกต้อง');
    } else if (!featIsSuper_(me)) {
      throw new Error('รีเซ็ตของบัญชีอื่นได้เฉพาะ SUPER_ADMIN');
    }
    featProps_().deleteProperty(feat2faProp_(target));
    featAudit_('2FA_DISABLE', me, 'Admin_Users', self ? 'ปิดยืนยันตัวตน 2 ชั้นของตัวเอง' : 'รีเซ็ตยืนยันตัวตน 2 ชั้นของ ' + target);
    return { success: true, message: self ? 'ปิดยืนยันตัวตน 2 ชั้นแล้ว' : 'รีเซ็ต 2FA ของ ' + target + ' แล้ว' };
  });
}

/* ------------------------------------------------------------------ */
/* Avatars on every page: name -> TikTok ID index (cached)             */
/* ------------------------------------------------------------------ */

/**
 * {rev, vj: {name: tiktokId}, users: [display names]} for the names the caller may see.
 * The browser turns each TikTok ID into a picture (cached in localStorage) and shows
 * the company logo when there is no ID or the picture cannot be loaded.
 */
function getAvatarIndex(knownRev, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    var scope = mcAccessScope_(user);
    var cache = CacheService.getScriptCache();
    var ck = 'AVIDX_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(user.username || '') + '|' + String(user.role || '')));
    var data = null;
    try { data = JSON.parse(cache.get(ck) || 'null'); } catch (e) { data = null; }
    if (!data) {
      var vj = {};
      featVjRoster_(scope).forEach(function (v) {
        vj[v.name] = String(v.tiktokId || '').replace(/^@/, '').trim();
      });
      var users = [];
      try {
        featReadUsers_(featUsersSheet_()).forEach(function (u) {
          if (u.name && !u.disabled) users.push(u.name);
        });
      } catch (e) {}
      try { if (typeof signupMergeUserTikTok_ === 'function') signupMergeUserTikTok_(vj, users); } catch (e) {}
      var body = JSON.stringify({ vj: vj, users: users });
      var rev = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, body)).substring(0, 12);
      data = { rev: rev, vj: vj, users: users };
      try { cache.put(ck, JSON.stringify(data), 600); } catch (e) {}
    }
    if (knownRev && String(knownRev) === data.rev) return { success: true, rev: data.rev, unchanged: true };
    return { success: true, rev: data.rev, vj: data.vj, users: data.users };
  });
}


/* ------------------------------------------------------------------ */
/* MC schedule plus: edit MC cells from the schedule table, OT and     */
/* 2-team marks (OT from the attendance workbook's Overtime_Logs).     */
/* ------------------------------------------------------------------ */

// Attendance workbook with Overtime_Logs. Script Property MC_OT_SPREADSHEET_ID overrides it.

/** featParseMonth_ + MC rows of teams that no longer have VJ rows (disbanded mid-month). */
function mspParseAll_(sheet) {
  var parsed = featParseMonth_(sheet);
  var out = { name: parsed.name, dayCols: parsed.dayCols, vjs: parsed.vjs, teams: parsed.teams, mcRows: {}, mcDays: {} };
  Object.keys(parsed.mcRows || {}).forEach(function (t) { out.mcRows[t] = parsed.mcRows[t]; out.mcDays[t] = (parsed.mcDays || {})[t] || {}; });
  try {
    var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
    if (lastRow < 2 || lastCol < 2) return out;
    var data = appReadGrid_(sheet, lastRow, lastCol);
    var cols = detectTeamAndVJColumns_(data);
    var known = {};
    Object.keys(out.mcRows).forEach(function (t) { known[String(t).trim().toLowerCase()] = 1; });
    for (var i = 1; i < data.length; i++) {
      var team = String(data[i][cols.teamCol] == null ? '' : data[i][cols.teamCol]).trim();
      if (!team || known[team.toLowerCase()] || isHeaderOrReserved_(team) || isTotalRow_(team) || /^[0-9]+$/.test(team)) continue;
      known[team.toLowerCase()] = 1;
      var r = findMCRowForTeam_(data, cols, team);
      if (!(r > 0)) continue;
      var who = {}, any = false;
      for (var d in out.dayCols) {
        var v = data[r - 1] ? data[r - 1][out.dayCols[d]] : '';
        if (v !== '' && v != null) { who[d] = String(v); if (featMcNames_(v).length) any = true; }
      }
      if (!any) continue;
      out.mcRows[team] = r;
      out.mcDays[team] = who;
    }
  } catch (e) {}
  return out;
}

var MSP_OT_SPREADSHEET_ID_ = '1xiQFVwPXFG9wK91vh78DYj3gaeSvJBSGmg90adatfDc';

function mspOtWorkbookId_() {
  try {
    return PropertiesService.getScriptProperties().getProperty('MC_OT_SPREADSHEET_ID') || MSP_OT_SPREADSHEET_ID_;
  } catch (e) {
    return MSP_OT_SPREADSHEET_ID_;
  }
}

function mspCanEdit_(user) {
  var r = String(user && user.role || '').toUpperCase();
  return r === 'SUPER_ADMIN' || r === 'ADMIN';
}

function mspDateParts_(v) {
  if (v instanceof Date) return { y: v.getFullYear(), m: v.getMonth(), d: v.getDate() };
  var s = String(v == null ? '' : v).trim(), x;
  if ((x = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/))) return { y: +x[1], m: +x[2] - 1, d: +x[3] };
  if ((x = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/))) return { y: +x[3], m: +x[2] - 1, d: +x[1] };
  return null;
}

/** OT rows of the month from Overtime_Logs (Status not rejected/cancelled). Cached 5 min. */
function mspReadOt_(year, month) {
  if (year == null || month == null) return [];
  var key = 'msp_ot_' + year + '_' + month;
  var cache = CacheService.getScriptCache();
  try {
    var hit = cache.get(key);
    if (hit) return JSON.parse(hit);
  } catch (e) {}
  var out = [];
  var sh = SpreadsheetApp.openById(mspOtWorkbookId_()).getSheetByName('Overtime_Logs');
  if (sh && sh.getLastRow() > 1) {
    var data = sh.getRange(1, 1, sh.getLastRow(), sh.getLastColumn()).getValues();
    var h = data[0].map(function (x) { return String(x).trim().toLowerCase(); });
    var col = function (n) { return h.indexOf(n.toLowerCase()); };
    var c = { date: col('Date'), name: col('Name'), team: col('Team'), hours: col('Hours'), reason: col('Reason'),
      status: col('Status'), role: col('Role'), cover: col('CoverTeam'), start: col('StartTime'), end: col('EndTime') };
    var tz = Session.getScriptTimeZone();
    var hm = function (v) { return v instanceof Date ? Utilities.formatDate(v, tz, 'HH:mm') : String(v == null ? '' : v).replace(/:00$/, ''); };
    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var p = c.date >= 0 ? mspDateParts_(row[c.date]) : null;
      if (!p || p.y !== year || p.m !== month) continue;
      var st = c.status >= 0 ? String(row[c.status]).trim().toLowerCase() : '';
      if (/reject|cancel|ยกเลิก|ไม่อนุมัติ/.test(st)) continue;
      var role = c.role >= 0 ? String(row[c.role]).trim().toUpperCase() : '';
      if (role && role !== 'MC') continue;
      out.push({
        day: p.d,
        name: String(row[c.name] || '').trim(),
        team: c.team >= 0 ? String(row[c.team] || '').trim() : '',
        cover: c.cover >= 0 ? String(row[c.cover] || '').trim() : '',
        hours: c.hours >= 0 ? Number(row[c.hours]) || 0 : 0,
        time: c.start >= 0 ? hm(row[c.start]) + (c.end >= 0 ? '-' + hm(row[c.end]) : '') : '',
        reason: c.reason >= 0 ? String(row[c.reason] || '').trim().substring(0, 120) : '',
        status: st
      });
    }
  }
  try { cache.put(key, JSON.stringify(out), 300); } catch (e) {}
  return out;
}

/** Raw MC cell of every visible team and day, OT rows, and whether the user may edit. */
function getMcScheduleExtra(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    if (scope.vj) throw new Error('role นี้ไม่มีสิทธิ์ดูตารางงาน MC');
    var sheet = featMonthSheetByName_(openAppSpreadsheet_(), monthName);
    var parsed = mspParseAll_(sheet);
    var month = featSheetMonth_(sheet.getName());
    var teams = {};
    Object.keys(parsed.mcRows).forEach(function (team) {
      if (!scope.all && !mcCanSeeTeam_(scope, team)) return;
      teams[team] = (parsed.mcDays && parsed.mcDays[team]) || {};
    });
    var ot = [], otError = '';
    try {
      ot = month ? mspReadOt_(month.y, month.m) : [];
    } catch (e) {
      otError = 'อ่านข้อมูล OT ไม่ได้: ' + (e && e.message ? e.message : e);
    }
    var locked = {};
    try {
      if (typeof dayLockRead_ === 'function') locked = dayLockRead_(sheet.getName()) || {};
    } catch (e) {}
    var grid = null, gridError = '';
    try {
      grid = wgForUser_(user, scope, sheet, parsed);
    } catch (e) {
      gridError = 'สร้างตารางงานแบบเต็มไม่ได้: ' + ((e && e.message) || e);
    }
    return {
      success: true,
      sheetName: sheet.getName(),
      grid: grid,
      gridError: gridError,
      teams: teams,
      ot: ot,
      otError: otError,
      lockedDays: Object.keys(locked).map(Number),
      canEdit: mspCanEdit_(user),
      isSuper: String(user.role).toUpperCase() === 'SUPER_ADMIN'
    };
  });
}

/**
 * changes = [{team, day, value}] — value is the whole MC cell text ("A" or "A / B" or "").
 * SUPER_ADMIN: any team. ADMIN (MC): only teams in their scope. Locked days are refused.
 */
function saveMcScheduleCells(monthName, changes, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'ADMIN');
    if (!mspCanEdit_(user)) throw new Error('ไม่มีสิทธิ์แก้ไขตารางงาน MC');
    var scope = mcAccessScope_(user);
    if (!Array.isArray(changes) || !changes.length) throw new Error('ไม่มีรายการที่ต้องบันทึก');
    if (changes.length > 200) throw new Error('แก้ไขได้ครั้งละไม่เกิน 200 ช่อง');
    var sheet = featMonthSheetByName_(openAppSpreadsheet_(), monthName);
    var name = sheet.getName();
    var log = [];
    featWithLock_(function () {
      var parsed = mspParseAll_(sheet);
      var plan = changes.map(function (c) {
        var day = Number(c && c.day);
        var team = '';
        Object.keys(parsed.mcRows).forEach(function (t) { if (featKey_(t) === featKey_(c && c.team)) team = t; });
        if (!team) throw new Error('ไม่พบแถว MC ของทีม ' + (c && c.team));
        if (!scope.all && !mcCanSeeTeam_(scope, team)) throw new Error('ไม่มีสิทธิ์แก้ทีม ' + team);
        var col = parsed.dayCols[day];
        if (col == null) throw new Error('ไม่พบคอลัมน์วันที่ ' + day);
        if (typeof dayLockAssertOpen_ === 'function') dayLockAssertOpen_(name, day);
        var value = String(c.value == null ? '' : c.value).replace(/\s+/g, ' ').trim().substring(0, 200);
        if (/^[=+\-@]/.test(value)) value = "'" + value;
        return { team: team, day: day, row: parsed.mcRows[team], col: col + 1, value: value };
      });
      plan.forEach(function (p) {
        var range = sheet.getRange(p.row, p.col);
        var old = String(range.getDisplayValue() || '');
        if (old === p.value.replace(/^'/, '')) return;
        range.setValue(p.value);
        log.push(p.team + ' วันที่ ' + p.day + ': ' + (old || '-') + ' → ' + (p.value.replace(/^'/, '') || '-'));
      });
      if (log.length) {
        SpreadsheetApp.flush();
        invalidateRevenueCache_();
        if (typeof featBumpMonthRev_ === 'function') featBumpMonthRev_(name);
      }
    });
    if (log.length) {
      try { featAudit_('MC_SCHEDULE_EDIT', user, name, log.join(' | ').substring(0, 1500)); } catch (e) {}
    }
    return { success: true, changed: log.length, message: log.length ? 'บันทึกแล้ว ' + log.length + ' ช่อง' : 'ไม่มีอะไรเปลี่ยน' };
  });
}


/**
 * ACE LIVE – move VJs between teams by effective day, rename teams, rename VJs.
 *
 * 1. Mid-month move (teamMoveVJ): days before the effective day stay on the old team's
 *    row, days from the effective day move to a new row in the new team's block.
 *    The split is recorded in sheet Team_Moves so the daily-entry form shows the VJ
 *    under the right team for each day (hooks: teamMoveHidden_ in readTeamDailyVJs_
 *    and saveDailyDataImpl_ in Code.gs). Older month sheets are never touched.
 * 2. Rename team (teamRename): config sheets + vj mc all + the selected month sheet
 *    + goals/anomaly settings. Older month sheets keep the old name; the alias is kept
 *    in Script Property TEAM_ALIASES for reports.
 * 3. Rename VJ (teamRenameVJ): vj mc all + the selected month sheet. Same identity via
 *    TikTok ID; alias kept in Script Property VJ_ALIASES.
 * All actions: SUPER_ADMIN only, script lock, summary preview first (dryRun), logged.
 */

var TEAM_MOVES_SHEET_ = 'Team_Moves';
var TEAM_RENAME_SHEETS_ = [
  'Team Data', 'Team_Status', 'Team_MC_Studio_Settings', 'OP_Team_Config',
  'OP_Access_Config', 'KPI_Targets', 'Bonus_Commission_Config', 'MC_Plan'
];

function tmKey_(v) { return String(v == null ? '' : v).trim().toLowerCase(); }

function tmSheet_(ss) {
  var sh = ss.getSheetByName(TEAM_MOVES_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(TEAM_MOVES_SHEET_);
    sh.appendRow(['Month', 'VJ', 'TikTok_ID', 'From_Team', 'To_Team', 'Effective_Day', 'Created_At', 'Created_By', 'Snapshot']);
    sh.setFrozenRows(1);
  }
  return sh;
}

/** Moves of one month sheet: [{vj, from, to, day}] (cached per request). */
function tmMovesFor_(monthName) {
  var key = 'tmMoves_' + tmKey_(monthName);
  if (typeof appRequest_ !== 'undefined' && appRequest_ && appRequest_[key]) return appRequest_[key];
  var out = [];
  try {
    var sh = openAppSpreadsheet_().getSheetByName(TEAM_MOVES_SHEET_);
    if (sh && sh.getLastRow() > 1)
      sh.getRange(2, 1, sh.getLastRow() - 1, 6).getDisplayValues().forEach(function (r) {
        if (tmKey_(r[0]) !== tmKey_(monthName)) return;
        out.push({ vj: tmKey_(r[1]), from: tmKey_(r[3]), to: tmKey_(r[4]), day: Number(r[5]) || 1 });
      });
  } catch (e) {}
  if (typeof appRequest_ !== 'undefined' && appRequest_) appRequest_[key] = out;
  return out;
}

/** True when this team row of the VJ is not in use on that day (moved away / not yet moved in). */
function teamMoveHidden_(monthName, rowTeam, vjName, day) {
  day = Number(day);
  if (!(day >= 1 && day <= 31)) return false;
  var vj = tmKey_(vjName), team = tmKey_(rowTeam);
  var moves = tmMovesFor_(monthName).filter(function (m) { return m.vj === vj; });
  if (!moves.length) return false;
  // Team the VJ belongs to on `day` = last move with day <= `day`; before first move = first "from".
  moves.sort(function (a, b) { return a.day - b.day; });
  var current = moves[0].from;
  moves.forEach(function (m) { if (m.day <= day) current = m.to; });
  var involved = moves.some(function (m) { return m.from === team || m.to === team; });
  return involved && current !== team;
}

/** Day column only when the header really has that day (no fallback onto total columns). */
function tmDayCol_(values, d) {
  for (var r = 0; r < Math.min(5, values.length); r++)
    for (var c = 4; c < values[r].length; c++) {
      var v = values[r][c];
      if (v === '' || v == null) continue;
      var t = String(v).trim();
      if (t === String(d) || t === ('0' + d).slice(-2)) return c + 1;
      if (v instanceof Date && v.getDate() === d) return c + 1;
    }
  // Same fallback as the app (day N = column 6+N) unless that column is a total/summary column.
  var col = 6 + d;
  if (!values.length || col > values[0].length) return 0;
  for (var h = 0; h < Math.min(5, values.length); h++)
    if (/total|รวม|sum|kpi|%/i.test(String(values[h][col - 1] || ''))) return 0;
  return col;
}

function tmGrid_(sheet) {
  var values = sheet.getRange(1, 1, Math.max(1, sheet.getLastRow()), Math.max(5, sheet.getLastColumn())).getValues();
  return { values: values, cols: detectTeamAndVJColumns_(values) };
}

/** Row (1-based) of a VJ inside a team's block, using the row's team cell / block cursor. */
function tmFindRowInTeam_(grid, team, vj) {
  var cursor = '';
  for (var i = 1; i < grid.values.length; i++) {
    var t = String(grid.values[i][grid.cols.teamCol] || '').trim();
    var n = String(grid.values[i][grid.cols.vjCol] || '').trim();
    if (t && !isHeaderOrReserved_(t) && !isTotalRow_(t)) cursor = t;
    if (tmKey_(cursor) === tmKey_(team) && tmKey_(n) === tmKey_(vj)) return i + 1;
  }
  return 0;
}

function tmTeamOfRow_(grid, row) {
  var cursor = '';
  for (var i = 1; i < row; i++) {
    var t = String(grid.values[i][grid.cols.teamCol] || '').trim();
    if (t && !isHeaderOrReserved_(t) && !isTotalRow_(t)) cursor = t;
  }
  return cursor;
}

/** Empty slot row in target block (inserts one before the Total row if needed). */
function tmTargetSlot_(sheet, team, cols) {
  var block = findMonthlyTeamBlock_(sheet, team, cols);
  if (!block) throw new Error('ไม่พบบล็อกทีม ' + team + ' ในชีตเดือนนี้ กรุณาสร้างทีมในเดือนนี้ก่อน');
  var mcRow = findMCRowForTeam_(tmGrid_(sheet).values, cols, team);
  var slot = block.memberRows.filter(function (e) { return !e.name && e.row !== mcRow; })[0];
  if (slot) return slot.row;
  var template = block.memberRows.filter(function (e) { return e.name; })[0];
  var lastCol = sheet.getLastColumn();
  sheet.insertRowsBefore(block.totalRow, 1);
  if (template)
    sheet.getRange(template.row, 1, 1, lastCol).copyTo(sheet.getRange(block.totalRow, 1, 1, lastCol), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  return block.totalRow;
}

function tmMasterRow_(ss, vj) {
  var master = ss.getSheetByName('vj mc all');
  if (!master || master.getLastRow() < 2) return null;
  var rows = master.getRange(2, 2, master.getLastRow() - 1, 7).getDisplayValues();
  for (var i = 0; i < rows.length; i++)
    if (tmKey_(rows[i][0]) === tmKey_(vj)) return { sheet: master, row: i + 2, team: rows[i][1], tiktokId: rows[i][6] };
  return null;
}

function tmLockedDays_(monthName) {
  try { return typeof dayLockRead_ === 'function' ? Object.keys(dayLockRead_(monthName)).map(Number) : []; } catch (e) { return []; }
}

function tmUser_(sessionToken) { return requireRole_(sessionToken, 'SUPER_ADMIN'); }

function tmRun_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return { success: false, message: 'ระบบกำลังบันทึกข้อมูลอื่น กรุณาลองใหม่' };
  try { return fn(); } catch (err) { return { success: false, message: err.message || String(err) }; }
  finally { try { lock.releaseLock(); } catch (e) {} }
}

/* ------------------------------------------------------------------ */
/* 1. Move a VJ from an effective day                                  */
/* ------------------------------------------------------------------ */

/** payload: {monthSheet, vj, toTeam, day, dryRun} */
function teamMoveVJ(payload, sessionToken) {
  var user = tmUser_(sessionToken);
  payload = payload || {};
  return tmRun_(function () {
    var ss = openAppSpreadsheet_();
    var sheet = getTargetSheet_(String(payload.monthSheet || '').trim());
    if (!sheet) throw new Error('ไม่พบชีตรายเดือนที่เลือก');
    var month = sheet.getName();
    var vj = String(payload.vj || '').trim(), toTeam = String(payload.toTeam || '').trim();
    var day = parseInt(payload.day, 10);
    if (!vj || !toTeam || !(day >= 1 && day <= 31)) throw new Error('กรุณาเลือก VJ ทีมปลายทาง และวันที่มีผล');
    var active = getCurrentTeamNameSet_(ss);
    if (!active[tmKey_(toTeam)]) throw new Error('ทีมปลายทางไม่ได้เปิดใช้งาน');
    var grid = tmGrid_(sheet), cols = grid.cols;
    // Source = the row the VJ uses on `day`.
    var fromTeam = '';
    for (var i = 1; i < grid.values.length && !fromTeam; i++) {
      if (tmKey_(grid.values[i][cols.vjCol]) !== tmKey_(vj)) continue;
      var t = tmTeamOfRow_(grid, i + 1);
      if (!teamMoveHidden_(month, t, vj, day)) fromTeam = t;
    }
    if (!fromTeam) throw new Error('ไม่พบ ' + vj + ' ในชีต ' + month);
    if (tmKey_(fromTeam) === tmKey_(toTeam)) throw new Error(vj + ' อยู่ทีม ' + toTeam + ' ในวันที่ ' + day + ' อยู่แล้ว');
    var later = tmMovesFor_(month).filter(function (m) { return m.vj === tmKey_(vj) && m.day >= day; });
    if (later.length) throw new Error('มีการย้ายของ ' + vj + ' ตั้งแต่วันที่ ' + later[0].day + ' อยู่แล้ว กรุณาย้ายจากวันหลังสุดเท่านั้น');
    var locked = tmLockedDays_(month).filter(function (d) { return d >= day; });
    if (locked.length) throw new Error('วันที่ ' + locked.sort(function (a, b) { return a - b; }).join(', ') + ' ปิดยอดแล้ว ย้ายย้อนเข้าไปวันที่ล็อกไม่ได้');

    var srcRow = tmFindRowInTeam_(grid, fromTeam, vj);
    var dayCols = [];
    for (var d = day; d <= 31; d++) {
      var c = tmDayCol_(grid.values, d);
      if (c) dayCols.push({ d: d, c: c });
    }
    var moving = dayCols.filter(function (x) { var v = grid.values[srcRow - 1][x.c - 1]; return v !== '' && v != null; });
    var summary = {
      vj: vj, fromTeam: fromTeam, toTeam: toTeam, day: day, month: month,
      fullMonth: day === 1,
      movedValues: moving.map(function (x) { return { day: x.d, value: grid.values[srcRow - 1][x.c - 1] }; })
    };
    if (payload.dryRun) return { success: true, preview: summary };

    var snapshot = JSON.stringify({ row: srcRow, values: grid.values[srcRow - 1] }).substring(0, 45000);
    if (day === 1) {
      // Whole month: move the full row (existing behaviour).
      moveMonthlyVJRow_(sheet, srcRow, vj, toTeam, cols);
    } else {
      var target = tmTargetSlot_(sheet, toTeam, cols);
      grid = tmGrid_(sheet);
      srcRow = tmFindRowInTeam_(grid, fromTeam, vj);
      var lastCol = sheet.getLastColumn();
      var firstDayCol = tmDayCol_(grid.values, 1) || getDateColumnIndexFromData_(grid.values, 1);
      // Identity columns (everything left of day 1) copied as-is, then team + VJ name.
      var ident = grid.values[srcRow - 1].slice(0, firstDayCol - 1);
      sheet.getRange(target, 1, 1, ident.length).setValues([ident]);
      sheet.getRange(target, cols.teamCol + 1).setValue(toTeam);
      sheet.getRange(target, cols.vjCol + 1).setValue(vj);
      dayCols.forEach(function (x) {
        if (x.c > lastCol) return;
        var v = grid.values[srcRow - 1][x.c - 1];
        if (v === '' || v == null) return;
        sheet.getRange(target, x.c).setValue(v);
        sheet.getRange(srcRow, x.c).clearContent();
      });
    }
    tmSheet_(ss).appendRow([month, vj, '', fromTeam, toTeam, day, new Date(), user.name || user.username, snapshot]);
    var m = tmMasterRow_(ss, vj);
    if (m) {
      m.sheet.getRange(m.row, 3).setValue(toTeam);
      if (m.tiktokId) tmSheet_(ss).getRange(tmSheet_(ss).getLastRow(), 3).setValue(m.tiktokId);
    }
    logSystemData_('MOVE_VJ_TEAM', user.name || user.username, month,
      'ย้าย ' + vj + ' จาก ' + fromTeam + ' ไป ' + toTeam + ' ตั้งแต่วันที่ ' + day + ' (' + moving.length + ' วันที่มียอด)', 'SUCCESS');
    try { invalidateRevenueCache_(); } catch (e) {}
    return { success: true, message: 'ย้าย ' + vj + ' ไปทีม ' + toTeam + ' ตั้งแต่วันที่ ' + day + ' แล้ว', preview: summary };
  });
}

/* ------------------------------------------------------------------ */
/* 2. Rename a team                                                    */
/* ------------------------------------------------------------------ */

function tmReplaceInSheet_(sheet, oldName, newName, onlyFirstCol) {
  if (!sheet || sheet.getLastRow() < 1) return 0;
  var w = onlyFirstCol ? 1 : sheet.getLastColumn();
  var range = sheet.getRange(1, 1, sheet.getLastRow(), w);
  var vals = range.getValues(), formulas = range.getFormulas(), n = 0;
  var re = new RegExp('(^|,\\s*)' + oldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(\\s*(,|$))', 'gi');
  for (var r = 0; r < vals.length; r++)
    for (var c = 0; c < vals[r].length; c++) {
      if (formulas[r][c] || typeof vals[r][c] !== 'string') continue;
      var s = vals[r][c];
      if (tmKey_(s) === tmKey_(oldName)) { sheet.getRange(r + 1, c + 1).setValue(newName); n++; }
      else if (s.indexOf(',') >= 0 && re.test(s)) { re.lastIndex = 0; sheet.getRange(r + 1, c + 1).setValue(s.replace(re, '$1' + newName + '$2')); n++; }
      re.lastIndex = 0;
    }
  return n;
}

function tmRenameJsonKeys_(props, propName, path, oldName, newName) {
  try {
    var raw = props.getProperty(propName);
    if (!raw) return 0;
    var obj = JSON.parse(raw), target = obj, n = 0;
    (path || []).forEach(function (p) { target = target && target[p]; });
    if (!target || typeof target !== 'object') return 0;
    Object.keys(target).forEach(function (k) {
      if (tmKey_(k) === tmKey_(oldName)) { target[newName] = target[k]; delete target[k]; n++; }
    });
    if (n) props.setProperty(propName, JSON.stringify(obj));
    return n;
  } catch (e) { return 0; }
}

/** payload: {monthSheet, oldName, newName, dryRun} */
function teamRename(payload, sessionToken) {
  var user = tmUser_(sessionToken);
  payload = payload || {};
  return tmRun_(function () {
    var ss = openAppSpreadsheet_();
    var oldName = String(payload.oldName || '').trim(), newName = String(payload.newName || '').trim();
    if (!oldName || !newName || newName.length > 150 || !managedTeamNameValid_(newName)) throw new Error('ชื่อทีมใหม่ไม่ถูกต้อง');
    if (tmKey_(oldName) === tmKey_(newName)) throw new Error('ชื่อใหม่เหมือนชื่อเดิม');
    var sheet = getTargetSheet_(String(payload.monthSheet || '').trim());
    if (!sheet) throw new Error('ไม่พบชีตรายเดือนที่เลือก');
    var teamsNow = getCurrentTeamNameSet_(ss);
    if (!teamsNow[tmKey_(oldName)]) throw new Error('ไม่พบทีม ' + oldName + ' ในทีมที่เปิดใช้งาน');
    if (teamsNow[tmKey_(newName)]) throw new Error('มีทีมชื่อ ' + newName + ' อยู่แล้ว');
    var grid = tmGrid_(sheet), monthCells = 0;
    grid.values.forEach(function (r) { if (tmKey_(r[grid.cols.teamCol]) === tmKey_(oldName)) monthCells++; });
    var preview = { oldName: oldName, newName: newName, month: sheet.getName(), monthRows: monthCells,
      sheets: TEAM_RENAME_SHEETS_.filter(function (n) { return ss.getSheetByName(n); }).concat(['vj mc all']) };
    if (payload.dryRun) return { success: true, preview: preview };

    var changed = {};
    TEAM_RENAME_SHEETS_.forEach(function (n) {
      var c = tmReplaceInSheet_(ss.getSheetByName(n), oldName, newName, n === 'Team Data' || n === 'Team_Status' || n === 'Team_MC_Studio_Settings' || n === 'OP_Team_Config');
      if (c) changed[n] = c;
    });
    var master = ss.getSheetByName('vj mc all');
    if (master && master.getLastRow() > 1) {
      var mr = master.getRange(2, 3, master.getLastRow() - 1, 1), mv = mr.getValues(), mc = 0;
      mv.forEach(function (r) { if (tmKey_(r[0]) === tmKey_(oldName)) { r[0] = newName; mc++; } });
      if (mc) { mr.setValues(mv); changed['vj mc all'] = mc; }
    }
    // Selected month sheet (and later months) – team column only, plain cells only.
    var tc = grid.cols.teamCol + 1, tr = sheet.getRange(1, tc, grid.values.length, 1);
    var tv = tr.getValues(), tf = tr.getFormulas(), n2 = 0;
    tv.forEach(function (r, i) { if (!tf[i][0] && tmKey_(r[0]) === tmKey_(oldName)) { r[0] = newName; n2++; } });
    if (n2) { tr.setValues(tv.map(function (r, i) { return tf[i][0] ? [tf[i][0]] : r; })); changed[sheet.getName()] = n2; }
    // Team_Moves for this month, metadata of this month.
    var moves = ss.getSheetByName(TEAM_MOVES_SHEET_);
    if (moves && moves.getLastRow() > 1) {
      var rg = moves.getRange(2, 1, moves.getLastRow() - 1, 5), v = rg.getValues();
      v.forEach(function (r) { if (tmKey_(r[0]) === tmKey_(sheet.getName())) { if (tmKey_(r[3]) === tmKey_(oldName)) r[3] = newName; if (tmKey_(r[4]) === tmKey_(oldName)) r[4] = newName; } });
      rg.setValues(v);
    }
    var meta = ss.getSheetByName('ACEB_Export_Metadata');
    if (meta && meta.getLastRow() > 1) {
      var mrg = meta.getRange(2, 1, meta.getLastRow() - 1, 3), mvv = mrg.getValues();
      mvv.forEach(function (r) { if (tmKey_(r[0]) === tmKey_(sheet.getName()) && tmKey_(r[2]) === tmKey_(oldName)) r[2] = newName; });
      mrg.setValues(mvv);
    }
    var props = PropertiesService.getScriptProperties();
    try { tmRenameJsonKeys_(props, featGoalsKey_(sheet.getName()), ['teams'], oldName, newName); } catch (e) {}
    tmRenameJsonKeys_(props, 'MCT_ANOMALY', ['teams'], oldName, newName);
    var aliases = {};
    try { aliases = JSON.parse(props.getProperty('TEAM_ALIASES') || '{}'); } catch (e) {}
    aliases[oldName] = newName;
    props.setProperty('TEAM_ALIASES', JSON.stringify(aliases));
    logSystemData_('RENAME_TEAM', user.name || user.username, sheet.getName(),
      'เปลี่ยนชื่อทีม ' + oldName + ' เป็น ' + newName + ' · ' + JSON.stringify(changed), 'SUCCESS');
    try { invalidateRevenueCache_(); } catch (e) {}
    try { CacheService.getScriptCache().removeAll(['team_status', 'logos']); } catch (e) {}
    return { success: true, message: 'เปลี่ยนชื่อทีมเป็น ' + newName + ' แล้ว (ชีตเดือนก่อนหน้าคงชื่อเดิม)', changed: changed };
  });
}

/* ------------------------------------------------------------------ */
/* 3. Rename a VJ                                                      */
/* ------------------------------------------------------------------ */

/** payload: {monthSheet, oldName, newName, dryRun} */
function teamRenameVJ(payload, sessionToken) {
  var user = tmUser_(sessionToken);
  payload = payload || {};
  return tmRun_(function () {
    var ss = openAppSpreadsheet_();
    var oldName = String(payload.oldName || '').trim(), newName = String(payload.newName || '').trim();
    if (!oldName || !newName || newName.length > 100 || isHeaderOrReserved_(newName) || isTotalRow_(newName)) throw new Error('ชื่อ VJ ใหม่ไม่ถูกต้อง');
    if (tmKey_(oldName) === tmKey_(newName)) throw new Error('ชื่อใหม่เหมือนชื่อเดิม');
    var sheet = getTargetSheet_(String(payload.monthSheet || '').trim());
    if (!sheet) throw new Error('ไม่พบชีตรายเดือนที่เลือก');
    var m = tmMasterRow_(ss, oldName);
    if (!m) throw new Error('ไม่พบ ' + oldName + ' ในชีต vj mc all');
    if (tmMasterRow_(ss, newName)) throw new Error('มี VJ ชื่อ ' + newName + ' อยู่แล้ว');
    var grid = tmGrid_(sheet), rows = [];
    grid.values.forEach(function (r, i) { if (tmKey_(r[grid.cols.vjCol]) === tmKey_(oldName)) rows.push(i + 1); });
    var preview = { oldName: oldName, newName: newName, month: sheet.getName(), monthRows: rows.length, tiktokId: m.tiktokId };
    if (payload.dryRun) return { success: true, preview: preview };
    m.sheet.getRange(m.row, 2).setValue(newName);
    rows.forEach(function (r) { sheet.getRange(r, grid.cols.vjCol + 1).setValue(newName); });
    var moves = ss.getSheetByName(TEAM_MOVES_SHEET_);
    if (moves && moves.getLastRow() > 1) {
      var rg = moves.getRange(2, 1, moves.getLastRow() - 1, 2), v = rg.getValues();
      v.forEach(function (r) { if (tmKey_(r[0]) === tmKey_(sheet.getName()) && tmKey_(r[1]) === tmKey_(oldName)) r[1] = newName; });
      rg.setValues(v);
    }
    var props = PropertiesService.getScriptProperties(), aliases = {};
    try { aliases = JSON.parse(props.getProperty('VJ_ALIASES') || '{}'); } catch (e) {}
    aliases[oldName] = newName;
    props.setProperty('VJ_ALIASES', JSON.stringify(aliases));
    logSystemData_('RENAME_VJ', user.name || user.username, sheet.getName(),
      'เปลี่ยนชื่อ VJ ' + oldName + ' เป็น ' + newName + ' (TikTok ' + (m.tiktokId || '-') + ', ' + rows.length + ' แถวในเดือน)', 'SUCCESS');
    try { invalidateRevenueCache_(); } catch (e) {}
    return { success: true, message: 'เปลี่ยนชื่อเป็น ' + newName + ' แล้ว (ชีตเดือนก่อนหน้าคงชื่อเดิม)' };
  });
}

/** Moves list for the page. */
function getTeamMoves(monthSheet, sessionToken) {
  tmUser_(sessionToken);
  var sheet = getTargetSheet_(String(monthSheet || '').trim());
  if (!sheet) return { success: false, message: 'ไม่พบชีตรายเดือนที่เลือก' };
  var sh = openAppSpreadsheet_().getSheetByName(TEAM_MOVES_SHEET_), list = [];
  if (sh && sh.getLastRow() > 1)
    sh.getRange(2, 1, sh.getLastRow() - 1, 8).getDisplayValues().forEach(function (r) {
      if (tmKey_(r[0]) === tmKey_(sheet.getName())) list.push({ vj: r[1], from: r[3], to: r[4], day: r[5], at: r[6], by: r[7] });
    });
  return { success: true, moves: list, lockedDays: tmLockedDays_(sheet.getName()) };
}


/**
 * ACE LIVE – performance monitor (server + local browser + desktop/Android app).
 *
 * Every signed-in client measures its own server calls (round-trip ms per function,
 * failures), page load, page-switch time, long tasks, memory, network and, in the
 * desktop app, whole-machine CPU/RAM (window.__aceSys). It sends a small batch every
 * ~2 min with getPerfBeacon (name starts with "get" so the fast-cache block does not
 * clear its cache). The server folds batches into one aggregate per day in
 * Script Properties (PERF_D_yyyyMMdd, kept 8 days) and live per-client snapshots in
 * CacheService. getPerfMonitor (SUPER_ADMIN) adds live server probes + quotas.
 */
var PERF_PREFIX_ = 'PERF_D_';
var PERF_KEEP_DAYS_ = 8;
var PERF_MAX_FNS_ = 45;
var PERF_SLOW_MS_ = 5000;

function perfTz_() { return Session.getScriptTimeZone() || 'Asia/Bangkok'; }
function perfDay_(d) { return Utilities.formatDate(d || new Date(), perfTz_(), 'yyyyMMdd'); }
function perfNum_(v, max) { v = Number(v); return isFinite(v) && v >= 0 ? Math.min(v, max || 1e9) : 0; }
function perfStr_(v, n) { return String(v == null ? '' : v).replace(/[^\w .:\/\-()]/g, '').slice(0, n || 40); }

function perfEmptyDay_() {
  return { fns: {}, pages: {}, plat: {}, load: { n: 0, ms: 0, max: 0 }, lt: 0, errs: 0, beacons: 0, hours: {} };
}

/** Client beacon. Any signed-in role. Never throws to the client. */
function getPerfBeacon(batch, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION');
    if (!batch || typeof batch !== 'object') return { success: true };
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(1500)) return { success: true, skipped: true };
    try {
      var props = PropertiesService.getScriptProperties();
      var key = PERF_PREFIX_ + perfDay_();
      var day; try { day = JSON.parse(props.getProperty(key) || 'null'); } catch (e) { day = null; }
      day = day || perfEmptyDay_();
      day.beacons++;
      var hour = Utilities.formatDate(new Date(), perfTz_(), 'HH');
      var hb = day.hours[hour] = day.hours[hour] || { n: 0, ms: 0, err: 0 };
      (batch.calls || []).slice(0, 300).forEach(function (c) {
        var fn = perfStr_(c.fn, 40); if (!fn) return;
        var ms = perfNum_(c.ms, 360000);
        var f = day.fns[fn] = day.fns[fn] || { n: 0, ms: 0, max: 0, err: 0, slow: 0, cache: 0 };
        if (c.cache) { f.cache++; return; }
        f.n++; f.ms += ms; if (ms > f.max) f.max = ms;
        if (ms >= PERF_SLOW_MS_) f.slow++;
        if (!c.ok) { f.err++; day.errs++; hb.err++; }
        hb.n++; hb.ms += ms;
      });
      (batch.pages || []).slice(0, 60).forEach(function (p) {
        var k = perfStr_(p.page, 30); if (!k) return;
        var g = day.pages[k] = day.pages[k] || { n: 0, ms: 0, max: 0 };
        var ms = perfNum_(p.ms, 120000); g.n++; g.ms += ms; if (ms > g.max) g.max = ms;
      });
      if (batch.load && batch.load.ms) {
        var ms2 = perfNum_(batch.load.ms, 300000);
        day.load.n++; day.load.ms += ms2; if (ms2 > day.load.max) day.load.max = ms2;
      }
      day.lt += perfNum_(batch.longTaskMs, 600000);
      var a = batch.app || {};
      var kind = /^(desktop|android|mobile|web)$/.test(a.kind) ? a.kind : 'web';
      var pl = day.plat[kind] = day.plat[kind] || { beacons: 0, users: {}, vers: {}, cpu: 0, cpuN: 0, ram: 0, ramN: 0, rtt: 0, rttN: 0, boot: 0, bootN: 0 };
      pl.beacons++;
      pl.users[perfStr_(user && (user.username || user.name), 30) || '?'] = 1;
      if (a.ver) pl.vers[perfStr_(a.ver, 16)] = (pl.vers[perfStr_(a.ver, 16)] || 0) + 1;
      if (a.cpu != null) { pl.cpu += perfNum_(a.cpu, 100); pl.cpuN++; }
      if (a.ram != null) { pl.ram += perfNum_(a.ram, 100); pl.ramN++; }
      if (batch.net && batch.net.rtt != null) { pl.rtt += perfNum_(batch.net.rtt, 60000); pl.rttN++; }
      if (batch.load && batch.load.ms) { pl.boot += perfNum_(batch.load.ms, 300000); pl.bootN++; }
      // keep the property under the 9 KB limit: drop the least-used functions
      var names = Object.keys(day.fns);
      if (names.length > PERF_MAX_FNS_) {
        names.sort(function (x, y) { return (day.fns[y].n + day.fns[y].cache) - (day.fns[x].n + day.fns[x].cache); });
        names.slice(PERF_MAX_FNS_).forEach(function (n) { delete day.fns[n]; });
      }
      var json = JSON.stringify(day);
      if (json.length > 8800) { day.pages = {}; json = JSON.stringify(day); }
      props.setProperty(key, json);
      perfPrune_(props);
    } finally { lock.releaseLock(); }
    try {
      var snap = { u: perfStr_(user && (user.username || user.name), 30), t: Date.now(), app: batch.app || {}, net: batch.net || {}, mem: batch.mem || null, load: batch.load || null, ua: perfStr_(batch.ua, 120) };
      var cache = CacheService.getScriptCache();
      var live; try { live = JSON.parse(cache.get('PERF_LIVE') || '{}'); } catch (e) { live = {}; }
      live[snap.u + '|' + perfStr_(batch.cid, 12)] = snap;
      var cut = Date.now() - 15 * 60000;
      Object.keys(live).forEach(function (k) { if (live[k].t < cut) delete live[k]; });
      cache.put('PERF_LIVE', JSON.stringify(live).slice(0, 95000), 1800);
    } catch (e) {}
    return { success: true };
  });
}

function perfPrune_(props) {
  if (Math.random() > 0.05) return;
  var cut = perfDay_(new Date(Date.now() - PERF_KEEP_DAYS_ * 86400000));
  Object.keys(props.getProperties()).forEach(function (k) {
    if (k.indexOf(PERF_PREFIX_) === 0 && k.slice(PERF_PREFIX_.length) < cut) props.deleteProperty(k);
  });
}

function perfTime_(fn) {
  var t = Date.now();
  try { fn(); return { ms: Date.now() - t, ok: true }; } catch (e) { return { ms: Date.now() - t, ok: false, err: String(e && e.message || e).slice(0, 120) }; }
}

/** Live server probes: how long the basic building blocks take right now. */
function perfProbe_() {
  var probes = [];
  var ss = null;
  probes.push(['เปิดไฟล์ชีตหลัก', perfTime_(function () { ss = openAppSpreadsheet_(); ss.getSheets().length; })]);
  probes.push(['อ่านชีตเดือนล่าสุด (100 แถว)', perfTime_(function () {
    var sh = ss.getSheets().filter(function (s) { return /\d{4}|มกรา|กุมภา|มีนา|เมษา|พฤษภา|มิถุนา|กรกฎา|สิงหา|กันยา|ตุลา|พฤศจิกา|ธันวา/.test(s.getName()); })[0] || ss.getSheets()[0];
    sh.getRange(1, 1, Math.min(100, Math.max(1, sh.getLastRow())), Math.max(1, Math.min(30, sh.getLastColumn()))).getValues();
  })]);
  probes.push(['CacheService อ่าน/เขียน', perfTime_(function () { var c = CacheService.getScriptCache(); c.put('PERF_PING', '1', 60); c.get('PERF_PING'); })]);
  probes.push(['Script Properties อ่าน', perfTime_(function () { PropertiesService.getScriptProperties().getProperty('PERF_PING'); })]);
  probes.push(['LockService', perfTime_(function () { var l = LockService.getScriptLock(); if (l.tryLock(3000)) l.releaseLock(); })]);
  return probes.map(function (p) { return { name: p[0], ms: p[1].ms, ok: p[1].ok, err: p[1].err || '' }; });
}

function perfQuota_() {
  var q = {};
  try { q.mailLeft = MailApp.getRemainingDailyQuota(); } catch (e) { q.mailLeft = null; }
  try { q.triggers = ScriptApp.getProjectTriggers().length; } catch (e) { q.triggers = null; }
  try {
    var all = PropertiesService.getScriptProperties().getProperties(), bytes = 0;
    Object.keys(all).forEach(function (k) { bytes += k.length + String(all[k]).length; });
    q.propsKB = Math.round(bytes / 1024); q.propsLimitKB = 500; q.propsCount = Object.keys(all).length;
  } catch (e) {}
  return q;
}

/** Dashboard data. SUPER_ADMIN only. */
function getPerfMonitor(days, sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    days = Math.max(1, Math.min(PERF_KEEP_DAYS_, Number(days) || 1));
    var t0 = Date.now();
    var props = PropertiesService.getScriptProperties();
    var list = [];
    for (var i = 0; i < days; i++) {
      var d = perfDay_(new Date(Date.now() - i * 86400000));
      var raw = props.getProperty(PERF_PREFIX_ + d);
      if (raw) { try { list.push({ day: d, data: JSON.parse(raw) }); } catch (e) {} }
    }
    var trend = [];
    for (var j = 0; j < PERF_KEEP_DAYS_; j++) {
      var dd = perfDay_(new Date(Date.now() - j * 86400000)), r = props.getProperty(PERF_PREFIX_ + dd), n = 0, ms = 0, err = 0;
      if (r) { try { var o = JSON.parse(r); Object.keys(o.fns).forEach(function (k) { n += o.fns[k].n; ms += o.fns[k].ms; err += o.fns[k].err; }); } catch (e) {} }
      trend.unshift({ day: dd, calls: n, avg: n ? Math.round(ms / n) : 0, err: err });
    }
    var live = {};
    try { live = JSON.parse(CacheService.getScriptCache().get('PERF_LIVE') || '{}'); } catch (e) {}
    var pulse = null;
    try { if (typeof qtHealthPulse_ === 'function') pulse = qtHealthPulse_(false); } catch (e) {}
    return {
      success: true,
      at: Utilities.formatDate(new Date(), perfTz_(), 'yyyy-MM-dd HH:mm:ss'),
      days: list, trend: trend,
      probes: perfProbe_(), quota: perfQuota_(), pulse: pulse,
      live: Object.keys(live).map(function (k) { return live[k]; }),
      slowMs: PERF_SLOW_MS_, serverMs: Date.now() - t0
    };
  });
}

/** SUPER_ADMIN: clear collected stats. */
function resetPerfMonitor(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var props = PropertiesService.getScriptProperties();
    Object.keys(props.getProperties()).forEach(function (k) { if (k.indexOf(PERF_PREFIX_) === 0) props.deleteProperty(k); });
    CacheService.getScriptCache().remove('PERF_LIVE');
    return { success: true };
  });
}

/* Custom roles: profiles can only narrow one of the existing server roles. */
var FEAT_CUSTOM_ROLE_PREFIX_ = 'ACE_CUSTOM_ROLE_';
function featCustomRoleCacheRevision_() {
  try { var cache = CacheService.getScriptCache(), hit = cache.get('ace_custom_role_rev'); if (hit) return hit; var revision = featProps_().getProperty('ACE_CUSTOM_ROLE_REV') || '0'; cache.put('ace_custom_role_rev', revision, 60); return revision; } catch (e) { return '0'; }
}
function featCustomRoleKey_(value) {
  var key = String(value || '').trim().toUpperCase();
  return /^CUSTOM_[A-F0-9]{8}$/.test(key) ? key : '';
}
function featCustomRoleGet_(value) {
  var key = featCustomRoleKey_(value);
  if (!key) return null;
  var cache = CacheService.getScriptCache(), cacheKey = 'custom_role_' + featCustomRoleCacheRevision_() + '_' + key;
  try { var cached = cache.get(cacheKey); if (cached) return JSON.parse(cached); } catch (ignore) {}
  var result = null;
  try { result = JSON.parse(featProps_().getProperty(FEAT_CUSTOM_ROLE_PREFIX_ + key) || 'null'); } catch (ignore2) {}
  if (!result || result.key !== key || result.active === false) return null;
  try { cache.put(cacheKey, JSON.stringify(result), 300); } catch (ignore3) {}
  return result;
}
function featCustomRoleCatalog_() {
  return [
    {id:'form',label:'บันทึกยอด',roles:['ADMIN']},
    {id:'summary',label:'Dashboard',roles:['ADMIN']},
    {id:'reports',label:'รายงานยอด / Ranking',roles:['ADMIN']},
    {id:'downloads',label:'ดาวน์โหลดรายงาน',roles:['ADMIN']},
    {id:'kpi',label:'KPI',roles:['ADMIN']},
    {id:'bonus',label:'รายได้ TikTok / ค่าคอม',roles:['ADMIN']},
    {id:'op',label:'สรุปงาน OP',roles:['ADMIN','OP']},
    {id:'revenue',label:'รายได้',roles:['ADMIN','VJ']},
    {id:'notificationCenter',label:'ศูนย์แจ้งเตือน',roles:['ADMIN']},
    {id:'audit',label:'ตรวจยอดรายวัน',roles:[]},
    {id:'dayLock',label:'ปิดยอดรายวัน',roles:['ADMIN']},
    {id:'sendUser',label:'ส่งข้อมูล USER',roles:['ADMIN']},
    {id:'myPerf',label:'ผลงานของฉัน',roles:['ADMIN','OP','VJ']},
    {id:'leaderboard',label:'Leaderboard',roles:['ADMIN','OP','VJ']},
    {id:'mcSchedule',label:'ตารางงาน MC',roles:['ADMIN','OP']},
    {id:'forecast',label:'คาดการณ์สิ้นเดือน',roles:['ADMIN','OP']},
    {id:'auditLog',label:'Audit log',roles:['ADMIN']},
    {id:'editHistory',label:'ประวัติการแก้ยอด',roles:['ADMIN']},
    {id:'users',label:'จัดการผู้ใช้',roles:[]},
    {id:'automation',label:'แจ้งเตือน / สำรองข้อมูล',roles:[]},
    {id:'changePassword',label:'เปลี่ยนรหัสผ่าน',roles:['ADMIN','OP','VJ']},
    {id:'profiles',label:'โปรไฟล์',roles:['ADMIN','OP','VJ']},
    {id:'health',label:'สุขภาพระบบ',roles:[]},
    {id:'desktop',label:'ติดตั้งบน PC / Mac',roles:['ADMIN','OP','VJ']},
    {id:'teamReport',label:'รายงานทีม',roles:['ADMIN']},
    {id:'opAccess',label:'จัดการ OP และสิทธิ์',roles:[]},
    {id:'teamManagement',label:'จัดการ VJ / ทีม / MC',roles:[]},
    {id:'teamMove',label:'ย้ายทีม / เปลี่ยนชื่อ',roles:[]},
    {id:'studioSettings',label:'ตั้งค่า Studio',roles:[]},
    {id:'logs',label:'Log ระบบ',roles:[]},
    {id:'notifications',label:'ตั้งค่าแจ้งเตือน',roles:[]},
    {id:'animation',label:'จัดการ Animation',roles:[]},
    {id:'chatSettings',label:'ตั้งค่าแชท',roles:[]},
    {id:'scoreCalc',label:'คำนวณยอดเกม',roles:['ADMIN']}
  ];
}
function featCustomRoleForAssignment_(value) { return featCustomRoleGet_(value); }
function listManagedRoles(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var roles = Object.keys(featProps_().getProperties()).filter(function (k) { return k.indexOf(FEAT_CUSTOM_ROLE_PREFIX_) === 0; }).map(function (k) { try { return JSON.parse(featProps_().getProperty(k)); } catch (e) { return null; } }).filter(function (r) { return r && r.key && r.active !== false; });
    return {success:true, roles:roles, pages:featCustomRoleCatalog_(), baseRoles:['ADMIN','OP','VJ']};
  });
}
function saveManagedRole(payload, sessionToken) {
  return featRun_(sessionToken, function () {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN'); payload = payload || {};
    var name = String(payload.name || '').trim(), baseRole = String(payload.baseRole || '').toUpperCase();
    if (name.length < 2 || name.length > 50) throw new Error('ชื่อ Role ต้องยาว 2–50 ตัวอักษร');
    if (['ADMIN','OP','VJ'].indexOf(baseRole) < 0) throw new Error('เลือก Role พื้นฐาน ADMIN, OP หรือ VJ');
    var catalog = featCustomRoleCatalog_(), eligible = catalog.filter(function (p) { return p.roles.indexOf(baseRole) >= 0; }).map(function (p) { return p.id; });
    var requested = Array.isArray(payload.pages) ? payload.pages.map(String) : [];
    var pages = requested.filter(function (p, i, a) { return eligible.indexOf(p) >= 0 && a.indexOf(p) === i; });
    if (!pages.length) throw new Error('เลือกหน้าอย่างน้อย 1 หน้าที่ Role พื้นฐานมีสิทธิ์');
    return featWithLock_(function () {
      var props = featProps_(), key = featCustomRoleKey_(payload.key) || ('CUSTOM_' + Utilities.getUuid().replace(/-/g,'').substring(0,8).toUpperCase());
      var existing = featCustomRoleGet_(key); if (payload.key && !existing) throw new Error('ไม่พบ Role ที่ต้องการแก้ไข');
      var all = Object.keys(props.getProperties()).filter(function (k) { return k.indexOf(FEAT_CUSTOM_ROLE_PREFIX_) === 0; }).map(function (k) { try { return JSON.parse(props.getProperty(k)); } catch(e) { return null; } }).filter(Boolean);
      if (!existing && all.length >= 40) throw new Error('สร้าง Role ได้สูงสุด 40 Role');
      if (all.some(function (r) { return r.key !== key && String(r.name).toLowerCase() === name.toLowerCase(); })) throw new Error('มีชื่อ Role นี้แล้ว');
      var record = {key:key, name:name, baseRole:baseRole, pages:pages, active:true, updatedAt:new Date().toISOString(), updatedBy:actor.username || actor.name || ''};
      props.setProperty(FEAT_CUSTOM_ROLE_PREFIX_ + key, JSON.stringify(record));
      props.setProperty('ACE_CUSTOM_ROLE_REV', String(Date.now()));
      CacheService.getScriptCache().remove('ace_custom_role_rev');
      featClearRoleCache_();
      featAudit_('ROLE_CREATE_OR_UPDATE', actor, 'Role_Access_Config', name + ' (' + baseRole + ')');
      return {success:true, role:record};
    });
  });
}
function deleteManagedRole(key, sessionToken) {
  return featRun_(sessionToken, function () {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN'), role = featCustomRoleGet_(key);
    if (!role) throw new Error('ไม่พบ Role นี้');
    return featWithLock_(function () { var users = featReadUsers_(featUsersSheet_()); if (users.some(function (u) { return u.assignedRole === role.key; })) throw new Error('ยังมีบัญชีที่ใช้ Role นี้ กรุณาเปลี่ยน Role ของบัญชีก่อน'); featProps_().deleteProperty(FEAT_CUSTOM_ROLE_PREFIX_ + role.key); featProps_().setProperty('ACE_CUSTOM_ROLE_REV', String(Date.now())); CacheService.getScriptCache().remove('ace_custom_role_rev'); featClearRoleCache_(); featAudit_('ROLE_DELETE', actor, 'Role_Access_Config', role.name); return {success:true}; });
  });
}









var SHARE_LINK_PREFIX_ = 'ACE_SHARE_PAGE_', SHARE_LINK_MAX_ = 1000, SHARE_LINK_DAYS_ = 365;

/**
 * Store a share link and return its token. Expired and unreadable links are deleted, the same link is reused
 * instead of stored again, and at most SHARE_LINK_MAX_ are kept (the ones that expire first go).
 */
function shareLinkStore_(record) {
  var props = PropertiesService.getScriptProperties(), all = props.getProperties(), now = Date.now(), live = [], same = '';
  Object.keys(all).forEach(function (k) {
    if (k.indexOf(SHARE_LINK_PREFIX_) !== 0) return;
    var x = null;
    try { x = JSON.parse(all[k]); } catch (e) {}
    if (!x || !x.expires || x.expires <= now) return void props.deleteProperty(k);
    if (x.page === record.page && x.from === record.from && x.role === record.role && x.account === record.account) same = k;
    live.push({ key: k, expires: x.expires });
  });
  record.expires = now + SHARE_LINK_DAYS_ * 86400000;
  if (!same) {
    live.sort(function (a, b) { return a.expires - b.expires; });
    while (live.length >= SHARE_LINK_MAX_) props.deleteProperty(live.shift().key);
  }
  var key = same || SHARE_LINK_PREFIX_ + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  props.setProperty(key, JSON.stringify(record));
  return key.slice(SHARE_LINK_PREFIX_.length);
}
/** Public: resolve a ?s=<token> share link before login. Returns only page/from/role/account, same as a ?page= link shows. */
function getSharePageLinkMeta(token) {
  token = String(token || '');
  return /^[a-f0-9]{16}$/.test(token) ? getSharePageLinkMeta_(token) : null;
}
function getSharePageLinkMeta_(token) {
  token=String(token||''); if(!/^[a-f0-9]{16}$/i.test(token))return null;
  var key='ACE_SHARE_PAGE_'+token,props=PropertiesService.getScriptProperties(),raw=props.getProperty(key); if(!raw)return null;
  try{var x=JSON.parse(raw);if(!x.expires||x.expires<=Date.now()){props.deleteProperty(key);return null;}return {page:String(x.page||''),from:String(x.from||''),role:String(x.role||''),account:String(x.account||'')}}catch(e){props.deleteProperty(key);return null;}
}


/** Override: create an actual TinyURL for an opaque, login-protected page token. */
function createSharePageShortLink(longUrl, sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SESSION');
    var base = ScriptApp.getService().getUrl() || '';
    /* Apps Script has no URL class (new URL threw, so every copy failed): parse the link by hand. */
    var strip = function (u) { return String(u).split('#')[0].split('?')[0].replace(/\/+$/, ''); };
    longUrl = String(longUrl || '');
    if (!base || longUrl.length > 2048 || !/^https:\/\//i.test(longUrl) || strip(longUrl) !== strip(base))
      return { success:false, message:'อนุญาตเฉพาะลิงก์ของแอปนี้' };
    var qs = {}; String(longUrl.split('#')[0].split('?')[1] || '').split('&').forEach(function (kv) {
      if (!kv) return; var p = kv.split('='); var k = p.shift();
      try { qs[decodeURIComponent(k)] = decodeURIComponent(p.join('=').replace(/\+/g, ' ')); } catch (err) {}
    });
    var page = String(qs.page || '');
    if (!/^[A-Za-z]{2,30}$/.test(page)) return { success:false, message:'ไม่พบหน้าปลายทางที่เลือก' };
    var props = PropertiesService.getScriptProperties(), apiToken = String(props.getProperty('TINYURL_API_TOKEN') || '').trim();
    var needsTinyUrl = !apiToken;;
    var record = { page:page, from:String(qs.from || '').slice(0,60), role:String(qs.role || '').slice(0,40), account:String(qs.account || '').slice(0,40) };
    var token = shareLinkStore_(record);
    var opaqueUrl = base.split('?')[0] + '?s=' + token, response, body = {}; if (needsTinyUrl) return { success:true, shortUrl:opaqueUrl, isTiny:false, expiresInDays:365 };
    try {
      response = UrlFetchApp.fetch('https://api.tinyurl.com/create', { method:'post', contentType:'application/json', muteHttpExceptions:true, headers:{ Authorization:'Bearer ' + apiToken, Accept:'application/json' }, payload:JSON.stringify({url:opaqueUrl}) });
      body = JSON.parse(response.getContentText() || '{}');
    } catch (e) { return { success:true, shortUrl:opaqueUrl, isTiny:false, expiresInDays:365 }; }
    var shortUrl = String(body && body.data && body.data.tiny_url || '').trim();
    if (response.getResponseCode() < 200 || response.getResponseCode() >= 300 || !/^https:\/\/tinyurl\.com\/[A-Za-z0-9_-]+$/i.test(shortUrl)) {
      return { success:true, shortUrl:opaqueUrl, isTiny:false, expiresInDays:365 };
    }
    return { success:true, shortUrl:shortUrl, expiresInDays:365 };
  });
}


/**
 * ACE OPERATIONS HUB V2.1 — Phase 1 (slice 1): Smart KPI + MC roster
 * New file. Reads legacy data READ-ONLY and never changes existing formulas:
 * the month-end projection reuses featProject_/featForecast_ (Features.gs) as
 * calculation version "legacy-v1"; everything added here is labelled "hub-kpi-1".
 * Feature flag: Script Property HUB_ENABLED = 'true' (default off -> RPCs refuse).
 */

var HUB_CALC_VERSION_ = 'hub-kpi-1';
var HUB_LEGACY_CALC_ = 'legacy-v1 (featProject_)';

function hubEnabled_() {
  return String(PropertiesService.getScriptProperties().getProperty('HUB_ENABLED') || '').toLowerCase() === 'true';
}

function hubRequire_(sessionToken, requirement) {
  if (!hubEnabled_()) throw new Error('Operations Hub ยังปิดอยู่ (HUB_ENABLED)');
  var user = requireRole_(sessionToken, requirement || 'TEAM_READ');
  if (String(user.role || '').toUpperCase() === 'VJ') throw new Error('role นี้ไม่มีสิทธิ์ใช้ Operations Hub');
  return user;
}

/** SUPER_ADMIN: turn the hub on/off. */
function hubSetEnabled(enabled, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    PropertiesService.getScriptProperties().setProperty('HUB_ENABLED', enabled ? 'true' : 'false');
    featAudit_('HUB_FLAG', user, 'HUB_ENABLED', enabled ? 'true' : 'false');
    return { success: true, enabled: !!enabled };
  });
}

function hubStatus(sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'TEAM_READ');
    return { success: true, enabled: hubEnabled_(), role: user.role, calcVersion: HUB_CALC_VERSION_ };
  });
}

/** Sum of numeric cells for days in [from, to]; counts days that have a value. */
function hubSumDays_(days, from, to) {
  var sum = 0, filled = 0;
  for (var d = from; d <= to; d++) {
    var n = featNum_(days[d]);
    if (n !== null) { sum += n; filled++; }
  }
  return { sum: sum, filled: filled };
}

/** Risk level 0 (ok) .. 3 (critical) from the legacy status + pace vs expected-to-date. */
function hubRisk_(status, paceRatio) {
  if (status === 'achieved' || status === 'on_track') return paceRatio !== null && paceRatio < 0.95 ? 1 : 0;
  if (status === 'at_risk') return 2;
  if (status === 'behind') return 3;
  return 0;
}

function hubEnrich_(row, closed, dim, trend, filled) {
  var expected = row.target ? Math.round((row.target * closed) / dim) : null;
  var pace = expected ? row.mtd / expected : null;
  row.expectedToDate = expected;
  row.gapToDate = expected === null ? null : row.mtd - expected;
  row.targetGap = row.target ? Math.max(0, row.target - row.mtd) : null;
  row.paceRatio = pace === null ? null : Math.round(pace * 100) / 100;
  row.risk = hubRisk_(row.status, pace);
  row.trend = trend;
  if (filled !== undefined) row.coverage = closed ? Math.round((filled / closed) * 100) : 100;
  return row;
}

/**
 * Smart KPI for one month sheet (read-only).
 * Returns overall/team/VJ rows with: mtd, target, expectedToDate, gapToDate, targetGap,
 * projected (legacy), requiredPerDay (legacy), risk 0-3, trend %, contribution %, coverage %.
 */
function hubGetSmartKpi(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = hubRequire_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    var ss = openAppSpreadsheet_();
    var sheet = featMonthSheetByName_(ss, monthName);
    var legacy = featForecast_(sheet, scope); // unchanged legacy calculation
    var parsed = featParseMonth_(sheet);
    var closed = legacy.closedDays, dim = legacy.daysInMonth;
    var w = Math.min(7, Math.floor(closed / 2));
    var vjMeta = {}, teamTrend = {}, overallTrend = { a: 0, b: 0 };
    parsed.vjs.forEach(function (v) {
      if (!featCanSee_(scope, v.team, v.vj)) return;
      var all = hubSumDays_(v.days, 1, closed);
      var last = w ? hubSumDays_(v.days, closed - w + 1, closed).sum : 0;
      var prev = w ? hubSumDays_(v.days, closed - 2 * w + 1, closed - w).sum : 0;
      vjMeta[v.team + '|' + v.vj] = { filled: all.filled, last: last, prev: prev };
      var t = teamTrend[v.team] || (teamTrend[v.team] = { a: 0, b: 0 });
      t.a += last; t.b += prev; overallTrend.a += last; overallTrend.b += prev;
    });
    var pct = function (a, b) { return b ? Math.round(((a - b) / b) * 100) : null; };
    var total = legacy.overall.mtd || 0;
    var teams = legacy.teams.map(function (t) {
      var tr = teamTrend[t.team] || { a: 0, b: 0 };
      hubEnrich_(t, closed, dim, pct(tr.a, tr.b));
      t.contribution = total ? Math.round((t.mtd / total) * 1000) / 10 : 0;
      return t;
    });
    var vjs = legacy.vjs.map(function (v) {
      var m = vjMeta[v.team + '|' + v.vj] || { filled: 0, last: 0, prev: 0 };
      hubEnrich_(v, closed, dim, pct(m.last, m.prev), m.filled);
      var teamRow = legacy.teams.filter(function (t) { return t.team === v.team; })[0];
      v.contribution = teamRow && teamRow.mtd ? Math.round((v.mtd / teamRow.mtd) * 1000) / 10 : 0;
      v.productivity = closed ? Math.round(v.mtd / Math.max(1, m.filled)) : 0; // per working (filled) day
      return v;
    });
    var overall = hubEnrich_(legacy.overall, closed, dim, pct(overallTrend.a, overallTrend.b));
    var missing = vjs.filter(function (v) { return v.coverage < 100; }).length;
    return {
      success: true,
      sheetName: legacy.sheetName,
      allSheets: getMonthlySheets_(ss).map(function (x) { return x.getName(); }),
      unit: 'DIAMOND',
      calcVersion: HUB_CALC_VERSION_,
      legacyCalc: HUB_LEGACY_CALC_,
      provisional: missing > 0,
      daysInMonth: dim,
      closedDays: closed,
      trendWindowDays: w,
      overall: overall,
      teams: teams,
      vjs: vjs,
      missingCoverageVJs: missing,
      generatedAt: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'),
      trace: [
        'mtd/target/projected/requiredPerDay/status = ' + HUB_LEGACY_CALC_ + ' (ไม่แก้สูตรเดิม)',
        'expectedToDate = round(target × closedDays / daysInMonth)',
        'risk: 0 ok · 1 pace<95% · 2 at_risk · 3 behind',
        'trend = (ยอด ' + w + ' วันล่าสุด − ' + w + ' วันก่อนหน้า) ÷ ' + w + ' วันก่อนหน้า',
        'contribution ทีม = ยอดทีม ÷ ยอดรวม; VJ = ยอด VJ ÷ ยอดทีม',
        'coverage = วันที่มีตัวเลข ÷ วันที่ปิดแล้ว; ไม่ครบ 100% = provisional'
      ]
    };
  });
}

/**
 * MC roster from both sources (owner decision 2026-12-20):
 *  - vj mc all column D = who is an MC (trim + case-insensitive "MC"), team = column C, name = column B
 *  - month sheet MC rows = daily queue (getMcSchedule logic, unchanged)
 */
function hubGetMcRoster(monthName, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = hubRequire_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    var ss = openAppSpreadsheet_();
    var master = ss.getSheetByName('vj mc all');
    if (!master || master.getLastRow() < 2) throw new Error('ไม่พบชีต vj mc all');
    var values = master.getRange(1, 1, master.getLastRow(), Math.max(13, Math.min(master.getLastColumn(), 13))).getDisplayValues();
    var header = { name: values[0][1], team: values[0][2], status: values[0][3], active: values[0][12] };
    var roster = {};
    for (var i = 1; i < values.length; i++) {
      var name = String(values[i][1] || '').trim();
      var team = String(values[i][2] || '').trim();
      var colD = String(values[i][3] || '').trim().toUpperCase();
      if (!name || colD !== 'MC') continue;
      if (!scope.all && team && !mcCanSeeTeam_(scope, team)) continue;
      roster[featKey_(name)] = { name: name, homeTeam: team, active: String(values[i][12] || '').trim(), workedDays: 0, queueTeams: {}, inMaster: true };
    }
    var sched = getMcSchedule(monthName, sessionToken);
    if (!sched || sched.success === false) throw new Error((sched && sched.message) || 'อ่านตาราง MC ไม่ได้');
    var notInMaster = [];
    sched.mcs.forEach(function (m) {
      var r = roster[featKey_(m.name)];
      if (!r) { notInMaster.push(m.name); r = roster[featKey_(m.name)] = { name: m.name, homeTeam: '', active: '', workedDays: 0, queueTeams: {}, inMaster: false }; }
      r.workedDays = m.worked;
      r.plannedDays = m.planned;
      m.teams.forEach(function (t) { r.queueTeams[t] = true; });
    });
    var list = Object.keys(roster).map(function (k) {
      var r = roster[k];
      r.queueTeams = Object.keys(r.queueTeams);
      r.outsideHomeTeam = r.homeTeam ? r.queueTeams.filter(function (t) { return t !== r.homeTeam; }) : [];
      return r;
    }).sort(function (a, b) { return b.workedDays - a.workedDays || String(a.name).localeCompare(String(b.name)); });
    return {
      success: true,
      sheetName: sched.sheetName,
      allSheets: sched.allSheets,
      countedDays: sched.countedDays,
      header: header,
      mcs: list,
      notInMaster: notInMaster,
      daysWithoutMc: sched.unassigned
    };
  });
}
/**
 * ACE OPERATIONS HUB V2.1 — Phase 1: People registry with a stable Unique ID.
 * Sheet HUB_People (created only by hubPeopleSync, never duplicated). Sources are read-only:
 *   vj mc all  : B name, C team, D kind ("MC" = MC, else VJ), H TikTok ID, M status, N employee code
 *   Admin_Users: username + display name + role (OP / ADMIN=MC). Passwords are never read.
 * Rows are matched by employee code, then name. ID = employee code when present, else P-000001…; IDs are never reused or deleted.
 * Requires HUB_ENABLED (see HubKpi). Writes only by SUPER_ADMIN, under LockService.
 */

var HUB_PEOPLE_SHEET_ = 'HUB_People';
var HUB_PEOPLE_HEADERS_ = ['Person_ID', 'Employee_Code', 'Display_Name', 'Kind', 'Team', 'TikTok_ID', 'Username', 'Status', 'Aliases', 'Source', 'Created_At', 'Updated_At'];

function hubPeopleKey_(name) {
  return String(name || '').trim().replace(/^'/, '').toLowerCase().replace(/\s+/g, ' ');
}

function hubPeopleTxt_(v) {
  return typeof sheetText_ === 'function' ? sheetText_(v, 200) : String(v == null ? '' : v).replace(/^[=+\-@]/, "'$&").substring(0, 200);
}

/** Desired state from the legacy sources (read-only). */
function hubPeopleSources_(ss) {
  var out = {}, dups = [];
  var master = ss.getSheetByName('vj mc all');
  if (master && master.getLastRow() > 1) {
    var rows = master.getRange(2, 1, master.getLastRow() - 1, 14).getDisplayValues();
    rows.forEach(function (r) {
      var name = hubPeopleTxt_(String(r[1] || '').trim());
      if (!name) return;
      var key = hubPeopleKey_(name);
      if (out[key]) { dups.push(name); return; }
      out[key] = {
        name: name,
        kind: String(r[3] || '').trim().toUpperCase() === 'MC' ? 'MC' : 'VJ',
        team: String(r[2] || '').trim(),
        tiktok: String(r[7] || '').trim().replace(/^@/, ''),
        status: String(r[12] || '').trim() || 'active',
        username: '',
        code: String(r[13] || '').trim(),
        source: 'vj mc all'
      };
    });
  }
  var users = ss.getSheetByName('Admin_Users');
  if (users && users.getLastRow() > 1) {
    var cols = typeof adminUsersColumns_ === 'function' ? adminUsersColumns_(users) : { username: 1, name: 3, role: 4 };
    var data = users.getRange(2, 1, users.getLastRow() - 1, users.getLastColumn()).getDisplayValues();
    data.forEach(function (r) {
      var username = String(r[cols.username - 1] || '').trim();
      var name = hubPeopleTxt_(String(r[cols.name - 1] || '').trim() || username);
      var role = String(r[cols.role - 1] || '').trim().toUpperCase();
      if (!username || role === 'VJ') return;
      var key = hubPeopleKey_(name);
      var p = out[key];
      if (p) { p.username = username; if (p.source.indexOf('Admin_Users') < 0) p.source += ' + Admin_Users'; return; }
      out[key] = { name: name, kind: role === 'OP' ? 'OP' : role === 'SUPER_ADMIN' ? 'STAFF' : 'MC', team: '', tiktok: '', status: 'active', username: username, code: '', source: 'Admin_Users' };
    });
  }
  return { people: out, duplicates: dups };
}

function hubPeopleRead_(sheet) {
  var map = {}, maxId = 0, rows = [];
  if (!sheet || sheet.getLastRow() < 2) return { map: map, maxId: 0, rows: rows };
  rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, HUB_PEOPLE_HEADERS_.length).getDisplayValues();
  rows.forEach(function (r, i) {
    var n = /^P-\d+$/.test(String(r[0])) ? Number(String(r[0]).slice(2)) : 0;
    if (n > maxId) maxId = n;
    if (r[1]) map['code:' + hubPeopleKey_(r[1])] = { row: i + 2, values: r };
    [r[2]].concat(String(r[8] || '').split('|')).forEach(function (a) {
      var k = hubPeopleKey_(a);
      if (k && !map[k]) map[k] = { row: i + 2, values: r };
    });
  });
  return { map: map, maxId: maxId, rows: rows };
}

function hubPeoplePlan_(ss) {
  var src = hubPeopleSources_(ss);
  var sheet = ss.getSheetByName(HUB_PEOPLE_SHEET_);
  var cur = hubPeopleRead_(sheet);
  var adds = [], updates = [];
  Object.keys(src.people).forEach(function (k) {
    var p = src.people[k], hit = (p.code && cur.map['code:' + hubPeopleKey_(p.code)]) || cur.map[k];
    if (!hit) { adds.push(p); return; }
    var v = hit.values, changes = {};
    if (p.code && p.code !== v[1]) changes.Employee_Code = p.code;
    if (hubPeopleKey_(p.name) !== hubPeopleKey_(v[2]) || (p.name !== v[2] && p.name.charAt(0) !== "'")) changes.Display_Name = p.name;
    if (p.kind !== v[3] && !(v[3] === 'MC' && p.kind === 'STAFF')) changes.Kind = p.kind;
    if (p.team && p.team !== v[4]) changes.Team = p.team;
    if (p.tiktok && p.tiktok !== v[5]) changes.TikTok_ID = p.tiktok;
    if (p.username && p.username !== v[6]) changes.Username = p.username;
    if (p.status && p.status !== v[7]) changes.Status = p.status;
    if (changes.Display_Name && v[2]) changes.Aliases = (v[8] ? v[8] + '|' : '') + v[2];
    if (Object.keys(changes).length) updates.push({ row: hit.row, id: v[0], name: v[2], changes: changes });
  });
  return { sheetExists: !!sheet, existing: cur.rows.length, maxId: cur.maxId, adds: adds, updates: updates, duplicates: src.duplicates };
}

/** SUPER_ADMIN: show what a sync would do. Writes nothing. */
function hubPeopleDryRun(sessionToken) {
  return featRun_(sessionToken, function () {
    hubRequire_(sessionToken, 'SUPER_ADMIN');
    var plan = hubPeoplePlan_(openAppSpreadsheet_());
    return {
      success: true, dryRun: true, sheet: HUB_PEOPLE_SHEET_, sheetExists: plan.sheetExists, existing: plan.existing,
      toAdd: plan.adds.length, toUpdate: plan.updates.length, duplicates: plan.duplicates,
      sampleAdds: plan.adds.slice(0, 20).map(function (p) { return { name: p.name, code: p.code, kind: p.kind, team: p.team }; }),
      sampleUpdates: plan.updates.slice(0, 20)
    };
  });
}

/** SUPER_ADMIN: create HUB_People if missing, add new people, update changed fields. Never deletes. */
function hubPeopleSync(sessionToken) {
  return featRun_(sessionToken, function () {
    var user = hubRequire_(sessionToken, 'SUPER_ADMIN');
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new Error('มีคนกำลังซิงก์อยู่ ลองใหม่อีกครั้ง');
    try {
      var ss = openAppSpreadsheet_();
      var sheet = ss.getSheetByName(HUB_PEOPLE_SHEET_);
      if (!sheet) {
        sheet = ss.insertSheet(HUB_PEOPLE_SHEET_);
        sheet.getRange(1, 1, 1, HUB_PEOPLE_HEADERS_.length).setValues([HUB_PEOPLE_HEADERS_]).setFontWeight('bold');
        sheet.setFrozenRows(1);
      }
      var plan = hubPeoplePlan_(ss);
      var now = featFormat_(new Date(), 'yyyy-MM-dd HH:mm');
      var col = {};
      HUB_PEOPLE_HEADERS_.forEach(function (h, i) { col[h] = i + 1; });
      plan.updates.forEach(function (u) {
        Object.keys(u.changes).forEach(function (h) { sheet.getRange(u.row, col[h]).setValue(hubPeopleTxt_(u.changes[h])); });
        sheet.getRange(u.row, col.Updated_At).setValue(now);
      });
      var next = plan.maxId, used = {};
      hubPeopleRead_(sheet).rows.forEach(function (r) { used[hubPeopleKey_(r[0])] = true; });
      var rows = plan.adds.map(function (p) {
        // Owner rule 2026-12-20: use the existing employee code as the ID; generate P-xxxxxx only when missing or taken.
        var id = p.code && !used[hubPeopleKey_(p.code)] ? p.code : '';
        if (!id) { next++; id = 'P-' + ('000000' + next).slice(-6); }
        used[hubPeopleKey_(id)] = true;
        return [id, p.code, p.name, p.kind, p.team, p.tiktok, p.username, p.status, '', p.source, now, now].map(hubPeopleTxt_);
      });
      if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, HUB_PEOPLE_HEADERS_.length).setValues(rows);
      featAudit_('HUB_PEOPLE_SYNC', user, HUB_PEOPLE_SHEET_, 'added ' + rows.length + ', updated ' + plan.updates.length);
      return { success: true, added: rows.length, updated: plan.updates.length, duplicates: plan.duplicates, total: sheet.getLastRow() - 1 };
    } finally {
      lock.releaseLock();
    }
  });
}

/** People list for the user's scope (team scope for MC/OP). No passwords, no private fields. */
function hubListPeople(filter, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = hubRequire_(sessionToken, 'TEAM_READ');
    var scope = mcAccessScope_(user);
    var sheet = openAppSpreadsheet_().getSheetByName(HUB_PEOPLE_SHEET_);
    if (!sheet) return { success: true, ready: false, people: [], counts: {}, isSuperAdmin: String(user.role || '').toUpperCase() === 'SUPER_ADMIN' };
    var q = hubPeopleKey_(filter && filter.q), kind = String((filter && filter.kind) || '').toUpperCase();
    var people = hubPeopleRead_(sheet).rows.filter(function (r) {
      if (r[4] && !scope.all && !mcCanSeeTeam_(scope, r[4])) return false;
      if (kind && r[3] !== kind) return false;
      if (q && (r[0] + ' ' + r[1] + ' ' + r[2] + ' ' + r[4] + ' ' + r[5] + ' ' + r[8]).toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).map(function (r) {
      return { id: r[0], code: r[1], name: r[2], kind: r[3], team: r[4], tiktok: r[5], hasLogin: !!r[6], status: r[7], updatedAt: r[11] };
    });
    var counts = {};
    people.forEach(function (p) { counts[p.kind] = (counts[p.kind] || 0) + 1; });
    return { success: true, ready: true, people: people, counts: counts, isSuperAdmin: String(user.role || '').toUpperCase() === 'SUPER_ADMIN' };
  });
}

// signup qr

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


// work sso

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


// shortcuts

/* ===== Keyboard shortcuts per account (Script Property FEAT_KEYS_<username>). Append to the END of Features.gs. ===== */
function shortcutsProp_(username) {
  return 'FEAT_KEYS_' + encodeURIComponent(featKey_(username)).substring(0, 200); // Thai names stay distinct
}

/** The signed-in user's own shortcuts: { actionId: 'Mod+Shift+K' | '' (off) }. Missing = default. */
function getMyShortcuts(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var keys = {};
    try { keys = JSON.parse(featProps_().getProperty(shortcutsProp_(me.username)) || '{}') || {}; } catch (e) {}
    return { success: true, keys: keys };
  });
}

/** Replaces the signed-in user's shortcuts. Only known shapes are stored; an empty set removes the property. */
function saveMyShortcuts(keys, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var out = {}, ids = Object.keys(keys && typeof keys === 'object' ? keys : {});
    if (ids.length > 80) throw new Error('ปุ่มลัดมากเกินไป');
    ids.forEach(function (id) {
      var combo = keys[id];
      if (!/^(p:)?\w{2,30}$/.test(id) || typeof combo !== 'string') throw new Error('ปุ่มลัดไม่ถูกต้อง');
      if (combo && !/^(Mod\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F\d{1,2}|Home|End|PageUp|PageDown|Insert|[\/\\,.;'\[\]=`-])$/.test(combo)) throw new Error('ปุ่มลัดไม่ถูกต้อง');
      out[id] = combo;
    });
    var prop = shortcutsProp_(me.username);
    if (ids.length) featProps_().setProperty(prop, JSON.stringify(out));
    else featProps_().deleteProperty(prop);
    return { success: true };
  });
}
