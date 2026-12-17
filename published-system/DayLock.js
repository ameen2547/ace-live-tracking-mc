/**
 * ACE LIVE – day close/lock, month-over-month comparison, restore from backup.
 *
 * Lives in its own file so it can be pasted next to Code.gs / Features.gs.
 * Uses helpers from Code.gs (requireRole_, getTargetSheet_, openAppSpreadsheet_, mcAccessScope_)
 * and Features.gs (featRun_, featParseMonth_, featNum_, featCanSee_, featBackupFolder_, featRunBackup_).
 *
 * 1. Day lock: a SUPER_ADMIN (ผู้บริหาร) approves a day of a month sheet. From then on
 *    saveDailyData refuses that day (hook in Code.gs saveDailyDataImpl_) and the day column is
 *    protected in Google Sheets. Totals per team are snapshotted at approval so later direct
 *    edits are flagged. Only SUPER_ADMIN can unlock, with a reason; everything is logged.
 * 2. Month comparison: days 1..N of a month vs days 1..N of the month before.
 * 3. Restore: SUPER_ADMIN copies one sheet back from a nightly backup, after an automatic
 *    safety backup of the current data, with typed confirmation.
 */

var DAYLOCK_PROP_PREFIX_ = 'DAYLOCK_';
var DAYLOCK_PROTECT_TAG_ = 'ACE_DAYLOCK';

/* ------------------------------------------------------------------ */
/* Storage                                                             */
/* ------------------------------------------------------------------ */

function dayLockKey_(month) {
  return (
    DAYLOCK_PROP_PREFIX_ +
    Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, String(month || '').trim().toLowerCase())
    ).substring(0, 16)
  );
}

/** { "12": {by, at, total, teams:{team: total}}, ... } for a month sheet name. */
function dayLockRead_(month) {
  try {
    return JSON.parse(PropertiesService.getScriptProperties().getProperty(dayLockKey_(month)) || '{}') || {};
  } catch (e) {
    return {};
  }
}

function dayLockWrite_(month, locks) {
  var props = PropertiesService.getScriptProperties();
  if (!Object.keys(locks).length) props.deleteProperty(dayLockKey_(month));
  else props.setProperty(dayLockKey_(month), JSON.stringify(locks));
}

/** Called by saveDailyDataImpl_ (inside its script lock). Throws if the day is locked. */
function dayLockAssertOpen_(month, day) {
  var info = dayLockRead_(month)[String(Number(day))];
  if (!info) return;
  throw new Error(
    'วันที่ ' + Number(day) + ' ของ ' + month + ' ปิดยอดและล็อกแล้ว (อนุมัติโดย ' +
      (info.by || '-') + ') แก้ไขไม่ได้ ติดต่อผู้บริหารเพื่อปลดล็อก'
  );
}

/** Totals of one day: { total, teams: {team: total}, filled: VJ rows with a value }. */
function dayLockTotals_(parsed, day) {
  var out = { total: 0, teams: {}, filled: 0, vjs: 0 };
  parsed.teams.forEach(function (t) {
    out.teams[t] = 0;
  });
  parsed.vjs.forEach(function (v) {
    out.vjs++;
    var raw = v.days[day];
    if (raw !== '' && raw != null) out.filled++;
    var n = featNum_(raw) || 0;
    out.total += n;
    out.teams[v.team] = (out.teams[v.team] || 0) + n;
  });
  return out;
}

function dayLockProtect_(sheet, parsed, day, on) {
  try {
    var tag = DAYLOCK_PROTECT_TAG_ + ' ' + Number(day);
    sheet.getProtections(SpreadsheetApp.ProtectionType.RANGE).forEach(function (p) {
      if (p.getDescription() === tag) p.remove();
    });
    if (!on) return;
    var col = parsed.dayCols[day];
    if (col == null) return;
    var p = sheet.getRange(1, col + 1, sheet.getMaxRows(), 1).protect().setDescription(tag);
    p.removeEditors(p.getEditors());
    if (p.canDomainEdit()) p.setDomainEdit(false);
  } catch (e) {
    // Protection is a second line of defence; the app-level lock still holds.
  }
}

/* ------------------------------------------------------------------ */
/* 1. Day lock – public                                                */
/* ------------------------------------------------------------------ */

