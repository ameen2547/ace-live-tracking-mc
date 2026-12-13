/**
 * Two-way sync of admin accounts between ACE LIVE (sheet Admin_Users) and the Portal
 * spreadsheet (sheet Admins: Username, Password, DisplayName, CreatedAt, CreatedBy, Role).
 *
 * - Only ADMIN and SUPER_ADMIN accounts are synced (Portal knows only those roles).
 *   OP / VJ accounts stay in ACE LIVE only.
 * - Match by username (case-insensitive).
 * - A snapshot of the last synced state (Script Property PORTAL_SYNC_STATE) tells which side
 *   changed. If both sides changed the same account, ACE LIVE wins. An account that exists on
 *   both sides with different data and was never synced is left alone and reported as a conflict
 *   (fix one side so they match; from then on it syncs).
 * - An account removed on one side (after it had been synced) is removed on the other.
 *   Safety: if one run would delete more than PORTAL_SYNC_MAX_DELETES_ accounts, or a sheet
 *   reads as empty, the run stops and nothing is written.
 * - Runs after every user-management change in ACE LIVE and every 10 minutes by trigger
 *   (owner runs installPortalSync once in the editor).
 */
var PORTAL_SPREADSHEET_ID_ = '12Y62ZJ1iGAYl55u3hcp26PATNAadHf0Kf0bRdFxFl9Y';
var PORTAL_ADMINS_SHEET_ = 'Admins';
var PORTAL_SYNC_STATE_PROP_ = 'PORTAL_SYNC_STATE';
var PORTAL_SYNC_LAST_PROP_ = 'PORTAL_SYNC_LAST';
var PORTAL_SYNC_MAX_DELETES_ = 3;

function portalSyncRole_(raw) {
  raw = String(raw || '').trim();
  var disabled = raw.toUpperCase().indexOf(FEAT_DISABLED_PREFIX_) === 0;
  var base = normalizeRole_(disabled ? raw.substring(FEAT_DISABLED_PREFIX_.length) : raw);
  if (base !== 'ADMIN' && base !== 'SUPER_ADMIN') return '';
  return disabled ? FEAT_DISABLED_PREFIX_ + base : base;
}

function portalSyncRead_(sheet, cols, all) {
  var out = {};
  var last = sheet.getLastRow();
  if (last < 2) return out;
  var width = Math.max(cols.width, sheet.getLastColumn());
  sheet
    .getRange(2, 1, last - 1, width)
    .getValues()
    .forEach(function (r, i) {
      var username = String(r[cols.username - 1] || '').trim();
      if (!username) return;
      if (all) all[username.toLowerCase()] = true;
      var role = portalSyncRole_(r[cols.role - 1]);
      if (!role) return;
      out[username.toLowerCase()] = {
        row: i + 2,
        username: username,
        pw: String(r[cols.pw - 1] == null ? '' : r[cols.pw - 1]),
        name: String(r[cols.name - 1] || '').trim(),
        role: role
      };
    });
  return out;
}

function portalSyncSig_(u) {
  return u ? [u.pw, u.name, u.role].join('\u0001') : '';
}

function portalSyncSheets_() {
  var local = openAppSpreadsheet_().getSheetByName('Admin_Users');
  if (!local) throw new Error('ไม่พบชีต "Admin_Users"');
  var portal = SpreadsheetApp.openById(PORTAL_SPREADSHEET_ID_).getSheetByName(PORTAL_ADMINS_SHEET_);
  if (!portal) throw new Error('ไม่พบชีต "Admins" ในระบบ Portal');
  return { local: local, portal: portal };
}

/**
 * Core sync. Caller must hold the script lock. Returns a summary object.
 * by = name written to Portal's CreatedBy column for accounts created from ACE LIVE.
 */
