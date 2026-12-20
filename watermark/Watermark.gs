/**
 * Watermark.gs — ลายน้ำ user id + รหัสพนักงาน (append ต่อท้าย Features.gs หรือสร้างไฟล์ใหม่ก็ได้)
 * อ่านรหัสพนักงานจากชีต Admin_Users คอลัมน์หัวตาราง "รหัสพนักงาน" / "Employee ID" / "Emp Code" / "Staff ID"
 * ถ้าไม่มีคอลัมน์นี้ จะคืนค่าว่าง (ลายน้ำแสดงแค่ user id)
 */
function getWatermarkInfo(sessionToken) {
  var user = requireRole_(sessionToken, 'VJ');
  var username = String((user && user.username) || '');
  var out = { username: username, name: String((user && user.name) || ''), employeeCode: '' };
  try {
    var cache = CacheService.getScriptCache();
    var key = 'wm_emp_' + Utilities.base64EncodeWebSafe(username).substring(0, 60);
    var hit = cache.get(key);
    if (hit !== null) { out.employeeCode = hit; return out; }
    var sheet = SpreadsheetApp.openById(SPREADSHEET_ID).getSheetByName('Admin_Users');
    if (sheet && sheet.getLastRow() > 1) {
      var values = sheet.getDataRange().getDisplayValues();
      var head = values[0].map(function (v) { return String(v || '').toLowerCase().replace(/[^a-z0-9ก-๙]/g, ''); });
      var names = ['รหัสพนักงาน', 'employeeid', 'employeecode', 'empid', 'empcode', 'staffid', 'staffcode', 'employeeno', 'รหัสพนักงานemployeeid'];
      var empCol = -1;
      head.forEach(function (h, i) { if (empCol < 0 && (names.indexOf(h) >= 0 || h.indexOf('รหัสพนักงาน') === 0)) empCol = i; });
      var userCol = adminUsersColumns_(sheet).username - 1;
      if (empCol >= 0) {
        for (var r = 1; r < values.length; r++) {
          if (String(values[r][userCol]).trim().toLowerCase() === username.trim().toLowerCase()) {
            out.employeeCode = String(values[r][empCol] || '').trim();
            break;
          }
        }
      }
    }
    cache.put(key, out.employeeCode, 600);
  } catch (e) {}
  return out;
}
