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
