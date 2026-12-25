/* ===== Developer mode + view another user's screens (read-only) =====
 * SUPER_ADMIN turns developer mode on, picks a user, and the page then runs with a "view session" of that user.
 *
 * The view session is stored like a normal session but carries `viewAs`, and requireRole_ rejects it unless the call
 * came in through viewAsCall. viewAsCall only runs the functions listed in viewAsReads_, so nothing can be saved as
 * the other user, even by calling a save function directly with the view token. A new server function is blocked in
 * view mode until it is added to that list: add read-only functions only.
 */
var VIEWAS_DEV_MS_ = 2 * 60 * 60 * 1000; // developer mode turns itself off after 2 hours
var VIEWAS_MS_ = 60 * 60 * 1000; // one view lasts up to 1 hour
var VIEWAS_ENDED_ = 'การดูหน้าจอผู้ใช้สิ้นสุดแล้ว';
var viewAsActive_ = false; // true only while viewAsCall is running

function viewAsReads_() {
  return {
    // session, home, notifications
    validateSession: validateSession, getPublicSystemInfo: getPublicSystemInfo, getAppStartupData: getAppStartupData,
    getMyHome: getMyHome, getTikTokProfile: getTikTokProfile, // may refresh the stored public TikTok copy, nothing of the user
    getWelcomeAnimationSettings: getWelcomeAnimationSettings, getAppNotifications: getAppNotifications,
    getTodaySubmissionAlert: getTodaySubmissionAlert, getSubmissionAlertTime: getSubmissionAlertTime,
    getTabTodoCounts: getTabTodoCounts, getQuickSearchIndex: getQuickSearchIndex, getAppLinkBase: getAppLinkBase,
    // daily entry
    getDailyTargets: getDailyTargets, getInitialData: getInitialData, getDailyEntrySetup: getDailyEntrySetup, getVJsByTeam: getVJsByTeam,
    getDailyEntryVJs: getDailyEntryVJs, getDailyEntryOPSuggestions: getDailyEntryOPSuggestions,
    getOPNameSuggestions: getOPNameSuggestions, getEntryHints: getEntryHints, getStudioSettings: getStudioSettings,
    getMCStudioSettings: getMCStudioSettings, getDayLockStatus: getDayLockStatus,
    // dashboards and reports
    getSummaryData: getSummaryData, getMultiMonthSummaryData: getMultiMonthSummaryData, getGoalProgress: getGoalProgress,
    getKPIData: getKPIData, getMonthForecast: getMonthForecast, getMonthComparison: getMonthComparison,
    getSubmissionStatusData: getSubmissionStatusData, getDailySubmissionAudit: getDailySubmissionAudit,
    getAceBMonthlyExportData: getAceBMonthlyExportData, getAceBAllMonthsExportData: getAceBAllMonthsExportData,
    getExecDashboard: getExecDashboard, getOpsTodayWork: getOpsTodayWork, listPerformanceSummaryJobs: listPerformanceSummaryJobs,
    getPerformanceSummaryStatus: getPerformanceSummaryStatus, getPerformanceSummaryRows: getPerformanceSummaryRows,
    hubStatus: hubStatus, hubGetSmartKpi: hubGetSmartKpi, hubGetMcRoster: hubGetMcRoster, hubListPeople: hubListPeople,
    // revenue, bonus, OP
    getRevenueDashboard: getRevenueDashboard, getRevenueDetails: getRevenueDetails, getRevenueReportsData: getRevenueReportsData,
    bonusGetWorkspace: bonusGetWorkspace, bonusGetLogs: bonusGetLogs, bonusGetFXRate: bonusGetFXRate,
    bonusGetPersonImages: bonusGetPersonImages, listOfficialBonusReports: listOfficialBonusReports,
    getOfficialBonusReport: getOfficialBonusReport, getMonthlyOPData: getMonthlyOPData,
    getOPMonthlyPerformance: getOPMonthlyPerformance, getOPTeamSettings: getOPTeamSettings,
    // people, schedule, history
    getMyPerformance: getMyPerformance, getLeaderboard: getLeaderboard, getProfileDirectory: getProfileDirectory,
    getProfileImages: getProfileImages, getTeamProfileImages: getTeamProfileImages, getAvatarIndex: getAvatarIndex,
    getTeamManagementData: getTeamManagementData, getTeamMoves: getTeamMoves, getMcSchedule: getMcSchedule,
    getMcScheduleExtra: getMcScheduleExtra, getShiftSwapData: getShiftSwapData, getMcToolsSettings: getMcToolsSettings,
    getEditHistory: getEditHistory, getAuditLog: getAuditLog, getSystemLogs: getSystemLogs,
    // the user's own account page
    getAccountOverview: getAccountOverview, getTwoFactorStatus: getTwoFactorStatus, getMyShortcuts: getMyShortcuts,
    getLineOaStatus: getLineOaStatus, getMyLineOaPrefs: getMyLineOaPrefs
  };
}

function viewAsDevKey_(sessionKey) {
  return sessionKey.replace('ace_session_', 'ace_devmode_');
}

/** When developer mode of this signed-in admin session ends (ms), or 0 when it is off. */
function viewAsDevUntil_(sessionKey) {
  var until = Number(CacheService.getScriptCache().get(viewAsDevKey_(sessionKey)) || 0);
  return until > Date.now() ? until : 0;
}

/** Accounts an admin may look at: active, with a known role, never another SUPER_ADMIN. */
function viewAsUsers_() {
  return featReadUsers_(featUsersSheet_()).filter(function (u) {
    return !u.disabled && u.role && u.role !== 'SUPER_ADMIN';
  });
}

