/* ------------------------------------------------------------------ */
/* MC schedule plus: edit MC cells from the schedule table, OT and     */
/* 2-team marks (OT from the attendance workbook's Overtime_Logs).     */
/* ------------------------------------------------------------------ */

// Attendance workbook with Overtime_Logs. Script Property MC_OT_SPREADSHEET_ID overrides it.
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
    var parsed = featParseMonth_(sheet);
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
    return {
      success: true,
      sheetName: sheet.getName(),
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
      var parsed = featParseMonth_(sheet);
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