/** Status of every day of a month: totals, fill rate, locked/approved info, changed since lock. */
function getDayLockStatus(month, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'ADMIN');
    var sheet = featMonthSheetByName_(openAppSpreadsheet_(), month);
    var name = sheet.getName();
    var parsed = featParseMonth_(sheet);
    var locks = dayLockRead_(name);
    var days = Object.keys(parsed.dayCols)
      .map(Number)
      .sort(function (a, b) {
        return a - b;
      })
      .map(function (d) {
        var t = dayLockTotals_(parsed, d);
        var lock = locks[String(d)] || null;
        var changed = [];
        if (lock && lock.teams) {
          Object.keys(t.teams).forEach(function (team) {
            if (Math.round(t.teams[team]) !== Math.round(lock.teams[team] || 0))
              changed.push({ team: team, approved: lock.teams[team] || 0, now: t.teams[team] });
          });
        }
        return {
          day: d,
          total: t.total,
          filled: t.filled,
          vjs: t.vjs,
          locked: !!lock,
          by: lock ? lock.by : '',
          at: lock ? lock.at : '',
          approvedTotal: lock ? lock.total : null,
          changed: changed
        };
      });
    return {
      success: true,
      month: name,
      canApprove: user.role === 'SUPER_ADMIN',
      closedDay: featClosedDayOf_(name),
      days: days
    };
  });
}

/** Last closed day of the given month (0 if none, whole month if in the past). */
function featClosedDayOf_(monthName) {
  var m = featSheetMonth_(monthName);
  return m ? featClosedDaysInMonth_(m) : 0;
}

/** SUPER_ADMIN approves and locks one or more days. */
function approveAndLockDays(month, days, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) throw new Error('มีผู้ใช้งานกำลังบันทึก กรุณาลองใหม่');
    try {
      var sheet = getTargetSheet_(month);
      if (!sheet) throw new Error('ไม่พบชีตรายเดือนที่ระบุ');
      var name = sheet.getName();
      if (typeof featBumpMonthRev_ === 'function') featBumpMonthRev_(name);
      var parsed = featParseMonth_(sheet);
      var list = (Array.isArray(days) ? days : [days])
        .map(Number)
        .filter(function (d, i, a) {
          return Number.isInteger(d) && parsed.dayCols[d] != null && a.indexOf(d) === i;
        });
      if (!list.length) throw new Error('กรุณาเลือกวันที่ต้องการปิดยอด');
      if (list.length > 31) throw new Error('เลือกวันมากเกินไป');
      var closed = featClosedDayOf_(name);
      var locks = dayLockRead_(name);
      var done = [];
      list.forEach(function (d) {
        if (d > closed) throw new Error('วันที่ ' + d + ' ยังไม่ถึงเวลาปิดยอด (ปิดได้หลัง 08:00 ของวันถัดไป)');
      });
      list.forEach(function (d) {
        if (locks[String(d)]) return;
        var t = dayLockTotals_(parsed, d);
        locks[String(d)] = {
          by: me.name || me.username,
          at: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'),
          total: t.total,
          teams: t.teams
        };
        dayLockProtect_(sheet, parsed, d, true);
        done.push(d);
      });
      dayLockWrite_(name, locks);
      if (done.length)
        featAudit_('DAY_LOCK', me, name, 'อนุมัติและล็อกยอดวันที่ ' + done.join(', '));
      return {
        success: true,
        message: done.length ? 'ปิดยอดและล็อกวันที่ ' + done.join(', ') + ' แล้ว' : 'วันที่เลือกล็อกอยู่แล้ว'
      };
    } finally {
      lock.releaseLock();
    }
  });
}

/** SUPER_ADMIN unlocks a day so it can be corrected. Reason is required and logged. */
function unlockDay(month, day, reason, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    reason = String(reason || '').trim().substring(0, 300);
    if (reason.length < 3) throw new Error('กรุณาระบุเหตุผลในการปลดล็อก');
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(15000)) throw new Error('มีผู้ใช้งานกำลังบันทึก กรุณาลองใหม่');
    try {
      var sheet = getTargetSheet_(month);
      if (!sheet) throw new Error('ไม่พบชีตรายเดือนที่ระบุ');
      var name = sheet.getName();
      var locks = dayLockRead_(name);
      var d = Number(day);
      if (!locks[String(d)]) return { success: true, message: 'วันที่ ' + d + ' ไม่ได้ล็อกอยู่' };
      delete locks[String(d)];
      dayLockWrite_(name, locks);
      dayLockProtect_(sheet, featParseMonth_(sheet), d, false);
      featAudit_('DAY_UNLOCK', me, name, 'ปลดล็อกวันที่ ' + d + ' เหตุผล: ' + reason);
      return { success: true, message: 'ปลดล็อกวันที่ ' + d + ' แล้ว แก้ไขได้จนกว่าจะอนุมัติใหม่' };
    } finally {
      lock.releaseLock();
    }
  });
}

