/** Safe request memo available even when optional performance modules are not deployed. */
function appMemo_(key, loader) {
  if (typeof loader !== 'function') return null;
  if (typeof appRequest_ === 'undefined' || !appRequest_) return loader();
  var memo = appRequest_.memo || (appRequest_.memo = {});
  if (Object.prototype.hasOwnProperty.call(memo, key)) return memo[key];
  return (memo[key] = loader());
}

/** Public, non-sensitive content used to explain the system on the login screen. */
function getPublicSystemInfo(sessionToken) {
  return appCachedRead_('public_cfg', 'all', 1500, function () {
    return getPublicSystemInfoRaw_();
  });
}
function getPublicSystemInfoRaw_() {
  try {
    var ss = openAppSpreadsheet_();
    var config = {};
    var sheet = ss.getSheetByName('App_Config');
    if (sheet && sheet.getLastRow()) {
      sheet
        .getRange(1, 1, sheet.getLastRow(), 2)
        .getDisplayValues()
        .forEach(function (row) {
          var key = (row[0] || '').toString().trim().toLowerCase();
          if (key) config[key] = (row[1] || '').toString().trim();
        });
    }
    return {
      success: true,
      systemVersion: config.system_version || '8.11.0',
      systemOrganization: config.system_organization || 'ACE LIVE Tracking',
      systemSubtitle: config.system_subtitle || 'ระบบจัดการและติดตามยอด VJ ประจำวัน',
      systemTitle: config.system_title || 'ระบบจัดการยอดและแผนปฏิบัติงาน',
      systemYear: config.system_year || 'ระบบรายงานประจำวัน',
      systemDescription:
        config.system_description ||
        'จัดการข้อมูล Daily Diamond, KPI และรายงานการปฏิบัติงานของทีมได้ในที่เดียว',
      systemFooterLabel: config.system_footer_label || 'ระบบจัดการข้อมูล ACE LIVE',
      welcomeAnnouncement: (config.welcome_announcement || '').toString().trim().slice(0, 240),
      welcomeAnimation: {
        enabled:
          config.welcome_animation_enabled !== 'false' && config.welcome_animation_enabled !== '0',
        style:
          ['glow', 'ticker', 'pulse', 'none'].indexOf(config.welcome_animation_style) >= 0
            ? config.welcome_animation_style
            : 'glow',
        speed: Math.max(1, Math.min(5, Number(config.welcome_animation_speed) || 3))
      },
      loginPanelAnimation: {
        enabled:
          config.login_panel_animation_enabled !== 'false' &&
          config.login_panel_animation_enabled !== '0',
        speed: Math.max(
          1,
          Math.min(
            5,
            Number(config.login_panel_animation_speed) ||
              Number(config.welcome_animation_speed) ||
              3
          )
        )
      },
      systemFeatures: [
        config.system_feature_1 || 'บันทึกและตรวจสอบยอดประจำวัน แยกตามทีมและเดือน',
        config.system_feature_2 || 'ติดตาม KPI, Diamond และสถานะการส่งข้อมูล',
        config.system_feature_3 || 'ดูรายงานทีม VJ, OP และประวัติการทำรายการ'
      ]
    };
  } catch (err) {
    return { success: false, error: err.message || err.toString() };
  }
}

/** อ่านค่าจัดการ Animation โดย SUPER_ADMIN เท่านั้น */
function getWelcomeAnimationSettings(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var sheet = openAppSpreadsheet_().getSheetByName('App_Config');
    var config = {};
    if (sheet && sheet.getLastRow())
      sheet
        .getRange(1, 1, sheet.getLastRow(), 2)
        .getDisplayValues()
        .forEach(function (row) {
          var key = (row[0] || '').toString().trim().toLowerCase();
          if (key) config[key] = (row[1] || '').toString().trim();
        });
    var style = config.welcome_animation_style || 'glow';
    if (['glow', 'ticker', 'pulse', 'none'].indexOf(style) < 0) style = 'glow';
    return {
      success: true,
      enabled:
        config.welcome_animation_enabled !== 'false' && config.welcome_animation_enabled !== '0',
      panelEnabled:
        config.login_panel_animation_enabled !== 'false' &&
        config.login_panel_animation_enabled !== '0',
      style: style,
      speed: Math.max(1, Math.min(5, Number(config.welcome_animation_speed) || 3))
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** บันทึกค่าจัดการ Animation ใน App_Config; ตรวจสิทธิ์ที่ฝั่งเซิร์ฟเวอร์ */
function saveWelcomeAnimationSettings(payload, sessionToken) {
  var lock = LockService.getScriptLock();
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    if (!payload || typeof payload !== 'object')
      return { success: false, message: 'ข้อมูลตั้งค่าไม่ถูกต้อง' };
    var style = (payload.style || '').toString();
    var speed = Number(payload.speed);
    if (
      ['glow', 'ticker', 'pulse', 'none'].indexOf(style) < 0 ||
      !isFinite(speed) ||
      Math.floor(speed) !== speed ||
      speed < 1 ||
      speed > 5
    )
      return { success: false, message: 'รูปแบบหรือความเร็ว Animation ไม่ถูกต้อง' };
    if (!lock.tryLock(5000))
      return { success: false, message: 'ระบบกำลังบันทึกข้อมูลอื่น กรุณาลองอีกครั้ง' };
    var sheet = openAppSpreadsheet_().getSheetByName('App_Config');
    if (!sheet) sheet = openAppSpreadsheet_().insertSheet('App_Config');
    if (sheet.getLastRow() === 0) sheet.appendRow(['key', 'value']);
    var rows = sheet.getRange(1, 1, sheet.getLastRow(), 2).getValues();
    var updates = {
      welcome_animation_enabled: payload.enabled ? 'true' : 'false',
      login_panel_animation_enabled: payload.panelEnabled === false ? 'false' : 'true',
      login_panel_animation_speed: String(speed),
      welcome_animation_style: style,
      welcome_animation_speed: String(speed)
    };
    appUpsertConfig_(sheet, updates, rows);
    logSystemData_(
      'UPDATE_WELCOME_ANIMATION',
      'SUPER_ADMIN',
      'App_Config',
      'อัปเดตรูปแบบ Animation: ' +
        style +
        ', ความเร็ว ' +
        speed +
        ', ประกาศ ' +
        (payload.enabled ? 'เปิด' : 'ปิด') +
        ', แผงข้อมูล ' +
        (payload.panelEnabled === false ? 'ปิด' : 'เปิด'),
      'SUCCESS'
    );
    return { success: true, message: 'บันทึกการตั้งค่า Animation แล้ว' };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

/**
 * ACE LIVE Tracking - Web Application Backend (v8.5 Daily Reset 08:00 AM & Bilingual Export)
 * Developed for MC & VJ Daily Diamond Management, Schedule, KPI & Multi-Month Tracking
 */

var SPREADSHEET_ID = '1V1RN0Vk9j_cSNVjenbidmY22x8V5SyXGSVvylW0yGic';

function doGet(e) {
  if (e && e.parameter && e.parameter.card) return ttpCardPage_(e.parameter.card); // QR on the employee card
  // Keep Index static to avoid template evaluation rewriting its large client script.
  // Serve the user guide as a separate page on the same authenticated Apps Script app.
  var page = e && e.parameter && e.parameter.page === 'guide' ? 'Guide' : 'Index';
  var title = page === 'Guide' ? 'ACE LIVE Tracking - User Guide' : 'ACE LIVE Tracking - ระบบบันทึกและจัดการยอด Diamond & KPI';
  var output = HtmlService.createHtmlOutputFromFile(page)
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0');
  // Features.gs: home-screen meta tags and optional app icon (App_Config app_icon_url).
  // Desktop gate test link: <url>?web=1 lifts the computer-browser gate (Index.html #aceDesktopGate).
  if (e && e.parameter && e.parameter.web === '1') {
    output.append('<script>(function(){var g=document.getElementById("aceDesktopGate");if(g&&g.parentNode)g.parentNode.removeChild(g);document.documentElement.style.overflow="";window.ACE_DESKTOP_GATED=false;})();</script>');
  }
  return typeof featuresDecorateOutput_ === 'function' ? featuresDecorateOutput_(output) : output;
}

function getAceGuideUrl() {
  return ScriptApp.getService().getUrl();
}

/**
 * ฟังก์ชันกลางสำหรับบันทึก Log กิจกรรมลงชีต System_Logs
 */
/**
 * Store user-supplied text as plain text. A string starting with = + - @ would otherwise be
 * parsed as a formula by appendRow/setValue (e.g. =IMAGE("https://x/?"&Admin_Users!B2)),
 * which could leak sheet data. Numbers and booleans pass through unchanged.
 */
function sheetText_(value, maxLength) {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return value;
  var text = maxLength && value.length > maxLength ? value.substring(0, maxLength) : value;
  return /^[=+\-@\t\r]/.test(text) ? "'" + text : text;
}

/* Platform of the current request ("เว็บคอมพิวเตอร์", "แอปคอมพิวเตอร์", ...). Set at login
 * from the browser's report and kept in the session, so every log row can name it. */
var appPlatform_ = '';
var APP_PLATFORMS_ = {
  desktop: 'แอปคอมพิวเตอร์',
  android: 'แอปมือถือ (Android)',
  pwa: 'แอปมือถือ (หน้าโฮม)',
  mobile: 'เว็บมือถือ',
  tablet: 'เว็บแท็บเล็ต',
  web: 'เว็บคอมพิวเตอร์',
  other: 'อื่นๆ'
};
function normalizePlatform_(code) {
  code = String(code || '').toLowerCase();
  return APP_PLATFORMS_[code] || (code ? APP_PLATFORMS_.other : '');
}

function logSystemData_(action, username, sheetTarget, details, status) {
  try {
    var ss = openAppSpreadsheet_();
    var logSheet = ss.getSheetByName('System_Logs');

    if (!logSheet) {
      logSheet = ss.insertSheet('System_Logs');
      logSheet.appendRow(['Timestamp', 'User', 'Action', 'Sheet_Target', 'Details', 'Status', 'Platform']);
      logSheet
        .getRange('A1:G1')
        .setFontWeight('bold')
        .setBackground('#0f172a')
        .setFontColor('#ffffff');
    }

    var nowStr = Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'yyyy-MM-dd HH:mm:ss'
    );
    logSheet.appendRow([
      nowStr,
      sheetText_(String(username || 'System'), 200),
      sheetText_(String(action || ''), 100),
      sheetText_(String(sheetTarget || '-'), 200),
      sheetText_(String(details || '-'), 2000),
      sheetText_(String(status || 'SUCCESS'), 30),
      appPlatform_ || '-'
    ]);
    if (logSheet.getLastColumn() >= 7 && !logSheet.getRange(1, 7).getValue())
      logSheet.getRange(1, 7).setValue('Platform');
    return true;
  } catch (e) {
    Logger.log('Logging Error: ' + e.toString());
    return false;
  }
}

/**
 * ดึงข้อมูล System Logs ไปแสดงบน Frontend Web App
 */
function getSystemLogs(actionFilter, limit, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var ss = openAppSpreadsheet_();
    var sheet = ss.getSheetByName('System_Logs');
    var emptyAnalytics = {
      total: 0,
      uniqueUsers: 0,
      successCount: 0,
      failedCount: 0,
      sampleSize: 0,
      byUser: [],
      byDay: []
    };
    if (!sheet || sheet.getLastRow() < 2)
      return { success: true, logs: [], analytics: emptyAnalytics };

    var maxRows = Math.min(500, Math.max(20, Math.floor(Number(limit) || 100)));
    var lastRow = sheet.getLastRow();
    // One batched read supports both the table and ranking; cap analytics to avoid oversized payloads.
    var sampleRows = Math.min(5000, Math.max(maxRows, lastRow - 1));
    var startRow = Math.max(2, lastRow - sampleRows + 1);
    var numRows = lastRow - startRow + 1;

    var data = sheet.getRange(startRow, 1, numRows, 6).getValues();
    var filteredLogs = [];
    var userStats = {};
    var dailyStats = {};
    var analyticsSuccess = 0;
    var analyticsFailed = 0;
    var analyticsTotal = 0;
    var filter = (actionFilter || 'ALL').toString().trim();

    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var act = row[2] ? row[2].toString().trim() : '';
      var timestamp =
        row[0] instanceof Date
          ? Utilities.formatDate(row[0], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss')
          : row[0] == null
            ? ''
            : row[0].toString();
      var username = row[1] ? row[1].toString().trim() : 'System';
      var status = row[5] ? row[5].toString().trim().toUpperCase() : 'SUCCESS';
      analyticsTotal++;
      if (status === 'SUCCESS') analyticsSuccess++;
      else analyticsFailed++;

      var userKey = username.toLowerCase();
      if (!userStats[userKey])
        userStats[userKey] = { user: username, count: 0, success: 0, failed: 0, lastSeen: '' };
      var stat = userStats[userKey];
      stat.count++;
      if (status === 'SUCCESS') stat.success++;
      else stat.failed++;
      if (!stat.lastSeen || timestamp > stat.lastSeen) stat.lastSeen = timestamp;

      var dateMatch = timestamp.match(/^(\d{4}-\d{2}-\d{2})/);
      if (dateMatch) dailyStats[dateMatch[1]] = (dailyStats[dateMatch[1]] || 0) + 1;

      // Keep matching rows in memory; take the newest requested rows after aggregating.
      if (!filter || filter === 'ALL' || act === filter) {
        filteredLogs.push({
          timestamp: timestamp,
          user: username,
          action: act,
          sheetTarget: row[3] ? row[3].toString() : '-',
          details: row[4] ? row[4].toString() : '-',
          status: status
        });
      }
    }
    var logs = filteredLogs.slice(-maxRows).reverse();
    var rankedUsers = Object.keys(userStats).map(function (key) {
      return userStats[key];
    });
    rankedUsers.sort(function (a, b) {
      return b.count - a.count || (a.lastSeen < b.lastSeen ? 1 : -1);
    });
    var analyticsDates = Object.keys(dailyStats).sort();
    var recentDate = analyticsDates.length ? analyticsDates[analyticsDates.length - 1] : '';
    var recentDays = [];
    if (recentDate) {
      var anchor = new Date(recentDate + 'T00:00:00Z');
      for (var dayOffset = 13; dayOffset >= 0; dayOffset--) {
        var day = new Date(anchor);
        day.setUTCDate(anchor.getUTCDate() - dayOffset);
        var dayKey = Utilities.formatDate(day, 'UTC', 'yyyy-MM-dd');
        recentDays.push({ date: dayKey, count: dailyStats[dayKey] || 0 });
      }
    }
    return {
      success: true,
      logs: logs,
      analytics: {
        total: analyticsTotal,
        uniqueUsers: rankedUsers.length,
        successCount: analyticsSuccess,
        failedCount: analyticsFailed,
        sampleSize: data.length,
        byUser: rankedUsers.slice(0, 10),
        byDay: recentDays
      }
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/** บันทึกว่าผู้ใช้ดาวน์โหลดไฟล์ ACE-B แบบแยกแท็บรายเดือนแล้ว */
function recordAceBExportDownload(teamName, monthNames, sessionToken) {
  try {
    var user = requireRole_(sessionToken, 'ADMIN');
    var team = (teamName || '').toString().trim();
    if (
      !team ||
      team.length > 150 ||
      !Array.isArray(monthNames) ||
      !monthNames.length ||
      monthNames.length > 120
    ) {
      return { success: false, message: 'รายละเอียดการดาวน์โหลดไม่ถูกต้อง' };
    }
    var sheets = monthNames.map(function (name) {
      var clean = (name || '').toString().trim();
      if (!clean || clean.length > 50) throw new Error('ชื่อชีตเดือนไม่ถูกต้อง');
      return clean;
    });
    var details =
      'ดาวน์โหลดไฟล์ ACE-B แยกเดือน ทีม ' +
      team +
      ' รวม ' +
      sheets.length +
      ' เดือน: ' +
      sheets.join(', ');
    var logged = logSystemData_(
      'EXPORT_ACEB_MONTHLY',
      user.name || user.username,
      team,
      details,
      'SUCCESS'
    );
    if (!logged) return { success: false, message: 'ไม่สามารถบันทึก Log การดาวน์โหลดได้' };
    return { success: true, message: 'บันทึก Log การดาวน์โหลดแล้ว' };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** บันทึกการดาวน์โหลดรายงานอื่น ๆ ที่ส่งออกจากหน้าแอป */
function recordExportActivity(actionName, targetName, details, sessionToken) {
  try {
    var user = requireRole_(sessionToken, 'ADMIN');
    var action = (actionName || '').toString().trim();
    var allowed = [
      'EXPORT_DAILY',
      'EXPORT_SUMMARY',
      'EXPORT_KPI',
      'EXPORT_DAILY_AUDIT',
      'EXPORT_PDF',
      'EXPORT_WORD',
      'EXPORT_REPORT_XLSX',
      'EXPORT_REPORT_PDF',
      'EXPORT_REPORT_DOCX',
      'BONUS_EXPORT_XLSX',
      'BONUS_EXPORT_PDF',
      'BONUS_EXPORT_DOCX'
    ];
    if (allowed.indexOf(action) < 0)
      return { success: false, message: 'ประเภทการดาวน์โหลดไม่ถูกต้อง' };
    var target = (targetName || '-').toString().trim().slice(0, 150);
    var description = (details || '').toString().trim().slice(0, 1000);
    var logged = logSystemData_(action, user.name || user.username, target, description, 'SUCCESS');
    return { success: logged, message: logged ? 'บันทึก Log แล้ว' : 'ไม่สามารถบันทึก Log ได้' };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/**
 * อ่านเวอร์ชันล่าสุดและประกาศจากชีต App_Config / App_Notifications
 * App_Config: คอลัมน์ A=key, B=value (latest_version, update_message, update_url)
 * App_Notifications: A=Active, B=Type, C=Title, D=Message, E=URL
 */
function getAppNotifications(clientVersion, sessionToken) {
  try {
    requireRole_(sessionToken, 'ADMIN');
    requireMCPage_(sessionToken, 'notificationCenter');
    var ss = openAppSpreadsheet_();
    var config = {};
    var configSheet = ss.getSheetByName('App_Config');
    if (configSheet && configSheet.getLastRow() > 0) {
      configSheet
        .getRange(1, 1, configSheet.getLastRow(), 2)
        .getDisplayValues()
        .forEach(function (row) {
          var key = (row[0] || '').toString().trim().toLowerCase();
          if (key) config[key] = (row[1] || '').toString().trim();
        });
    }

    var announcements = [];
    var noticeSheet = ss.getSheetByName('App_Notifications');
    if (noticeSheet && noticeSheet.getLastRow() > 1) {
      var rows = noticeSheet
        .getRange(
          2,
          1,
          noticeSheet.getLastRow() - 1,
          Math.min(5, Math.max(1, noticeSheet.getLastColumn()))
        )
        .getDisplayValues();
      rows.forEach(function (row, index) {
        var active = (row[0] || '').toString().trim().toLowerCase();
        if (
          active !== 'true' &&
          active !== 'yes' &&
          active !== '1' &&
          active !== 'active' &&
          active !== 'ใช่'
        )
          return;
        var url = (row[4] || '').toString().trim();
        if (url && !/^https:\/\//i.test(url)) url = '';
        var rawType = (row[1] || 'info').toString().trim().toLowerCase();
        var type =
          ['info', 'update', 'success', 'warning', 'error'].indexOf(rawType) >= 0
            ? rawType
            : 'info';
        announcements.push({
          id: 'announcement-' + (index + 2),
          type: type,
          status: type,
          title: (row[2] || 'ประกาศ').toString().trim(),
          message: (row[3] || '').toString().trim(),
          url: url,
          date: ''
        });
      });
    }

    var latestVersion = config.latest_version || (clientVersion || '8.6.0').toString();
    var updateUrl = (config.update_url || '').toString().trim();
    if (updateUrl && !/^https:\/\//i.test(updateUrl)) updateUrl = '';
    return {
      success: true,
      systemVersion: config.system_version || (clientVersion || '8.11.0').toString(),
      latestVersion: latestVersion,
      updateMessage: config.update_message || '',
      updateUrl: updateUrl,
      announcements: announcements
    };
  } catch (err) {
    return { success: false, error: err.toString(), announcements: [] };
  }
}

/** โหลดค่าการแจ้งเตือนสำหรับหน้าผู้ดูแลสูงสุดเท่านั้น */
function getAdminNotificationSettings(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var ss = openAppSpreadsheet_();
    var config = {};
    var configSheet = ss.getSheetByName('App_Config');
    if (configSheet && configSheet.getLastRow() > 0) {
      configSheet
        .getRange(1, 1, configSheet.getLastRow(), 2)
        .getDisplayValues()
        .forEach(function (row) {
          var key = (row[0] || '').toString().trim().toLowerCase();
          if (key) config[key] = (row[1] || '').toString().trim();
        });
    }
    var notices = [];
    var noticeSheet = ss.getSheetByName('App_Notifications');
    if (noticeSheet && noticeSheet.getLastRow() > 1) {
      noticeSheet
        .getRange(2, 1, noticeSheet.getLastRow() - 1, 5)
        .getDisplayValues()
        .forEach(function (row, index) {
          var type = (row[1] || 'info').toString().trim().toLowerCase();
          if (['info', 'update', 'success', 'warning', 'error'].indexOf(type) < 0) type = 'info';
          notices.push({
            id: 'notice-' + (index + 2),
            active:
              ['true', 'yes', '1', 'active', 'ใช่'].indexOf(
                (row[0] || '').toString().trim().toLowerCase()
              ) >= 0,
            type: type,
            title: (row[2] || '').toString(),
            message: (row[3] || '').toString(),
            url: /^https:\/\//i.test((row[4] || '').toString().trim())
              ? row[4].toString().trim()
              : ''
          });
        });
    }
    return {
      success: true,
      systemVersion: config.system_version || '8.11.0',
      latestVersion: config.latest_version || '',
      updateMessage: config.update_message || '',
      updateUrl: config.update_url || '',
      chatEnabled:
        config.chat_notifications_enabled !== 'false' && config.chat_notifications_enabled !== '0',
      systemOrganization: config.system_organization || '',
      systemSubtitle: config.system_subtitle || '',
      systemTitle: config.system_title || '',
      systemYear: config.system_year || '',
      systemDescription: config.system_description || '',
      systemFooterLabel: config.system_footer_label || 'ระบบจัดการข้อมูล ACE LIVE',
      welcomeAnnouncement: config.welcome_announcement || '',
      systemFeatures: [
        config.system_feature_1 || 'บันทึกและตรวจสอบยอดประจำวัน แยกตามทีมและเดือน',
        config.system_feature_2 || 'ติดตาม KPI, Diamond และสถานะการส่งข้อมูล',
        config.system_feature_3 || 'ดูรายงานทีม VJ, OP และประวัติการทำรายการ'
      ],
      notifications: notices
    };
  } catch (err) {
    return { success: false, error: err.message || err.toString() };
  }
}

/** Read chat setup for SUPER_ADMIN without returning any saved credentials. */
function getChatNotificationSettings(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var properties = PropertiesService.getScriptProperties();
    var recipients = (properties.getProperty('LINE_TO') || '').split(/[\s,;]+/).filter(Boolean);
    var telegramRecipients = (properties.getProperty('TELEGRAM_CHAT_IDS') || '')
      .split(/[\s,;]+/)
      .filter(Boolean);
    var lineTokenExists = Boolean(
      (properties.getProperty('LINE_CHANNEL_ACCESS_TOKEN') || '').trim()
    );
    var telegramTokenExists = Boolean((properties.getProperty('TELEGRAM_BOT_TOKEN') || '').trim());
    var wecomExists = Boolean((properties.getProperty('WECOM_WEBHOOK_URL') || '').trim());
    return {
      success: true,
      chatEnabled: isChatNotificationEnabled_(),
      lineEnabled: properties.getProperty('LINE_ENABLED') !== 'false',
      lineTokenConfigured: lineTokenExists,
      lineConfigured: lineTokenExists && recipients.length > 0,
      lineRecipientCount: recipients.length,
      lineRecipients: recipients.join('\n'),
      telegramEnabled: properties.getProperty('TELEGRAM_ENABLED') !== 'false',
      telegramTokenConfigured: telegramTokenExists,
      telegramConfigured: telegramTokenExists && telegramRecipients.length > 0,
      telegramRecipientCount: telegramRecipients.length,
      telegramRecipients: telegramRecipients.join('\n'),
      wecomConfigured: wecomExists,
      wecomEnabled: properties.getProperty('WECOM_ENABLED') !== 'false',
      summaryShortLinkConfigured: !!(properties.getProperty('TINYURL_API_TOKEN') || '').trim(),
      urlFetchAuthorized: properties.getProperty('CHAT_URLFETCH_AUTHORIZED') === 'true'
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** Find recent Telegram chats using stored credentials; return chat IDs only to SUPER_ADMIN. */
function getTelegramChatTargets(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var properties = PropertiesService.getScriptProperties();
    var token = (properties.getProperty('TELEGRAM_BOT_TOKEN') || '').trim();
    if (!token) return { success: false, message: 'กรุณาบันทึก Telegram Bot Token ก่อน' };
    var response = UrlFetchApp.fetch(
      'https://api.telegram.org/bot' +
        token +
        '/getUpdates?limit=100&timeout=0&allowed_updates=%5B%22message%22%2C%22channel_post%22%5D',
      {
        method: 'get',
        muteHttpExceptions: true
      }
    );
    var status = response.getResponseCode();
    var body = JSON.parse(response.getContentText() || '{}');
    if (status < 200 || status >= 300 || body.ok !== true) {
      if (status === 409)
        return {
          success: false,
          message:
            'Bot นี้เปิด Webhook อยู่ จึงค้นหา Chat ID อัตโนมัติไม่ได้ กรุณาปิด Webhook ก่อน หรือกรอก Chat ID เอง'
        };
      return {
        success: false,
        message:
          'Telegram ยังไม่ส่งข้อมูลกลับมา กรุณาตรวจ Bot Token แล้วส่งข้อความถึง Bot ก่อนลองใหม่'
      };
    }
    var chats = {};
    (body.result || []).forEach(function (update) {
      var message =
        update.message ||
        update.edited_message ||
        update.channel_post ||
        update.edited_channel_post;
      var chat = message && message.chat;
      if (!chat || chat.id == null) return;
      var id = String(chat.id);
      chats[id] = {
        id: id,
        title:
          [
            chat.title,
            [chat.first_name, chat.last_name].filter(Boolean).join(' '),
            chat.username ? '@' + chat.username : ''
          ].filter(Boolean)[0] || 'Telegram Chat',
        type: chat.type || ''
      };
    });
    var results = Object.keys(chats).map(function (id) {
      return chats[id];
    });
    if (!results.length)
      return {
        success: true,
        chats: [],
        message:
          'ยังไม่มีข้อความใหม่ถึง Bot กรุณาส่ง /start หรือส่งข้อความถึง Bot แล้วค้นหาอีกครั้ง'
      };
    return {
      success: true,
      chats: results,
      message: 'พบ ' + results.length + ' แชท เลือกเพิ่ม Chat ID ได้'
    };
  } catch (err) {
    // Never return exception text because Telegram bot credentials are embedded in the request URL.
    return {
      success: false,
      message: 'ค้นหา Chat ID ไม่สำเร็จ กรุณาตรวจสิทธิ์ UrlFetch และการเชื่อมต่อ Telegram'
    };
  }
}

/** Save chat credentials in Script Properties. Values are never returned to the browser. */
function saveChatNotificationSettings(payload, sessionToken) {
  try {
    return appWithLock_(function () {
      return saveChatNotificationSettingsImpl_(payload, sessionToken);
    });
  } catch (error) {
    return { success: false, message: error.message };
  }
}
function saveChatNotificationSettingsImpl_(payload, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    if (!payload || typeof payload !== 'object')
      return { success: false, message: 'ข้อมูลตั้งค่าไม่ถูกต้อง' };
    var lineToken = (payload.lineToken || '').toString().trim();
    var recipientRaw = (payload.lineRecipients || '').toString().trim();
    var telegramToken = (payload.telegramToken || '').toString().trim();
    var telegramRecipientRaw = (payload.telegramRecipients || '').toString().trim();
    var wecomWebhook = (payload.wecomWebhook || '').toString().trim();
    var shortUrlToken = (payload.shortUrlToken || '').toString().trim();
    if (
      lineToken.length > 5000 ||
      recipientRaw.length > 3000 ||
      telegramToken.length > 300 ||
      telegramRecipientRaw.length > 3000 ||
      wecomWebhook.length > 500 ||
      shortUrlToken.length > 5000
    )
      return { success: false, message: 'ข้อมูลตั้งค่ามีความยาวเกินกำหนด' };
    var recipients = recipientRaw.split(/[\s,;]+/).filter(Boolean);
    var telegramRecipients = telegramRecipientRaw.split(/[\s,;]+/).filter(Boolean);
    if (recipients.length > 100)
      return { success: false, message: 'ตั้งค่า LINE ได้ไม่เกิน 100 ปลายทาง' };
    if (telegramRecipients.length > 100)
      return { success: false, message: 'ตั้งค่า Telegram ได้ไม่เกิน 100 ปลายทาง' };
    if (telegramToken && !/^\d+:[A-Za-z0-9_-]{20,}$/.test(telegramToken))
      return { success: false, message: 'รูปแบบ Telegram Bot Token ไม่ถูกต้อง' };
    if (
      telegramRecipients.some(function (id) {
        return !/^(?:-?\d+|@[A-Za-z0-9_]{5,})$/.test(id);
      })
    )
      return {
        success: false,
        message: 'Chat ID ของ Telegram ต้องเป็นตัวเลข หรือชื่อช่องแบบ @username'
      };
    if (payload.clearLine && (lineToken || recipientRaw))
      return {
        success: false,
        message: 'เลือกได้อย่างใดอย่างหนึ่งระหว่างลบค่า LINE หรือกรอกค่าชุดใหม่'
      };
    if (payload.clearTelegram && (telegramToken || telegramRecipientRaw))
      return {
        success: false,
        message: 'เลือกได้อย่างใดอย่างหนึ่งระหว่างลบค่า Telegram หรือกรอกค่าชุดใหม่'
      };
    if (payload.clearWecom && wecomWebhook)
      return {
        success: false,
        message: 'เลือกได้อย่างใดอย่างหนึ่งระหว่างลบค่า WeCom หรือกรอก Webhook ใหม่'
      };
    if (payload.clearShortUrlToken && shortUrlToken)
      return { success:false, message:'เลือกได้อย่างใดอย่างหนึ่งระหว่างลบ TinyURL API token หรือกรอกค่าใหม่' };
    if (
      wecomWebhook &&
      !/^https:\/\/qyapi\.weixin\.qq\.com\/cgi-bin\/webhook\/send\?key=[A-Za-z0-9-]+$/.test(
        wecomWebhook
      )
    )
      return { success: false, message: 'Webhook WeCom ไม่ถูกต้อง กรุณาตรวจสอบ URL อีกครั้ง' };

    var properties = PropertiesService.getScriptProperties();
    if (payload.clearShortUrlToken) properties.deleteProperty('TINYURL_API_TOKEN');
    else if (shortUrlToken) {
      if (/\s/.test(shortUrlToken)) return { success:false, message:'TinyURL API token ไม่ถูกต้อง' };
      properties.setProperty('TINYURL_API_TOKEN', shortUrlToken);
    }
    if (payload.useLine && !payload.clearLine && !properties.getProperty('TINYURL_API_TOKEN'))
      return { success:false, message:'เพิ่ม TinyURL API token เพื่อแนบลิงก์หน้าสรุปแบบย่อก่อนเปิด LINE' };
    if (payload.clearLine) {
      properties.deleteProperty('LINE_CHANNEL_ACCESS_TOKEN');
      properties.deleteProperty('LINE_TO');
    } else {
      if (lineToken) properties.setProperty('LINE_CHANNEL_ACCESS_TOKEN', lineToken);
      properties.setProperty('LINE_TO', recipients.join(','));
    }
    if (payload.clearTelegram) {
      properties.deleteProperty('TELEGRAM_BOT_TOKEN');
      properties.deleteProperty('TELEGRAM_CHAT_IDS');
    } else {
      if (telegramToken) properties.setProperty('TELEGRAM_BOT_TOKEN', telegramToken);
      properties.setProperty('TELEGRAM_CHAT_IDS', telegramRecipients.join(','));
    }
    if (payload.clearWecom) properties.deleteProperty('WECOM_WEBHOOK_URL');
    else if (wecomWebhook) properties.setProperty('WECOM_WEBHOOK_URL', wecomWebhook);
    properties.setProperty('LINE_ENABLED', payload.useLine ? 'true' : 'false');
    properties.setProperty('TELEGRAM_ENABLED', payload.useTelegram ? 'true' : 'false');
    properties.setProperty('WECOM_ENABLED', payload.useWecom ? 'true' : 'false');

    var ss = openAppSpreadsheet_();
    var config = ss.getSheetByName('App_Config') || ss.insertSheet('App_Config');
    if (!config.getLastRow()) config.appendRow(['key', 'value']);
    var rows = config.getRange(1, 1, config.getLastRow(), 2).getValues();
    appUpsertConfig_(
      config,
      { chat_notifications_enabled: payload.enabled ? 'true' : 'false' },
      rows
    );
    logSystemData_(
      'UPDATE_CHAT_SETTINGS',
      'SUPER_ADMIN',
      'Script Properties / App_Config',
      'อัปเดตการตั้งค่าช่องทางแจ้งเตือนแชท',
      'SUCCESS'
    );
    return { success: true, message: 'บันทึกการตั้งค่าแชทเรียบร้อยแล้ว' };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** Explicit SUPER_ADMIN action: send one test message to configured chat channels. */
function testChatNotification(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var result = sendChatNotification_(
      '🧪 ACE LIVE Tracking\nข้อความทดสอบการแจ้งเตือนแชท\nเวลา: ' +
        Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm:ss')
    );
    if (!result.success)
      return { success: false, message: result.summary || 'ส่งข้อความทดสอบไม่สำเร็จ' };
    logSystemData_(
      'TEST_CHAT_NOTIFICATION',
      'SUPER_ADMIN',
      'LINE / WeCom',
      result.summary,
      'SUCCESS'
    );
    return { success: true, message: 'ส่งข้อความทดสอบสำเร็จ (' + result.summary + ')' };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** บันทึกประกาศและค่าการแจ้งเตือน โดยตรวจสิทธิ์ SUPER_ADMIN ที่เซิร์ฟเวอร์ */
function saveAdminNotificationSettings(payload, sessionToken) {
  var lock = LockService.getScriptLock();
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    if (!payload || typeof payload !== 'object')
      return { success: false, message: 'ข้อมูลตั้งค่าไม่ถูกต้อง' };
    var latestVersion = (payload.latestVersion || '').toString().trim();
    var systemVersion = (payload.systemVersion || '').toString().trim();
    var updateMessage = (payload.updateMessage || '').toString().trim();
    var updateUrl = (payload.updateUrl || '').toString().trim();
    var systemOrganization = (payload.systemOrganization || '').toString().trim();
    var systemSubtitle = (payload.systemSubtitle || '').toString().trim();
    var systemTitle = (payload.systemTitle || '').toString().trim();
    var systemYear = (payload.systemYear || '').toString().trim();
    var systemDescription = (payload.systemDescription || '').toString().trim();
    var systemFooterLabel = (payload.systemFooterLabel || '').toString().trim();
    var welcomeAnnouncement = (payload.welcomeAnnouncement || '').toString().trim();
    var systemFeatures = Array.isArray(payload.systemFeatures)
      ? payload.systemFeatures.slice(0, 3).map(function (value) {
          return (value || '').toString().trim();
        })
      : [];
    while (systemFeatures.length < 3) systemFeatures.push('');
    if (
      systemFeatures.some(function (value) {
        return value.length > 140;
      })
    )
      return { success: false, message: 'ข้อความรายการรายละเอียดระบบยาวเกินกำหนด' };
    if (!/^\d+(\.\d+){1,3}$/.test(systemVersion))
      return { success: false, message: 'กรุณากำหนดเวอร์ชันปัจจุบันเป็นตัวเลข เช่น 8.11.0' };
    if (latestVersion && !/^\d+(\.\d+){1,3}$/.test(latestVersion))
      return { success: false, message: 'กรุณากำหนดเวอร์ชันอัปเดตเป็นตัวเลข เช่น 8.12.0' };
    if (
      latestVersion.length > 30 ||
      systemVersion.length > 30 ||
      updateMessage.length > 1000 ||
      updateUrl.length > 500 ||
      systemOrganization.length > 100 ||
      systemSubtitle.length > 160 ||
      systemTitle.length > 120 ||
      systemYear.length > 60 ||
      systemDescription.length > 500 ||
      welcomeAnnouncement.length > 240 ||
      systemFooterLabel.length > 100
    )
      return { success: false, message: 'ข้อมูลตั้งค่ามีความยาวเกินกำหนด' };
    if (updateUrl && !/^https:\/\//i.test(updateUrl))
      return { success: false, message: 'ลิงก์อัปเดตต้องขึ้นต้นด้วย https://' };
    var notices = Array.isArray(payload.notifications) ? payload.notifications : [];
    if (notices.length > 100)
      return { success: false, message: 'เพิ่มประกาศได้ไม่เกิน 100 รายการ' };
    var cleanNotices = [];
    for (var i = 0; i < notices.length; i++) {
      var item = notices[i] || {};
      var type = (item.type || 'info').toString().trim().toLowerCase();
      var title = (item.title || '').toString().trim();
      var message = (item.message || '').toString().trim();
      var url = (item.url || '').toString().trim();
      if (['info', 'update', 'success', 'warning', 'error'].indexOf(type) < 0)
        return { success: false, message: 'สถานะประกาศไม่ถูกต้อง' };
      if (title.length > 200 || message.length > 2000 || url.length > 500)
        return { success: false, message: 'ประกาศรายการที่ ' + (i + 1) + ' มีความยาวเกินกำหนด' };
      if (url && !/^https:\/\//i.test(url))
        return {
          success: false,
          message: 'ลิงก์ประกาศรายการที่ ' + (i + 1) + ' ต้องขึ้นต้นด้วย https://'
        };
      if ((title || message || url) && !title)
        return { success: false, message: 'กรุณาระบุหัวข้อประกาศรายการที่ ' + (i + 1) };
      if (!title && !message && !url) continue;
      cleanNotices.push([item.active ? 'TRUE' : 'FALSE', type, title, message, url]);
    }
    if (!lock.tryLock(5000))
      return { success: false, message: 'ระบบกำลังบันทึกข้อมูลอื่น กรุณาลองอีกครั้ง' };
    var ss = openAppSpreadsheet_();
    var configSheet = ss.getSheetByName('App_Config') || ss.insertSheet('App_Config');
    if (configSheet.getLastRow() === 0) configSheet.appendRow(['key', 'value']);
    var configRows =
      configSheet.getLastRow() > 0
        ? configSheet.getRange(1, 1, configSheet.getLastRow(), 2).getValues()
        : [];
    var previousLatestVersion = '';
    for (var configIndex = 0; configIndex < configRows.length; configIndex++) {
      if ((configRows[configIndex][0] || '').toString().trim().toLowerCase() === 'latest_version') {
        previousLatestVersion = (configRows[configIndex][1] || '').toString().trim();
        break;
      }
    }
    var updates = {
      system_version: systemVersion,
      latest_version: latestVersion,
      update_message: updateMessage,
      update_url: updateUrl,
      chat_notifications_enabled: payload.chatEnabled ? 'true' : 'false',
      system_organization: systemOrganization,
      system_subtitle: systemSubtitle,
      system_title: systemTitle,
      system_year: systemYear,
      system_description: systemDescription,
      system_footer_label: systemFooterLabel,
      welcome_announcement: welcomeAnnouncement,
      system_feature_1: systemFeatures[0],
      system_feature_2: systemFeatures[1],
      system_feature_3: systemFeatures[2]
    };
    appUpsertConfig_(configSheet, updates, configRows);
    var noticeSheet = ss.getSheetByName('App_Notifications') || ss.insertSheet('App_Notifications');
    if (noticeSheet.getLastRow() === 0)
      noticeSheet.appendRow(['Active', 'Type', 'Title', 'Message', 'URL']);
    if (noticeSheet.getLastRow() > 1)
      noticeSheet
        .getRange(2, 1, noticeSheet.getLastRow() - 1, Math.max(5, noticeSheet.getLastColumn()))
        .clearContent();
    if (cleanNotices.length)
      noticeSheet.getRange(2, 1, cleanNotices.length, 5).setValues(cleanNotices);
    logSystemData_(
      'UPDATE_NOTIFICATIONS',
      'SUPER_ADMIN',
      'App_Config / App_Notifications',
      'อัปเดตการตั้งค่าแจ้งเตือน ' + cleanNotices.length + ' รายการ',
      'SUCCESS'
    );
    // Reading notifications from the web page must stay side-effect free. Push chat notices
    // only after an explicit SUPER_ADMIN save to avoid OAuth prompts on every page load.
    var dispatchNotices = cleanNotices
      .filter(function (row) {
        return (
          ['true', 'yes', '1', 'active', 'ใช่'].indexOf(
            (row[0] || '').toString().trim().toLowerCase()
          ) >= 0
        );
      })
      .map(function (row, index) {
        return {
          id: 'notice-' + (index + 2),
          type: row[1],
          title: row[2],
          message: row[3],
          url: row[4]
        };
      });
    lock.releaseLock();
    try {
      dispatchAppAnnouncements_(
        dispatchNotices,
        latestVersion,
        updateMessage,
        updateUrl,
        previousLatestVersion || latestVersion
      );
    } catch (dispatchError) {
      Logger.log('Notification chat dispatch failed: ' + dispatchError);
    }
    return { success: true, message: 'บันทึกการตั้งค่าแจ้งเตือนเรียบร้อยแล้ว' };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  } finally {
    if (lock.hasLock()) lock.releaseLock();
  }
}

function isChatNotificationEnabled_() {
  try {
    var ss = openAppSpreadsheet_();
    var sheet = ss.getSheetByName('App_Config');
    if (!sheet || sheet.getLastRow() < 1) return true;
    var rows = sheet.getRange(1, 1, sheet.getLastRow(), 2).getDisplayValues();
    for (var i = 0; i < rows.length; i++) {
      if ((rows[i][0] || '').toString().trim().toLowerCase() === 'chat_notifications_enabled') {
        return (
          ['false', '0', 'no', 'off'].indexOf((rows[i][1] || '').toString().trim().toLowerCase()) <
          0
        );
      }
    }
  } catch (err) {
    Logger.log('Chat notification setting read failed: ' + err);
  }
  return true;
}

function dispatchAppAnnouncements_(
  announcements,
  latestVersion,
  updateMessage,
  updateUrl,
  clientVersion
) {
  var properties = PropertiesService.getScriptProperties();
  var configured =
    (properties.getProperty('LINE_ENABLED') !== 'false' &&
      properties.getProperty('LINE_CHANNEL_ACCESS_TOKEN') &&
      properties.getProperty('LINE_TO')) ||
    (properties.getProperty('TELEGRAM_ENABLED') !== 'false' &&
      properties.getProperty('TELEGRAM_BOT_TOKEN') &&
      properties.getProperty('TELEGRAM_CHAT_IDS')) ||
    (properties.getProperty('WECOM_ENABLED') !== 'false' &&
      properties.getProperty('WECOM_WEBHOOK_URL'));
  if (!configured) return;

  (announcements || []).forEach(function (notice) {
    var noticeType = (notice.status || notice.type || 'info').toLowerCase();
    var icon =
      { update: '🔄', success: '✅', warning: '⚠️', error: '❌', info: '📣' }[noticeType] || '📣';
    var text =
      icon +
      ' ACE LIVE Tracking\n' +
      notice.title +
      '\n' +
      notice.message +
      (notice.url ? '\n' + notice.url : '');
    dispatchChatNoticeOnce_(notice.id + '|' + notice.title + '|' + notice.message, text);
  });

  if (clientVersion && compareAppVersion_(latestVersion, clientVersion) > 0) {
    var updateText =
      '🔄 ACE LIVE Tracking มีเวอร์ชันใหม่ ' +
      latestVersion +
      '\n' +
      (updateMessage || 'กรุณาเปิด Web App เวอร์ชันล่าสุด') +
      (updateUrl ? '\n' + updateUrl : '');
    dispatchChatNoticeOnce_('version|' + latestVersion, updateText);
  }
}

function dispatchChatNoticeOnce_(identity, message) {
  var properties = PropertiesService.getScriptProperties();
  var digest = Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, identity)
  ).substring(0, 32);
  var marker = 'APP_CHAT_SENT_' + digest;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return;
  try {
    if (properties.getProperty(marker)) return;
    properties.setProperty(marker, new Date().toISOString());
  } finally {
    lock.releaseLock();
  }

  var result = sendChatNotification_(message);
  if (!result.success) {
    lock = LockService.getScriptLock();
    if (lock.tryLock(3000)) {
      try {
        properties.deleteProperty(marker);
      } finally {
        lock.releaseLock();
      }
    }
  }
}

/**
 * Run once from the Apps Script editor as the deployment owner to grant the
 * external-request scope before the web app attempts LINE/WeCom notifications.
 * The request contains no app data. The flag records a successful probe only;
 * it cannot grant OAuth scopes or bypass Workspace policy.
 */
function authorizeChatUrlFetch_() {
  var response = UrlFetchApp.fetch('https://www.google.com/generate_204', {
    method: 'get',
    muteHttpExceptions: true
  });
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 400) {
    throw new Error(
      'ไม่สามารถตรวจสอบสิทธิ์ UrlFetchApp ได้ (HTTP ' + response.getResponseCode() + ')'
    );
  }
  PropertiesService.getScriptProperties().setProperty('CHAT_URLFETCH_AUTHORIZED', 'true');
  return 'อนุญาต UrlFetchApp สำหรับการแจ้งเตือนแล้ว';
}

function compareAppVersion_(leftValue, rightValue) {
  var left = String(leftValue || '0').split('.');
  var right = String(rightValue || '0').split('.');
  for (var i = 0; i < Math.max(left.length, right.length); i++) {
    var diff = (parseInt(left[i] || '0', 10) || 0) - (parseInt(right[i] || '0', 10) || 0);
    if (diff) return diff;
  }
  return 0;
}

/**
 * ระบบเข้าสู่ระบบ ตรวจสอบ Username, Password และ Role (ADMIN / SUPER_ADMIN)
 * คอลัมน์ชีต Admin_Users: A=Username, B=Password, C=Name, D=Role
 */
function loginUser(username, password, platform) {
  appPlatform_ = normalizePlatform_(platform);
  try {
    var inputUser = (username || '').toString().trim().toLowerCase();
    var inputPass = (password || '').toString();
    if (!inputUser || !inputPass || inputUser.length > 128 || inputPass.length > 256) {
      return { success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
    }

    // Rate limit repeated guesses per account for 10 minutes.
    var cache = CacheService.getScriptCache();
    var cacheKey =
      'login_fail_' +
      Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, inputUser)
      ).substring(0, 32);
    var failedAttempts = Number(cache.get(cacheKey) || 0);
    if (failedAttempts >= 8) {
      return { success: false, message: 'เข้าสู่ระบบไม่สำเร็จหลายครั้ง กรุณารอ 10 นาที' };
    }

    var ss = openAppSpreadsheet_();
    var sheet = ss.getSheetByName('Admin_Users');
    if (!sheet) return { success: false, message: 'ไม่พบชีต "Admin_Users"' };

    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'ไม่มีข้อมูลผู้ใช้งานในระบบ' };

    // Search only the username column, then read the single matching account row.
    var usernameCell = sheet
      .getRange(2, 1, lastRow - 1, 1)
      .createTextFinder(inputUser)
      .matchCase(false)
      .matchEntireCell(true)
      .findNext();
    if (usernameCell) {
      var rowIndex = usernameCell.getRow();
      var account = sheet.getRange(rowIndex, 1, 1, 4).getValues()[0];
      var storedUsername = account[0] ? account[0].toString().trim() : '';
      var passInSheet = account[1] ? account[1].toString() : '';
      var nameInSheet = account[2] ? account[2].toString().trim() : '';
      var assignedProfile = typeof featCustomRoleForAssignment_ === 'function' ? featCustomRoleForAssignment_(account[3]) : null;
      var roleInSheet = normalizeRole_(account[3]);

      // Passwords are stored as plain text in Admin_Users; compare to the sheet value directly.
      // Legacy hash strings (sha256$... / hmac256i$...) intentionally fail until reset via bootstrap.
      var isLegacyHash = /^(?:sha256|hmac256i)\$/i.test(passInSheet);
      if (
        storedUsername.toLowerCase() === inputUser &&
        !isLegacyHash &&
        passInSheet === inputPass
      ) {
        if (!roleInSheet) {
          return {
            success: false,
            message:
              'บัญชีนี้ยังไม่ได้กำหนด Role เป็น ADMIN (MC), VJ หรือ SUPER_ADMIN กรุณาติดต่อผู้ดูแลระบบ'
          };
        }
        cache.remove(cacheKey);
        var activeName = nameInSheet || storedUsername;
        // Features.gs: accounts with two-step verification get a one-time-code step first.
        if (typeof featTwoFactorGate_ === 'function') {
          var twoFactor = featTwoFactorGate_(storedUsername, activeName, roleInSheet, assignedProfile && assignedProfile.key);
          if (twoFactor) return twoFactor;
        }
        return createLoginSession_(storedUsername, activeName, roleInSheet, assignedProfile);
      }
    }
    cache.put(cacheKey, String(failedAttempts + 1), 600);
    logSystemData_(
      'LOGIN_FAILED',
      inputUser,
      'System',
      'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง',
      'FAILED'
    );
    return { success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.toString() };
  }
}

function normalizeRole_(value) {
  var role = (value || '').toString().trim().toUpperCase();
  // Accept common labels used in Admin_Users while keeping OP distinct from ADMIN.
  var compactRole = role.replace(/[\s._-]+/g, '');
  if (
    ['OPERATOR', 'OPERATIONS', 'OPADMIN', 'ADMINOP', 'OPUSER', 'USEROP'].indexOf(compactRole) >= 0
  )
    role = 'OP';
  if (role === 'MC') role = 'ADMIN';
  if (['ADMIN', 'SUPER_ADMIN', 'VJ', 'OP'].indexOf(role) >= 0) return role;
  if (typeof featCustomRoleForAssignment_ === 'function') { var custom = featCustomRoleForAssignment_(role); if (custom) return custom.baseRole; }
  return '';
}

function adminUsersColumns_(sheet) {
  var columns = { username: 1, name: 3, role: 4, isOp: 0 };
  if (!sheet || sheet.getLastRow() < 1) return columns;
  var headers = sheet.getRange(1, 1, 1, Math.max(4, sheet.getLastColumn())).getDisplayValues()[0];
  headers.forEach(function (value, index) {
    // Headers may contain labels such as "Username (Login ID)" or "Role / สิทธิ์".
    var key = String(value || '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9ก-๙]/g, '');
    if (
      [
        'username',
        'loginid',
        'userid',
        'userlogin',
        'account',
        'บัญชี',
        'ชื่อผู้ใช้',
        'รหัสผู้ใช้',
        'ชื่อเข้าสู่ระบบ',
        'บัญชีผู้ใช้',
        'usernameบัญชี'
      ].indexOf(key) >= 0 ||
      /^(username|loginid|userid).*(username|loginid|userid)$/.test(key)
    )
      columns.username = index + 1;
    if (
      [
        'name',
        'displayname',
        'fullname',
        'ชื่อ',
        'ชื่อบัญชี',
        'ชื่อแสดง',
        'ชื่อจริง',
        'ชื่อผู้ใช้งาน'
      ].indexOf(key) >= 0
    )
      columns.name = index + 1;
    if (
      [
        'role',
        'userrole',
        'บทบาท',
        'สิทธิ์',
        'ระดับสิทธิ์',
        'ประเภทผู้ใช้',
        'userlevel',
        'accessrole'
      ].indexOf(key) >= 0 ||
      /^role.*(สิทธิ์|บทบาท|user|admin|op|vj)$/.test(key)
    )
      columns.role = index + 1;
    if (
      [
        'isop',
        'opflag',
        'isoperator',
        'opaccount',
        'เป็นop',
        'เป็นผู้ปฏิบัติการ',
        'บัญชีop'
      ].indexOf(key) >= 0
    )
      columns.isOp = index + 1;
  });
  return columns;
}

function ensureAdminUsersOpFlagColumn_(sheet) {
  if (!sheet) throw Error('ไม่พบชีต Admin_Users');
  var columns = adminUsersColumns_(sheet);
  var created = false;
  if (!columns.isOp) {
    columns.isOp = sheet.getLastColumn() + 1;
    sheet.getRange(1, columns.isOp).setValue('Is_OP');
    created = true;
  }
  if (created && sheet.getLastRow() > 1) {
    var checkboxRule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
    sheet.getRange(2, columns.isOp, sheet.getLastRow() - 1, 1).setDataValidation(checkboxRule);
  }
  return columns;
}

function isOPFlagEnabled_(value) {
  return (
    value === true ||
    /^(true|yes|y|1|op|ใช่|เป็น op)$/i.test(String(value == null ? '' : value).trim())
  );
}

function roleAllowedForRequirement_(role, requirement) {
  var allowed = {
    SESSION: ['ADMIN', 'SUPER_ADMIN', 'VJ', 'OP'],
    TEAM_READ: ['ADMIN', 'SUPER_ADMIN', 'VJ', 'OP'],
    OP_READ: ['ADMIN', 'SUPER_ADMIN', 'OP'],
    VJ: ['ADMIN', 'SUPER_ADMIN', 'VJ'],
    ADMIN: ['ADMIN', 'SUPER_ADMIN'],
    SUPER_ADMIN: ['SUPER_ADMIN']
  };
  return (allowed[requirement || 'ADMIN'] || []).indexOf(role) >= 0;
}

/** Creates a 6-hour session for a verified account (password, plus 2FA code when enabled). */
function createLoginSession_(storedUsername, activeName, roleInSheet, customRole) {
  var sessionToken = Utilities.getUuid() + Utilities.getUuid();
  var sessionKey =
    'ace_session_' +
    Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sessionToken)
    ).substring(0, 40);
  var sessionExpiresAt = Date.now() + 21600 * 1000;
  CacheService.getScriptCache().put(
    sessionKey,
    JSON.stringify({
      username: storedUsername,
      name: activeName,
      role: roleInSheet,
      customRoleKey: customRole ? customRole.key : '',
      customRoleName: customRole ? customRole.name : '',
      customRolePages: customRole ? customRole.pages : null,
      platform: appPlatform_,
      sessionExpiresAt: sessionExpiresAt
    }),
    21600
  );
  logSystemData_(
    'LOGIN',
    activeName,
    'System',
    'เข้าสู่ระบบสำเร็จ สถานะ: ' + roleInSheet,
    'SUCCESS'
  );
  return {
    success: true,
    message: 'เข้าสู่ระบบสำเร็จ',
    sessionToken: sessionToken,
    sessionExpiresAt: sessionExpiresAt,
    user: {
      username: storedUsername,
      name: activeName,
      role: roleInSheet,
      customRoleKey: customRole ? customRole.key : '',
      customRoleName: customRole ? customRole.name : '',
      customRolePages: customRole ? customRole.pages : null
    }
  };
}

function requireRole_(sessionToken, minimumRole) {
  if (appRequest_ && appRequest_.token === sessionToken && appRequest_.user) {
    var cachedUser = appRequest_.user;
    if (!roleAllowedForRequirement_(cachedUser.role, minimumRole || 'ADMIN'))
      throw new Error('ไม่มีสิทธิ์ใช้งานส่วนนี้');
    return cachedUser;
  }
  var token = (sessionToken || '').toString();
  if (token.length < 40 || token.length > 200)
    throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  var key =
    'ace_session_' +
    Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)
    ).substring(0, 40);
  var raw = CacheService.getScriptCache().get(key);
  if (!raw) throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  var user = JSON.parse(raw);
  appPlatform_ = String(user.platform || '');
  if (user.viewAs) viewAsGuard_(user); // ViewAs.gs: read-only view of another user
  if (user.sessionExpiresAt && Date.now() >= Number(user.sessionExpiresAt)) {
    CacheService.getScriptCache().remove(key);
    throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  }
  // Re-read name/role from Admin_Users so role changes or deleted accounts revoke access.
  // The result is cached for 60 seconds per session: every server call used to open the
  // spreadsheet and search Admin_Users, which added a few hundred ms to each request.
  var roleCacheKey = key.replace('ace_session_', 'ace_role_');
  var cachedRole = null;
  try {
    cachedRole = JSON.parse(CacheService.getScriptCache().get(roleCacheKey) || 'null');
  } catch (e) {
    cachedRole = null;
  }
  if (cachedRole && cachedRole.username === user.username) {
    user.role = cachedRole.role;
    user.name = cachedRole.name;
    user.customRoleKey = cachedRole.customRoleKey || '';
    user.customRoleName = cachedRole.customRoleName || '';
    user.customRolePages = cachedRole.customRolePages || null;
  } else {
    // Features.gs: a password change/reset revokes older sessions of that account.
    if (typeof featSessionRevoked_ === 'function' && featSessionRevoked_(user)) {
      CacheService.getScriptCache().remove(key);
      throw new Error('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
    }
    var accountSheet = openAppSpreadsheet_().getSheetByName('Admin_Users');
    if (!accountSheet || accountSheet.getLastRow() < 2)
      throw new Error('บัญชีนี้ไม่มีสิทธิ์ใช้งานแล้ว');
    var accountCell = accountSheet
      .getRange(2, 1, accountSheet.getLastRow() - 1, 1)
      .createTextFinder(String(user.username || ''))
      .matchCase(false)
      .matchEntireCell(true)
      .findNext();
    if (!accountCell) throw new Error('บัญชีนี้ไม่มีสิทธิ์ใช้งานแล้ว');
    var currentAccount = accountSheet.getRange(accountCell.getRow(), 3, 1, 2).getValues()[0];
    var currentProfile = typeof featCustomRoleForAssignment_ === 'function' ? featCustomRoleForAssignment_(currentAccount[1]) : null;
    user.role = normalizeRole_(currentAccount[1]);
    user.customRoleKey = currentProfile ? currentProfile.key : '';
    user.customRoleName = currentProfile ? currentProfile.name : '';
    user.customRolePages = currentProfile ? currentProfile.pages : null;
    user.name = String(currentAccount[0] || user.username).trim();
    CacheService.getScriptCache().put(
      roleCacheKey,
      JSON.stringify({ username: user.username, role: user.role, name: user.name, customRoleKey: user.customRoleKey || '', customRoleName: user.customRoleName || '', customRolePages: user.customRolePages || null }),
      60
    );
  }
  var required = minimumRole || 'ADMIN';
  if (!roleAllowedForRequirement_(user.role, required)) throw new Error('ไม่มีสิทธิ์ใช้งานส่วนนี้');
  if (user.customRolePages && ((required === 'OP_READ' && user.customRolePages.indexOf('op') < 0) || (required === 'VJ' && user.customRolePages.indexOf('revenue') < 0))) throw new Error('Role นี้ไม่มีสิทธิ์ใช้งานโมดูลนี้');
  if (appRequest_ && appRequest_.token === sessionToken) appRequest_.user = user;
  return user;
}

function requireDailyEntryAdmin_(sessionToken) {
  var user = requireRole_(sessionToken, 'ADMIN');
  var role = normalizeRole_(user && user.role);
  if (['ADMIN', 'SUPER_ADMIN'].indexOf(role) < 0 || (user.customRolePages && user.customRolePages.indexOf('form') < 0)) {
    throw new Error('Role นี้ไม่มีสิทธิ์เปิดหน้าบันทึกยอด');
  }
  return user;
}

function logoutSession(sessionToken) {
  var token = (sessionToken || '').toString();
  if (token.length < 40 || token.length > 200) return { success: true };
  var key =
    'ace_session_' +
    Utilities.base64EncodeWebSafe(
      Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)
    ).substring(0, 40);
  CacheService.getScriptCache().removeAll([key, key.replace('ace_session_', 'ace_role_')]);
  return { success: true };
}

function validateSession(sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return validateSessionImpl_(sessionToken);
  });
}
function validateSessionImpl_(sessionToken) {
  try {
    return { success: true, user: requireRole_(sessionToken, 'SESSION') };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

function isTotalRow_(str) {
  if (!str) return false;
  var s = str.toString().trim().toUpperCase();
  var totalKeywords = [
    'TOTAL',
    'GRAND TOTAL',
    'SUM',
    'SUMMARY',
    'TOTALS',
    'รวม',
    'ยอดรวม',
    'สรุป',
    'เฉลี่ย',
    'AVERAGE'
  ];
  for (var k = 0; k < totalKeywords.length; k++) {
    if (s.indexOf(totalKeywords[k]) !== -1) return true;
  }
  return false;
}

function isHeaderOrReserved_(str) {
  if (!str) return true;
  var s = str.toString().trim().toUpperCase();
  var reserved = [
    'TEAM',
    'ทีม',
    'MC',
    'ชื่อ MC',
    'MC ผู้ปฏิบัติหน้าที่',
    'ชื่อ MC ผู้ปฏิบัติหน้าที่',
    'MC ผู้ปฏิบัติงาน',
    'VJ',
    'ชื่อ VJ',
    'NAME',
    'ชื่อ',
    'NO',
    'ลำดับ'
  ];
  for (var k = 0; k < reserved.length; k++) {
    if (
      s === reserved[k] ||
      s.indexOf('ชื่อ MC') !== -1 ||
      s.indexOf('MC ผู้ปฏิบัติหน้าที่') !== -1
    )
      return true;
  }
  return isTotalRow_(s);
}

/** รายชื่อทีมของเดือนที่เลือก อ่านจากคอลัมน์ทีมในชีตรายเดือน */
function getMonthlyTeamNameList_(sheet) {
  return appMemo_('month_teams_' + sheet.getName() + '_' + sheet.getLastRow(), function () {
    return getMonthlyTeamNameListRaw_(sheet);
  });
}
function getMonthlyTeamNameListRaw_(sheet) {
  if (!sheet || sheet.getLastRow() < 1 || sheet.getLastColumn() < 1) return [];
  var lastRow = sheet.getLastRow();
  var scan = sheet
    .getRange(1, 1, Math.min(lastRow, 100), Math.min(sheet.getLastColumn(), 10))
    .getDisplayValues();
  var cols = detectTeamAndVJColumns_(scan);
  var values = sheet.getRange(1, cols.teamCol + 1, lastRow, 1).getDisplayValues();
  var found = {};
  values.forEach(function (row) {
    var name = (row[0] || '').toString().trim();
    if (
      !name ||
      name === '-' ||
      isMonthlyTeamHeader_(name) ||
      isHeaderOrReserved_(name) ||
      isTotalRow_(name)
    )
      return;
    var key = name.toLowerCase();
    if (!found[key]) found[key] = name;
  });
  return Object.keys(found)
    .map(function (key) {
      return found[key];
    })
    .sort();
}

function isMonthlyTeamHeader_(value) {
  var name = (value || '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[\s　]+/g, ' ');
  return (
    [
      'team',
      'team name',
      'team / live',
      'team/live',
      'ทีม',
      'ทีม / ห้อง live',
      'ทีม/ห้อง live',
      'เลือกทีม / ห้อง live',
      '团播账号/group live account',
      '团播账号'
    ].indexOf(name) !== -1
  );
}

var MONTH_SHEET_NAMES_ = [
  'JANUARY',
  'FEBRUARY',
  'MARCH',
  'APRIL',
  'MAY',
  'JUNE',
  'JULY',
  'AUGUST',
  'SEPTEMBER',
  'OCTOBER',
  'NOVEMBER',
  'DECEMBER'
];
var MONTH_SHEET_ALIASES_ = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC'
];

function getMonthIndexFromSheetName_(sheetName) {
  var normalized = (sheetName || '')
    .toString()
    .trim()
    .toUpperCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ');
  for (var i = 0; i < MONTH_SHEET_NAMES_.length; i++) {
    if (
      new RegExp('^' + MONTH_SHEET_NAMES_[i] + '\\s*20\\d{2}$').test(normalized) ||
      new RegExp('^' + MONTH_SHEET_ALIASES_[i] + '\\s*20\\d{2}$').test(normalized)
    )
      return i;
  }
  return -1;
}

function isMonthlySheetName_(sheetName) {
  return getMonthIndexFromSheetName_(sheetName) >= 0;
}

function getMonthlySheets_(spreadsheet) {
  return spreadsheet
    .getSheets()
    .filter(function (sheet) {
      return isMonthlySheetName_(sheet.getName());
    })
    .sort(function (a, b) {
      function key(sheet) {
        var name = sheet.getName().toUpperCase();
        var yearMatch = name.match(/20\d{2}/);
        var monthIndex = getMonthIndexFromSheetName_(name);
        return (
          parseInt(yearMatch ? yearMatch[0] : '0', 10) * 100 +
          (monthIndex >= 0 ? monthIndex + 1 : 0)
        );
      }
      return key(a) - key(b);
    });
}

/** สถานะลาออกจาก vj mc all: ชื่อ VJ อยู่ B, TikTok ID อยู่ H และสถานะอยู่ M */
function getVJInactiveStatusMap_() {
  return appMemo_('inactive', function () {
    return getVJInactiveStatusMapRaw_();
  });
}
function getVJInactiveStatusMapRaw_() {
  var map = {};
  try {
    var rows = getVJMasterRows_();
    rows.forEach(function (row) {
      var name = (row[0] || '').toString().trim(); // B
      var tiktokId = (row[6] || '').toString().trim(); // H
      var status = (row[11] || '').toString().trim().toLowerCase(); // M
      var inactive =
        /ลาออก|ออกงาน|สิ้นสุด|ไม่ทำงาน|inactive|resign|terminated|retired|offboard|^(false|no|n|0)$/.test(
          status
        );
      if (name) map[name.toLowerCase()] = inactive;
      if (tiktokId) map[tiktokId.replace(/^@/, '').toLowerCase()] = inactive;
    });
  } catch (err) {
    Logger.log('Unable to read VJ status column M: ' + err);
  }
  return map;
}

/** ทีมปัจจุบันจาก vj mc all: ชื่อ VJ B, ทีม C, TikTok ID H, สถานะ M */
function getVJCurrentTeamMap_() {
  var map = {};
  try {
    var sheet = openAppSpreadsheet_().getSheetByName('vj mc all');
    if (!sheet || sheet.getLastRow() < 2) return map;
    var rows = sheet.getRange(2, 2, sheet.getLastRow() - 1, 12).getDisplayValues();
    var dissolvedTeams = getTeamStatusMap_(openAppSpreadsheet_());
    rows.forEach(function (row) {
      var name = (row[0] || '').toString().trim();
      var team = (row[1] || '').toString().trim();
      var tiktokId = (row[6] || '').toString().trim().replace(/^@/, '');
      var status = (row[11] || '').toString().trim().toLowerCase();
      var inactive =
        /ลาออก|ออกงาน|สิ้นสุด|ไม่ทำงาน|inactive|resign|terminated|retired|offboard|^(false|no|n|0)$/.test(
          status
        );
      if (inactive || !team || dissolvedTeams[team.toLowerCase()] === 'DISSOLVED') return;
      if (name) map[name.toLowerCase()] = team;
      if (tiktokId) map[tiktokId.toLowerCase()] = team;
    });
  } catch (err) {
    Logger.log('Unable to read VJ team column C: ' + err);
  }
  return map;
}

function getCurrentTeamNameSet_(spreadsheet) {
  var result = {};
  try {
    var dissolvedTeams = getTeamStatusMap_(spreadsheet);
    var sheet = spreadsheet.getSheetByName('Team Data');
    if (sheet && sheet.getLastRow() >= 1) {
      sheet
        .getRange(1, 1, sheet.getLastRow(), Math.max(3, sheet.getLastColumn()))
        .getDisplayValues()
        .forEach(function (row, index) {
          var name = (row[0] || '').toString().trim();
          if (
            !name ||
            isTeamDataHeaderRow_(row, index) ||
            isHeaderOrReserved_(name) ||
            dissolvedTeams[name.toLowerCase()] === 'DISSOLVED'
          )
            return;
          result[name.toLowerCase()] = name;
        });
    }
    // Team Data is the source of truth. Keep the legacy master-sheet fallback
    // only for older deployments where Team Data has no usable team rows.
    var master = spreadsheet.getSheetByName('vj mc all');
    if (!Object.keys(result).length && master && master.getLastRow() > 1) {
      master
        .getRange(2, 2, master.getLastRow() - 1, 2)
        .getDisplayValues()
        .forEach(function (row) {
          var team = (row[1] || '').toString().trim();
          if (
            team &&
            !isHeaderOrReserved_(team) &&
            dissolvedTeams[team.toLowerCase()] !== 'DISSOLVED'
          )
            result[team.toLowerCase()] = team;
        });
    }
  } catch (err) {}
  return result;
}

/** ป้องกันหัวตารางหลายภาษาใน Team Data ถูกตีความเป็นชื่อทีม */
function isTeamDataHeaderRow_(row, index) {
  if (index !== 0 || !row || !row.length) return false;
  var team = (row[0] || '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[\s　]+/g, ' ');
  var account = (row[1] || '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[\s　]+/g, ' ');
  var exactHeaders = [
    'team',
    'team name',
    'team / live room',
    'ทีม',
    'ทีม / ห้อง live',
    'ทีม/ห้อง live',
    '团播账号/group live account',
    '团播账号',
    'group live account',
    'group live account/team'
  ];
  if (exactHeaders.indexOf(team) !== -1) return true;
  return (
    team.indexOf('团播账号') !== -1 ||
    team.indexOf('group live account') !== -1 ||
    ((team === 'team' || team === 'ทีม') && /live account|账号|帐号/.test(account))
  );
}

function getTeamStatusMap_(spreadsheet) {
  return appMemo_('team_status', function () {
    return getTeamStatusMapRaw_(spreadsheet);
  });
}
function getTeamStatusMapRaw_(spreadsheet) {
  var map = {};
  try {
    var sheet = spreadsheet.getSheetByName('Team_Status');
    if (!sheet || sheet.getLastRow() < 2) return map;
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, 2)
      .getDisplayValues()
      .forEach(function (row) {
        var name = (row[0] || '').toString().trim().toLowerCase();
        var status = (row[1] || '').toString().trim().toUpperCase();
        if (name) map[name] = status === 'DISSOLVED' ? 'DISSOLVED' : 'ACTIVE';
      });
  } catch (err) {}
  return map;
}

/** คืนสถานะทีมโดยใช้รูปแบบชื่อเดียวกับการจับคู่ทีมจากชีตรายเดือน */
function isTeamDissolved_(spreadsheet, teamName) {
  var key = teamTikTokLookupKey_(teamName);
  if (!key) return false;
  var statuses = getTeamStatusMap_(spreadsheet);
  if (statuses[key] === 'DISSOLVED') return true;
  return Object.keys(statuses).some(function (name) {
    return teamTikTokLookupKey_(name) === key && statuses[name] === 'DISSOLVED';
  });
}

/** ทีมที่ยุบแล้วยังคงอยู่ในชีตย้อนหลัง แต่ไม่นำมาเสนอในแบบฟอร์มบันทึกยอด */
function getActiveMonthlyTeamNames_(sheet, spreadsheet) {
  return getMonthlyTeamNameList_(sheet).filter(function (team) {
    return !isTeamDissolved_(spreadsheet, team);
  });
}

function getOrCreateTeamStatusSheet_(ss) {
  var sheet = ss.getSheetByName('Team_Status');
  if (!sheet) {
    sheet = ss.insertSheet('Team_Status');
    sheet.appendRow(['Team', 'Status', 'Updated_At', 'Updated_By']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function upsertTeamStatus_(ss, team, status, userName) {
  var sheet = getOrCreateTeamStatusSheet_(ss);
  var target = appFindRow_(sheet, 1, team),
    row = [team, status, new Date(), userName || 'SUPER_ADMIN'];
  if (target) sheet.getRange(target, 1, 1, 4).setValues([row]);
  else sheet.appendRow(row);
}

/** ข้อมูลจัดการทีม/VJ จากชีตรายเดือนที่เลือก — SUPER_ADMIN เท่านั้น */
function managedTeamMembers_(vjs, teamName) {
  var seen = Object.create(null),
    team = teamTikTokLookupKey_(teamName);
  return (vjs || []).filter(function (vj) {
    if (!vj.active || teamTikTokLookupKey_(vj.team) !== team) return false;
    var key = vj.masterRow
      ? 'row:' + vj.masterRow
      : accessIdentityKey_(vj.tiktokId || vj.monthName || vj.name);
    if (seen[key]) return false;
    seen[key] = true;
    return true;
  });
}
function managedTeamNameValid_(name) {
  return (
    !!name &&
    name !== '-' &&
    !isHeaderOrReserved_(name) &&
    !isTotalRow_(name) &&
    !isTeamDataHeaderRow_([name, ''], 0)
  );
}
function getTeamManagementData(targetSheetName, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getTeamManagementDataImpl_(targetSheetName, sessionToken);
  });
}
function getTeamManagementDataImpl_(targetSheetName, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var ss = openAppSpreadsheet_();
    var monthlySheet = getTargetSheet_(targetSheetName);
    if (!monthlySheet)
      return { success: false, message: 'ไม่พบชีตรายเดือนที่เลือก กรุณาเลือกเดือนใหม่' };
    var monthlyLastRow = monthlySheet.getLastRow();
    var monthlyData =
      monthlyLastRow > 0
        ? monthlySheet
            .getRange(1, 1, monthlyLastRow, Math.max(monthlySheet.getLastColumn(), 5))
            .getDisplayValues()
        : [];
    var cols = detectTeamAndVJColumns_(monthlyData);
    var master = ss.getSheetByName('vj mc all');
    var masterRows =
      master && master.getLastRow() >= 2
        ? master.getRange(2, 2, master.getLastRow() - 1, 12).getDisplayValues()
        : [];
    var masterByName = {};
    masterRows.forEach(function (row, index) {
      var name = (row[0] || '').toString().trim();
      if (!name || masterByName[name.toLowerCase()]) return;
      var status = (row[11] || '').toString().trim();
      var inactive =
        /ลาออก|ออกงาน|สิ้นสุด|ไม่ทำงาน|inactive|resign|terminated|retired|offboard|^(false|no|n|0)$/i.test(
          status
        );
      masterByName[name.toLowerCase()] = {
        row: index + 2,
        name: name,
        team: (row[1] || '').toString().trim(),
        tiktokId: (row[6] || '').toString().trim(),
        active: !inactive
      };
    });
    var statusMap = getTeamStatusMap_(ss);
    var vjs = [];
    var monthlyTeams = {};
    var teamCursor = '';
    monthlyData.forEach(function (row, index) {
      var rowTeam = (row[cols.teamCol] || '').toString().trim();
      var name = (row[cols.vjCol] || '').toString().trim();
      if (isTeamDataHeaderRow_([rowTeam, ''], 0)) teamCursor = '';
      else if (managedTeamNameValid_(rowTeam)) teamCursor = rowTeam;
      if (managedTeamNameValid_(teamCursor)) {
        var teamKey = teamCursor.toLowerCase();
        if (!monthlyTeams[teamKey])
          monthlyTeams[teamKey] = { name: teamCursor, vjCount: 0, activeVJCount: 0 };
      }
      if (isTotalRow_(rowTeam) || isTotalRow_(name) || !name || isHeaderOrReserved_(name)) return;
      if (managedTeamNameValid_(teamCursor)) {
        var teamKey = teamCursor.toLowerCase();
        monthlyTeams[teamKey].vjCount++;
        var masterInfo = masterByName[name.toLowerCase()] || null;
        vjs.push({
          row: index + 1,
          masterRow: masterInfo ? masterInfo.row : 0,
          name: masterInfo ? masterInfo.name : name,
          monthName: name,
          team: masterInfo && masterInfo.team ? masterInfo.team : teamCursor,
          monthTeam: teamCursor,
          tiktokId: masterInfo ? masterInfo.tiktokId : '',
          active: masterInfo ? masterInfo.active : true,
          canManage: !!masterInfo
        });
      }
    });
    var teamMap = {};
    var teamData = ss.getSheetByName('Team Data');
    if (teamData && teamData.getLastRow() > 0) {
      var teamRows = teamData
        .getRange(1, 1, teamData.getLastRow(), Math.max(6, teamData.getLastColumn()))
        .getDisplayValues();
      teamRows.forEach(function (row, index) {
        var team = (row[0] || '').toString().trim();
        if (!team || (index === 0 && /^(TEAM|ทีม)$/i.test(team))) return;
        if (!teamMap[team.toLowerCase()])
          teamMap[team.toLowerCase()] = {
            name: team,
            account: (row[1] || '').toString().trim(),
            mc: (row[5] || '').toString().trim()
          };
      });
    }
    var teams = Object.keys(monthlyTeams).map(function (key) {
      var metadata = teamMap[key] || { name: monthlyTeams[key].name, account: '', mc: '' };
      return {
        name: monthlyTeams[key].name,
        account: metadata.account,
        mc: metadata.mc,
        vjCount: monthlyTeams[key].vjCount,
        activeVJCount: managedTeamMembers_(vjs, monthlyTeams[key].name).length,
        status: statusMap[key] === 'DISSOLVED' ? 'DISSOLVED' : 'ACTIVE'
      };
    });
    teams.sort(function (a, b) {
      return a.name.localeCompare(b.name);
    });
    vjs.sort(function (a, b) {
      return a.team.localeCompare(b.team) || a.name.localeCompare(b.name);
    });
    return { success: true, sheetName: monthlySheet.getName(), vjs: vjs, teams: teams };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

function saveVJTeamAssignments(payload, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return saveVJTeamAssignmentsImpl_(payload, sessionToken);
  });
}
function saveVJTeamAssignmentsImpl_(payload, sessionToken) {
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (!Array.isArray(payload) || !payload.length || payload.length > 1000)
      return { success: false, message: 'รายการ VJ ไม่ถูกต้อง' };
    var lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try {
      var ss = openAppSpreadsheet_();
      var master = ss.getSheetByName('vj mc all');
      if (!master) return { success: false, message: 'ไม่พบชีต vj mc all' };
      var lastRow = master.getLastRow();
      if (lastRow < 2) return { success: false, message: 'ไม่พบรายชื่อ VJ ในชีต vj mc all' };
      var masterValues = master
        .getRange(1, 1, lastRow, Math.max(13, master.getLastColumn()))
        .getValues();
      var names = masterValues.slice(1).map(function (row) {
          return [row[1]];
        }),
        teams = masterValues.slice(1).map(function (row) {
          return [row[2]];
        }),
        statuses = masterValues.slice(1).map(function (row) {
          return [row[12]];
        });
      var activeTeams = getCurrentTeamNameSet_(ss);
      var teamStatusMap = getTeamStatusMap_(ss);
      var monthlyMoveSheet = null;
      var monthlyMoveCols = null;
      var monthlyMoveData = null;
      var requestedMoves = payload.filter(function (item) {
        return item.moveMonthly === true;
      });
      if (requestedMoves.length) {
        var requestedMonth = String(requestedMoves[0].monthSheet || '').trim();
        monthlyMoveSheet = getTargetSheet_(requestedMonth);
        if (!requestedMonth || !monthlyMoveSheet) throw Error('ไม่พบชีตรายเดือนที่ต้องการย้าย');
        var monthlyValues = monthlyMoveSheet
          .getRange(
            1,
            1,
            monthlyMoveSheet.getLastRow(),
            Math.max(5, monthlyMoveSheet.getLastColumn())
          )
          .getDisplayValues();
        monthlyMoveCols = detectTeamAndVJColumns_(monthlyValues);
        monthlyMoveData = { values: monthlyValues, sheetName: requestedMonth };
      }
      var seen = {};
      payload.forEach(function (item) {
        var row = Number(item.row);
        var teamChanged = item.teamChanged === true;
        var moveMonthly = item.moveMonthly === true;
        var active = item.active === true;
        if (!Number.isInteger(row) || row < 2 || row > lastRow || seen[row])
          throw new Error('พบเลขแถว VJ ไม่ถูกต้องหรือซ้ำ');
        seen[row] = true;
        if ((names[row - 2][0] || '').toString().trim() !== (item.name || '').toString().trim())
          throw new Error('รายชื่อ VJ เปลี่ยนระหว่างแก้ไข กรุณาโหลดข้อมูลใหม่');
        var team = teamChanged
          ? (item.team || '').toString().trim()
          : (teams[row - 2][0] || '').toString().trim();
        if (
          (teamChanged || moveMonthly) &&
          (!team ||
            !activeTeams[team.toLowerCase()] ||
            teamStatusMap[team.toLowerCase()] === 'DISSOLVED')
        ) {
          throw new Error('กรุณาเลือกทีมปลายทางที่เปิดใช้งาน');
        }
        if (
          active &&
          (!team ||
            ((teamChanged || moveMonthly) && !activeTeams[team.toLowerCase()]) ||
            (!teamChanged && teamStatusMap[team.toLowerCase()] === 'DISSOLVED'))
        ) {
          throw new Error('VJ ที่ยังทำงานต้องเลือกทีมที่เปิดใช้งาน');
        }
        if (!active && !team) team = (teams[row - 2][0] || '').toString().trim();
        teams[row - 2][0] = team;
        statuses[row - 2][0] = active ? 'ACTIVE' : 'ลาออก';
        if (moveMonthly) {
          var monthRow = Number(item.monthRow);
          var monthName = (item.monthSheet || '').toString().trim();
          if (!Number.isInteger(monthRow) || monthRow < 2 || !monthName)
            throw new Error('ข้อมูลแถวในชีตรายเดือนไม่ถูกต้อง กรุณาโหลดข้อมูลใหม่');
          if (
            monthlyMoveSheet.getName().toLowerCase() !== monthName.toLowerCase() ||
            monthRow > monthlyMoveData.values.length ||
            (monthlyMoveData.values[monthRow - 1][monthlyMoveCols.vjCol] || '')
              .toString()
              .trim()
              .toLowerCase() !== (item.monthName || item.name || '').toString().trim().toLowerCase()
          ) {
            throw new Error('รายชื่อในชีตเดือนเปลี่ยนแปลง กรุณาโหลดข้อมูลใหม่ก่อนย้ายทีม');
          }
        }
      });
      // Move the complete VJ row (including the month’s daily values) into the target team block.
      // Validate all requested moves above before changing either sheet.
      var movedMonthlyCount = 0;
      payload.forEach(function (item) {
        if (!item || item.moveMonthly !== true) return;
        moveMonthlyVJRow_(
          monthlyMoveSheet,
          Number(item.monthRow),
          item.name,
          item.team,
          monthlyMoveCols
        );
        movedMonthlyCount++;
      });
      var masterPatches = [];
      payload.forEach(function (item) {
        masterPatches.push(
          { row: Number(item.row), col: 3, value: teams[Number(item.row) - 2][0] },
          { row: Number(item.row), col: 13, value: statuses[Number(item.row) - 2][0] }
        );
      });
      appPatchCells_(master, masterPatches, masterValues);
      logSystemData_(
        'UPDATE_VJ_TEAM_STATUS',
        user.name || user.username,
        'vj mc all',
        'อัปเดตทีม/สถานะ VJ ' + payload.length + ' รายการ',
        'SUCCESS'
      );
      invalidateRevenueCache_();
      return {
        success: true,
        message: movedMonthlyCount
          ? 'บันทึกแล้ว และย้าย ' +
            movedMonthlyCount +
            ' รายชื่อพร้อมข้อมูลรายวันไปยังทีมใหม่ในชีต ' +
            monthlyMoveSheet.getName()
          : 'บันทึกทีมและสถานะ VJ แล้ว'
      };
    } finally {
      try {
        lock.releaseLock();
      } catch (ignore) {}
    }
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

function findMonthlyTeamBlock_(sheet, teamName, cols) {
  var lastRow = sheet.getLastRow();
  var data = sheet.getRange(1, 1, lastRow, Math.max(5, sheet.getLastColumn())).getDisplayValues();
  var cursor = '';
  var targetKey = teamName.toString().trim().toLowerCase();
  var startRow = 0;
  var totalRow = 0;
  var memberRows = [];
  for (var i = 1; i < data.length; i++) {
    var rowTeam = (data[i][cols.teamCol] || '').toString().trim();
    var name = (data[i][cols.vjCol] || '').toString().trim();
    if (rowTeam && !isHeaderOrReserved_(rowTeam) && !isTotalRow_(rowTeam)) cursor = rowTeam;
    if (cursor.toLowerCase() !== targetKey) continue;
    if (!startRow) startRow = i + 1;
    if (isTotalRow_(name)) {
      totalRow = i + 1;
      break;
    }
    if (!name || (!isHeaderOrReserved_(name) && !isTotalRow_(name)))
      memberRows.push({ row: i + 1, name: name });
  }
  return startRow && totalRow
    ? { startRow: startRow, totalRow: totalRow, memberRows: memberRows }
    : null;
}

function findMonthlyVJRow_(sheet, vjName, cols) {
  return appFindRow_(sheet, cols.vjCol + 1, vjName);
}

/** ย้ายทั้งแถว VJ และยอดรายวันไปยังช่องว่างในบล็อกทีมปลายทางของชีตเดือนที่เปิดอยู่ */
function moveMonthlyVJRow_(sheet, requestedRow, vjName, targetTeam, cols) {
  var sourceRow = findMonthlyVJRow_(sheet, vjName, cols);
  if (!sourceRow) throw new Error('ไม่พบแถวของ VJ ' + vjName + ' ในชีตรายเดือน');
  var lastCol = sheet.getLastColumn();
  var data = sheet.getRange(1, 1, sheet.getLastRow(), Math.max(5, lastCol)).getDisplayValues();
  var cursor = '';
  var sourceTeam = '';
  for (var r = 1; r < sourceRow; r++) {
    var label = (data[r][cols.teamCol] || '').toString().trim();
    if (label && !isHeaderOrReserved_(label) && !isTotalRow_(label)) cursor = label;
  }
  sourceTeam = cursor;
  if (sourceTeam.toLowerCase() === targetTeam.toString().trim().toLowerCase()) return;

  var block = findMonthlyTeamBlock_(sheet, targetTeam, cols);
  if (!block)
    throw new Error(
      'ไม่พบบล็อกแถวทีม ' + targetTeam + ' ในชีตรายเดือน กรุณาเพิ่มทีมหรือโหลดข้อมูลใหม่'
    );
  var targetSlot = block.memberRows.filter(function (entry) {
    return entry.row !== sourceRow && !entry.name;
  })[0];
  if (!targetSlot) {
    var template = block.memberRows.filter(function (entry) {
      return entry.name;
    })[0];
    if (!template) throw new Error('บล็อกทีม ' + targetTeam + ' ไม่มีแถว VJ ตัวอย่างสำหรับขยาย');
    sheet.insertRowsBefore(block.totalRow, 1);
    var newRow = block.totalRow;
    sheet
      .getRange(template.row, 1, 1, lastCol)
      .copyTo(
        sheet.getRange(newRow, 1, 1, lastCol),
        SpreadsheetApp.CopyPasteType.PASTE_FORMAT,
        false
      );
    targetSlot = { row: newRow };
  }

  // Inserting a row can shift the source row; locate it again by the unique VJ name.
  sourceRow = findMonthlyVJRow_(sheet, vjName, cols);
  if (!sourceRow) throw new Error('ไม่พบแถว VJ หลังขยายบล็อกทีม');
  if (sourceRow === targetSlot.row) return;
  var sourceRange = sheet.getRange(sourceRow, 1, 1, lastCol);
  var destination = sheet.getRange(targetSlot.row, 1, 1, lastCol);
  sourceRange.copyTo(destination, { contentsOnly: true });
  sheet.getRange(targetSlot.row, cols.teamCol + 1).setValue(targetTeam);
  sourceRange.clearContent();
  if (sourceTeam) sheet.getRange(sourceRow, cols.teamCol + 1).setValue(sourceTeam);
}

function saveManagedTeamStatus(teamName, status, targetSheetName, sessionToken) {
  if (sessionToken == null) {
    sessionToken = targetSheetName;
    targetSheetName = '';
  }
  return withAppRequest_(sessionToken, function () {
    try {
      return appWithLock_(function () {
        return saveManagedTeamStatusImpl_(teamName, status, sessionToken, targetSheetName);
      });
    } catch (error) {
      return { success: false, message: error.message };
    }
  });
}
function saveManagedTeamStatusImpl_(teamName, status, sessionToken, targetSheetName) {
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    var team = (teamName || '').toString().trim();
    var normalized = (status || '').toString().trim().toUpperCase();
    if (!team || team.length > 150 || ['ACTIVE', 'DISSOLVED'].indexOf(normalized) < 0)
      return { success: false, message: 'ข้อมูลทีมไม่ถูกต้อง' };
    var ss = openAppSpreadsheet_();
    if (normalized === 'DISSOLVED') {
      var management = getTeamManagementDataImpl_(targetSheetName || '', sessionToken);
      if (!management.success) return management;
      if (
        !management.teams.some(function (item) {
          return teamTikTokLookupKey_(item.name) === teamTikTokLookupKey_(team);
        })
      )
        return { success: false, message: 'ไม่พบทีมนี้ในชีตรายเดือนที่เลือก กรุณาโหลดข้อมูลใหม่' };
      var assigned = managedTeamMembers_(management.vjs, team);
      if (assigned.length)
        return {
          success: false,
          errorCode: 'TEAM_HAS_ACTIVE_VJS',
          sheetName: management.sheetName,
          teamName: team,
          message:
            'ยังมี VJ ทำงานอยู่ ' +
            assigned.length +
            ' คน ในชีต ' +
            management.sheetName +
            ' กรุณาย้ายทีมหรือบันทึกสถานะลาออกก่อนยุบทีม',
          blockers: assigned.map(function (vj) {
            return {
              name: vj.monthName || vj.name,
              tiktokId: vj.tiktokId || '',
              team: vj.team,
              canManage: vj.canManage
            };
          })
        };
    }
    upsertTeamStatus_(ss, team, normalized, user.name || user.username);
    logSystemData_(
      'UPDATE_TEAM_STATUS',
      user.name || user.username,
      'Team_Status',
      'เปลี่ยนทีม ' +
        team +
        ' เป็น ' +
        normalized +
        (targetSheetName ? ' · ตรวจ VJ จาก ' + targetSheetName : ''),
      'SUCCESS'
    );
    invalidateRevenueCache_();
    return {
      success: true,
      message: normalized === 'DISSOLVED' ? 'บันทึกสถานะยุบทีมแล้ว' : 'เปิดใช้งานทีมแล้ว'
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

function addManagedTeam(payload, sessionToken) {
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    var team = ((payload && payload.team) || '').toString().trim();
    var account = ((payload && payload.account) || '').toString().trim();
    var mc = ((payload && payload.mc) || '').toString().trim();
    if (!team || team.length > 150 || !account || account.length > 100 || mc.length > 100)
      return { success: false, message: 'กรุณากรอกชื่อทีมและ Live Account ให้ถูกต้อง' };
    var ss = openAppSpreadsheet_();
    var targetSheetName = (payload.monthSheet || '').toString().trim();
    var monthSheet = targetSheetName
      ? getTargetSheet_(targetSheetName)
      : ensureCurrentMonthlySheet_(ss);
    if (!monthSheet) throw new Error('ไม่พบชีตรายเดือนสำหรับสร้างแถวทีม');
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(10000))
      return { success: false, message: 'ระบบกำลังบันทึกข้อมูลอื่น กรุณาลองอีกครั้ง' };
    var block;
    try {
      // Re-read under the lock so two simultaneous requests cannot create the
      // same team or append conflicting monthly blocks.
      var sheet = ss.getSheetByName('Team Data');
      if (!sheet) {
        sheet = ss.insertSheet('Team Data');
        sheet.getRange(1, 1, 1, 6).setValues([['Team', 'Live Account', '', '', '', 'MC']]);
      }
      var teamLastRow = sheet.getLastRow();
      var teamRows = teamLastRow
        ? sheet.getRange(1, 1, teamLastRow, 1).getDisplayValues()
        : [];
      var alreadyExists = teamRows.some(function (row, index) {
        return (
          !(index === 0 && /^(TEAM|ทีม)$/i.test((row[0] || '').toString().trim())) &&
          (row[0] || '').toString().trim().toLowerCase() === team.toLowerCase()
        );
      });
      if (alreadyExists)
        return {
          success: false,
          message: 'ทีมนี้มีอยู่ใน Team Data แล้ว หากต้องการเพิ่มบัญชีอีกบัญชีให้เพิ่มแถว Team Data'
        };

      block = appendMonthlyTeamBlock_(monthSheet, team);
      var rowWidth = Math.max(6, sheet.getLastColumn());
      var row = Array(rowWidth).fill('');
      row[0] = team;
      row[1] = account;
      row[5] = mc;
      sheet.getRange(Math.max(1, teamLastRow) + (teamLastRow ? 1 : 0), 1, 1, rowWidth).setValues([row]);
      upsertTeamStatus_(ss, team, 'ACTIVE', user.name || user.username);
    } finally {
      lock.releaseLock();
    }
    logSystemData_(
      'CREATE_TEAM',
      user.name || user.username,
      monthSheet.getName(),
      'เพิ่มทีม ' +
        team +
        ' / Live Account ' +
        account +
        ' และสร้างบล็อกแถวทีม (' +
        block.rows +
        ' แถว)',
      'SUCCESS'
    );
    invalidateRevenueCache_();
    return {
      success: true,
      message: 'เพิ่มทีมและสร้างแถวในชีต ' + monthSheet.getName() + ' แล้ว',
      sheetName: monthSheet.getName()
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** คัดลอกบล็อกทีมจากชีตเดือนเดียวกัน เพื่อคงรูปแบบ/สูตร แล้วล้างข้อมูลเก่าก่อนตั้งชื่อทีมใหม่ */
function appendMonthlyTeamBlock_(sheet, teamName) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 5) throw new Error('ชีตรายเดือนไม่มีบล็อกทีมตัวอย่างให้คัดลอก');
  var values = appReadGrid_(sheet, lastRow, lastCol);
  var cols = detectTeamAndVJColumns_(values);
  for (var existingRow = 1; existingRow < values.length; existingRow++) {
    var existingTeam = (values[existingRow][cols.teamCol] || '').toString().trim();
    if (existingTeam.toLowerCase() === teamName.toLowerCase())
      throw new Error('ทีมนี้มีแถวอยู่ในชีตรายเดือนแล้ว');
  }
  var start = -1;
  var end = -1;
  for (var r = 1; r < values.length; r++) {
    var team = (values[r][cols.teamCol] || '').toString().trim();
    var name = (values[r][cols.vjCol] || '').toString().trim();
    if (
      team &&
      !isHeaderOrReserved_(team) &&
      !isTotalRow_(team) &&
      name &&
      !isHeaderOrReserved_(name) &&
      !isTotalRow_(name)
    ) {
      start = r;
      break;
    }
  }
  if (start < 0) throw new Error('ไม่พบแถวทีมตัวอย่างในชีตรายเดือน');
  for (var i = start; i < values.length; i++) {
    var cellName = (values[i][cols.vjCol] || '').toString().trim();
    if (isTotalRow_(cellName)) {
      end = i;
      break;
    }
    if (i > start) {
      var nextTeam = (values[i][cols.teamCol] || '').toString().trim();
      if (
        nextTeam &&
        nextTeam.toLowerCase() !==
          (values[start][cols.teamCol] || '').toString().trim().toLowerCase() &&
        !isHeaderOrReserved_(nextTeam)
      )
        break;
    }
  }
  if (end < start) {
    end = start;
    for (var j = start + 1; j < values.length; j++) {
      var followingTeam = (values[j][cols.teamCol] || '').toString().trim();
      if (
        followingTeam &&
        followingTeam.toLowerCase() !==
          (values[start][cols.teamCol] || '').toString().trim().toLowerCase() &&
        !isHeaderOrReserved_(followingTeam)
      )
        break;
      if (j > start && followingTeam) end = j;
    }
  }
  var height = end - start + 1;
  if (height < 1 || height > 250) throw new Error('ขนาดบล็อกทีมตัวอย่างไม่ถูกต้อง');
  var insertAfter = sheet.getLastRow();
  sheet.insertRowsAfter(insertAfter, height);
  var source = sheet.getRange(start + 1, 1, height, lastCol);
  var target = sheet.getRange(insertAfter + 1, 1, height, lastCol);
  source.copyTo(target, SpreadsheetApp.CopyPasteType.PASTE_NORMAL, false);
  sheet
    .getRange(insertAfter + 1, cols.teamCol + 1, height, 1)
    .getMergedRanges()
    .forEach(function (range) {
      range.breakApart();
    });

  var sourceValues = values.slice(start, end + 1);
  var copiedValues = target.getValues();
  var copiedFormulas = target.getFormulas();
  var dailyColumns = {};
  for (var c = Math.max(cols.vjCol + 1, 4); c < lastCol; c++) {
    for (var h = 0; h < Math.min(5, values.length); h++) {
      var day = parseInt((values[h][c] == null ? '' : values[h][c]).toString().trim(), 10);
      if (!isNaN(day) && day >= 1 && day <= 31) {
        dailyColumns[c] = true;
        break;
      }
    }
  }
  // Keep the copied formatting/formulas, but prepare all new team values in
  // memory and write the full block once instead of issuing per-cell patches.
  for (var rr = 0; rr < height; rr++) {
    var srcRow = sourceValues[rr];
    var sourceTeam = (srcRow[cols.teamCol] || '').toString().trim();
    var sourceName = (srcRow[cols.vjCol] || '').toString().trim();
    var hasRosterLabel = sourceName && !isHeaderOrReserved_(sourceName) && !isTotalRow_(sourceName);
    var hasTeamLabel = sourceTeam && !isHeaderOrReserved_(sourceTeam) && !isTotalRow_(sourceTeam);
    if (hasRosterLabel || hasTeamLabel || isTotalRow_(sourceName))
      copiedValues[rr][cols.teamCol] = copiedFormulas[rr][cols.teamCol] || teamName;
    if (sourceName && !isHeaderOrReserved_(sourceName) && !isTotalRow_(sourceName)) {
      copiedValues[rr][cols.vjCol] = copiedFormulas[rr][cols.vjCol] || '';
      // Zero count fields for the empty roster slots; leave formulas intact.
      for (var metaCol = 2; metaCol < cols.vjCol; metaCol++) {
        if (!copiedFormulas[rr][metaCol]) copiedValues[rr][metaCol] = 0;
      }
    }
    Object.keys(dailyColumns).forEach(function (colIndex) {
      var col = Number(colIndex);
      if (!copiedFormulas[rr][col]) copiedValues[rr][col] = '';
    });
  }
  target.setValues(copiedValues);
  return { rows: height, startRow: insertAfter + 1 };
}

/** สร้างชีตเดือนปัจจุบันจากโครงสร้างเดือนล่าสุดเมื่อยังไม่มี โดยไม่แตะข้อมูลย้อนหลัง */
function ensureCurrentMonthlySheet_(spreadsheet) {
  var ss = spreadsheet || openAppSpreadsheet_();
  var now = new Date();
  var timeZone = Session.getScriptTimeZone();
  var monthIndex = Number(Utilities.formatDate(now, timeZone, 'M')) - 1;
  var monthName =
    MONTH_SHEET_NAMES_[monthIndex] + ' ' + Utilities.formatDate(now, timeZone, 'yyyy');
  var existing = ss.getSheetByName(monthName);
  if (existing) return existing;

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    existing = ss.getSheetByName(monthName);
    if (existing) return existing;
    var monthly = getMonthlySheets_(ss);
    if (!monthly.length) return null;

    // Use the latest existing month not later than the current month as the template.
    var currentKey = Number(Utilities.formatDate(now, timeZone, 'yyyy')) * 100 + monthIndex + 1;
    var eligibleTemplates = monthly.filter(function (item) {
      var name = item.getName().toUpperCase();
      var yearMatch = name.match(/20\d{2}/);
      var idx = getMonthIndexFromSheetName_(name);
      return yearMatch && idx >= 0 && Number(yearMatch[0]) * 100 + idx + 1 < currentKey;
    });
    var template = eligibleTemplates.length
      ? eligibleTemplates[eligibleTemplates.length - 1]
      : monthly[0];
    var newSheet = template.copyTo(ss);
    newSheet.setName(monthName);
    var inactiveVJs = getVJInactiveStatusMap_();
    var currentVJTeams = getVJCurrentTeamMap_();
    var activeTeamNames = getCurrentTeamNameSet_(ss);
    Object.keys(currentVJTeams).forEach(function (vjKey) {
      var currentTeam = currentVJTeams[vjKey];
      if (currentTeam && !activeTeamNames[currentTeam.toLowerCase()])
        activeTeamNames[currentTeam.toLowerCase()] = currentTeam;
    });
    var removedCount = 0;
    var movedCount = 0;
    var dissolvedTeamRows = 0;

    // Clear only daily entry cells (including MC cells); preserve headings,
    // formulas, roster, formatting, and all historical month tabs.
    var lastRow = newSheet.getLastRow();
    var lastCol = newSheet.getLastColumn();
    if (lastRow > 1 && lastCol > 4) {
      var values = appReadGrid_(newSheet, lastRow, lastCol);
      var formulas = newSheet.getRange(1, 1, lastRow, lastCol).getFormulas();
      var cols = detectTeamAndVJColumns_(values);
      var canSyncTeams = Object.keys(currentVJTeams).length > 0;
      if (canSyncTeams) {
        // The team column may be vertically merged by old team groups. Unmerge
        // only this column on the new tab so each VJ can receive its current team.
        newSheet
          .getRange(1, cols.teamCol + 1, lastRow, 1)
          .getMergedRanges()
          .forEach(function (range) {
            range.breakApart();
          });
      }
      var inactiveRows = {},
        rosterPatches = [];
      var sourceTeamCursor = '';
      for (var rosterRow = 1; rosterRow < values.length; rosterRow++) {
        var rosterName = (values[rosterRow][cols.vjCol] || '').toString().trim();
        var rowTeamValue = (values[rosterRow][cols.teamCol] || '').toString().trim();
        if (rowTeamValue && !isHeaderOrReserved_(rowTeamValue)) sourceTeamCursor = rowTeamValue;
        var isRosterEntry =
          rosterName && !isHeaderOrReserved_(rosterName) && !isTotalRow_(rosterName);
        if (isRosterEntry && inactiveVJs[rosterName.toLowerCase()] === true) {
          rosterPatches.push({ row: rosterRow + 1, col: cols.vjCol + 1, value: '' });
          rosterPatches.push({ row: rosterRow + 1, col: cols.teamCol + 1, value: '' });
          inactiveRows[rosterRow] = true;
          removedCount++;
          continue;
        }
        if (isRosterEntry && canSyncTeams) {
          var assignedTeam = currentVJTeams[rosterName.toLowerCase()];
          if (assignedTeam) {
            rosterPatches.push({
              row: rosterRow + 1,
              col: cols.teamCol + 1,
              value: activeTeamNames[assignedTeam.toLowerCase()]
            });
            if (sourceTeamCursor && sourceTeamCursor.toLowerCase() !== assignedTeam.toLowerCase())
              movedCount++;
          } else if (sourceTeamCursor && !activeTeamNames[sourceTeamCursor.toLowerCase()]) {
            // No current assignment and the old team is gone: keep it out of
            // the new roster, while leaving all prior monthly tabs untouched.
            rosterPatches.push({ row: rosterRow + 1, col: cols.vjCol + 1, value: '' });
            rosterPatches.push({ row: rosterRow + 1, col: cols.teamCol + 1, value: '' });
            inactiveRows[rosterRow] = true;
            dissolvedTeamRows++;
          }
        } else if (canSyncTeams) {
          var rowTeam = (values[rosterRow][cols.teamCol] || '').toString().trim();
          if (rowTeam && !activeTeamNames[rowTeam.toLowerCase()] && !isHeaderOrReserved_(rowTeam)) {
            rosterPatches.push({ row: rosterRow + 1, col: cols.teamCol + 1, value: '' });
            dissolvedTeamRows++;
          }
        }
      }
      appPatchCells_(newSheet, rosterPatches, values);
      var dayColumns = {};
      for (var c = 4; c < lastCol; c++) {
        for (var h = 0; h < Math.min(5, values.length); h++) {
          var header = values[h][c];
          var day = parseInt((header == null ? '' : header).toString().trim(), 10);
          if (!isNaN(day) && day >= 1 && day <= 31) {
            dayColumns[c + 1] = true;
            break;
          }
        }
      }
      var clearRanges = {};
      Object.keys(dayColumns).forEach(function (colText) {
        var col = Number(colText);
        var addresses = [];
        for (var r = 1; r < values.length; r++) {
          var vj = (values[r][cols.vjCol] || '').toString().trim();
          var isEntryRow = vj && !isHeaderOrReserved_(vj) && !isTotalRow_(vj);
          var isMcRow = /(^|\b)MC(\b|$)|ผู้ปฏิบัติหน้าที่/i.test(vj);
          var isInactiveVj = inactiveRows[r] === true;
          if ((isEntryRow || isMcRow || isInactiveVj) && !formulas[r][col - 1]) {
            addresses.push(appA1_(r + 1, col));
          }
        }
        if (addresses.length) clearRanges[col] = addresses;
      });
      var allClearRanges = [];
      Object.keys(clearRanges).forEach(function (col) {
        allClearRanges = allClearRanges.concat(clearRanges[col]);
      });
      if (allClearRanges.length) newSheet.getRangeList(allClearRanges).clearContent();
    }
    logSystemData_(
      'CREATE_MONTHLY_SHEET',
      'System',
      monthName,
      'สร้างชีตเดือนใหม่จาก ' +
        template.getName() +
        '; ข้าม VJ ที่ลาออก ' +
        removedCount +
        ' คน; ซิงก์ทีมปัจจุบันจาก vj mc all คอลัมน์ C; ย้ายทีม ' +
        movedCount +
        ' คน; ล้างแถวทีมที่ไม่อยู่ใน Team Data ' +
        dissolvedTeamRows +
        ' แถว',
      'SUCCESS'
    );
    invalidateRevenueCache_();
    return newSheet;
  } finally {
    try {
      lock.releaseLock();
    } catch (ignore) {}
  }
}

function getTargetSheet_(targetSheetName) {
  var ss = openAppSpreadsheet_();
  var monthlySheets = getMonthlySheets_(ss);
  if (targetSheetName) {
    var cleanTarget = targetSheetName.toString().trim().toUpperCase();
    for (var i = 0; i < monthlySheets.length; i++) {
      if (monthlySheets[i].getName().trim().toUpperCase() === cleanTarget) return monthlySheets[i];
    }
    return null;
  }
  var date = new Date();
  var currentMonthSheet = ensureCurrentMonthlySheet_(ss);
  if (currentMonthSheet) return currentMonthSheet;
  if (!monthlySheets.length) return null;
  for (var j = 0; j < monthlySheets.length; j++) {
    var sheetDateName = monthlySheets[j].getName().trim();
    if (
      getMonthIndexFromSheetName_(sheetDateName) === date.getMonth() &&
      sheetDateName.indexOf(String(date.getFullYear())) !== -1
    )
      return monthlySheets[j];
  }
  return monthlySheets[monthlySheets.length - 1];
}

function detectTeamAndVJColumns_(data) {
  var teamCol = 0;
  var vjCol = 4;

  var maxRows = Math.min(data.length, 5);
  for (var r = 0; r < maxRows; r++) {
    for (var c = 0; c < Math.min(data[r].length, 10); c++) {
      var val = data[r][c] ? data[r][c].toString().trim().toUpperCase() : '';
      if (val === 'TEAM' || val === 'ทีม') teamCol = c;
      if (val === 'VJ' || val === 'ชื่อ VJ' || val === 'NAME' || val === 'ชื่อ') vjCol = c;
    }
  }
  return { teamCol: teamCol, vjCol: vjCol };
}

/**
 * ค้นหาตำแหน่งแถวบันทึก MC สำหรับทีมที่กำหนด (เจาะจงตำแหน่งแถวด้านบนก่อนแถว Total ของทีมนั้น)
 */
function findMCRowForTeam_(fullData, cols, teamName) {
  var cleanTeam = (teamName || '').toString().trim().toLowerCase();
  var currentTeam = '';

  for (var i = 0; i < fullData.length; i++) {
    var cellTeam = fullData[i][cols.teamCol] ? fullData[i][cols.teamCol].toString().trim() : '';
    var cellVJ = fullData[i][cols.vjCol] ? fullData[i][cols.vjCol].toString().trim() : '';

    if (cellTeam && !isHeaderOrReserved_(cellTeam) && !isTotalRow_(cellTeam)) {
      currentTeam = cellTeam;
    }

    var isThisTeam =
      !cleanTeam ||
      cleanTeam === 'all' ||
      (cellTeam && cellTeam.toLowerCase() === cleanTeam) ||
      (currentTeam && currentTeam.toLowerCase() === cleanTeam);

    if (isThisTeam) {
      if (isTotalRow_(cellVJ) || isTotalRow_(cellTeam)) {
        var totalRowIndex = i + 1;
        if (totalRowIndex > 1) {
          return totalRowIndex - 1;
        }
      }
    }
  }

  for (var i = 0; i < fullData.length; i++) {
    var cellTeam = fullData[i][cols.teamCol] ? fullData[i][cols.teamCol].toString().trim() : '';
    var cellVJ = fullData[i][cols.vjCol] ? fullData[i][cols.vjCol].toString().trim() : '';

    if (cellTeam && !isHeaderOrReserved_(cellTeam) && !isTotalRow_(cellTeam)) {
      currentTeam = cellTeam;
    }

    var isThisTeam =
      !cleanTeam ||
      cleanTeam === 'all' ||
      (cellTeam && cellTeam.toLowerCase() === cleanTeam) ||
      (currentTeam && currentTeam.toLowerCase() === cleanTeam);

    if (isThisTeam) {
      var vjUpper = cellVJ.toUpperCase();
      if (
        vjUpper === 'MC' ||
        vjUpper === 'ชื่อ MC' ||
        vjUpper.indexOf('MC') !== -1 ||
        vjUpper.indexOf('ผู้ปฏิบัติหน้าที่') !== -1
      ) {
        return i + 1;
      }
    }
  }

  return -1;
}

function getDefaultAvatar_(name) {
  var cleanName = encodeURIComponent((name || 'VJ').toString().trim());
  return (
    'https://ui-avatars.com/api/?name=' +
    cleanName +
    '&background=7c3aed&color=ffffff&bold=true&size=256'
  );
}

function fetchTikTokAvatar_(tiktokId, vjName) {
  if (!tiktokId || tiktokId === '-' || tiktokId.toString().trim() === '') {
    return getDefaultAvatar_(vjName);
  }
  var username = tiktokId.toString().replace(/^@/, '').trim();
  if (!username) return getDefaultAvatar_(vjName);
  return 'https://unavatar.io/tiktok/' + encodeURIComponent(username);
}

function getVJProfilesMap_() {
  if (appRequest_ && appRequest_.profiles) return appRequest_.profiles;
  try {
    var data = getVJMasterRows_();
    var map = {};

    for (var i = 0; i < data.length; i++) {
      var row = data[i];
      var valB = row[0] ? row[0].toString().trim() : '';
      var valH = row[6] ? row[6].toString().trim() : '';
      if (!valB && !valH) continue;

      var targetName = valB || valH;
      var tiktokId = valH || valB || '-';
      var profilePic = fetchTikTokAvatar_(tiktokId, targetName);

      var profileObj = {
        nameB: valB,
        nameH: valH,
        tiktokId: tiktokId,
        profilePic: profilePic
      };

      if (
        valB &&
        map[valB.toLowerCase()] &&
        accessIdentityKey_(map[valB.toLowerCase()].tiktokId) !== accessIdentityKey_(tiktokId)
      ) {
        map[valB.toLowerCase()].ambiguous = true;
        profileObj.ambiguous = true;
      }
      if (valB) map[valB.toLowerCase()] = profileObj;
      if (valH) map[valH.toLowerCase()] = profileObj;
    }
    // Features.gs: photos uploaded on the profile page replace the TikTok avatar everywhere.
    if (typeof featuresApplyProfileImages_ === 'function') featuresApplyProfileImages_(map);
    if (appRequest_) appRequest_.profiles = map;
    return map;
  } catch (err) {
    return {};
  }
}

/** Read the VJ master columns B:M once per RPC and share it between profile/status maps. */
function getVJMasterRows_() {
  if (appRequest_ && appRequest_.vjMasterRows) return appRequest_.vjMasterRows;
  var sheet = openAppSpreadsheet_().getSheetByName('vj mc all');
  if (!sheet || sheet.getLastRow() < 2) return [];
  var rows = sheet.getRange(2, 2, sheet.getLastRow() - 1, 12).getDisplayValues();
  if (appRequest_) appRequest_.vjMasterRows = rows;
  return rows;
}

function getInitialData(targetSheetName, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getInitialDataImpl_(targetSheetName, sessionToken);
  });
}
function getInitialDataImpl_(targetSheetName, sessionToken) {
  try {
    var access = mcAccessScope_(requireRole_(sessionToken, 'ADMIN'));
    var ss = openAppSpreadsheet_();
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet)
      return {
        success: false,
        error: 'ไม่พบชีตรายเดือนที่ระบุ กรุณาเลือกชีตเดือนที่มีชื่อเดือนและปี ค.ศ.'
      };
    var lastRow = sheet.getLastRow();
    var allSheets = getMonthlySheets_(ss).map(function (monthSheet) {
      return monthSheet.getName().trim();
    });
    var teamsList = getMonthlyTeamNameList_(sheet).filter(function (team) {
      return mcCanSeeTeam_(access, team);
    });
    var accountData = getLiveAccountDataFromTeamData_(ss);
    var teamAccounts = {};
    var monthAccountMap = {};
    var monthAccountOptions = [];
    teamsList.forEach(function (team) {
      var accounts = getTeamTikTokIds_(accountData, team);
      teamAccounts[team] = accounts;
      monthAccountMap[team.toLowerCase()] = accounts;
      accounts.forEach(function (account) {
        if (monthAccountOptions.indexOf(account) < 0) monthAccountOptions.push(account);
      });
    });

    if (lastRow < 2)
      return {
        success: true,
        sheetName: sheet.getName(),
        allSheets: allSheets,
        teams: teamsList,
        teamAccounts: teamAccounts,
        teamTikTokIdsByTeam: monthAccountMap,
        liveAccountOptions: monthAccountOptions,
        teamTikTokIdOptions: monthAccountOptions,
        teamLogos: scopedTeamMap_(getTeamLogoMap_(ss), access)
      };

    return {
      success: true,
      sheetName: sheet.getName(),
      allSheets: allSheets,
      teams: teamsList,
      teamAccounts: teamAccounts,
      teamTikTokIdsByTeam: monthAccountMap,
      liveAccountOptions: monthAccountOptions,
      teamTikTokIdOptions: monthAccountOptions,
      teamLogos: scopedTeamMap_(getTeamLogoMap_(ss), access)
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function getDateColumnIndex_(sheet, dayNumber) {
  var dayNum = parseInt(dayNumber, 10);
  var maxCols = sheet.getLastColumn();
  var maxRowsScan = Math.min(sheet.getLastRow(), 5);

  if (maxCols >= 5) {
    var topRows = sheet.getRange(1, 1, maxRowsScan, maxCols).getValues();
    for (var r = 0; r < topRows.length; r++) {
      for (var c = 4; c < topRows[r].length; c++) {
        var cellVal = topRows[r][c];
        if (cellVal !== '' && cellVal !== null) {
          var strVal = cellVal.toString().trim();
          if (strVal == dayNum || strVal == ('0' + dayNum).slice(-2)) return c + 1;
        }
      }
    }
  }
  return 6 + dayNum;
}

/** Find a day column in an already-loaded sheet grid to avoid an extra Sheets read. */
function getDateColumnIndexFromData_(data, dayNumber) {
  var dayNum = parseInt(dayNumber, 10);
  var rows = data || [];
  for (var r = 0; r < Math.min(5, rows.length); r++) {
    for (var c = 4; c < (rows[r] || []).length; c++) {
      var value = rows[r][c];
      if (value === '' || value === null || value === undefined) continue;
      var text = String(value).trim();
      if (text == dayNum || text == ('0' + dayNum).slice(-2)) return c + 1;
    }
  }
  return 6 + dayNum;
}

function getTeamDataRows_(ss) {
  if (appRequest_ && appRequest_.teamDataRows) return appRequest_.teamDataRows;
  var sheet = ss.getSheetByName('Team Data');
  var rows =
    sheet && sheet.getLastRow()
      ? sheet.getRange(1, 1, sheet.getLastRow(), 6).getDisplayValues()
      : [];
  if (appRequest_) appRequest_.teamDataRows = rows;
  return rows;
}
function getMCNameFromTeamData_(ss, teamName) {
  var key = teamTikTokLookupKey_(teamName),
    assignment = readMCStudioAssignments_(ss)[key];
  if (assignment) return assignment.mc;
  var names = appRequest_ && appRequest_.mcNames;
  if (!names) {
    names = Object.create(null);
    getTeamDataRows_(ss).forEach(function (row, index) {
      if (!isTeamDataHeaderRow_(row, index)) {
        var k = teamTikTokLookupKey_(row[0]);
        if (k && !names[k]) names[k] = String(row[5] || '').trim();
      }
    });
    if (appRequest_) appRequest_.mcNames = names;
  }
  return names[key] || '';
}

function teamTikTokLookupKey_(value) {
  return (value || '')
    .toString()
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s+/g, ' ');
}

function getTeamTikTokIds_(accountData, teamName) {
  var result = [];
  var target = teamTikTokLookupKey_(teamName);
  if (!target) return result;
  Object.keys(accountData.byTeam || {}).forEach(function (name) {
    if (teamTikTokLookupKey_(name) !== target) return;
    accountData.byTeam[name].forEach(function (id) {
      if (result.indexOf(id) < 0) result.push(id);
    });
  });
  return result;
}

function getLiveAccountDataFromTeamData_(ss) {
  return appCachedRead_('accounts', 'all', 1500, function () {
    return getLiveAccountDataFromTeamDataRaw_(ss);
  });
}
function getLiveAccountDataFromTeamDataRaw_(ss) {
  var byTeam = {};
  var options = [];
  var result = {
    byTeam: byTeam,
    options: options,
    teamTikTokIdsByTeam: byTeam,
    teamTikTokIdOptions: options
  };
  try {
    var rows = getTeamDataRows_(ss);
    if (!rows.length) return result;
    var seenOptions = {};
    rows.forEach(function (row, index) {
      var team = (row[0] || '').toString().trim();
      var account = (row[1] || '').toString().trim();
      if (!team || !account || isTeamDataHeaderRow_(row, index) || isHeaderOrReserved_(team))
        return;
      var key = team.toLowerCase();
      if (!result.byTeam[key]) result.byTeam[key] = [];
      if (result.byTeam[key].indexOf(account) === -1) result.byTeam[key].push(account);
      if (!seenOptions[account.toLowerCase()]) {
        seenOptions[account.toLowerCase()] = true;
        result.options.push(account);
      }
    });
  } catch (err) {}
  return result;
}

/** อ่าน URL โลโก้ทีมจาก Team Data คอลัมน์ C */
function getTeamProfileImages(targetSheetName, sessionToken) {
  try {
    var access = mcAccessScope_(requireRole_(sessionToken, 'OP_READ'));
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) return { success: false, message: 'ไม่พบชีตรายเดือน', images: {} };
    var ss = openAppSpreadsheet_();
    var accounts = getLiveAccountDataFromTeamData_(ss);
    var logos = getTeamLogoMap_(ss);
    var cache = CacheService.getScriptCache();
    var images = {},
      unavailable = [];
    getMonthlyTeamNameList_(sheet)
      .filter(function (team) {
        return mcCanSeeTeam_(access, team);
      })
      .forEach(function (team) {
        var key = teamTikTokLookupKey_(team);
        var logoKey = Object.keys(logos).filter(function (name) {
          return teamTikTokLookupKey_(name) === key;
        })[0];
        var uploaded = typeof featuresTeamLogo_ === 'function' ? featuresTeamLogo_(team) : '';
        if (uploaded) {
          images[key] = uploaded;
          return;
        }
        var ids = getTeamTikTokIds_(accounts, team);
        var id = (ids[0] || '').replace(/^@/, '').trim();
        var url = logoKey
          ? logos[logoKey]
          : id
            ? 'https://unavatar.io/tiktok/' + encodeURIComponent(id)
            : '';
        if (!url || !/^https:\/\//i.test(url)) {
          unavailable.push(team);
          return;
        }
        var cacheKey =
          'team_image_' +
          Utilities.base64EncodeWebSafe(
            Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, url)
          ).substring(0, 40);
        var saved = cache.get(cacheKey);
        if (saved) {
          if (saved !== 'FAILED') images[key] = saved;
          else unavailable.push(team);
          return;
        }
        try {
          var response = UrlFetchApp.fetch(url, {
            muteHttpExceptions: true,
            followRedirects: true
          });
          var blob = response.getBlob();
          var mime = (blob.getContentType() || '').split(';')[0].toLowerCase();
          if (
            response.getResponseCode() !== 200 ||
            ['image/png', 'image/jpeg', 'image/gif', 'image/webp'].indexOf(mime) < 0
          )
            throw new Error('Image unavailable');
          var bytes = blob.getBytes();
          if (bytes.length > 450000) throw new Error('Image too large');
          var data = 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes);
          images[key] = data;
          if (data.length < 90000) cache.put(cacheKey, data, 21600);
        } catch (error) {
          cache.put(cacheKey, 'FAILED', 600);
          unavailable.push(team);
        }
      });
    return { success: true, images: images, unavailable: unavailable };
  } catch (error) {
    return { success: false, message: error.message || String(error), images: {} };
  }
}

function getTeamLogoMap_(ss) {
  return appCachedRead_('logos', 'all', 1500, function () {
    return getTeamLogoMapRaw_(ss);
  });
}
function getTeamLogoMapRaw_(ss) {
  var result = {};
  try {
    var sheet = ss.getSheetByName('Team Data');
    if (!sheet || sheet.getLastRow() < 1) return result;
    sheet
      .getRange(1, 1, sheet.getLastRow(), Math.max(3, sheet.getLastColumn()))
      .getDisplayValues()
      .forEach(function (row, index) {
        var team = (row[0] || '').toString().trim();
        var logo = (row[2] || '').toString().trim();
        if (!team || isTeamDataHeaderRow_(row, index) || isHeaderOrReserved_(team) || !logo) return;
        if (/^https:\/\//i.test(logo) && !result[team.toLowerCase()])
          result[team.toLowerCase()] = logo;
      });
  } catch (err) {}
  return result;
}

/** ADMIN ตั้งหรือเปลี่ยนโลโก้ทีมจากหน้า OP โดยบันทึกลง Team Data คอลัมน์ C */
function saveTeamLogo(teamName, logoUrl, sessionToken) {
  try {
    return appWithLock_(function () {
      return saveTeamLogoImpl_(teamName, logoUrl, sessionToken);
    });
  } catch (error) {
    return { success: false, message: error.message };
  }
}
function saveTeamLogoImpl_(teamName, logoUrl, sessionToken) {
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    var team = (teamName || '').toString().trim();
    var logo = (logoUrl || '').toString().trim();
    if (!team || team.length > 150) return { success: false, message: 'กรุณาเลือกทีมให้ถูกต้อง' };
    if (logo && (!/^https:\/\//i.test(logo) || logo.length > 2000))
      return {
        success: false,
        message: 'URL โลโก้ต้องขึ้นต้นด้วย https:// และยาวไม่เกิน 2,000 ตัวอักษร'
      };
    var ss = openAppSpreadsheet_();
    var validTeams = getCurrentTeamNameSet_(ss);
    if (!validTeams[team.toLowerCase()]) return { success: false, message: 'ไม่พบทีมนี้ในระบบ' };
    var sheet = ss.getSheetByName('Team Data');
    if (!sheet) return { success: false, message: 'ไม่พบชีต Team Data' };
    if (sheet.getMaxColumns() < 3)
      sheet.insertColumnsAfter(sheet.getMaxColumns(), 3 - sheet.getMaxColumns());
    var rows = sheet.getRange(1, 1, sheet.getLastRow(), 3).getValues(),
      patches = [];
    if (!String(rows[0][2] || '').trim()) patches.push({ row: 1, col: 3, value: 'Team Logo' });
    var updated = 0;
    rows.forEach(function (row, index) {
      if (
        String(row[0] || '')
          .trim()
          .toLowerCase() === team.toLowerCase()
      ) {
        patches.push({ row: index + 1, col: 3, value: logo });
        updated++;
      }
    });
    if (updated) {
      appPatchCells_(sheet, patches, rows);
      invalidateRevenueCache_();
    }
    if (!updated) return { success: false, message: 'ไม่พบแถวทีมใน Team Data' };
    logSystemData_(
      'UPDATE_TEAM_LOGO',
      user.name || user.username,
      'Team Data',
      'อัปเดตโลโก้ทีม ' + team,
      'SUCCESS'
    );
    return {
      success: true,
      message: logo ? 'บันทึกโลโก้ทีมแล้ว' : 'ลบโลโก้ทีมแล้ว',
      team: team,
      logoUrl: logo
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** วันล่าสุดที่ VJ มีค่าบันทึกในชีตเดือนนั้น (รวม 0, OFF และ HOLIDAY) */
function getMonthlyVJLastDataDayMap_(data, cols) {
  var dayColumns = [];
  for (var c = 4; c < (data[0] || []).length; c++) {
    for (var h = 0; h < Math.min(5, data.length); h++) {
      var day = parseInt((data[h][c] == null ? '' : data[h][c]).toString().trim(), 10);
      if (!isNaN(day) && day >= 1 && day <= 31) {
        dayColumns.push({ column: c, day: day });
        break;
      }
    }
  }
  var lastDayByVJ = {};
  for (var r = 0; r < data.length; r++) {
    var name = (data[r][cols.vjCol] || '').toString().trim();
    if (!name || isHeaderOrReserved_(name) || isTotalRow_(name)) continue;
    var lastDay = 0;
    dayColumns.forEach(function (item) {
      var value = data[r][item.column];
      if (value !== null && value !== undefined && value.toString().trim() !== '')
        lastDay = Math.max(lastDay, item.day);
    });
    if (lastDayByVJ[name.toLowerCase()] == null || lastDay > lastDayByVJ[name.toLowerCase()]) {
      lastDayByVJ[name.toLowerCase()] = lastDay;
    }
  }
  return lastDayByVJ;
}

function getVJsByTeam(teamName, date, targetSheetName, sessionToken) {
  return readTeamDailyVJs_(teamName, date, targetSheetName, sessionToken, false);
}
function getDailyEntryVJs(teamName, date, targetSheetName, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getDailyEntryVJsImpl_(teamName, date, targetSheetName, sessionToken);
  });
}
function getDailyEntryVJsImpl_(teamName, date, targetSheetName, sessionToken) {
  return readTeamDailyVJs_(teamName, date, targetSheetName, sessionToken, true);
}
function readTeamDailyVJs_(teamName, date, targetSheetName, sessionToken, dailyEntry) {
  try {
    // Daily-entry roster is intentionally available to ADMIN/MC across active teams.
    var entryUser = dailyEntry
      ? requireDailyEntryAdmin_(sessionToken)
      : requireRole_(sessionToken, 'ADMIN');
    if (!dailyEntry) requireMCTeam_(entryUser, teamName);
    var ss = openAppSpreadsheet_();
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) return { success: false, error: 'ไม่พบชีตรายเดือนที่เลือก' };
    if (dailyEntry) {
      teamName = requireDailyEntryTeam_(sheet, teamName);
      requireDailyEntryDay_(sheet, date);
    }
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var detectedMC = getMCNameFromTeamData_(ss, teamName);
    var assignment = readMCStudioAssignments_(ss)[teamTikTokLookupKey_(teamName)];
    var defaultStudio = assignment ? assignment.studio : null;
    var liveAccountData = getLiveAccountDataFromTeamData_(ss);
    var teamLiveAccounts = getTeamTikTokIds_(liveAccountData, teamName);
    if (lastRow < 2)
      return {
        success: true,
        sheetName: sheet.getName(),
        studioOptions: readStudioRegistry_(ss, true).map(function (room) {
          return { id: room.id, name: room.name, enabled: room.enabled, archived: room.archived };
        }),
        defaultStudio: defaultStudio,
        mcName: detectedMC,
        vjs: [],
        liveAccounts: teamLiveAccounts,
        teamTikTokIds: teamLiveAccounts,
        liveAccountOptions: teamLiveAccounts,
        teamTikTokIdOptions: teamLiveAccounts
      };

    var profilesMap = getVJProfilesMap_();
    // Read the monthly grid once, then locate the selected day in memory.
    var requestedDayColumn = date ? 6 + (parseInt(date, 10) || 1) : 7;
    var fullData = sheet.getRange(1, 1, lastRow, Math.max(lastCol, requestedDayColumn)).getValues();
    var dateColIndex = date ? getDateColumnIndexFromData_(fullData, date) : 7;
    var cols = detectTeamAndVJColumns_(fullData);
    var inactiveVJs = getVJInactiveStatusMap_();
    var lastDataDayByVJ = getMonthlyVJLastDataDayMap_(fullData, cols);
    var selectedDay = parseInt(date, 10);
    var hiddenResignedCount = 0;

    var mcScheduleExplicit = false,
      mcScheduleDeleted = false;
    var mcTargetRow = findMCRowForTeam_(fullData, cols, teamName);
    if (mcTargetRow > 0 && mcTargetRow <= lastRow) {
      var savedMCVal = fullData[mcTargetRow - 1][dateColIndex - 1];
      if (
        savedMCVal &&
        savedMCVal.toString().trim() !== '' &&
        !isHeaderOrReserved_(savedMCVal.toString().trim())
      ) {
        mcScheduleExplicit = true;
        mcScheduleDeleted = isNoMCSchedule_(savedMCVal);
        detectedMC = mcScheduleDeleted ? '' : savedMCVal.toString().trim();
      }
    }

    var result = [];
    for (var i = 0; i < lastRow; i++) {
      var rowTeam = fullData[i][cols.teamCol] ? fullData[i][cols.teamCol].toString().trim() : '';
      var vjName = fullData[i][cols.vjCol] ? fullData[i][cols.vjCol].toString().trim() : '';

      if (isTotalRow_(rowTeam) || isTotalRow_(vjName)) continue;
      if (mcTargetRow > 0 && i + 1 === mcTargetRow) continue;

      if (
        (!teamName || teamName === 'ALL' || rowTeam === teamName) &&
        vjName !== '' &&
        !isHeaderOrReserved_(vjName)
      ) {
        // Retain a resigned VJ's historical row through their last recorded
        // day, then remove them from the first day with no further entry.
        // Active VJs with blank cells remain visible so today's form can be filled.
        if (
          inactiveVJs[vjName.toLowerCase()] === true &&
          selectedDay >= 1 &&
          selectedDay <= 31 &&
          selectedDay > (lastDataDayByVJ[vjName.toLowerCase()] || 0)
        ) {
          hiddenResignedCount++;
          continue;
        }
        // TeamMove: VJ moved mid-month uses the old team's row before the move day only.
        if (typeof teamMoveHidden_ === 'function' && teamMoveHidden_(sheet.getName(), rowTeam, vjName, selectedDay)) continue;
        var val = fullData[i][dateColIndex - 1];
        var profile = profilesMap[vjName.toLowerCase()] || {};

        result.push({
          row: i + 1,
          vjName: vjName,
          teamName: rowTeam,
          tiktokId: profile.tiktokId || '-',
          profilePic: profile.profilePic || getDefaultAvatar_(vjName),
          value: val !== null && val !== undefined ? val.toString().trim() : ''
        });
      }
    }
    var exportMeta = null;
    var metadataSheet = ss.getSheetByName('ACEB_Export_Metadata');
    if (metadataSheet && metadataSheet.getLastRow() >= 2) {
      var metadataRows = metadataSheet
        .getRange(2, 1, metadataSheet.getLastRow() - 1, Math.min(11, metadataSheet.getLastColumn()))
        .getValues();
      for (var metaIndex = metadataRows.length - 1; metaIndex >= 0; metaIndex--) {
        var metaRow = metadataRows[metaIndex];
        if (
          (metaRow[0] || '').toString().trim().toLowerCase() ===
            sheet.getName().trim().toLowerCase() &&
          Number(metaRow[1]) === parseInt(date, 10) &&
          (metaRow[2] || '').toString().trim().toLowerCase() ===
            (teamName || '').toString().trim().toLowerCase()
        ) {
          exportMeta = {
            liveStudio: Number(metaRow[3]),
            breakCount: Number(metaRow[4]),
            totalHours: Number(metaRow[5]),
            op: (metaRow[6] || '').toString(),
            mc: (metaRow[7] || '').toString(),
            account: (metaRow[10] || '').toString()
          };
          break;
        }
      }
    }
    return {
      success: true,
      sheetName: sheet.getName(),
      studioOptions: readStudioRegistry_(ss, true).map(function (room) {
        return { id: room.id, name: room.name, enabled: room.enabled, archived: room.archived };
      }),
      defaultStudio: defaultStudio,
      mcName: mcScheduleExplicit
        ? detectedMC
        : exportMeta && exportMeta.mc
          ? exportMeta.mc
          : detectedMC,
      mcScheduleDeleted: mcScheduleDeleted,
      mcScheduleExplicit: mcScheduleExplicit,
      vjs: result,
      hiddenResignedCount: hiddenResignedCount,
      exportMeta: exportMeta,
      liveAccounts: teamLiveAccounts,
      teamTikTokIds: teamLiveAccounts,
      liveAccountOptions: teamLiveAccounts,
      teamTikTokIdOptions: teamLiveAccounts
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function parseDiamondAmount_(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return isFinite(value) && value >= 0 ? value : null;
  var raw = value.toString().trim().replace(/,/g, '');
  var match = raw.match(/^(\d+(?:\.\d+)?)\s*([kK])?$/);
  if (!match) return null;
  var amount = Number(match[1]) * (match[2] ? 1000 : 1);
  return isFinite(amount) ? amount : null;
}

function validateAceBExportMetadata_(payload) {
  var studio = Number(payload.liveStudio);
  var breaks = Number(payload.breakCount);
  var hours = Number(payload.totalHours);
  var account = (payload.accountName || '').toString().trim();
  var opName = (payload.opName || '').toString().trim();
  if (!isFinite(studio) || Math.floor(studio) !== studio || studio < 0 || studio > 9999)
    throw new Error('Live Studio ต้องเป็นหมายเลขห้องที่มีอยู่ในระบบ');
  if (!isFinite(breaks) || Math.floor(breaks) !== breaks || breaks < 0 || breaks > 100)
    throw new Error('จำนวนเบรคต้องเป็นจำนวนเต็มระหว่าง 0–100');
  if (!isFinite(hours) || hours < 0 || hours > 10000)
    throw new Error('ชั่วโมงรวมต้องอยู่ระหว่าง 0–10,000');
  if (!account || account.length > 100 || account.charAt(0) === '=')
    throw new Error('กรุณาระบุ Live Account ไม่เกิน 100 ตัวอักษร');
  if (!opName || opName.length > 100 || opName.charAt(0) === '=')
    throw new Error('กรุณาระบุชื่อ OP ไม่เกิน 100 ตัวอักษร');
}

function upsertAceBExportMetadata_(ss, payload, sessionUser, sheetName) {
  validateAceBExportMetadata_(payload);
  var headers = [
    'Month_Sheet',
    'Day',
    'Team',
    'Live_Studio',
    'Live_Breaks',
    'Total_Hours',
    'OP',
    'MC',
    'Updated_At',
    'Updated_By',
    'Live_Account'
  ];
  var sheet = ss.getSheetByName('ACEB_Export_Metadata');
  if (!sheet) {
    sheet = ss.insertSheet('ACEB_Export_Metadata');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
  }
  var lastRow = sheet.getLastRow();
  var existing = lastRow ? appReadGrid_(sheet, lastRow, headers.length) : [];
  if (!existing.length) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    existing = [headers.slice()];
    lastRow = 1;
  } else if (existing[0][10] !== 'Live_Account') {
    // Migrate the legacy 10-column header in one batch write.
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    existing[0][10] = 'Live_Account';
  }
  var day = parseInt(payload.date, 10);
  var studio = parseInt(payload.liveStudio, 10);
  var breaks = Number(payload.breakCount);
  var hours = Number(payload.totalHours);
  var monthKey = sheetName.toString().trim().toLowerCase();
  var teamKey = (payload.teamName || '').toString().trim().toLowerCase();
  var rowValues = [
    sheetName,
    day,
    payload.teamName || '',
    studio,
    breaks,
    hours,
    (payload.opName || '').toString().trim(),
    payload.mcName || '',
    new Date(),
    sessionUser.username || '',
    (payload.accountName || '').toString().trim()
  ];
  var targetRow = 0;
  if (existing.length >= 2) {
    for (var i = existing.length - 1; i >= 1; i--) {
      if (
        String(existing[i][0] || '')
          .trim()
          .toLowerCase() === monthKey &&
        Number(existing[i][1]) === day &&
        String(existing[i][2] || '')
          .trim()
          .toLowerCase() === teamKey
      ) {
        targetRow = i + 1;
        break;
      }
    }
  }
  if (targetRow) sheet.getRange(targetRow, 1, 1, rowValues.length).setValues([rowValues]);
  else {
    var appendAt = Math.max(lastRow + 1, 2);
    if (appendAt > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), 1);
    sheet.getRange(appendAt, 1, 1, rowValues.length).setValues([rowValues]);
  }
}

function dailyAdjustmentSheet_(ss) {
  var sheet = ss.getSheetByName('Daily_Adjustments');
  if (!sheet) {
    sheet = ss.insertSheet('Daily_Adjustments');
    sheet.getRange(1, 1, 1, 8).setValues([[
      'Month', 'Day', 'Team', 'VJ', 'Split Amount', 'Live Total', 'Updated At', 'MC'
    ]]);
  }
  return sheet;
}
function saveDailyAdjustments_(ss, month, day, team, mcName, vjs) {
  var sheet = dailyAdjustmentSheet_(ss), last = sheet.getLastRow();
  var rows = last > 1 ? sheet.getRange(2, 1, last - 1, 8).getValues() : [];
  var monthKey = String(month || '').trim().toLowerCase();
  var teamKey = String(team || '').trim().toLowerCase();
  var dayKey = Number(day);
  var keep = rows.filter(function (r) {
    return !(String(r[0] || '').trim().toLowerCase() === monthKey && Number(r[1]) === dayKey &&
      String(r[2] || '').trim().toLowerCase() === teamKey);
  });
  var output = keep.slice();
  (vjs || []).forEach(function (item) {
    var amount = Number(item && item.adjustmentAmount || 0);
    if (!item || !item.vjName || !isFinite(amount)) return;
    output.push([month, dayKey, team, item.vjName, amount, Number(item.liveTotal) || 0, new Date(), mcName]);
  });
  if (last > 1) sheet.getRange(2, 1, last - 1, 8).clearContent();
  if (output.length) sheet.getRange(2, 1, output.length, 8).setValues(output);
}
function readDailyAdjustments_(ss, month) {
  var sheet = ss.getSheetByName('Daily_Adjustments'), result = {};
  if (!sheet || sheet.getLastRow() < 2) return result;
  sheet.getRange(2, 1, sheet.getLastRow() - 1, 8).getValues().forEach(function (r) {
    if (String(r[0] || '').trim().toLowerCase() !== String(month || '').trim().toLowerCase()) return;
    var key = String(r[2] || '').trim().toLowerCase() + '|' + Number(r[1]) + '|' + String(r[3] || '').trim().toLowerCase();
    result[key] = { amount: Number(r[4]) || 0, liveTotal: Number(r[5]) || 0 };
  });
  return result;
}

function saveDailyData(payload, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    // Features.gs: the same save sent twice within a few seconds (double tap, flaky network
    // retry) is answered without writing the sheet or notifying chat again.
    var guard = typeof featSaveGuardBegin_ === 'function' ? featSaveGuardBegin_(payload, sessionToken) : null;
    if (guard && guard.response) return guard.response;
    var result;
    try {
      result = saveDailyDataImpl_(payload, sessionToken);
    } finally {
      if (guard) featSaveGuardEnd_(guard, result);
    }
    if (result && result.success && typeof featBumpMonthRev_ === 'function')
      featBumpMonthRev_(payload && (payload.targetSheetName || payload.sheetName));
    return result;
  });
}
function saveDailyDataImpl_(payload, sessionToken) {
  var lock,
    locked = false,
    sessionUser = null;
  payload = payload || {};
  try {
    sessionUser = requireDailyEntryAdmin_(sessionToken);
    requireMCPage_(sessionToken, 'form');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw Error('มีผู้ใช้งานกำลังบันทึก กรุณาลองใหม่');
    locked = true;
    var ss = openAppSpreadsheet_();
    var targetSheetName = payload.targetSheetName || payload.sheetName;
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) return { success: false, message: 'บันทึกได้เฉพาะชีตรายเดือนที่ถูกต้อง' };
    var date = payload.date;
    var vjs = payload.vjs || [];
    var teamName = payload.teamName || '';
    teamName = requireDailyEntryTeam_(sheet, teamName);
    requireDailyEntryDay_(sheet, date);
    // DayLock.gs: a day approved and locked by an executive can't be changed.
    if (typeof dayLockAssertOpen_ === 'function') dayLockAssertOpen_(sheet.getName(), date);
    var mcName = sessionUser.role === 'SUPER_ADMIN' ? payload.mcName || 'MC' : sessionUser.name;
    payload = Object.assign({}, payload, { teamName: teamName, mcName: mcName });
    validateAceBExportMetadata_(payload);
    requireEnabledDailyStudio_(ss, payload, sheet.getName());
    var dateColIndex = getDateColumnIndex_(sheet, date);

    if (!Array.isArray(vjs) || !vjs.length || vjs.length > 1000)
      throw new Error('ไม่พบรายการ VJ ที่ต้องบันทึก');
    var sheetRows = sheet.getLastRow();
    var currentData = sheet
      .getRange(1, 1, Math.max(sheetRows, 1), Math.max(sheet.getLastColumn(), dateColIndex))
      .getValues();
    var currentCols = detectTeamAndVJColumns_(currentData);
    if (sessionUser.role === 'SUPER_ADMIN') {
      var lockCols = detectTeamAndVJColumns_(currentData);
      var lockRow = findMCRowForTeam_(currentData, lockCols, teamName);
      var lockCell = lockRow > 0 ? String((currentData[lockRow - 1] || [])[dateColIndex - 1] || '').trim() : '';
      if (lockCell && !isNoMCSchedule_(lockCell) && !isHeaderOrReserved_(lockCell) && !/^OFF$|^HOLIDAY$|^\d+$/i.test(lockCell)) {
        mcName = lockCell;
        payload = Object.assign({}, payload, { mcName: mcName });
      }
    }
    if (sessionUser.role !== 'SUPER_ADMIN') {
      var assignedMC =
        getSavedDailyMC_(ss, sheet.getName(), teamName, date) ||
        getMCNameFromTeamData_(ss, teamName);
      var scheduleRow = findMCRowForTeam_(currentData, currentCols, teamName);
      var scheduled =
        scheduleRow > 0
          ? String((currentData[scheduleRow - 1] || [])[dateColIndex - 1] || '').trim()
          : '';
      if (isNoMCSchedule_(scheduled)) assignedMC = '';
      else if (
        scheduled &&
        !isHeaderOrReserved_(scheduled) &&
        !/^OFF$|^HOLIDAY$|^\d+$/i.test(scheduled)
      )
        assignedMC = scheduled;
      mcName = assignedMC || sessionUser.name;
      payload = Object.assign({}, payload, { mcName: mcName });
    }
    var inactiveVJs = getVJInactiveStatusMap_();
    var lastDataDayByVJ = getMonthlyVJLastDataDayMap_(currentData, currentCols);
    var selectedDay = parseInt(date, 10);
    var teamCursor = '';
    var effectiveTeamByRow = {};
    for (var scanRow = 0; scanRow < currentData.length; scanRow++) {
      var candidateTeam = (currentData[scanRow][currentCols.teamCol] || '').toString().trim();
      if (candidateTeam && !isHeaderOrReserved_(candidateTeam) && !isTotalRow_(candidateTeam))
        teamCursor = candidateTeam;
      effectiveTeamByRow[scanRow + 1] = teamCursor;
    }
    var checkedRows = {};
    vjs.forEach(function (item) {
      var row = Number(item && item.row);
      if (!Number.isInteger(row) || row < 1 || row > sheetRows || checkedRows[row])
        throw new Error('พบแถว VJ ที่ไม่ถูกต้องหรือซ้ำ กรุณาโหลดรายชื่อใหม่');
      checkedRows[row] = true;
      var savedName = (currentData[row - 1][currentCols.vjCol] || '').toString().trim();
      if (
        !savedName ||
        savedName.toLowerCase() !== (item.vjName || '').toString().trim().toLowerCase() ||
        effectiveTeamByRow[row].toLowerCase() !== teamName.toString().trim().toLowerCase()
      ) {
        throw new Error('รายชื่อหรือทีม VJ เปลี่ยนระหว่างบันทึก กรุณาโหลดข้อมูลใหม่');
      }
      if (
        inactiveVJs[savedName.toLowerCase()] === true &&
        selectedDay >= 1 &&
        selectedDay <= 31 &&
        selectedDay > (lastDataDayByVJ[savedName.toLowerCase()] || 0)
      ) {
        throw new Error(
          'VJ ' +
            savedName +
            ' ลาออกหรือไม่มีข้อมูลหลังยอดล่าสุด จึงไม่สามารถบันทึกตั้งแต่วันที่ ' +
            date +
            ' ได้'
        );
      }
    });

    if (typeof teamMoveHidden_ === 'function')
      vjs.forEach(function (item) {
        var r = Number(item.row);
        if (teamMoveHidden_(sheet.getName(), effectiveTeamByRow[r] || '', (currentData[r - 1][currentCols.vjCol] || '').toString().trim(), selectedDay))
          throw new Error('VJ ' + item.vjName + ' ย้ายทีมแล้วในวันที่เลือก กรุณาโหลดรายชื่อใหม่');
      });
    if (sheet.getMaxColumns() < dateColIndex) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), dateColIndex - sheet.getMaxColumns());
    }

    var totalDiamondInSubmission = 0;
    var updates = [];
    for (var i = 0; i < vjs.length; i++) {
      var item = vjs[i];
      if (item.row && item.row > 0) {
        var valToSave = item.value;
        var num = parseDiamondAmount_(valToSave);
        if (num !== null) {
          if (num < 0 || num > 1e12)
            throw Error('ยอดรายวันต้องอยู่ระหว่าง 0 ถึง 1,000,000,000,000');
          valToSave = num;
          totalDiamondInSubmission += num;
        } else {
          valToSave = String(valToSave == null ? '' : valToSave)
            .trim()
            .toUpperCase();
          if (['', 'OFF', 'HOLIDAY', 'LIVE'].indexOf(valToSave) < 0)
            throw Error('กรอกยอดเป็นตัวเลข หรือ OFF/HOLIDAY/LIVE เท่านั้น');
        }
        updates.push({ row: Number(item.row), value: valToSave });
      }
    }

    var patches = updates.map(function (entry) {
      return { row: entry.row, col: dateColIndex, value: entry.value };
    });
    var mcTargetRow = findMCRowForTeam_(currentData, currentCols, teamName);
    if (mcName && mcName.trim() && mcTargetRow > 0)
      patches.push({ row: mcTargetRow, col: dateColIndex, value: mcName.trim() });
    // Features.gs: record old -> new values and flag unusual amounts (never blocks the save).
    var featAudit =
      typeof featuresPrepareDailyAudit_ === 'function'
        ? featuresPrepareDailyAudit_(sheet, currentData, currentCols, dateColIndex, patches, teamName, date)
        : null;
    appPatchCells_(sheet, patches, currentData);
    saveDailyAdjustments_(ss, sheet.getName(), date, teamName, mcName, vjs);
    if (featAudit) featuresCommitDailyAudit_(ss, featAudit, sessionUser);

    upsertAceBExportMetadata_(ss, payload, sessionUser, sheet.getName());

    logSubmissionRecord_(ss, sheet.getName(), date, teamName, mcName, totalDiamondInSubmission);
    logSystemData_(
      'SAVE_DAILY_DIAMOND',
      sessionUser.name || sessionUser.username,
      sheet.getName(),
      'บันทึกยอดทีม ' +
        teamName +
        ' (วันที่ ' +
        date +
        ') ยอดรวม ' +
        totalDiamondInSubmission.toLocaleString() +
        ' 💎',
      'SUCCESS'
    );

    invalidateRevenueCache_();
    lock.releaseLock();
    locked = false;
    var chatNotice =
      '📊 ACE LIVE Tracking — บันทึกยอดสำเร็จ\n' +
      'ทีม: ' +
      teamName +
      '\nวันที่: ' +
      date +
      ' / ' +
      sheet.getName() +
      '\n' +
      'MC: ' +
      mcName +
      '\nยอดรวม: ' +
      totalDiamondInSubmission.toLocaleString() +
      ' 💎\n' +
      'จำนวน VJ: ' +
      vjs.length;
    var detailLines = vjs.map(function (item) {
      var amount = parseDiamondAmount_(item.value);
      var value = amount !== null ? amount.toLocaleString() + ' 💎' : String(item.value || 'ยังไม่ระบุ').trim();
      return '• ' + String(item.vjName || '-') + ': ' + value;
    });
    try {
      chatNotice += '\n\n🔗 หน้าสรุป: ' + chatSummaryShortUrl_();
    } catch (shortLinkError) {
      chatNotice += '\n\n🔗 หน้าสรุป: ลิงก์สั้นยังไม่พร้อม กรุณาตรวจ TinyURL API token';
      console.warn('Summary short link: ' + (shortLinkError.message || shortLinkError));
    }
    chatNotice += '\n\n📋 รายละเอียดราย VJ\n' + detailLines.slice(0, 80).join('\n');
    if (detailLines.length > 80) chatNotice += '\n… และอีก ' + (detailLines.length - 80) + ' รายการ';
    var chatResult = { configured: false, success: false, summary: 'ช่องทางแชทยังไม่ได้ตั้งค่า' };
    try {
      chatResult = enqueueDailyChat_(ss, chatNotice, sessionUser, sheet.getName());
    } catch (notifyErr) {
      chatResult = {
        configured: true,
        success: false,
        summary:
          'บันทึกยอดแล้ว แต่สร้างคิวแจ้งเตือนไม่สำเร็จ: ' + String(notifyErr.message || notifyErr)
      };
    }
    return {
      success: true,
      message: 'บันทึกยอดลงชีต "' + sheet.getName() + '" เรียบร้อยแล้ว!',
      chatNotification: chatResult,
      submissionId: Utilities.getUuid(),
      revenuePending: true,
      anomalies: featAudit ? featAudit.anomalies : []
    };
  } catch (err) {
    // Log failures only for signed-in users, under their account name (not text sent by the page).
    if (sessionUser) {
      logSystemData_(
        'SAVE_DAILY_DIAMOND',
        sessionUser.name || sessionUser.username,
        targetSheetName || '-',
        'เกิดข้อผิดพลาด: ' + err.toString(),
        'FAILED'
      );
    }
    return { success: false, message: 'เกิดข้อผิดพลาดในการบันทึก: ' + err.toString() };
  } finally {
    if (locked) lock.releaseLock();
  }
}

/** Compute the slower revenue snapshot after the daily sheet write has already returned to the browser. */
function completeDailySaveProcessing(payload, submissionId, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    var lock,
      locked = false;
    try {
      var actor = requireDailyEntryAdmin_(sessionToken);
      payload = payload || {};
      if (!/^[\w-]{20,80}$/.test(String(submissionId || '')))
        throw Error('รหัสงานบันทึกไม่ถูกต้อง');
      var sheet = getTargetSheet_(payload.targetSheetName || payload.sheetName);
      if (!sheet) throw Error('ไม่พบชีตเดือนที่บันทึก');
      var team = requireDailyEntryTeam_(sheet, payload.teamName || '');
      requireDailyEntryDay_(sheet, payload.date);
      var dateCol = getDateColumnIndex_(sheet, payload.date),
        data = sheet
          .getRange(1, 1, Math.max(sheet.getLastRow(), 1), Math.max(sheet.getLastColumn(), dateCol))
          .getValues(),
        cols = detectTeamAndVJColumns_(data),
        cursor = '';
      var rowsByNumber = Object.create(null);
      (payload.vjs || []).forEach(function (item) {
        rowsByNumber[Number(item.row)] = item;
      });
      for (var r = 0; r < data.length; r++) {
        var candidate = String(data[r][cols.teamCol] || '').trim();
        if (candidate && !isHeaderOrReserved_(candidate) && !isTotalRow_(candidate))
          cursor = candidate;
        var item = rowsByNumber[r + 1];
        if (!item) continue;
        if (
          cursor.toLowerCase() !== team.toLowerCase() ||
          String(data[r][cols.vjCol] || '')
            .trim()
            .toLowerCase() !==
            String(item.vjName || '')
              .trim()
              .toLowerCase()
        )
          throw Error('มีการเปลี่ยนรายชื่อหลังบันทึก จึงข้าม snapshot เก่า');
        var saved = String(data[r][dateCol - 1] == null ? '' : data[r][dateCol - 1]).trim(),
          submitted = String(item.value == null ? '' : item.value).trim();
        var savedNumber = parseDiamondAmount_(saved),
          submittedNumber = parseDiamondAmount_(submitted);
        if (savedNumber !== null || submittedNumber !== null) {
          if (savedNumber !== submittedNumber)
            throw Error('มียอดใหม่กว่าการบันทึกนี้ จึงข้าม snapshot เก่า');
        } else if (saved.toUpperCase() !== submitted.toUpperCase())
          throw Error('มีสถานะใหม่กว่าการบันทึกนี้ จึงข้าม snapshot เก่า');
      }
      invalidateRevenueCache_();
      var snapshot = getRevenueDashboard(sheet.getName(), { team: team }, sessionToken);
      if (!snapshot || !snapshot.success)
        throw Error((snapshot && snapshot.error) || 'ยังคำนวณสรุปรายได้ไม่ได้');
      lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) throw Error('กำลังบันทึก snapshot พร้อมกัน กรุณาลองใหม่');
      locked = true;
      recordRevenueDailySnapshot_(
        openAppSpreadsheet_(),
        Object.assign({}, payload, { teamName: team }),
        actor,
        snapshot
      );
      lock.releaseLock();
      locked = false;
      var full = snapshot,
        size = 25;
      return {
        success: true,
        revenueSnapshot: Object.assign({}, full, {
          vjs: (full.vjs || []).slice(0, size).map(revenueSummaryProjection_),
          teams: (full.teams || []).slice(0, size).map(revenueSummaryProjection_),
          pagination: {
            pageSize: size,
            vjCount: (full.vjs || []).length,
            teamCount: (full.teams || []).length,
            vjPages: Math.max(1, Math.ceil((full.vjs || []).length / size)),
            teamPages: Math.max(1, Math.ceil((full.teams || []).length / size)),
            vjPage: 1,
            teamPage: 1
          }
        })
      };
    } catch (error) {
      return {
        success: false,
        revenueLogWarning:
          'บันทึกยอดแล้ว แต่สรุปรายได้เบื้องหลังไม่สำเร็จ: ' + (error.message || String(error))
      };
    } finally {
      if (locked) lock.releaseLock();
    }
  });
}

/** ดึงข้อมูลย้อนหลังของเดือนและทีมที่เลือกสำหรับสร้างไฟล์ ACE-B; จำกัดเฉพาะผู้ใช้ ADMIN ขึ้นไป */
function getAceBMonthlyExportData(targetSheetName, teamName, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getAceBMonthlyExportDataImpl_(targetSheetName, teamName, sessionToken);
  });
}
function getAceBMonthlyExportDataImpl_(targetSheetName, teamName, sessionToken) {
  try {
    var actor = requireRole_(sessionToken, 'ADMIN');
    requireMCPage_(sessionToken, 'downloads');
    var scope = requireMCTeam_(actor, teamName);
    var ss = openAppSpreadsheet_();
    var source = getTargetSheet_(targetSheetName);
    var selectedTeam = (teamName || '').toString().trim();
    if (!source || !selectedTeam || selectedTeam.length > 150)
      return { success: false, message: 'กรุณาเลือกเดือนและทีมที่ถูกต้อง' };

    // Features.gs: cache per month revision (bumped only when that month is saved or edited),
    // so "download all months" re-reads only the month that changed.
    return (typeof featMonthCachedRead_ === 'function' ? featMonthCachedRead_ : function (ns, month, key, ttl, loader) {
      return appCachedRead_(ns, key, 15, loader);
    })(
      'aceb_export',
      source.getName(),
      JSON.stringify([
        actor.username,
        actor.role,
        scope,
        source.getName(),
        selectedTeam.toLowerCase()
      ]),
      3600,
      function () {
        var lastRow = source.getLastRow();
        var lastCol = source.getLastColumn();
        if (lastRow < 2 || lastCol < 1)
          return { success: false, message: 'ชีตเดือนนี้ยังไม่มีข้อมูลให้ส่งออก' };
        var data = appReadGrid_(source, lastRow, lastCol);
        var cols = detectTeamAndVJColumns_(data);
        var dayCols = {};
        for (var c = 4; c < Math.min(lastCol, 60); c++) {
          for (var r = 0; r < Math.min(5, data.length); r++) {
            var header = data[r][c];
            if (header === null || header === '') continue;
            var parsedDay = parseInt(header.toString().trim(), 10);
            if (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
              dayCols[parsedDay] = c;
              break;
            }
          }
        }

        var vjs = [];
        var teamCursor = '';
        for (var row = 1; row < data.length; row++) {
          var rowTeam = (data[row][cols.teamCol] || '').toString().trim();
          var name = (data[row][cols.vjCol] || '').toString().trim();
          if (rowTeam && !isHeaderOrReserved_(rowTeam) && !isTotalRow_(rowTeam))
            teamCursor = rowTeam;
          if (
            !name ||
            isHeaderOrReserved_(name) ||
            isTotalRow_(name) ||
            teamCursor.toLowerCase() !== selectedTeam.toLowerCase()
          )
            continue;
          var daily = {};
          for (var day = 1; day <= 31; day++) {
            if (dayCols[day] === undefined) {
              daily[day] = '';
              continue;
            }
            var raw = data[row][dayCols[day]];
            var amount = parseDiamondAmount_(raw);
            daily[day] = amount !== null ? amount : raw == null ? '' : raw.toString().trim();
          }
          vjs.push({ name: name, daily: daily });
        }
        if (!vjs.length)
          return { success: false, message: 'ไม่พบรายชื่อ VJ ของทีมนี้ในชีตเดือนที่เลือก' };

        var teamLiveAccounts = getTeamTikTokIds_(getLiveAccountDataFromTeamData_(ss), selectedTeam);
        var metadataIndex = aceBExportMetadataIndex_(ss);
        var metadataByDay =
          metadataIndex[source.getName().trim().toLowerCase() + '|' + selectedTeam.toLowerCase()] ||
          {};

        return {
          success: true,
          sheetName: source.getName().trim(),
          teamName: selectedTeam,
          vjs: vjs,
          metadataByDay: metadataByDay,
          liveAccounts: teamLiveAccounts
        };
      }
    );
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** One metadata read/index per RPC, shared by all requested monthly tabs. */
function aceBExportMetadataIndex_(ss) {
  return appMemo_('aceb_export_metadata', function () {
    var sheet = ss.getSheetByName('ACEB_Export_Metadata'),
      index = Object.create(null);
    if (!sheet || sheet.getLastRow() < 2) return index;
    var rows = appReadGrid_(sheet, sheet.getLastRow(), Math.min(11, sheet.getLastColumn()));
    for (var i = 1; i < rows.length; i++) {
      var row = rows[i],
        day = Number(row[1]);
      if (!Number.isInteger(day) || day < 1 || day > 31) continue;
      var key =
        String(row[0] || '')
          .trim()
          .toLowerCase() +
        '|' +
        String(row[2] || '')
          .trim()
          .toLowerCase();
      if (!index[key]) index[key] = {};
      index[key][day] = {
        liveStudio: row[3] === '' ? '' : Number(row[3]),
        breakCount: row[4] === '' ? '' : Number(row[4]),
        totalHours: row[5] === '' ? '' : Number(row[5]),
        account: String(row[10] || ''),
        op: String(row[6] || ''),
        mc: String(row[7] || '')
      };
    }
    return index;
  });
}

/** ดึงข้อมูลย้อนหลังทุกชีตเดือนของทีมเดียวกันเพื่อสร้างไฟล์หลายแท็บ */
function getAceBAllMonthsExportData(teamName, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getAceBAllMonthsExportDataImpl_(teamName, sessionToken);
  });
}
function getAceBAllMonthsExportDataImpl_(teamName, sessionToken) {
  try {
    requireMCPage_(sessionToken, 'downloads');
    requireMCTeam_(requireRole_(sessionToken, 'ADMIN'), teamName);
    var selectedTeam = (teamName || '').toString().trim();
    if (!selectedTeam || selectedTeam.length > 150)
      return { success: false, message: 'กรุณาเลือกทีมที่ถูกต้อง' };
    var ss = openAppSpreadsheet_();
    var monthlySheets = getMonthlySheets_(ss);
    var months = [];
    for (var i = 0; i < monthlySheets.length; i++) {
      var monthData = getAceBMonthlyExportData(
        monthlySheets[i].getName(),
        selectedTeam,
        sessionToken
      );
      if (monthData.success) months.push(monthData);
      else if (
        (monthData.message || '').indexOf('ไม่พบรายชื่อ VJ') === -1 &&
        (monthData.message || '').indexOf('ชีตเดือนนี้ยังไม่มีข้อมูล') === -1
      )
        return monthData;
    }
    if (!months.length)
      return { success: false, message: 'ไม่พบข้อมูลย้อนหลังของทีมนี้ในชีตรายเดือน' };
    return { success: true, teamName: selectedTeam, months: months };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** รายการงาน OP ย้อนหลังของชีตเดือนที่เลือก */
function getMonthlyOPData(targetSheetName, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getMonthlyOPDataImpl_(targetSheetName, sessionToken);
  });
}
function getMonthlyOPDataImpl_(targetSheetName, sessionToken) {
  try {
    var opActor = requireRole_(sessionToken, 'ADMIN');
    if (opActor.role === 'ADMIN') requireMCPage_(sessionToken, 'op');
    var opContext =
        opActor.role === 'ADMIN'
          ? { scope: mcAccessScope_(opActor) }
          : requireOPPage_(sessionToken, 'op_daily'),
      access = opContext.scope;
    var source = getTargetSheet_(targetSheetName);
    if (!source) return { success: false, message: 'กรุณาเลือกชีตรายเดือนที่ถูกต้อง' };
    var ss = openAppSpreadsheet_();
    var sheet = ss.getSheetByName('ACEB_Export_Metadata');
    var monthTeams = getMonthlyTeamNameList_(source).filter(function (team) {
      return mcCanSeeTeam_(access, team);
    });
    if (!sheet || sheet.getLastRow() < 2)
      return {
        success: true,
        sheetName: source.getName().trim(),
        records: [],
        monthTeams: monthTeams,
        currentTeams: monthTeams,
        teamLogos: scopedTeamMap_(getTeamLogoMap_(ss), access)
      };
    var rows = sheet
      .getRange(2, 1, sheet.getLastRow() - 1, Math.min(11, sheet.getLastColumn()))
      .getValues();
    var records = [];
    rows.forEach(function (row) {
      if ((row[0] || '').toString().trim().toLowerCase() !== source.getName().trim().toLowerCase())
        return;
      if (!mcCanSeeTeam_(access, row[2])) return;
      records.push({
        day: Number(row[1]),
        team: (row[2] || '').toString(),
        liveStudio: row[3] === '' ? '' : Number(row[3]),
        breakCount: row[4] === '' ? '' : Number(row[4]),
        totalHours: row[5] === '' ? '' : Number(row[5]),
        op: (row[6] || '').toString(),
        mc: (row[7] || '').toString(),
        account: (row[10] || '').toString()
      });
    });
    records.sort(function (a, b) {
      return a.day - b.day || a.team.localeCompare(b.team);
    });
    var summary = getSummaryData(source.getName().trim(), sessionToken);
    var teamPerformance = [];
    if (summary && summary.success && Array.isArray(summary.teamsSummary)) {
      teamPerformance = summary.teamsSummary
        .map(function (team) {
          var allowedVJs = (team.vjs || []).filter(function (vj) {
            return mcCanSeeVJ_(access, vj.vjName || vj.name, team.teamName, vj.tiktokId);
          });
          var targetDiamond = allowedVJs.reduce(function (sum, vj) {
            return sum + (Number(vj.targetDiamond) || 0);
          }, 0);
          var actualDiamond = allowedVJs.reduce(function (sum, vj) {
            return sum + (Number(vj.total) || 0);
          }, 0);
          return {
            teamName: (team.teamName || '').toString(),
            vjCount: allowedVJs.length,
            actualDiamond: actualDiamond,
            targetDiamond: targetDiamond,
            remainingDiamond: Math.max(targetDiamond - actualDiamond, 0),
            kpiProgress:
              targetDiamond > 0 ? Math.round((actualDiamond / targetDiamond) * 1000) / 10 : 0,
            vjs: allowedVJs.map(function (vj) {
              return {
                name: (vj.vjName || '').toString(),
                tiktokId: (vj.tiktokId || '').toString(),
                profilePic: (vj.profilePic || '').toString(),
                diamonds: Number(vj.total) || 0,
                activeDays: Number(vj.activeDays) || 0,
                targetDiamond: Number(vj.targetDiamond) || 0,
                kpiProgress: Number(vj.kpiProgress) || 0
              };
            })
          };
        })
        .filter(function (team) {
          return team.teamName;
        });
    }
    return {
      success: true,
      sheetName: source.getName().trim(),
      records: records,
      monthTeams: monthTeams,
      currentTeams: monthTeams,
      teamPerformance: teamPerformance,
      teamLogos: scopedTeamMap_(getTeamLogoMap_(ss), access)
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** สรุปผลงาน OP ย้อนหลังแยกตามชีตรายเดือน พร้อม Diamond และ KPI ของทีมที่ดูแล */
function getOPMonthlyPerformance(opName, sessionToken) {
  try {
    var opContext = requireOPPage_(sessionToken, 'op_monthly'),
      access = opContext.scope;
    var selectedOP = (opName || '').toString().trim();
    if (!selectedOP) return { success: false, message: 'กรุณาระบุชื่อ OP' };
    if (access.op && access.opNames.indexOf(accessIdentityKey_(selectedOP)) < 0)
      throw new Error('ไม่มีสิทธิ์ดูข้อมูล OP คนนี้');
    var ss = openAppSpreadsheet_();
    var metadata = ss.getSheetByName('ACEB_Export_Metadata');
    if (!metadata || metadata.getLastRow() < 2)
      return { success: true, opName: selectedOP, months: [] };

    var monthlySheets = getMonthlySheets_(ss);
    var monthOrder = {};
    monthlySheets.forEach(function (sheet, index) {
      monthOrder[sheet.getName().trim().toLowerCase()] = index;
    });
    var rows = metadata
      .getRange(2, 1, metadata.getLastRow() - 1, Math.min(11, metadata.getLastColumn()))
      .getValues();
    var grouped = {};
    rows.forEach(function (row) {
      if (!mcCanSeeTeam_(access, row[2])) return;
      if ((row[6] || '').toString().trim().toLowerCase() !== selectedOP.toLowerCase()) return;
      var monthName = (row[0] || '').toString().trim();
      if (!monthName || monthOrder[monthName.toLowerCase()] === undefined) return;
      if (!grouped[monthName])
        grouped[monthName] = {
          monthName: monthName,
          hours: 0,
          breaks: 0,
          records: 0,
          dayMap: {},
          teamMap: {}
        };
      var item = grouped[monthName];
      item.hours += Number(row[5]) || 0;
      item.breaks += Number(row[4]) || 0;
      item.records++;
      var day = Number(row[1]);
      if (day >= 1 && day <= 31) item.dayMap[day] = true;
      var team = (row[2] || '').toString().trim();
      if (team) item.teamMap[team.toLowerCase()] = team;
    });

    var months = Object.keys(grouped)
      .map(function (monthName) {
        var item = grouped[monthName];
        var teams = Object.keys(item.teamMap)
          .map(function (key) {
            return item.teamMap[key];
          })
          .sort();
        var summary = getSummaryData(monthName, sessionToken);
        var performanceMap = {};
        if (summary && summary.success && Array.isArray(summary.teamsSummary)) {
          summary.teamsSummary.forEach(function (team) {
            var teamName = (team.teamName || '').toString().trim(),
              allowedVJs = (team.vjs || []).filter(function (vj) {
                return mcCanSeeVJ_(access, vj.vjName || vj.name, teamName, vj.tiktokId);
              });
            var target = allowedVJs.reduce(function (sum, vj) {
              return sum + (Number(vj.targetDiamond) || 0);
            }, 0);
            var actual = allowedVJs.reduce(function (sum, vj) {
              return sum + (Number(vj.total) || 0);
            }, 0);
            performanceMap[teamName.toLowerCase()] = { actual: actual, target: target };
          });
        }
        var actualDiamond = 0;
        var targetDiamond = 0;
        teams.forEach(function (teamName) {
          var performance = performanceMap[teamName.toLowerCase()] || {};
          actualDiamond += Number(performance.actual) || 0;
          targetDiamond += Number(performance.target) || 0;
        });
        return {
          monthName: monthName,
          order: monthOrder[monthName.toLowerCase()],
          hours: Math.round(item.hours * 100) / 100,
          breaks: item.breaks,
          activeDays: Object.keys(item.dayMap).length,
          records: item.records,
          teams: teams,
          actualDiamond: actualDiamond,
          targetDiamond: targetDiamond,
          kpiProgress:
            targetDiamond > 0 ? Math.round((actualDiamond / targetDiamond) * 1000) / 10 : 0
        };
      })
      .sort(function (a, b) {
        return a.order - b.order;
      });

    return { success: true, opName: selectedOP, months: months };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

function getOrCreateOPTeamConfigSheet_(ss) {
  var sheet = ss.getSheetByName('OP_Team_Config');
  if (!sheet) {
    sheet = ss.insertSheet('OP_Team_Config');
    sheet.appendRow(['Team', 'OP_Name', 'Is_Default', 'Active', 'Updated_At', 'Updated_By']);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function readOPTeamSettings_(ss) {
  var sheet = getOrCreateOPTeamConfigSheet_(ss);
  if (sheet.getLastRow() < 2) return [];
  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 6)
    .getValues()
    .map(function (row, index) {
      var updatedAt =
        row[4] instanceof Date && !isNaN(row[4].getTime())
          ? Utilities.formatDate(row[4], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss')
          : (row[4] || '').toString();
      return {
        row: index + 2,
        team: (row[0] || '').toString().trim(),
        name: (row[1] || '').toString().trim(),
        isDefault:
          row[2] === true || /^(true|yes|y|1|default)$/i.test((row[2] || '').toString().trim()),
        active:
          row[3] === '' ||
          row[3] === true ||
          /^(true|yes|y|1|active)$/i.test((row[3] || '').toString().trim()),
        updatedAt: updatedAt,
        updatedBy: (row[5] || '').toString().trim()
      };
    })
    .filter(function (item) {
      return item.team && item.name;
    });
}

/** OP login-to-person and data-access map. Passwords are never read or returned here. */
function getOrCreateOPAccessSheet_(ss) {
  var sheet = ss.getSheetByName('OP_Access_Config');
  if (!sheet) {
    sheet = ss.insertSheet('OP_Access_Config');
    sheet
      .getRange(1, 1, 1, 8)
      .setValues([
        [
          'Username',
          'OP_Name',
          'Teams_JSON',
          'VJ_Keys_JSON',
          'Pages_JSON',
          'Active',
          'Updated_At',
          'Updated_By'
        ]
      ]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}
function readOPAccountAccess_(ss, username) {
  var sheet = ss.getSheetByName('OP_Access_Config');
  if (!sheet || sheet.getLastRow() < 2) return null;
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 8).getValues(),
    key = accessIdentityKey_(username),
    found = null;
  rows.forEach(function (r) {
    if (accessIdentityKey_(r[0]) !== key) return;
    function parse(v) {
      try {
        return JSON.parse(String(v || '[]'));
      } catch (e) {
        return [];
      }
    }
    found = {
      username: String(r[0] || ''),
      opName: String(r[1] || ''),
      teams: parse(r[2]),
      vjKeys: parse(r[3]),
      pages: parse(r[4]),
      active: r[5] === true || /^(true|yes|y|1|active)$/i.test(String(r[5] || ''))
    };
  });
  return found;
}

// Per-account page access for MC (ADMIN). Missing config keeps legacy access.
var MC_PAGE_ACCESS_SHEET_ = 'MC_Access_Config';
function mcPageCatalog_() {
  return [
    { id: 'form', label: 'บันทึกยอด' },
    { id: 'summary', label: 'Dashboard' },
    { id: 'downloads', label: 'ดาวน์โหลดรายงาน' },
    { id: 'kpi', label: 'KPI' },
    { id: 'bonus', label: 'รายได้ TikTok / ค่าคอม และตารางงาน MC' },
    { id: 'op', label: 'สรุปงาน OP' },
    { id: 'revenue', label: 'รายได้ของฉัน / ทีม' },
    { id: 'notificationCenter', label: 'ศูนย์แจ้งเตือน' }
  ];
}
function mcPageAccessSheet_(ss) {
  var sh = ss.getSheetByName(MC_PAGE_ACCESS_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(MC_PAGE_ACCESS_SHEET_);
    sh.getRange(1, 1, 1, 5).setValues([
      ['Username', 'Pages_JSON', 'Active', 'Updated_At', 'Updated_By']
    ]);
    sh.setFrozenRows(1);
  }
  return sh;
}
function mcPageAccessCacheKey_(username) {
  return 'mc_page_access_' + accessIdentityKey_(username);
}
function readMCPageAccess_(ss, username) {
  var cache = CacheService.getScriptCache(),
    key = mcPageAccessCacheKey_(username),
    cached = cache.get(key);
  if (cached) {
    try {
      return JSON.parse(cached);
    } catch (ignore) {}
  }
  var sh = ss.getSheetByName(MC_PAGE_ACCESS_SHEET_),
    result = {
      configured: false,
      active: true,
      pages: mcPageCatalog_().map(function (p) {
        return p.id;
      })
    };
  if (sh && sh.getLastRow() > 1) {
    var rows = sh.getRange(2, 1, sh.getLastRow() - 1, 5).getDisplayValues(),
      who = accessIdentityKey_(username);
    for (var i = rows.length - 1; i >= 0; i--) {
      if (accessIdentityKey_(rows[i][0]) === who) {
        var pages = [];
        try {
          pages = JSON.parse(rows[i][1] || '[]');
        } catch (ignore2) {}
        result = {
          configured: true,
          active: String(rows[i][2]).toUpperCase() !== 'FALSE',
          pages: Array.isArray(pages) ? pages : []
        };
        break;
      }
    }
  }
  try {
    cache.put(key, JSON.stringify(result), 1800);
  } catch (ignore3) {}
  return result;
}
function getMCPageAccessForUser_(username) {
  return readMCPageAccess_(openAppSpreadsheet_(), username);
}
function mcHasPage_(username, page) {
  var access = getMCPageAccessForUser_(username);
  return !access.configured || (access.active && access.pages.indexOf(page) >= 0);
}
function requireMCPage_(sessionToken, page) {
  var actor = requireRole_(sessionToken, 'ADMIN');
  if (actor.role === 'SUPER_ADMIN') return actor;
  if (actor.role !== 'ADMIN' || (actor.customRolePages && actor.customRolePages.indexOf(page) < 0) || !mcHasPage_(actor.username || actor.name, page))
    throw new Error('Access Denied: บัญชี MC ไม่มีสิทธิ์เปิดหน้านี้');
  return actor;
}
function withMCPageRequest_(page, sessionToken, callback) {
  var req = appRequest_;
  if (!req) {
    requireMCPage_(sessionToken, page);
    return callback();
  }
  var depth = Number(req.mcPageDepth || 0);
  if (depth === 0) requireMCPage_(sessionToken, page);
  req.mcPageDepth = depth + 1;
  try {
    return callback();
  } finally {
    req.mcPageDepth = depth;
  }
}
function getMCPageAccessManagementData(sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      requireRole_(sessionToken, 'SUPER_ADMIN');
      var ss = openAppSpreadsheet_(),
        users = ss.getSheetByName('Admin_Users'),
        accounts = [];
      if (users && users.getLastRow() > 1) {
        var values = users.getDataRange().getDisplayValues(),
          headers = values[0].map(function (v) {
            return String(v || '')
              .trim()
              .toLowerCase();
          }),
          find = function (names, fallback) {
            for (var x = 0; x < names.length; x++) {
              var ix = headers.indexOf(names[x]);
              if (ix >= 0) return ix;
            }
            return fallback;
          },
          u = find(['username', 'login id', 'login_id'], 0),
          n = find(['name', 'display name', 'ชื่อ'], 1),
          r = find(['role'], 2);
        values.slice(1).forEach(function (row) {
          if (normalizeRole_(row[r]) === 'ADMIN' && row[u]) {
            var ac = readMCPageAccess_(ss, row[u]);
            accounts.push({
              username: String(row[u]),
              name: String(row[n] || row[u]),
              role: 'ADMIN',
              configured: ac.configured,
              active: ac.active,
              pages: ac.pages
            });
          }
        });
      }
      return { success: true, pages: mcPageCatalog_(), accounts: accounts };
    } catch (error) {
      return { success: false, error: error.message || String(error) };
    }
  });
}
function saveMCPageAccess(payload, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    var lock,
      locked = false;
    try {
      var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
      payload = payload || {};
      var username = String(payload.username || '').trim(),
        active = payload.active !== false,
        allowed = mcPageCatalog_().map(function (p) {
          return p.id;
        });
      if (!username || username.length > 128) throw Error('กรุณาเลือกบัญชี MC');
      var ss = openAppSpreadsheet_(),
        users = ss.getSheetByName('Admin_Users');
      if (!users || users.getLastRow() < 2) throw Error('ไม่พบ Admin_Users');
      var data = users.getDataRange().getDisplayValues(),
        headers = data[0].map(function (v) {
          return String(v || '')
            .trim()
            .toLowerCase();
        }),
        u = headers.indexOf('username');
      if (u < 0) u = 0;
      var r = headers.indexOf('role');
      if (r < 0) r = 2;
      var exists = data.slice(1).some(function (row) {
        return (
          accessIdentityKey_(row[u]) === accessIdentityKey_(username) &&
          normalizeRole_(row[r]) === 'ADMIN'
        );
      });
      if (!exists) throw Error('เลือกได้เฉพาะบัญชี MC ที่มี Role ADMIN');
      var pages = Array.isArray(payload.pages)
        ? payload.pages.map(String).filter(function (p, i, a) {
            return allowed.indexOf(p) >= 0 && a.indexOf(p) === i;
          })
        : [];
      if (active && !pages.length) throw Error('เลือกหน้าเว็บอย่างน้อย 1 หน้า หรือปิดใช้งานบัญชี');
      lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) throw Error('มีผู้ใช้งานกำลังบันทึก กรุณาลองใหม่');
      locked = true;
      var sh = mcPageAccessSheet_(ss),
        last = sh.getLastRow(),
        rows = last > 1 ? sh.getRange(2, 1, last - 1, 5).getDisplayValues() : [],
        row = -1;
      for (var i = 0; i < rows.length; i++)
        if (accessIdentityKey_(rows[i][0]) === accessIdentityKey_(username)) {
          row = i + 2;
          break;
        }
      var record = [
        username,
        JSON.stringify(pages),
        active ? 'TRUE' : 'FALSE',
        new Date(),
        actor.username || actor.name || 'SUPER_ADMIN'
      ];
      if (row > 0) sh.getRange(row, 1, 1, 5).setValues([record]);
      else sh.getRange(sh.getLastRow() + 1, 1, 1, 5).setValues([record]);
      CacheService.getScriptCache().remove(mcPageAccessCacheKey_(username));
      return { success: true, message: 'บันทึกสิทธิ์หน้าเว็บ MC แล้ว' };
    } catch (error) {
      return { success: false, error: error.message || String(error) };
    } finally {
      if (locked) lock.releaseLock();
    }
  });
}

function getOPAccessManagementData(month, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      requireRole_(sessionToken, 'SUPER_ADMIN');
      var ss = openAppSpreadsheet_(),
        summary = getSummaryData(month || '', sessionToken);
      if (!summary || !summary.success)
        throw Error((summary && summary.message) || 'โหลดข้อมูลชีตรายเดือนไม่สำเร็จ');
      var vjs = (summary.allVJsDetailed || [])
        .map(function (v) {
          var name = String(v.vjName || v.name || '').trim(),
            team = String(v.teamName || v.team || '').trim();
          return {
            name: name,
            key: opVJAccessKey_(v.tiktokId, name),
            team: team,
            tiktokId: meaningfulTikTokId_(v.tiktokId),
            profilePic: String(v.profilePic || '')
          };
        })
        .filter(function (v) {
          return v.name && v.key && v.team;
        });
      var teams = (summary.teamsSummary || [])
        .map(function (t) {
          return String(t.teamName || '').trim();
        })
        .filter(Boolean);
      if (!teams.length) teams = getMonthlyTeamNameList_(getTargetSheet_(month || ''));
      var legacy = readOPTeamSettings_(ss),
        accounts = [],
        accountDirectory = [],
        users = ss.getSheetByName('Admin_Users'),
        roleCounts = { OP: 0, ADMIN: 0, SUPER_ADMIN: 0, VJ: 0, OTHER: 0 },
        accountSource = { sheetFound: !!users, accountCount: 0, opFlagColumn: '', opFlagCount: 0 };
      if (users) {
        var ensuredColumns = ensureAdminUsersOpFlagColumn_(users);
        accountSource.opFlagColumn =
          users.getRange(1, ensuredColumns.isOp).getDisplayValue() || 'Is_OP';
      }
      if (users && users.getLastRow() > 1) {
        var columns = ensureAdminUsersOpFlagColumn_(users),
          width = Math.max(
            columns.username,
            columns.name,
            columns.role,
            columns.isOp,
            users.getLastColumn()
          );
        accountSource.opFlagColumn = users.getRange(1, columns.isOp).getDisplayValue() || 'Is_OP';
        users
          .getRange(2, 1, users.getLastRow() - 1, width)
          .getDisplayValues()
          .forEach(function (r) {
            var username = String(r[columns.username - 1] || '').trim(),
              rawRole = String(r[columns.role - 1] || '').trim(),
              role = normalizeRole_(rawRole),
              name = String(r[columns.name - 1] || '').trim(),
              isOpFlag = isOPFlagEnabled_(r[columns.isOp - 1]),
              isOp = role === 'OP' || isOpFlag;
            if (username) {
              roleCounts[role || 'OTHER'] = (roleCounts[role || 'OTHER'] || 0) + 1;
              accountSource.accountCount++;
              if (isOpFlag) accountSource.opFlagCount++;
              accountDirectory.push({
                username: username,
                name: name || username,
                role: role || 'UNASSIGNED',
                roleLabel: rawRole || 'ไม่กำหนด',
                isOp: isOp,
                isOpFlag: isOpFlag
              });
            }
            // Make regular ADMIN logins selectable for OP setup. SUPER_ADMIN and
            // VJ accounts remain excluded; the save action grants the OP flag.
            if (!username || !(isOp || role === 'ADMIN' || role === 'OP')) return;
            name = name || username;
            var config = readOPAccountAccess_(ss, username);
            var legacyMatches = legacy.filter(function (x) {
              return (
                x.active &&
                [username, name].some(function (identity) {
                  return accessIdentityKey_(identity) === accessIdentityKey_(x.name);
                })
              );
            });
            var legacyTeams = legacyMatches.map(function (x) {
              return x.team;
            });
            var allowedTeams = config ? config.teams || [] : legacyTeams;
            var teamMap = Object.create(null);
            allowedTeams.forEach(function (t) {
              teamMap[teamTikTokLookupKey_(t)] = true;
            });
            var allowedKeys = config ? (config.vjKeys || []).map(accessIdentityKey_) : null;
            var vjAccess = vjs.filter(function (v) {
              return (
                !!teamMap[teamTikTokLookupKey_(v.team)] &&
                (!allowedKeys || allowedKeys.indexOf(v.key) >= 0)
              );
            });
            accounts.push({
              username: username,
              name: name,
              isOpFlag: isOpFlag,
              role: role || 'UNASSIGNED',
              configured: !!config,
              opName: config ? config.opName : legacyMatches.length ? legacyMatches[0].name : name,
              teams: allowedTeams,
              vjKeys: config
                ? config.vjKeys
                : vjAccess.map(function (v) {
                    return v.key;
                  }),
              vjAccess: vjAccess,
              pages: config ? config.pages : isOp ? ['op_daily', 'op_monthly'] : [],
              active: config ? config.active : true
            });
          });
      }
      var opNames = [];
      legacy.forEach(function (item) {
        if (item.active && item.name && opNames.indexOf(item.name) < 0) opNames.push(item.name);
      });
      accounts.forEach(function (item) {
        [item.opName, item.name].forEach(function (name) {
          if (name && opNames.indexOf(name) < 0) opNames.push(name);
        });
      });
      return {
        success: true,
        month: month || '',
        accounts: accounts,
        accountDirectory: accountDirectory,
        accountSource: accountSource,
        opNames: opNames,
        teams: teams,
        vjs: vjs,
        roleCounts: roleCounts,
        pages: [
          { id: 'op_daily', label: 'สรุป OP รายวัน' },
          { id: 'op_monthly', label: 'สรุปผลงาน OP รายเดือน' }
        ]
      };
    } catch (e) {
      return { success: false, message: e.message || String(e) };
    }
  });
}
function setAdminUserOPFlag(username, enabled, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    var lock,
      locked = false;
    try {
      var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
      username = String(username || '').trim();
      if (!username) throw Error('ไม่พบ Login ID');
      var ss = openAppSpreadsheet_(),
        sheet = ss.getSheetByName('Admin_Users');
      if (!sheet || sheet.getLastRow() < 2) throw Error('ไม่พบรายการใน Admin_Users');
      var columns = ensureAdminUsersOpFlagColumn_(sheet),
        width = Math.max(columns.username, columns.isOp, sheet.getLastColumn()),
        rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getDisplayValues(),
        rowIndex = -1;
      for (var i = 0; i < rows.length; i++) {
        if (accessIdentityKey_(rows[i][columns.username - 1]) === accessIdentityKey_(username)) {
          rowIndex = i + 2;
          break;
        }
      }
      if (rowIndex < 0) throw Error('ไม่พบบัญชี Login ID ใน Admin_Users');
      lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) throw Error('กำลังบันทึกสถานะบัญชี กรุณาลองใหม่');
      locked = true;
      sheet.getRange(rowIndex, columns.isOp).setValue(enabled === true);
      invalidateRevenueCache_();
      logSystemData_(
        enabled === true ? 'SET_OP_FLAG' : 'CLEAR_OP_FLAG',
        actor.name || actor.username,
        'Admin_Users',
        'กำหนด Is_OP ของ ' + username + ' เป็น ' + (enabled === true ? 'TRUE' : 'FALSE'),
        'SUCCESS'
      );
      return {
        success: true,
        message:
          enabled === true ? 'เพิ่มบัญชีในรายการเลือก OP แล้ว' : 'นำบัญชีออกจากรายการเลือก OP แล้ว'
      };
    } catch (e) {
      return { success: false, message: e.message || String(e) };
    } finally {
      if (locked) lock.releaseLock();
    }
  });
}
function saveOPAccountAccess(payload, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    var lock,
      locked = false;
    try {
      var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
      payload = payload || {};
      var username = String(payload.username || '').trim(),
        opName = String(payload.opName || '').trim(),
        teams = Array.isArray(payload.teams) ? payload.teams.map(String) : [],
        vjKeys = Array.isArray(payload.vjKeys) ? payload.vjKeys.map(String) : [],
        pages = Array.isArray(payload.pages) ? payload.pages.map(String) : [],
        active = payload.active !== false;
      if (!username || !opName || username.length > 128 || opName.length > 100)
        throw Error('กรุณาระบุบัญชีและชื่อ OP ให้ครบ');
      var allowedPages = ['op_daily', 'op_monthly'];
      pages = pages.filter(function (p, i) {
        return allowedPages.indexOf(p) >= 0 && pages.indexOf(p) === i;
      });
      if (!pages.length) throw Error('กรุณาเลือกหน้าที่อนุญาตอย่างน้อย 1 หน้า');
      var ss = openAppSpreadsheet_(),
        users = ss.getSheetByName('Admin_Users');
      if (!users || users.getLastRow() < 2) throw Error('ไม่พบ Admin_Users');
      var columns = ensureAdminUsersOpFlagColumn_(users),
        userRows = users
          .getRange(
            2,
            1,
            users.getLastRow() - 1,
            Math.max(
              columns.username,
              columns.name,
              columns.role,
              columns.isOp,
              users.getLastColumn()
            )
          )
          .getDisplayValues(),
        userRow = -1,
        userRole = '';
      for (var ui = 0; ui < userRows.length; ui++) {
        if (
          accessIdentityKey_(userRows[ui][columns.username - 1]) === accessIdentityKey_(username)
        ) {
          userRow = ui + 2;
          userRole = normalizeRole_(userRows[ui][columns.role - 1]);
          break;
        }
      }
      if (userRow < 0) throw Error('ไม่พบบัญชี Login ID ใน Admin_Users');
      if (['ADMIN', 'OP'].indexOf(userRole) < 0)
        throw Error('กำหนดสิทธิ์ OP ได้เฉพาะบัญชี ADMIN หรือ OP');
      var sheetName = String(payload.month || '').trim(),
        source = getTargetSheet_(sheetName);
      if (!source) throw Error('ไม่พบชีตรายเดือนที่เลือก');
      var validTeams = getMonthlyTeamNameList_(source),
        validTeamMap = {};
      validTeams.forEach(function (t) {
        validTeamMap[teamTikTokLookupKey_(t)] = t;
      });
      teams = teams
        .map(function (t) {
          return validTeamMap[teamTikTokLookupKey_(t)];
        })
        .filter(function (t, i, a) {
          return t && a.indexOf(t) === i;
        });
      if (!teams.length) throw Error('กรุณาเลือกทีมที่อนุญาต');
      var teamSet = {};
      teams.forEach(function (t) {
        teamSet[teamTikTokLookupKey_(t)] = true;
      });
      var summary = getSummaryData(sheetName, sessionToken),
        validVJ = {};
      (summary.allVJsDetailed || []).forEach(function (v) {
        var k = opVJAccessKey_(v.tiktokId, v.vjName || v.name),
          team = teamTikTokLookupKey_(v.teamName || v.team || '');
        if (k && teamSet[team]) validVJ[k] = true;
      });
      vjKeys = vjKeys.map(accessIdentityKey_).filter(function (k, i, a) {
        return validVJ[k] && a.indexOf(k) === i;
      });
      if (!vjKeys.length) throw Error('กรุณาเลือก VJ อย่างน้อย 1 คนจากทีมที่อนุญาต');
      lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) throw Error('กำลังบันทึกสิทธิ์พร้อมกัน กรุณาลองใหม่');
      locked = true;
      users.getRange(userRow, columns.isOp).setValue(true);
      var sheet = getOrCreateOPAccessSheet_(ss),
        last = sheet.getLastRow(),
        rows = last > 1 ? sheet.getRange(2, 1, last - 1, 8).getValues() : [],
        idx = -1;
      rows.forEach(function (r, i) {
        if (accessIdentityKey_(r[0]) === accessIdentityKey_(username)) idx = i;
      });
      var record = [
        username,
        opName,
        JSON.stringify(teams),
        JSON.stringify(vjKeys),
        JSON.stringify(pages),
        active,
        new Date(),
        actor.name || actor.username
      ];
      if (idx >= 0) rows[idx] = record;
      else rows.push(record);
      if (sheet.getMaxRows() < rows.length + 1)
        sheet.insertRowsAfter(sheet.getMaxRows(), rows.length + 1 - sheet.getMaxRows());
      sheet.getRange(2, 1, rows.length, 8).setValues(rows);
      invalidateRevenueCache_();
      logSystemData_(
        'UPDATE_OP_ACCESS',
        actor.name || actor.username,
        'OP_Access_Config',
        'กำหนดบัญชี ' +
          username +
          ' เป็น ' +
          opName +
          ' · ' +
          teams.length +
          ' ทีม · ' +
          vjKeys.length +
          ' VJ · ' +
          pages.join(', '),
        'SUCCESS'
      );
      return {
        success: true,
        message: 'บันทึกบัญชีและสิทธิ์ OP แล้ว · เปิดสิทธิ์ใน Admin_Users ให้อัตโนมัติ'
      };
    } catch (e) {
      return { success: false, message: e.message || String(e) };
    } finally {
      if (locked) lock.releaseLock();
    }
  });
}

/** รายชื่อ OP แยกตามทีมสำหรับหน้า OP และหน้าบันทึกยอด */
function getOPTeamSettings(sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getOPTeamSettingsImpl_(sessionToken);
  });
}
function getOPTeamSettingsImpl_(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var ss = openAppSpreadsheet_();
    var teamSet = getCurrentTeamNameSet_(ss);
    var teams = Object.keys(teamSet)
      .map(function (key) {
        return teamSet[key];
      })
      .sort();
    var settings = readOPTeamSettings_(ss);
    return {
      success: true,
      teams: teams,
      settings: settings,
      teamLogos: getTeamLogoMap_(ss),
      teamTikTokIdsByTeam: getLiveAccountDataFromTeamData_(ss).byTeam
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString(), teams: [], settings: [] };
  }
}

/** SUPER_ADMIN เพิ่ม/แก้ชื่อ OP ประจำทีมและกำหนดค่าเริ่มต้นได้ */
function saveOPTeamSetting(payload, sessionToken) {
  try {
    return appWithLock_(function () {
      return saveOPTeamSettingImpl_(payload, sessionToken);
    });
  } catch (error) {
    return { success: false, message: error.message };
  }
}
function saveOPTeamSettingImpl_(payload, sessionToken) {
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    var team = ((payload && payload.team) || '').toString().trim();
    var name = ((payload && payload.name) || '').toString().trim();
    var active = !payload || payload.active !== false;
    var isDefault = !!(payload && payload.isDefault) && active;
    if (
      !team ||
      team.length > 150 ||
      !name ||
      name.length > 100 ||
      team.charAt(0) === '=' ||
      name.charAt(0) === '='
    ) {
      return { success: false, message: 'กรุณากรอกทีมและชื่อ OP ให้ถูกต้อง' };
    }
    var ss = openAppSpreadsheet_();
    var teamSet = getCurrentTeamNameSet_(ss);
    if (!teamSet[team.toLowerCase()])
      return { success: false, message: 'ไม่พบทีมนี้ในข้อมูลทีมที่เปิดใช้งาน' };
    var sheet = getOrCreateOPTeamConfigSheet_(ss);
    var lastRow = sheet.getLastRow();
    var values = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 6).getValues() : [];
    var targetRow = 0;
    values.forEach(function (row, index) {
      var rowTeam = (row[0] || '').toString().trim();
      var rowName = (row[1] || '').toString().trim();
      if (
        rowTeam.toLowerCase() === team.toLowerCase() &&
        rowName.toLowerCase() === name.toLowerCase()
      )
        targetRow = index + 2;
      if (isDefault && rowTeam.toLowerCase() === team.toLowerCase()) row[2] = false;
    });
    var record = [
      teamSet[team.toLowerCase()],
      name,
      isDefault,
      active,
      new Date(),
      user.name || user.username || 'ADMIN'
    ];
    if (targetRow) values[targetRow - 2] = record;
    else values.push(record);
    if (sheet.getMaxRows && sheet.getMaxRows() < values.length + 1)
      sheet.insertRowsAfter(sheet.getMaxRows(), values.length + 1 - sheet.getMaxRows());
    sheet.getRange(2, 1, values.length, 6).setValues(values);
    invalidateRevenueCache_();
    logSystemData_(
      'UPDATE_OP_TEAM_CONFIG',
      user.name || user.username,
      'OP_Team_Config',
      'ตั้งค่า OP ' +
        name +
        ' สำหรับทีม ' +
        team +
        (isDefault ? ' เป็นค่าเริ่มต้น' : '') +
        (active ? '' : ' (ปิดใช้งาน)'),
      'SUCCESS'
    );
    return { success: true, message: 'บันทึกชื่อ OP ของทีม ' + team + ' แล้ว' };
  } catch (err) {
    return { success: false, message: err.message || err.toString() };
  }
}

/** ชื่อ OP ของทีมที่ตั้งค่าไว้ ตามด้วยชื่อที่ใช้บ่อยของทีมนั้น */
function getOPNameSuggestions(teamName, sessionToken) {
  return readOPNameSuggestions_(teamName, sessionToken, false);
}
function getDailyEntryOPSuggestions(teamName, targetSheetName, sessionToken) {
  try {
    requireDailyEntryAdmin_(sessionToken);
    teamName = requireDailyEntryTeam_(getTargetSheet_(targetSheetName), teamName);
    return readOPNameSuggestions_(teamName, sessionToken, true);
  } catch (error) {
    return { success: false, message: error.message || String(error), names: [] };
  }
}
function readOPNameSuggestions_(teamName, sessionToken, dailyEntry) {
  try {
    var user = dailyEntry
      ? requireDailyEntryAdmin_(sessionToken)
      : requireRole_(sessionToken, 'ADMIN');
    if (!dailyEntry) requireMCTeam_(user, teamName);
    var ss = openAppSpreadsheet_();
    var selectedTeam = (teamName || '').toString().trim();
    var configured = readOPTeamSettings_(ss).filter(function (item) {
      return (
        item.active && (!selectedTeam || item.team.toLowerCase() === selectedTeam.toLowerCase())
      );
    });
    var sheet = ss.getSheetByName('ACEB_Export_Metadata');
    var counts = {};
    configured.forEach(function (item) {
      counts[item.name] = 0;
    });
    if (sheet && sheet.getLastRow() >= 2)
      sheet
        .getRange(2, 1, sheet.getLastRow() - 1, Math.min(11, sheet.getLastColumn()))
        .getValues()
        .forEach(function (row) {
          if (
            selectedTeam &&
            (row[2] || '').toString().trim().toLowerCase() !== selectedTeam.toLowerCase()
          )
            return;
          var name = (row[6] || '').toString().trim();
          if (name) counts[name] = (counts[name] || 0) + 1;
        });
    var configuredMap = {};
    configured.forEach(function (item) {
      configuredMap[item.name.toLowerCase()] = item;
    });
    var names = Object.keys(counts).map(function (name) {
      var setting = configuredMap[name.toLowerCase()];
      return {
        name: name,
        count: counts[name],
        configured: !!setting,
        isDefault: !!(setting && setting.isDefault)
      };
    });
    names.sort(function (a, b) {
      return (
        Number(b.isDefault) - Number(a.isDefault) ||
        Number(b.configured) - Number(a.configured) ||
        b.count - a.count ||
        a.name.localeCompare(b.name)
      );
    });
    var defaultItem =
      names.filter(function (item) {
        return item.isDefault;
      })[0] ||
      names.filter(function (item) {
        return item.configured;
      })[0] ||
      names[0] ||
      null;
    var defaultSource = defaultItem
      ? defaultItem.isDefault
        ? 'default'
        : defaultItem.configured
          ? 'configured'
          : 'frequent'
      : '';
    return {
      success: true,
      team: selectedTeam,
      names: names.slice(0, 30),
      defaultName: defaultItem ? defaultItem.name : '',
      defaultSource: defaultSource
    };
  } catch (err) {
    return { success: false, message: err.message || err.toString(), names: [], defaultName: '' };
  }
}

/** ส่งข้อความแจ้งผลการบันทึกไป LINE, Telegram และ WeCom group bot ตาม Script Properties */
/** Cache one short URL for the login-protected summary view. */
function chatSummaryShortUrl_() {
  var props = PropertiesService.getScriptProperties(), base = '';
  try { base = ScriptApp.getService().getUrl() || ''; } catch (ignore) {}
  if (!/^https:\/\//i.test(base)) throw new Error('ยังไม่พบ URL ของ Web App ที่ Deploy แล้ว');
  var longUrl = base.split('?')[0] + '?page=summary';
  var savedLong = props.getProperty('CHAT_SUMMARY_SHORT_LONG_URL') || '';
  var savedShort = props.getProperty('CHAT_SUMMARY_SHORT_URL') || '';
  if (savedLong === longUrl && /^https:\/\/tinyurl\.com\//i.test(savedShort)) return savedShort;
  var token = (props.getProperty('TINYURL_API_TOKEN') || '').trim();
  if (!token) throw new Error('ยังไม่ได้ตั้ง TinyURL API token');
  var response = UrlFetchApp.fetch('https://api.tinyurl.com/create', {
    method:'post', contentType:'application/json', muteHttpExceptions:true,
    headers:{ Authorization:'Bearer ' + token, Accept:'application/json' },
    payload:JSON.stringify({ url:longUrl })
  });
  var body = {};
  try { body = JSON.parse(response.getContentText() || '{}'); } catch (ignore) {}
  var shortUrl = String(body && body.data && body.data.tiny_url || '').trim();
  if (response.getResponseCode() < 200 || response.getResponseCode() >= 300 ||
      !/^https:\/\/tinyurl\.com\/[A-Za-z0-9_-]+$/i.test(shortUrl))
    throw new Error('TinyURL API สร้างลิงก์สรุปไม่สำเร็จ');
  props.setProperty('CHAT_SUMMARY_SHORT_LONG_URL', longUrl);
  props.setProperty('CHAT_SUMMARY_SHORT_URL', shortUrl);
  return shortUrl;
}

function sendChatNotification_(message) {
  if (!isChatNotificationEnabled_())
    return { configured: false, success: false, summary: 'ปิดการส่งแจ้งเตือนแชทโดย SUPER_ADMIN' };
  var properties = PropertiesService.getScriptProperties();
  var lineToken =
    properties.getProperty('LINE_ENABLED') === 'false'
      ? ''
      : (properties.getProperty('LINE_CHANNEL_ACCESS_TOKEN') || '').trim();
  var lineRecipients =
    properties.getProperty('LINE_ENABLED') === 'false'
      ? []
      : (properties.getProperty('LINE_TO') || '').split(/[\s,;]+/).filter(Boolean);
  var telegramToken =
    properties.getProperty('TELEGRAM_ENABLED') === 'false'
      ? ''
      : (properties.getProperty('TELEGRAM_BOT_TOKEN') || '').trim();
  var telegramRecipients =
    properties.getProperty('TELEGRAM_ENABLED') === 'false'
      ? []
      : (properties.getProperty('TELEGRAM_CHAT_IDS') || '').split(/[\s,;]+/).filter(Boolean);
  var wecomWebhook =
    properties.getProperty('WECOM_ENABLED') === 'false'
      ? ''
      : (properties.getProperty('WECOM_WEBHOOK_URL') || '').trim();
  if (
    !(lineToken && lineRecipients.length) &&
    !(telegramToken && telegramRecipients.length) &&
    !wecomWebhook
  ) {
    return { configured: false, success: false, summary: 'ช่องทางแชทยังไม่ได้ตั้งค่า' };
  }
  if (properties.getProperty('CHAT_URLFETCH_AUTHORIZED') !== 'true') {
    return {
      configured: true,
      success: false,
      summary:
        'ยังไม่ได้อนุญาต UrlFetchApp ให้เจ้าของ GAS เรียกใช้ฟังก์ชัน authorizeChatUrlFetch_ จาก Apps Script editor ก่อน'
    };
  }
  if (!allowChatNotification_()) {
    return {
      configured: true,
      success: false,
      summary: 'จำกัดการส่งแจ้งเตือนชั่วคราว กรุณาลองใหม่ภายหลัง'
    };
  }
  var attempts = 0;
  var successes = 0;
  var failures = [];

  if (lineToken && lineRecipients.length) {
    lineRecipients.forEach(function (recipient) {
      attempts++;
      try {
        var response = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/push', {
          method: 'post',
          contentType: 'application/json',
          headers: { Authorization: 'Bearer ' + lineToken },
          payload: JSON.stringify({
            to: recipient,
            messages: [{ type: 'text', text: message.substring(0, 4900) }]
          }),
          muteHttpExceptions: true
        });
        var status = response.getResponseCode();
        if (status >= 200 && status < 300) successes++;
        else failures.push('LINE ' + recipient.slice(0, 8) + ': HTTP ' + status);
      } catch (err) {
        failures.push('LINE: ' + err.message);
      }
    });
  }

  if (telegramToken && telegramRecipients.length) {
    telegramRecipients.forEach(function (recipient) {
      attempts++;
      try {
        var response = UrlFetchApp.fetch(
          'https://api.telegram.org/bot' + telegramToken + '/sendMessage',
          {
            method: 'post',
            contentType: 'application/json',
            payload: JSON.stringify({
              chat_id: recipient,
              text: message.substring(0, 4000),
              disable_web_page_preview: true
            }),
            muteHttpExceptions: true
          }
        );
        var status = response.getResponseCode();
        var body = JSON.parse(response.getContentText() || '{}');
        if (status >= 200 && status < 300 && body.ok === true) successes++;
        else
          failures.push(
            'Telegram ' +
              recipient.slice(0, 8) +
              ': HTTP ' +
              status +
              (body.description ? ' (' + String(body.description).substring(0, 120) + ')' : '')
          );
      } catch (err) {
        // Avoid returning UrlFetch exception text because Telegram's bot token is part of the request URL.
        failures.push('Telegram: ไม่สามารถเชื่อมต่อ Bot API ได้');
      }
    });
  }

  if (wecomWebhook) {
    attempts++;
    try {
      // Do not allow a malformed or non-WeCom URL from script properties.
      if (
        !/^https:\/\/qyapi\.weixin\.qq\.com\/cgi-bin\/webhook\/send\?key=[A-Za-z0-9-]+$/.test(
          wecomWebhook
        )
      ) {
        failures.push('WeCom: invalid webhook URL');
      } else {
        var response = UrlFetchApp.fetch(wecomWebhook, {
          method: 'post',
          contentType: 'application/json',
          payload: JSON.stringify({
            msgtype: 'text',
            text: { content: message.substring(0, 500) }
          }),
          muteHttpExceptions: true
        });
        var status = response.getResponseCode();
        var body = JSON.parse(response.getContentText() || '{}');
        if (status >= 200 && status < 300 && body.errcode === 0) successes++;
        else
          failures.push(
            'WeCom: HTTP ' +
              status +
              ', errcode ' +
              (body.errcode == null ? 'unknown' : body.errcode)
          );
      }
    } catch (err) {
      failures.push('WeCom: ไม่สามารถเชื่อมต่อ webhook ได้');
    }
  }

  return {
    configured: attempts > 0,
    success: attempts > 0 && successes === attempts,
    summary:
      attempts === 0
        ? 'ช่องทางแชทยังไม่ได้ตั้งค่า'
        : successes +
          '/' +
          attempts +
          ' ช่องทางส่งสำเร็จ' +
          (failures.length ? ' (' + failures.join('; ') + ')' : '')
  };
}

function allowChatNotification_() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(3000)) return false;
  try {
    var cache = CacheService.getScriptCache();
    var bucket = Math.floor(Date.now() / (5 * 60 * 1000));
    var key = 'chat_notice_rate_' + bucket;
    var count = Number(cache.get(key) || 0);
    if (count >= 10) return false;
    cache.put(key, String(count + 1), 360);
    return true;
  } finally {
    lock.releaseLock();
  }
}

function logSubmissionRecord_(ss, sheetName, dateNum, teamName, mcName, totalDiamonds) {
  try {
    var logSheet = ss.getSheetByName('Submission_Logs');
    if (!logSheet) {
      logSheet = ss.insertSheet('Submission_Logs');
      logSheet.appendRow([
        'Timestamp',
        'Month_Sheet',
        'Day',
        'Team',
        'Submitted_By_MC',
        'Total_Diamonds',
        'Status',
        'Platform'
      ]);
    }
    var nowStr = Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'yyyy-MM-dd HH:mm:ss'
    );
    logSheet.appendRow([
      nowStr,
      sheetText_(sheetName, 200),
      sheetText_(dateNum, 10),
      sheetText_(teamName, 200),
      sheetText_(mcName, 200),
      totalDiamonds,
      'ส่งยอดเรียบร้อย',
      appPlatform_ || '-'
    ]);
  } catch (e) {}
}

function getSummaryData(targetSheetName, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    // หน้าสรุปรวมต้องแสดงประวัติของ roster ในชีตเดือนที่เลือก รวมผู้ลาออกในเดือนนั้น
    return getSummaryDataImpl_(targetSheetName, sessionToken, { includeResigned: true });
  });
}
/** รายงานช่วงเวลา: อนุญาตให้เห็นผู้ลาออกเฉพาะรายงานรายเดือนเต็มเดือน */
function getRevenueReportsData(targetSheetName, period, sessionToken) {
  var reportPeriod = String(period || 'daily').toLowerCase();
  if (['daily', 'weekly', 'monthly'].indexOf(reportPeriod) < 0) reportPeriod = 'daily';
  return withAppRequest_(sessionToken, function () {
    return getSummaryDataImpl_(targetSheetName, sessionToken, {
      includeResigned: reportPeriod === 'monthly'
    });
  });
}
function getSummaryDataImpl_(targetSheetName, sessionToken, options) {
  try {
    options = options || {};
    var access = mcAccessScope_(requireRole_(sessionToken, 'TEAM_READ'));
    requireMCPage_(sessionToken, 'summary');
    var ss = openAppSpreadsheet_();
    var sheet = getTargetSheet_(targetSheetName);

    if (!sheet) return { success: false, error: 'ไม่พบข้อมูลชีตประจำเดือนที่ระบุ' };

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();

    var allSheets = getMonthlySheets_(ss).map(function (monthSheet) {
      return monthSheet.getName().trim();
    });

    if (lastRow < 2) {
      return {
        success: true,
        sheetName: sheet.getName(),
        allSheets: allSheets,
        grandTotal: 0,
        grandTarget: 0,
        teamsSummary: [],
        dailyTotals: {},
        weeklyTotals: {},
        topVJs: [],
        allVJsDetailed: []
      };
    }

    var data = appReadGrid_(sheet, lastRow, lastCol);
    var dailyAdjustments = readDailyAdjustments_(ss, sheet.getName());
    var cols = detectTeamAndVJColumns_(data);
    var profilesMap = getVJProfilesMap_();
    // ใช้สถานะเพื่อประกอบข้อมูลรายเดือน และซ่อนจากช่วงรายวัน/สัปดาห์ตามนโยบายเดิม
    var inactiveMap = getVJInactiveStatusMap_();
    var kpisMap = getKPIDataMap_(sheet.getName());

    var dayCols = {},
      bestHeaderCount = 0;
    for (var headerRow = 0; headerRow < Math.min(5, data.length); headerRow++) {
      var candidate = {};
      for (var column = Math.min(cols.vjCol + 1, 5); column < Math.min(lastCol, 60); column++) {
        var label = String(data[headerRow][column] == null ? '' : data[headerRow][column]).trim();
        if (
          /^\d{1,2}$/.test(label) &&
          Number(label) >= 1 &&
          Number(label) <= 31 &&
          candidate[Number(label)] == null
        )
          candidate[Number(label)] = column;
      }
      if (Object.keys(candidate).length > bestHeaderCount) {
        dayCols = candidate;
        bestHeaderCount = Object.keys(candidate).length;
      }
    }
    if (!bestHeaderCount) throw new Error('ไม่พบหัวตารางวันที่ของชีตรายเดือน');

    var teamsMap = {};
    var dailyTotals = {};
    for (var d = 1; d <= 31; d++) dailyTotals[d] = 0;

    var grandTotal = 0;
    var grandTarget = 0;
    var vjsList = [];

    for (var i = 1; i < lastRow; i++) {
      var teamName = data[i][cols.teamCol] ? data[i][cols.teamCol].toString().trim() : '';
      var vjName = data[i][cols.vjCol] ? data[i][cols.vjCol].toString().trim() : '';

      if (
        access.vj
          ? !revenueOwnVJ_(access, vjName, profilesMap[vjName.toLowerCase()] || {})
          : !mcCanSeeTeam_(access, teamName)
      )
        continue;
      if (!teamName || isHeaderOrReserved_(teamName) || isTotalRow_(teamName)) continue;
      if (!vjName || isHeaderOrReserved_(vjName) || isTotalRow_(vjName)) continue;

      var profile = profilesMap[vjName.toLowerCase()] || {};
      var inactiveName = vjName.trim().toLowerCase();
      var inactiveId = String(profile.tiktokId || '').trim().replace(/^@/, '').toLowerCase();
      var isResigned = inactiveMap[inactiveName] === true || (inactiveId && inactiveMap[inactiveId] === true);
      if (isResigned && !options.includeResigned) continue;

      if (!teamsMap[teamName]) {
        teamsMap[teamName] = { teamName: teamName, totalDiamonds: 0, targetDiamond: 0, vjCount: 0, vjs: [] };
      }

      teamsMap[teamName].vjCount++;
      var vjTotal = 0;
      var activeDays = 0;
      var dailyBreakdown = [];

      for (var day = 1; day <= 31; day++) {
        if (dayCols[day] !== undefined) {
          var rawVal = data[i][dayCols[day]];
          var rawText = rawVal === null || rawVal === undefined ? '' : rawVal.toString().trim();
          var parsedAmount = parseDiamondAmount_(rawText);
          var numVal = parsedAmount == null ? NaN : parsedAmount;
          var normalizedStatus = rawText.toUpperCase();
          var dayStatus = !rawText
            ? 'MISSING'
            : normalizedStatus === 'OFF'
              ? 'OFF'
              : normalizedStatus === 'HOLIDAY'
                ? 'HOLIDAY'
                : normalizedStatus === 'LIVE'
                  ? 'LIVE'
                  : !isNaN(numVal) && numVal > 0
                    ? 'DIAMOND'
                    : !isNaN(numVal)
                      ? 'ZERO'
                      : 'OTHER';
          if (!isNaN(numVal) && numVal > 0) {
            vjTotal += numVal;
            dailyTotals[day] += numVal;
            grandTotal += numVal;
            activeDays++;
          }
          var adjustment = dailyAdjustments[teamName.toLowerCase() + '|' + day + '|' + vjName.toLowerCase()] || { amount: 0, liveTotal: 0 };
          dailyBreakdown.push({
            day: day,
            value: rawText,
            diamonds: !isNaN(numVal) && numVal > 0 ? numVal : 0,
            status: dayStatus,
            adjustment: adjustment.amount,
            liveTotal: adjustment.liveTotal
          });
        } else {
          dailyBreakdown.push({ day: day, value: '', diamonds: 0, status: 'MISSING' });
        }
      }

      teamsMap[teamName].totalDiamonds += vjTotal;

      var targetDiamond = kpisMap[kpiNameKey_(vjName)] || 0;
      grandTarget += targetDiamond;
      teamsMap[teamName].targetDiamond += targetDiamond;

      var vjInfo = {
        vjName: vjName,
        teamName: teamName,
        total: vjTotal,
        activeDays: activeDays,
        dailyBreakdown: dailyBreakdown,
        tiktokId: profile.tiktokId || '-',
        profilePic: profile.profilePic || getDefaultAvatar_(vjName),
        targetDiamond: targetDiamond,
        resigned: !!isResigned,
        kpiProgress:
          targetDiamond > 0 ? Math.min(Math.round((vjTotal / targetDiamond) * 100), 100) : 0
      };

      vjsList.push(vjInfo);
      teamsMap[teamName].vjs.push(vjInfo);
    }

    var teamsSummary = [];
    for (var key in teamsMap) teamsSummary.push(teamsMap[key]);
    teamsSummary.sort(function (a, b) {
      return b.totalDiamonds - a.totalDiamonds;
    });
    vjsList.sort(function (a, b) {
      return b.total - a.total;
    });

    return {
      success: true,
      sheetName: sheet.getName(),
      allSheets: allSheets,
      grandTotal: grandTotal,
      grandTarget: grandTarget,
      teamsSummary: teamsSummary,
      teamLogos: getTeamLogoMap_(ss),
      dailyTotals: dailyTotals,
      topVJs: vjsList.slice(0, 10),
      allVJsDetailed: vjsList
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function deleteKPITarget(row, sessionToken) {
  try {
    return appWithLock_(function () {
      return deleteKPITargetImpl_(row, sessionToken);
    });
  } catch (error) {
    return { success: false, message: error.message };
  }
}
function deleteKPITargetImpl_(row, sessionToken) {
  try {
    var sessionUser = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (sessionUser.role !== 'SUPER_ADMIN') {
      return {
        success: false,
        message: 'สิทธิ์ไม่พอ! เฉพาะ SUPER_ADMIN เท่านั้นที่สามารถลบรายการได้'
      };
    }
    var ss = openAppSpreadsheet_();
    var sheet = ss.getSheetByName('KPI_Targets');
    if (sheet && row > 1 && row <= sheet.getLastRow()) {
      sheet.deleteRow(row);
      logSystemData_(
        'DELETE_KPI',
        sessionUser.name || sessionUser.username,
        'KPI_Targets',
        'ลบรายการ KPI แถวที่ ' + row,
        'SUCCESS'
      );
      invalidateRevenueCache_();
      return { success: true, message: 'ลบรายการ KPI เรียบร้อยแล้ว' };
    }
    return { success: false, message: 'ไม่พบรายการที่ต้องการลบ' };
  } catch (err) {
    return { success: false, message: err.toString() };
  }
}

function kpiNameKey_(value) {
  return accessIdentityKey_(value).replace(/\s+/g, ' ');
}
function kpiMonthKey_(value) {
  return kpiNameKey_(value);
}
function parseKPITarget_(value) {
  var text = String(value == null ? '' : value)
    .normalize('NFKC')
    .trim();
  if (!text || !/^([0-9]+|[0-9]{1,3}(,[0-9]{3})+)(\.0+)?$/.test(text))
    throw Error('เป้าหมาย KPI ต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
  var target = Number(text.replace(/,/g, ''));
  if (!Number.isSafeInteger(target) || target < 0 || target > 1000000000000)
    throw Error('เป้าหมาย KPI ไม่ถูกต้องหรือเกิน 1 ล้านล้าน');
  return target;
}
function kpiStoredTarget_(value) {
  try {
    return parseKPITarget_(value);
  } catch (error) {
    return 0;
  }
}
function getKPIDataMap_(monthName) {
  return appCachedRead_('kpi', monthName || 'ALL', 1500, function () {
    return getKPIDataMapRaw_(monthName);
  });
}
function getKPIDataMapRaw_(monthName) {
  try {
    var ss = openAppSpreadsheet_();
    var sheet = ss.getSheetByName('KPI_Targets');
    if (!sheet) return {};

    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return {};

    var data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
    var map = {};

    for (var i = 0; i < data.length; i++) {
      var vjName = data[i][0] ? data[i][0].toString().trim() : '';
      var target = kpiStoredTarget_(data[i][1]);
      var month = data[i][4] ? data[i][4].toString().trim() : '';

      if (vjName && (!monthName || kpiMonthKey_(month) === kpiMonthKey_(monthName))) {
        map[kpiNameKey_(vjName)] = target;
      }
    }
    return map;
  } catch (e) {
    return {};
  }
}

function getKPIData(monthFilter, teamFilter, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return withMCPageRequest_('kpi', sessionToken, function () {
      return getKPIDataImpl_(monthFilter, teamFilter, sessionToken);
    });
  });
}
function getKPIDataImpl_(monthFilter, teamFilter, sessionToken) {
  try {
    var access = mcAccessScope_(requireRole_(sessionToken, 'ADMIN'));
    requireMCPage_(sessionToken, 'kpi');
    var ss = openAppSpreadsheet_();
    var sheet = ss.getSheetByName('KPI_Targets');
    var lastRow = sheet ? sheet.getLastRow() : 0;
    var profilesMap = getVJProfilesMap_();
    var requestedMonth = (monthFilter || '').toString().trim();
    var activeMonthSheet = requestedMonth ? getTargetSheet_(requestedMonth) : getTargetSheet_();
    if (!activeMonthSheet)
      return { success: false, error: 'กรุณาเลือกชีตรายเดือนที่ถูกต้องสำหรับ KPI' };
    var activeSheetName = activeMonthSheet.getName();
    var summaryData = getSummaryData(activeSheetName, sessionToken);
    if (!summaryData || !summaryData.success)
      return {
        success: false,
        error: (summaryData && summaryData.error) || 'โหลดรายชื่อ VJ ของเดือนนี้ไม่สำเร็จ'
      };
    if (teamFilter && teamFilter !== 'ALL' && !mcCanSeeTeam_(access, teamFilter))
      throw Error('Access Denied: ไม่มีสิทธิ์ดู KPI ทีมนี้');

    var actualMap = {};
    var vjTeamMap = {};

    if (summaryData.success && summaryData.allVJsDetailed) {
      summaryData.allVJsDetailed.forEach(function (v) {
        actualMap[kpiNameKey_(v.vjName)] = v.total;
        vjTeamMap[kpiNameKey_(v.vjName)] = v.teamName;
      });
    }

    var kpis = [],
      targetByName = {};
    if (lastRow >= 2) {
      var data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
      var latestRows = Object.create(null);
      data.forEach(function (row, index) {
        latestRows[kpiNameKey_(row[0]) + '|' + kpiMonthKey_(row[4])] = index;
      });
      for (var i = 0; i < data.length; i++) {
        if (latestRows[kpiNameKey_(data[i][0]) + '|' + kpiMonthKey_(data[i][4])] !== i) continue;
        var vjName = data[i][0] ? data[i][0].toString().trim() : '';
        var m = data[i][4] ? data[i][4].toString().trim() : '';
        var team = vjTeamMap[kpiNameKey_(vjName)] || '-';
        if (vjName && kpiMonthKey_(m) === kpiMonthKey_(activeSheetName))
          targetByName[kpiNameKey_(vjName)] = kpiStoredTarget_(data[i][1]);

        if (
          mcCanSeeTeam_(access, team) &&
          vjName &&
          kpiMonthKey_(m) === kpiMonthKey_(activeSheetName)
        ) {
          if (
            !teamFilter ||
            teamFilter === 'ALL' ||
            teamTikTokLookupKey_(team) === teamTikTokLookupKey_(teamFilter)
          ) {
            var profile = profilesMap[kpiNameKey_(vjName)] || {};
            var target = parseFloat(data[i][1]) || 0;
            var actual = actualMap[kpiNameKey_(vjName)] || 0;
            var progress = target > 0 ? Math.round((actual / target) * 100) : 0;

            kpis.push({
              row: i + 2,
              vjName: vjName,
              teamName: team,
              targetDiamond: target,
              actualDiamond: actual,
              progress: progress,
              updatedBy: data[i][2] ? data[i][2].toString().trim() : '-',
              updatedAt: data[i][3]
                ? data[i][3] instanceof Date
                  ? Utilities.formatDate(
                      data[i][3],
                      Session.getScriptTimeZone(),
                      'yyyy-MM-dd HH:mm'
                    )
                  : data[i][3].toString()
                : '-',
              month: m || '-',
              tiktokId: profile.tiktokId || '-',
              profilePic: profile.profilePic || getDefaultAvatar_(vjName)
            });
          }
        }
      }
    }

    var roster = (summaryData.allVJsDetailed || [])
      .filter(function (v) {
        return mcCanSeeTeam_(access, v.teamName);
      })
      .map(function (v) {
        return {
          vjName: v.vjName,
          teamName: v.teamName,
          tiktokId: v.tiktokId || '',
          profilePic: v.profilePic || '',
          targetDiamond: targetByName[kpiNameKey_(v.vjName)] || 0
        };
      });
    var teamNames = {};
    roster.forEach(function (v) {
      teamNames[v.teamName] = true;
    });
    return {
      success: true,
      sheetName: activeSheetName,
      allSheets: getMonthlySheets_(ss).map(function (s) {
        return s.getName();
      }),
      teams: Object.keys(teamNames).sort(),
      vjs: roster,
      kpis: kpis
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function saveKPITarget(payload, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return saveKPITargetImpl_(payload, sessionToken);
  });
}
function saveKPITargetImpl_(payload, sessionToken) {
  return saveBulkKPITargets([payload], sessionToken);
}

function saveBulkKPITargets(payloadArray, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return saveBulkKPITargetsImpl_(payloadArray, sessionToken);
  });
}
function saveBulkKPITargetsImpl_(payloadArray, sessionToken) {
  var lock,
    locked = false;
  try {
    var sessionUser = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (!payloadArray || !payloadArray.length)
      return { success: false, message: 'ไม่มีข้อมูลสำหรับบันทึก' };
    if (!Array.isArray(payloadArray) || payloadArray.length > 500)
      return { success: false, message: 'จำนวนรายการ KPI ไม่ถูกต้องหรือเกิน 500 รายการ' };
    var normalizedItems = [];
    var targetMonth = '';
    var seenKeys = {};
    for (var p = 0; p < payloadArray.length; p++) {
      var candidate = payloadArray[p] || {};
      var candidateName = (candidate.vjName || '').toString().trim();
      var candidateTarget = parseKPITarget_(candidate.targetDiamond);
      var candidateSheet = getTargetSheet_((candidate.month || '').toString().trim());
      if (
        !candidateName ||
        candidateName.length > 150 ||
        !isFinite(candidateTarget) ||
        Math.floor(candidateTarget) !== candidateTarget ||
        candidateTarget < 0 ||
        candidateTarget > 1000000000000 ||
        !candidateSheet
      ) {
        return {
          success: false,
          message: 'ตรวจพบชื่อ VJ, เป้าหมาย หรือชีตเดือนไม่ถูกต้องในรายการที่ ' + (p + 1)
        };
      }
      if (targetMonth && targetMonth !== candidateSheet.getName())
        return {
          success: false,
          message: 'บันทึก KPI ได้ครั้งละหนึ่งเดือน กรุณาเลือกเดือนเดียวกันทั้งหมด'
        };
      targetMonth = candidateSheet.getName();
      var candidateKey = kpiNameKey_(candidateName) + '|' + kpiMonthKey_(targetMonth);
      if (seenKeys[candidateKey])
        return { success: false, message: 'พบชื่อ VJ ซ้ำในชุดข้อมูล: ' + candidateName };
      seenKeys[candidateKey] = true;
      normalizedItems.push({
        vjName: candidateName,
        targetDiamond: candidateTarget,
        month: targetMonth
      });
    }

    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('กำลังบันทึกพร้อมกัน กรุณาลองใหม่');
    locked = true;
    var ss = openAppSpreadsheet_();
    var sheet = ss.getSheetByName('KPI_Targets');
    if (!sheet) {
      sheet = ss.insertSheet('KPI_Targets');
      sheet.appendRow(['VJ_Name', 'Target_Diamond', 'UpdatedBy', 'UpdatedAt', 'month']);
    }

    var updatedAt = Utilities.formatDate(
      new Date(),
      Session.getScriptTimeZone(),
      'yyyy-MM-dd HH:mm:ss'
    );
    var lastRow = sheet.getLastRow();
    var existingData = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 5).getValues() : [];
    var updater = sessionUser.name || sessionUser.username;
    var rowByKey = {};
    existingData.forEach(function (row, index) {
      var key = kpiNameKey_(row[0]) + '|' + kpiMonthKey_(row[4]);
      if (key !== '|') rowByKey[key] = index + 2;
    });

    var merged = existingData.slice();
    normalizedItems.forEach(function (item) {
      var key = kpiNameKey_(item.vjName) + '|' + kpiMonthKey_(targetMonth),
        rowData = [item.vjName, item.targetDiamond, updater, updatedAt, targetMonth];
      if (rowByKey[key]) merged[rowByKey[key] - 2] = rowData;
      else {
        rowByKey[key] = merged.length + 2;
        merged.push(rowData);
      }
    });
    if (merged.length) {
      if (sheet.getMaxRows && sheet.getMaxRows() < merged.length + 1)
        sheet.insertRowsAfter(sheet.getMaxRows(), merged.length + 1 - sheet.getMaxRows());
      sheet.getRange(2, 1, merged.length, 5).setValues(merged);
    }
    // Force pending spreadsheet writes to commit, then verify every requested target
    // before telling the UI that the operation succeeded.
    if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.flush) SpreadsheetApp.flush();
    var verifyLastRow = sheet.getLastRow(),
      verifyRows = verifyLastRow >= 2 ? sheet.getRange(2, 1, verifyLastRow - 1, 5).getValues() : [],
      verified = Object.create(null);
    verifyRows.forEach(function (row) {
      var key = kpiNameKey_(row[0]) + '|' + kpiMonthKey_(row[4]);
      if (key !== '|') verified[key] = kpiStoredTarget_(row[1]);
    });
    for (var v = 0; v < normalizedItems.length; v++) {
      var verifyKey = kpiNameKey_(normalizedItems[v].vjName) + '|' + kpiMonthKey_(targetMonth);
      if (
        !Object.prototype.hasOwnProperty.call(verified, verifyKey) ||
        verified[verifyKey] !== normalizedItems[v].targetDiamond
      )
        throw new Error(
          'เขียนชีตแล้วแต่ตรวจยืนยันเป้าหมายของ ' +
            normalizedItems[v].vjName +
            ' ไม่ผ่าน กรุณารีเฟรช KPI ก่อนลองบันทึกซ้ำ'
        );
    }

    try {
      logSystemData_(
        'UPDATE_KPI',
        updater,
        targetMonth,
        'บันทึก KPI รวม ' + payloadArray.length + ' คน',
        'SUCCESS'
      );
    } catch (logError) {
      /* KPI data is already committed; logging failure must not report the save itself as failed. */
    }

    invalidateRevenueCache_();
    return {
      success: true,
      month: targetMonth,
      savedCount: normalizedItems.length,
      savedTargets: normalizedItems,
      message: 'บันทึก KPI ' + normalizedItems.length + ' คน · ' + targetMonth + ' แล้ว'
    };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.toString() };
  } finally {
    if (locked) lock.releaseLock();
  }
}

function getSubmissionStatusData(targetSheetName, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var ss = openAppSpreadsheet_();
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) return { success: false, error: 'ไม่พบชีตประจำเดือน' };

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2) return { success: true, teams: [], grid: {}, logs: [] };

    var data = appReadGrid_(sheet, lastRow, lastCol);
    var cols = detectTeamAndVJColumns_(data);

    var dayCols = {};
    for (var c = Math.min(cols.vjCol + 1, 5); c < Math.min(lastCol, 60); c++) {
      for (var r = 0; r < Math.min(5, lastRow); r++) {
        var val = data[r][c];
        if (val !== null && val !== '') {
          var parsedDay = parseInt(val.toString().trim(), 10);
          if (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
            if (!dayCols[parsedDay]) dayCols[parsedDay] = c;
          }
        }
      }
    }

    var teamsSet = {};
    var teamDayData = {};

    for (var i = 1; i < lastRow; i++) {
      var teamName = data[i][cols.teamCol] ? data[i][cols.teamCol].toString().trim() : '';
      var vjName = data[i][cols.vjCol] ? data[i][cols.vjCol].toString().trim() : '';

      if (!teamName || isHeaderOrReserved_(teamName) || isTotalRow_(teamName)) continue;
      if (!vjName || isHeaderOrReserved_(vjName) || isTotalRow_(vjName)) continue;

      teamsSet[teamName] = true;
      if (!teamDayData[teamName]) teamDayData[teamName] = {};

      for (var d = 1; d <= 31; d++) {
        if (dayCols[d] !== undefined) {
          var cellVal = data[i][dayCols[d]];
          if (cellVal !== null && cellVal !== undefined && cellVal.toString().trim() !== '') {
            teamDayData[teamName][d] = true;
          }
        }
      }
    }

    var teamsList = Object.keys(teamsSet);

    var logs = [];
    var logSheet = ss.getSheetByName('Submission_Logs');
    if (logSheet && logSheet.getLastRow() >= 2) {
      var logData = logSheet.getRange(2, 1, logSheet.getLastRow() - 1, 7).getValues();
      for (var l = logData.length - 1; l >= Math.max(0, logData.length - 30); l--) {
        logs.push({
          timestamp: logData[l][0]
            ? logData[l][0] instanceof Date
              ? Utilities.formatDate(logData[l][0], Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm')
              : logData[l][0].toString()
            : '-',
          month: logData[l][1] ? logData[l][1].toString() : '-',
          day: logData[l][2] ? logData[l][2].toString() : '-',
          team: logData[l][3] ? logData[l][3].toString() : '-',
          mc: logData[l][4] ? logData[l][4].toString() : '-',
          total: logData[l][5] ? Number(logData[l][5]).toLocaleString() : '0'
        });
      }
    }

    return {
      success: true,
      sheetName: sheet.getName(),
      teams: teamsList,
      grid: teamDayData,
      logs: logs
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/** Daily submission audit with team and VJ level metrics. SUPER_ADMIN only. */
function parseDailyAuditValue_(raw) {
  var text =
    raw == null
      ? ''
      : raw
          .toString()
          .replace(/[\u200B-\u200D\uFEFF]/g, '')
          .trim();
  if (!text) return { rawValue: '', submitted: false, status: 'MISSING', diamonds: 0 };
  var normalized = text
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[\s_\-/]+/g, '');
  var status;
  var diamonds = 0;
  if (['HOLIDAY', 'HOLIDAYOFF', 'OFFHOLIDAY', 'วันหยุด', 'ลาหยุด'].indexOf(normalized) >= 0)
    status = 'HOLIDAY';
  else if (normalized === 'OFF') status = 'OFF';
  else if (normalized === 'LIVE') status = 'LIVE';
  else {
    diamonds = Number(text.replace(/,/g, ''));
    if (!isFinite(diamonds) || diamonds < 0) {
      diamonds = 0;
      status = 'INVALID';
    } else status = diamonds > 0 ? 'LIVE' : 'ZERO';
  }
  return { rawValue: text, submitted: true, status: status, diamonds: diamonds };
}

function getDailySubmissionAudit(targetSheetName, dayNumber, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getDailySubmissionAuditImpl_(targetSheetName, dayNumber, sessionToken);
  });
}
function getDailySubmissionAuditImpl_(targetSheetName, dayNumber, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) return { success: false, error: 'กรุณาเลือกชีตรายเดือนที่ถูกต้อง' };
    var day = parseInt(dayNumber, 10);
    if (!day || day < 1 || day > 31) return { success: false, error: 'วันที่ไม่ถูกต้อง' };
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2 || !lastCol)
      return {
        success: true,
        sheetName: sheet.getName(),
        day: day,
        teams: [],
        details: [],
        summary: {
          teamCount: 0,
          completeTeams: 0,
          partialTeams: 0,
          pendingTeams: 0,
          vjCount: 0,
          submittedVjCount: 0,
          missingVjCount: 0,
          liveVjCount: 0,
          offCount: 0,
          holidayCount: 0,
          diamondTotal: 0
        }
      };

    var values = appReadGrid_(sheet, lastRow, lastCol);
    var cols = detectTeamAndVJColumns_(values);
    var dayCol = -1;
    for (var r = 0; r < Math.min(5, values.length) && dayCol < 0; r++) {
      for (var c = Math.min(cols.vjCol + 1, 5); c < values[r].length; c++) {
        var headerDay = parseInt((values[r][c] || '').toString().trim(), 10);
        if (headerDay === day) {
          dayCol = c;
          break;
        }
      }
    }
    if (dayCol < 0)
      return { success: false, error: 'ไม่พบคอลัมน์วันที่ ' + day + ' ในชีต ' + sheet.getName() };

    // Resigned VJs count only through their last recorded day (same rule as the entry page).
    var auditInactive = getVJInactiveStatusMap_();
    var auditLastDay = getMonthlyVJLastDataDayMap_(values, cols);
    var teamMap = {};
    var details = [];
    var currentTeam = '';
    var summary = {
      teamCount: 0,
      completeTeams: 0,
      partialTeams: 0,
      pendingTeams: 0,
      vjCount: 0,
      submittedVjCount: 0,
      missingVjCount: 0,
      liveVjCount: 0,
      offCount: 0,
      holidayCount: 0,
      diamondTotal: 0
    };
    for (var i = 1; i < values.length; i++) {
      var teamCell =
        values[i][cols.teamCol] == null ? '' : values[i][cols.teamCol].toString().trim();
      var vjName = values[i][cols.vjCol] == null ? '' : values[i][cols.vjCol].toString().trim();
      if (teamCell && !isHeaderOrReserved_(teamCell) && !isTotalRow_(teamCell))
        currentTeam = teamCell;
      if (!vjName || isHeaderOrReserved_(vjName) || isTotalRow_(vjName) || !currentTeam) continue;
      if (auditInactive[vjName.toLowerCase()] === true && day > (auditLastDay[vjName.toLowerCase()] || 0)) continue;
      var raw = values[i][dayCol];
      var parsed = parseDailyAuditValue_(raw);
      var rawText = parsed.rawValue;
      var submitted = parsed.submitted;
      var diamonds = parsed.diamonds;
      var status = parsed.status;
      if (!teamMap[currentTeam])
        teamMap[currentTeam] = {
          team: currentTeam,
          vjCount: 0,
          submittedVjCount: 0,
          missingVjCount: 0,
          liveVjCount: 0,
          offCount: 0,
          holidayCount: 0,
          zeroCount: 0,
          invalidCount: 0,
          diamondTotal: 0,
          status: ''
        };
      var teamStats = teamMap[currentTeam];
      teamStats.vjCount++;
      summary.vjCount++;
      if (submitted) {
        teamStats.submittedVjCount++;
        summary.submittedVjCount++;
      } else {
        teamStats.missingVjCount++;
        summary.missingVjCount++;
      }
      if (status === 'LIVE') {
        teamStats.liveVjCount++;
        summary.liveVjCount++;
      }
      if (status === 'OFF') {
        teamStats.offCount++;
        summary.offCount++;
      }
      if (status === 'HOLIDAY') {
        teamStats.holidayCount++;
        summary.holidayCount++;
      }
      if (status === 'ZERO') teamStats.zeroCount++;
      if (status === 'INVALID') teamStats.invalidCount++;
      teamStats.diamondTotal += diamonds;
      summary.diamondTotal += diamonds;
      details.push({
        team: currentTeam,
        vjName: vjName,
        day: day,
        submitted: submitted,
        status: status,
        rawValue: rawText,
        diamonds: diamonds
      });
    }

    var teams = Object.keys(teamMap)
      .sort()
      .map(function (teamName) {
        var teamStats = teamMap[teamName];
        teamStats.status =
          teamStats.submittedVjCount === 0
            ? 'PENDING'
            : teamStats.missingVjCount === 0
              ? 'COMPLETE'
              : 'PARTIAL';
        summary.teamCount++;
        if (teamStats.status === 'COMPLETE') summary.completeTeams++;
        else if (teamStats.status === 'PARTIAL') summary.partialTeams++;
        else summary.pendingTeams++;
        return teamStats;
      });
    return {
      success: true,
      sheetName: sheet.getName(),
      day: day,
      teams: teams,
      details: details,
      summary: summary
    };
  } catch (err) {
    return { success: false, error: err.message || err.toString() };
  }
}

function createGoogleDocReport(targetSheetName, userName, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var summaryData = getSummaryData(targetSheetName, sessionToken);
    if (!summaryData.success) return { success: false, error: summaryData.error };

    var docTitle = 'รายงานสรุปผลการปฏิบัติงาน ACE LIVE - ' + summaryData.sheetName;
    var doc = DocumentApp.create(docTitle);
    var body = doc.getBody();

    body.setMarginTop(36);
    body.setMarginBottom(36);
    body.setMarginLeft(36);
    body.setMarginRight(36);

    var pTitle = body.appendParagraph('ACE LIVE TRACKING');
    pTitle.setHeading(DocumentApp.Heading.HEADING1);
    pTitle.setFontFamily('Arial');

    var pSub = body.appendParagraph(
      'รายงานสรุปผลการปฏิบัติงาน และยอด Diamond ประจำเดือน: ' +
        summaryData.sheetName +
        ' / 直播数据汇总报告'
    );
    pSub.setHeading(DocumentApp.Heading.HEADING2);

    body.appendParagraph(
      'ผู้ออกรายงาน: ' +
        (userName || 'Admin') +
        ' | วันที่สร้างเอกสาร: ' +
        Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm น.')
    );
    body.appendParagraph(
      '------------------------------------------------------------------------------------------------------------------------'
    );

    body.appendParagraph('สรุปตัวเลขสำคัญ (Executive Summary / 核心数据摘要):').setBold(true);
    var summaryTable = body.appendTable();
    var sRow = summaryTable.appendTableRow();
    sRow
      .appendTableCell(
        '💎 ยอด Diamond รวมทั้งหมด (Diamond 总计):\n' +
          summaryData.grandTotal.toLocaleString() +
          ' 💎'
      )
      .setBackgroundColor('#f8fafc');
    sRow
      .appendTableCell(
        '🏆 ทีมอันดับ 1 (第一名团队):\n' +
          (summaryData.teamsSummary.length > 0 ? summaryData.teamsSummary[0].teamName : '-')
      )
      .setBackgroundColor('#f8fafc');
    sRow
      .appendTableCell(
        '👑 VJ MVP (MVP 主播):\n' +
          (summaryData.topVJs.length > 0 ? summaryData.topVJs[0].vjName : '-')
      )
      .setBackgroundColor('#f8fafc');

    body
      .appendParagraph(
        '\n1. สรุปผลการดำเนินงานแยกตามทีม (Team Performance Summary / 团队业绩汇总):'
      )
      .setBold(true);
    var teamTable = body.appendTable();
    var tHeader = teamTable.appendTableRow();
    tHeader.appendTableCell('#').setBackgroundColor('#0f172a');
    tHeader.appendTableCell('ทีม / 团队').setBackgroundColor('#0f172a');
    tHeader.appendTableCell('จำนวน VJ / 主播人数').setBackgroundColor('#0f172a');
    tHeader.appendTableCell('ยอดรวม / Diamond 总计').setBackgroundColor('#0f172a');
    tHeader.appendTableCell('เฉลี่ยต่อคน / 人均').setBackgroundColor('#0f172a');
    tHeader.appendTableCell('สัดส่วน / 占比 (%)').setBackgroundColor('#0f172a');

    summaryData.teamsSummary.forEach(function (t, idx) {
      var row = teamTable.appendTableRow();
      row.appendTableCell('#' + (idx + 1));
      row.appendTableCell(t.teamName);
      row.appendTableCell(t.vjCount + ' คน');
      row.appendTableCell(t.totalDiamonds.toLocaleString() + ' 💎');
      row.appendTableCell(
        (t.vjCount > 0 ? Math.round(t.totalDiamonds / t.vjCount) : 0).toLocaleString()
      );
      row.appendTableCell(
        (summaryData.grandTotal > 0
          ? ((t.totalDiamonds / summaryData.grandTotal) * 100).toFixed(1)
          : 0) + '%'
      );
    });

    doc.saveAndClose();
    var file = DriveApp.getFileById(doc.getId());
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    logSystemData_(
      'CREATE_DOC_REPORT',
      userName,
      summaryData.sheetName,
      'สร้างรายงาน Google Docs 2 ภาษา: ' + docTitle,
      'SUCCESS'
    );

    return {
      success: true,
      docUrl: doc.getUrl(),
      docId: doc.getId(),
      title: docTitle
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function getMultiMonthSummaryData(sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getMultiMonthSummaryDataImpl_(sessionToken);
  });
}
function getMultiMonthSummaryDataImpl_(sessionToken) {
  try {
    var access = mcAccessScope_(requireRole_(sessionToken, 'ADMIN'));
    requireMCPage_(sessionToken, 'downloads');
    var ss = openAppSpreadsheet_();
    var validMonthSheets = getMonthlySheets_(ss).map(function (monthSheet) {
      var upperName = monthSheet.getName().toUpperCase();
      var yearMatch = upperName.match(/20\d{2}/);
      var monthIndex = getMonthIndexFromSheetName_(upperName);
      if (monthIndex < 0) monthIndex = 0;
      return {
        sheet: monthSheet,
        name: monthSheet.getName().trim(),
        monthIdx: monthIndex,
        year: yearMatch ? parseInt(yearMatch[0], 10) : 0
      };
    });

    if (validMonthSheets.length === 0) {
      return { success: false, error: 'ไม่พบชีตประจำเดือนใน Spreadsheet' };
    }

    validMonthSheets.sort(function (a, b) {
      if (a.year !== b.year) return a.year - b.year;
      return a.monthIdx - b.monthIdx;
    });

    var sortedMonthNames = validMonthSheets.map(function (item) {
      return item.name;
    });
    var profilesMap = getVJProfilesMap_();

    var monthTeamTotals = {};
    var monthVJTotals = {};
    var allVJsMap = {};
    var allTeamsSet = {};

    validMonthSheets.forEach(function (mObj) {
      var sheet = mObj.sheet;
      var mName = mObj.name;
      var lastRow = sheet.getLastRow();
      var lastCol = sheet.getLastColumn();

      monthTeamTotals[mName] = {};
      monthVJTotals[mName] = {};

      if (lastRow < 2) return;

      var data = appReadGrid_(sheet, lastRow, lastCol);
      var cols = detectTeamAndVJColumns_(data);

      var dayCols = [];
      for (var c = Math.min(cols.vjCol + 1, 5); c < Math.min(lastCol, 60); c++) {
        for (var r = 0; r < Math.min(5, lastRow); r++) {
          var val = data[r][c];
          if (val !== null && val !== '') {
            var parsedDay = parseInt(val.toString().trim(), 10);
            if (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
              dayCols.push(c);
              break;
            }
          }
        }
      }

      for (var r = 1; r < lastRow; r++) {
        var teamName = data[r][cols.teamCol] ? data[r][cols.teamCol].toString().trim() : '';
        var vjName = data[r][cols.vjCol] ? data[r][cols.vjCol].toString().trim() : '';

        if (!mcCanSeeTeam_(access, teamName)) continue;
        if (!teamName || isHeaderOrReserved_(teamName) || isTotalRow_(teamName)) continue;
        if (!vjName || isHeaderOrReserved_(vjName) || isTotalRow_(vjName)) continue;

        allTeamsSet[teamName] = true;

        var vjTotal = 0;
        dayCols.forEach(function (cIdx) {
          var rawVal = data[r][cIdx];
          var numVal = parseFloat((rawVal || '').toString().replace(/,/g, ''));
          if (!isNaN(numVal) && numVal > 0) vjTotal += numVal;
        });

        if (!monthTeamTotals[mName][teamName]) monthTeamTotals[mName][teamName] = 0;
        monthTeamTotals[mName][teamName] += vjTotal;

        var vjKey = vjName.toLowerCase();
        monthVJTotals[mName][vjKey] = { vjName: vjName, teamName: teamName, diamonds: vjTotal };

        if (!allVJsMap[vjKey]) {
          var profile = profilesMap[vjKey] || {};
          allVJsMap[vjKey] = {
            vjName: vjName,
            tiktokId: profile.tiktokId || '-',
            profilePic: profile.profilePic || getDefaultAvatar_(vjName),
            teamsHistory: {},
            monthlyDiamonds: {}
          };
        }

        allVJsMap[vjKey].teamsHistory[mName] = teamName;
        allVJsMap[vjKey].monthlyDiamonds[mName] = vjTotal;
      }
    });

    var teamsList = Object.keys(allTeamsSet);
    var teamsMultiSummary = teamsList.map(function (tName) {
      var monthlyData = [];
      var cumulativeTotal = 0;

      for (var m = 0; m < sortedMonthNames.length; m++) {
        var mName = sortedMonthNames[m];
        var currDiamond = monthTeamTotals[mName][tName] || 0;
        cumulativeTotal += currDiamond;

        var momPercent = 0;
        if (m > 0) {
          var prevName = sortedMonthNames[m - 1];
          var prevDiamond = monthTeamTotals[prevName][tName] || 0;
          if (prevDiamond > 0) momPercent = ((currDiamond - prevDiamond) / prevDiamond) * 100;
          else if (currDiamond > 0) momPercent = 100;
        }

        monthlyData.push({
          monthName: mName,
          diamonds: currDiamond,
          momPercent: Math.round(momPercent * 10) / 10
        });
      }

      return { teamName: tName, cumulativeTotal: cumulativeTotal, monthlyData: monthlyData };
    });

    var transferredVJsList = [];
    var transferredCount = 0;
    var newVJCount = 0;
    var grandTotalAllMonths = 0;

    var monthlyGrandTotals = {};
    sortedMonthNames.forEach(function (mName) {
      monthlyGrandTotals[mName] = 0;
    });

    var vjsMultiSummary = Object.keys(allVJsMap).map(function (vKey) {
      var vj = allVJsMap[vKey];
      var monthlyData = [];
      var cumulativeTotal = 0;

      var firstActiveMonthIdx = -1;
      for (var m = 0; m < sortedMonthNames.length; m++) {
        var mName = sortedMonthNames[m];
        if (vj.teamsHistory[mName]) {
          firstActiveMonthIdx = m;
          break;
        }
      }

      var latestMonthIdx = sortedMonthNames.length - 1;
      var latestMonthName = sortedMonthNames[latestMonthIdx];
      var currentTeam =
        vj.teamsHistory[latestMonthName] || Object.values(vj.teamsHistory).pop() || '-';

      var transfersHistory = [];
      var lastActiveTeam = null;

      for (var m = 0; m < sortedMonthNames.length; m++) {
        var mName = sortedMonthNames[m];
        var currDiamond = vj.monthlyDiamonds[mName] || 0;
        var activeTeamInMonth = vj.teamsHistory[mName];

        cumulativeTotal += currDiamond;
        monthlyGrandTotals[mName] += currDiamond;

        var momPercent = 0;
        if (m > 0) {
          var prevName = sortedMonthNames[m - 1];
          var prevDiamond = vj.monthlyDiamonds[prevName] || 0;
          if (prevDiamond > 0) momPercent = ((currDiamond - prevDiamond) / prevDiamond) * 100;
          else if (currDiamond > 0) momPercent = 100;
        }

        monthlyData.push({
          monthName: mName,
          diamonds: currDiamond,
          teamName: activeTeamInMonth || '-',
          momPercent: Math.round(momPercent * 10) / 10
        });

        if (activeTeamInMonth) {
          if (lastActiveTeam && lastActiveTeam.toLowerCase() !== activeTeamInMonth.toLowerCase()) {
            transfersHistory.push({
              from: lastActiveTeam,
              to: activeTeamInMonth,
              detail: lastActiveTeam + ' ➔ ' + activeTeamInMonth
            });
          }
          lastActiveTeam = activeTeamInMonth;
        }
      }

      grandTotalAllMonths += cumulativeTotal;

      var tags = [];
      var tagCN = [];
      var isTransferred = transfersHistory.length > 0;
      var transferDetail = '';

      if (firstActiveMonthIdx === latestMonthIdx && latestMonthIdx >= 0) {
        newVJCount++;
        tags.push('NEW VJ (VJ ใหม่)');
        tagCN.push('新主播');
      }

      if (isTransferred) {
        transferredCount++;
        var transferDetailsList = transfersHistory.map(function (t) {
          return t.detail;
        });
        var transferCNList = transfersHistory.map(function (t) {
          return '从 ' + t.from + ' 换到 ' + t.to;
        });

        transferDetail = transferDetailsList.join(', ');
        tags.push('ย้ายทีม: ' + transferDetail);
        tagCN.push(transferCNList.join(', '));
      }

      var noteTH = tags.length > 0 ? tags.join(' | ') : 'ปกติ';
      var noteCN = tagCN.length > 0 ? tagCN.join(' | ') : '正常';

      var vjObj = {
        vjName: vj.vjName,
        tiktokId: vj.tiktokId,
        profilePic: vj.profilePic,
        currentTeam: currentTeam,
        cumulativeTotal: cumulativeTotal,
        monthlyData: monthlyData,
        isNewVJ: firstActiveMonthIdx === latestMonthIdx,
        isTransferred: isTransferred,
        transferDetail: transferDetail,
        noteTH: noteTH,
        noteCN: noteCN,
        noteBilingual: noteTH + (tagCN.length > 0 ? ' (' + noteCN + ')' : '')
      };

      if (isTransferred) transferredVJsList.push(vjObj);

      return vjObj;
    });

    vjsMultiSummary.sort(function (a, b) {
      return b.cumulativeTotal - a.cumulativeTotal;
    });
    teamsMultiSummary.sort(function (a, b) {
      return b.cumulativeTotal - a.cumulativeTotal;
    });
    transferredVJsList.sort(function (a, b) {
      return b.cumulativeTotal - a.cumulativeTotal;
    });

    return {
      success: true,
      monthsList: sortedMonthNames,
      teamsSummary: teamsMultiSummary,
      vjsSummary: vjsMultiSummary,
      transferredVJsList: transferredVJsList,
      grandTotalAllMonths: grandTotalAllMonths,
      monthlyGrandTotals: monthlyGrandTotals,
      transferredCount: transferredCount,
      newVJCount: newVJCount
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * ดึงสถานะการส่งยอดประจำวัน โดยตัดรอบเวลาอัปเดตรอบวันใหม่ที่เวลา 08:00 น.
 */
function getTodaySubmissionAlert(sessionToken) {
  try {
    var access = mcAccessScope_(requireRole_(sessionToken, 'ADMIN'));
    var ss = openAppSpreadsheet_();
    var sheet = getTargetSheet_();
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();

    // คำนวณวันที่ตามรอบเวลาตัดรอบ 08.00 น. (หากยังไม่ถึง 08.00 น. ให้นับเป็นวันก่อนหน้า)
    var now = new Date();
    if (submissionAlertBeforeCutoff_(now)) {
      now.setDate(now.getDate() - 1);
    }
    var todayNum = now.getDate();

    if (lastRow < 2)
      return {
        success: true,
        pendingTeams: [],
        submittedTeams: [],
        day: todayNum,
        sheetName: sheet.getName(),
        updateTime: submissionAlertTime_()
      };

    var data = appReadGrid_(sheet, lastRow, lastCol);
    var cols = detectTeamAndVJColumns_(data);
    var dateColIndex = getDateColumnIndex_(sheet, todayNum);

    var teamsSet = {};
    var teamSubmittedMap = {};

    for (var i = 1; i < lastRow; i++) {
      var teamName = data[i][cols.teamCol] ? data[i][cols.teamCol].toString().trim() : '';
      var vjName = data[i][cols.vjCol] ? data[i][cols.vjCol].toString().trim() : '';

      if (!mcCanSeeTeam_(access, teamName)) continue;
      if (!teamName || isHeaderOrReserved_(teamName) || isTotalRow_(teamName)) continue;
      if (!vjName || isHeaderOrReserved_(vjName) || isTotalRow_(vjName)) continue;

      teamsSet[teamName] = true;
      if (teamSubmittedMap[teamName] === undefined) teamSubmittedMap[teamName] = false;

      var cellVal = data[i][dateColIndex - 1];
      if (cellVal !== null && cellVal !== undefined && cellVal.toString().trim() !== '') {
        teamSubmittedMap[teamName] = true;
      }
    }

    var pendingTeams = [];
    var submittedTeams = [];

    for (var team in teamsSet) {
      if (teamSubmittedMap[team]) {
        submittedTeams.push(team);
      } else {
        pendingTeams.push(team);
      }
    }

    return {
      success: true,
      sheetName: sheet.getName(),
      day: todayNum,
      pendingTeams: pendingTeams,
      submittedTeams: submittedTeams,
      updateTime: submissionAlertTime_()
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

// ACE BONUS INTEGRATION — rates supplied by bonus/code gs.txt (2026-11-06).
// Explicit empty assignment; a blank cell continues to mean "use the team default".
var MC_SCHEDULE_UNASSIGNED_ = 'NO_MC';
function isNoMCSchedule_(name) {
  return (
    String(name || '')
      .trim()
      .toUpperCase() === MC_SCHEDULE_UNASSIGNED_
  );
}
function isNonWorkingMCSchedule_(name) {
  return (
    ['OFF', 'HOLIDAY', 'OUT', 'PING', '-', '0', 'NO_MC'].indexOf(
      String(name || '')
        .trim()
        .toUpperCase()
    ) >= 0
  );
}
function bonusCalculateTier_(scoreAmount, kind) {
  var score = Number(scoreAmount) || 0;
  var step = kind === 'MC' ? 60000 : 30000;
  var rate = kind === 'MC' ? 150 : 300;
  var tier = Math.floor(Math.max(0, score) / step);
  return {
    bonusAmount: tier * rate,
    tierStep: tier,
    tierLabel: 'Tier ' + tier,
    nextTierDiff: (tier + 1) * step - Math.max(0, score)
  };
}

function bonusMonthContext_(month) {
  var sheet = getTargetSheet_(month);
  if (!sheet) throw new Error('ไม่พบชีตรายเดือนที่เลือก');
  var year = Number((sheet.getName().match(/20\d{2}/) || [])[0]);
  var count = new Date(year, getMonthIndexFromSheetName_(sheet.getName()) + 1, 0).getDate();
  var values = sheet.getDataRange().getValues();
  var cols = detectTeamAndVJColumns_(values);
  var names = getMonthlyTeamNameList_(sheet);
  var normalized = {};
  names.forEach(function (name) {
    normalized[teamTikTokLookupKey_(name)] = name;
  });
  var dayCols = {};
  for (var r = 0; r < Math.min(5, values.length); r++) {
    for (var c = Math.min(cols.vjCol + 1, 5); c < values[r].length; c++) {
      var label = String(values[r][c] == null ? '' : values[r][c]).trim();
      if (
        /^\d{1,2}$/.test(label) &&
        Number(label) >= 1 &&
        Number(label) <= count &&
        dayCols[Number(label)] == null
      )
        dayCols[Number(label)] = c;
    }
  }
  if (!Object.keys(dayCols).length) throw new Error('ไม่พบหัวตารางวันที่ในชีตรายเดือน');
  var blocks = [],
    team = '';
  values.forEach(function (row, index) {
    var cellTeam = String(row[cols.teamCol] || '').trim();
    if (normalized[teamTikTokLookupKey_(cellTeam)])
      team = normalized[teamTikTokLookupKey_(cellTeam)];
    var label = String(row[cols.vjCol] || '').trim();
    if (team && isTotalRow_(label)) {
      var previous = index > 0 ? values[index - 1] : [];
      var previousName = String(previous[cols.vjCol] || '').trim();
      // A roster row must never be overwritten as an MC schedule row.
      var writable = index > 0 && (!previousName || /^(MC|ผู้ดูแล|ชื่อ\s*MC)$/i.test(previousName));
      blocks.push({
        team: team,
        total: row,
        totalRow: index + 1,
        mc: writable ? previous : [],
        mcRow: writable ? index : null
      });
      team = '';
    }
  });
  return {
    sheet: sheet,
    name: sheet.getName(),
    dayCount: count,
    dayCols: dayCols,
    blocks: blocks,
    teams: names,
    cols: cols
  };
}

function bonusDefaults_(ss, teams) {
  var result = {},
    sheet = ss.getSheetByName('Team Data');
  if (!sheet) return result;
  var rows = sheet.getDataRange().getDisplayValues();
  teams.forEach(function (team) {
    var found = rows.filter(function (row) {
      return teamTikTokLookupKey_(row[0]) === teamTikTokLookupKey_(team);
    })[0];
    result[team] = found ? String(found[5] || '').trim() : '';
  });
  return result;
}

function bonusGetWorkspace(targetSheetName, sessionToken) {
  try {
    var access = mcAccessScope_(requireRole_(sessionToken, 'ADMIN'));
    requireMCPage_(sessionToken, 'bonus');
    var context = bonusMonthContext_(targetSheetName);
    var ss = openAppSpreadsheet_();
    var defaults = bonusDefaults_(ss, context.teams);
    var summary = getSummaryData(context.name, sessionToken);
    if (!summary.success) throw new Error(summary.error || 'อ่านข้อมูลยอดไม่สำเร็จ');
    var mcRows = [],
      vjRows = [],
      schedules = [];
    var recordedTeamDays = Object.create(null);
    (summary.allVJsDetailed || []).forEach(function (vj) {
      (vj.dailyBreakdown || []).forEach(function (entry) {
        if (
          (entry.value != null && String(entry.value).trim() !== '') ||
          Number(entry.diamonds) > 0
        )
          recordedTeamDays[teamTikTokLookupKey_(vj.teamName) + '|' + Number(entry.day)] = true;
      });
    });
    var ignored = ['OFF', 'HOLIDAY', 'OUT', 'PING', '-', '0', '', 'NO_MC'];
    context.blocks.forEach(function (block) {
      var days = {},
        recordedDays = {},
        rawDays = {},
        deletedDays = {};
      Object.keys(context.dayCols).forEach(function (dayKey) {
        var day = Number(dayKey),
          col = context.dayCols[day];
        var rawMC = String(block.mc[col] == null ? '' : block.mc[col]).trim();
        var rawScore = String(block.total[col] == null ? '' : block.total[col]).trim();
        var score = Number(rawScore.replace(/,/g, ''));
        if (!isFinite(score) || score < 0) score = 0;
        rawDays[day] = rawMC;
        deletedDays[day] = isNoMCSchedule_(rawMC);
        days[day] = deletedDays[day] ? '' : rawMC || defaults[block.team] || '';
        recordedDays[day] = rawMC !== '';
        if (
          (!rawScore || score === 0) &&
          !rawMC &&
          !recordedTeamDays[teamTikTokLookupKey_(block.team) + '|' + day]
        )
          return;
        var mc = days[day];
        if (ignored.indexOf(mc.toUpperCase()) >= 0) return;
        var tier = bonusCalculateTier_(score, 'MC');
        mcRows.push({
          day: day,
          name: mc,
          team: block.team,
          defaultMC: defaults[block.team] || '',
          isCover:
            !!defaults[block.team] && mc.toLowerCase() !== defaults[block.team].toLowerCase(),
          diamonds: score,
          bonus: tier.bonusAmount,
          tier: tier.tierLabel,
          nextTierDiff: tier.nextTierDiff
        });
      });
      schedules.push({
        team: block.team,
        defaultMC: defaults[block.team] || '',
        days: days,
        rawDays: rawDays,
        deletedDays: deletedDays,
        recordedDays: recordedDays,
        editable: !!block.mcRow
      });
    });
    (summary.allVJsDetailed || []).forEach(function (vj) {
      (vj.dailyBreakdown || []).forEach(function (entry) {
        var score = Number(entry.diamonds || 0);
        if (score <= 0 || entry.day > context.dayCount) return;
        var tier = bonusCalculateTier_(score, 'VJ');
        vjRows.push({
          day: Number(entry.day),
          name: vj.vjName,
          team: vj.teamName,
          tiktokId: vj.tiktokId || '',
          profilePic: vj.profilePic || '',
          diamonds: score,
          bonus: tier.bonusAmount,
          tier: tier.tierLabel,
          nextTierDiff: tier.nextTierDiff
        });
      });
    });
    var commissionConfig = bonusReadCommissionConfig_(ss, context.name);
    mcRows = bonusApplyCommission_(mcRows, 'MC', commissionConfig);
    vjRows = bonusApplyCommission_(vjRows, 'VJ', commissionConfig);
    if (!access.all) {
      mcRows = mcRows.filter(function (row) {
        return access.identities.indexOf(accessIdentityKey_(row.name)) >= 0;
      });
      vjRows = vjRows.filter(function (row) {
        return mcCanSeeTeam_(access, row.team);
      });
      schedules = schedules
        .filter(function (r) {
          return mcCanSeeTeam_(access, r.team);
        })
        .map(function (r) {
          var days = {},
            recorded = {};
          Object.keys(r.days).forEach(function (day) {
            if (access.identities.indexOf(accessIdentityKey_(r.days[day])) >= 0) {
              days[day] = r.days[day];
              recorded[day] = r.recordedDays[day];
            }
          });
          return {
            team: r.team,
            defaultMC:
              access.identities.indexOf(accessIdentityKey_(r.defaultMC)) >= 0 ? r.defaultMC : '',
            days: days,
            recordedDays: recorded,
            editable: false
          };
        });
      context.teams = context.teams.filter(function (team) {
        return mcCanSeeTeam_(access, team);
      });
    }
    var master = ss.getSheetByName('Team Data');
    var mcNames = [];
    if (master)
      master
        .getDataRange()
        .getDisplayValues()
        .slice(1)
        .forEach(function (row) {
          var name = String(row[5] || '').trim();
          if (name && mcNames.indexOf(name) < 0) mcNames.push(name);
        });
    mcRows.forEach(function (row) {
      if (mcNames.indexOf(row.name) < 0) mcNames.push(row.name);
    });
    return {
      success: true,
      sheetName: context.name,
      dayCount: context.dayCount,
      teams: context.teams,
      canConfigure: access.all,
      accessNote: access.all
        ? 'SUPER_ADMIN · ข้อมูลทั้งหมด'
        : 'MC · เฉพาะตัวเองและ VJ ในทีมที่ดูแล',
      mcNames: access.all ? mcNames.sort() : [],
      mcRows: mcRows,
      vjRows: vjRows,
      schedules: schedules,
      commissionConfig: commissionConfig,
      rates: {
        MC: {
          diamonds: commissionConfig.MC.stepDiamonds,
          amount: commissionConfig.MC.thbPerStep,
          mode: commissionConfig.MC.mode,
          percent: commissionConfig.MC.percent,
          monthlyTargets: commissionConfig.MC.monthlyTargets || []
        },
        VJ: {
          diamonds: commissionConfig.VJ.stepDiamonds,
          amount: commissionConfig.VJ.thbPerStep,
          mode: commissionConfig.VJ.mode,
          percent: commissionConfig.VJ.percent,
          monthlyTargets: commissionConfig.VJ.monthlyTargets || []
        }
      }
    };
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  }
}

function bonusUpdateSchedule(targetSheetName, teamName, dayNumber, mcName, sessionToken) {
  var lock,
    acquired = false;
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    var mc = String(mcName == null ? '' : mcName).trim();
    var day = Number(dayNumber);
    if (mc.length > 100 || /^[=+@]/.test(mc) || /[\r\n\t]/.test(mc))
      throw new Error('ชื่อ MC ไม่ถูกต้อง');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('มีการแก้ไขพร้อมกัน กรุณาลองอีกครั้ง');
    acquired = true;
    var context = bonusMonthContext_(targetSheetName);
    if (!Number.isInteger(day) || day < 1 || day > context.dayCount || context.dayCols[day] == null)
      throw new Error('วันที่ไม่ถูกต้อง');
    var blocks = context.blocks.filter(function (block) {
      return teamTikTokLookupKey_(block.team) === teamTikTokLookupKey_(teamName);
    });
    if (blocks.length !== 1) throw new Error('ไม่พบทีม หรือพบทีมซ้ำในชีตเดือนนี้');
    var block = blocks[0];
    if (!block.mcRow) throw new Error('ไม่พบแถวชื่อ MC แยกก่อน TOTAL จึงยังแก้ไขไม่ได้');
    var cell = context.sheet.getRange(block.mcRow, context.dayCols[day] + 1);
    var old = cell.getDisplayValue();
    if (cell.getFormula()) throw new Error('ช่องนี้เป็นสูตร กรุณาตรวจสอบแถว MC ก่อนแก้ไข');
    cell.setValue(mc);
    invalidateRevenueCache_();
    logSystemData_(
      'BONUS_SCHEDULE_EDIT',
      user.name || user.username,
      context.name,
      'ทีม ' + block.team + ' วันที่ ' + day + ': ' + old + ' → ' + (mc || '(ค่าเริ่มต้น)'),
      'SUCCESS'
    );
    return { success: true, message: 'บันทึกตารางงานแล้ว', team: block.team, day: day, mc: mc };
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  } finally {
    if (lock && acquired) lock.releaseLock();
  }
}

/** One assignment per month/team/day. Only SUPER_ADMIN may mutate schedules. */
function saveMCScheduleEntry(month, payload, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    var lock,
      locked = false,
      committed = false,
      structureChanged = false;
    try {
      var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
      if (typeof month !== 'string' || !month.trim())
        throw Error('กรุณาเลือกเดือนที่ต้องการจัดงาน');
      payload = payload || {};
      var action = String(payload.action || '').toUpperCase(),
        day = Number(payload.day),
        team = String(payload.team || '').trim(),
        name = String(payload.mcName || '').trim();
      if (['ADD', 'EDIT', 'DELETE', 'RESET'].indexOf(action) < 0)
        throw Error('เลือกรูปแบบเพิ่ม แก้ไข ลบ หรือคืนค่าเริ่มต้น');
      if (!team || team.length > 150 || !Number.isInteger(day))
        throw Error('กรุณาเลือกทีมและวันที่');
      if (typeof payload.expectedValue !== 'string' || payload.expectedValue.length > 100)
        throw Error('ข้อมูลเปรียบเทียบไม่ครบ กรุณาโหลดตารางใหม่');
      if (
        (action === 'ADD' || action === 'EDIT') &&
        (!name ||
          name.length > 100 ||
          /^[=+@-]/.test(name) ||
          /[\r\n\t]/.test(name) ||
          isNoMCSchedule_(name))
      )
        throw Error('กรอกชื่อ MC หรือ OFF / HOLIDAY ให้ถูกต้อง');
      if (/^(OFF|HOLIDAY)$/i.test(name)) name = name.toUpperCase();
      lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) throw Error('มีการบันทึกพร้อมกัน กรุณาลองอีกครั้ง');
      locked = true;
      var context = bonusMonthContext_(month);
      if (day < 1 || day > context.dayCount || context.dayCols[day] == null)
        throw Error('วันที่ไม่มีในชีตเดือนที่เลือก');
      var blocks = context.blocks.filter(function (block) {
        return teamTikTokLookupKey_(block.team) === teamTikTokLookupKey_(team);
      });
      if (blocks.length !== 1) throw Error('ไม่พบทีม หรือพบทีมซ้ำ กรุณาตรวจสอบชีต');
      var block = blocks[0];
      var createRow = !block.mcRow;
      if (createRow && (action !== 'ADD' || !Number.isInteger(block.totalRow) || !context.cols))
        throw Error('ทีมนี้ยังไม่มีแถว MC กรุณาเพิ่มงาน MC เพื่อสร้างแถวก่อน');
      var col = context.dayCols[day],
        previous = String(block.mc[col] == null ? '' : block.mc[col]).trim();
      if (previous !== payload.expectedValue)
        throw Error('รายการถูกแก้ไขแล้ว กรุณาโหลดตารางใหม่ก่อนบันทึก');
      if (action === 'ADD' && previous && !isNoMCSchedule_(previous))
        throw Error('วันนี้มีรายการอยู่แล้ว กรุณาใช้ปุ่มแก้ไข');
      var value = action === 'DELETE' ? MC_SCHEDULE_UNASSIGNED_ : action === 'RESET' ? '' : name,
        range = createRow ? null : context.sheet.getRange(block.mcRow, col + 1);
      if (range && range.getFormula()) throw Error('ช่อง MC นี้เป็นสูตร ระบบจะไม่เขียนทับสูตร');
      var ss = openAppSpreadsheet_(),
        metadata = ss.getSheetByName('ACEB_Export_Metadata'),
        metadataPatches = [],
        metadataValues = null,
        metadataMC =
          action === 'RESET'
            ? bonusDefaults_(ss, [block.team])[block.team] || ''
            : action === 'DELETE'
              ? ''
              : name;
      if (metadata && metadata.getLastRow() > 1) {
        metadataValues = metadata.getRange(1, 1, metadata.getLastRow(), 8).getValues();
        metadataValues.forEach(function (row, index) {
          if (
            index > 0 &&
            accessIdentityKey_(row[0]) === accessIdentityKey_(context.name) &&
            Number(row[1]) === day &&
            teamTikTokLookupKey_(row[2]) === teamTikTokLookupKey_(block.team)
          )
            metadataPatches.push({ row: index + 1, col: 8, value: metadataMC });
        });
      }
      if (createRow) {
        context.sheet.insertRowsBefore(block.totalRow, 1);
        structureChanged = true;
        var newRow = Array(col - context.cols.vjCol + 1).fill('');
        newRow[0] = 'MC';
        newRow[newRow.length - 1] = value;
        context.sheet
          .getRange(block.totalRow, context.cols.vjCol + 1, 1, newRow.length)
          .setValues([newRow]);
        committed = true;
      } else {
        range.setValues([[value]]);
        committed = true;
      }
      var warning = '';
      try {
        if (metadataPatches.length) appPatchCells_(metadata, metadataPatches, metadataValues);
      } catch (error) {
        warning =
          'บันทึกตารางงานแล้ว แต่ข้อมูลประกอบรายงานปรับไม่ครบ กรุณาโหลดใหม่และตรวจสอบ: ' +
          String(error.message || error);
      }
      logSystemData_(
        'BONUS_SCHEDULE_' + action,
        actor.name || actor.username,
        context.name,
        'ทีม ' +
          block.team +
          ' วันที่ ' +
          day +
          ': ' +
          (previous || '(MC ประจำ)') +
          ' → ' +
          (value === MC_SCHEDULE_UNASSIGNED_ ? 'ยังไม่จัด MC' : value || '(MC ประจำ)'),
        'SUCCESS'
      );
      return {
        success: true,
        message: {
          ADD: 'เพิ่มรายการงาน MC แล้ว',
          EDIT: 'แก้ไขรายการงาน MC แล้ว',
          DELETE: 'ลบรายการงานแล้ว วันนี้มีสถานะยังไม่จัด MC',
          RESET: 'คืนค่า MC ประจำทีมแล้ว'
        }[action],
        warning: warning,
        month: context.name,
        team: block.team,
        day: day,
        value: value,
        deleted: value === MC_SCHEDULE_UNASSIGNED_
      };
    } catch (error) {
      return committed
        ? {
            success: true,
            message: 'บันทึกตารางงานแล้ว',
            warning:
              'มีขั้นตอนประกอบไม่สำเร็จ กรุณาโหลดข้อมูลใหม่: ' + String(error.message || error)
          }
        : {
            success: false,
            error:
              (structureChanged
                ? 'เพิ่มแถว MC แล้ว แต่บันทึกรายการไม่สำเร็จ กรุณาโหลดตารางใหม่: '
                : '') + (error.message || String(error))
          };
    } finally {
      if (committed || structureChanged) invalidateRevenueCache_();
      if (locked) lock.releaseLock();
    }
  });
}

function bonusGetLogs(params, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    params = params || {};
    var result = getSystemLogs('', 2000, sessionToken);
    if (!result.success) return result;
    var search = String(params.search || '').toLowerCase();
    var rows = result.logs.filter(function (row) {
      return (
        row.action.indexOf('BONUS_') === 0 &&
        (!params.action || params.action === 'ALL' || row.action === params.action) &&
        (!search ||
          [row.user, row.action, row.details, row.sheetTarget]
            .join(' ')
            .toLowerCase()
            .indexOf(search) >= 0) &&
        (!params.startDate || row.timestamp.slice(0, 10) >= params.startDate) &&
        (!params.endDate || row.timestamp.slice(0, 10) <= params.endDate)
      );
    });
    var limit = Math.min(100, Math.max(10, Number(params.limit) || 25));
    var pages = Math.max(1, Math.ceil(rows.length / limit));
    var page = Math.min(pages, Math.max(1, Math.floor(Number(params.page) || 1)));
    return {
      success: true,
      logs: rows.slice((page - 1) * limit, page * limit),
      totalCount: rows.length,
      totalPages: pages,
      currentPage: page,
      note: 'ค้นหาจาก Log ระบบ 2,000 รายการล่าสุด'
    };
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  }
}

// Monthly commission policies. USD/Diamond is derived from a user's TikTok payout reference.
function bonusDefaultCommissionConfig_() {
  return {
    coinReferenceCoins: null,
    coinReferenceUSD: null,
    usdCny: null,
    referenceDiamonds: null,
    referenceUSD: null,
    usdPerDiamond: null,
    payoutReference: '',
    usdThb: null,
    fxSource: 'MANUAL',
    fxDate: '',
    revision: '',
    updatedBy: '',
    updatedAt: '',
    dailyBonusTiers: { MC: {}, VJ: {} },
    MC: {
      mode: 'TIER',
      tiers: [],
      monthlyTargets: [],
      stepDiamonds: 60000,
      thbPerStep: 150,
      percent: 0,
      maxPercent: 100,
      capAmount: null,
      capCurrency: 'THB',
      capPeriod: 'MONTH'
    },
    VJ: {
      mode: 'TIER',
      tiers: [],
      monthlyTargets: [],
      stepDiamonds: 30000,
      thbPerStep: 300,
      percent: 0,
      maxPercent: 100,
      capAmount: null,
      capCurrency: 'THB',
      capPeriod: 'MONTH'
    }
  };
}

function bonusValidateCommissionConfig_(input) {
  input = input || {};
  var out = bonusDefaultCommissionConfig_();
  function positive(value, label, max, optional) {
    if (optional && (value === '' || value == null)) return null;
    var number = Number(value);
    if (!isFinite(number) || number <= 0 || number > max)
      throw new Error(label + ' ต้องเป็นตัวเลขมากกว่า 0 และไม่เกิน ' + max);
    return number;
  }
  function nonnegative(value, label, max) {
    if (value === '' || value == null) throw new Error('กรุณากรอก ' + label);
    var number = Number(value);
    if (!isFinite(number) || number < 0 || number > max) throw new Error(label + ' ไม่ถูกต้อง');
    return number;
  }
  out.coinReferenceCoins = positive(input.coinReferenceCoins, 'Coin อ้างอิง', 1e12, true);
  out.coinReferenceUSD = positive(input.coinReferenceUSD, 'USD ของ Coin อ้างอิง', 1e9, true);
  if ((out.coinReferenceCoins == null) !== (out.coinReferenceUSD == null))
    throw new Error('กรอก Coin และ USD ของ Coin อ้างอิงให้ครบคู่');
  out.usdCny = positive(input.usdCny, 'หยวนต่อ 1 USD', 1000, true);
  out.referenceDiamonds = positive(input.referenceDiamonds, 'Diamond ในรายการอ้างอิง', 1e12, true);
  out.referenceUSD = positive(input.referenceUSD, 'USD หลัง TikTok แปลง', 1e9, true);
  if ((out.referenceDiamonds == null) !== (out.referenceUSD == null))
    throw new Error('กรุณากรอกทั้ง Diamond และ USD ของรายการอ้างอิง');
  if (out.referenceDiamonds != null && !Number.isInteger(out.referenceDiamonds))
    throw new Error('Diamond อ้างอิงต้องเป็นจำนวนเต็ม');
  out.usdPerDiamond = out.referenceDiamonds ? out.referenceUSD / out.referenceDiamonds : null;
  out.payoutReference = String(input.payoutReference || '')
    .trim()
    .slice(0, 300);
  out.usdThb = positive(input.usdThb, 'บาทต่อ 1 USD', 1000, true);
  out.fxSource = input.fxSource === 'EXCHANGERATE_API' ? 'EXCHANGERATE_API' : 'MANUAL';
  out.fxDate = String(input.fxDate || '').trim();
  if (out.fxDate && !/^\d{4}-\d{2}-\d{2}$/.test(out.fxDate))
    throw new Error('วันที่อัตราแลกเปลี่ยนไม่ถูกต้อง');
  if (out.fxDate) {
    var date = new Date(out.fxDate + 'T00:00:00Z');
    if (!isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== out.fxDate)
      throw new Error('วันที่อัตราแลกเปลี่ยนไม่มีอยู่จริง');
  }
  if (out.usdThb != null && !out.fxDate) throw new Error('กรุณาระบุวันที่อัตราแลกเปลี่ยน');
  ['MC', 'VJ'].forEach(function (kind) {
    var rule = input[kind] || {},
      dest = out[kind];
    if (
      ['TIER', 'PERCENT', 'TABLE', 'TARGET_PERCENT', 'COMBINED', 'COMBINED_TARGET'].indexOf(
        rule.mode
      ) < 0
    )
      throw new Error('รูปแบบค่าคอม ' + kind + ' ไม่ถูกต้อง');
    dest.mode = rule.mode;
    dest.stepDiamonds = positive(rule.stepDiamonds, 'ขั้น Diamond ' + kind, 1e12, false);
    if (!Number.isInteger(dest.stepDiamonds)) throw new Error('ขั้น Diamond ต้องเป็นจำนวนเต็ม');
    dest.thbPerStep = nonnegative(rule.thbPerStep, 'บาทต่อขั้น ' + kind, 1e9);
    dest.percent = nonnegative(rule.percent, 'เปอร์เซ็นต์ ' + kind, 100);
    dest.maxPercent = nonnegative(rule.maxPercent, 'เพดานเปอร์เซ็นต์ ' + kind, 100);
    dest.capAmount =
      rule.capAmount === '' || rule.capAmount == null
        ? null
        : nonnegative(rule.capAmount, 'เพดานเงิน ' + kind, 1e9);
    if (
      ['THB', 'USD'].indexOf(rule.capCurrency) < 0 ||
      ['DAY', 'MONTH'].indexOf(rule.capPeriod) < 0
    )
      throw new Error('หน่วยเพดานค่าคอมไม่ถูกต้อง');
    dest.capCurrency = rule.capCurrency;
    dest.capPeriod = rule.capPeriod;
    dest.tiers = rule.tiers && rule.tiers.length ? bonusValidateDailyTiers_(rule.tiers) : [];
    if (dest.mode === 'TABLE' && !dest.tiers.length)
      throw new Error('กรุณาตั้งขั้นโบนัส ' + kind + ' ในแท็บโบนัสรายวันตามยอด');
    dest.monthlyTargets =
      rule.monthlyTargets && rule.monthlyTargets.length
        ? bonusValidateMonthlyTargets_(rule.monthlyTargets)
        : [];
    if (
      (dest.mode === 'TARGET_PERCENT' || dest.mode === 'COMBINED_TARGET') &&
      !dest.monthlyTargets.length
    )
      throw new Error('กรุณาตั้งขั้นเป้าและเปอร์เซ็นต์รายเดือน');
    if (
      (dest.mode === 'PERCENT' ||
        dest.mode === 'TARGET_PERCENT' ||
        dest.mode === 'COMBINED' ||
        dest.mode === 'COMBINED_TARGET' ||
        dest.maxPercent < 100) &&
      (!out.usdPerDiamond || !out.usdThb)
    )
      throw new Error('การคิด/จำกัดค่าคอมเป็น % ต้องมีอัตรา TikTok และ USD → บาท');
    if (dest.capAmount != null && dest.capCurrency === 'USD' && !out.usdThb)
      throw new Error('เพดาน USD ต้องมีอัตรา USD → บาท');
  });
  out.dailyBonusTiers = { MC: {}, VJ: {} };
  ['MC', 'VJ'].forEach(function (kind) {
    var days = (input.dailyBonusTiers && input.dailyBonusTiers[kind]) || {};
    if (typeof days !== 'object' || Array.isArray(days))
      throw new Error('การตั้งค่าโบนัสรายวันไม่ถูกต้อง');
    Object.keys(days).forEach(function (day) {
      if (!/^(?:[1-9]|[12]\d|3[01])$/.test(day)) throw new Error('วันที่ของโบนัสรายวันไม่ถูกต้อง');
      out.dailyBonusTiers[kind][day] = bonusValidateDailyTiers_(days[day]);
    });
  });
  return out;
}

function bonusValidateDailyTiers_(tiers) {
  if (!Array.isArray(tiers) || !tiers.length || tiers.length > 50)
    throw new Error('กรุณากำหนดขั้นโบนัส 1–50 ขั้น');
  var seen = {};
  return tiers
    .map(function (row) {
      if (
        !row ||
        row.minDiamonds === '' ||
        row.minDiamonds == null ||
        row.amountTHB === '' ||
        row.amountTHB == null
      )
        throw new Error('กรอกยอด Diamond และโบนัสให้ครบทุกขั้น');
      var minimum = Number(row.minDiamonds),
        amount = Number(row.amountTHB);
      if (
        !Number.isSafeInteger(minimum) ||
        minimum < 0 ||
        minimum > 1e12 ||
        !isFinite(amount) ||
        amount < 0 ||
        amount > 1e9
      )
        throw new Error('ยอด Diamond หรือโบนัสของขั้นไม่ถูกต้อง');
      if (Math.abs(amount * 100 - Math.round(amount * 100)) > 0.00001)
        throw new Error('โบนัสกำหนดได้ไม่เกิน 2 ตำแหน่งทศนิยม');
      if (seen[minimum]) throw new Error('ยอด Diamond ของแต่ละขั้นต้องไม่ซ้ำกัน');
      seen[minimum] = true;
      return { minDiamonds: minimum, amountTHB: Math.round(amount * 100) / 100 };
    })
    .sort(function (a, b) {
      return a.minDiamonds - b.minDiamonds;
    });
}

function bonusDailyTierResult_(score, tiers) {
  var chosen = null,
    next = null;
  tiers.forEach(function (tier) {
    if (score >= tier.minDiamonds) chosen = tier;
    else if (!next) next = tier;
  });
  return {
    amountTHB: chosen ? chosen.amountTHB : 0,
    minimum: chosen ? chosen.minDiamonds : null,
    nextTierDiff: next ? next.minDiamonds - score : 0
  };
}

function bonusValidateMonthlyTargets_(tiers) {
  if (!Array.isArray(tiers) || !tiers.length || tiers.length > 50)
    throw new Error('กรุณากำหนดเป้ารายเดือน 1–50 ขั้น');
  var seen = {};
  return tiers
    .map(function (row) {
      if (
        !row ||
        row.minDiamonds === '' ||
        row.minDiamonds == null ||
        row.percent === '' ||
        row.percent == null
      )
        throw new Error('กรอกยอดเป้าและเปอร์เซ็นต์ให้ครบทุกขั้น');
      var minimum = Number(row.minDiamonds),
        percent = Number(row.percent);
      if (
        !Number.isSafeInteger(minimum) ||
        minimum < 0 ||
        minimum > 1e12 ||
        !isFinite(percent) ||
        percent < 0 ||
        percent > 100
      )
        throw new Error('เป้า Diamond ต้องเป็นจำนวนเต็ม และค่าคอมต้องอยู่ในช่วง 0–100%');
      if (seen[minimum]) throw new Error('ยอดเป้ารายเดือนต้องไม่ซ้ำกัน');
      seen[minimum] = true;
      return { minDiamonds: minimum, percent: percent };
    })
    .sort(function (a, b) {
      return a.minDiamonds - b.minDiamonds;
    });
}

function bonusMonthlyTargetResult_(diamonds, tiers) {
  var reached = null,
    next = null;
  tiers.forEach(function (tier) {
    if (diamonds >= tier.minDiamonds) reached = tier;
    else if (!next) next = tier;
  });
  return {
    percent: reached ? reached.percent : 0,
    reached: reached ? reached.minDiamonds : null,
    next: next ? next.minDiamonds : null,
    remaining: next ? Math.max(0, next.minDiamonds - diamonds) : 0
  };
}

function bonusSaveMonthlyTargets(
  targetSheetName,
  kind,
  tiers,
  enabled,
  expectedRevision,
  sessionToken
) {
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (['MC', 'VJ'].indexOf(kind) < 0 || typeof enabled !== 'boolean')
      throw new Error('ประเภทการตั้งค่าเป้ารายเดือนไม่ถูกต้อง');
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) throw new Error('ไม่พบชีตรายเดือน');
    var month = sheet.getName();
    var config = bonusReadCommissionConfig_(openAppSpreadsheet_(), month);
    if (String(expectedRevision || '') !== config.revision)
      throw new Error('การตั้งค่าถูกแก้ไขแล้ว กรุณารีเฟรชก่อนบันทึก');
    if (enabled) {
      config[kind].monthlyTargets = bonusValidateMonthlyTargets_(tiers);
      config[kind].mode = /^COMBINED/.test(config[kind].mode)
        ? 'COMBINED_TARGET'
        : 'TARGET_PERCENT';
    } else if (config[kind].mode === 'TARGET_PERCENT') config[kind].mode = 'TIER';
    else if (config[kind].mode === 'COMBINED_TARGET') config[kind].mode = 'COMBINED';
    config.expectedRevision = expectedRevision || '';
    var result = bonusSaveCommissionConfig(month, config, sessionToken);
    if (result.success)
      logSystemData_(
        'BONUS_MONTHLY_TARGETS',
        user.name || user.username,
        month,
        kind +
          ' ' +
          (enabled ? JSON.stringify(config[kind].monthlyTargets) : 'ยกเลิก % ตามเป้ารายเดือน'),
        'SUCCESS'
      );
    return result;
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  }
}

function bonusReadCommissionConfig_(ss, month) {
  var sheet = ss.getSheetByName('Bonus_Commission_Config');
  if (!sheet || sheet.getLastRow() < 2) return bonusDefaultCommissionConfig_();
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
  for (var i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0]).trim().toLowerCase() !== month.trim().toLowerCase()) continue;
    var saved = JSON.parse(rows[i][1]);
    var config = bonusValidateCommissionConfig_(saved);
    config.updatedBy = String(rows[i][2] || '');
    config.updatedAt = String(rows[i][3] || '');
    config.revision = config.updatedAt;
    return config;
  }
  return bonusDefaultCommissionConfig_();
}

function bonusSaveCommissionConfig(targetSheetName, payload, sessionToken) {
  var lock,
    acquired = false;
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    var monthSheet = getTargetSheet_(targetSheetName);
    if (!monthSheet) throw new Error('ไม่พบชีตรายเดือนที่เลือก');
    var month = monthSheet.getName();
    var config = bonusValidateCommissionConfig_(payload);
    var year = Number((month.match(/20\d{2}/) || [])[0]);
    var dayCount = new Date(year, getMonthIndexFromSheetName_(month) + 1, 0).getDate();
    ['MC', 'VJ'].forEach(function (kind) {
      Object.keys(config.dailyBonusTiers[kind]).forEach(function (day) {
        if (Number(day) > dayCount) throw new Error('วันที่ ' + day + ' ไม่มีในเดือนที่เลือก');
      });
    });
    if (JSON.stringify(config).length > 45000)
      throw new Error('จำนวนการตั้งค่ามากเกินไป กรุณาลดขั้นโบนัสที่ซ้ำกัน');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('มีการบันทึกพร้อมกัน กรุณาลองใหม่');
    acquired = true;
    var ss = openAppSpreadsheet_();
    var current = bonusReadCommissionConfig_(ss, month);
    if (String(payload.expectedRevision || '') !== current.revision)
      throw new Error('การตั้งค่าถูกแก้ไขแล้ว กรุณารีเฟรชก่อนบันทึก');
    var sheet = ss.getSheetByName('Bonus_Commission_Config');
    if (!sheet) {
      sheet = ss.insertSheet('Bonus_Commission_Config');
      sheet
        .getRange(1, 1, 1, 4)
        .setValues([['Month', 'Configuration JSON', 'Updated By', 'Updated At']]);
      sheet.setFrozenRows(1);
    }
    var target = sheet.getLastRow() + 1;
    if (sheet.getLastRow() > 1) {
      var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
      for (var i = rows.length - 1; i >= 0; i--) {
        if (String(rows[i][0]).trim().toLowerCase() === month.toLowerCase()) {
          target = i + 2;
          break;
        }
      }
    }
    var updatedAt = new Date().toISOString();
    sheet
      .getRange(target, 1, 1, 4)
      .setValues([[month, JSON.stringify(config), user.name || user.username, updatedAt]]);
    logSystemData_(
      'BONUS_COMMISSION_CONFIG',
      user.name || user.username,
      month,
      'ตั้งค่าคอม MC/VJ; USD/Diamond ' +
        (config.usdPerDiamond || 'ยังไม่กำหนด') +
        '; THB/USD ' +
        (config.usdThb || 'ยังไม่กำหนด') +
        '; ' +
        JSON.stringify({ MC: config.MC, VJ: config.VJ }),
      'SUCCESS'
    );
    return { success: true, message: 'บันทึกค่าคอมของ ' + month + ' แล้ว', revision: updatedAt };
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  } finally {
    if (lock && acquired) lock.releaseLock();
  }
}

function bonusSaveDailyBonusRule(
  targetSheetName,
  dayNumber,
  kind,
  tiers,
  expectedRevision,
  sessionToken
) {
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    if (['MC', 'VJ'].indexOf(kind) < 0) throw new Error('ประเภทโบนัสไม่ถูกต้อง');
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) throw new Error('ไม่พบชีตรายเดือน');
    var month = sheet.getName();
    var config = bonusReadCommissionConfig_(openAppSpreadsheet_(), month);
    if (String(expectedRevision || '') !== config.revision)
      throw new Error('การตั้งค่าถูกแก้ไขแล้ว กรุณารีเฟรชก่อนบันทึก');
    var parsed = tiers == null ? null : bonusValidateDailyTiers_(tiers);
    if (dayNumber === 'ALL') {
      config[kind].tiers = parsed || [];
      if (parsed && !/^COMBINED/.test(config[kind].mode)) config[kind].mode = 'TABLE';
      else if (config[kind].mode === 'TABLE') config[kind].mode = 'TIER';
    } else {
      var day = Number(dayNumber);
      var year = Number((month.match(/20\d{2}/) || [])[0]);
      var count = new Date(year, getMonthIndexFromSheetName_(month) + 1, 0).getDate();
      if (!Number.isInteger(day) || day < 1 || day > count)
        throw new Error('ไม่มีวันที่นี้ในเดือนที่เลือก');
      config.dailyBonusTiers = config.dailyBonusTiers || { MC: {}, VJ: {} };
      if (parsed) config.dailyBonusTiers[kind][String(day)] = parsed;
      else delete config.dailyBonusTiers[kind][String(day)];
    }
    config.expectedRevision = expectedRevision || '';
    var result = bonusSaveCommissionConfig(month, config, sessionToken);
    if (result.success)
      logSystemData_(
        'BONUS_DAILY_TIERS',
        user.name || user.username,
        month,
        kind +
          ' ' +
          (dayNumber === 'ALL' ? 'ทุกวัน' : 'วันที่ ' + dayNumber) +
          ' ' +
          (parsed ? JSON.stringify(parsed) : 'ยกเลิกขั้นเฉพาะ'),
        'SUCCESS'
      );
    return result;
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  }
}

function bonusGetFXRate(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var cache = CacheService.getScriptCache(),
      saved = cache.get('bonus_usd_thb_reference_v1');
    if (saved) return JSON.parse(saved);
    var response = UrlFetchApp.fetch('https://open.er-api.com/v6/latest/USD', {
      muteHttpExceptions: true
    });
    if (response.getResponseCode() !== 200)
      throw new Error('บริการอัตราแลกเปลี่ยนไม่พร้อมใช้งาน กรุณากรอกเรตจริงด้วยตนเอง');
    var json = JSON.parse(response.getContentText());
    if (
      json.result !== 'success' ||
      json.base_code !== 'USD' ||
      !json.rates ||
      !isFinite(Number(json.rates.THB)) ||
      Number(json.rates.THB) <= 0 ||
      !json.time_last_update_unix
    )
      throw new Error('ข้อมูลอัตราแลกเปลี่ยนไม่ถูกต้อง');
    var result = {
      success: true,
      usdThb: Number(json.rates.THB),
      date: new Date(Number(json.time_last_update_unix) * 1000).toISOString().slice(0, 10),
      source: 'EXCHANGERATE_API',
      provider: 'https://www.exchangerate-api.com'
    };
    cache.put('bonus_usd_thb_reference_v1', JSON.stringify(result), 21600);
    return result;
  } catch (error) {
    var detail = error.message || String(error);
    return {
      success: false,
      error: /permission|authorization|script.external_request|สิทธิ์|อนุญาต/i.test(detail)
        ? 'GAS ยังไม่ได้รับสิทธิ์เชื่อมต่อภายนอก ให้เจ้าของโปรเจกต์รัน authorizeChatUrlFetch_ ใน Apps Script แล้วอนุญาตสิทธิ์ จากนั้นอัปเดต Deployment และลองใหม่ หรือกรอกอัตรา THB/USD เองได้ทันที'
        : detail
    };
  }
}

function bonusApplyCommission_(rows, kind, config) {
  var rule = config[kind],
    fx = config.usdThb,
    payoutRate = config.usdPerDiamond;
  var used = {};
  var monthlyAccrual = Object.create(null);
  var monthlyTotals = Object.create(null);
  function personKey(row) {
    return String(row.name || '')
      .normalize('NFKC')
      .trim()
      .toLowerCase();
  }
  rows.forEach(function (row) {
    var key = personKey(row);
    monthlyTotals[key] = (monthlyTotals[key] || 0) + Number(row.diamonds || 0);
  });
  function cents(value) {
    return Math.round((value + 1e-9) * 100) / 100;
  }
  return rows
    .slice()
    .sort(function (a, b) {
      return a.day - b.day || String(a.team).localeCompare(String(b.team));
    })
    .map(function (original) {
      var row = Object.assign({}, original),
        score = Number(row.diamonds || 0);
      var grossUSD = payoutRate ? score * payoutRate : null;
      var grossTHB = grossUSD != null && fx ? grossUSD * fx : null;
      var tier = Math.floor(score / rule.stepDiamonds);
      var dailyTiers =
        config.dailyBonusTiers &&
        config.dailyBonusTiers[kind] &&
        config.dailyBonusTiers[kind][String(row.day)];
      var combined = rule.mode === 'COMBINED' || rule.mode === 'COMBINED_TARGET';
      var activeTiers =
        dailyTiers ||
        ((rule.mode === 'TABLE' || combined) && rule.tiers && rule.tiers.length
          ? rule.tiers
          : null);
      var dailyTier = activeTiers ? bonusDailyTierResult_(score, activeTiers) : null;
      var monthlyTarget =
        rule.mode === 'TARGET_PERCENT' || rule.mode === 'COMBINED_TARGET'
          ? bonusMonthlyTargetResult_(monthlyTotals[personKey(row)] || 0, rule.monthlyTargets)
          : null;
      var requested = dailyTier
        ? dailyTier.amountTHB
        : monthlyTarget
          ? grossTHB == null
            ? null
            : (grossTHB * monthlyTarget.percent) / 100
          : rule.mode === 'PERCENT'
            ? grossTHB == null
              ? null
              : (grossTHB * rule.percent) / 100
            : tier * rule.thbPerStep;
      var dailyRequested = combined
        ? dailyTier
          ? dailyTier.amountTHB
          : tier * rule.thbPerStep
        : 0;
      var monthlyRequested = 0;
      if (combined) {
        if (grossTHB == null)
          throw new Error(
            'กรุณาตั้งอัตราแปลง TikTok และ USD → บาทก่อนใช้ค่าคอมรายเดือน + โบนัสรายวัน'
          );
        var pct = monthlyTarget ? monthlyTarget.percent : rule.percent;
        var accrualKey = personKey(row),
          before = monthlyAccrual[accrualKey] || 0;
        var after = before + (grossTHB * pct) / 100;
        monthlyAccrual[accrualKey] = after;
        monthlyRequested =
          (Math.round((after + 1e-9) * 100) - Math.round((before + 1e-9) * 100)) / 100;
        requested = dailyRequested + monthlyRequested;
      }
      if (requested == null) throw new Error('ยังไม่มีอัตราแปลงสำหรับค่าคอมแบบเปอร์เซ็นต์');
      var payableCents = Math.round((requested + 1e-9) * 100);
      if (grossTHB != null)
        payableCents = Math.min(
          payableCents,
          Math.floor(((grossTHB * rule.maxPercent) / 100 + 1e-9) * 100)
        );
      var cap =
        rule.capAmount == null ? null : rule.capAmount * (rule.capCurrency === 'USD' ? fx : 1);
      var key = personKey(row) + '|' + (rule.capPeriod === 'DAY' ? row.day : 'MONTH');
      if (cap != null)
        payableCents = Math.min(
          payableCents,
          Math.max(0, Math.floor((cap + 1e-9) * 100) - (used[key] || 0))
        );
      payableCents = Math.max(0, payableCents);
      var payable = payableCents / 100;
      used[key] = (used[key] || 0) + payableCents;
      row.bonus = payable;
      if (combined) {
        // Apply existing combined caps once; allocate the daily part first, then the monthly part.
        row.dailyBonusTHB = Math.min(payable, cents(dailyRequested));
        row.monthlyCommissionTHB = cents(payable - row.dailyBonusTHB);
        row.dailyBonusUSD = fx ? cents(row.dailyBonusTHB / fx) : null;
        row.monthlyCommissionUSD = fx ? cents(row.monthlyCommissionTHB / fx) : null;
        row.requestedDailyBonusTHB = cents(dailyRequested);
        row.requestedMonthlyCommissionTHB = monthlyRequested;
        row.monthlyCommissionPercent = monthlyTarget ? monthlyTarget.percent : rule.percent;
        row.combinedCommission = true;
      }
      row.bonusUSD = fx ? cents(payable / fx) : null;
      row.grossCNY = grossUSD != null && config.usdCny ? cents(grossUSD * config.usdCny) : null;
      row.bonusCNY = fx && config.usdCny ? cents((payable / fx) * config.usdCny) : null;
      row.grossUSD = grossUSD == null ? null : cents(grossUSD);
      row.grossTHB = grossTHB == null ? null : cents(grossTHB);
      row.effectivePercent =
        grossTHB > 0 ? Math.round((payable / grossTHB) * 1000000) / 10000 : null;
      row.capped = payable + 0.005 < requested;
      row.tier = dailyTier
        ? (dailyTiers ? 'ขั้นเฉพาะวันที่ ' + row.day : 'ขั้นโบนัสรายวัน') +
          (dailyTier.minimum == null
            ? ' · ยังไม่ถึงขั้นต่ำ'
            : ' · ≥ ' + dailyTier.minimum.toLocaleString() + ' 💎')
        : monthlyTarget
          ? monthlyTarget.percent + '% ตามเป้ารายเดือน'
          : rule.mode === 'PERCENT'
            ? rule.percent + '% (เพดาน ' + rule.maxPercent + '%)'
            : 'Tier ' + tier;
      row.nextTierDiff = dailyTier
        ? dailyTier.nextTierDiff
        : monthlyTarget
          ? monthlyTarget.remaining
          : rule.mode === 'TIER'
            ? (tier + 1) * rule.stepDiamonds - score
            : 0;
      if (combined) {
        row.tier =
          'รายเดือน ' +
          row.monthlyCommissionPercent +
          '% + ' +
          (dailyTier
            ? 'ขั้นรายวัน ≥ ' + (dailyTier.minimum == null ? 'ยังไม่ถึงขั้นต่ำ' : dailyTier.minimum)
            : 'รายวัน Tier ' + tier);
        row.nextTierDiff = dailyTier
          ? dailyTier.nextTierDiff
          : (tier + 1) * rule.stepDiamonds - score;
      }
      row.dailyTierOverride = !!dailyTiers;
      if (monthlyTarget) {
        row.monthlyActualDiamonds = monthlyTotals[personKey(row)] || 0;
        row.monthlyTargetPercent = monthlyTarget.percent;
        row.monthlyTargetReached = monthlyTarget.reached;
        row.monthlyNextTarget = monthlyTarget.next;
        row.monthlyTargetRemaining = monthlyTarget.remaining;
      }
      return row;
    });
}

/** Fetch only server-derived VJ profile URLs, in bounded batches; failures never block bonus data. */
function bonusGetPersonImages(targetSheetName, offset, sessionToken) {
  try {
    requireRole_(sessionToken, 'ADMIN');
    var summary = getSummaryData(targetSheetName, sessionToken);
    if (!summary.success) throw new Error(summary.error || 'อ่านรายชื่อไม่สำเร็จ');
    var people = summary.allVJsDetailed || [];
    var start = Math.max(0, Math.floor(Number(offset) || 0));
    var end = Math.min(start + 8, people.length),
      images = {},
      unavailable = [];
    var cache = CacheService.getScriptCache();
    for (var i = start; i < end; i++) {
      var person = people[i],
        url = String(person.profilePic || '');
      if (typeof featResolveImageRef_ === 'function') url = featResolveImageRef_(url);
      if (/^data:image\/(png|jpeg|webp);base64,/.test(url)) {
        // Photo uploaded on the profile page (Features.gs): already an inline image.
        images[String(person.vjName || '').normalize('NFKC').trim().toLowerCase()] = url;
        continue;
      }
      if (!/^https:\/\//i.test(url)) continue;
      var key =
        'bonus_img_' +
        Utilities.base64EncodeWebSafe(
          Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, url)
        ).substring(0, 40);
      var saved = cache.get(key),
        image = '';
      if (saved && saved !== 'FAILED') image = saved;
      else if (!saved) {
        try {
          var response = UrlFetchApp.fetch(url, {
            muteHttpExceptions: true,
            followRedirects: true
          });
          var blob = response.getBlob(),
            mime = String(blob.getContentType() || '')
              .split(';')[0]
              .toLowerCase();
          if (
            response.getResponseCode() !== 200 ||
            ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].indexOf(mime) < 0
          )
            throw new Error('Image unavailable');
          var bytes = blob.getBytes();
          if (bytes.length > 450000) throw new Error('Image too large');
          image = 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes);
          if (image.length < 90000) cache.put(key, image, 21600);
        } catch (error) {
          cache.put(key, 'FAILED', 600);
        }
      }
      if (image)
        images[
          String(person.vjName || '')
            .normalize('NFKC')
            .trim()
            .toLowerCase()
        ] = image;
      else unavailable.push(person.vjName);
    }
    return {
      success: true,
      images: images,
      unavailable: unavailable,
      nextOffset: end < people.length ? end : null
    };
  } catch (error) {
    return { success: false, error: error.message || String(error), images: {} };
  }
}

/** ADMIN is an MC viewer/operator. Team Data A=team, F=assigned MC; no client-supplied identity. */
function mcAccessScope_(user) {
  if (appRequest_ && appRequest_.scope) return appRequest_.scope;
  if (!user || ['ADMIN', 'SUPER_ADMIN', 'VJ', 'OP'].indexOf(user.role) < 0)
    throw new Error('ไม่มีสิทธิ์ใช้งาน');
  var scope = {
    all: user.role === 'SUPER_ADMIN',
    teams: Object.create(null),
    identities: [],
    opNames: []
  };
  [user.name, user.username].forEach(function (name) {
    var key = accessIdentityKey_(name);
    if (key && scope.identities.indexOf(key) < 0) scope.identities.push(key);
  });
  if (scope.all) {
    if (appRequest_) appRequest_.scope = scope;
    return scope;
  }
  if (user.role === 'VJ') {
    scope.vj = true;
    scope.vjKey = getRevenueVJBinding_(user);
    if (appRequest_) appRequest_.scope = scope;
    return scope;
  }
  var ss = openAppSpreadsheet_();
  // Accounts explicitly marked Is_OP can have a base ADMIN role in Admin_Users.
  // On OP pages, honor their OP-specific assignment instead of looking for an
  // MC assignment in Team Data. SUPER_ADMIN remains full-access above.
  if (isOPAccountForScope_(ss, user)) {
    // Explicit OP account scopes are managed by SUPER_ADMIN. When a record exists,
    // it is authoritative; legacy name-based assignments are used only until setup.
    var accountAccess = readOPAccountAccess_(ss, String(user.username || ''));
    if (accountAccess) {
      if (!accountAccess.active)
        throw new Error('บัญชี OP นี้ถูกปิดใช้งาน กรุณาติดต่อ SUPER_ADMIN');
      scope.op = true;
      scope.opConfigured = true;
      scope.opPages = accountAccess.pages;
      scope.opVJKeys = accountAccess.vjKeys;
      scope.opNames = [accessIdentityKey_(accountAccess.opName)];
      accountAccess.teams.forEach(function (team) {
        var key = teamTikTokLookupKey_(team);
        if (key) scope.teams[key] = true;
      });
      if (appRequest_) appRequest_.scope = scope;
      return scope;
    }
    // OP sees only teams currently assigned to their login/display identity.
    // Read the config sheet without creating or modifying it during authorization.
    var opSheet = ss.getSheetByName('OP_Team_Config');
    if (opSheet && opSheet.getLastRow() > 1) {
      opSheet
        .getRange(2, 1, opSheet.getLastRow() - 1, 6)
        .getValues()
        .forEach(function (row) {
          var team = String(row[0] || '').trim(),
            name = String(row[1] || '').trim();
          var active =
            row[3] === '' ||
            row[3] === true ||
            /^(true|yes|y|1|active)$/i.test(String(row[3] || '').trim());
          if (!team || !name || !active || scope.identities.indexOf(accessIdentityKey_(name)) < 0)
            return;
          var key = teamTikTokLookupKey_(team);
          if (key) scope.teams[key] = true;
          var opKey = accessIdentityKey_(name);
          if (scope.opNames.indexOf(opKey) < 0) scope.opNames.push(opKey);
        });
    }
    // Legacy/self-only fallback: if no OP_Team_Config assignment exists yet,
    // derive this account's own OP name and teams from its saved metadata rows.
    // This grants access only to rows whose OP column matches this login/name;
    // it does not expose other OPs or unrelated teams.
    if (!scope.opNames.length) {
      scope.identities.forEach(function (identity) {
        if (scope.opNames.indexOf(identity) < 0) scope.opNames.push(identity);
      });
      var metadata = ss.getSheetByName('ACEB_Export_Metadata');
      if (metadata && metadata.getLastRow() > 1) {
        var metadataRows = metadata
          .getRange(2, 1, metadata.getLastRow() - 1, Math.min(11, metadata.getLastColumn()))
          .getDisplayValues();
        metadataRows.forEach(function (row) {
          var savedOP = accessIdentityKey_(row[6]),
            team = String(row[2] || '').trim();
          if (!savedOP || scope.identities.indexOf(savedOP) < 0 || !team) return;
          var teamKey = teamTikTokLookupKey_(team);
          if (teamKey) scope.teams[teamKey] = true;
          if (scope.opNames.indexOf(savedOP) < 0) scope.opNames.push(savedOP);
        });
      }
    }
    scope.op = true;
    if (appRequest_) appRequest_.scope = scope;
    return scope;
  }
  var assignments = readMCStudioAssignments_(ss);
  var sheet = ss.getSheetByName('Team Data');
  if (sheet)
    sheet
      .getDataRange()
      .getDisplayValues()
      .forEach(function (row, index) {
        if (!row[0] || isTeamDataHeaderRow_(row, index)) return;
        var key = teamTikTokLookupKey_(row[0]),
          assigned = assignments[key];
        if (
          assigned
            ? !!assigned.mcUsername &&
              accessIdentityKey_(assigned.mcUsername) === accessIdentityKey_(user.username)
            : scope.identities.indexOf(accessIdentityKey_(row[5])) >= 0
        )
          scope.teams[key] = true;
      });
  if (appRequest_) appRequest_.scope = scope;
  return scope;
}
function accessIdentityKey_(name) {
  return String(name || '')
    .normalize('NFKC')
    .trim()
    .toLowerCase();
}
function meaningfulTikTokId_(value) {
  var id = String(value == null ? '' : value)
    .normalize('NFKC')
    .trim();
  return !id || /^(?:-|—|–|n\/?a|none|null|undefined)$/i.test(id) ? '' : id;
}
function opVJAccessKey_(tiktokId, vjName) {
  return accessIdentityKey_(meaningfulTikTokId_(tiktokId) || vjName || '');
}
function isOPAccountForScope_(ss, user) {
  if (!user) return false;
  if (user.role === 'OP') return true;
  if (user.role !== 'ADMIN') return false;
  // An explicit SUPER_ADMIN-managed access record is authoritative even if
  // the Is_OP helper flag was not set on the Admin_Users row.
  if (readOPAccountAccess_(ss, String(user.username || ''))) return true;
  var sheet = ss && ss.getSheetByName('Admin_Users');
  if (!sheet || sheet.getLastRow() < 2) return false;
  var columns = adminUsersColumns_(sheet);
  if (!columns.isOp || !columns.username) return false;
  var loginRange = sheet.getRange(2, columns.username, sheet.getLastRow() - 1, 1);
  var cell = loginRange
    .createTextFinder(String(user.username || ''))
    .matchCase(false)
    .matchEntireCell(true)
    .findNext();
  return !!(
    cell && isOPFlagEnabled_(sheet.getRange(cell.getRow(), columns.isOp).getDisplayValue())
  );
}
function mcCanSeeTeam_(scope, team) {
  return scope.all || !!scope.teams[teamTikTokLookupKey_(team)];
}
function mcCanSeeVJ_(scope, vjName, team, tiktokId) {
  if (!mcCanSeeTeam_(scope, team)) return false;
  if (!scope || !scope.opConfigured) return true;
  var keys = scope.opVJKeys || [];
  if (!keys.length) return false;
  var nameKey = accessIdentityKey_(vjName),
    idKey = accessIdentityKey_(meaningfulTikTokId_(tiktokId));
  return (nameKey && keys.indexOf(nameKey) >= 0) || (idKey && keys.indexOf(idKey) >= 0);
}
function requireOPPage_(sessionToken, page) {
  var user = requireRole_(sessionToken, 'OP_READ'),
    scope = mcAccessScope_(user);
  if (scope.opConfigured && scope.opPages.indexOf(page) < 0)
    throw new Error('บัญชีนี้ไม่มีสิทธิ์เข้าถึงส่วนนี้');
  return { user: user, scope: scope };
}
function requireMCTeam_(user, team) {
  var scope = mcAccessScope_(user);
  if (!mcCanSeeTeam_(scope, team))
    throw new Error('ไม่มีสิทธิ์เข้าถึงทีมนี้ กรุณาให้ SUPER_ADMIN กำหนดทีมใน Team Data คอลัมน์ F');
  return scope;
}
function scopedTeamMap_(map, scope) {
  var out = {};
  Object.keys(map || {}).forEach(function (key) {
    if (mcCanSeeTeam_(scope, key)) out[key] = map[key];
  });
  return out;
}

/** Daily submission is intentionally available for every team in the selected monthly sheet. */
function getDailyEntrySetup(targetSheetName, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return withMCPageRequest_('form', sessionToken, function () {
      return getDailyEntrySetupImpl_(targetSheetName, sessionToken);
    });
  });
}
function getDailyEntrySetupImpl_(targetSheetName, sessionToken) {
  try {
    requireDailyEntryAdmin_(sessionToken);
    requireMCPage_(sessionToken, 'form');
    var result = getInitialData(targetSheetName, sessionToken);
    if (!result.success) return result;
    var sheet = getTargetSheet_(result.sheetName),
      ss = openAppSpreadsheet_();
    result.dailyEntryTeams = getActiveMonthlyTeamNames_(sheet, ss);
    // This endpoint supplies the daily submission page only. It does not grant access
    // to admin settings or broaden the team's report/revenue authorization.
    result.teams = result.dailyEntryTeams.slice();
    result.dailyEntryTeamAccounts = {};
    var accounts = getLiveAccountDataFromTeamData_(ss);
    result.dailyEntryTeams.forEach(function (team) {
      result.dailyEntryTeamAccounts[team] = getTeamTikTokIds_(accounts, team);
    });
    return result;
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  }
}
function requireDailyEntryTeam_(sheet, team) {
  if (!sheet) throw new Error('ไม่พบชีตรายเดือนที่เลือก');
  var key = teamTikTokLookupKey_(team);
  var found = getMonthlyTeamNameList_(sheet).filter(function (name) {
    return teamTikTokLookupKey_(name) === key;
  })[0];
  if (!key || !found) throw new Error('เลือกทีมที่มีอยู่ในชีตรายเดือนนี้เท่านั้น');
  if (isTeamDissolved_(openAppSpreadsheet_(), found))
    throw new Error('ทีมนี้ถูกยุบแล้ว จึงไม่สามารถกรอกหรือบันทึกยอดได้');
  return found;
}
function requireDailyEntryDay_(sheet, day) {
  var number = Number(day),
    year = Number((sheet.getName().match(/20\d{2}/) || [])[0]);
  var count = new Date(year, getMonthIndexFromSheetName_(sheet.getName()) + 1, 0).getDate();
  if (!Number.isInteger(number) || number < 1 || number > count)
    throw new Error('วันที่ไม่ถูกต้องสำหรับเดือนที่เลือก');
}

/** Default team assignments; daily saved metadata remains the historical source. */
function readMCStudioAssignments_(ss) {
  if (appRequest_ && appRequest_.assignments) return appRequest_.assignments;
  var sheet = ss.getSheetByName('Team_MC_Studio_Settings'),
    map = Object.create(null);
  if (sheet && sheet.getLastRow() > 1)
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, 6)
      .getDisplayValues()
      .forEach(function (row, index) {
        var key = teamTikTokLookupKey_(row[0]);
        if (!key) return;
        var studio = String(row[3]).trim() === '' ? null : Number(row[3]);
        map[key] = {
          team: row[0],
          mcUsername: String(row[1] || ''),
          mc: String(row[2] || ''),
          studio: Number.isInteger(studio) && studio >= 0 && studio <= 9999 ? studio : null,
          revision: String(row[4] || ''),
          row: index + 2
        };
      });
  if (appRequest_) appRequest_.assignments = map;
  return map;
}
function getMCStudioAccounts_(ss) {
  var sheet = ss.getSheetByName('Admin_Users');
  if (!sheet || sheet.getLastRow() < 2) return [];
  var count = sheet.getLastRow() - 1,
    users = sheet.getRange(2, 1, count, 1).getDisplayValues(),
    details = sheet.getRange(2, 3, count, 2).getDisplayValues();
  return users
    .map(function (row, i) {
      return {
        username: String(row[0] || '').trim(),
        name: String(details[i][0] || row[0] || '').trim(),
        role: normalizeRole_(details[i][1])
      };
    })
    .filter(function (user) {
      return user.username && user.name && ['ADMIN', 'SUPER_ADMIN'].indexOf(user.role) >= 0;
    });
}
function getMCStudioSettings(targetSheetName, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) throw new Error('ไม่พบชีตรายเดือน');
    var ss = openAppSpreadsheet_(),
      assignments = readMCStudioAssignments_(ss),
      master = ss.getSheetByName('Team Data'),
      defaults = Object.create(null);
    if (master && master.getLastRow())
      master
        .getRange(1, 1, master.getLastRow(), 6)
        .getDisplayValues()
        .forEach(function (row, index) {
          if (!isTeamDataHeaderRow_(row, index))
            defaults[teamTikTokLookupKey_(row[0])] = String(row[5] || '').trim();
        });
    var accounts = getMCStudioAccounts_(ss);
    var teams = getMonthlyTeamNameList_(sheet).map(function (team) {
      var saved = assignments[teamTikTokLookupKey_(team)],
        mc = defaults[teamTikTokLookupKey_(team)] || '';
      var matches = accounts.filter(function (user) {
        return (
          accessIdentityKey_(user.name) === accessIdentityKey_(mc) ||
          accessIdentityKey_(user.username) === accessIdentityKey_(mc)
        );
      });
      return saved
        ? {
            team: team,
            mcUsername: saved.mcUsername,
            mc: saved.mc,
            studio: saved.studio,
            revision: saved.revision
          }
        : {
            team: team,
            mcUsername: matches.length === 1 ? matches[0].username : '',
            mc: mc,
            studio: null,
            revision: ''
          };
    });
    return {
      success: true,
      sheetName: sheet.getName(),
      teams: teams,
      mcOptions: accounts,
      studioOptions: readStudioRegistry_(ss)
    };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  }
}
function saveMCStudioAssignment(payload, sessionToken) {
  var lock,
    locked = false;
  try {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
    payload = payload || {};
    var month = getTargetSheet_(payload.sheetName),
      team = requireDailyEntryTeam_(month, payload.team);
    var studio =
      payload.studio == null || String(payload.studio).trim() === ''
        ? null
        : Number(payload.studio);
    if (studio != null && (!Number.isInteger(studio) || studio < 0 || studio > 9999))
      throw new Error('Studio ต้องเป็นหมายเลขห้องที่มีอยู่ในระบบ หรือเว้นว่าง');
    var ss = openAppSpreadsheet_();
    var username = String(payload.mcUsername || '').trim(),
      accounts = getMCStudioAccounts_(ss),
      mc = null;
    if (username) {
      var matches = accounts.filter(function (user) {
        return accessIdentityKey_(user.username) === accessIdentityKey_(username);
      });
      if (matches.length !== 1) throw new Error('ไม่พบบัญชี MC ที่เลือก กรุณาโหลดข้อมูลใหม่');
      mc = matches[0];
      if (
        accounts.filter(function (user) {
          return accessIdentityKey_(user.name) === accessIdentityKey_(mc.name);
        }).length > 1
      )
        throw new Error('ชื่อแสดงผล MC ซ้ำกับบัญชีอื่น กรุณาใช้ชื่อแสดงผลที่ไม่ซ้ำก่อนจัดทีม');
      if (/^[=+@-]/.test(mc.name) || /[\r\n\t]/.test(mc.name))
        throw new Error('ชื่อ MC ไม่ถูกต้องสำหรับบันทึกลงชีต');
    }
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('กำลังบันทึกพร้อมกัน กรุณาลองใหม่');
    locked = true;
    if (
      studio != null &&
      !readStudioRegistry_(ss).some(function (room) {
        return room.id === studio && room.enabled;
      })
    )
      throw new Error('Studio นี้ปิดใช้งาน กรุณาเลือกห้องอื่น');
    var assignments = readMCStudioAssignments_(ss),
      current = assignments[teamTikTokLookupKey_(team)];
    if (String(payload.expectedRevision || '') !== (current ? current.revision : ''))
      throw new Error('การจัด MC/Studio ถูกแก้ไขแล้ว กรุณาโหลดข้อมูลใหม่');
    var master = ss.getSheetByName('Team Data');
    if (!master || !master.getLastRow())
      throw new Error('ไม่พบทีมใน Team Data กรุณาเพิ่มข้อมูลทีมก่อน');
    var rows = master.getRange(1, 1, master.getLastRow(), 6).getDisplayValues(),
      indices = [];
    rows.forEach(function (row, index) {
      if (
        !isTeamDataHeaderRow_(row, index) &&
        teamTikTokLookupKey_(row[0]) === teamTikTokLookupKey_(team)
      )
        indices.push(index + 1);
    });
    if (!indices.length) throw new Error('ไม่พบทีมใน Team Data กรุณาเพิ่มข้อมูลทีมก่อน');
    var settings = ss.getSheetByName('Team_MC_Studio_Settings');
    if (!settings) {
      settings = ss.insertSheet('Team_MC_Studio_Settings');
      settings.appendRow(['Team', 'MC_Username', 'MC_Name', 'Studio', 'Revision', 'Updated_By']);
      settings.setFrozenRows(1);
    }
    var revision = new Date().toISOString() + '_' + Utilities.getUuid();
    settings
      .getRange(current ? current.row : settings.getLastRow() + 1, 1, 1, 6)
      .setValues([
        [
          team,
          mc ? mc.username : '',
          mc ? mc.name : '',
          studio == null ? '' : studio,
          revision,
          actor.username || actor.name
        ]
      ]);
    appPatchCells_(
      master,
      indices.map(function (row) {
        return { row: row, col: 6, value: mc ? mc.name : '' };
      })
    );
    logSystemData_(
      'TEAM_MC_STUDIO_ASSIGN',
      actor.name || actor.username,
      month.getName(),
      'ทีม ' +
        team +
        ' · MC ' +
        (mc ? mc.name : 'ยังไม่กำหนด') +
        ' · Studio ' +
        (studio == null ? 'ยังไม่กำหนด' : studio),
      'SUCCESS'
    );
    invalidateRevenueCache_();
    return { success: true, message: 'บันทึก MC ประจำทีมและ Studio แล้ว', revision: revision };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  } finally {
    if (locked) lock.releaseLock();
  }
}

function getSavedDailyMC_(ss, month, team, day) {
  var sheet = ss.getSheetByName('ACEB_Export_Metadata');
  if (!sheet || sheet.getLastRow() < 2) return '';
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 8).getDisplayValues();
  for (var i = rows.length - 1; i >= 0; i--)
    if (
      accessIdentityKey_(rows[i][0]) === accessIdentityKey_(month) &&
      Number(rows[i][1]) === Number(day) &&
      teamTikTokLookupKey_(rows[i][2]) === teamTikTokLookupKey_(team)
    )
      return String(rows[i][7] || '').trim();
  return '';
}

function readStudioRegistry_(ss, includeArchived) {
  var map = Object.create(null);
  for (var id = 0; id <= 10; id++)
    map[id] = {
      id: id,
      name: 'Live Studio ' + id,
      enabled: true,
      archived: false,
      note: '',
      revision: ''
    };
  var sheet = ss.getSheetByName('Studio_Settings');
  if (sheet && sheet.getLastRow() > 1)
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, 7)
      .getDisplayValues()
      .forEach(function (row, index) {
        var id = Number(row[0]);
        if (String(row[0]).trim() === '' || !Number.isSafeInteger(id) || id < 0 || id > 9999)
          return;
        var archived = /^true$|^1$/i.test(String(row[6] || '').trim());
        map[id] = {
          id: id,
          name: String(row[1] || 'Live Studio ' + id),
          enabled: !archived && !/^false$|^0$/i.test(String(row[2]).trim()),
          archived: archived,
          note: String(row[3] || ''),
          revision: String(row[4] || ''),
          row: index + 2
        };
      });
  return Object.keys(map)
    .map(function (key) {
      return map[key];
    })
    .filter(function (room) {
      return includeArchived || !room.archived;
    })
    .sort(function (a, b) {
      return a.id - b.id;
    });
}
function validateStudioText_(name, note) {
  if (
    !name ||
    name.length > 80 ||
    note.length > 500 ||
    /[\r\n\t]/.test(name) ||
    /^[=+@]/.test(name) ||
    /^[=+@]/.test(note)
  )
    throw new Error(
      'กรอกชื่อ Studio 1–80 ตัวอักษร และหมายเหตุไม่เกิน 500 ตัวอักษร โดยไม่ขึ้นต้นเป็นสูตร'
    );
}
function writeStudioSetting_(ss, room, user) {
  var sheet = ss.getSheetByName('Studio_Settings');
  if (!sheet) {
    sheet = ss.insertSheet('Studio_Settings');
    sheet.appendRow(['Studio_ID', 'Name', 'Enabled', 'Note', 'Revision', 'Updated_By', 'Archived']);
    sheet.setFrozenRows(1);
  } else sheet.getRange(1, 7).setValue('Archived');
  var revision = new Date().toISOString() + '_' + Utilities.getUuid();
  sheet
    .getRange(room.row || sheet.getLastRow() + 1, 1, 1, 7)
    .setValues([
      [
        room.id,
        room.name,
        !!room.enabled,
        room.note || '',
        revision,
        user.username || user.name,
        !!room.archived
      ]
    ]);
  return revision;
}

function getStudioSettings(targetSheetName, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var month = getTargetSheet_(targetSheetName);
    if (!month) throw new Error('ไม่พบชีตรายเดือน');
    var ss = openAppSpreadsheet_(),
      rooms = readStudioRegistry_(ss),
      assignments = readMCStudioAssignments_(ss);
    var teams = getMonthlyTeamNameList_(month);
    rooms.forEach(function (room) {
      room.teams = teams.filter(function (team) {
        var assigned = assignments[teamTikTokLookupKey_(team)];
        return assigned && assigned.studio === room.id;
      });
    });
    return { success: true, sheetName: month.getName(), studios: rooms };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  }
}
function saveStudioSetting(payload, sessionToken) {
  var lock,
    locked = false;
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    payload = payload || {};
    var id = Number(payload.id),
      name = String(payload.name || '').trim(),
      note = String(payload.note || '').trim();
    if (
      payload.id == null ||
      String(payload.id).trim() === '' ||
      !Number.isSafeInteger(id) ||
      id < 0 ||
      id > 9999
    )
      throw new Error('Studio ID ไม่ถูกต้อง');
    validateStudioText_(name, note);
    if (typeof payload.enabled !== 'boolean') throw new Error('สถานะ Studio ไม่ถูกต้อง');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('กำลังบันทึกพร้อมกัน กรุณาลองใหม่');
    locked = true;
    var ss = openAppSpreadsheet_(),
      current = readStudioRegistry_(ss).filter(function (room) {
        return room.id === id;
      })[0];
    if (!current) throw new Error('ไม่พบ Studio นี้หรือถูกนำออกแล้ว กรุณาใช้ปุ่มเพิ่ม Studio ใหม่');
    if (String(payload.expectedRevision || '') !== current.revision)
      throw new Error('Studio นี้ถูกแก้ไขแล้ว กรุณาโหลดข้อมูลใหม่');
    var revision = writeStudioSetting_(
      ss,
      {
        id: id,
        name: name,
        note: note,
        enabled: payload.enabled,
        row: current.row,
        archived: false
      },
      user
    );
    logSystemData_(
      'STUDIO_SETTINGS',
      user.name || user.username,
      'Studio_Settings',
      'Studio ' + id + ' · ' + name + ' · ' + (payload.enabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน'),
      'SUCCESS'
    );
    return {
      success: true,
      message: 'บันทึกการตั้งค่า Studio ' + id + ' แล้ว',
      revision: revision
    };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  } finally {
    if (locked) lock.releaseLock();
  }
}
function addStudioSetting(payload, sessionToken) {
  var lock,
    locked = false;
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN');
    payload = payload || {};
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('กำลังบันทึกพร้อมกัน กรุณาลองใหม่');
    locked = true;
    var ss = openAppSpreadsheet_(),
      all = readStudioRegistry_(ss, true),
      id =
        all.reduce(function (max, room) {
          return Math.max(max, room.id);
        }, -1) + 1;
    if (id > 9999) throw new Error('หมายเลข Studio เต็มแล้ว');
    var name = String(payload.name || '').trim() || 'Live Studio ' + id,
      note = String(payload.note || '').trim();
    validateStudioText_(name, note);
    var revision = writeStudioSetting_(
      ss,
      { id: id, name: name, note: note, enabled: true, archived: false },
      user
    );
    logSystemData_(
      'STUDIO_ADD',
      user.name || user.username,
      'Studio_Settings',
      'เพิ่ม Studio ' + id + ' · ' + name,
      'SUCCESS'
    );
    return {
      success: true,
      message: 'เพิ่ม ' + name + ' (#' + id + ') แล้ว',
      id: id,
      revision: revision
    };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  } finally {
    if (locked) lock.releaseLock();
  }
}
function archiveStudioSetting(studioId, expectedRevision, sessionToken) {
  var lock,
    locked = false;
  try {
    var user = requireRole_(sessionToken, 'SUPER_ADMIN'),
      id = Number(studioId);
    if (
      studioId == null ||
      String(studioId).trim() === '' ||
      !Number.isSafeInteger(id) ||
      id < 0 ||
      id > 9999
    )
      throw new Error('Studio ID ไม่ถูกต้อง');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('กำลังบันทึกพร้อมกัน กรุณาลองใหม่');
    locked = true;
    var ss = openAppSpreadsheet_(),
      room = readStudioRegistry_(ss).filter(function (item) {
        return item.id === id;
      })[0];
    if (!room) throw new Error('ไม่พบ Studio นี้หรือถูกนำออกแล้ว');
    if (String(expectedRevision || '') !== room.revision)
      throw new Error('Studio นี้ถูกแก้ไขแล้ว กรุณาโหลดข้อมูลใหม่');
    var assignments = readMCStudioAssignments_(ss),
      bound = Object.keys(assignments)
        .filter(function (key) {
          return assignments[key].studio === id;
        })
        .map(function (key) {
          return assignments[key].team;
        });
    if (bound.length)
      throw new Error(
        'ยังมีทีมผูกกับห้องนี้: ' + bound.join(', ') + ' กรุณาย้ายห้องหรือยกเลิกการผูกทีมก่อน'
      );
    room.enabled = false;
    room.archived = true;
    var revision = writeStudioSetting_(ss, room, user);
    logSystemData_(
      'STUDIO_ARCHIVE',
      user.name || user.username,
      'Studio_Settings',
      'นำ Studio ' + id + ' · ' + room.name + ' ออกจากรายการ โดยเก็บประวัติเดิม',
      'SUCCESS'
    );
    return {
      success: true,
      message: 'นำ Studio #' + id + ' ออกจากรายการแล้ว ข้อมูลย้อนหลังยังอยู่',
      revision: revision
    };
  } catch (error) {
    return { success: false, message: error.message || String(error) };
  } finally {
    if (locked) lock.releaseLock();
  }
}

function requireEnabledDailyStudio_(ss, payload, month) {
  var studio = Number(payload.liveStudio),
    room = readStudioRegistry_(ss).filter(function (item) {
      return item.id === studio;
    })[0];
  if (room && room.enabled) return;
  var sheet = ss.getSheetByName('ACEB_Export_Metadata');
  if (sheet && sheet.getLastRow() > 1) {
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getDisplayValues();
    for (var i = rows.length - 1; i >= 0; i--)
      if (
        accessIdentityKey_(rows[i][0]) === accessIdentityKey_(month) &&
        Number(rows[i][1]) === Number(payload.date) &&
        teamTikTokLookupKey_(rows[i][2]) === teamTikTokLookupKey_(payload.teamName)
      ) {
        if (String(rows[i][3]).trim() !== '' && Number(rows[i][3]) === studio) return;
        break;
      }
  }
  throw new Error('Studio นี้ปิดใช้งาน กรุณาเลือกห้องที่เปิดใช้งาน');
}

// Revenue engine: month-isolated, total-money-first, daily commission accumulation, NO CAP.
function getRevenueVJBinding_(user) {
  var ss = openAppSpreadsheet_(),
    sheet = ss.getSheetByName('Admin_Users');
  if (!sheet || sheet.getLastRow() < 2 || sheet.getLastColumn() < 5)
    throw new Error(
      'Access Denied: ให้ SUPER_ADMIN ผูกบัญชี VJ กับชื่อหรือ TikTok ID ใน Admin_Users คอลัมน์ E'
    );
  var users = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues(),
    keys = sheet.getRange(2, 5, sheet.getLastRow() - 1, 1).getDisplayValues();
  for (var i = 0; i < users.length; i++)
    if (accessIdentityKey_(users[i][0]) === accessIdentityKey_(user.username)) {
      var key = accessIdentityKey_(keys[i][0]).replace(/^@/, '');
      if (key) return key;
      break;
    }
  throw new Error('Access Denied: บัญชี VJ ยังไม่ได้ผูกรายชื่อ');
}
function revenueOwnVJ_(scope, name, profile) {
  return (
    !profile.ambiguous &&
    !!scope.vjKey &&
    (scope.vjKey === accessIdentityKey_(name) ||
      scope.vjKey === accessIdentityKey_(profile.tiktokId).replace(/^@/, ''))
  );
}
function revenueDefaultConfig_() {
  return {
    inputUnit: 'DIAMOND',
    referenceUnits: null,
    referenceUSD: null,
    usdThb: null,
    baseMC: 0,
    baseVJ: 0,
    tiersMC: [{ minimum: 5000000, percent: 5 }],
    tiersVJ: [{ minimum: 5000000, percent: 5 }],
    teamTargets: {},
    vjTargets: {},
    rateMode: 'MANUAL_MONTH',
    payoutMode: 'DAILY_ONLY',
    reportBrand: 'ACE LIVE TRACKING',
    reportLogo: '',
    reportRowsPerPage: 12,
    reportMaxPages: 20,
    preparedLabel: 'ผู้จัดทำรายงาน (Prepared By)',
    approvedLabel: 'ผู้อนุมัติจ่ายโบนัส (Approved By)',
    dailyContinuationMC: { enabled: true, stepUnits: 60000, stepTHB: 150 },
    dailyContinuationVJ: { enabled: true, stepUnits: 30000, stepTHB: 300 },
    dailyTiersMC: [
      { minimum: 60000, amountTHB: 150 },
      { minimum: 120000, amountTHB: 300 }
    ],
    dailyTiersVJ: [
      { minimum: 30000, amountTHB: 300 },
      { minimum: 60000, amountTHB: 600 }
    ],
    revision: ''
  };
}
function revenueValidateConfig_(input) {
  var result = revenueDefaultConfig_();
  input = input || {};
  if (['COIN', 'DIAMOND'].indexOf(input.inputUnit) < 0)
    throw new Error('เลือกหน่วย Coin หรือ Diamond ให้ตรงกับชีต');
  result.inputUnit = input.inputUnit;
  ['referenceUnits', 'referenceUSD', 'usdThb'].forEach(function (key) {
    var value = Number(input[key]);
    if ((input[key] == null || input[key] === '') && input.payoutMode !== 'DUAL') {
      result[key] = null;
      return;
    }
    if (input[key] == null || input[key] === '' || !isFinite(value) || value <= 0 || value > 1e12)
      throw new Error('กรอกยอดอ้างอิงและเรทเงินมากกว่า 0 (จำเป็นเมื่อคิดค่าคอมรายเดือน)');
    result[key] = value;
  });
  ['baseMC', 'baseVJ'].forEach(function (key) {
    var value = Number(input[key]);
    if (input[key] == null || input[key] === '' || !isFinite(value) || value < 0 || value > 100)
      throw new Error('เปอร์เซ็นต์ต้องอยู่ในช่วง 0–100');
    result[key] = value;
  });
  ['tiersMC', 'tiersVJ'].forEach(function (key) {
    if (!Array.isArray(input[key]) || input[key].length > 50)
      throw new Error('Tier ไม่ถูกต้อง (ไม่เกิน 50 ขั้น)');
    var seen = {};
    result[key] = input[key]
      .map(function (t) {
        var min = Number(t.minimum),
          pct = Number(t.percent);
        if (
          t.minimum == null ||
          t.minimum === '' ||
          t.percent == null ||
          t.percent === '' ||
          !Number.isSafeInteger(min) ||
          min < 0 ||
          !isFinite(pct) ||
          pct < 0 ||
          pct > 100 ||
          seen[min]
        )
          throw new Error('Tier ต้องมียอดไม่ซ้ำ และเปอร์เซ็นต์ 0–100');
        seen[min] = true;
        return { minimum: min, percent: pct };
      })
      .sort(function (a, b) {
        return a.minimum - b.minimum;
      });
  });
  ['teamTargets', 'vjTargets'].forEach(function (key) {
    var map = input[key] || {};
    if (typeof map !== 'object' || Array.isArray(map) || Object.keys(map).length > 2000)
      throw new Error('ข้อมูลเป้าหมายไม่ถูกต้อง');
    result[key] = Object.create(null);
    Object.keys(map).forEach(function (name) {
      var value = Number(map[name]);
      if (
        !name.trim() ||
        name.length > 150 ||
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > 1e12
      )
        throw new Error('เป้าหมายต้องเป็นจำนวนเต็มตั้งแต่ 0 ขึ้นไป');
      result[key][
        key === 'teamTargets'
          ? teamTikTokLookupKey_(name)
          : accessIdentityKey_(name).replace(/^@/, '')
      ] = value;
    });
  });
  result.payoutMode = input.payoutMode || 'DAILY_ONLY';
  if (['DAILY_ONLY', 'DUAL'].indexOf(result.payoutMode) < 0) throw Error('รูปแบบรายได้ไม่ถูกต้อง');
  ['reportBrand', 'preparedLabel', 'approvedLabel'].forEach(function (key) {
    var value = String(input[key] == null ? result[key] : input[key]).trim();
    if (!value || value.length > 100) throw Error('ข้อความรายงานต้องยาว 1–100 ตัวอักษร');
    result[key] = value;
  });
  result.reportLogo = String(input.reportLogo || '').trim();
  if (
    result.reportLogo &&
    (!/^https:\/\//i.test(result.reportLogo) || result.reportLogo.length > 1000)
  )
    throw Error('โลโก้ต้องเป็น HTTPS');
  result.reportRowsPerPage = Number(input.reportRowsPerPage || 12);
  if (
    !Number.isInteger(result.reportRowsPerPage) ||
    result.reportRowsPerPage < 5 ||
    result.reportRowsPerPage > 15
  )
    throw Error('รายงานต้องมี 5–15 แถวต่อหน้า');
  result.reportMaxPages = Number(input.reportMaxPages || 20);
  if (
    !Number.isInteger(result.reportMaxPages) ||
    result.reportMaxPages < 1 ||
    result.reportMaxPages > 50
  )
    throw Error('จำนวนหน้าสูงสุดต้องอยู่ในช่วง 1–50');
  result.rateMode = input.rateMode || 'MANUAL_MONTH';
  if (['MANUAL_MONTH', 'DAILY_SNAPSHOT'].indexOf(result.rateMode) < 0)
    throw Error('โหมดเรทไม่ถูกต้อง');
  ['dailyTiersMC', 'dailyTiersVJ'].forEach(function (key) {
    result[key] = revenueDailyTiers_(input[key] == null ? result[key] : input[key]);
  });
  ['MC', 'VJ'].forEach(function (kind) {
    result['dailyContinuation' + kind] = revenueContinuation_(
      input['dailyContinuation' + kind],
      result['dailyTiers' + kind],
      kind
    );
  });
  return result;
}
function revenueReadConfig_(ss, month) {
  return appCachedRead_('revenue_cfg', month, 1500, function () {
    return revenueReadConfigRaw_(ss, month);
  });
}
function revenueReadConfigRaw_(ss, month) {
  var sheet = ss.getSheetByName('Revenue_Config');
  if (sheet && sheet.getLastRow() > 1) {
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
    for (var i = rows.length - 1; i >= 0; i--)
      if (accessIdentityKey_(rows[i][0]) === accessIdentityKey_(month)) {
        var c = revenueValidateConfig_(JSON.parse(rows[i][1]));
        c.revision = String(rows[i][2]);
        return c;
      }
  }
  // Reuse only explicit conversion references, never a sample TikTok conversion rate.
  var c = revenueDefaultConfig_(),
    legacy = {};
  try {
    legacy = bonusReadCommissionConfig_(ss, month);
  } catch (error) {}
  if (legacy.usdPerDiamond) {
    c.referenceUnits = legacy.referenceDiamonds;
    c.referenceUSD = legacy.referenceUSD;
    c.usdThb = legacy.usdThb;
  }
  return c;
}
function saveRevenueConfig(month, payload, sessionToken) {
  var lock,
    locked = false;
  try {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN'),
      sheet = getTargetSheet_(month);
    if (!sheet) throw new Error('ไม่พบชีตรายเดือน');
    var config = revenueValidateConfig_(payload);
    if (JSON.stringify(config).length > 45000) throw new Error('การตั้งค่ามีขนาดใหญ่เกินไป');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('มีการบันทึกพร้อมกัน');
    locked = true;
    var ss = openAppSpreadsheet_(),
      current = revenueReadConfig_(ss, sheet.getName());
    if (String(payload.expectedRevision || '') !== current.revision)
      throw new Error('การตั้งค่าถูกแก้ไขแล้ว กรุณาโหลดใหม่');
    var store = ss.getSheetByName('Revenue_Config');
    if (!store) {
      store = ss.insertSheet('Revenue_Config');
      store.appendRow(['Month', 'Configuration', 'Revision', 'Updated_By']);
    }
    var row = store.getLastRow() + 1;
    if (store.getLastRow() > 1)
      store
        .getRange(2, 1, store.getLastRow() - 1, 1)
        .getDisplayValues()
        .forEach(function (value, i) {
          if (accessIdentityKey_(value[0]) === accessIdentityKey_(sheet.getName())) row = i + 2;
        });
    var revision = new Date().toISOString() + '_' + Utilities.getUuid();
    store
      .getRange(row, 1, 1, 4)
      .setValues([
        [sheet.getName(), JSON.stringify(config), revision, actor.username || actor.name]
      ]);
    logSystemData_(
      'REVENUE_CONFIG',
      actor.name || actor.username,
      sheet.getName(),
      'ตั้งเรท เป้า และ Tier รายเดือน · ไม่มีเพดาน',
      'SUCCESS'
    );
    invalidateRevenueCache_();
    return {
      success: true,
      message: 'บันทึกและคำนวณงวด ' + sheet.getName() + ' แล้ว',
      revision: revision
    };
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  } finally {
    if (locked) lock.releaseLock();
  }
}
function revenueCalculateEntity_(daily, target, basePercent, tiers, config, kind) {
  var coins = daily.reduce(function (total, row) {
      return total + Number(row.coins || 0);
    }, 0),
    percent = basePercent,
    steps = config['dailyTiers' + (kind || 'VJ')] || revenueDefaultConfig_().dailyTiersVJ,
    continuation = revenueContinuation_(
      config['dailyContinuation' + (kind || 'VJ')],
      steps,
      kind || 'VJ'
    ),
    missing = [];
  var grossUSD = 0,
    grossTHB = 0,
    bonusTHB = 0,
    bonusUSD = 0,
    cumulativeCoins = 0;
  // Value each day's revenue with that day's explicit snapshot BEFORE applying the monthly percentage.
  var records = daily
    .slice()
    .sort(function (a, b) {
      return a.day - b.day;
    })
    .map(function (row) {
      var units = Number(row.coins || 0),
        snapshot =
          config.rateMode === 'DAILY_SNAPSHOT' ? (config.dayRates || {})[String(row.day)] : null;
      var unitUSD =
        snapshot && snapshot.inputUnit === config.inputUnit
          ? snapshot.usdPerUnit
          : config.rateMode === 'DAILY_SNAPSHOT'
            ? null
            : config.referenceUnits && config.referenceUSD
              ? config.referenceUSD / config.referenceUnits
              : null;
      var fx =
        snapshot && snapshot.inputUnit === config.inputUnit
          ? snapshot.usdThb
          : config.rateMode === 'DAILY_SNAPSHOT'
            ? null
            : config.usdThb;
      var valid = isFinite(unitUSD) && unitUSD > 0 && isFinite(fx) && fx > 0,
        usd = valid ? units * unitUSD : units === 0 ? 0 : null,
        thb = valid ? usd * fx : units === 0 ? 0 : null,
        award = 0,
        tier = 0;
      var dailyAward = revenueDailyAward_(units, steps, continuation);
      award = dailyAward.amountTHB;
      tier = dailyAward.score;
      if (units > 0 && !valid) missing.push(row.day);
      cumulativeCoins += units;
      if (usd != null) grossUSD += usd;
      if (thb != null) grossTHB += thb;
      bonusTHB += award;
      if (valid) bonusUSD += award / fx;
      return Object.assign({}, row, {
        cumulativeCoins: cumulativeCoins,
        grossUSD: usd,
        grossTHB: thb,
        dailyTier: tier,
        dailyBonusTHB: award,
        dailyBonusUSD: valid ? award / fx : award === 0 ? 0 : null,
        usdPerUnit: valid ? unitUSD : null,
        usdThb: valid ? fx : null,
        rateSource: snapshot ? snapshot.source : 'MANUAL_MONTH',
        rateAsOf: snapshot ? snapshot.asOf : '',
        rateRevision: snapshot ? snapshot.revision : config.revision || ''
      });
    });
  tiers.forEach(function (tier) {
    if (coins >= tier.minimum) percent = tier.percent;
  });
  if (config.payoutMode === 'DAILY_ONLY') percent = 0;
  var ready = missing.length === 0,
    dailyOnly = config.payoutMode === 'DAILY_ONLY',
    accUSD = 0,
    accTHB = 0,
    accBonus = 0;
  records.forEach(function (row) {
    row.percent = percent;
    row.commissionUSD = dailyOnly
      ? 0
      : row.grossUSD == null
        ? null
        : (row.grossUSD * percent) / 100;
    row.commissionTHB = dailyOnly
      ? 0
      : row.grossTHB == null
        ? null
        : (row.grossTHB * percent) / 100;
    if (row.commissionUSD != null) accUSD += row.commissionUSD;
    if (row.commissionTHB != null) accTHB += row.commissionTHB;
    accBonus += row.dailyBonusTHB;
    row.accumulatedDailyBonusTHB = accBonus;
    row.accumulatedUSD = ready ? accUSD : null;
    row.accumulatedTHB = ready ? accTHB : null;
    row.totalPayoutTHB = row.commissionTHB == null ? null : row.commissionTHB + row.dailyBonusTHB;
    row.totalPayoutUSD =
      row.commissionUSD == null || row.dailyBonusUSD == null
        ? null
        : row.commissionUSD + row.dailyBonusUSD;
    row.accumulatedPayoutTHB = ready || dailyOnly ? accTHB + accBonus : null;
  });
  return {
    coins: coins,
    target: Number(target) || 0,
    progress: target > 0 ? (coins / target) * 100 : null,
    grossUSD: ready ? grossUSD : null,
    grossTHB: ready ? grossTHB : null,
    percent: percent,
    commissionUSD: ready || dailyOnly ? accUSD : null,
    commissionTHB: ready || dailyOnly ? accTHB : null,
    monthlyCommissionUSD: ready || dailyOnly ? accUSD : null,
    monthlyCommissionTHB: ready || dailyOnly ? accTHB : null,
    dailyBonusTHB: bonusTHB,
    dailyBonusUSD: ready ? bonusUSD : null,
    totalPayoutTHB: ready || dailyOnly ? accTHB + bonusTHB : null,
    totalPayoutUSD: ready ? accUSD + bonusUSD : null,
    missingRateDays: missing,
    maxDailyTier: records.reduce(function (n, r) {
      return Math.max(n, Number(r.dailyTier) || 0);
    }, 0),
    ready: ready,
    daily: records,
    noCap: true
  };
}
function getRevenueDashboard(month, filter, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    return getRevenueDashboardImpl_(month, filter, sessionToken);
  });
}
function getRevenueDashboardImpl_(month, filter, sessionToken) {
  try {
    var user = requireRole_(sessionToken, 'VJ');
    if (user.role === 'ADMIN') requireMCPage_(sessionToken, 'revenue');
    var access = mcAccessScope_(user),
      ss = openAppSpreadsheet_(),
      sheet = getTargetSheet_(month);
    if (!sheet) throw new Error('ไม่พบชีตรายเดือน');
    filter = filter || {};
    if (filter.team && filter.team !== 'ALL' && !access.vj && !mcCanSeeTeam_(access, filter.team))
      throw new Error('Access Denied: ไม่มีสิทธิ์เข้าถึงทีมนี้');
    var config = revenueReadConfig_(ss, sheet.getName());
    config.dayRates = revenueDayRates_(ss, sheet.getName());
    var pageCacheKey =
      filter.includeDaily === false && !(appRequest_ && appRequest_.jobBatch)
        ? revenueScopedCacheKey_(sheet.getName(), access, user, { config: config, filter: filter })
        : null;
    if (pageCacheKey) {
      var cachedPage = revenueCacheRead_(pageCacheKey);
      if (cachedPage) return Object.assign({}, cachedPage, { cached: true });
    }
    var source = readRevenueScopedSource_(sheet.getName(), access, user, sessionToken);
    if (!source.success) throw new Error(source.error || 'อ่านข้อมูลไม่สำเร็จ');
    var teamMap = Object.create(null),
      people = Object.create(null),
      count = new Date(
        Number((sheet.getName().match(/20\d{2}/) || [])[0]),
        getMonthIndexFromSheetName_(sheet.getName()) + 1,
        0
      ).getDate();
    var batch = appRequest_ && appRequest_.jobBatch;
    var requestedTeamKey =
      filter.team && filter.team !== 'ALL' ? teamTikTokLookupKey_(filter.team) : '';
    (source.allVJsDetailed || []).forEach(function (v) {
      // A team-scoped request (including a post-save snapshot) need not build
      // entities for unrelated teams. Keep the permission check below as well.
      if (requestedTeamKey && teamTikTokLookupKey_(v.teamName) !== requestedTeamKey) return;
      var key = revenuePersonKey_(v),
        teamKey = teamTikTokLookupKey_(v.teamName);
      if (batch && !batch.keys[batch.kind === 'VJ' ? key : teamKey]) return;
      if (!people[key])
        people[key] = {
          key: key,
          name: v.vjName,
          tiktokId: v.tiktokId,
          profilePic: v.profilePic,
          teams: [],
          liveDays: {},
          statusByDay: {},
          days: Object.create(null),
          target: Object.prototype.hasOwnProperty.call(config.vjTargets, key)
            ? config.vjTargets[key]
            : Object.prototype.hasOwnProperty.call(config.vjTargets, accessIdentityKey_(v.vjName))
              ? config.vjTargets[accessIdentityKey_(v.vjName)]
              : v.targetDiamond || 0
        };
      if (people[key].teams.indexOf(v.teamName) < 0) people[key].teams.push(v.teamName);
      if (!teamMap[teamKey])
        teamMap[teamKey] = {
          team: v.teamName,
          mc: getMCNameFromTeamData_(ss, v.teamName),
          members: Object.create(null),
          days: Object.create(null)
        };
      teamMap[teamKey].members[key] = true;
      (v.dailyBreakdown || []).forEach(function (row) {
        if (row.day > count) return;
        people[key].statusByDay[row.day] = revenueMergeDayStatus_(
          people[key].statusByDay[row.day],
          row
        );
        if (!row.value && !(Number(row.diamonds) > 0)) return;
        var coins = Number(row.diamonds) || 0;
        if (coins > 0 || row.status === 'LIVE') people[key].liveDays[row.day] = true;
        people[key].days[row.day] = (people[key].days[row.day] || 0) + coins;
        teamMap[teamKey].days[row.day] = (teamMap[teamKey].days[row.day] || 0) + coins;
      });
    });
    function days(map) {
      return Object.keys(map).map(function (day) {
        return { day: Number(day), coins: map[day] };
      });
    }
    var vjs =
      batch && batch.kind === 'TEAM'
        ? []
        : Object.keys(people).map(function (key) {
            var p = people[key];
            p.liveDayNumbers = Object.keys(p.liveDays).map(Number);
            return Object.assign(
              {},
              p,
              revenueCalculateEntity_(
                days(p.days),
                p.target,
                config.baseVJ,
                config.tiersVJ,
                config,
                'VJ'
              )
            );
          });
    vjs.forEach(function (person) {
      Object.assign(
        person,
        revenueProfileStatuses_(people[person.key].statusByDay, sheet.getName(), count)
      );
      delete person.statusByDay;
    });
    if (
      access.vj &&
      filter.team &&
      filter.team !== 'ALL' &&
      !vjs.some(function (p) {
        return p.teams.some(function (team) {
          return teamTikTokLookupKey_(team) === teamTikTokLookupKey_(filter.team);
        });
      })
    )
      throw new Error('Access Denied: ไม่มีสิทธิ์เข้าถึงทีมนี้');
    if (filter.team && filter.team !== 'ALL')
      vjs = vjs.filter(function (p) {
        return p.teams.some(function (team) {
          return teamTikTokLookupKey_(team) === teamTikTokLookupKey_(filter.team);
        });
      });
    if (filter.person) {
      var personKey = accessIdentityKey_(filter.person).replace(/^@/, '');
      if (
        !vjs.some(function (p) {
          return p.key === personKey;
        })
      )
        throw new Error('Access Denied: ไม่มีสิทธิ์ดู VJ นี้');
      vjs = vjs.filter(function (p) {
        return p.key === personKey;
      });
    }
    var teams =
      access.vj || (batch && batch.kind === 'VJ')
        ? []
        : Object.keys(teamMap)
            .map(function (key) {
              var t = teamMap[key];
              return Object.assign(
                { team: t.team, mc: t.mc, vjCount: Object.keys(t.members).length },
                revenueCalculateEntity_(
                  days(t.days),
                  config.teamTargets[key] || 0,
                  config.baseMC,
                  config.tiersMC,
                  config,
                  'MC'
                )
              );
            })
            .filter(function (t) {
              return (
                !filter.team ||
                filter.team === 'ALL' ||
                teamTikTokLookupKey_(t.team) === teamTikTokLookupKey_(filter.team)
              );
            });
    if (!access.all && !access.vj) {
      var mcSchedule = officialMCMap_(ss, sheet.getName());
      teams = teams.map(function (team) {
        var ownRows = team.daily.filter(function (d) {
            return (
              access.identities.indexOf(
                accessIdentityKey_(
                  mcSchedule[teamTikTokLookupKey_(team.team) + '|' + d.day] || team.mc
                )
              ) >= 0
            );
          }),
          own = revenueCalculateEntity_(
            ownRows,
            team.target,
            config.baseMC,
            config.tiersMC,
            config,
            'MC'
          ),
          ownByDay = {};
        own.daily.forEach(function (d) {
          ownByDay[d.day] = d;
        });
        [
          'commissionUSD',
          'commissionTHB',
          'monthlyCommissionUSD',
          'monthlyCommissionTHB',
          'dailyBonusTHB',
          'dailyBonusUSD',
          'totalPayoutTHB',
          'totalPayoutUSD',
          'percent',
          'maxDailyTier'
        ].forEach(function (key) {
          team[key] = own[key];
        });
        team.daily = team.daily.map(function (d) {
          if (ownByDay[d.day]) return Object.assign({}, ownByDay[d.day], { ownMC: true });
          var redacted = Object.assign({}, d, { ownMC: false });
          [
            'dailyTier',
            'dailyBonusTHB',
            'dailyBonusUSD',
            'commissionUSD',
            'commissionTHB',
            'totalPayoutTHB',
            'totalPayoutUSD',
            'accumulatedUSD',
            'accumulatedTHB',
            'accumulatedPayoutTHB',
            'accumulatedDailyBonusTHB',
            'percent'
          ].forEach(function (key) {
            redacted[key] = null;
          });
          return redacted;
        });
        return team;
      });
    }
    var allTeamNames = teams.map(function (team) {
      return team.team;
    });
    var pagination = null;
    if (filter.pageSize != null) {
      var size = Math.min(50, Math.max(20, Math.floor(Number(filter.pageSize) || 25))),
        vjPage = Math.max(1, Math.floor(Number(filter.vjPage) || 1)),
        teamPage = Math.max(1, Math.floor(Number(filter.teamPage) || 1));
      pagination = {
        pageSize: size,
        vjCount: vjs.length,
        teamCount: teams.length,
        vjPages: Math.max(1, Math.ceil(vjs.length / size)),
        teamPages: Math.max(1, Math.ceil(teams.length / size))
      };
      vjPage = Math.min(vjPage, pagination.vjPages);
      teamPage = Math.min(teamPage, pagination.teamPages);
      pagination.vjPage = vjPage;
      pagination.teamPage = teamPage;
      vjs = vjs.slice((vjPage - 1) * size, vjPage * size);
      teams = teams.slice((teamPage - 1) * size, teamPage * size);
    }
    if (filter.includeDaily === false) {
      vjs = vjs.map(revenueSummaryProjection_);
      teams = teams.map(revenueSummaryProjection_);
    }
    var response = {
      success: true,
      availableTeamNames: allTeamNames,
      pagination: pagination,
      month: sheet.getName(),
      months: getMonthlySheets_(ss).map(function (s) {
        return s.getName();
      }),
      vjs: vjs,
      teams: teams,
      canConfigure: user.role === 'SUPER_ADMIN',
      config:
        user.role === 'SUPER_ADMIN'
          ? config
          : {
              inputUnit: config.inputUnit,
              referenceUnits: config.referenceUnits,
              referenceUSD: config.referenceUSD,
              usdThb: config.usdThb,
              rateMode: config.rateMode,
              payoutMode: config.payoutMode
            },
      ready:
        vjs.every(function (v) {
          return v.ready;
        }) &&
        teams.every(function (t) {
          return t.ready;
        }),
      fetchedAt: new Date().toISOString(),
      source: 'MONTHLY_SHEET',
      calculationVersion: config.revision || 'UNCONFIGURED',
      noCap: true,
      tierPolicy:
        'โบนัสรายวันใช้ขั้นสูงสุดที่ถึง (ไม่บวกทุกขั้น) + ค่าคอมรายเดือนจาก % ยอดเงินรวม · แยกเดือน ไม่มีเพดาน'
    };
    if (pageCacheKey) revenueCacheWrite_(pageCacheKey, response);
    return response;
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  }
}

function getRevenueVJBindings(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var ss = openAppSpreadsheet_(),
      sheet = ss.getSheetByName('Admin_Users');
    if (!sheet || sheet.getLastRow() < 2) return { success: true, accounts: [] };
    var count = sheet.getLastRow() - 1,
      rows = sheet.getRange(2, 1, count, 5).getDisplayValues();
    return {
      success: true,
      accounts: rows
        .map(function (row, i) {
          return {
            username: row[0],
            name: row[2],
            role: normalizeRole_(row[3]),
            key: row[4] || ''
          };
        })
        .filter(function (account) {
          return account.role === 'VJ';
        })
    };
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  }
}
function saveRevenueVJBinding(username, key, month, sessionToken) {
  var lock,
    locked = false;
  try {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
    key = accessIdentityKey_(key).replace(/^@/, '');
    var source = getSummaryData(month, sessionToken);
    if (!source.success) throw new Error(source.error);
    if (
      key &&
      !(source.allVJsDetailed || []).some(function (v) {
        return (
          key === accessIdentityKey_(v.vjName) ||
          key === accessIdentityKey_(v.tiktokId).replace(/^@/, '')
        );
      })
    )
      throw new Error('ไม่พบ VJ นี้ในเดือนที่เลือก');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('กำลังบันทึกพร้อมกัน');
    locked = true;
    var sheet = openAppSpreadsheet_().getSheetByName('Admin_Users');
    if (!sheet || sheet.getLastRow() < 2) throw new Error('ไม่พบบัญชี');
    var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getDisplayValues(),
      row = -1;
    rows.forEach(function (value, i) {
      if (
        accessIdentityKey_(value[0]) === accessIdentityKey_(username) &&
        normalizeRole_(value[3]) === 'VJ'
      )
        row = i + 2;
    });
    if (row < 0) throw new Error('ต้องเป็นบัญชี role VJ เท่านั้น');
    appPatchCells_(sheet, [
      { row: 1, col: 5, value: 'VJ_Key' },
      { row: row, col: 5, value: key }
    ]);
    logSystemData_(
      'VJ_ACCOUNT_BINDING',
      actor.name || actor.username,
      'Admin_Users',
      'ผูกบัญชี ' + username + ' กับ ' + (key || 'ยังไม่กำหนด'),
      'SUCCESS'
    );
    invalidateRevenueCache_();
    return { success: true, message: 'บันทึกสิทธิ์ VJ แล้ว' };
  } catch (error) {
    return { success: false, error: error.message || String(error) };
  } finally {
    if (locked) lock.releaseLock();
  }
}

/** Immutable per-submission audit snapshots; reports still read current daily sheet values, never sum revision history. */
function recordRevenueDailySnapshot_(ss, payload, actor, snapshot) {
  var config = snapshot.config,
    rate =
      config.referenceUnits && config.referenceUSD
        ? config.referenceUSD / config.referenceUnits
        : null;
  var sheet = ss.getSheetByName('Revenue_Daily_Log');
  if (!sheet) {
    sheet = ss.insertSheet('Revenue_Daily_Log');
    sheet.appendRow([
      'Timestamp',
      'Month',
      'Day',
      'Team',
      'VJ',
      'Units',
      'Status',
      'InputUnit',
      'USD_Per_Unit',
      'THB_Per_USD',
      'Latest_Monthly_Units',
      'Applied_Percent',
      'Daily_Gross_USD',
      'Daily_Gross_THB',
      'Daily_Commission_USD',
      'Daily_Commission_THB',
      'ConfigRevision',
      'Submitted_By'
    ]);
  }
  sheet
    .getRange(1, 19, 1, 7)
    .setValues([
      [
        'Daily_Bonus_THB',
        'Daily_Bonus_USD',
        'Total_Daily_Payout_THB',
        'Total_Daily_Payout_USD',
        'RateRevision',
        'RateSource',
        'Provider_AsOf'
      ]
    ]);
  var snapshotPeople = Object.create(null);
  (snapshot.vjs || []).forEach(function (person) {
    snapshotPeople[accessIdentityKey_(person.name)] = person;
  });
  var timestamp = new Date().toISOString(),
    rows = (payload.vjs || []).map(function (item) {
      var amount = parseDiamondAmount_(item.value),
        units = amount == null ? 0 : amount,
        p = snapshotPeople[accessIdentityKey_(item.vjName)],
        d =
          p &&
          (p.daily || []).filter(function (row) {
            return Number(row.day) === Number(payload.date);
          })[0],
        usd = d
          ? d.usdPerUnit != null
            ? units * d.usdPerUnit
            : units === 0
              ? 0
              : null
          : rate != null
            ? units * rate
            : null,
        thb = d
          ? usd != null && d.usdThb != null
            ? usd * d.usdThb
            : units === 0
              ? 0
              : null
          : usd != null && config.usdThb
            ? usd * config.usdThb
            : null,
        pct = p ? p.percent : null,
        commissionUSD = usd != null && pct != null ? (usd * pct) / 100 : null,
        commissionTHB = thb != null && pct != null ? (thb * pct) / 100 : null;
      return [
        timestamp,
        snapshot.month,
        Number(payload.date),
        payload.teamName,
        item.vjName,
        units,
        amount == null ? String(item.value || '') : units > 0 ? 'LIVE' : 'ZERO',
        config.inputUnit,
        d ? d.usdPerUnit : rate == null ? '' : rate,
        d ? d.usdThb : config.usdThb || '',
        p ? p.coins : '',
        pct == null ? '' : pct,
        usd == null ? '' : usd,
        thb == null ? '' : thb,
        commissionUSD == null ? '' : commissionUSD,
        commissionTHB == null ? '' : commissionTHB,
        snapshot.calculationVersion,
        actor.username || actor.name,
        d ? d.dailyBonusTHB : '',
        d && d.dailyBonusUSD != null ? d.dailyBonusUSD : '',
        d && d.totalPayoutTHB != null ? d.totalPayoutTHB : '',
        d && d.totalPayoutUSD != null ? d.totalPayoutUSD : '',
        d ? d.rateRevision : '',
        d ? d.rateSource : '',
        d ? d.rateAsOf : ''
      ];
    });
  if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 25).setValues(rows);
}

// PERFORMANCE LAYER: request memo + permission-scoped, versioned aggregate cache.
var appRequest_ = null;
function withAppRequest_(token, callback) {
  if (appRequest_ && appRequest_.token === token) return callback();
  var previous = appRequest_;
  appRequest_ = { token: token };
  try {
    return callback();
  } finally {
    appRequest_ = previous;
  }
}
function openAppSpreadsheet_() {
  if (appRequest_) {
    if (!appRequest_.spreadsheet) appRequest_.spreadsheet = SpreadsheetApp.openById(SPREADSHEET_ID);
    return appRequest_.spreadsheet;
  }
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}
function revenueCacheVersion_() {
  try {
    return PropertiesService.getScriptProperties().getProperty('REVENUE_DATA_REV') || '0';
  } catch (error) {
    return null;
  }
}
function invalidateRevenueCache_() {
  try {
    PropertiesService.getScriptProperties().setProperty(
      'REVENUE_DATA_REV',
      new Date().toISOString() + '_' + Utilities.getUuid()
    );
  } catch (error) {}
  if (appRequest_) {
    appRequest_.profiles = null;
    appRequest_.vjMasterRows = null;
    appRequest_.memo = {};
  }
}
function revenueCacheRead_(key) {
  try {
    var cache = CacheService.getScriptCache(),
      meta = JSON.parse(cache.get(key) || 'null');
    if (!meta || !Number.isInteger(meta.n) || meta.n < 1 || meta.n > 20) return null;
    var keys = Array.from({ length: meta.n }, function (_, i) {
        return key + '_' + i;
      }),
      parts = cache.getAll ? cache.getAll(keys) : null,
      text = '';
    for (var i = 0; i < keys.length; i++) {
      var part = parts ? parts[keys[i]] : cache.get(keys[i]);
      if (part == null) return null;
      text += part;
    }
    if (meta.codec === 'gzip')
      text = Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(text))).getDataAsString();
    try {
      return JSON.parse(text);
    } catch (error) {
      throw Error('API response ไม่ใช่ JSON ที่ถูกต้อง');
    }
  } catch (error) {
    return null;
  }
}
function revenueCacheWrite_(key, value, seconds) {
  try {
    var cache = CacheService.getScriptCache(),
      ttl = Math.min(21600, Math.max(1, Number(seconds) || 15)),
      text = JSON.stringify(value),
      codec = 'json';
    if (Utilities.gzip && Utilities.newBlob) {
      text = Utilities.base64Encode(
        Utilities.gzip(Utilities.newBlob(text, 'application/json')).getBytes()
      );
      codec = 'gzip';
    }
    var size = codec === 'gzip' ? 80000 : 20000,
      n = Math.ceil(text.length / size);
    if (n < 1 || n > 20) return;
    var parts = {};
    for (var i = 0; i < n; i++) parts[key + '_' + i] = text.slice(i * size, (i + 1) * size);
    if (cache.putAll) cache.putAll(parts, ttl);
    else
      Object.keys(parts).forEach(function (k) {
        cache.put(k, parts[k], ttl);
      });
    cache.put(key, JSON.stringify({ n: n, codec: codec }), ttl);
  } catch (error) {}
}
function readRevenueScopedSource_(month, access, user, token) {
  if (appRequest_ && appRequest_.jobSource && appRequest_.jobSource.month === month)
    return appRequest_.jobSource.value;
  var worker = !!(appRequest_ && appRequest_.jobSourceCache),
    version = revenueCacheVersion_(),
    key = null;
  if (version != null) {
    var identity = {
      v: version,
      month: month,
      user: user.username,
      name: user.name,
      role: user.role,
      vj: access.vjKey || '',
      teams: Object.keys(access.teams || {}).sort(),
      worker: worker
    };
    key =
      'rev_src_' +
      Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(identity))
      ).substring(0, 40);
    var saved = revenueCacheRead_(key);
    if (saved) {
      if (appRequest_) appRequest_.sourceCache = 'HIT';
      return saved;
    }
  }
  var source = getSummaryData(month, token);
  if (key && source.success) revenueCacheWrite_(key, source, worker ? 1500 : 15);
  if (appRequest_) appRequest_.sourceCache = 'MISS';
  return source;
}
function revenueSummaryProjection_(entity) {
  var summary = {};
  Object.keys(entity).forEach(function (key) {
    if (['daily', 'days', 'members', 'liveDays'].indexOf(key) < 0) summary[key] = entity[key];
  });
  return summary;
}
function getRevenueDetails(month, kind, key, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      var user = requireRole_(sessionToken, 'VJ');
      if (kind !== 'vj' && kind !== 'team') throw new Error('ประเภทข้อมูลไม่ถูกต้อง');
      if (kind === 'team' && user.role === 'VJ') throw new Error('Access Denied');
      var result = getRevenueDashboardImpl_(
        month,
        kind === 'vj' ? { person: key } : { team: key },
        sessionToken
      );
      if (!result.success) return result;
      var entity =
        kind === 'vj'
          ? result.vjs[0]
          : result.teams.filter(function (team) {
              return teamTikTokLookupKey_(team.team) === teamTikTokLookupKey_(key);
            })[0];
      if (!entity) throw new Error('Access Denied: ไม่พบข้อมูลที่มีสิทธิ์ดู');
      return { success: true, month: result.month, entity: entity };
    } catch (error) {
      return { success: false, error: error.message || String(error) };
    }
  });
}
function invalidateRevenueFromEdit_(event) {
  invalidateRevenueCache_();
  if (typeof featuresOnSheetEdit_ === 'function') featuresOnSheetEdit_(event);
}

/** Run once from the Apps Script editor as project owner after updating the files.
 * Installable edits invalidate aggregates; scripts/API imports must call invalidateRevenueCache_ explicitly.
 */
function setupPerformanceCacheTrigger_() {
  var handler = 'invalidateRevenueFromEdit_',
    existing = ScriptApp.getProjectTriggers().filter(function (trigger) {
      return trigger.getHandlerFunction() === handler;
    });
  if (!existing.length)
    ScriptApp.newTrigger(handler).forSpreadsheet(SPREADSHEET_ID).onEdit().create();
  invalidateRevenueCache_();
  return { success: true, installed: existing.length === 0 };
}

function revenueScopedCacheKey_(month, access, user, extra) {
  try {
    var version = revenueCacheVersion_();
    if (version == null) return null;
    var identity = {
      v: version,
      month: month,
      user: user.username,
      name: user.name,
      role: user.role,
      vj: access.vjKey || '',
      teams: Object.keys(access.teams || {}).sort(),
      extra: extra
    };
    return (
      'rev_page_' +
      Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(identity))
      ).substring(0, 40)
    );
  } catch (error) {
    return null;
  }
}

// Daily exchange snapshots and agency-owned API integration. Tokens never leave ScriptProperties.
function revenueDailyTiers_(items) {
  if (!Array.isArray(items)) throw Error('ขั้นโบนัสรายวันไม่ถูกต้อง');
  var seen = {};
  return items
    .map(function (t) {
      var minimum = Number(t.minimum),
        amountTHB = Number(t.amountTHB);
      if (
        t.minimum == null ||
        t.minimum === '' ||
        !Number.isSafeInteger(minimum) ||
        minimum < 1 ||
        seen[minimum] ||
        t.amountTHB == null ||
        t.amountTHB === '' ||
        !isFinite(amountTHB) ||
        amountTHB < 0 ||
        amountTHB > 1e12
      )
        throw Error('ขั้นรายวันต้องมียอดบวกไม่ซ้ำและโบนัสตั้งแต่ 0 ขึ้นไป');
      seen[minimum] = true;
      var score = t.score == null ? null : Number(t.score);
      if (score != null && (!Number.isSafeInteger(score) || score < 0 || score > 1000000))
        throw Error('Tier Score ต้องเป็นจำนวนเต็มไม่ติดลบ');
      return score == null
        ? { minimum: minimum, amountTHB: amountTHB }
        : { minimum: minimum, amountTHB: amountTHB, score: score };
    })
    .sort(function (a, b) {
      return a.minimum - b.minimum;
    });
}
function revenueDayRates_(ss, month) {
  return appCachedRead_('rates', month, 1500, function () {
    return revenueDayRatesRaw_(ss, month);
  });
}
function revenueDayRatesRaw_(ss, month) {
  var sheet = ss.getSheetByName('Revenue_Rates'),
    out = {};
  if (sheet && sheet.getLastRow() > 1)
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, 11)
      .getValues()
      .forEach(function (r) {
        if (accessIdentityKey_(r[0]) === accessIdentityKey_(month))
          out[String(Number(r[1]))] = {
            inputUnit: r[2],
            usdPerUnit: Number(r[3]),
            usdThb: Number(r[4]),
            source: r[5],
            asOf: r[6],
            fetchedAt: r[7],
            revision: r[8]
          };
      });
  return out;
}
function revenueDate_(month, day) {
  var year = Number((String(month).match(/20\d{2}/) || [])[0]),
    mi = getMonthIndexFromSheetName_(month),
    last = new Date(year, mi + 1, 0).getDate();
  if (mi < 0 || !Number.isInteger(Number(day)) || day < 1 || day > last)
    throw Error('วันที่ไม่ถูกต้อง');
  return year + '-' + ('0' + (mi + 1)).slice(-2) + '-' + ('0' + day).slice(-2);
}
function revenueToday_() {
  return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
}
function revenueStoreDayRate_(ss, month, day, rate, actor, expectedRevision) {
  var date = revenueDate_(month, day);
  if (date > revenueToday_()) throw Error('ไม่บันทึกเรทล่วงหน้า');
  var unit = String(rate.inputUnit),
    usd = Number(rate.usdPerUnit),
    fx = Number(rate.usdThb);
  if (
    ['COIN', 'DIAMOND'].indexOf(unit) < 0 ||
    !isFinite(usd) ||
    usd <= 0 ||
    usd > 1e6 ||
    !isFinite(fx) ||
    fx <= 0 ||
    fx > 1e6
  )
    throw Error('หน่วย/เรทไม่ถูกต้อง');
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw Error('กำลังบันทึกเรทพร้อมกัน');
  try {
    var previous = revenueDayRates_(ss, month)[String(day)];
    if (String(expectedRevision || '') !== String((previous && previous.revision) || ''))
      throw Error('เรทวันนี้ถูกแก้ไขแล้ว กรุณาโหลดใหม่');
    var sheet = ss.getSheetByName('Revenue_Rates');
    if (!sheet) {
      sheet = ss.insertSheet('Revenue_Rates');
      sheet.appendRow([
        'Month',
        'Day',
        'Unit',
        'USD_Per_Unit',
        'THB_Per_USD',
        'Source',
        'Provider_AsOf',
        'Fetched_At',
        'Revision',
        'Updated_By',
        'Effective_Date'
      ]);
    }
    var revision = new Date().toISOString() + '_' + Utilities.getUuid();
    sheet
      .getRange(sheet.getLastRow() + 1, 1, 1, 11)
      .setValues([
        [
          month,
          Number(day),
          unit,
          usd,
          fx,
          String(rate.source || 'MANUAL'),
          String(rate.asOf || date),
          new Date().toISOString(),
          revision,
          actor,
          date
        ]
      ]);
    invalidateRevenueCache_();
    return { success: true, revision: revision, message: 'บันทึกเรทวันที่ ' + date + ' แล้ว' };
  } finally {
    lock.releaseLock();
  }
}
function saveRevenueDayRate(month, day, payload, sessionToken) {
  try {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN'),
      sheet = getTargetSheet_(month);
    if (!sheet) throw Error('ไม่พบเดือน');
    return revenueStoreDayRate_(
      openAppSpreadsheet_(),
      sheet.getName(),
      Number(day),
      Object.assign({}, payload, {
        source: 'MANUAL',
        asOf: revenueDate_(sheet.getName(), Number(day))
      }),
      actor.username,
      payload.expectedRevision
    );
  } catch (error) {
    return { success: false, error: error.message };
  }
}
function revenueAPISettings_() {
  var p = PropertiesService.getScriptProperties(),
    value = JSON.parse(p.getProperty('REVENUE_API_SETTINGS') || '{}');
  return {
    fxEndpoint: value.fxEndpoint || 'https://open.er-api.com/v6/latest/USD',
    tiktokEndpoint: value.tiktokEndpoint || '',
    autoEnabled: value.autoEnabled === true
  };
}
function getRevenueAPISettings(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    return {
      success: true,
      settings: revenueAPISettings_(),
      hasToken: !!PropertiesService.getScriptProperties().getProperty('REVENUE_TIKTOK_TOKEN')
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
function revenueAPIURL_(url) {
  url = String(url || '').trim();
  if (
    !/^https:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}(?::443)?(?:\/[a-z0-9._~!$&'()*+,;=:@%\/-]*)?$/i.test(
      url
    ) ||
    /\.(?:local|localhost|internal|test|invalid)(?:[:/]|$)/i.test(url) ||
    url.length > 500
  )
    throw Error('API ต้องเป็น HTTPS public domain ไม่มี query, fragment หรือ user/password');
  return url;
}
function saveRevenueAPISettings(payload, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    payload = payload || {};
    var settings = {
        fxEndpoint: revenueAPIURL_(payload.fxEndpoint || 'https://open.er-api.com/v6/latest/USD'),
        tiktokEndpoint: payload.tiktokEndpoint ? revenueAPIURL_(payload.tiktokEndpoint) : '',
        autoEnabled: payload.autoEnabled === true
      },
      p = PropertiesService.getScriptProperties();
    var token = payload.token == null ? '' : String(payload.token);
    if (token.length > 2000 || /[\r\n]/.test(token)) throw Error('token ไม่ถูกต้อง');
    // Configure trigger before committing settings; failure leaves existing settings intact.
    var triggers = ScriptApp.getProjectTriggers().filter(function (t) {
      return t.getHandlerFunction() === 'syncRevenueRatesScheduled_';
    });
    if (settings.autoEnabled && !triggers.length)
      ScriptApp.newTrigger('syncRevenueRatesScheduled_').timeBased().everyHours(1).create();
    if (!settings.autoEnabled)
      triggers.forEach(function (t) {
        ScriptApp.deleteTrigger(t);
      });
    p.setProperty('REVENUE_API_SETTINGS', JSON.stringify(settings));
    if (payload.clearToken === true) p.deleteProperty('REVENUE_TIKTOK_TOKEN');
    else if (token) p.setProperty('REVENUE_TIKTOK_TOKEN', token);
    return { success: true, message: 'บันทึก API แล้ว · ซิงก์อัตโนมัติรายชั่วโมงเมื่อเปิดใช้งาน' };
  } catch (error) {
    return {
      success: false,
      error: revenueFriendlyError_(error),
      errorCode: revenueAuthorizationError_(error) ? 'GAS_AUTH_REQUIRED' : 'API_SETTINGS_FAILED'
    };
  }
}
function revenueFetchJSON_(url, token) {
  var options = {
    muteHttpExceptions: true,
    followRedirects: false,
    validateHttpsCertificates: true
  };
  if (token) options.headers = { Authorization: 'Bearer ' + token };
  var response = UrlFetchApp.fetch(revenueAPIURL_(url), options);
  if (response.getResponseCode() !== 200)
    throw Error('API ตอบกลับไม่สำเร็จ (HTTP ' + response.getResponseCode() + ')');
  var text = response.getContentText();
  if (text.length > 200000) throw Error('API response ใหญ่เกินไป');
  return JSON.parse(text);
}
function revenueCheckAsOf_(value) {
  var time = Date.parse(value);
  if (!isFinite(time) || time > Date.now() + 300000 || Date.now() - time > 172800000)
    throw Error('API ไม่มีเวลาอ้างอิงที่ใช้ได้ หรือเรทเก่าเกิน 48 ชั่วโมง');
  return new Date(time).toISOString();
}
function revenueSyncRates_(month, actor, force) {
  var ss = openAppSpreadsheet_(),
    sheet = getTargetSheet_(month);
  if (!sheet) throw Error('ไม่พบเดือน');
  month = sheet.getName();
  var today = revenueToday_(),
    day = Number(today.slice(-2));
  if (revenueDate_(month, day).slice(0, 7) !== today.slice(0, 7))
    throw Error('API ล่าสุดซิงก์ได้เฉพาะเดือนปัจจุบัน ไม่ใช้เรทวันนี้ทับประวัติ');
  var old = revenueDayRates_(ss, month)[String(day)];
  if (old && !force) return { success: true, message: 'วันนี้มี snapshot แล้ว', rate: old };
  var settings = revenueAPISettings_(),
    config = revenueReadConfig_(ss, month),
    json = revenueFetchJSON_(settings.fxEndpoint),
    fx = Number(json.rates && json.rates.THB);
  if (json.result !== 'success' || json.base_code !== 'USD' || !isFinite(fx) || fx <= 0)
    throw Error('FX API schema ไม่ถูกต้อง');
  var fxTime = revenueCheckAsOf_(new Date(Number(json.time_last_update_unix) * 1000).toISOString()),
    unit = config.inputUnit,
    usd =
      config.referenceUnits && config.referenceUSD
        ? config.referenceUSD / config.referenceUnits
        : null,
    source = 'EXCHANGERATE_API + MANUAL_TIKTOK_REFERENCE',
    asOf = fxTime;
  if (settings.tiktokEndpoint) {
    var t = revenueFetchJSON_(
      settings.tiktokEndpoint,
      PropertiesService.getScriptProperties().getProperty('REVENUE_TIKTOK_TOKEN')
    );
    if (
      t.inputUnit !== unit ||
      !isFinite(Number(t.referenceUnits)) ||
      Number(t.referenceUnits) <= 0 ||
      !isFinite(Number(t.referenceUSD)) ||
      Number(t.referenceUSD) <= 0
    )
      throw Error('TikTok agency API schema/หน่วยไม่ตรงกับ config');
    usd = Number(t.referenceUSD) / Number(t.referenceUnits);
    asOf = fxTime + ' | TikTok ' + revenueCheckAsOf_(t.asOf);
    source = 'FX_API + AGENCY_TIKTOK_API';
  }
  if (!usd)
    throw Error('ยังไม่มี API หรือเรทรับเงินจริงจาก TikTok กรุณาตั้งจำนวนอ้างอิงและ USD ก่อน');
  var result = revenueStoreDayRate_(
    ss,
    month,
    day,
    { inputUnit: unit, usdPerUnit: usd, usdThb: fx, source: source, asOf: asOf },
    actor,
    old && old.revision
  );
  result.source = source;
  result.asOf = asOf;
  return result;
}
function syncRevenueRates(month, sessionToken) {
  try {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
    return revenueSyncRates_(month, actor.username, true);
  } catch (error) {
    return {
      success: false,
      error: revenueFriendlyError_(error),
      errorCode: revenueAuthorizationError_(error) ? 'GAS_AUTH_REQUIRED' : 'RATE_SYNC_FAILED'
    };
  }
}
function syncRevenueRatesScheduled_() {
  try {
    if (!revenueAPISettings_().autoEnabled) return;
    var ss = openAppSpreadsheet_(),
      prefix = revenueToday_().slice(0, 7);
    getMonthlySheets_(ss).forEach(function (sheet) {
      var month = sheet.getName();
      if (revenueDate_(month, 1).slice(0, 7) === prefix)
        revenueSyncRates_(month, 'SYSTEM_TRIGGER', false);
    });
  } catch (error) {
    logSystemData_(
      'REVENUE_RATE_SYNC',
      'SYSTEM_TRIGGER',
      'Revenue_Rates',
      'ซิงก์ไม่สำเร็จ กรุณาตรวจสอบ API/สิทธิ์ UrlFetch',
      'FAILED'
    );
  }
}

function revenueAuthorizationError_(error) {
  return /script\.external_request|script\.scriptapp|authorization|permission|ไม่ได้รับอนุญาต|สิทธิ์|อนุญาต/i.test(
    String((error && error.message) || error)
  );
}
function revenueFriendlyError_(error) {
  if (revenueAuthorizationError_(error))
    return 'GAS ยังไม่ได้รับสิทธิ์เชื่อมต่อ API หรือตั้งเวลา\n1. ให้เจ้าของ Deployment เปิด Apps Script editor\n2. ถ้ากำหนด oauthScopes เอง ให้เพิ่ม script.external_request และ script.scriptapp โดยเก็บ scope เดิมไว้\n3. เลือกฟังก์ชัน setupRevenueAuthorization_ แล้วกด Run และอนุญาตสิทธิ์ Google\n4. อัปเดต Deployment เป็น New version แล้วเปิดเว็บใหม่และกดซิงก์อีกครั้ง\nถ้าองค์กรบล็อกการอนุญาต ให้ผู้ดูแล Google Workspace ตรวจนโยบาย แอปไม่สามารถให้สิทธิ์ตัวเองได้';
  return 'ดำเนินการไม่สำเร็จ: ' + String((error && error.message) || error);
}
/** Editor-only setup. No token, payout, sheet mutation, notification or trigger creation. */
function setupRevenueAuthorization_() {
  var response = UrlFetchApp.fetch('https://www.google.com/generate_204', {
    method: 'get',
    muteHttpExceptions: true,
    followRedirects: false
  });
  if (response.getResponseCode() !== 204 && response.getResponseCode() !== 200)
    throw Error('ทดสอบการเชื่อมต่อไม่สำเร็จ HTTP ' + response.getResponseCode());
  ScriptApp.getProjectTriggers(); // Request the permission used by the opt-in scheduler, without creating one.
  return 'อนุญาต external_request และตรวจสิทธิ์ trigger แล้ว กรุณาอัปเดต Deployment แล้วกลับไปซิงก์เรท';
}

// Frozen management-report snapshots. Approval never trusts client-provided totals or status.
function officialReportHash_(payload) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(payload))
  );
}
function officialMCMap_(ss, month) {
  var map = {};
  try {
    var context = bonusMonthContext_(month);
    context.blocks.forEach(function (block) {
      Object.keys(context.dayCols).forEach(function (day) {
        var name = String(block.mc[context.dayCols[day]] || '').trim();
        if (name) map[teamTikTokLookupKey_(block.team) + '|' + day] = name;
      });
    });
  } catch (error) {}
  var sheet = ss.getSheetByName('ACEB_Export_Metadata');
  if (sheet && sheet.getLastRow() > 1)
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, 8)
      .getDisplayValues()
      .forEach(function (row) {
        var key = teamTikTokLookupKey_(row[2]) + '|' + Number(row[1]);
        if (
          accessIdentityKey_(row[0]) === accessIdentityKey_(month) &&
          String(row[7] || '').trim() &&
          !Object.prototype.hasOwnProperty.call(map, key)
        )
          map[key] = String(row[7]).trim();
      });
  return map;
}
function createOfficialBonusReport(month, options, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      var actor = requireRole_(sessionToken, 'ADMIN'),
        scope = mcAccessScope_(actor);
      options = options || {};
      var kind = String(options.kind || 'VJ').toUpperCase(),
        period = String(options.period || 'daily');
      if (['VJ', 'MC'].indexOf(kind) < 0 || ['daily', 'monthly'].indexOf(period) < 0)
        throw Error('ชนิดรายงานไม่ถูกต้อง');
      var data = getRevenueDashboardImpl_(month, { team: options.team || 'ALL' }, sessionToken);
      if (!data.success) throw Error(data.error);
      var sourceSheet = getTargetSheet_(data.month),
        day = period === 'daily' ? Number(options.day) : null;
      if (day != null) requireDailyEntryDay_(sourceSheet, day);
      var ss = openAppSpreadsheet_(),
        schedule = officialMCMap_(ss, data.month),
        config = revenueReadConfig_(ss, data.month),
        rows = [];
      if (kind === 'VJ')
        data.vjs.forEach(function (person) {
          var days = person.daily.filter(function (d) {
            return day == null || d.day === day;
          });
          rows.push({
            key: person.key,
            name: person.name,
            teams: person.teams.slice(),
            units: days.reduce(function (n, d) {
              return n + d.coins;
            }, 0),
            bonusTHB: days.reduce(function (n, d) {
              return n + d.dailyBonusTHB;
            }, 0),
            tier: day == null ? '—' : days.length ? days[0].dailyTier : 0,
            liveDays:
              day == null
                ? (person.liveDayNumbers || []).length
                : (person.liveDayNumbers || []).indexOf(day) >= 0
                  ? 1
                  : 0,
            workDays: days.length,
            profilePic: person.profilePic || ''
          });
        });
      else {
        var groups = {};
        data.teams.forEach(function (team) {
          team.daily.forEach(function (d) {
            if (day != null && d.day !== day) return;
            var mc =
              schedule[teamTikTokLookupKey_(team.team) + '|' + d.day] ||
              team.mc ||
              'ยังไม่กำหนด MC';
            if (isNonWorkingMCSchedule_(mc)) return;
            if (!scope.all && scope.identities.indexOf(accessIdentityKey_(mc)) < 0) return;
            var key =
              accessIdentityKey_(mc) + (day != null ? '|' + teamTikTokLookupKey_(team.team) : '');
            if (!groups[key])
              groups[key] = {
                key: key,
                name: mc,
                teams: [],
                units: 0,
                bonusTHB: 0,
                tier: day == null ? '—' : 0,
                liveDays: 0,
                workDays: 0,
                days: {}
              };
            var row = groups[key];
            if (row.teams.indexOf(team.team) < 0) row.teams.push(team.team);
            row.units += d.coins;
            row.bonusTHB += d.dailyBonusTHB;
            row.workDays++;
            row.days[d.day] = true;
            if (day != null) row.tier = Math.max(Number(row.tier) || 0, Number(d.dailyTier) || 0);
          });
        });
        rows = Object.keys(groups).map(function (key) {
          var row = groups[key];
          row.liveDays = Object.keys(row.days).length;
          delete row.days;
          return row;
        });
      }
      rows.sort(function (a, b) {
        return b.units - a.units || a.name.localeCompare(b.name);
      });
      var teams = {};
      rows.forEach(function (row) {
        row.teams.forEach(function (team) {
          teams[team] = true;
        });
      });
      var totals = {
        units: rows.reduce(function (n, r) {
          return n + r.units;
        }, 0),
        bonusTHB: rows.reduce(function (n, r) {
          return n + r.bonusTHB;
        }, 0),
        people:
          kind === 'MC'
            ? Object.keys(
                rows.reduce(function (map, r) {
                  if (r.workDays > 0) map[accessIdentityKey_(r.name)] = true;
                  return map;
                }, {})
              ).length
            : period === 'daily'
              ? rows.filter(function (r) {
                  return r.liveDays > 0;
                }).length
              : rows.length
      };
      var now = new Date().toISOString(),
        id =
          'ACE-LIVE-Bonus-' +
          revenueToday_().replace(/-/g, '') +
          '-' +
          Utilities.getUuid().replace(/-/g, '').slice(0, 12).toUpperCase(),
        payload = {
          id: id,
          month: data.month,
          kind: kind,
          period: period,
          day: day,
          unit: config.inputUnit,
          brand: config.reportBrand || 'ACE LIVE TRACKING',
          logo: config.reportLogo || '',
          rowsPerPage: config.reportRowsPerPage || 12,
          preparedName: actor.name || actor.username,
          preparedAt: now,
          preparedLabel: config.preparedLabel || 'ผู้จัดทำรายงาน (Prepared By)',
          approvedLabel: config.approvedLabel || 'ผู้อนุมัติจ่ายโบนัส (Approved By)',
          configRevision: data.calculationVersion,
          teams: Object.keys(teams),
          rows: rows,
          totals: totals,
          policy: 'โบนัสรายวันตามขั้นและการต่อขั้นที่กำหนด ไม่รวมค่าคอมรายเดือน ไม่มีเพดานเงิน'
        };
      if (Math.max(1, Math.ceil(rows.length / payload.rowsPerPage)) > (config.reportMaxPages || 20))
        throw Error('จำนวนหน้าเกินที่ตั้งไว้ กรุณากรองทีม/เพิ่มแถวต่อหน้าหรือปรับจำนวนหน้าสูงสุด');
      var json = JSON.stringify(payload);
      if (json.length > 45000) throw Error('รายงานใหญ่เกินไป กรุณาเลือกทีมเพื่อลดขนาด');
      var lock = LockService.getScriptLock();
      if (!lock.tryLock(10000)) throw Error('กำลังสร้างรายงานพร้อมกัน');
      try {
        var store = ss.getSheetByName('Official_Bonus_Reports');
        if (!store) {
          store = ss.insertSheet('Official_Bonus_Reports');
          store.appendRow([
            'Document_ID',
            'Month',
            'Kind',
            'Period',
            'Created_By',
            'Created_At',
            'Status',
            'Snapshot_JSON',
            'Hash',
            'Approved_By',
            'Approved_At'
          ]);
        }
        store
          .getRange(store.getLastRow() + 1, 1, 1, 11)
          .setValues([
            [
              id,
              data.month,
              kind,
              period,
              actor.username,
              now,
              'DRAFT',
              json,
              officialReportHash_(payload),
              '',
              ''
            ]
          ]);
      } finally {
        lock.releaseLock();
      }
      return {
        success: true,
        report: Object.assign({}, payload, { status: 'DRAFT', approvedBy: '', approvedAt: '' })
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
}
function officialReadRecord_(ss, id) {
  id = String(id || '');
  if (!/^ACE-LIVE-Bonus-\d{8}-[A-F0-9]{12}$/i.test(id)) throw Error('เลขเอกสารไม่ถูกต้อง');
  var store = ss.getSheetByName('Official_Bonus_Reports'),
    row = appFindRow_(store, 1, id);
  if (row) {
    var values = store.getRange(row, 1, 1, 11).getValues()[0],
      payload = JSON.parse(values[7]);
    if (officialReportHash_(payload) !== values[8])
      throw Error('ข้อมูลรายงานไม่ตรงกับ snapshot ที่บันทึก');
    return { store: store, row: row, values: values, payload: payload };
  }
  throw Error('ไม่พบรายงาน');
}
function getOfficialBonusReport(id, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      var actor = requireRole_(sessionToken, 'ADMIN'),
        scope = mcAccessScope_(actor),
        record = officialReadRecord_(openAppSpreadsheet_(), id);
      if (!scope.all) {
        if (
          (!record.payload.teams.length && record.values[4] !== actor.username) ||
          !record.payload.teams.every(function (team) {
            return mcCanSeeTeam_(scope, team);
          }) ||
          (record.payload.kind === 'MC' &&
            !record.payload.rows.every(function (row) {
              return scope.identities.indexOf(accessIdentityKey_(row.name)) >= 0;
            }))
        )
          throw Error('Access Denied: รายงานนี้มีข้อมูลนอกสิทธิ์ปัจจุบัน');
      }
      return {
        success: true,
        report: Object.assign({}, record.payload, {
          status: record.values[6],
          approvedBy: record.values[9] || '',
          approvedAt: record.values[10] || ''
        })
      };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
}
function approveOfficialBonusReport(id, sessionToken) {
  var lock,
    locked = false;
  try {
    var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw Error('กำลังอนุมัติพร้อมกัน');
    locked = true;
    var record = officialReadRecord_(openAppSpreadsheet_(), id);
    if (record.values[6] === 'APPROVED') return { success: true, message: 'เอกสารนี้อนุมัติแล้ว' };
    record.store
      .getRange(record.row, 7, 1, 5)
      .setValues([
        [
          'APPROVED',
          record.values[7],
          record.values[8],
          actor.name || actor.username,
          new Date().toISOString()
        ]
      ]);
    return { success: true, message: 'อนุมัติรายงานแล้ว' };
  } catch (error) {
    return { success: false, error: error.message };
  } finally {
    if (locked) lock.releaseLock();
  }
}
function listOfficialBonusReports(month, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      var actor = requireRole_(sessionToken, 'ADMIN'),
        scope = mcAccessScope_(actor),
        store = openAppSpreadsheet_().getSheetByName('Official_Bonus_Reports'),
        out = [];
      if (store && store.getLastRow() > 1) {
        var n = store.getLastRow() - 1,
          start = Math.max(2, store.getLastRow() - 199);
        store
          .getRange(start, 1, Math.min(n, 200), 11)
          .getValues()
          .reverse()
          .forEach(function (row) {
            if (month && accessIdentityKey_(row[1]) !== accessIdentityKey_(month)) return;
            var p;
            try {
              p = JSON.parse(row[7]);
            } catch (error) {
              return;
            }
            if (
              !scope.all &&
              ((!p.teams.length && row[4] !== actor.username) ||
                !p.teams.every(function (team) {
                  return mcCanSeeTeam_(scope, team);
                }) ||
                (p.kind === 'MC' &&
                  !p.rows.every(function (r) {
                    return scope.identities.indexOf(accessIdentityKey_(r.name)) >= 0;
                  })))
            )
              return;
            out.push({
              id: row[0],
              month: row[1],
              kind: row[2],
              period: row[3],
              status: row[6],
              createdAt: row[5]
            });
          });
      }
      return { success: true, reports: out.slice(0, 50) };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
}

function revenueContinuation_(input, steps, kind) {
  var last = steps[steps.length - 1],
    previous = steps[steps.length - 2],
    unitStep = last
      ? previous
        ? last.minimum - previous.minimum
        : last.minimum
      : kind === 'MC'
        ? 60000
        : 30000,
    amountStep = last
      ? previous
        ? Math.max(0, last.amountTHB - previous.amountTHB)
        : last.amountTHB
      : kind === 'MC'
        ? 150
        : 300;
  input = input || {};
  if (input.enabled != null && typeof input.enabled !== 'boolean')
    throw Error('สถานะต่อขั้นอัตโนมัติไม่ถูกต้อง');
  var enabled = input.enabled !== false,
    units = input.stepUnits == null || input.stepUnits === '' ? unitStep : Number(input.stepUnits),
    amount = input.stepTHB == null || input.stepTHB === '' ? amountStep : Number(input.stepTHB);
  if (
    !Number.isSafeInteger(units) ||
    units <= 0 ||
    !isFinite(amount) ||
    amount < 0 ||
    amount > 1e12
  )
    throw Error('ต่อขั้นอัตโนมัติ: ช่วงยอดต้องเป็นจำนวนเต็มมากกว่า 0 และโบนัสเพิ่มต้องไม่ติดลบ');
  return { enabled: enabled, stepUnits: units, stepTHB: amount };
}
function revenueDailyAward_(units, steps, continuation) {
  var award = 0,
    score = 0,
    extra = 0;
  steps.forEach(function (step, i) {
    if (units >= step.minimum) {
      award = step.amountTHB;
      score = step.score == null ? i + 1 : step.score;
    }
  });
  var last = steps[steps.length - 1];
  if (last && continuation && continuation.enabled && units >= last.minimum) {
    extra = Math.floor((units - last.minimum) / continuation.stepUnits);
    award = last.amountTHB + extra * continuation.stepTHB;
    score = (last.score == null ? steps.length : last.score) + extra;
  }
  if (!isFinite(award) || award > Number.MAX_SAFE_INTEGER || !Number.isSafeInteger(score))
    throw Error('ยอดโบนัสหรือ Tier ใหญ่เกินความแม่นยำของระบบตัวเลข');
  return { amountTHB: award, score: score, automaticSteps: extra };
}

function revenueMergeDayStatus_(old, row) {
  var raw = String(row.value == null ? '' : row.value)
      .trim()
      .toUpperCase(),
    status = String(row.status || '').toUpperCase();
  if (Number(row.diamonds) > 0 || status === 'DIAMOND' || status === 'LIVE' || raw === 'LIVE')
    status = 'LIVE';
  else if (status === 'ZERO' || raw === '0') status = 'ZERO';
  else if (raw === 'OFF' || raw === 'HOLIDAY') status = raw;
  else if (!raw) status = 'MISSING';
  else status = 'OTHER';
  var rank = { MISSING: 0, OTHER: 1, HOLIDAY: 2, OFF: 3, ZERO: 4, LIVE: 5 };
  return !old || rank[status] > rank[old] ? status : old;
}
function revenueProfileStatuses_(map, month, count) {
  var today = '';
  try {
    today = revenueToday_();
  } catch (error) {}
  var counts = { LIVE: 0, ZERO: 0, OFF: 0, HOLIDAY: 0, MISSING: 0, FUTURE: 0, OTHER: 0 },
    days = [];
  for (var day = 1; day <= count; day++) {
    var status = map[day] || 'MISSING';
    if (status === 'MISSING' && today && revenueDate_(month, day) > today) status = 'FUTURE';
    counts[status]++;
    days.push({ day: day, status: status });
  }
  return { dayStatuses: days, dataStatusCounts: counts };
}

// === PERFORMANCE_CORE_START ===
/** Reusable, bounded helpers. Never use shared cache as an authorization decision. */
function appResponse_(success, data, error) {
  return success
    ? { success: true, data: data }
    : { success: false, error: String((error && error.message) || error || 'ดำเนินการไม่สำเร็จ') };
}
function appWithLock_(callback) {
  var lock = LockService.getScriptLock(),
    locked = false;
  try {
    if (lock.tryLock) {
      locked = lock.tryLock(10000);
      if (!locked) throw Error('มีผู้ใช้งานบันทึกพร้อมกัน กรุณาลองใหม่ภายในสักครู่');
    } else {
      lock.waitLock(10000);
      locked = true;
    }
    return callback();
  } finally {
    if (locked) lock.releaseLock();
  }
}
function appFindRow_(sheet, column, value) {
  if (!sheet || sheet.getLastRow() < 2) return 0;
  var range = sheet.getRange(2, column, sheet.getLastRow() - 1, 1);
  if (range.createTextFinder) {
    var finder = range.createTextFinder(String(value)).matchEntireCell(true).matchCase(false);
    if (finder.useRegularExpression) finder.useRegularExpression(false);
    var hit = finder.findNext();
    return hit ? hit.getRow() : 0;
  }
  var values = range.getDisplayValues ? range.getDisplayValues() : range.getValues();
  for (var i = 0; i < values.length; i++)
    if (accessIdentityKey_(values[i][0]) === accessIdentityKey_(value)) return i + 2;
  return 0;
}
function appA1_(row, column) {
  var letters = '';
  for (var n = column; n > 0; n = Math.floor((n - 1) / 26))
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  return letters + row;
}
function appReadGrid_(sheet, rowCount, columnCount) {
  rowCount = rowCount == null ? sheet.getLastRow() : rowCount;
  columnCount = columnCount == null ? sheet.getLastColumn() : columnCount;
  if (rowCount * columnCount > 500000)
    throw Error('ชีตใหญ่เกิน 500,000 เซลล์ต่อการอ่าน กรุณาแยกงวดหรือย้ายข้อมูลเก่าไปคลัง');
  if (rowCount < 1 || columnCount < 1) return [];
  return sheet.getRange(1, 1, rowCount, columnCount).getValues();
}
function appCachedRead_(namespace, key, seconds, loader) {
  var version = revenueCacheVersion_();
  if (version == null) return loader();
  var cacheKey;
  try {
    cacheKey =
      'app_' +
      namespace +
      '_' +
      Utilities.base64EncodeWebSafe(
        Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, version + '|' + key)
      ).substring(0, 40);
    var cached = revenueCacheRead_(cacheKey);
    if (cached != null) return cached;
  } catch (error) {
    return loader();
  }
  var result = loader();
  revenueCacheWrite_(cacheKey, result, seconds || 1500);
  return result;
}
/** One rectangular write, preserving formulas and untouched cells. Caller must hold a script lock. */
function appPatchCells_(sheet, patches, snapshot) {
  if (!patches.length) return 0;
  var top = Infinity,
    left = Infinity,
    bottom = 0,
    right = 0;
  patches.forEach(function (p) {
    if (!Number.isSafeInteger(p.row) || !Number.isSafeInteger(p.col) || p.row < 1 || p.col < 1)
      throw Error('ตำแหน่งข้อมูลไม่ถูกต้อง');
    top = Math.min(top, p.row);
    bottom = Math.max(bottom, p.row);
    left = Math.min(left, p.col);
    right = Math.max(right, p.col);
  });
  var height = bottom - top + 1,
    width = right - left + 1;
  if (height * width > 500000) throw Error('ชุดข้อมูลใหญ่เกินไป กรุณาแบ่งบันทึกเป็นชุดย่อย');
  var range = sheet.getRange(top, left, height, width),
    values = snapshot
      ? Array.from({ length: height }, function (_, i) {
          return Array.from({ length: width }, function (_, j) {
            return (snapshot[top + i - 1] || [])[left + j - 1] ?? '';
          });
        })
      : range.getValues(),
    formulas = range.getFormulas ? range.getFormulas() : null;
  var rows = values.map(function (row, i) {
    return row.map(function (value, j) {
      return formulas && formulas[i] && formulas[i][j]
        ? formulas[i][j]
        : sheetText_(value);
    });
  });
  patches.forEach(function (p) {
    rows[p.row - top][p.col - left] =
      sheetText_(p.value);
  });
  range.setValues(rows);
  return patches.length;
}
function appReadAccount_(username) {
  var sheet = openAppSpreadsheet_().getSheetByName('Admin_Users'),
    row = appFindRow_(sheet, 1, username);
  if (!row) throw Error('บัญชีเจ้าของงานถูกลบหรือไม่มีสิทธิ์');
  var values = sheet.getRange(row, 3, 1, 2).getValues()[0];
  return {
    username: username,
    name: String(values[0] || username),
    role: normalizeRole_(values[1])
  };
}
function flushPerformanceCache(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    invalidateRevenueCache_();
    return { success: true, message: 'ล้าง cache แล้ว' };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
/** One authenticated startup payload; no all-month prefetch and no secrets. */
function getAppStartupData(sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      var actor = requireRole_(sessionToken, 'SESSION'),
        system = getPublicSystemInfo(),
        payload = { system: system, role: actor.role };
      if (actor.role === 'SUPER_ADMIN') payload.entrySetup = getDailyEntrySetup('', sessionToken);
      else if (actor.role === 'ADMIN') {
        var access = getMCPageAccessForUser_(actor.username || actor.name),
          catalog = mcPageCatalog_();
        payload.mcPageAccess = access;
        payload.firstAllowedPage =
          catalog.filter(function (p) {
            return access.active && access.pages.indexOf(p.id) >= 0;
          })[0]?.id || '';
        if (!access.configured || access.pages.indexOf('form') >= 0)
          payload.entrySetup = getDailyEntrySetup('', sessionToken);
      } else if (actor.role === 'VJ')
        payload.revenue = getRevenueDashboardImpl_(
          '',
          { pageSize: 25, includeDaily: false },
          sessionToken
        );
      return appResponse_(true, payload);
    } catch (error) {
      return appResponse_(false, null, error);
    }
  });
}
/** Caller holds lock; update key/value configuration with one read and one write. */
function appUpsertConfig_(sheet, updates, existing) {
  var rows = (existing || sheet.getRange(1, 1, sheet.getLastRow(), 2).getValues()).map(
      function (row) {
        return row.slice(0, 2);
      }
    ),
    index = Object.create(null);
  rows.forEach(function (row, i) {
    index[
      String(row[0] || '')
        .trim()
        .toLowerCase()
    ] = i;
  });
  Object.keys(updates).forEach(function (key) {
    var i = index[key];
    if (i == null) {
      i = rows.length;
      rows.push([key, '']);
      index[key] = i;
    }
    rows[i][1] = updates[key];
  });
  if (sheet.getMaxRows && sheet.getMaxRows() < rows.length)
    sheet.insertRowsAfter(sheet.getMaxRows(), rows.length - sheet.getMaxRows());
  sheet.getRange(1, 1, rows.length, 2).setValues(
    rows.map(function (row) {
      return row.map(function (value) {
        return typeof value === 'string' && value.charAt(0) === '=' ? "'" + value : value;
      });
    })
  );
  invalidateRevenueCache_();
}
// === PERFORMANCE_JOBS_START ===
// One durable checkpoint per month. This is an analytical snapshot, never a payout approval.
var PERFORMANCE_JOB_PREFIX_ = 'ACE_JOB_';
function performanceJobRead_(id) {
  if (!/^[a-f0-9]{24}$/i.test(String(id))) throw Error('รหัสงานไม่ถูกต้อง');
  var raw = PropertiesService.getScriptProperties().getProperty(PERFORMANCE_JOB_PREFIX_ + id);
  if (!raw) throw Error('ไม่พบงาน');
  return JSON.parse(raw);
}
function performanceJobWrite_(job) {
  job.updatedAt = new Date().toISOString();
  var raw = JSON.stringify(job);
  if (raw.length > 7000) throw Error('สถานะงานใหญ่เกินไป');
  PropertiesService.getScriptProperties().setProperty(PERFORMANCE_JOB_PREFIX_ + job.id, raw);
}
function performanceJobPublic_(job) {
  return {
    id: job.id,
    status: job.status,
    months: job.months,
    completed: job.cursor,
    total: job.months.length,
    phase: job.phase || 'VJ',
    processedInMonth: job.processedInMonth || 0,
    monthItemCount: job.monthItemCount || 0,
    percent: Math.floor(
      ((job.cursor + (job.monthItemCount ? (job.processedInMonth || 0) / job.monthItemCount : 0)) /
        job.months.length) *
        100
    ),
    error: job.error || '',
    updatedAt: job.updatedAt,
    rows: job.rows || 0,
    resultSheet: job.sheet || '',
    sourceRevision: job.version
  };
}
function performanceEnsureTrigger_() {
  var existing = ScriptApp.getProjectTriggers().filter(function (t) {
    return t.getHandlerFunction() === 'performanceJobWorker_';
  });
  if (!existing.length)
    ScriptApp.newTrigger('performanceJobWorker_').timeBased().everyMinutes(1).create();
}
function startPerformanceSummary(months, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
      return appWithLock_(function () {
        var props = PropertiesService.getScriptProperties(),
          all = props.getProperties(),
          keys = Object.keys(all).filter(function (k) {
            return k.indexOf(PERFORMANCE_JOB_PREFIX_) === 0;
          });
        if (keys.length >= 20) throw Error('มีงานที่เก็บไว้ครบ 20 งาน กรุณาลบงานเก่าก่อน');
        var available = getMonthlySheets_(openAppSpreadsheet_()).map(function (s) {
          return s.getName();
        });
        months = Array.isArray(months) && months.length ? months : available;
        if (!months.length || months.length > 24) throw Error('เลือก 1–24 เดือนต่อหนึ่งงาน');
        months = months.filter(function (m, i, list) {
          return list.indexOf(m) === i;
        });
        if (
          months.some(function (m) {
            return available.indexOf(m) < 0;
          })
        )
          throw Error('เลือกได้เฉพาะชีตรายเดือน');
        performanceEnsureTrigger_();
        var job = {
          id: Utilities.getUuid().replace(/-/g, '').substring(0, 24),
          owner: actor.username,
          status: 'QUEUED',
          months: months,
          cursor: 0,
          rows: 0,
          version: revenueCacheVersion_(),
          leaseUntil: 0,
          attempts: 0,
          createdAt: new Date().toISOString()
        };
        performanceJobWrite_(job);
        return appResponse_(true, performanceJobPublic_(job));
      });
    } catch (error) {
      return appResponse_(false, null, error);
    }
  });
}
function getPerformanceSummaryStatus(id, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    return appResponse_(true, performanceJobPublic_(performanceJobRead_(id)));
  } catch (error) {
    return appResponse_(false, null, error);
  }
}
function cancelPerformanceSummary(id, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    return appWithLock_(function () {
      var job = performanceJobRead_(id);
      if (['QUEUED', 'RUNNING'].indexOf(job.status) >= 0) {
        job.status = 'CANCELLED';
        performanceJobWrite_(job);
      }
      return appResponse_(true, performanceJobPublic_(job));
    });
  } catch (error) {
    return appResponse_(false, null, error);
  }
}
function getPerformanceSummaryRows(id, page, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      requireRole_(sessionToken, 'SUPER_ADMIN');
      var job = performanceJobRead_(id);
      if (job.status !== 'DONE') throw Error('งานยังไม่เสร็จ หรือ snapshot ไม่สมบูรณ์');
      var sheet = openAppSpreadsheet_().getSheetByName(job.sheet);
      if (!sheet) throw Error('ไม่พบชีตผลลัพธ์');
      page = Math.max(1, Math.min(Math.ceil(job.rows / 50) || 1, Math.floor(Number(page) || 1)));
      var count = Math.min(50, Math.max(0, job.rows - (page - 1) * 50));
      return appResponse_(true, {
        page: page,
        total: job.rows,
        headers: performanceJobHeaders_(),
        rows: count ? sheet.getRange(2 + (page - 1) * 50, 1, count, 10).getValues() : []
      });
    } catch (error) {
      return appResponse_(false, null, error);
    }
  });
}
function removePerformanceSummary(id, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    return appWithLock_(function () {
      var job = performanceJobRead_(id);
      if (job.status === 'RUNNING' && job.leaseUntil > Date.now())
        throw Error('กรุณายกเลิกและรอ worker หยุดก่อนลบ');
      var ss = openAppSpreadsheet_(),
        sheet = job.sheet && ss.getSheetByName(job.sheet);
      if (sheet) ss.deleteSheet(sheet);
      PropertiesService.getScriptProperties().deleteProperty(PERFORMANCE_JOB_PREFIX_ + id);
      return appResponse_(true, { id: id, status: 'REMOVED' });
    });
  } catch (error) {
    return appResponse_(false, null, error);
  }
}
function performanceJobHeaders_() {
  return [
    'Month',
    'Kind',
    'Key',
    'Name / Team',
    'Teams',
    'Units',
    'Daily bonus THB',
    'Monthly commission THB',
    'Total payout THB',
    'Config revision'
  ];
}
function performanceJobRows_(result) {
  var rows = [];
  ['vjs', 'teams'].forEach(function (kind) {
    (result[kind] || []).forEach(function (p) {
      function literal(value) {
        value = String(value || '');
        return /^[=+\-@]/.test(value) ? "'" + value : value;
      }
      rows.push([
        result.month,
        kind === 'vjs' ? 'VJ' : 'TEAM',
        literal(p.key || p.team),
        literal(p.name || p.team),
        literal((p.teams || [p.team]).join(', ')),
        p.coins || 0,
        p.dailyBonusTHB || 0,
        p.commissionTHB == null ? '' : p.commissionTHB,
        p.totalPayoutTHB == null ? '' : p.totalPayoutTHB,
        result.calculationVersion || 'UNCONFIGURED'
      ]);
    });
  });
  return rows;
}
function revenuePersonKey_(v) {
  return accessIdentityKey_(v.tiktokId && v.tiktokId !== '-' ? v.tiktokId : v.vjName).replace(
    /^@/,
    ''
  );
}
/** Job source stays permission-scoped and versioned; it is not an authorization cache. */
function performanceNextBatch_(job) {
  return withAppRequest_('job:' + job.id, function () {
    var owner = appReadAccount_(job.owner);
    if (owner.role !== 'SUPER_ADMIN') throw Error('เจ้าของงานไม่มีสิทธิ์ SUPER_ADMIN แล้ว');
    appRequest_.user = owner;
    appRequest_.jobSourceCache = true;
    if (revenueCacheVersion_() !== job.version)
      throw Error('STALE: ข้อมูลต้นทางเปลี่ยน กรุณาสร้างงานใหม่');
    var month = job.months[job.cursor],
      access = mcAccessScope_(owner),
      source = readRevenueScopedSource_(month, access, owner, 'job:' + job.id);
    if (!source.success) throw Error(source.error || 'อ่านเดือนนี้ไม่สำเร็จ');
    var people = Object.create(null),
      teams = Object.create(null);
    (source.allVJsDetailed || []).forEach(function (v) {
      people[revenuePersonKey_(v)] = true;
      teams[teamTikTokLookupKey_(v.teamName)] = true;
    });
    var personKeys = Object.keys(people).sort(),
      teamKeys = Object.keys(teams).sort(),
      phase = job.phase || 'VJ',
      offset = job.itemCursor || 0;
    if (phase === 'VJ' && offset >= personKeys.length) {
      phase = 'TEAM';
      offset = 0;
    }
    var keys =
      phase === 'VJ' ? personKeys.slice(offset, offset + 50) : teamKeys.slice(offset, offset + 1);
    if (!keys.length)
      return {
        output: [],
        phase: 'VJ',
        itemCursor: 0,
        monthComplete: true,
        itemCount: personKeys.length + teamKeys.length
      };
    var keySet = Object.create(null);
    keys.forEach(function (key) {
      keySet[key] = true;
    });
    appRequest_.jobBatch = { kind: phase, keys: keySet };
    appRequest_.jobSource = { month: month, value: source };
    var result = getRevenueDashboardImpl_(month, { includeDaily: false }, 'job:' + job.id);
    if (!result.success) throw Error(result.error || 'คำนวณไม่สำเร็จ');
    // Enforce projection even for older engines/tests so a partial team aggregate is never emitted.
    var output = performanceJobRows_(
      Object.assign({}, result, {
        vjs: phase === 'VJ' ? result.vjs : [],
        teams: phase === 'TEAM' ? result.teams : []
      })
    );
    offset += keys.length;
    var done = phase === 'TEAM' && offset >= teamKeys.length;
    if (phase === 'VJ' && offset >= personKeys.length) {
      phase = 'TEAM';
      offset = 0;
    }
    return {
      output: output,
      phase: done ? 'VJ' : phase,
      itemCursor: done ? 0 : offset,
      monthComplete: done,
      itemCount: personKeys.length + teamKeys.length,
      processed: done
        ? personKeys.length + teamKeys.length
        : phase === 'VJ'
          ? offset
          : personKeys.length + offset
    };
  });
}
function performanceJobWorker_() {
  var started = Date.now(),
    job;
  try {
    job = appWithLock_(function () {
      var props = PropertiesService.getScriptProperties().getProperties(),
        keys = Object.keys(props).filter(function (k) {
          return k.indexOf(PERFORMANCE_JOB_PREFIX_) === 0;
        });
      for (var i = 0; i < keys.length; i++) {
        var candidate = JSON.parse(props[keys[i]]);
        if (
          candidate.status === 'QUEUED' ||
          (candidate.status === 'RUNNING' && candidate.leaseUntil < Date.now())
        ) {
          candidate.status = 'RUNNING';
          candidate.leaseUntil = Date.now() + 420000;
          candidate.lease = Utilities.getUuid();
          candidate.attempts = (candidate.attempts || 0) + 1;
          if (candidate.attempts > 5) {
            candidate.status = 'FAILED';
            candidate.error = 'เกินจำนวนครั้งที่ทำต่อ กรุณาแบ่งข้อมูลให้เล็กลง';
            performanceJobWrite_(candidate);
            continue;
          }
          performanceJobWrite_(candidate);
          return candidate;
        }
      }
      return null;
    });
    if (!job) {
      performanceStopIdleTrigger_();
      return;
    }
    while (job.cursor < job.months.length && Date.now() - started < 240000) {
      var batch = performanceNextBatch_(job);
      job = appWithLock_(function () {
        var current = performanceJobRead_(job.id);
        if (current.status !== 'RUNNING' || current.lease !== job.lease) return current;
        if (revenueCacheVersion_() !== job.version)
          throw Error('STALE: ข้อมูลต้นทางเปลี่ยน กรุณาสร้างงานใหม่');
        if (appReadAccount_(job.owner).role !== 'SUPER_ADMIN')
          throw Error('เจ้าของงานไม่มีสิทธิ์แล้ว');
        var ss = openAppSpreadsheet_();
        current.sheet = current.sheet || 'Job_' + current.id;
        var sheet = ss.getSheetByName(current.sheet);
        if (!sheet) {
          sheet = ss.insertSheet(current.sheet);
          sheet.getRange(1, 1, 1, 10).setValues([performanceJobHeaders_()]);
        }
        // Persist the destination before the write. Replay overwrites the same rows after termination.
        performanceJobWrite_(current);
        if (batch.output.length) {
          var required = current.rows + batch.output.length + 1;
          if (sheet.getMaxRows() < required)
            sheet.insertRowsAfter(sheet.getMaxRows(), required - sheet.getMaxRows());
          sheet.getRange(current.rows + 2, 1, batch.output.length, 10).setValues(batch.output);
        }
        current.rows += batch.output.length;
        current.phase = batch.phase;
        current.itemCursor = batch.itemCursor;
        current.monthItemCount = batch.itemCount;
        current.processedInMonth = batch.processed || 0;
        if (batch.monthComplete) {
          current.cursor++;
          current.monthItemCount = 0;
          current.processedInMonth = 0;
        }
        current.attempts = 0;
        current.status = current.cursor === current.months.length ? 'DONE' : 'RUNNING';
        current.leaseUntil = Date.now() + 420000;
        performanceJobWrite_(current);
        return current;
      });
      if (job.status !== 'RUNNING') break;
    }
    if (job.status === 'RUNNING')
      appWithLock_(function () {
        var latest = performanceJobRead_(job.id);
        if (latest.lease === job.lease && latest.status === 'RUNNING') {
          latest.status = 'QUEUED';
          latest.leaseUntil = 0;
          performanceJobWrite_(latest);
        }
      });
  } catch (error) {
    if (job)
      try {
        appWithLock_(function () {
          var latest = performanceJobRead_(job.id);
          if (latest.lease === job.lease && latest.status === 'RUNNING') {
            latest.status = String(error.message).indexOf('STALE:') === 0 ? 'STALE' : 'FAILED';
            latest.error = String(error.message || error).substring(0, 500);
            performanceJobWrite_(latest);
          }
        });
      } catch (ignored) {
        console.error('Job state update failed');
      }
    console.error(String(error.message || error));
  }
}

function performanceStopIdleTrigger_() {
  appWithLock_(function () {
    var props = PropertiesService.getScriptProperties().getProperties(),
      active = Object.keys(props).some(function (k) {
        return (
          k.indexOf(PERFORMANCE_JOB_PREFIX_) === 0 &&
          ['QUEUED', 'RUNNING'].indexOf(JSON.parse(props[k]).status) >= 0
        );
      });
    if (!active)
      ScriptApp.getProjectTriggers()
        .filter(function (t) {
          return t.getHandlerFunction() === 'performanceJobWorker_';
        })
        .forEach(function (t) {
          ScriptApp.deleteTrigger(t);
        });
  });
}

function listPerformanceSummaryJobs(sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    var props = PropertiesService.getScriptProperties().getProperties();
    return appResponse_(
      true,
      Object.keys(props)
        .filter(function (k) {
          return k.indexOf(PERFORMANCE_JOB_PREFIX_) === 0;
        })
        .map(function (k) {
          return performanceJobPublic_(JSON.parse(props[k]));
        })
        .sort(function (a, b) {
          return b.updatedAt.localeCompare(a.updatedAt);
        })
    );
  } catch (error) {
    return appResponse_(false, null, error);
  }
}

// === CHAT_OUTBOX_START ===
function chatOutboxHeaders_() {
  return [
    'ID',
    'Created_At',
    'Owner',
    'Status',
    'Month',
    'Message',
    'Attempts',
    'Lease_Until',
    'Lease',
    'Updated_At',
    'Summary'
  ];
}
function chatOutboxConfigured_() {
  return appCachedRead_('chat_configured', 'all', 1500, function () {
    if (!isChatNotificationEnabled_()) return false;
    var p = PropertiesService.getScriptProperties();
    return (
      (p.getProperty('LINE_ENABLED') !== 'false' &&
        !!p.getProperty('LINE_CHANNEL_ACCESS_TOKEN') &&
        !!p.getProperty('LINE_TO')) ||
      (p.getProperty('TELEGRAM_ENABLED') !== 'false' &&
        !!p.getProperty('TELEGRAM_BOT_TOKEN') &&
        !!p.getProperty('TELEGRAM_CHAT_IDS')) ||
      (p.getProperty('WECOM_ENABLED') !== 'false' && !!p.getProperty('WECOM_WEBHOOK_URL'))
    );
  });
}
function chatOutboxEnsureTrigger_() {
  if (
    !ScriptApp.getProjectTriggers().some(function (t) {
      return t.getHandlerFunction() === 'chatOutboxWorker_';
    })
  )
    ScriptApp.newTrigger('chatOutboxWorker_').timeBased().everyMinutes(1).create();
}
function enqueueDailyChat_(ss, message, actor, month) {
  if (!chatOutboxConfigured_())
    return {
      configured: false,
      success: false,
      summary: 'ช่องทางแชทปิดใช้งานหรือยังไม่ได้ตั้งค่า'
    };
  return appWithLock_(function () {
    var sheet = ss.getSheetByName('Chat_Outbox');
    if (sheet && sheet.getLastRow() >= 5001)
      throw Error('คิวแจ้งเตือนครบ 5,000 รายการ กรุณาเก็บถาวรรายการเก่าก่อน');
    chatOutboxEnsureTrigger_();
    if (!sheet) {
      sheet = ss.insertSheet('Chat_Outbox');
      sheet.getRange(1, 1, 1, 11).setValues([chatOutboxHeaders_()]);
    }
    var nextRow = sheet.getLastRow() + 1;
    if (sheet.getMaxRows() < nextRow)
      sheet.insertRowsAfter(sheet.getMaxRows(), nextRow - sheet.getMaxRows());
    var id = Utilities.getUuid().replace(/-/g, '').substring(0, 24),
      now = new Date().toISOString();
    sheet
      .getRange(nextRow, 1, 1, 11)
      .setValues([
        [
          id,
          now,
          actor.username,
          'QUEUED',
          month,
          String(message).substring(0, 5000),
          0,
          0,
          '',
          now,
          'รอส่งในเบื้องหลัง'
        ]
      ]);
    return {
      configured: true,
      success: false,
      queued: true,
      id: id,
      status: 'QUEUED',
      summary: 'รับข้อความเข้าคิวแล้ว ระบบจะส่งในเบื้องหลังประมาณ 1 นาที'
    };
  });
}
function chatOutboxPublic_(row) {
  return {
    id: row[0],
    createdAt: row[1],
    owner: row[2],
    status: row[3],
    month: row[4],
    attempts: Number(row[6]) || 0,
    updatedAt: row[9],
    retryAfter: Number(row[7]) || 0,
    summary: String(row[10] || '')
  };
}
function listChatOutbox(sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      requireRole_(sessionToken, 'SUPER_ADMIN');
      var sheet = openAppSpreadsheet_().getSheetByName('Chat_Outbox');
      if (!sheet || sheet.getLastRow() < 2) return appResponse_(true, []);
      var start = Math.max(2, sheet.getLastRow() - 49),
        rows = sheet.getRange(start, 1, sheet.getLastRow() - start + 1, 11).getValues();
      return appResponse_(true, rows.reverse().map(chatOutboxPublic_));
    } catch (error) {
      return appResponse_(false, null, error);
    }
  });
}
function retryChatOutbox(id, sessionToken) {
  return withAppRequest_(sessionToken, function () {
    try {
      var actor = requireRole_(sessionToken, 'SUPER_ADMIN');
      if (!/^[a-f0-9]{24}$/i.test(String(id))) throw Error('รหัสคิวไม่ถูกต้อง');
      return appWithLock_(function () {
        var sheet = openAppSpreadsheet_().getSheetByName('Chat_Outbox'),
          row = appFindRow_(sheet, 1, id);
        if (!row) throw Error('ไม่พบคิว');
        var values = sheet.getRange(row, 1, 1, 11).getValues()[0];
        if (['FAILED', 'PARTIAL', 'UNKNOWN', 'CANCELLED'].indexOf(values[3]) < 0)
          throw Error('คิวนี้ไม่อยู่ในสถานะที่ส่งซ้ำได้');
        chatOutboxEnsureTrigger_();
        values[2] = actor.username;
        values[3] = 'QUEUED';
        values[7] = 0;
        values[8] = '';
        values[9] = new Date().toISOString();
        values[10] = 'รอส่งซ้ำตามคำสั่ง SUPER_ADMIN';
        sheet.getRange(row, 1, 1, 11).setValues([values]);
        return appResponse_(true, chatOutboxPublic_(values));
      });
    } catch (error) {
      return appResponse_(false, null, error);
    }
  });
}
function chatOutboxClaim_() {
  return appWithLock_(function () {
    var ss = openAppSpreadsheet_(),
      sheet = ss.getSheetByName('Chat_Outbox');
    if (!sheet || sheet.getLastRow() < 2) return null;
    var rows = sheet.getRange(2, 1, Math.min(5000, sheet.getLastRow() - 1), 11).getValues(),
      candidate = -1;
    for (var i = 0; i < rows.length; i++) {
      if (rows[i][3] === 'SENDING' && Number(rows[i][7]) < Date.now()) {
        candidate = i;
        break;
      }
      if (rows[i][3] === 'QUEUED' && Number(rows[i][7] || 0) <= Date.now()) {
        candidate = i;
        break;
      }
    }
    if (candidate < 0) return null;
    var values = rows[candidate];
    if (values[3] === 'SENDING') {
      values[3] = 'UNKNOWN';
      values[9] = new Date().toISOString();
      values[10] = 'worker ขัดข้องระหว่างส่ง อาจส่งถึงแล้ว ระบบไม่ส่งซ้ำอัตโนมัติ';
      sheet.getRange(candidate + 2, 1, 1, 11).setValues([values]);
      return { skip: true };
    }
    var owner;
    try {
      owner = appReadAccount_(values[2]);
    } catch (error) {
      owner = null;
    }
    if (!owner || owner.role !== 'SUPER_ADMIN') {
      values[3] = 'CANCELLED';
      values[9] = new Date().toISOString();
      values[10] = 'เจ้าของรายการไม่มีสิทธิ์บันทึกยอดแล้ว';
      sheet.getRange(candidate + 2, 1, 1, 11).setValues([values]);
      return { skip: true };
    }
    values[3] = 'SENDING';
    values[6] = Number(values[6] || 0) + 1;
    values[7] = Date.now() + 420000;
    values[8] = Utilities.getUuid();
    values[9] = new Date().toISOString();
    sheet.getRange(candidate + 2, 1, 1, 11).setValues([values]);
    return {
      row: candidate + 2,
      id: values[0],
      lease: values[8],
      message: String(values[5]),
      owner: owner,
      month: values[4]
    };
  });
}
function chatOutboxWorker_() {
  var started = Date.now();
  for (var processed = 0; processed < 3 && Date.now() - started < 180000; processed++) {
    var item;
    try {
      item = chatOutboxClaim_();
      if (!item) break;
      if (item.skip) continue;
      var result;
      try {
        result = sendChatNotification_(item.message);
      } catch (error) {
        result = {
          configured: true,
          success: false,
          summary: 'ส่งแชทไม่สำเร็จ กรุณาตรวจสอบสถานะผู้ให้บริการ'
        };
      }
      appWithLock_(function () {
        var sheet = openAppSpreadsheet_().getSheetByName('Chat_Outbox'),
          row = appFindRow_(sheet, 1, item.id);
        if (!row) return;
        var values = sheet.getRange(row, 1, 1, 11).getValues()[0];
        if (values[3] !== 'SENDING' || values[8] !== item.lease) return;
        var throttled =
            /จำกัดการส่งแจ้งเตือนชั่วคราว/.test(result.summary || '') && Number(values[6]) < 5,
          ratio = String(result.summary || '').match(/^(\d+)\/(\d+)/),
          partial = ratio && Number(ratio[1]) > 0 && Number(ratio[1]) < Number(ratio[2]);
        values[3] = throttled
          ? 'QUEUED'
          : !result.configured
            ? 'SKIPPED'
            : result.success
              ? 'DELIVERED'
              : partial
                ? 'PARTIAL'
                : 'FAILED';
        values[7] = throttled ? Date.now() + 300000 : 0;
        values[8] = '';
        values[9] = new Date().toISOString();
        values[10] = String(result.summary || 'ส่งไม่สำเร็จ').substring(0, 1000);
        sheet.getRange(row, 1, 1, 11).setValues([values]);
        logSystemData_(
          'CHAT_' + values[3],
          item.owner.name || item.owner.username,
          item.month,
          values[10],
          result.success ? 'SUCCESS' : 'WARNING'
        );
      });
    } catch (error) {
      console.error('Chat outbox worker failed; inspect queue status');
      break;
    }
  }
  try {
    appWithLock_(function () {
      var sheet = openAppSpreadsheet_().getSheetByName('Chat_Outbox'),
        active =
          sheet &&
          sheet.getLastRow() > 1 &&
          sheet
            .getRange(2, 4, sheet.getLastRow() - 1, 1)
            .getValues()
            .some(function (row) {
              return row[0] === 'QUEUED' || row[0] === 'SENDING';
            });
      if (!active)
        ScriptApp.getProjectTriggers()
          .filter(function (t) {
            return t.getHandlerFunction() === 'chatOutboxWorker_';
          })
          .forEach(function (t) {
            ScriptApp.deleteTrigger(t);
          });
    });
  } catch (error) {
    console.error('Chat trigger cleanup failed');
  }
}


/** เวลาตัดรอบ/สรุปยอดประจำวัน (ตั้งค่าได้) — เก็บใน Script Properties: SUBMIT_ALERT_TIME = "HH:MM" */
var SUBMIT_ALERT_TIME_KEY_ = 'SUBMIT_ALERT_TIME';

function submissionAlertTime_() {
  var v = '';
  try { v = PropertiesService.getScriptProperties().getProperty(SUBMIT_ALERT_TIME_KEY_) || ''; } catch (e) {}
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '08:00';
}

/** true = ยังไม่ถึงเวลาตัดรอบ (นับเป็นยอดของวันก่อนหน้า) */
function submissionAlertBeforeCutoff_(now) {
  var p = submissionAlertTime_().split(':');
  var mins = now.getHours() * 60 + now.getMinutes();
  return mins < Number(p[0]) * 60 + Number(p[1]);
}

function getSubmissionAlertTime(sessionToken) {
  try {
    requireRole_(sessionToken, 'ADMIN');
    return { success: true, time: submissionAlertTime_() };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function saveSubmissionAlertTime(time, sessionToken) {
  try {
    requireRole_(sessionToken, 'SUPER_ADMIN');
    time = String(time || '').trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('รูปแบบเวลาไม่ถูกต้อง (HH:MM)');
    PropertiesService.getScriptProperties().setProperty(SUBMIT_ALERT_TIME_KEY_, time);
    return { success: true, time: time };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}








