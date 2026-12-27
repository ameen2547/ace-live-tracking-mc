// node apply.js <published-system folder> [--dry]
// Faster daily-entry page, on top of the live v166 text or newer. Every anchor must match exactly once; if one does not, nothing is written.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], dry = process.argv.includes('--dry'), BUILD = '2026-12-27-entryfast';
const out = {}, read = (f) => fs.readFileSync(path.join(dir, f), 'utf8'), own = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8').replace(/\r\n/g, '\n');
const change = (f, pairs, more) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  let s = raw.replace(/\r\n/g, '\n');
  for (const [a, b] of pairs) {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times: ' + a.slice(0, 100));
    s = s.split(a).join(b);
  }
  if (more) s = more(s);
  out[f] = crlf ? s.replace(/\n/g, '\r\n') : s;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1];
if (old === BUILD || fs.existsSync(path.join(dir, 'EntryFast.js'))) throw new Error('already applied');

change('รหัส.js', [
  // one call for the whole page
  ['function getAppStartupData(sessionToken) {\n', `/** pref: { team, date } of the entry page. A page loaded before this was added sends the session token alone. */
function getAppStartupData(pref, sessionToken) {
  if (arguments.length < 2) {
    sessionToken = pref;
    pref = null;
  }
`],
  ["      if (actor.role === 'SUPER_ADMIN') payload.entrySetup = getDailyEntrySetup('', sessionToken);", `      if (actor.role === 'SUPER_ADMIN') {
        payload.entrySetup = getDailyEntrySetup('', sessionToken);
        payload.entryStart = entryFirst_(payload.entrySetup, pref, sessionToken);
      }`],
  ["        if (!access.configured || access.pages.indexOf('form') >= 0)\n          payload.entrySetup = getDailyEntrySetup('', sessionToken);", `        if (!access.configured || access.pages.indexOf('form') >= 0) {
          payload.entrySetup = getDailyEntrySetup('', sessionToken);
          payload.entryStart = entryFirst_(payload.entrySetup, pref, sessionToken);
        }`],
  ["    requireMCPage_(sessionToken, 'form');\n    var result = getInitialData(", "    requireMCPage_(sessionToken, 'form');\n    entryWarm_(openAppSpreadsheet_());\n    var result = getInitialData("],
  // VJ list: month sheet read once, settings from the kept copy
  ["    if (!dailyEntry) requireMCTeam_(entryUser, teamName);\n    var ss = openAppSpreadsheet_();\n    var sheet = getTargetSheet_(targetSheetName);", "    if (!dailyEntry) requireMCTeam_(entryUser, teamName);\n    var ss = openAppSpreadsheet_();\n    if (dailyEntry) entryWarm_(ss);\n    var sheet = getTargetSheet_(targetSheetName);"],
  ["    var lastRow = sheet.getLastRow();\n    var lastCol = sheet.getLastColumn();\n    var detectedMC = getMCNameFromTeamData_(ss, teamName);", "    var fullData = entryGrid_(sheet);\n    var lastRow = fullData.length;\n    var detectedMC = getMCNameFromTeamData_(ss, teamName);"],
  ["    // Read the monthly grid once, then locate the selected day in memory.\n    var requestedDayColumn = date ? 6 + (parseInt(date, 10) || 1) : 7;\n    var fullData = sheet.getRange(1, 1, lastRow, Math.max(lastCol, requestedDayColumn)).getValues();\n", ''],
  [`    var metadataSheet = ss.getSheetByName('ACEB_Export_Metadata');
    if (metadataSheet && metadataSheet.getLastRow() >= 2) {
      var metadataRows = metadataSheet
        .getRange(2, 1, metadataSheet.getLastRow() - 1, Math.min(11, metadataSheet.getLastColumn()))
        .getValues();
      for (var metaIndex`, `    var metadataRows = entryMetaRows_(ss);
    if (metadataRows.length) {
      for (var metaIndex`],
  ["      hiddenResignedCount: hiddenResignedCount,\n      exportMeta: exportMeta,", "      hiddenResignedCount: hiddenResignedCount,\n      opSuggestions: dailyEntry ? readOPNameSuggestions_(teamName, sessionToken, true) : undefined,\n      exportMeta: exportMeta,"],
  [`    if (sheet && sheet.getLastRow() >= 2)
      sheet
        .getRange(2, 1, sheet.getLastRow() - 1, Math.min(11, sheet.getLastColumn()))
        .getValues()
        .forEach(function (row) {
          if (
            selectedTeam &&`, `    if (sheet)
      entryMetaRows_(ss)
        .forEach(function (row) {
          if (
            selectedTeam &&`],
  // readers that take the kept copy when the request has one
  ["function getMonthlySheets_(spreadsheet) {\n  return spreadsheet\n", "function getMonthlySheets_(spreadsheet) {\n  if (appRequest_ && appRequest_.entryFast)\n    return appMemo_('entry_months', function () {\n      return getMonthlySheetsRaw_(spreadsheet);\n    }).slice();\n  return getMonthlySheetsRaw_(spreadsheet);\n}\nfunction getMonthlySheetsRaw_(spreadsheet) {\n  return spreadsheet\n"],
  ["function getMonthlyTeamNameList_(sheet) {\n", "function getMonthlyTeamNameList_(sheet) {\n  if (appRequest_ && appRequest_.entryFast)\n    return appMemo_('entry_teams_' + sheet.getName(), function () {\n      return getMonthlyTeamNameListRaw_(sheet, entryGrid_(sheet));\n    });\n"],
  ["function getMonthlyTeamNameListRaw_(sheet) {\n  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) return [];\n  var lastRow = sheet.getLastRow();\n  var scan = sheet\n    .getRange(1, 1, Math.min(lastRow, 100), Math.min(sheet.getLastColumn(), 10))\n    .getDisplayValues();\n  var cols = detectTeamAndVJColumns_(scan);\n  var values = sheet.getRange(1, cols.teamCol + 1, lastRow, 1).getDisplayValues();\n",
   "function getMonthlyTeamNameListRaw_(sheet, grid) {\n  if (!grid && (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1)) return [];\n  var lastRow = grid ? grid.length : sheet.getLastRow();\n  var scan = grid || sheet\n    .getRange(1, 1, Math.min(lastRow, 100), Math.min(sheet.getLastColumn(), 10))\n    .getDisplayValues();\n  var cols = detectTeamAndVJColumns_(scan);\n  var values = grid\n    ? grid.map(function (row) {\n        return [row[cols.teamCol]];\n      })\n    : sheet.getRange(1, cols.teamCol + 1, lastRow, 1).getDisplayValues();\n"],
  ["function getLiveAccountDataFromTeamData_(ss) {\n", "function getLiveAccountDataFromTeamData_(ss) {\n  if (appRequest_ && appRequest_.entryFast) return getLiveAccountDataFromTeamDataRaw_(ss);\n"],
  ["function getTeamLogoMap_(ss) {\n", "function getTeamLogoMap_(ss) {\n  if (appRequest_ && appRequest_.entryLogos) return appRequest_.entryLogos;\n"],
  ["function readOPTeamSettings_(ss) {\n", "function readOPTeamSettings_(ss) {\n  if (appRequest_ && appRequest_.entryOps) return appRequest_.entryOps;\n"],
  ["function readStudioRegistry_(ss, includeArchived) {\n", "function readStudioRegistry_(ss, includeArchived) {\n  if (appRequest_ && appRequest_.entryStudios)\n    return appRequest_.entryStudios.filter(function (room) {\n      return includeArchived || !room.archived;\n    });\n"],
  // when the kept copy ends: any settings change, but not a saved day of scores
  ["function invalidateRevenueCache_() {\n", "/** scoresOnly: true when only scores were saved, so the kept settings of the entry page stay valid. */\nfunction invalidateRevenueCache_(scoresOnly) {\n  if (scoresOnly !== true) entrySettingsChanged_();\n"],
  ["      'SUCCESS'\n    );\n\n    invalidateRevenueCache_();\n    lock.releaseLock();\n    locked = false;\n    var chatNotice", "      'SUCCESS'\n    );\n\n    invalidateRevenueCache_(true);\n    lock.releaseLock();\n    locked = false;\n    var chatNotice"],
  ["      invalidateRevenueCache_();\n      var snapshot = getRevenueDashboard(sheet.getName(), { team: team }, sessionToken);", "      invalidateRevenueCache_(true);\n      var snapshot = getRevenueDashboard(sheet.getName(), { team: team }, sessionToken);"],
  ["        user.username || user.name,\n        !!room.archived\n      ]\n    ]);\n  return revision;", "        user.username || user.name,\n        !!room.archived\n      ]\n    ]);\n  entrySettingsChanged_();\n  return revision;"],
]);
change('Features.js', [[`    var sh = openAppSpreadsheet_().getSheetByName(TEAM_MOVES_SHEET_);
    if (sh && sh.getLastRow() > 1)
      sh.getRange(2, 1, sh.getLastRow() - 1, 6).getDisplayValues().forEach(function (r) {`, `    var kept = typeof appRequest_ !== 'undefined' && appRequest_ && appRequest_.entryMoves;
    var sh = kept ? null : openAppSpreadsheet_().getSheetByName(TEAM_MOVES_SHEET_);
    if (kept || (sh && sh.getLastRow() > 1))
      (kept || sh.getRange(2, 1, sh.getLastRow() - 1, 6).getDisplayValues()).forEach(function (r) {`]]);
