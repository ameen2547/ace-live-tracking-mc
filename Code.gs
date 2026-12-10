/**
 * ACE LIVE Tracking - Web Application Backend (v8.5 Daily Reset 08:00 AM & Bilingual Export)
 * Developed for MC & VJ Daily Diamond Management, Schedule, KPI & Multi-Month Tracking
 */

// Spreadsheet ID (สามารถปรับเปลี่ยนหรือดึงจาก Script Properties ได้)
var SPREADSHEET_ID = '1V1RN0Vk9j_cSNVjenbidmY22x8V5SyXGSVvylW0yGic';

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('ACE LIVE Tracking - ระบบบันทึกและจัดการยอด Diamond & KPI')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1.0')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * ฟังก์ชันกลางสำหรับบันทึก Log กิจกรรมลงชีต System_Logs
 */
function logSystemData_(action, username, sheetTarget, details, status) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var logSheet = ss.getSheetByName('System_Logs');
    
    if (!logSheet) {
      logSheet = ss.insertSheet('System_Logs');
      logSheet.appendRow(['Timestamp', 'User', 'Action', 'Sheet_Target', 'Details', 'Status']);
      logSheet.getRange('A1:F1').setFontWeight('bold').setBackground('#0f172a').setFontColor('#ffffff');
    }
    
    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    logSheet.appendRow([nowStr, sanitizeCellText_(username || 'System', 100), sanitizeCellText_(action, 50), sanitizeCellText_(sheetTarget || '-', 100), sanitizeCellText_(details || '-', 1000), sanitizeCellText_(status || 'SUCCESS', 20)]);
  } catch (e) {
    Logger.log('Logging Error: ' + e.toString());
  }
}

/**
 * ระบบ Session ฝั่ง Server: สร้าง token ตอนล็อกอินแล้วเก็บไว้ใน CacheService (อายุ 6 ชม.)
 * ใช้ตรวจสิทธิ์ฝั่ง Server แทนการเชื่อค่า role ที่ส่งมาจากหน้าเว็บ
 */
var SESSION_TTL_SECONDS = 21600;

function createSessionToken_(user) {
  var token = Utilities.getUuid();
  CacheService.getScriptCache().put('session_' + token, JSON.stringify(user), SESSION_TTL_SECONDS);
  return token;
}

function getSessionUser_(token) {
  if (!token) return null;
  var cached = CacheService.getScriptCache().get('session_' + token.toString());
  if (!cached) return null;
  try { return JSON.parse(cached); } catch (e) { return null; }
}

function logoutUser(token) {
  if (token) CacheService.getScriptCache().remove('session_' + token.toString());
  return { success: true };
}

/**
 * ตรวจ session ก่อนทำงานทุกฟังก์ชันที่หน้าเว็บเรียกได้
 * ถ้าไม่ผ่านจะ throw AuthError_ แล้ว withAuth_ จะแปลงเป็น { success:false, authError:true }
 */
function AuthError_(message) {
  this.name = 'AuthError';
  this.message = message;
}

function requireSession_(token) {
  var user = getSessionUser_(token);
  if (!user) throw new AuthError_('Session หมดอายุหรือยังไม่ได้เข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่');
  return user;
}

function withAuth_(token, fn) {
  try {
    var user = requireSession_(token);
    return fn(user);
  } catch (e) {
    if (e instanceof AuthError_) {
      return { success: false, authError: true, message: e.message, error: e.message };
    }
    throw e;
  }
}

/**
 * ชีตระบบที่ห้ามอ่าน/เขียนผ่านฟังก์ชันข้อมูลรายเดือน
 */
var SYSTEM_SHEETS = ['Admin_Users', 'Team Data', 'MC_Schedule', 'KPI_Targets', 'vj mc all', 'Submission_Logs', 'System_Logs'];
var MONTH_NAMES = ["JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"];

function isSystemSheetName_(name) {
  var n = (name || '').toString().trim().toLowerCase();
  for (var k = 0; k < SYSTEM_SHEETS.length; k++) {
    if (n.indexOf(SYSTEM_SHEETS[k].toLowerCase()) !== -1) return true;
  }
  return false;
}

/**
 * ตรวจเลขวันที่ ต้องเป็นจำนวนเต็ม 1–31 เท่านั้น (กันการส่งค่าติดลบเพื่อเขียนทับคอลัมน์อื่น)
 */
function parseDayNumber_(dayNumber) {
  var s = (dayNumber === null || dayNumber === undefined) ? '' : dayNumber.toString().trim();
  if (!/^\d{1,2}$/.test(s)) throw new Error('วันที่ไม่ถูกต้อง: ' + s);
  var d = parseInt(s, 10);
  if (d < 1 || d > 31) throw new Error('วันที่ไม่ถูกต้อง: ' + s);
  return d;
}

/**
 * กันสูตร (Formula injection) เช่น =IMPORTXML(...) ที่พิมพ์มาจากหน้าเว็บ
 */
