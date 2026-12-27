/* ===== Faster daily-entry page =====
 * The entry page used to need three calls in a row (teams, then VJs, then OP names), and each one read the same sheets again.
 * getDailyEntryStart answers all of it in one call, the month sheet is read once per call, and the settings sheets
 * (teams, VJ list, studios, OP names, team moves) are kept in the script cache for a few minutes.
 *
 * Scores, MC names of the day and saved export details are always read live. Saving never uses the kept settings:
 * only the read functions below call entryWarm_. Every settings change made in the app or by hand in the sheet
 * (invalidateRevenueCache_, writeStudioSetting_) starts a new copy; other scripts' changes show after ENTRY_KEEP_SECONDS_.
 */
var ENTRY_KEEP_SECONDS_ = 300;
var ENTRY_REV_KEY_ = 'ENTRY_SETTINGS_REV';

function entrySettingsChanged_() {
  try {
    PropertiesService.getScriptProperties().setProperty(ENTRY_REV_KEY_, Date.now() + '_' + Utilities.getUuid());
  } catch (error) {}
}

function entryLoadSettings_(ss) {
  var moves = ss.getSheetByName(TEAM_MOVES_SHEET_), out = {
    team: getTeamDataRows_(ss),
    logos: getTeamLogoMapRaw_(ss),
    master: getVJMasterRows_(),
    assignments: readMCStudioAssignments_(ss),
    studios: readStudioRegistry_(ss, true),
    status: getTeamStatusMap_(ss),
    ops: readOPTeamSettings_(ss),
    moves: moves && moves.getLastRow() > 1 ? moves.getRange(2, 1, moves.getLastRow() - 1, 6).getDisplayValues() : []
  };
  // The status reader hides a failed read behind an empty list; such a copy must not be kept.
  var statusSheet = ss.getSheetByName('Team_Status');
  out.keep = out.team.length > 0 && out.master.length > 0 &&
    (Object.keys(out.status).length > 0 || !statusSheet || statusSheet.getLastRow() < 2);
  return out;
}

/** Fill the running request with the kept settings. Call it after the permission check, from read functions only. */
function entryWarm_(ss) {
  if (!appRequest_ || appRequest_.entryFast) return;
  var key = null, kept = null;
  try {
    key = 'entry_set_' + (PropertiesService.getScriptProperties().getProperty(ENTRY_REV_KEY_) || '0');
    kept = revenueCacheRead_(key);
  } catch (error) {
    key = null;
  }
  if (!kept) {
    kept = entryLoadSettings_(ss);
    if (key && kept.keep) revenueCacheWrite_(key, kept, ENTRY_KEEP_SECONDS_);
  }
  appRequest_.teamDataRows = kept.team;
  appRequest_.vjMasterRows = kept.master;
  appRequest_.assignments = Object.assign(Object.create(null), kept.assignments);
  appRequest_.entryLogos = kept.logos;
  appRequest_.entryStudios = kept.studios;
  appRequest_.entryOps = kept.ops;
  appRequest_.entryMoves = kept.moves;
  appMemo_('team_status', function () { return kept.status; });
  appRequest_.entryFast = true;
}

/** All cells of a sheet from A1, read once per request. */
function entryGrid_(sheet) {
  return appMemo_('entry_grid_' + sheet.getName(), function () {
    return sheet.getDataRange().getValues();
  });
}

/** Saved studio, breaks, hours and OP per day (without the header row), read once per request. */
function entryMetaRows_(ss) {
  return appMemo_('entry_meta', function () {
    var sheet = ss.getSheetByName('ACEB_Export_Metadata');
    return sheet ? sheet.getDataRange().getValues().slice(1) : [];
  });
}

/** The VJ list the page will ask for next: the team it had open (or the first one) on the chosen day. */
function entryFirst_(setup, pref, sessionToken) {
  var teams = (setup && setup.success && setup.dailyEntryTeams) || [], day = pref && String(pref.date || '');
  if (!teams.length || !/^\d{1,2}$/.test(day || '')) return null;
  var team = teams.indexOf(pref.team) >= 0 ? pref.team : teams[0];
  var vjs = getDailyEntryVJsImpl_(team, day, setup.sheetName, sessionToken);
  return vjs && vjs.success ? { team: team, date: day, sheetName: setup.sheetName, vjs: vjs } : null;
}

/** Teams, VJ list and OP names of the entry page in one answer. pref: { team, date } as chosen on the page. */
function getDailyEntryStart(targetSheetName, pref, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return withMCPageRequest_('form', sessionToken, function () {
      var setup = getDailyEntrySetupImpl_(targetSheetName, sessionToken);
      return { success: !!setup.success, error: setup.error, setup: setup, entry: entryFirst_(setup, pref, sessionToken) };
    });
  });
}