function portalSyncCore_(by) {
  var sheets = portalSyncSheets_();
  var lc = { username: 1, pw: 2, name: 3, role: 4, width: 4 };
  var pc = { username: 1, pw: 2, name: 3, role: 6, width: 6 };
  var allL = {}, allP = {};
  var L = portalSyncRead_(sheets.local, lc, allL);
  var P = portalSyncRead_(sheets.portal, pc, allP);
  var props = PropertiesService.getScriptProperties();
  var S = {};
  try {
    S = JSON.parse(props.getProperty(PORTAL_SYNC_STATE_PROP_) || '{}') || {};
  } catch (e) {
    S = {};
  }
  var firstRun = !Object.keys(S).length;
  if (!Object.keys(L).length || !Object.keys(P).length)
    throw new Error('อ่านบัญชีจากชีตไม่ได้ (ว่าง) จึงหยุดซิงค์เพื่อความปลอดภัย');

  var keys = {};
  [L, P, S].forEach(function (m) {
    Object.keys(m).forEach(function (k) {
      keys[k] = true;
    });
  });

  var toLocal = []; // {u, row|0}
  var toPortal = [];
  var delLocal = [];
  var delPortal = [];
  var conflicts = [];
  var next = {};

  Object.keys(keys).forEach(function (k) {
    var l = L[k], p = P[k], s = S[k];
    var ls = portalSyncSig_(l), ps = portalSyncSig_(p);
    if (l && p) {
      if (ls === ps) {
        next[k] = ls;
      } else if (s === undefined) {
        conflicts.push(l.username); // never synced and different: leave both, report
      } else if (ls === s) {
        toLocal.push({ u: p, row: l.row }); // only Portal changed
        next[k] = ps;
      } else {
        toPortal.push({ u: l, row: p.row }); // ACE LIVE changed (or both: ACE LIVE wins)
        next[k] = ls;
      }
    } else if (l) {
      if (s && !firstRun) delLocal.push(l); // was synced, removed in Portal
      else if (allP[k]) conflicts.push(l.username); // same username with another role there
      else {
        toPortal.push({ u: l, row: 0 });
        next[k] = ls;
      }
    } else if (p) {
      if (s && !firstRun) delPortal.push(p); // was synced, removed in ACE LIVE
      else if (allL[k]) conflicts.push(p.username); // e.g. an OP/VJ account here
      else {
        toLocal.push({ u: p, row: 0 });
        next[k] = ps;
      }
    }
  });

  if (delLocal.length + delPortal.length > PORTAL_SYNC_MAX_DELETES_)
    throw new Error(
      'การซิงค์จะลบบัญชี ' + (delLocal.length + delPortal.length) +
        ' บัญชีในครั้งเดียว ระบบจึงหยุดไว้ก่อน กรุณาตรวจสอบชีตทั้งสองฝั่ง'
    );

  // Updates and appends first (row numbers stay valid), then deletes bottom-up.
  var now = new Date();
  toLocal.forEach(function (x) {
    var vals = [[sheetText_(x.u.username), "'" + x.u.pw, sheetText_(x.u.name), x.u.role]];
    var row = x.row || sheets.local.getLastRow() + 1;
    sheets.local.getRange(row, 1, 1, 4).setValues(vals);
  });
  toPortal.forEach(function (x) {
    if (x.row) {
      sheets.portal.getRange(x.row, 1, 1, 3).setValues([[sheetText_(x.u.username), "'" + x.u.pw, sheetText_(x.u.name)]]);
      sheets.portal.getRange(x.row, 6).setValue(x.u.role);
    } else {
      sheets.portal.appendRow([
        sheetText_(x.u.username), "'" + x.u.pw, sheetText_(x.u.name), now,
        sheetText_(by || 'ACE LIVE'), x.u.role
      ]);
    }
  });
  delLocal.sort(function (a, b) { return b.row - a.row; }).forEach(function (u) {
    sheets.local.deleteRow(u.row);
  });
  delPortal.sort(function (a, b) { return b.row - a.row; }).forEach(function (u) {
    sheets.portal.deleteRow(u.row);
  });

  props.setProperty(PORTAL_SYNC_STATE_PROP_, JSON.stringify(next));
  var summary = {
    at: now.toISOString(),
    toLocal: toLocal.length,
    toPortal: toPortal.length,
    deletedLocal: delLocal.length,
    deletedPortal: delPortal.length,
    conflicts: conflicts
  };
  props.setProperty(PORTAL_SYNC_LAST_PROP_, JSON.stringify(summary));
  if (toLocal.length || delLocal.length) {
    try { featClearRoleCache_(); } catch (e) {}
    // Password changed in Portal -> sign that account out of ACE LIVE.
    toLocal.forEach(function (x) {
      try { if (x.row) featRevokeSessions_(x.u.username, null); } catch (e) {}
    });
  }
  if (summary.toLocal + summary.toPortal + summary.deletedLocal + summary.deletedPortal) {
    try {
      featAudit_('PORTAL_SYNC', { name: by || 'System' }, 'Admin_Users',
        'ซิงค์กับ Portal: รับเข้า ' + summary.toLocal + ', ส่งออก ' + summary.toPortal +
        ', ลบในระบบนี้ ' + summary.deletedLocal + ', ลบใน Portal ' + summary.deletedPortal);
    } catch (e) {}
  }
  return summary;
}

/** Called inside user-management functions (lock already held). Never throws. */
function portalSyncAfterChange_(by) {
  try {
    return portalSyncCore_(by);
  } catch (e) {
    try {
      PropertiesService.getScriptProperties().setProperty(
        PORTAL_SYNC_LAST_PROP_,
        JSON.stringify({ at: new Date().toISOString(), error: String(e && e.message || e) })
      );
    } catch (x) {}
    return null;
  }
}

/** Time trigger entry point. */
function portalSyncWorker_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    portalSyncAfterChange_('Portal Sync');
  } finally {
    lock.releaseLock();
  }
}

/** SUPER_ADMIN: run now from the user-management page. */
function portalSyncNow(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    return featWithLock_(function () {
      var s = portalSyncCore_(me.name || me.username);
      return { success: true, summary: s, message: 'ซิงค์กับ Portal เรียบร้อยแล้ว' };
    });
  });
}

/** SUPER_ADMIN: last sync result for the user-management page. */
function portalSyncStatus(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var raw = PropertiesService.getScriptProperties().getProperty(PORTAL_SYNC_LAST_PROP_);
    return { success: true, last: raw ? JSON.parse(raw) : null };
  });
}

/** Owner runs this once in the Apps Script editor: authorizes Portal access + 10-min trigger. */
function installPortalSync() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'portalSyncWorker_') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('portalSyncWorker_').timeBased().everyMinutes(10).create();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var s = portalSyncCore_('Portal Sync');
    Logger.log('Portal sync OK: ' + JSON.stringify(s));
  } finally {
    lock.releaseLock();
  }
}