function sanitizeCellText_(value, maxLen) {
  var s = (value === null || value === undefined) ? '' : value.toString().trim();
  if (maxLen && s.length > maxLen) s = s.substring(0, maxLen);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

/**
 * จำกัดการล็อกอินผิด: ผิดเกิน 5 ครั้งใน 15 นาที จะถูกล็อกชั่วคราว
 */
var LOGIN_MAX_FAILS = 5;
var LOGIN_LOCK_SECONDS = 900;

function loginFailKey_(username) {
  return 'loginfail_' + (username || '').toString().trim().toLowerCase();
}

/**
 * รันฟังก์ชันภายใต้ Script Lock เพื่อป้องกันการเขียนชีตพร้อมกันหลายคน (ข้อมูลทับกัน / แถวซ้ำ)
 */
function withScriptLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    return { success: false, message: 'ระบบกำลังบันทึกข้อมูลของผู้ใช้อื่นอยู่ กรุณาลองใหม่อีกครั้ง' };
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * ดึงข้อมูล System Logs ไปแสดงบน Frontend Web App
 */
function getSystemLogs(sessionToken, actionFilter, limit) {
  return withAuth_(sessionToken, function () { return getSystemLogsImpl_(actionFilter, limit); });
}

function getSystemLogsImpl_(actionFilter, limit) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName('System_Logs');
    if (!sheet || sheet.getLastRow() < 2) return { success: true, logs: [] };

    var maxRows = Math.min(Math.max(parseInt(limit, 10) || 100, 1), 500);
    var lastRow = sheet.getLastRow();
    var startRow = Math.max(2, lastRow - maxRows + 1);
    var numRows = lastRow - startRow + 1;

    var data = sheet.getRange(startRow, 1, numRows, 6).getValues();
    var logs = [];

    for (var i = data.length - 1; i >= 0; i--) {
      var row = data[i];
      var act = row[2] ? row[2].toString().trim() : '';

      if (!actionFilter || actionFilter === 'ALL' || act === actionFilter) {
        logs.push({
          timestamp: row[0] instanceof Date ? Utilities.formatDate(row[0], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss') : row[0].toString(),
          user: row[1] ? row[1].toString() : '-',
          action: act,
          sheetTarget: row[3] ? row[3].toString() : '-',
          details: row[4] ? row[4].toString() : '-',
          status: row[5] ? row[5].toString() : 'SUCCESS'
        });
      }
    }
    return { success: true, logs: logs };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * ระบบเข้าสู่ระบบ ตรวจสอบ Username, Password และ Role (ADMIN / SUPER_ADMIN)
 * คอลัมน์ชีต Admin_Users: A=Username, B=Password, C=Name, D=Role
 */
function loginUser(username, password) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName('Admin_Users');
    if (!sheet) return { success: false, message: 'ไม่พบชีต "Admin_Users"' };

    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return { success: false, message: 'ไม่มีข้อมูลผู้ใช้งานในระบบ' };

    var data = sheet.getRange(2, 1, lastRow - 1, Math.max(sheet.getLastColumn(), 4)).getValues();
    var inputUser = (username || '').toString().trim().toLowerCase();
    var inputPass = (password || '').toString().trim();
    if (!inputUser || !inputPass) return { success: false, message: 'กรุณากรอกข้อมูลให้ครบถ้วน' };

    var cache = CacheService.getScriptCache();
    var failKey = loginFailKey_(inputUser);
    var failCount = parseInt(cache.get(failKey), 10) || 0;
    if (failCount >= LOGIN_MAX_FAILS) {
      return { success: false, message: 'ล็อกอินผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่' };
    }

    for (var i = 0; i < data.length; i++) {
      var userInSheet = data[i][0] ? data[i][0].toString().trim().toLowerCase() : '';
      var passInSheet = data[i][1] ? data[i][1].toString().trim() : '';
      var nameInSheet = data[i][2] ? data[i][2].toString().trim() : '';
      var roleInSheet = data[i][3] ? data[i][3].toString().trim().toUpperCase() : 'ADMIN';

      if (roleInSheet !== 'SUPER_ADMIN' && roleInSheet !== 'ADMIN') {
        roleInSheet = 'ADMIN';
      }

      if (userInSheet === inputUser && passInSheet === inputPass) {
        var activeName = nameInSheet || data[i][0].toString().trim();
        var sessionUser = {
          username: data[i][0].toString().trim(),
          name: activeName,
          role: roleInSheet
        };
        cache.remove(failKey);
        logSystemData_('LOGIN', activeName, 'System', 'เข้าสู่ระบบสำเร็จ สถานะ: ' + roleInSheet, 'SUCCESS');
        return {
          success: true,
          message: 'เข้าสู่ระบบสำเร็จ',
          user: {
            username: sessionUser.username,
            name: sessionUser.name,
            role: sessionUser.role,
            token: createSessionToken_(sessionUser)
          }
        };
      }
    }
    cache.put(failKey, String(failCount + 1), LOGIN_LOCK_SECONDS);
    logSystemData_('LOGIN_FAILED', sanitizeCellText_(inputUser, 60), 'System', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง (ครั้งที่ ' + (failCount + 1) + ')', 'FAILED');
    return { success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.toString() };
  }
}

function isTotalRow_(str) {
  if (!str) return false;
  var s = str.toString().trim().toUpperCase();
  var totalKeywords = ['TOTAL', 'GRAND TOTAL', 'SUM', 'SUMMARY', 'TOTALS', 'รวม', 'ยอดรวม', 'สรุป', 'เฉลี่ย', 'AVERAGE'];
  for (var k = 0; k < totalKeywords.length; k++) {
    if (s.indexOf(totalKeywords[k]) !== -1) return true;
  }
  return false;
}

function isHeaderOrReserved_(str) {
  if (!str) return true;
  var s = str.toString().trim().toUpperCase();
  var reserved = ['TEAM', 'ทีม', 'MC', 'ชื่อ MC', 'MC ผู้ปฏิบัติหน้าที่', 'ชื่อ MC ผู้ปฏิบัติหน้าที่', 'MC ผู้ปฏิบัติงาน', 'VJ', 'ชื่อ VJ', 'NAME', 'ชื่อ', 'NO', 'ลำดับ'];
  for (var k = 0; k < reserved.length; k++) {
    if (s === reserved[k] || s.indexOf('ชื่อ MC') !== -1 || s.indexOf('MC ผู้ปฏิบัติหน้าที่') !== -1) return true;
  }
  return isTotalRow_(s);
}

/**
 * หาชีตประจำเดือนตามวันที่ (ตรงทั้งชื่อเดือนและปีก่อน ถ้าไม่มีปีในชื่อชีตค่อยใช้ชื่อเดือนอย่างเดียว)
 */
function findMonthSheet_(sheets, date) {
  var monthName = MONTH_NAMES[date.getMonth()];
  var year = String(date.getFullYear());
  var monthOnly = null;
  for (var i = 0; i < sheets.length; i++) {
    var name = sheets[i].getName().trim().toUpperCase();
    if (isSystemSheetName_(name) || name.indexOf(monthName) === -1) continue;
    if (name.indexOf(year) !== -1) return sheets[i];
    if (!monthOnly && !/\d{4}/.test(name)) monthOnly = sheets[i];
  }
  return monthOnly;
}

/**
 * คืนชีตข้อมูลรายเดือน ห้ามคืนชีตระบบ (Admin_Users ฯลฯ) เด็ดขาด
 * @param {string} targetSheetName ชื่อชีตที่เลือกจากหน้าเว็บ (ไม่บังคับ)
 * @param {Date} refDate วันที่ใช้หาชีตเดือนปัจจุบัน (ไม่บังคับ ค่าเริ่มต้นคือวันนี้)
 */
function getTargetSheet_(targetSheetName, refDate) {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var sheets = ss.getSheets();

  if (targetSheetName) {
    if (isSystemSheetName_(targetSheetName)) throw new Error('ไม่อนุญาตให้เข้าถึงชีตนี้');
    var cleanTarget = targetSheetName.toString().trim().toUpperCase();
    for (var i = 0; i < sheets.length; i++) {
      if (sheets[i].getName().trim().toUpperCase() === cleanTarget) {
        return sheets[i];
      }
    }
  }

  var found = findMonthSheet_(sheets, refDate || new Date());
  if (found) return found;

  for (var j = 0; j < sheets.length; j++) {
    if (!isSystemSheetName_(sheets[j].getName())) return sheets[j];
  }
  throw new Error('ไม่พบชีตข้อมูลประจำเดือน');
}

/**
 * หาคอลัมน์ของวันที่ 1–31 จากแถวหัวตาราง (แถวใน 5 แถวแรกที่มีเลขวันที่ไม่ซ้ำมากที่สุด)
 * ใช้แถวเดียว เพื่อไม่ให้ยอด Diamond ที่เป็นเลข 1–31 ในแถวข้อมูลถูกนับเป็นวันที่
 * @return {Object} map เลขวันที่ -> index คอลัมน์ (เริ่มที่ 0)
 */
function detectDayColumns_(data, cols) {
  var startCol = Math.max((cols ? cols.vjCol : 3) + 1, 1);
  var best = {}, bestCount = 0;
  for (var r = 0; r < Math.min(5, data.length); r++) {
    var map = {}, count = 0;
    for (var c = startCol; c < data[r].length; c++) {
      var day = cellToDay_(data[r][c]);
      if (day && map[day] === undefined) {
        map[day] = c;
        count++;
      }
    }
    if (count > bestCount) {
      best = map;
      bestCount = count;
    }
  }
  return bestCount >= 3 ? best : {};
}

function cellToDay_(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (val instanceof Date) return val.getDate();
  var m = val.toString().trim().match(/^(\d{1,2})(?![\d,.])/);
  if (!m) return 0;
  var d = parseInt(m[1], 10);
  return (d >= 1 && d <= 31) ? d : 0;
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

    var isThisTeam = (!cleanTeam || cleanTeam === 'all' || 
                      (cellTeam && cellTeam.toLowerCase() === cleanTeam) || 
                      (currentTeam && currentTeam.toLowerCase() === cleanTeam));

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

    var isThisTeam = (!cleanTeam || cleanTeam === 'all' || 
                      (cellTeam && cellTeam.toLowerCase() === cleanTeam) || 
                      (currentTeam && currentTeam.toLowerCase() === cleanTeam));

    if (isThisTeam) {
      var vjUpper = cellVJ.toUpperCase();
      if (vjUpper === 'MC' || vjUpper === 'ชื่อ MC' || vjUpper.indexOf('MC') !== -1 || vjUpper.indexOf('ผู้ปฏิบัติหน้าที่') !== -1) {
        return i + 1;
      }
    }
  }

  return -1;
}

