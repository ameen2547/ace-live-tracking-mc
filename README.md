# 💎 ACE LIVE Tracking System

ระบบบันทึกและจัดการยอด Diamond & KPI ประจำวันสำหรับ MC & VJ (Web Application บน Google Apps Script)

## 📌 คุณสมบัติหลัก (Features)
- 📊 **บันทึกยอด Diamond รายวัน:** รองรับการลงข้อมูลรายทีม, ตัดรอบเวลา 08:00 น. อัตโนมัติ
- 🏆 **สรุป Dashboard & Leaderboard:** แสดงยอดรวม, MVP ประจำวัน/เดือน, กราฟแนวโน้ม
- 🎯 **ระบบจัดการ KPI:** ตั้งเป้าหมายรายบุคคล / กระจายเป้าหมายทั้งทีมอัตโนมัติ
- 📜 **System Audit Logs:** บันทึกประวัติการใช้งานอย่างครอบคลุม
- 📄 **Multi-Format Export:** ส่งออกรายงาน Excel (.xlsx), PDF, Word (.doc) และสร้างรายงาน Google Docs 2 ภาษา (ไทย/จีน)

---

## 📁 โครงสร้างโปรเจกต์ (Project Structure)

```text
ace-live-tracking/
├── Code.gs             # Backend logic (Google Apps Script)
├── Index.html          # Frontend UI (Tailwind CSS, Chart.js, HTML)
├── appsscript.json     # Manifest file ของ Google Apps Script
├── .clasp.json.sample  # ตัวอย่างไฟล์คอนฟิกสำหรับ Google Clasp CLI
├── .gitignore          # ไฟล์ละเว้นสำหรับการอัปโหลด Git
└── README.md           # เอกสารอธิบายโปรเจกต์
```

---

## 🚀 วิธีการติดตั้งและอัปโหลดขึ้น Google Apps Script