/* ------------------------------------------------------------------ */
/* 2. Compare with the same period of the previous month               */
/* ------------------------------------------------------------------ */

function featPrevMonthSheet_(ss, monthName) {
  var m = featSheetMonth_(monthName);
  if (!m) return null;
  var py = m.m === 0 ? m.y - 1 : m.y,
    pm = m.m === 0 ? 11 : m.m - 1;
  return featSheetForDate_(ss, featDateOnly_(py, pm, 1));
}

/**
 * Days 1..N of `month` vs days 1..N of the month before. N = last closed day for the
 * current month (or `uptoDay` if given), the whole month for past months.
 */
function getMonthComparison(month, uptoDay, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'OP_READ');
    var scope = mcAccessScope_(user);
    var ss = openAppSpreadsheet_();
    var cur = featMonthSheetByName_(ss, month);
    var curName = cur.getName();
    var prev = featPrevMonthSheet_(ss, curName);
    var closed = featClosedDayOf_(curName);
    var n = Number(uptoDay) > 0 ? Math.min(Number(uptoDay), 31) : closed;
    if (!n) n = closed || 1;
    var sum = function (parsed, upto) {
      var teams = {},
        vjs = {},
        total = 0,
        daily = {};
      if (!parsed) return { teams: teams, vjs: vjs, total: 0, daily: daily };
      parsed.vjs.forEach(function (v) {
        if (!featCanSee_(scope, v.team, v.vj)) return;
        var s = 0;
        for (var d = 1; d <= upto; d++) {
          var x = featNum_(v.days[d]) || 0;
          s += x;
          daily[d] = (daily[d] || 0) + x;
        }
        total += s;
        teams[v.team] = (teams[v.team] || 0) + s;
        var key = v.team + '\u0001' + v.vj;
        vjs[key] = { team: v.team, vj: v.vj, total: (vjs[key] ? vjs[key].total : 0) + s };
      });
      return { teams: teams, vjs: vjs, total: total, daily: daily };
    };
    var prevParsed = prev ? featParseMonth_(prev) : null;
    var prevDays = prevParsed ? Object.keys(prevParsed.dayCols).length : 0;
    var a = sum(featParseMonth_(cur), n);
    var b = sum(prevParsed, Math.min(n, prevDays || n));
    var pct = function (x, y) {
      return y > 0 ? Math.round(((x - y) / y) * 1000) / 10 : null;
    };
    var teamNames = Object.keys(a.teams);
    Object.keys(b.teams).forEach(function (t) {
      if (teamNames.indexOf(t) < 0) teamNames.push(t);
    });
    var teams = teamNames
      .map(function (t) {
        var x = a.teams[t] || 0,
          y = b.teams[t] || 0;
        return { team: t, now: x, prev: y, diff: x - y, pct: pct(x, y) };
      })
      .sort(function (p, q) {
        return q.now - p.now;
      });
    var vjKeys = Object.keys(a.vjs);
    Object.keys(b.vjs).forEach(function (k) {
      if (vjKeys.indexOf(k) < 0) vjKeys.push(k);
    });
    var vjs = vjKeys
      .map(function (k) {
        var r = a.vjs[k] || b.vjs[k],
          x = a.vjs[k] ? a.vjs[k].total : 0,
          y = b.vjs[k] ? b.vjs[k].total : 0;
        return { team: r.team, vj: r.vj, now: x, prev: y, diff: x - y, pct: pct(x, y) };
      })
      .sort(function (p, q) {
        return q.now - p.now;
      })
      .slice(0, 500);
    var daily = [];
    for (var d = 1; d <= n; d++) daily.push({ day: d, now: a.daily[d] || 0, prev: b.daily[d] || 0 });
    return {
      success: true,
      month: curName,
      prevMonth: prev ? prev.getName() : '',
      uptoDay: n,
      closedDay: closed,
      total: { now: a.total, prev: b.total, diff: a.total - b.total, pct: pct(a.total, b.total) },
      teams: teams,
      vjs: vjs,
      daily: daily
    };
  });
}