function getDefaultAvatar_(name) {
  var cleanName = encodeURIComponent((name || 'VJ').toString().trim());
  return 'https://ui-avatars.com/api/?name=' + cleanName + '&background=7c3aed&color=ffffff&bold=true&size=256';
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
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName('vj mc all');
    if (!sheet) return {};

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2) return {};

    var data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var map = {};

    for (var i = 1; i < data.length; i++) {
      var row = data[i];
      var valB = row[1] ? row[1].toString().trim() : '';
      var valH = row[7] ? row[7].toString().trim() : '';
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

      if (valB) map[valB.toLowerCase()] = profileObj;
      if (valH) map[valH.toLowerCase()] = profileObj;
    }
    return map;
  } catch (err) {
    return {};
  }
}

function listDataSheetNames_(ss) {
  return ss.getSheets().map(function (s) { return s.getName().trim(); }).filter(function (name) {
    return !isSystemSheetName_(name);
  });
}

function getInitialData(sessionToken, targetSheetName) {
  return withAuth_(sessionToken, function () { return getInitialDataImpl_(targetSheetName); });
}

function getInitialDataImpl_(targetSheetName) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getTargetSheet_(targetSheetName);
    var lastRow = sheet.getLastRow();

    var allSheets = listDataSheetNames_(ss);

    if (lastRow < 2) return { success: true, sheetName: sheet.getName(), allSheets: allSheets, teams: [] };

    var data = sheet.getRange(1, 1, Math.min(lastRow, 100), Math.min(sheet.getLastColumn(), 10)).getValues();
    var cols = detectTeamAndVJColumns_(data);

    var teamsSet = {};
    var teamsList = [];

    // อ่านคอลัมน์ทีมครั้งเดียว แทนการเรียก getValue() ทีละแถว (เร็วขึ้นมากเมื่อชีตมีหลายแถว)
    var teamColValues = sheet.getRange(1, cols.teamCol + 1, lastRow, 1).getValues();
    for (var i = 0; i < lastRow; i++) {
      var val = teamColValues[i][0];
      val = val ? val.toString().trim() : '';
      if (val && !isHeaderOrReserved_(val) && !teamsSet[val]) {
        teamsSet[val] = true;
        teamsList.push(val);
      }
    }
    return { success: true, sheetName: sheet.getName(), allSheets: allSheets, teams: teamsList };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * คืนเลขคอลัมน์ (เริ่มที่ 1) ของวันที่ที่ระบุ จากแถวหัวตาราง
 * ถ้าไม่พบหัวตารางวันที่ ใช้ตำแหน่งมาตรฐาน 6 + วันที่ (วันที่ 1 = คอลัมน์ G)
 */
function getDateColumnIndex_(sheet, dayNumber) {
  var dayNum = parseDayNumber_(dayNumber);
  var maxCols = sheet.getLastColumn();
  var maxRowsScan = Math.min(sheet.getLastRow(), 5);

  if (maxCols >= 1 && maxRowsScan >= 1) {
    var topRows = sheet.getRange(1, 1, maxRowsScan, maxCols).getValues();
    var dayCols = detectDayColumns_(topRows, detectTeamAndVJColumns_(topRows));
    if (dayCols[dayNum] !== undefined) return dayCols[dayNum] + 1;
  }
  return 6 + dayNum;
}

