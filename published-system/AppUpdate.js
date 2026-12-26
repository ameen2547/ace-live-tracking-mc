/**
 * App update prompt + version page: the page asks which build the server is running.
 * Bump APP_BUILD_ here AND in Index.html (ACE_APP_BUILD) on every deploy,
 * and add a line at the TOP of APP_CHANGELOG_ (Thai; the UI translates known phrases).
 */
var APP_BUILD_ = '2026-12-26-secure';
var APP_DESKTOP_VERSION_ = '1.4.1';
var APP_ANDROID_VERSION_ = '1.1.0';

var APP_CHANGELOG_ = [
  { build: '2026-12-26-secure', date: '2026-12-26', items: ['ตัวสร้าง PDF เป็นเวอร์ชันใหม่ที่ปลอดภัยขึ้น', 'ลบลิงก์แชร์ที่หมดอายุให้อัตโนมัติ', 'แอปคอมเวอร์ชันใหม่ 1.5.0'] },
  { build: '2026-12-26-login2', date: '2026-12-26', items: ['หน้า login บนมือถือเหลือฟอร์มเดียว ใช้ร่วมกันทุกคน'] },
  { build: '2026-12-26-login', date: '2026-12-26', items: ['หน้า login บนมือถือแบบใหม่: นาฬิกาและวันที่ และเปลี่ยนภาษาที่ไอคอนลูกโลกมุมขวาบน'] },
  { build: '2026-12-26-ttfull', date: '2026-12-26', items: ['ดึงข้อมูล TikTok ครบขึ้น: วิดีโอ เพื่อน วันที่เปิดบัญชี แนะนำตัว ลิงก์ และวิดีโอล่าสุด', 'ถ้าดึงไม่ได้ หน้าแก้ไขบัตรจะบอกสาเหตุ', 'หน้าคำนวณยอดเกมขึ้นรายชื่อทันที แล้วอัปเดตตามหลัง'] },
  { build: '2026-12-25-ttqr', date: '2026-12-25', items: ['ระบบดึงรูปและชื่อ TikTok ของทุกบัญชีเก็บไว้ล่วงหน้าทุกชั่วโมง ไม่ต้องกดดึงเอง', 'บัตรพนักงานและหน้าโปรไฟล์มี QR สแกนดูโปรไฟล์เต็มได้โดยไม่ต้องล็อกอิน'] },
  { build: '2026-12-25-target', date: '2026-12-25', items: ['เป้ารายวัน: สีเขียวเมื่อถึงเป้า สีแดงเมื่อต่ำกว่าเป้า ทั้งหน้ากรอกยอดและแดชบอร์ด ตั้งเป้ากลาง เป้าเฉพาะทีม และกิจกรรมได้', 'ไม่ต้องล็อกอินใหม่ทุก 6 ชั่วโมงขณะใช้งานอยู่ (นานสุด 24 ชั่วโมงต่อการล็อกอินหนึ่งครั้ง)', 'หน้าเว็บทำงานเบื้องหลังน้อยลง'] },
  { build: '2026-12-25-ttprofile', date: '2026-12-25', items: ['หน้าจัดการบัญชี: แสดงรูปจาก TikTok และแก้ข้อมูลบนบัตรได้', 'ดึงชื่อและยอดผู้ติดตามจาก TikTok มาแสดงบนบัตรและหน้าโปรไฟล์'] },
  { build: '2026-12-25-offline159', date: '2026-12-25', items: ['เก็บข้อมูลไว้ในเครื่อง: หน้าที่เคยเปิดขึ้นทันทีแล้วอัปเดตตามหลัง และดูได้ตอนเน็ตหลุด', 'เน็ตหลุดก็เปิดทีมที่เคยเปิดไว้เพื่อกรอกยอดได้ และตรวจยอดซ้อนก่อนส่ง', 'รูปโปรไฟล์ขึ้นที่ปุ่มบัญชี'] },
  { build: '2026-12-25-ttfast', date: '2026-12-25', items: ['บัตรพนักงาน: ดึงข้อมูลจาก TikTok เร็วขึ้น'] },
  { build: '2026-12-25-ttcard157', date: '2026-12-25', items: ['บัตรพนักงาน: ดึงรูปและชื่อจาก TikTok ID และกดแก้ไขข้อมูลบนบัตรเองได้'] },
  { build: '2026-12-25-desktop156', date: '2026-12-25', items: ['หน้าตาใหม่บนคอม: แถบบนแถวเดียว หน้าบันทึกยอดกระชับขึ้น และปุ่มบันทึกติดอยู่ล่างจอ'] },
  { build: '2026-12-25-sharefix155', date: '2026-12-25', time: '16:15', items: ['แก้ปุ่มคัดลอกลิงก์หน้า: คัดลอกไม่ได้เพราะฝั่งเซิร์ฟเวอร์อ่านลิงก์ไม่ออก ตอนนี้คัดลอกได้ทุกหน้า'] },
  { build: '2026-12-25-grid96', date: '2026-12-25', items: ['หน้าแรกใหม่หลังเข้าระบบ: บัตรพนักงาน ปุ่มลัด และปฏิทินงานของฉัน', 'ตารางงาน MC แบบใหม่: เห็นวันทำงาน หยุด ลา วันหยุด และ OT ทั้งเดือนในหน้าเดียว', 'ลายน้ำขึ้นในไฟล์ PDF ของตารางงาน MC แล้ว'] },
  { build: '2026-12-25-devmode95', date: '2026-12-25', items: ['โหมดนักพัฒนา: SUPER_ADMIN เข้าไปดูหน้าจอของผู้ใช้คนอื่นได้ แบบดูอย่างเดียว', 'แก้ลายน้ำในไฟล์ export ที่ไม่แสดง'] },
  { build: '2026-12-25-ssocode94', date: '2026-12-25', items: ['SUPER_ADMIN บันทึกรหัสเชื่อมกับ ACE WORK ได้ในแอป'] },
  { build: '2026-12-25-keys93', date: '2026-12-25', items: ['ตั้งปุ่มลัดคีย์บอร์ดเองได้ แยกตามบัญชี (กด ? เพื่อเปิด)'] },
  { build: '2026-12-25-motion92', date: '2026-12-25', items: ['มือถือ: ปุ่มมีแอนิเมชันตอนกด และกดเมนูได้ทุกครั้งระหว่างโหลด'] },
  { build: '2026-12-25-flair91', date: '2026-12-25', items: ['เมนูด้านข้างแต่ละกลุ่มมีสีของตัวเอง และแยกกลุ่ม บัญชี & ช่วยเหลือ'] },
  { build: '2026-12-25-mobile90', date: '2026-12-25', items: ['หน้ามือถือแบบใหม่ แถบล่างเดียว เมนูแบบแอป', 'ลายน้ำในไฟล์ export ใหญ่ขึ้น', 'Smart KPI: แท็บบุคลากรแสดงปุ่มซิงก์ก่อนซิงก์ครั้งแรก และช่องเลือกเดือนแสดงรายชื่อเดือนจากชีต', 'กดเมนูระหว่างโหลดแล้วไม่เด้งกลับหน้าแรก และรวมเมนูที่คล้ายกันเป็น 3 กลุ่ม'] },
  { build: '2026-12-24-sso85', date: '2026-12-24', items: ['เปิดจาก ACE WORK ATTENDANCE แล้วเข้าระบบได้เลย (เชื่อมบัญชีครั้งแรกครั้งเดียว)'] },
  { build: '2026-12-20-hub79', date: '2026-12-20', items: ['Smart KPI: แท็บบุคลากร (รหัสประจำตัว = รหัสพนักงานเดิม) พร้อมตรวจล่วงหน้าก่อนซิงก์'] },
  { build: '2026-12-20-hub77', date: '2026-12-20', items: ['เพิ่มหน้า Smart KPI (Operations Hub): ยอดที่ควรได้ถึงวันนี้ คาดการณ์ ความเสี่ยง แนวโน้ม และรายชื่อ MC — SUPER_ADMIN ต้องกดเปิดใช้ก่อน'] },
  { build: '2026-12-20-studio76', date: '2026-12-20', time: '14:35', items: ['ป้าย Studio: เลือกได้ว่าจะแสดงอะไรบนป้าย และเลือกห้องที่จะพิมพ์'] },
  { build: '2026-12-20-badge75', date: '2026-12-20', items: ['ป้ายอุปกรณ์บอกแอป Desktop พร้อมเลขรุ่นถูกต้อง และแสดงบนมือถือ', 'เปิดลิงก์ที่แชร์แล้วอยู่หน้าเดิม ไม่เด้งไปหน้าอื่น', 'จัดหัวแอปบนมือถือไม่ให้ล้น'] },
  { build: '2026-12-15-guide74', date: '2026-12-15', items: ['แสดงเวอร์ชันแอป Desktop และ Android ควบคู่กับเวอร์ชันระบบ'] },
  { build: '2026-12-15-guide73', date: '2026-12-15', items: ['ปรับสีปุ่มหัวข้อในคู่มือให้อ่านชัดขึ้น'] },
  { build: '2026-12-15-guide72', date: '2026-12-15', time: '19:30', items: ['แจ้งเตือนให้อัปเดตเว็บและแอปซ้ำเมื่อยังใช้เวอร์ชันเก่า', 'เปิดคู่มือเป็นหน้าต่าง popup ภายในแอป'] },
  { build: '2026-12-15-cache71', date: '2026-12-15', time: '19:30', items: ['แอป Desktop เปิดข้อมูลเริ่มต้นจากแคชในเครื่องเพื่อเริ่มใช้งานได้เร็วขึ้น แล้วรีเฟรชข้อมูลล่าสุดจากเซิร์ฟเวอร์'] },
  { build: '2026-12-15-perf69', date: '2026-12-15', time: '00:15', items: ['เมนูใหม่ ตรวจสอบประสิทธิภาพ (SUPER_ADMIN): ภาพรวม, Server, Local, แอป Desktop/Android'] },
  { build: '2026-12-14-links68', date: '2026-12-15', time: '00:10', items: ['อัพเดทลิ้งดาวน์โหลดแอพเป็นเวอร์ชันล่าสุด: Windows/Mac 1.4.1, Android 1.1.0'] },
  { build: '2026-12-14-team67', date: '2026-12-14', time: '18:40', items: ['เมนูใหม่ ย้ายทีม / เปลี่ยนชื่อ: ย้าย VJ กลางเดือนตามวันที่มีผล (ยอดก่อนหน้าอยู่ทีมเดิม), เปลี่ยนชื่อทีม, เปลี่ยนชื่อ VJ, สร้างทีมพร้อมย้าย VJ เข้า'] },
  { build: '2026-12-14-studio66', date: '2026-12-14', time: '18:30', items: ['หน้าตั้งค่า Studio: ส่งออกรายงาน PDF และสร้างป้าย Studio A4 แนวนอน ห้องละ 1 แผ่น'] },
  { build: '2026-12-14-keys1', date: '2026-12-14', time: '18:25', items: ['แสดงคีย์ลัดในแอป: ปุ่มค้นหา Ctrl+K บนหัวแอป, Alt+1-9 เปิดเมนู, Ctrl+S บนปุ่มบันทึก, ปุ่มดูคีย์ลัดทั้งหมด'] },
  { build: '2026-12-14-ver64', date: '2026-12-14', time: '18:20', items: ['ย้ายป้ายเวอร์ชันไปอยู่ในหน้าเวอร์ชัน'] },
  { build: '2026-12-14-bugfix62', date: '2026-12-14', time: '18:10', items: ['แก้ข้อความแจ้งเตือนมุมจอค้างไม่หายไป', 'แก้ค้นหา Ctrl+K error ตอนล็อกอิน', 'แอปเดสก์ท็อปปิดหน้าต่างได้แม้มียอดรอส่ง'] },
  { build: '2026-12-14-mcsched60', date: '2026-12-14', time: '13:45', items: ['ตารางงาน MC: PDF แนวนอน, กดแก้ในตาราง, มาร์ค 2 ทีม / OT, วันที่ยังไม่มี MC สวยขึ้น, รองรับมือถือ'] },
  { build: '2026-12-14-todo59', date: '2026-12-14', time: '13:40', items: ['ตัวเลขงานที่ต้องจัดการวันนี้บนแต่ละแท็บ (คอมและมือถือ)', 'งานค้างวันนี้เด้งเข้าศูนย์การแจ้งเตือน'] },
  { build: '2026-12-14-ver58', date: '2026-12-14', time: '13:30', items: ['แสดงป้ายเวอร์ชันมุมซ้ายล่าง: เลขระบบ, build, แอปคอม หรือมือถือ'] },
  { build: '2026-12-14-alert1', date: '2026-12-14', time: '04:55', items: ['ป๊อปอัปแจ้งเตือนส่งยอดประจำวัน: กดแล้วจะไม่แสดงซ้ำในวันนั้น', 'ตั้งเวลาสรุปยอด/ตัดรอบประจำวันได้ (SUPER_ADMIN ตั้งในป๊อปอัป)'] },
  { build: '2026-12-14-perf2', date: '2026-12-14', time: '04:45', items: ['หน้าโหลดตอนเปิดแอปแบบเดียวกับ Portal พร้อมโลโก้ ACE', 'หน้าเข้าสู่ระบบแสดงโลโก้บริษัท'] },
  { build: '2026-12-14-perf1', date: '2026-12-14', time: '04:40', items: ['เปิดและสลับหน้าเร็วขึ้น: จำข้อมูลที่เพิ่งโหลดไว้ 90 วินาที ไม่ต้องรอเซิร์ฟเวอร์ซ้ำ', 'เพิ่มหน้าโหลดระหว่างเปิดแอป'] },
  { build: '2026-12-13-quick1', date: '2026-12-14', time: '04:40', items: ['ค้นหารวดเร็ว Ctrl+K: พิมพ์ชื่อ VJ ทีม หรือเมนู แล้วกระโดดไปได้ทันที', 'ทางลัดคีย์บอร์ดตอนกรอกยอด: Enter ช่องถัดไป ลูกศรขึ้นลง Ctrl+S บันทึก', 'ตรวจสุขภาพระบบ: เตือนเมื่อชีตใกล้เต็มหรือทริกเกอร์หยุดทำงาน', 'โหมดออฟไลน์: กรอกยอดตอนเน็ตหลุดได้ ระบบส่งให้เองเมื่อกลับมาออนไลน์'] },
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
  return { success: true, build: APP_BUILD_, desktopAppVersion: APP_DESKTOP_VERSION_, androidAppVersion: APP_ANDROID_VERSION_, url: url, changelog: APP_CHANGELOG_, serverTime: new Date().toISOString() };
}


