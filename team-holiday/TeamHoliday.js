/**
 * TeamHoliday: team days off, linked to the attendance workbook (mspOtWorkbookId_), which is only read here.
 *  - Shift_Settings, column WORK_DAYS: the weekdays a team works (1 = Monday ... 7 = Sunday); the others are its weekly days off
 *  - Holidays: single dates, for one team or for ALL
 * A team on a day off is not reported as "not sent". After the 08:00 cutoff its empty cells get HOLIDAY, but only when
 * nobody in the team has any value for that day, so a team that worked on its day off is never changed.
 */

/** { week: {teamKey: '123456'}, dates: {'2026-12-31': [{team, name}]} }. Cached 10 minutes; throws when the workbook can't be read. */
function thRules_() {
  return appMemo_('team_holiday_rules', function () {
    var cache = CacheService.getScriptCache(), hit = null;
    try { hit = cache.get('team_holiday1'); } catch (e) {}
    if (hit) return JSON.parse(hit);
    var book = SpreadsheetApp.openById(mspOtWorkbookId_()), out = { week: {}, dates: {} };
    wgRows_(book, 'Shift_Settings').forEach(function (r) {
      var team = teamTikTokLookupKey_(r.TEAM);
      var days = r.WORK_DAYS instanceof Date ? '' : String(r.WORK_DAYS == null ? '' : r.WORK_DAYS).replace(/[^1-7]/g, '');
      if (team && days) out.week[team] = days;
    });
    wgRows_(book, 'Holidays').forEach(function (r) {
      var date = wgIso_(r.DATE);
      if (!date) return;
      (out.dates[date] || (out.dates[date] = [])).push({
        team: teamTikTokLookupKey_(r.TEAM) || 'all', name: String(r.NAME == null ? '' : r.NAME).trim().substring(0, 100)
      });
    });
    try { cache.put('team_holiday1', JSON.stringify(out), 600); } catch (e) {}
    return out;
  });
}

/** The day off of a team on a date: {kind: 'date' | 'week', name}, or null on a working day. */
function thFind_(rules, team, date) {
  var key = teamTikTokLookupKey_(team);
  if (!key) return null;
  var day = (rules.dates[featFormat_(date, 'yyyy-MM-dd')] || []).filter(function (h) { return h.team === 'all' || h.team === key; })[0];
  if (day) return { kind: 'date', name: /^holiday$/i.test(day.name) ? '' : day.name };
  var work = rules.week[key];
  return work && work.indexOf(String(featParts_(date).dow)) < 0 ? { kind: 'week', name: '' } : null;
}

/** Same, for screens and reminders: they keep working as before when the workbook can't be read. */
function thForDay_(team, date) {
  try { return thFind_(thRules_(), team, date); } catch (e) {
    console.warn('Team holidays: ' + e);
    return null;
  }
}

/** Day off for the daily-entry page, from the month sheet and its day number. */
function thForSheetDay_(sheetName, day, team) {
  var month = featSheetMonth_(sheetName), d = Number(day);
  return month && d >= 1 && d <= featDaysInMonth_(month.y, month.m) ? thForDay_(team, featDateOnly_(month.y, month.m, d)) : null;
}

/** Hourly: fill every closed day since the last run (3 at most). A failed run is tried again an hour later. */
function thAutoFill_() {
  var props = featProps_(), closed = featLatestClosedDay_(), last = String(props.getProperty('TEAM_HOLIDAY_FILLED') || '');
  if (last >= featFormat_(closed, 'yyyy-MM-dd')) return;
  for (var back = last ? 2 : 0; back >= 0; back--) {
    var day = featAddDays_(closed, -back), iso = featFormat_(day, 'yyyy-MM-dd');
    if (iso <= last) continue;
    thFillDay_(day);
    props.setProperty('TEAM_HOLIDAY_FILLED', iso);
  }
}

/** Write HOLIDAY for the teams that were off on this day. Returns {team: number of VJs}. */
function thFillDay_(day) {
  var rules = thRules_(), ss = openAppSpreadsheet_(), sheet = featSheetForDate_(ss, day), d = featParts_(day).d, filled = {};
  if (!sheet || dayLockRead_(sheet.getName())[String(d)]) return filled;
  featWithLock_(function () {
    var data = appReadGrid_(sheet), cols = detectTeamAndVJColumns_(data), dayCols = featDayCols_(data, cols, (data[0] || []).length);
    var col = dayCols[d], inactive = getVJInactiveStatusMap_(), teams = {};
    if (col === undefined) return;
    var has = function (v) { return v != null && String(v).trim() !== ''; };
    for (var i = 1; i < data.length; i++) {
      var team = String(data[i][cols.teamCol] == null ? '' : data[i][cols.teamCol]).trim();
      var vj = String(data[i][cols.vjCol] == null ? '' : data[i][cols.vjCol]).trim();
      if (!team || !vj || isHeaderOrReserved_(team) || isTotalRow_(team) || isHeaderOrReserved_(vj) || isTotalRow_(vj)) continue;
      var t = teams[team] || (teams[team] = { sent: false, active: d <= 7, rows: [] });
      if (has(data[i][col])) t.sent = true;
      for (var n = 1; n < d && !t.active; n++) if (dayCols[n] !== undefined && has(data[i][dayCols[n]]) && !wgIsHoliday_(data[i][dayCols[n]])) t.active = true;
      if (inactive[vj.toLowerCase()] !== true && !teamMoveHidden_(sheet.getName(), team, vj, d)) t.rows.push(i + 1);
    }
    Object.keys(teams).forEach(function (team) {
      var t = teams[team];
      // "active": from the second week on, a team with nothing but HOLIDAY this month is not in use.
      if (t.sent || !t.active || !t.rows.length || !thFind_(rules, team, day) || isTeamDissolved_(ss, team)) return;
      var patches = t.rows.map(function (row) { return { row: row, col: col + 1, value: 'HOLIDAY' }; });
      var audit = featuresPrepareDailyAudit_(sheet, data, cols, col + 1, patches, team, d);
      appPatchCells_(sheet, patches, data);
      if (audit) featuresCommitDailyAudit_(ss, audit, { name: 'ระบบ (วันหยุดประจำทีม)' });
      filled[team] = patches.length;
    });
    var names = Object.keys(filled);
    if (!names.length) return;
    featAudit_('TEAM_HOLIDAY_FILL', { name: 'ระบบ' }, sheet.getName(), 'ลง HOLIDAY วันที่ ' + d + ': ' +
      names.map(function (n) { return n + ' (' + filled[n] + ' คน)'; }).join(', '));
    invalidateRevenueCache_();
  });
  return filled;
}