function getMCNameFromTeamData_(ss, teamName) {
  try {
    var teamDataSheet = ss.getSheetByName('Team Data');
    if (!teamDataSheet) return '';
    var lastRow = teamDataSheet.getLastRow();
    if (lastRow < 2) return '';

    var teamValues = teamDataSheet.getRange(1, 1, lastRow, 1).getValues();
    var mcValues = teamDataSheet.getRange(1, 6, lastRow, 1).getValues();

    for (var i = 0; i < lastRow; i++) {
      var rowTeam = teamValues[i][0] ? teamValues[i][0].toString().trim() : '';
      if (rowTeam === teamName.trim()) {
        var mcName = mcValues[i][0] ? mcValues[i][0].toString().trim() : '';
        if (mcName && !isHeaderOrReserved_(mcName)) return mcName;
      }
    }
  } catch (err) { }
  return '';
}

function getVJsByTeam(sessionToken, teamName, date, targetSheetName) {
  return withAuth_(sessionToken, function () { return getVJsByTeamImpl_(teamName, date, targetSheetName); });
}

function getVJsByTeamImpl_(teamName, date, targetSheetName) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getTargetSheet_(targetSheetName);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2) return { success: true, sheetName: sheet.getName(), mcName: '', vjs: [] };

    var detectedMC = getMCNameFromTeamData_(ss, teamName);
    var dateColIndex = date ? getDateColumnIndex_(sheet, date) : 7;
    var profilesMap = getVJProfilesMap_();
    var fullData = sheet.getRange(1, 1, lastRow, Math.max(lastCol, dateColIndex)).getValues();
    var cols = detectTeamAndVJColumns_(fullData);

    var mcTargetRow = findMCRowForTeam_(fullData, cols, teamName);
    if (mcTargetRow > 0 && mcTargetRow <= lastRow) {
      var savedMCVal = fullData[mcTargetRow - 1][dateColIndex - 1];
      if (savedMCVal && savedMCVal.toString().trim() !== '' && !isHeaderOrReserved_(savedMCVal.toString().trim())) {
        detectedMC = savedMCVal.toString().trim();
      }
    }

    var result = listTeamVJRows_(fullData, cols, teamName, mcTargetRow).map(function (r) {
      var val = fullData[r.row - 1][dateColIndex - 1];
      var profile = profilesMap[r.vjName.toLowerCase()] || {};
      return {
        row: r.row,
        vjName: r.vjName,
        teamName: r.teamName,
        tiktokId: profile.tiktokId || '-',
        profilePic: profile.profilePic || getDefaultAvatar_(r.vjName),
        value: val !== null && val !== undefined ? val.toString().trim() : ''
      };
    });
    return { success: true, sheetName: sheet.getName(), mcName: detectedMC, vjs: result };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * รายชื่อแถว VJ ของทีม (ไม่รวมแถวหัวตาราง แถว Total และแถว MC)
 * ใช้ทั้งตอนแสดงรายชื่อและตอนบันทึก เพื่อให้บันทึกได้เฉพาะแถว VJ ของทีมที่เลือกเท่านั้น
 */
function listTeamVJRows_(fullData, cols, teamName, mcTargetRow) {
  var rows = [];
  for (var i = 0; i < fullData.length; i++) {
    var rowTeam = fullData[i][cols.teamCol] ? fullData[i][cols.teamCol].toString().trim() : '';
    var vjName = fullData[i][cols.vjCol] ? fullData[i][cols.vjCol].toString().trim() : '';

    if (isTotalRow_(rowTeam) || isTotalRow_(vjName)) continue;
    if (mcTargetRow > 0 && (i + 1) === mcTargetRow) continue;

    if ((!teamName || teamName === 'ALL' || rowTeam === teamName) && vjName !== '' && !isHeaderOrReserved_(vjName)) {
      rows.push({ row: i + 1, vjName: vjName, teamName: rowTeam });
    }
  }
  return rows;
}

function saveDailyData(sessionToken, payload) {
  return withAuth_(sessionToken, function (user) {
    return withScriptLock_(function () { return saveDailyDataUnlocked_(payload || {}, user); });
  });
}

function saveDailyDataUnlocked_(payload, user) {
  var targetSheetName = payload.targetSheetName || payload.sheetName;
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getTargetSheet_(targetSheetName);
    var date = parseDayNumber_(payload.date);
    var vjs = payload.vjs || [];
    var teamName = (payload.teamName || '').toString().trim();
    var mcName = sanitizeCellText_(payload.mcName || 'MC', 100);
    if (!teamName) return { success: false, message: 'กรุณาเลือกทีม' };

    var dateColIndex = getDateColumnIndex_(sheet, date);
    if (sheet.getMaxColumns() < dateColIndex) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), dateColIndex - sheet.getMaxColumns());
    }

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    var fullData = sheet.getRange(1, 1, Math.max(lastRow, 1), Math.max(lastCol, dateColIndex)).getValues();
    var cols = detectTeamAndVJColumns_(fullData);
    var mcTargetRow = findMCRowForTeam_(fullData, cols, teamName);

    // บันทึกได้เฉพาะแถว VJ ของทีมนี้ (กันการส่งเลขแถวอื่นมาเขียนทับ เช่น แถว Total หรือทีมอื่น)
    var allowedRows = {};
    listTeamVJRows_(fullData, cols, teamName, mcTargetRow).forEach(function (r) { allowedRows[r.row] = true; });

    var updates = {};
    var skipped = 0;
    for (var i = 0; i < vjs.length; i++) {
      var item = vjs[i] || {};
      var rowNum = parseInt(item.row, 10);
      if (!allowedRows[rowNum]) { skipped++; continue; }
      var raw = item.value === null || item.value === undefined ? '' : item.value.toString().trim();
      var numeric = raw.replace(/,/g, '');
      updates[rowNum] = (numeric !== '' && /^-?\d+(\.\d+)?$/.test(numeric)) ? Number(numeric) : sanitizeCellText_(raw, 50);
    }

    // เขียนเป็นช่วงแถวติดกันทีละชุด แทนการ setValue ทีละเซลล์ (เร็วขึ้นมาก)
    var rowNums = Object.keys(updates).map(Number).sort(function (a, b) { return a - b; });
    var totalDiamondInSubmission = 0;
    var k = 0;
    while (k < rowNums.length) {
      var start = rowNums[k];
      var values = [];
      while (k < rowNums.length && rowNums[k] === start + values.length) {
        var v = updates[rowNums[k]];
        if (typeof v === 'number' && v > 0) totalDiamondInSubmission += v;
        values.push([v]);
        k++;
      }
      sheet.getRange(start, dateColIndex, values.length, 1).setValues(values);
    }

    if (mcName && mcTargetRow > 0) {
      sheet.getRange(mcTargetRow, dateColIndex).setValue(mcName);
    }

    logSubmissionRecord_(ss, sheet.getName(), date, teamName, mcName, totalDiamondInSubmission);
    logSystemData_('SAVE_DAILY_DIAMOND', user.name, sheet.getName(), 'บันทึกยอดทีม ' + teamName + ' (วันที่ ' + date + ', MC: ' + mcName + ') ยอดรวม ' + totalDiamondInSubmission.toLocaleString() + ' 💎' + (skipped ? ' | ข้ามแถวที่ไม่ใช่ของทีม ' + skipped + ' แถว' : ''), 'SUCCESS');

    return { success: true, message: 'บันทึกยอดลงชีต "' + sheet.getName() + '" เรียบร้อยแล้ว!' };
  } catch (err) {
    logSystemData_('SAVE_DAILY_DIAMOND', user.name, targetSheetName || '-', 'เกิดข้อผิดพลาด: ' + err.toString(), 'FAILED');
    return { success: false, message: 'เกิดข้อผิดพลาดในการบันทึก: ' + err.toString() };
  }
}