change('ViewAs.js', [['getDailyEntrySetup: getDailyEntrySetup,', 'getDailyEntrySetup: getDailyEntrySetup, getDailyEntryStart: getDailyEntryStart,']]);
change('AppUpdate.js', [["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-27', items: ['หน้าบันทึกยอดเปิดไวขึ้น: รายชื่อทีม VJ และ OP มาพร้อมกันในครั้งเดียว และสลับทีมหรือวันที่ได้เร็วขึ้น'] },\n"]]);

change('Index.html', [
  ['<div id="aceSplash" ', own('block.html') + '<div id="aceSplash" '],
  ['  window.aceFastCache = {\n', `  window.aceFastCache = {
    /** Keep an answer that came along with another call, as if the page had asked for it itself. */
    seed: function (n, args, res, started) {
      var o = ownerOf(args); if (!o || !res || res.success === false) return;
      try { var key = keyOf(o, n, args), rec = { t: started, v: JSON.stringify(res), o: o, n: n, p: true }; if (!mem[key] || mem[key].t <= started) { mem[key] = rec; put(key, rec); } } catch (e) {}
    },
    /** True when something was saved after this time. */
    changedSince: function (t) { return dirtyAt() >= t; },
`],
  ["loadInitialData(selectedSheetName,preloaded){", "loadInitialData(selectedSheetName,preloaded,preloadedEntry){"],
  ['const apply=function(res){if(requestId===initialDataRequestId)', 'const apply=function(res,entry){if(requestId===initialDataRequestId)'],
  ['setLiveAccountForTeam(teamSelect.value),fetchVJs()}else teamSelect.innerHTML=', 'setLiveAccountForTeam(teamSelect.value),fetchVJs(aceEntry.use(entry))}else teamSelect.innerHTML='],
  ['preloaded?apply(preloaded):serverRun({status:"กำลังโหลดรายชื่อทีม"}).withSuccessHandler(apply).withFailureHandler(function(error){', 'preloaded?apply(preloaded,preloadedEntry):aceEntry.load(selectedSheetName||"",apply,function(error){'],
  [').getDailyEntrySetup(selectedSheetName||"")}', ')}'],
  ['function fetchVJs(){', 'function fetchVJs(ready){'],
  ['try{serverRun({status:"กำลังโหลดข้อมูล VJ"}).withSuccessHandler(', 'try{(ready&&ready.vjs?aceEntry.ready(ready):serverRun({status:"กำลังโหลดข้อมูล VJ"})).withSuccessHandler('],
  ['loadOPNameSuggestions(team,!0,exportMeta.op||""),renderVJList()', 'loadOPNameSuggestions(team,!0,exportMeta.op||"",res.opSuggestions),renderVJList()'],
  ['function loadOPNameSuggestions(teamName,applyDefault,preferredName){const requestedTeam=String(teamName||"").trim();serverRun().withSuccessHandler(', 'function loadOPNameSuggestions(teamName,applyDefault,preferredName,ready){const requestedTeam=String(teamName||"").trim();(ready&&ready.success?aceEntry.ready(ready):serverRun()).withSuccessHandler('],
  ["        if (data.entrySetup) loadInitialData('', data.entrySetup);\n", "        if (data.entrySetup) loadInitialData('', data.entrySetup, entry);\n"],
  ["        aceSetEntryFormCacheLock_(!!fromCache);\n        loadInitialData('', data.entrySetup);\n", "        aceSetEntryFormCacheLock_(!!fromCache);\n        loadInitialData('', data.entrySetup, entry);\n"],
  ['  function applyStartupData(data, fromCache) {\n', '  function applyStartupData(data, fromCache, entry) {\n'],
  ['  try {\n    serverRun().withSuccessHandler(function (result) {\n      if (settled || !current()) return;', '  try {\n    const started = Date.now();\n    serverRun().withSuccessHandler(function (result) {\n      if (settled || !current()) return;'],
  ['      aceDesktopStartupCacheWrite_(result.data);\n      applyStartupData(result.data, false);\n    }).withFailureHandler(fallback).getAppStartupData();', '      const entry = aceEntry.stamp(result.data.entryStart, started);\n      delete result.data.entryStart; // scores do not belong in the start-up copy\n      aceDesktopStartupCacheWrite_(result.data);\n      applyStartupData(result.data, false, entry);\n    }).withFailureHandler(fallback).getAppStartupData(aceEntry.pref());'],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
], (s) => s.replace(/ACE_WEB_DEPLOY = (\d+)/, (_, n) => 'ACE_WEB_DEPLOY = ' + (+n + 1)));
out['EntryFast.js'] = own('EntryFast.js');
if (!dry) for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log((dry ? 'dry run ok' : 'done') + '; old build ' + old + '; files: ' + Object.keys(out).join(', '));