/**
 * Tab to-do badges: how many things need handling today, per menu tab.
 * Reuses getOpsTodayWork (OpsExec.gs) + shift swaps (McTools.gs).
 * Cached 2 minutes per user so polling stays cheap.
 */
function getTabTodoCounts(sessionToken) {
  var me;
  try {
    me = requireRole_(sessionToken, 'OP_READ');
  } catch (err) {
    return { success: false, message: String((err && err.message) || err) };
  }
  var cache = CacheService.getScriptCache();
  var ck = 'TODO_BADGE_' + String(me.username || '').toLowerCase();
  var hit = cache.get(ck);
  if (hit) {
    try { return JSON.parse(hit); } catch (e) {}
  }
  var role = String(me.role || '').toUpperCase();
  var out = { success: true, role: role, at: featFormat_(new Date(), 'yyyy-MM-dd HH:mm'), tabs: {}, items: [] };

  var w = null;
  try { w = getOpsTodayWork(sessionToken); } catch (e) { w = null; }
  if (w && w.success) {
    var c = w.counts || {};
    var boss = role === 'SUPER_ADMIN';
    var overdue = Number(c.overdueTeams) || 0;
    var review = w.canReview ? Number(c.review) || 0 : 0;
    var returned = Number(c.returned) || 0;
    var unclosed = boss ? Number(c.unclosed) || 0 : 0;
    if (role === 'ADMIN' || boss) out.tabs.form = overdue;
    out.tabs.opsToday = overdue + review + returned + unclosed;
    if (boss) out.tabs.dayLock = unclosed;
    var day = w.overdue ? w.overdue.sheetName + ' วันที่ ' + w.overdue.day : '';
    if (overdue) {
      var names = (w.overdue.pending || []).concat(w.overdue.partial || []).map(function (p) { return p.team; });
      out.items.push({ tab: 'form', count: overdue, status: 'warning', title: 'ยังไม่ส่งยอด ' + overdue + ' ทีม',
        message: day + ': ' + names.slice(0, 8).join(', ') + (names.length > 8 ? ' …' : '') });
    }
    if (review) out.items.push({ tab: 'opsToday', count: review, status: 'warning', title: 'ยอดที่ต้องตรวจ ' + review + ' รายการ', message: 'ตัวเลขผิดปกติที่ยังไม่ได้ยืนยันหรือส่งกลับ' });
    if (returned) out.items.push({ tab: 'opsToday', count: returned, status: 'warning', title: 'ยอดที่ถูกส่งกลับให้แก้ ' + returned + ' รายการ', message: 'OP ส่งกลับให้ MC แก้ไข' });
    if (unclosed) out.items.push({ tab: 'dayLock', count: unclosed, status: 'info', title: 'วันที่ยังไม่อนุมัติปิดยอด ' + unclosed + ' วัน', message: (w.unclosed.month || '') + ': วันที่ ' + w.unclosed.days.slice(-10).join(', ') });
  }

  if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
    try {
      if (typeof mctReadSwaps_ === 'function') {
        var pend = mctReadSwaps_().filter(function (x) {
          return x.status === 'PENDING' && (role === 'SUPER_ADMIN' || mctIsMe_(me, x.partner));
        });
        out.tabs.shiftSwap = pend.length;
        if (pend.length) out.items.push({ tab: 'shiftSwap', count: pend.length, status: 'info', title: 'คำขอแลกกะรออนุมัติ ' + pend.length + ' รายการ',
          message: pend.slice(0, 5).map(function (x) { return x.requesterName + ' → ' + x.partner + ' (วันที่ ' + x.day + ')'; }).join(', ') });
      }
    } catch (e) {}
  }
  try { cache.put(ck, JSON.stringify(out), 120); } catch (e) {}
  return out;
}

/** Call after any save that changes to-do counts. */
function todoBadgeClear_(username) {
  try { CacheService.getScriptCache().remove('TODO_BADGE_' + String(username || '').toLowerCase()); } catch (e) {}
}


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