function logSubmissionRecord_(ss, sheetName, dateNum, teamName, mcName, totalDiamonds) {
  try {
    var logSheet = ss.getSheetByName('Submission_Logs');
    if (!logSheet) {
      logSheet = ss.insertSheet('Submission_Logs');
      logSheet.appendRow(['Timestamp', 'Month_Sheet', 'Day', 'Team', 'Submitted_By_MC', 'Total_Diamonds', 'Status']);
    }
    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    logSheet.appendRow([nowStr, sheetName, dateNum, teamName, mcName, totalDiamonds, 'ส่งยอดเรียบร้อย']);
  } catch (e) { }
}

function getSummaryData(sessionToken, targetSheetName) {
  return withAuth_(sessionToken, function () { return getSummaryDataImpl_(targetSheetName); });
}

function getSummaryDataImpl_(targetSheetName) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getTargetSheet_(targetSheetName);

    if (!sheet) return { success: false, error: 'ไม่พบข้อมูลชีตประจำเดือนที่ระบุ' };

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();

    var allSheets = listDataSheetNames_(ss);

    if (lastRow < 2) {
      return { success: true, sheetName: sheet.getName(), allSheets: allSheets, grandTotal: 0, teamsSummary: [], dailyTotals: {}, weeklyTotals: {}, topVJs: [], allVJsDetailed: [] };
    }

    var data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var cols = detectTeamAndVJColumns_(data);
    var profilesMap = getVJProfilesMap_();
    var kpisMap = getKPIDataMap_(sheet.getName());

    var dayCols = detectDayColumns_(data, cols);

    var teamsMap = {};
    var dailyTotals = {};
    for (var d = 1; d <= 31; d++) dailyTotals[d] = 0;

    var grandTotal = 0;
    var vjsList = [];

    for (var i = 1; i < lastRow; i++) {
      var teamName = data[i][cols.teamCol] ? data[i][cols.teamCol].toString().trim() : '';
      var vjName = data[i][cols.vjCol] ? data[i][cols.vjCol].toString().trim() : '';

      if (!teamName || isHeaderOrReserved_(teamName) || isTotalRow_(teamName)) continue;
      if (!vjName || isHeaderOrReserved_(vjName) || isTotalRow_(vjName)) continue;

      if (!teamsMap[teamName]) {
        teamsMap[teamName] = { teamName: teamName, totalDiamonds: 0, vjCount: 0, vjs: [] };
      }

      teamsMap[teamName].vjCount++;
      var vjTotal = 0;
      var activeDays = 0;

      for (var day = 1; day <= 31; day++) {
        if (dayCols[day] !== undefined) {
          var rawVal = data[i][dayCols[day]];
          var numVal = parseFloat((rawVal || '').toString().replace(/,/g, ''));
          if (!isNaN(numVal) && numVal > 0) {
            vjTotal += numVal;
            dailyTotals[day] += numVal;
            grandTotal += numVal;
            activeDays++;
          }
        }
      }

      teamsMap[teamName].totalDiamonds += vjTotal;

      var profile = profilesMap[vjName.toLowerCase()] || {};
      var targetDiamond = kpisMap[vjName.toLowerCase()] || 0;

      var vjInfo = {
        vjName: vjName,
        teamName: teamName,
        total: vjTotal,
        activeDays: activeDays,
        tiktokId: profile.tiktokId || '-',
        profilePic: profile.profilePic || getDefaultAvatar_(vjName),
        targetDiamond: targetDiamond,
        kpiProgress: targetDiamond > 0 ? Math.min(Math.round((vjTotal / targetDiamond) * 100), 100) : 0
      };

      vjsList.push(vjInfo);
      teamsMap[teamName].vjs.push(vjInfo);
    }

    var teamsSummary = [];
    for (var key in teamsMap) teamsSummary.push(teamsMap[key]);
    teamsSummary.sort(function (a, b) { return b.totalDiamonds - a.totalDiamonds; });
    vjsList.sort(function (a, b) { return b.total - a.total; });

    return {
      success: true,
      sheetName: sheet.getName(),
      allSheets: allSheets,
      grandTotal: grandTotal,
      teamsSummary: teamsSummary,
      dailyTotals: dailyTotals,
      topVJs: vjsList.slice(0, 10),
      allVJsDetailed: vjsList
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

/**
 * ลบ KPI (เฉพาะ SUPER_ADMIN) ต้องส่งชื่อ VJ และเดือนมาด้วย เพื่อยืนยันว่าเป็นแถวเดิมจริง
 * (ถ้ามีคนลบแถวอื่นไปก่อน เลขแถวจะเลื่อน การตรวจนี้กันการลบผิดคน)
 */
function deleteKPITarget(sessionToken, row, expectedVjName, expectedMonth) {
  return withAuth_(sessionToken, function (user) {
    try {
      if (user.role !== 'SUPER_ADMIN') {
        logSystemData_('DELETE_KPI', user.name, 'KPI_Targets', 'พยายามลบ KPI แถวที่ ' + row + ' โดยไม่มีสิทธิ์', 'FAILED');
        return { success: false, message: 'สิทธิ์ไม่พอ! เฉพาะ SUPER_ADMIN เท่านั้นที่สามารถลบรายการได้' };
      }
      return withScriptLock_(function () {
        var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
        var sheet = ss.getSheetByName('KPI_Targets');
        var rowNum = parseInt(row, 10);
        if (!sheet || !(rowNum > 1) || rowNum > sheet.getLastRow()) {
          return { success: false, message: 'ไม่พบรายการที่ต้องการลบ' };
        }
        var rowVals = sheet.getRange(rowNum, 1, 1, 5).getValues()[0];
        var vjName = rowVals[0] ? rowVals[0].toString().trim() : '';
        var month = rowVals[4] ? rowVals[4].toString().trim() : '';
        var expVj = (expectedVjName || '').toString().trim();
        var expMonth = (expectedMonth || '').toString().trim();
        if (expMonth === '-') expMonth = '';
        if (vjName.toLowerCase() !== expVj.toLowerCase() || month.toLowerCase() !== expMonth.toLowerCase()) {
          return { success: false, message: 'ข้อมูลในตารางเปลี่ยนไปแล้ว กรุณากดรีเฟรชแล้วลองลบใหม่' };
        }
        sheet.deleteRow(rowNum);
        logSystemData_('DELETE_KPI', user.name, 'KPI_Targets', 'ลบรายการ KPI แถวที่ ' + rowNum + ' (VJ: ' + vjName + ', เดือน: ' + (month || '-') + ')', 'SUCCESS');
        return { success: true, message: 'ลบรายการ KPI เรียบร้อยแล้ว' };
      });
    } catch (err) {
      return { success: false, message: err.toString() };
    }
  });
}

function getKPIDataMap_(monthName) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName('KPI_Targets');
    if (!sheet) return {};

    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return {};

    var data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
    var map = {};

    for (var i = 0; i < data.length; i++) {
      var vjName = data[i][0] ? data[i][0].toString().trim() : '';
      var target = parseFloat(data[i][1]) || 0;
      var month = data[i][4] ? data[i][4].toString().trim() : '';

      if (vjName && (!monthName || !month || month.toUpperCase() === monthName.toUpperCase())) {
        map[vjName.toLowerCase()] = target;
      }
    }
    return map;
  } catch (e) {
    return {};
  }
}