### วิธีที่ 1: ติดตั้งผ่าน Google Apps Script Editor (Manual)
1. ไปที่ [Google Apps Script](https://script.google.com/) แล้วสร้างโปรเจกต์ใหม่ (**New Project**)
2. คัดลอกโค้ดจาก `Code.gs` วางในไฟล์ `Code.gs` บน Editor
3. กดบวก `+` เพิ่มไฟล์ HTML ตั้งชื่อว่า `Index` แล้วนำโค้ดจาก `Index.html` ไปวาง
4. เปลี่ยน `SPREADSHEET_ID` ในไฟล์ `Code.gs` ให้เป็น ID ของ Google Sheets ที่คุณใช้งาน
5. กด **Deploy** > **New deployment** > เลือกประเภท **Web app**
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
6. คัดลอก Web App URL นำไปใช้งานได้ทันที

### วิธีที่ 2: ติดตั้งผ่าน Google Clasp CLI
```bash
# 1. ติดตั้ง Clasp
npm install -g @google/clasp

# 2. ล็อกอินเข้าสู่ระบบ Google Account
clasp login

# 3. Clone หรือสร้าง Script
clasp create --type webapp --title "ACE LIVE Tracking"

# 4. Push โค้ดขึ้น Apps Script
clasp push
```

### วิธีที่ 3: Deploy อัตโนมัติจาก GitHub (GitHub Actions)
กด **Run workflow** เพื่อ `clasp push` โฟลเดอร์ `published-system/` (โค้ดชุดที่ใช้งานจริง) ขึ้น Apps Script (ไฟล์ `.github/workflows/deploy-gas.yml`)

> ⚠️ การ push จะแทนที่โค้ดทั้งหมดใน editor ถ้ามีคนแก้ใน editor ให้ `clasp pull` ลง `published-system/` ก่อน

1. เปิด Apps Script API ที่ https://script.google.com/home/usersettings
2. บนเครื่องตัวเอง: `npm install -g @google/clasp@3` แล้ว `clasp login`
3. คัดลอกเนื้อหาไฟล์ `~/.clasprc.json` (Windows: `C:\Users\<ชื่อ>\.clasprc.json`)
4. ที่ GitHub repo > **Settings > Secrets and variables > Actions** เพิ่ม secret:
   - `CLASPRC_JSON` = เนื้อหาไฟล์จากข้อ 3
   - `SCRIPT_ID` = Script ID (Apps Script > Project Settings > IDs)
   - `DEPLOYMENT_ID` (ไม่บังคับ) = ID ของ Web app deployment เดิม เพื่ออัปเดตลิงก์ใช้งานจริงทันที (Deploy > Manage deployments)
5. ทดสอบได้ที่แท็บ **Actions > Deploy to Google Apps Script > Run workflow**

> ⚠️ ไฟล์ `.clasprc.json` คือสิทธิ์เข้าบัญชี Google ของคุณ ห้าม commit ลง repo ให้ใส่เป็น Secret เท่านั้น

---

## 🛠️ โครงสร้าง Google Sheets ที่ต้องเตรียม

เพื่อให้ระบบทำงานได้อย่างสมบูรณ์ Google Sheets ของคุณควรมีชีตชื่อต่อไปนี้:
1. `Admin_Users`: สำหรับการล็อกอินผู้ใช้งาน (`A: Username`, `B: Password`, `C: Name`, `D: Role`)
2. `Team Data`: รายชื่อทีมและ MC ผู้ดูแล
3. `vj mc all`: รายชื่อ VJ, ทีมสังกัด, TikTok ID
4. `KPI_Targets`: ข้อมูลเป้าหมาย KPI
5. `Submission_Logs`: ประวัติการกดส่งยอด
6. `System_Logs`: ประวัติกิจกรรมระบบ
7. ชีตชื่อประจำเดือน (เช่น `JANUARY 2026`, `FEBRUARY 2026` เป็นต้น)

---

## 📄 License & Attribution
Developed for MC & VJ Management | ACE LIVE Tracking System

---

## 🆕 Feature pack v8.12 (`Features.gs`)

ไฟล์ `Features.gs` ต้องอัปโหลดคู่กับ `Code.gs` (Apps Script editor: กด `+` > Script ตั้งชื่อ `Features`)

| ฟีเจอร์ | ฟังก์ชันฝั่งเซิร์ฟเวอร์ | สิทธิ์ |
|---|---|---|
| จัดการผู้ใช้ (เพิ่ม/แก้ Role/ปิดบัญชี/รีเซ็ตรหัส/ลบ) | `listManagedUsers`, `saveManagedUser`, `setManagedUserDisabled`, `resetManagedUserPassword`, `deleteManagedUser` | SUPER_ADMIN |
| เปลี่ยนรหัสผ่านตัวเอง | `changeMyPassword(current, next)` | ทุกคน |
| สำรองสเปรดชีตทุกคืน (เก็บในโฟลเดอร์ Drive "ACE LIVE Backups") | `runBackupNow`, `listBackups` | SUPER_ADMIN |
| ประวัติการแก้ยอด (ชีต `Edit_History`) | `getEditHistory(filters)` | MC เห็นทีมตัวเอง |
| เตือนยอดผิดปกติก่อนบันทึก | `checkDailyAnomalies(payload)` และ `saveDailyData` คืนค่า `anomalies` | MC |
| เตือนทีมที่ยังไม่ส่งยอดก่อน 08:00, สรุปรายวัน/รายสัปดาห์ (LINE/อีเมล) | `getAutomationSettings`, `saveAutomationSettings`, `runAutomationNow(kind)` | SUPER_ADMIN |
| คาดการณ์ยอดสิ้นเดือนเทียบ KPI | `getMonthForecast(month)` | ตามสิทธิ์ทีม |
| Leaderboard + streak | `getLeaderboard('week'|'month')` | VJ เห็นเฉพาะอันดับตัวเอง |
| ผลงานของฉัน | `getMyPerformance(month)` | ทุกคน |

**ติดตั้งครั้งแรก (เจ้าของสคริปต์ทำครั้งเดียว):** เปิด Apps Script editor เลือกฟังก์ชัน `authorizeFeatures` แล้วกด Run เพื่ออนุญาตสิทธิ์ Drive / Gmail และติดตั้งตัวตั้งเวลา (รันทุกชั่วโมง) จากนั้นเปิด/ปิดแต่ละงานได้จากหน้าตั้งค่า

**การปิดบัญชี** ทำโดยเติม `DISABLED:` หน้า Role ในชีต Admin_Users ผู้ใช้จะเข้าระบบไม่ได้และถูกตัดออกภายใน 1 นาที

**ไอคอนหน้าจอมือถือ:** ใส่ `app_icon_url` (ลิงก์ https ไฟล์ .png) ในชีต App_Config