function viewAsDevState_(sessionKey) {
  var until = viewAsDevUntil_(sessionKey);
  var out = { success: true, on: !!until, until: until };
  if (until) {
    out.users = viewAsUsers_().map(function (u) {
      return { username: u.username, name: u.name || u.username, role: u.role, roleLabel: u.roleLabel || u.role };
    });
  }
  return out;
}

function getDevMode(sessionToken) {
  return featRun_(sessionToken, function () {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    return viewAsDevState_(featSessionKey_(sessionToken));
  });
}

/** Turns developer mode on or off for this signed-in device only. */
function setDevMode(on, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    var key = featSessionKey_(sessionToken), cache = CacheService.getScriptCache();
    if (on === true) cache.put(viewAsDevKey_(key), String(Date.now() + VIEWAS_DEV_MS_), VIEWAS_DEV_MS_ / 1000);
    else cache.remove(viewAsDevKey_(key));
    featAudit_(on === true ? 'DEV_MODE_ON' : 'DEV_MODE_OFF', me, 'System', on === true ? 'เปิดโหมดนักพัฒนา' : 'ปิดโหมดนักพัฒนา');
    return viewAsDevState_(key);
  });
}

/** Opens a read-only view session of another user. */
function startViewAs(username, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    var adminKey = featSessionKey_(sessionToken);
    var devUntil = viewAsDevUntil_(adminKey);
    if (!devUntil) throw new Error('กรุณาเปิดโหมดนักพัฒนาก่อน');
    var target = featFindUser_(viewAsUsers_(), username);
    if (!target) throw new Error('ดูหน้าจอของบัญชีนี้ไม่ได้ (ไม่พบบัญชี ถูกปิดใช้งาน หรือเป็น SUPER_ADMIN)');
    var token = Utilities.getUuid() + Utilities.getUuid(), now = Date.now();
    var expires = Math.min(now + VIEWAS_MS_, devUntil);
    CacheService.getScriptCache().put(
      featSessionKey_(token),
      JSON.stringify({
        username: target.username,
        name: target.name || target.username,
        role: target.role,
        platform: appPlatform_,
        sessionExpiresAt: expires,
        featIssuedAt: now,
        viewAs: { admin: me.username, adminKey: adminKey }
      }),
      Math.max(60, Math.ceil((expires - now) / 1000))
    );
    featAudit_('VIEW_AS_START', me, target.username, 'เข้าดูหน้าจอของ ' + (target.name || target.username) + ' (@' + target.username + ', ' + target.roleLabel + ') แบบดูอย่างเดียว');
    return {
      success: true,
      sessionToken: token,
      sessionExpiresAt: expires,
      reads: Object.keys(viewAsReads_()),
      user: {
        username: target.username,
        name: target.name || target.username,
        role: target.role,
        customRoleKey: target.customRoleKey || '',
        customRoleName: target.customRoleName || '',
        customRolePages: target.customRolePages || null
      }
    };
  });
}

/** Ends a view session opened from this admin session. */
function stopViewAs(viewToken, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SUPER_ADMIN');
    var cache = CacheService.getScriptCache(), key = featSessionKey_(viewToken);
    var view = JSON.parse(cache.get(key) || 'null');
    if (!view || !view.viewAs || view.viewAs.adminKey !== featSessionKey_(sessionToken)) return { success: true };
    cache.removeAll([key, key.replace('ace_session_', 'ace_role_')]);
    featAudit_('VIEW_AS_END', me, view.username, 'ออกจากการดูหน้าจอของ ' + view.name + ' (@' + view.username + ')');
    return { success: true };
  });
}

/**
 * Called by requireRole_ for every view session. Refuses it outside viewAsCall, and ends it as soon as the admin
 * signs out, is signed out, stops being SUPER_ADMIN, or turns developer mode off.
 */
function viewAsGuard_(view) {
  if (!viewAsActive_) throw new Error('โหมดดูหน้าจอผู้ใช้ ดูได้อย่างเดียว');
  var cache = CacheService.getScriptCache(), adminKey = String(view.viewAs.adminKey || '');
  var admin = JSON.parse(cache.get(adminKey) || 'null');
  if (!admin || admin.viewAs || Date.now() >= Number(admin.sessionExpiresAt) || !viewAsDevUntil_(adminKey)) throw new Error(VIEWAS_ENDED_);
  var okKey = adminKey.replace('ace_session_', 'ace_viewok_'); // same 60 s role cache as requireRole_
  if (cache.get(okKey)) return;
  var account = featFindUser_(featReadUsers_(featUsersSheet_()), admin.username);
  if (!account || account.disabled || account.role !== 'SUPER_ADMIN' || featSessionRevoked_(admin)) throw new Error(VIEWAS_ENDED_);
  cache.put(okKey, '1', 60);
}

/** The only door for a view session: runs one listed read function as the viewed user. */
function viewAsCall(name, args, viewToken) {
  var reads = viewAsReads_();
  viewAsActive_ = true;
  try {
    var user;
    try {
      user = requireRole_(viewToken, 'SESSION');
    } catch (err) {
      return { success: false, viewAsEnded: true, message: String((err && err.message) || err) };
    }
    if (!user.viewAs) return { success: false, viewAsEnded: true, message: VIEWAS_ENDED_ };
    if (!Object.prototype.hasOwnProperty.call(reads, name)) return { success: false, viewAsBlocked: true, message: 'กำลังดูหน้าจอผู้ใช้คนอื่น ดูได้อย่างเดียว บันทึกหรือแก้ไขไม่ได้' };
    return reads[name].apply(null, Array.isArray(args) ? args : []);
  } finally {
    viewAsActive_ = false;
  }
}