function getKPIData(sessionToken, monthFilter, teamFilter) {
  return withAuth_(sessionToken, function () { return getKPIDataImpl_(monthFilter, teamFilter); });
}

function getKPIDataImpl_(monthFilter, teamFilter) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName('KPI_Targets');
    if (!sheet) {
      sheet = ss.insertSheet('KPI_Targets');
      sheet.appendRow(['VJ_Name', 'Target_Diamond', 'UpdatedBy', 'UpdatedAt', 'month']);
    }

    var lastRow = sheet.getLastRow();
    var profilesMap = getVJProfilesMap_();
    var activeSheetName = monthFilter || getTargetSheet_().getName();
    var summaryData = getSummaryDataImpl_(activeSheetName);

    var actualMap = {};
    var vjTeamMap = {};

    if (summaryData.success && summaryData.allVJsDetailed) {
      summaryData.allVJsDetailed.forEach(function (v) {
        actualMap[v.vjName.toLowerCase()] = v.total;
        vjTeamMap[v.vjName.toLowerCase()] = v.teamName;
      });
    }

    var kpis = [];
    if (lastRow >= 2) {
      var data = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
      for (var i = 0; i < data.length; i++) {
        var vjName = data[i][0] ? data[i][0].toString().trim() : '';
        var m = data[i][4] ? data[i][4].toString().trim() : '';
        var team = vjTeamMap[vjName.toLowerCase()] || '-';

        if (vjName && (!monthFilter || m.toUpperCase() === monthFilter.toUpperCase())) {
          if (!teamFilter || teamFilter === 'ALL' || team === teamFilter) {
            var profile = profilesMap[vjName.toLowerCase()] || {};
            var target = parseFloat(data[i][1]) || 0;
            var actual = actualMap[vjName.toLowerCase()] || 0;
            var progress = target > 0 ? Math.min(Math.round((actual / target) * 100), 100) : 0;

            kpis.push({
              row: i + 2,
              vjName: vjName,
              teamName: team,
              targetDiamond: target,
              actualDiamond: actual,
              progress: progress,
              updatedBy: data[i][2] ? data[i][2].toString().trim() : '-',
              updatedAt: data[i][3] ? (data[i][3] instanceof Date ? Utilities.formatDate(data[i][3], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm') : data[i][3].toString()) : '-',
              month: m || '-',
              tiktokId: profile.tiktokId || '-',
              profilePic: profile.profilePic || getDefaultAvatar_(vjName)
            });
          }
        }
      }
    }

    return { success: true, kpis: kpis };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}

function saveKPITarget(sessionToken, payload) {
  return withAuth_(sessionToken, function (user) {
    return withScriptLock_(function () { return saveKPITargetUnlocked_(payload || {}, user); });
  });
}

function saveKPITargetUnlocked_(payload, user) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName('KPI_Targets');
    if (!sheet) {
      sheet = ss.insertSheet('KPI_Targets');
      sheet.appendRow(['VJ_Name', 'Target_Diamond', 'UpdatedBy', 'UpdatedAt', 'month']);
    }

    var vjName = sanitizeCellText_(payload.vjName, 100);
    var target = Math.max(Number(payload.targetDiamond) || 0, 0);
    var updatedBy = user.name;
    var monthVal = payload.month ? getTargetSheet_(payload.month).getName() : getTargetSheet_().getName();
    var updatedAt = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');

    if (!vjName) return { success: false, message: 'กรุณาระบุชื่อ VJ' };

    var lastRow = sheet.getLastRow();
    var foundRow = -1;
    if (lastRow >= 2) {
      var existing = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
      for (var i = 0; i < existing.length; i++) {
        var exName = existing[i][0] ? existing[i][0].toString().trim().toLowerCase() : '';
        var exMonth = existing[i][4] ? existing[i][4].toString().trim().toLowerCase() : '';
        if (exName === vjName.toLowerCase() && exMonth === monthVal.toLowerCase()) {
          foundRow = i + 2;
          break;
        }
      }
    }

    if (foundRow > 1) {
      sheet.getRange(foundRow, 1, 1, 5).setValues([[vjName, target, updatedBy, updatedAt, monthVal]]);
      logSystemData_('UPDATE_KPI', updatedBy, monthVal, 'อัปเดต KPI VJ: ' + vjName + ' เป็น ' + target.toLocaleString() + ' 💎', 'SUCCESS');
      return { success: true, message: 'อัปเดตเป้าหมาย KPI เรียบร้อยแล้ว!' };
    } else {
      sheet.appendRow([vjName, target, updatedBy, updatedAt, monthVal]);
      logSystemData_('UPDATE_KPI', updatedBy, monthVal, 'เพิ่ม KPI VJ: ' + vjName + ' เป้าหมาย ' + target.toLocaleString() + ' 💎', 'SUCCESS');
      return { success: true, message: 'เพิ่มเป้าหมาย KPI ใหม่เรียบร้อยแล้ว!' };
    }
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.toString() };
  }
}

