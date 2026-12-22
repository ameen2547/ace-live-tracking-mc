# ACE Global Document Engine — DEV candidate

สถานะ: **ยังไม่ติดตั้งใน Apps Script /dev และห้าม deploy /exec**  
ตรวจสอบ 22 ธันวาคม 2569 (Asia/Bangkok)

## ตรวจสอบ Source และข้อมูลตัวอย่าง

- GitHub main: commit `8eca34695664185ba94e094d126c3f76a6a4148b`, published-system/Index.html blob `3db25fefe3327307cb2f124331f59ab5528652dc`. โครงสร้าง GAS จริงใน repo ใช้ .js (รวม รหัส.js), ไม่ใช่ Code.gs ชุด root เก่า
- GitHub main ยังไม่มี getWatermarkInfo หรือ ace-watermark-js; เอกสารประวัติระบุ live ใหม่กว่า main จึงไม่ใช้ main ทับระบบ
- โค้ดลายน้ำหน้าระบบตรวจจาก branch claude/project-thread-t7hycz, watermark/watermark-block.html (blob 5c63194ec0b32b13ef153dca85403987f7c79dd2). มี tile 340×240, มุม -25°, สี #4b3a73, alpha 0.09, ID, รหัสพนักงาน, ชื่อ, วันที่, โลโก้. ใช้ getWatermarkInfo(sessionToken) กับ vj mc all B/N. โค้ด export เก่าตรวจจาก claude/project-thread-twue9l; พบ fallback ส่งไฟล์เดิมไม่มีลายน้ำเมื่อ error, ขาดภาพลายน้ำใน header สำหรับพิมพ์ Excel, ไม่ครอบคลุมภาพ.
- ไฟล์ XLSX ต้นแบบ: 1 worksheet A1:L101, ไฟล์ PNG 1600×1130 RGBA, ความทึบสูงสุด 33/255, sheet background picture และ legacyDrawingHF VML (รูปใน center header) เชื่อมผ่าน relationship. ไม่เผยแพร่ข้อมูลพนักงานหรือภาพจริงบน GitHub.
- ตรวจ URL /dev ในเบราว์เซอร์: Google Apps Script แสดง “คุณไม่มีสิทธิ์เข้าถึงเอกสารที่ต้องการ” จึงไม่ได้ตรวจภาพ live หรือแก้ editor. โค้ดใหม่เป็น candidate เท่านั้น.

## ไฟล์
- GlobalDocumentEngine.html: client module, ใช้ getWatermarkInfo เดิม, ไม่เพิ่ม DB หรือ scope
- Watermark.gs: สำเนา reference ของ API เดิม ใช้เพื่อตรวจสอบเท่านั้น ห้ามสร้างซ้ำถ้ามีอยู่แล้ว
- install-dev.py: เตรียม output จากสำเนา HEAD ที่ดึงล่าสุด; สำรองและตรวจ SHA256 ทุกไฟล์; เปลี่ยนเฉพาะ Index.html; ไม่ push หรือ deploy
- test-unit.cjs: native canvas/PDFLib unit tests
- test.cjs: Chromium integration tests for PDF/XLSX/DOCX/HTML/PNG/CSV/download interception (ยังไม่ได้รันสำเร็จเพราะไม่มี Chromium executable จริงใน workspace)

## วิธีใช้ (DEV เท่านั้น)
1. เจ้าของระบบเข้าสู่ Apps Script ที่มีสิทธิ์แก้ไข ตรวจ /dev ตัวจริง แล้ว export HEAD สดทั้งหมด (ห้ามใช้ published-system/main แทน)
2. เก็บ backup ไว้ส่วนตัว ตรวจสอบโค้ดลายน้ำเดิมและ API getWatermarkInfo มีเพียงชุดเดียว
3. รัน `python install-dev.py --source /private/live-head --backup /private/backup-copy --output /private/staged-dev`  
   โปรแกรมหยุดทันทีถ้าพบ source เก่า, legacy hook ที่ไม่รู้จัก, หรือ API ซ้ำ