/* ------------------------------------------------------------------ */
/* 3. Restore from backup (SUPER_ADMIN only)                           */
/* ------------------------------------------------------------------ */

/** The backup file, only if it really is in the app's backup folder. */
function restoreBackupFile_(fileId) {
  var id = String(fileId || '');
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(id)) throw new Error('ไฟล์สำรองไม่ถูกต้อง');
  var folder = featBackupFolder_();
  var files = folder.getFiles();
  while (files.hasNext()) {
    var f = files.next();
    if (f.getId() === id && /^ACE LIVE Backup /.test(f.getName())) return f;
  }
  throw new Error('ไม่พบไฟล์นี้ในโฟลเดอร์สำรองข้อมูล');
}

/** Restorable sheets of a backup: names that also exist in the live file. */
function listBackupSheets(fileId, sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var file = restoreBackupFile_(fileId);
    var live = openAppSpreadsheet_();
    var backup = SpreadsheetApp.openById(file.getId());
    var sheets = backup.getSheets().map(function (s) {
      var target = live.getSheetByName(s.getName());
      return {
        name: s.getName(),
        rows: s.getLastRow(),
        cols: s.getLastColumn(),
        inLive: !!target,
        liveRows: target ? target.getLastRow() : 0
      };
    });
    return {
      success: true,
      backup: { id: file.getId(), name: file.getName(), created: file.getDateCreated().toISOString() },
      sheets: sheets
    };
  });
}

/**
 * Copy one sheet back from a backup into the live spreadsheet.
 * confirmText must equal the sheet name (typed by the user).
 * A safety backup of the current data is taken first, so a restore can itself be undone.
 */
function restoreSheetFromBackup(fileId, sheetName, confirmText, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    sheetName = String(sheetName || '');
    if (!sheetName || String(confirmText || '').trim() !== sheetName)
      throw new Error('พิมพ์ชื่อชีตให้ตรงเพื่อยืนยันการกู้คืน');
    if (sheetName === 'Admin_Users')
      throw new Error('ไม่อนุญาตให้กู้คืนชีตบัญชีผู้ใช้จากหน้านี้ (กันล็อกตัวเองออก)');
    var file = restoreBackupFile_(fileId);
    var src = SpreadsheetApp.openById(file.getId()).getSheetByName(sheetName);
    if (!src) throw new Error('ไม่พบชีตนี้ในไฟล์สำรอง');
    var live = openAppSpreadsheet_();
    var dst = live.getSheetByName(sheetName);
    if (!dst) throw new Error('ไม่พบชีตนี้ในระบบปัจจุบัน');

    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new Error('มีผู้ใช้งานกำลังบันทึก กรุณาลองใหม่');
    try {
      var safety = featRunBackup_();
      var rows = Math.max(1, src.getLastRow()),
        cols = Math.max(1, src.getLastColumn());
      var range = src.getRange(1, 1, rows, cols);
      var values = range.getValues(),
        formulas = range.getFormulas();
      for (var r = 0; r < rows; r++)
        for (var c = 0; c < cols; c++) if (formulas[r][c]) values[r][c] = formulas[r][c];
      if (dst.getMaxRows() < rows) dst.insertRowsAfter(dst.getMaxRows(), rows - dst.getMaxRows());
      if (dst.getMaxColumns() < cols) dst.insertColumnsAfter(dst.getMaxColumns(), cols - dst.getMaxColumns());
      dst.getRange(1, 1, dst.getMaxRows(), dst.getMaxColumns()).clearContent();
      dst.getRange(1, 1, rows, cols).setValues(values);
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
    }
    if (typeof featBumpMonthRev_ === 'function') featBumpMonthRev_(sheetName);
    if (typeof invalidateRevenueCache_ === 'function') invalidateRevenueCache_();
    featProps_().setProperty('FEAT_CACHE_SALT', Date.now() + '.' + Utilities.getUuid().substring(0, 8));
    featAudit_(
      'RESTORE',
      me,
      sheetName,
      'กู้คืนชีต ' + sheetName + ' จาก ' + file.getName() + ' (สำรองก่อนกู้คืน: ' + safety.name + ')'
    );
    return {
      success: true,
      message: 'กู้คืนชีต ' + sheetName + ' จาก ' + file.getName() + ' แล้ว',
      safetyBackup: safety.name
    };
  });
}