function saveBulkKPITargets(sessionToken, payloadArray) {
  return withAuth_(sessionToken, function (user) {
    return withScriptLock_(function () { return saveBulkKPITargetsUnlocked_(payloadArray, user); });
  });
}

function saveBulkKPITargetsUnlocked_(payloadArray, user) {
  try {
    if (!payloadArray || !payloadArray.length) return { success: false, message: 'ไม่มีข้อมูลสำหรับบันทึก' };

    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = ss.getSheetByName('KPI_Targets');
    if (!sheet) {
      sheet = ss.insertSheet('KPI_Targets');
      sheet.appendRow(['VJ_Name', 'Target_Diamond', 'UpdatedBy', 'UpdatedAt', 'month']);
    }

    var updatedAt = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    var lastRow = sheet.getLastRow();
    var existingData = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 5).getValues() : [];
    if (payloadArray.length > 500) return { success: false, message: 'ข้อมูลมากเกินไป (สูงสุด 500 รายการ)' };
    var updater = user.name;
    var defaultMonth = getTargetSheet_().getName();
    var monthCache = {};
    var resolveMonth = function (m) {
      if (!m) return defaultMonth;
      if (!monthCache[m]) monthCache[m] = getTargetSheet_(m).getName();
      return monthCache[m];
    };
    var targetMonth = resolveMonth(payloadArray[0] && payloadArray[0].month);

    payloadArray.forEach(function (item) {
      item = item || {};
      var vjName = sanitizeCellText_(item.vjName, 100);
      var target = Math.max(Number(item.targetDiamond) || 0, 0);
      var updatedBy = updater;
      var monthVal = resolveMonth(item.month);

      if (!vjName) return;

      var foundRow = -1;
      for (var i = 0; i < existingData.length; i++) {
        var exName = existingData[i][0] ? existingData[i][0].toString().trim().toLowerCase() : '';
        var exMonth = existingData[i][4] ? existingData[i][4].toString().trim().toLowerCase() : '';
        if (exName === vjName.toLowerCase() && exMonth === monthVal.toLowerCase()) {
          foundRow = i + 2;
          break;
        }
      }

      if (foundRow > 1) {
        sheet.getRange(foundRow, 1, 1, 5).setValues([[vjName, target, updatedBy, updatedAt, monthVal]]);
      } else {
        sheet.appendRow([vjName, target, updatedBy, updatedAt, monthVal]);
        // จำแถวที่เพิ่งเพิ่ม เพื่อไม่ให้ชื่อซ้ำในชุดเดียวกันถูกเพิ่มเป็นแถวใหม่ซ้ำอีก
        existingData.push([vjName, target, updatedBy, updatedAt, monthVal]);
      }
    });

    logSystemData_('UPDATE_KPI', updater, targetMonth, 'กระจาย KPI ทีมรวม ' + payloadArray.length + ' คน', 'SUCCESS');

    return { success: true, message: 'บันทึกเป้าหมาย KPI ประจำทีมเรียบร้อยแล้ว!' };
  } catch (err) {
    return { success: false, message: 'เกิดข้อผิดพลาด: ' + err.toString() };
  }
}

function getSubmissionStatusData(sessionToken, targetSheetName) {
  return withAuth_(sessionToken, function () { return getSubmissionStatusDataImpl_(targetSheetName); });
}