4. ตรวจ diff ของ Index.html (ไม่มีการแก้ไฟล์ server อื่น); เปิด Apps Script editor, แก้เฉพาะ Index.html จาก staged copy และ Save; ไม่กด Deploy, ไม่รัน deploy-gas.yml, ไม่ merge main. /dev ใช้ editor HEAD. ห้ามใช้ clasp push --force จาก repo เก่า
5. เปิด /dev ด้วยบัญชีทดสอบที่มีสิทธิ์ ทดลอง TH/EN/CN กับทุกเมนู Export: Daily, Weekly, Monthly, Cumulative, OP, KPI, Daily Audit, Team Report, Bonus, MC Schedule, Studio PDF, ACE B, People/Employee Registry, Guide PDF. ตรวจข้อมูลกับต้นฉบับและ log ดาวน์โหลด.
6. ทดสอบ logout/login สลับบัญชี, role MC/OP/SUPER_ADMIN, download หลายไฟล์พร้อมกัน, การโหลด lib ล้มเหลว, browser และ desktop app; ทดสอบ print preview ทุกขนาดและทุกหน้าจริงใน Microsoft Excel/Word (ไม่ใช่แค่เปิด ZIP).
7. ถ้าพบผลต่าง ให้ restore Index.html จาก backup, reload /dev. รออนุมัติแยกก่อน deploy /exec.

## พฤติกรรมและข้อจำกัด
- PDF: PNG tile ทุกหน้า, ภาพเดิมและข้อความยังอยู่; PDF crop/rotation พิเศษต้องตรวจใน DEV.
- XLSX: เพิ่ม picture และ VML printed center header, รักษาค่าเซลล์/สูตร/styles เดิม. ไม่แก้ workbook ที่มี picture, legacyDrawingHF หรือ center/first/even header ที่ขัดกัน: ยกเลิกการ export และต้องทำ migration แยกเพื่อป้องกันข้อมูลเสีย; Excel cell fill อาจบัง background; การพิมพ์ตามการตั้งค่า page margins จริงต้องตรวจ
- DOCX: clone header เดิมและ relationship ตาม section/type, เพิ่ม DrawingML behind text; ต้องตรวจ Word rendering/หน้าแรก/หน้าคู่/section inheritance จริง; header ที่ไม่เป็นมาตรฐานถูกปฏิเสธ
- HTML/HTML-based .doc/.xls: watermark background + identity text; ไม่รองรับ binary Word/Excel รุ่นเก่า และโปรแกรมเปิด legacy อาจไม่แสดง CSS
- PNG/JPEG: ฝังภาพใน pixels; JPEG ถูก encode ใหม่; animated image/WEBP/SVG ยังไม่รองรับ
- Print: wrapper ของ window.print() และ iframe ที่เข้าถึงได้; ทดสอบกับ dialog จริง; Ctrl+P/เมนู browser, cross-origin iframe, fixed remote URLs, server-side attachments/guide routes ไม่ได้รับการรับรองโดย hook นี้
- CSV: ไม่แก้ข้อมูลหรือเพิ่มแถว metadata เพราะไม่มีลายน้ำรูปภาพ
- Legacy download hook ถูกแทนที่ ไม่ซ้อนกัน. เมื่อ identity lookup หรือ transform ล้มเหลว จะไม่ส่งไฟล์ที่ hook จับได้. ไม่ใช่ DRM หรือการป้องกันการลบลายน้ำ; client hook ไม่ใช่ security boundary.
- ใช้สีและมุมตาม screen source; ภาษา label รหัสพนักงานคงตามหน้าระบบ, รองรับข้อความ Unicode TH/EN/CN ตามฟอนต์ใน browser; ข้อความ error ตาม html lang; ใช้วันเวลาไทย; ฝังโลโก้จาก img alt ACE ที่เป็น data URL ถ้ามี; กรณีไม่มีจะเป็น text-only (ต้องตรวจตรงกับ live).
- Existing UI modal ที่รายงาน download success ทันทีอาจแจ้งเร็วกว่า asynchronous transform; แนะนำ migrate call sites ให้ await AceDocumentEngine.transform และจัดการ error ก่อนนับ export success หลังทดสอบ.
- ไม่มีการเปลี่ยน backend, sheet, บัญชี, permission, UI theme, /exec, main หรือ workflow. สาขาแยกเป็นงานทดลองเท่านั้น.

## ผลตรวจใน workspace
- PASS: node syntax engine และ Watermark.gs; Python syntax installer
- PASS: PDF จริงผ่าน pdf-lib 2 หน้า portrait/landscape; ตรวจว่ามี content บนทั้งสองหน้า
- PASS: PNG ผ่าน native canvas, ขนาด 800×400 เท่าเดิมและ bytes เปลี่ยน
- PASS: CSV same blob, routing, identity lookup failure/mismatch rejected
- PASS: installer บน dummy HEAD 3 files; backup SHA256 ตรงกันและแก้เฉพาะ Index.html
- BLOCKED: Chromium integration test (chromium launcher มีแต่ binary จริงไม่มี); XLSX/Word/HTML/print/real clicks ยังไม่ผ่าน runtime verification
- BLOCKED: live /dev permission denied; ไม่สามารถยืนยันลายน้ำจริงและ regression ของทุกโมดูล
- **ไม่มีการ deploy /exec**
