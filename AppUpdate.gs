/**
 * App update prompt + version page: the page asks which build the server is running.
 * Bump APP_BUILD_ here AND in Index.html (ACE_APP_BUILD) on every deploy,
 * and add a line at the TOP of APP_CHANGELOG_ (Thai; the UI translates known phrases).
 */
var APP_BUILD_ = '2026-12-13-upddlg1';

var APP_CHANGELOG_ = [
  { build: '2026-12-13-upddlg1', date: '2026-12-14', time: '04:30', items: ['หน้าต่างแจ้งอัปเดตใหม่ บอกเวอร์ชันใหม่ เวอร์ชันที่ใช้อยู่ และมีอะไรใหม่ ทุกแพลตฟอร์ม'] },
  { build: '2026-12-13-reports2', date: '2026-12-13', time: '23:35', items: ['แก้ปุ่มพิมพ์รายงานให้กดได้ ถ้าเครื่องสั่งพิมพ์ตรงไม่ได้จะสร้าง PDF ให้แทน'] },
  { build: '2026-12-13-reports1', date: '2026-12-13', time: '23:59', items: ['หน้าตรวจสอบการส่งยอดรายวันส่งออก PDF ได้', 'ทุกหน้ารายงานส่งออก PDF, Excel และสั่งพิมพ์ได้ เป็นกระดาษ A4 พร้อมหัวกระดาษบริษัท'] },
  { build: '2026-12-13-devstatus2', date: '2026-12-13', time: '23:20', items: ['บันทึกและแสดงว่าแต่ละรายการทำผ่านแพลตฟอร์มไหน (เว็บ มือถือ แอป หรืออื่นๆ) ในหน้าบันทึกการใช้งาน'] },
  { build: '2026-12-13-devstatus1', date: '2026-12-13', time: '23:00', items: ['หน้าเวอร์ชันแสดงสถานะอุปกรณ์: CPU, RAM, พื้นที่เก็บข้อมูล, แบตเตอรี่, อินเทอร์เน็ต เป็น %'] },
  { build: '2026-12-13-desktopgate2', date: '2026-12-13', time: '22:30', items: ['แก้ให้บล็อกเบราว์เซอร์บนคอมได้จริง ทดสอบผ่านเบราว์เซอร์ได้ด้วยลิงก์ ?web=1', 'หน้าเวอร์ชันแสดงเวลาที่อัปเดต'] },
  { build: '2026-12-13-desktopgate1', date: '2026-12-13', time: '17:58', items: ['บนคอมพิวเตอร์ต้องใช้งานผ่านแอป ACE LIVE Tracking เท่านั้น (มือถือใช้เบราว์เซอร์ได้ตามปกติ)'] },
  { build: '2026-12-13-avatar1', date: '2026-12-13', time: '17:44', items: ['แสดงรูปโปรไฟล์ TikTok ข้างชื่อทุกหน้า (ไม่มีรูปใช้โลโก้บริษัท)'] },
  { build: '2026-12-13-ver1', date: '2026-12-13', time: '17:31', items: ['เพิ่มหน้าตรวจสอบเวอร์ชัน', 'ปรับดีไซน์หน้าจอมือถือใหม่ทั้งระบบ', 'จัดเมนูเป็นกลุ่มทั้งมือถือและคอมพิวเตอร์', 'ตารางงาน MC ส่งออกเป็น PDF, Excel และ Word ได้'] },
  { build: '2026-12-13-calc3', date: '2026-12-13', time: '17:02', items: ['ปรับดีไซน์เครื่องคิดเลขคะแนน MC ใหม่'] },
  { build: '2026-12-13-i18n1', date: '2026-12-13', time: '14:52', items: ['รองรับ 3 ภาษา ไทย อังกฤษ จีน', 'ผูกบัญชี LINE OA ผ่านแชท'] },
  { build: '2026-12-13-calc2', date: '2026-12-13', items: ['เพิ่มเครื่องคิดเลขคะแนน MC', 'แจ้งเตือนเมื่อมีระบบเวอร์ชันใหม่'] }
];

function getAppBuildInfo() {
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  return { success: true, build: APP_BUILD_, url: url, changelog: APP_CHANGELOG_, serverTime: new Date().toISOString() };
}