function getSubmissionStatusDataImpl_(targetSheetName) {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheet = getTargetSheet_(targetSheetName);
    if (!sheet) return { success: false, error: 'ไม่พบชีตประจำเดือน' };

    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2) return { success: true, teams: [], grid: {}, logs: [] };

    var data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var cols = detectTeamAndVJColumns_(data);

    var dayCols = detectDayColumns_(data, cols);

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
          timestamp: logData[l][0] ? (logData[l][0] instanceof Date ? Utilities.formatDate(logData[l][0], Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm') : logData[l][0].toString()) : '-',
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

function createGoogleDocReport(sessionToken, targetSheetName) {
  return withAuth_(sessionToken, function (user) { return createGoogleDocReportImpl_(targetSheetName, user.name); });
}

function createGoogleDocReportImpl_(targetSheetName, userName) {
  try {
    var summaryData = getSummaryDataImpl_(targetSheetName);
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

    var pSub = body.appendParagraph('รายงานสรุปผลการปฏิบัติงาน และยอด Diamond ประจำเดือน: ' + summaryData.sheetName + ' / 直播数据汇总报告');
    pSub.setHeading(DocumentApp.Heading.HEADING2);

    body.appendParagraph('ผู้ออกรายงาน: ' + (userName || 'Admin') + ' | วันที่สร้างเอกสาร: ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm น.'));
    body.appendParagraph('------------------------------------------------------------------------------------------------------------------------');

    body.appendParagraph('สรุปตัวเลขสำคัญ (Executive Summary / 核心数据摘要):').setBold(true);
    var summaryTable = body.appendTable();
    var sRow = summaryTable.appendTableRow();
    sRow.appendTableCell('💎 ยอด Diamond รวมทั้งหมด (Diamond 总计):\n' + summaryData.grandTotal.toLocaleString() + ' 💎').setBackgroundColor('#f8fafc');
    sRow.appendTableCell('🏆 ทีมอันดับ 1 (第一名团队):\n' + (summaryData.teamsSummary.length > 0 ? summaryData.teamsSummary[0].teamName : '-')).setBackgroundColor('#f8fafc');
    sRow.appendTableCell('👑 VJ MVP (MVP 主播):\n' + (summaryData.topVJs.length > 0 ? summaryData.topVJs[0].vjName : '-')).setBackgroundColor('#f8fafc');

    body.appendParagraph('\n1. สรุปผลการดำเนินงานแยกตามทีม (Team Performance Summary / 团队业绩汇总):').setBold(true);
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
      row.appendTableCell((t.vjCount > 0 ? Math.round(t.totalDiamonds / t.vjCount) : 0).toLocaleString());
      row.appendTableCell((summaryData.grandTotal > 0 ? ((t.totalDiamonds / summaryData.grandTotal) * 100).toFixed(1) : 0) + '%');
    });

    doc.saveAndClose();
    var file = DriveApp.getFileById(doc.getId());
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

    logSystemData_('CREATE_DOC_REPORT', userName, summaryData.sheetName, 'สร้างรายงาน Google Docs 2 ภาษา: ' + docTitle, 'SUCCESS');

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
  return withAuth_(sessionToken, function () { return getMultiMonthSummaryDataImpl_(); });
}

function getMultiMonthSummaryDataImpl_() {
  try {
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var sheets = ss.getSheets();

    var monthNames = MONTH_NAMES;
    var validMonthSheets = [];

    for (var i = 0; i < sheets.length; i++) {
      var sName = sheets[i].getName().trim();
      var upperName = sName.toUpperCase();

      var matchedMonthIdx = -1;
      for (var m = 0; m < monthNames.length; m++) {
        if (upperName.indexOf(monthNames[m]) !== -1) {
          matchedMonthIdx = m;
          break;
        }
      }

      if (matchedMonthIdx !== -1) {
        var yearMatch = sName.match(/\d{4}/);
        var yearVal = yearMatch ? parseInt(yearMatch[0], 10) : 2026;
        validMonthSheets.push({ sheet: sheets[i], name: sName, monthIdx: matchedMonthIdx, year: yearVal });
      }
    }

    if (validMonthSheets.length === 0) {
      return { success: false, error: 'ไม่พบชีตประจำเดือนใน Spreadsheet' };
    }

    validMonthSheets.sort(function (a, b) {
      if (a.year !== b.year) return a.year - b.year;
      return a.monthIdx - b.monthIdx;
    });

    var sortedMonthNames = validMonthSheets.map(function (item) { return item.name; });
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

      var data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
      var cols = detectTeamAndVJColumns_(data);

      var dayColMap = detectDayColumns_(data, cols);
      var dayCols = Object.keys(dayColMap).map(function (d) { return dayColMap[d]; });

      for (var r = 1; r < lastRow; r++) {
        var teamName = data[r][cols.teamCol] ? data[r][cols.teamCol].toString().trim() : '';
        var vjName = data[r][cols.vjCol] ? data[r][cols.vjCol].toString().trim() : '';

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

        monthlyData.push({ monthName: mName, diamonds: currDiamond, momPercent: Math.round(momPercent * 10) / 10 });
      }

      return { teamName: tName, cumulativeTotal: cumulativeTotal, monthlyData: monthlyData };
    });

    var transferredVJsList = [];
    var transferredCount = 0;
    var newVJCount = 0;
    var grandTotalAllMonths = 0;

    var monthlyGrandTotals = {};
    sortedMonthNames.forEach(function (mName) { monthlyGrandTotals[mName] = 0; });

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
      var currentTeam = vj.teamsHistory[latestMonthName] || Object.values(vj.teamsHistory).pop() || '-';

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
        var transferDetailsList = transfersHistory.map(function (t) { return t.detail; });
        var transferCNList = transfersHistory.map(function (t) { return '从 ' + t.from + ' 换到 ' + t.to; });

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

    vjsMultiSummary.sort(function (a, b) { return b.cumulativeTotal - a.cumulativeTotal; });
    teamsMultiSummary.sort(function (a, b) { return b.cumulativeTotal - a.cumulativeTotal; });
    transferredVJsList.sort(function (a, b) { return b.cumulativeTotal - a.cumulativeTotal; });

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
  return withAuth_(sessionToken, function () { return getTodaySubmissionAlertImpl_(); });
}

function getTodaySubmissionAlertImpl_() {
  try {
    // คำนวณวันที่ตามรอบเวลาตัดรอบ 08.00 น. (หากยังไม่ถึง 08.00 น. ให้นับเป็นวันก่อนหน้า)
    // แล้วเลือกชีตจากวันที่นั้น (เช่น ตี 5 ของวันที่ 1 ต้องดูวันสุดท้ายในชีตเดือนก่อน)
    var now = new Date();
    if (now.getHours() < 8) {
      now.setDate(now.getDate() - 1);
    }
    var todayNum = now.getDate();
    var sheet = getTargetSheet_('', now);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();

    if (lastRow < 2) return { success: true, pendingTeams: [], submittedTeams: [], day: todayNum, sheetName: sheet.getName(), updateTime: "08:00" };

    var data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
    var cols = detectTeamAndVJColumns_(data);
    var dateColIndex = getDateColumnIndex_(sheet, todayNum);

    var teamsSet = {};
    var teamSubmittedMap = {};

    for (var i = 1; i < lastRow; i++) {
      var teamName = data[i][cols.teamCol] ? data[i][cols.teamCol].toString().trim() : '';
      var vjName = data[i][cols.vjCol] ? data[i][cols.vjCol].toString().trim() : '';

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
      updateTime: "08:00"
    };
  } catch (err) {
    return { success: false, error: err.toString() };
  }
}
