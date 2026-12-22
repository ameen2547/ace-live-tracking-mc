/**
 * Watermark.gs — ลายน้ำ user id + รหัสพนักงาน (append ต่อท้าย Features.gs หรือสร้างไฟล์ใหม่ก็ได้)
 * อ่านรหัสพนักงานจากชีต vj mc all คอลัมน์ N (จับคู่ชื่อในคอลัมน์ B กับชื่อ/username ผู้ใช้)
 * (เดิม) Admin_Users คอลัมน์หัวตาราง "รหัสพนักงาน" / "Employee ID" / "Emp Code" / "Staff ID"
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
    var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    var norm = function (v) { return String(v || '').trim().toLowerCase(); };
    var keys = [norm(out.name), norm(username)].filter(String);
    // 1) "vj mc all": B = stage name, N = EMPLOYEE ID
    var roster = ss.getSheetByName('vj mc all');
    if (roster && roster.getLastRow() > 1) {
      var rows = roster.getRange(2, 2, roster.getLastRow() - 1, 13).getDisplayValues();
      for (var i = 0; i < rows.length && !out.employeeCode; i++) {
        if (keys.indexOf(norm(rows[i][0])) >= 0) out.employeeCode = String(rows[i][12] || '').trim();
      }
    }
    cache.put(key, out.employeeCode, 600);
  } catch (e) {}
  return out;
}

