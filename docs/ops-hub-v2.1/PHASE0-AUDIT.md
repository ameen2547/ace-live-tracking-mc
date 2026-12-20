# ACE OPERATIONS HUB V2.1 — PHASE 0 Report
## Existing System Audit · Feature Gap Matrix · Data Mapping · Phase Plan · Migration/Rollback

วันที่จัดทำ: 2026-12-20 · สถานะ: **PHASE 0 — รออนุมัติจากเจ้าของระบบ (Exit Gate)**
ขอบเขต: อ่านอย่างเดียว ไม่ได้แก้ไขโค้ดเดิม ไม่ได้เขียน Google Sheets หรือ deploy ใดๆ

---

## 0. สรุปผู้บริหาร (Executive Summary)

1. **ระบบเดิมใหญ่และครอบคลุมกว่าที่ Master Prompt สมมติไว้มาก** — มีไฟล์ server 10 ไฟล์ ~610 ฟังก์ชัน (~180 RPC สาธารณะ), Index.html 1.7 MB, ~31 หน้าแบบคงที่ + หน้าเสริมที่สร้างแบบ dynamic, ระบบ session/role/audit/day-lock/forecast/leaderboard/MC schedule/bonus-commission/LINE แล้ว
2. **ไม่พบระบบเรียกเก็บค่าสมาชิก/Subscription/Payment Gateway** ในโค้ดเดิม (ค้น subscription, membership, billing, checkout, stripe, omise = 0 รายการ) จึงไม่ต้องมีแผนถอดออก
3. **ข้อขัดแย้งสำคัญกับ Master Prompt §4.1**: เอกสารระบุ "VJ MC ALL Column D = สถานะ (กรอง MC)" แต่โค้ดจริงอ่าน `vj mc all` เป็น **B=ชื่อ, C=ทีม, H=TikTok ID, M=สถานะทำงาน/ลาออก** และ **การจัดคิว MC อยู่ในแถว MC ของแต่ละบล็อกทีมในชีตรายเดือน** (ไม่ใช่จาก Column D) — ต้องให้เจ้าของยืนยันก่อน (ดูข้อ 6, Q1)
4. **ข้อขัดแย้งด้านผู้ใช้**: เจ้าของเคยยืนยัน (2026-12-12) ว่า **VJ ไม่ได้ล็อกอินเข้าระบบ** ผู้ใช้คือ MC, OP, back office, ผู้บริหาร และระบบมีจุดประสงค์หลักให้ MC บันทึกยอดกลุ่ม VJ — แต่ Master Prompt มี Self-Service/Own scope สำหรับ VJ/Idol, Payroll, HR, Recruitment ฯลฯ ต้องยืนยันว่าขอบเขตเปลี่ยนแล้วหรือไม่ (Q2)
5. ระบบเดิมผ่านชุดทดสอบนักพัฒนา `tests/dev/system.test.cjs` **9/9 ผ่าน** (รันจริง 2026-12-20) — ใช้เป็น regression baseline
6. ข้อเสนอ: ต่อยอดแบบ **ไฟล์ใหม่แยก namespace `Hub*`** + ชีตใหม่ prefix `HUB_` + Feature Flags ใน Script Properties และ **minimal diff 0 บรรทัดใน Code.gs (`รหัส.js`)** สำหรับ Phase 1 (เพิ่ม entry point ผ่าน block script ท้าย Index.html แบบเดียวกับโมดูลที่ live อยู่แล้ว)

---

## 1. Baseline ที่ใช้ตรวจ (Source of Truth)

| รายการ | ค่า |
|---|---|
| Repository | `ameen2547/ace-live-tracking-mc` (เดิม `-github`), branch `main` @ `8eca346` (2026-12-17, commit โดยเจ้าของ) |
| ชุดโค้ดที่ live | โฟลเดอร์ `published-system/` (สำเนาจาก Apps Script editor ผ่าน clasp) |
| Build | `ACE_APP_BUILD = APP_BUILD_ = '2026-12-15-guide74'`, `ACE_WEB_DEPLOY = 70` |
| Apps Script project | `1VhAMu7LLbA1hEU3blgwYH8-YyYwsnHn6nxcERaE4Q_mBzv1o86vEQKQr` |
| Spreadsheet หลัก | `SHEET_ID = 1V1RN0Vk9j_cSNVjenbidmY22x8V5SyXGSVvylW0yGic` |
| Spreadsheet Attendance/OT | `1xiQFVwPXFG9wK91vh78DYj3gaeSvJBSGmg90adatfDc` (`Overtime_Logs`, อ่านผ่าน `MC_OT_SPREADSHEET_ID`) |
| Manifest | V8, `Asia/Bangkok`, webapp `executeAs: USER_DEPLOYING`, `access: ANYONE_ANONYMOUS`, ไม่ระบุ oauthScopes (อนุมานจากโค้ด) |
| ไฟล์ root `Code.gs/Features.gs/Index.html` | **เก่ากว่า live** (Features.gs 2.5k บรรทัด vs Features.js 193 KB) — ห้ามใช้เป็นฐาน |

> หมายเหตุ: ไม่ได้เปิด Google Sheets จริงในรอบนี้ (ไม่มีสิทธิ์จาก container นี้) — Header/สูตรในชีตจึงอนุมานจากโค้ดที่อ่าน/เขียนชีต ต้องให้เจ้าของส่ง **Header จริง + ตัวอย่างแถวที่ปกปิดข้อมูล** (Q3)

---

## 2. Existing System Audit

### 2.1 ไฟล์และหน้าที่

| ไฟล์ (editor) | ขนาด | ฟังก์ชัน (public) | หน้าที่หลัก |
|---|---|---|---|
| `รหัส.js` (Code.gs) | 452 KB | 322 (102) | Login/session/2FA hook, role (`requireRole_`, `requireMCPage_`), บันทึกยอดรายวัน `saveDailyData`, Dashboard/Summary, KPI targets, Revenue (TikTok token, อัตรา USD/THB), Bonus/Commission + Official Bonus Report (create/approve), Team data/status, OP config, Studio settings, Chat outbox (LINE/Telegram/WeCom), Notifications, Logs, Export |
| `Features.js` | 194 KB | 202 (50) | User mgmt, เปลี่ยนรหัสผ่าน, sessions/devices, nightly backup, Edit_History, anomaly, reminder/summary LINE+email, forecast `getMonthForecast`, leaderboard, my performance, goals, audit log, TOTP 2FA, MC schedule `getMcSchedule` + `getMcScheduleExtra/saveMcScheduleCells`, team moves, perf monitor, profiles/avatars |
| `DayLock.js` | 18 KB | 15 (6) | อนุมัติ/ล็อกวัน, ปลดล็อกต้องมีเหตุผล (SUPER_ADMIN), เทียบเดือน, กู้ชีตจาก backup |
| `OpsExec.js` | 24 KB | 15 (3) | งาน OP วันนี้, review confirm/return (`Ops_Review`), Executive dashboard, weekly summary email |
| `script.js` (McTools) | 31 KB | 29 (7) | สลับกะ MC (`MC_Swaps` + อนุมัติ), anomaly threshold ต่อทีม, MC LINE reminder |
| `LineOA.js` | 12 KB | 16 (5) | `doPost` webhook LINE OA (ผ่าน Cloudflare relay), ผูกบัญชี |
| `AppUpdate.js` | 14 KB | 3 (2) | Build info/changelog + To-do badges (`getTabTodoCounts`) |
| `QuickTools.js` | 7 KB | 5 (2) | Quick search index, health pulse/heartbeat |
| `I18n.js` + `I18nDict.html` | 0.5 KB + 514 KB | 1 | พจนานุกรม TH/EN/ZH |
| `GuidePdf.js` + `Guide.html` | 1 MB + 52 KB | 1 | คู่มือ 3 ภาษา |
| `Index.html` | 1.73 MB | — | SPA ทั้งหมด (main script เป็น `type=text/plain` รันด้วย setTimeout; block เสริมต้อง retry รอ `FEAT_PAGES`) |

รายชื่อฟังก์ชันทั้งหมดพร้อมเลขบรรทัด: **[appendix-function-inventory.md](appendix-function-inventory.md)** · ไม่พบชื่อฟังก์ชันซ้ำข้ามไฟล์ (ตรวจแล้ว) ✔

### 2.2 Google Sheets ที่โค้ดใช้ (อนุมานจากโค้ด)

| ชีต | ใช้ที่ | บทบาทข้อมูล |
|---|---|---|
| ชีตรายเดือน `JANUARY 2026` … (whitelist `MONTH_SHEET_NAMES_/ALIASES_`) | Code/Features | **ข้อมูลหลัก**: บล็อกต่อทีม → แถว VJ (คอลัมน์ทีม/VJ ตรวจด้วย `detectTeamAndVJColumns_`), คอลัมน์วัน 1–31, แถว Total ต่อทีม (`isTotalRow_`), **แถว MC ต่อทีม** (`findMCRowForTeam_`) = ตารางคิว MC รายวัน |
| `vj mc all` | Code | Master รายชื่อ: B ชื่อ, C ทีม, H TikTok ID, M สถานะ |
| `Admin_Users` | Code/Features | บัญชีผู้ใช้ (username, password **plaintext**, ชื่อ, role, custom role) |
| `Team Data`, `Team_Status`, `Team_Moves` | Code/Features | ทีม, ทีมยุบ (DISSOLVED), ย้ายทีมตามวันมีผล + alias |
| `KPI_Targets` | Code | เป้า KPI ราย VJ/เดือน |
| `Revenue_Config`, `Revenue_Rates`, `Revenue_Daily_Log` | Code | อัตรา USD/THB, รายได้รายวันจาก provider |
| `Bonus_Commission_Config`, `Official_Bonus_Reports`, `Daily_Adjustments`, `ACEB_Export_Metadata` | Code | กฎโบนัส/คอมมิชชัน, รายงานโบนัสทางการ (อนุมัติ), ปรับยอด, metadata export (มีชื่อ MC ต่อวัน) |
| `App_Config`, `Role_Access_Config`, `OP_Access_Config`, `OP_Team_Config`, `MC_Access_Config` | Code/Features | ตั้งค่าระบบ, custom role → pages, scope OP/MC ต่อทีม |
| `Studio_Settings`, `Team_MC_Studio_Settings` | Code | ห้อง/สตูดิโอ ↔ ทีม ↔ MC |
| `System_Logs`, `Submission_Logs`, `Edit_History` | Code/Features | Audit (มี Platform column) |
| `App_Notifications`, `Chat_Outbox` | Code | แจ้งเตือนในแอป, outbox LINE/Telegram/WeCom (trigger ทุก 1 นาที) |
| `MC_Swaps`, `Ops_Review`, `Profiles` | script/OpsExec/Features | สลับกะ, review OP, โปรไฟล์ |
| `Overtime_Logs` (workbook Attendance) | Features | OT ของ MC (อ่านอย่างเดียว) |

**Script Properties ที่สำคัญ**: `LINE_CHANNEL_ACCESS_TOKEN`, `LINE_TO`, `LINE_ENABLED`, `LINE_WEBHOOK_KEY`, `REVENUE_TIKTOK_TOKEN`, `TELEGRAM_*`, `WECOM_*`, `TINYURL_API_TOKEN`, `EXCHANGERATE_API`, `DAYLOCK_*`, `FEAT_GOALS_<month>`, `FEAT_2FA_<user>`, `FEAT_SESS_<user>`, `MCT_REMIND`, `MCT_ANOMALY`, `TEAM_ALIASES`, `VJ_ALIASES`, `PERF_D_*`, `SUBMIT_ALERT_TIME` — secrets อยู่ฝั่ง server ✔

### 2.3 Triggers (ติดตั้งผ่านโค้ด)

| Handler | ความถี่ |
|---|---|
| `chatOutboxWorker_` | ทุก 1 นาที |
| `performanceJobWorker_` | ทุก 1 นาที |
| `syncRevenueRatesScheduled_` | ทุกชั่วโมง |
| `featuresHourlyWorker_` (ห่อด้วย QuickTools heartbeat) | ทุกชั่วโมง |
| `mcToolsHourly_` | ทุกชั่วโมง |

### 2.4 Roles & Security (ปัจจุบัน)

- Roles: `SUPER_ADMIN`, `ADMIN` (= MC; `'MC'` ถูกแปลงเป็น ADMIN), `OP`, `VJ` + **custom roles** (`Role_Access_Config`, `customRolePages`) + requirement แบบ capability เช่น `TEAM_READ`, `OP_READ`
- Session: token 40–200 ตัว, เก็บ SHA-256 key ใน CacheService 6 ชม., re-check role จาก `Admin_Users` (cache 60 วิ), revoke เมื่อเปลี่ยนรหัสผ่าน, login lockout, TOTP 2FA opt-in
- Server-side check ทุก RPC ผ่าน `requireRole_/requireMCPage_/featRun_` (sessionToken = อาร์กิวเมนต์สุดท้าย) ✔
- Formula-injection guard `sheetText_()` ใน log ✔, `escapeHtml` ฝั่ง client ✔
- ⚠ จุดเสี่ยงที่ยังเปิดอยู่: (1) รหัสผ่าน plaintext ใน `Admin_Users` (เจ้าของเลือกไว้เอง 2026-12-10) (2) web app `ANYONE_ANONYMOUS` (จำเป็นต่อ LINE webhook) (3) `requireRole_` อ่านชื่อ/role จากคอลัมน์ C/D คงที่ (4) session อยู่ใน CacheService อย่างเดียว (หาย = ต้อง login ใหม่)

### 2.5 Integrations

LINE Messaging API (push + OA webhook ผ่าน Cloudflare Worker), Telegram, WeCom, TikTok revenue token (`REVENUE_TIKTOK_TOKEN`), ExchangeRate API, TinyURL, Desktop app (Electron 1.4.1, UA `ACELiveDesktop/`), Android WebView 1.1.0, PWA บน gh-pages — **ไม่มีการเรียก private API ของ TikTok ที่ไม่ได้รับอนุญาตในส่วนที่ตรวจ** (provider token ต้องให้เจ้าของยืนยันว่าเป็น API ที่ได้รับอนุญาต, Q8)

---

## 3. Feature Gap Matrix

สถานะ: **E** = มีแล้ว (Existing) · **X** = ต่อยอด (Extend) · **N** = สร้างใหม่ (New) · **NA** = ไม่ใช้

| § | ความสามารถ | สถานะ | ของเดิมที่มี / สิ่งที่ขาด |
|---|---|---|---|
| 2 | Dashboard องค์กร/ทีม/รายคน | X | มี Summary, Exec dashboard, goals, forecast, leaderboard — ขาด: Business Date/Calc Version กลาง, Expected-to-Date, Daily Required, freshness/missing state, dashboard แยก HR/Finance |
| 3 | People/Profile/Unique ID | X | มี `vj mc all`, Profiles, team moves — **ขาด Unique ID** (ปัจจุบันใช้ชื่อ/TikTok ID เป็นคีย์) → ต้องมี `HUB_People` + mapping |
| 4.1 | Legacy MC mapping | E/X | อ่านแถว MC รายเดือนแล้ว — ขัดกับ "Column D" ใน prompt (Q1) |
| 4.2 | Calendar/Fixed/Spare/Replacement | X | มี getMcSchedule, McSchedulePlus แก้เซลล์รายวัน, MC_Swaps, export PDF/Excel/Word — ขาด status Draft→Locked ต่อคิว, recurring, drag&drop |
| 4.3 | Smart Auto Schedule | N | ไม่มี |
| 4.4 | Conflict detection | X | DayLock + save guard — ขาด overlap check ตามเวลา (ปัจจุบันคิวเป็น "รายวัน" ไม่มีเวลาเริ่ม-สิ้นสุด, Q5) |
| 5 | LIVE data/Import | X | Revenue sync, Daily_Adjustments — ขาด Import Job (preview/validate/dedupe/error report), Source/ImportKey ต่อแถว |
| 6 | KPI/Leaderboard/Missions | X | KPI_Targets, leaderboard, bonus — ขาด KPI rule version, missions, LED public mode |
| 7 | Attendance & Queue Confirmation | X | Ops_Review confirm/return, DayLock, Overtime_Logs read — ขาด check-in/out events, exception reason, period close |
| 8 | HR (leave, OT, warning, docs) | N | ไม่มี (ยกเว้น shift swap) |
| 9 | Workflow/Approval Engine | X | approve มีเฉพาะจุด (bonus report, swap, day lock, ops review) — ขาด engine กลาง |
| 10 | Payroll/Payslip | X | มี bonus/commission + official report — ขาด salary/payslip/period lock (ต้องมีกฎจาก HR/Finance, Q6) |
| 11 | Recruitment | N | ไม่มี |
| 12 | Uniform/Asset/Procurement | N | ไม่มี |
| 13 | PK & Event | N | ไม่มี (กติกาต้องยืนยัน, Q7) |
| 14 | AI Assistant | N | ไม่มี (ต้องเลือก provider + เก็บ key ใน Script Properties, Q9) |
| 15 | Notification Center | X | App_Notifications, outbox, LINE/email, todo badges — ขาด per-user prefs, idempotency key |
| 16 | RBAC + record scope | X | role + custom role + team scope มีแล้ว — ขาด role HR/Finance/Manager/TL/Viewer, field-level mask, correlation ID |
| 17 | UI/UX | X | เจ้าของ **ไม่ต้องการเปลี่ยนสีเดิม** (โทนม่วงเดิม) — หน้าใหม่ต้องใช้ธีมเดิม ไม่ใช่ Dark Navy (Q10) |
| 21 | Smart KPI & Predictive (P0) | X | มี `featForecast_/getMonthForecast`, anomaly — ขาด Calculation Version, trace, risk/productivity/contribution/trend ครบตามสเปก |
| 23 | System Health | E/X | Health page, perf monitor, heartbeat — ขาด last import/recalc, data freshness |
| — | Subscription/Billing | NA | ไม่มีในโค้ด ✔ |

---

## 4. Business Rules / Headers / Permissions / Integration ที่ยังขาด (คำถามถึงเจ้าของ)

**Q1 (สำคัญที่สุด)** ใช้แหล่ง MC แบบไหน: (ก) คงแบบเดิม = แถว MC ในชีตรายเดือน + `vj mc all` (B/C/H/M) หรือ (ข) ตาม prompt = `VJ MC ALL` Column D เป็นสถานะ "MC" — ถ้า (ข) ขอ Header แถว 1 จริงของชีตนี้
**Q2** ขอบเขตผู้ใช้: VJ ยังไม่ล็อกอินใช่หรือไม่? ต้องเพิ่ม role HR / Finance / Manager / Team Leader / Viewer จริงไหม และใครเป็นใคร
**Q3** ขอ Header จริง + ตัวอย่าง 3–5 แถว (ปกปิดชื่อ) ของ: ชีตรายเดือนล่าสุด, `vj mc all`, `KPI_Targets`, `Overtime_Logs`, `Bonus_Commission_Config`
**Q4** Business Date: ตัดรอบ 08:00 น. (ตามที่ระบบใช้) ใช้กับทุกโมดูลใหม่ใช่ไหม
**Q5** คิว MC มีเวลาเริ่ม-สิ้นสุดจริงไหม หรือเป็นรายวันต่อทีม (ถ้ารายวัน conflict = คนเดียวอยู่ 2 ทีมวันเดียว ยกเว้นมาร์ค 2T/OT)
**Q6** Payroll: เงินเดือน/อัตราคิว MC/VJ/OP, OT, หักเงิน — มีกฎที่ HR/Finance ยืนยันหรือยัง (ถ้ายัง Phase 4 ทำได้แค่โครง ไม่ใส่อัตรา)
**Q7** PK/Event: รูปแบบและกติกา tie-break, การให้คะแนน
**Q8** `REVENUE_TIKTOK_TOKEN` มาจาก API ผู้ให้บริการที่ได้รับอนุญาตตัวใด (เพื่อทำ Adapter ให้ถูก)
**Q9** AI Assistant: ใช้ provider ใด (เช่น Claude API) และอนุญาตส่งข้อมูลยอดแบบ aggregate ไปภายนอกได้หรือไม่
**Q10** หน้าใหม่ใช้ธีมสีม่วงเดิมของ ACE ใช่ไหม (บันทึกเดิม: ให้คงสีเดิม)
**Q11** รหัสพนักงาน (Employee ID) อยู่ชีต/คอลัมน์ไหน — ใช้เป็น Unique ID หลัก

---

## 5. แผน Development Phases (Smart KPI = P0)

| Phase | ขอบเขตที่เสนอสำหรับ ACE | ไฟล์ใหม่ | Exit Gate |
|---|---|---|---|
| 0 | รายงานนี้ | — | เจ้าของตอบ Q1–Q11 + อนุมัติรายการข้อ 6 |
| 1 | `HUB_Config` flags, `HUB_People` (Unique ID ↔ ชื่อ/TikTok/ทีม), Calc Version registry, **Smart KPI Engine**: Expected-to-Date, Daily Required, Forecast (linear+run-rate, provisional flag), Risk, Productivity, Contribution, Trend พร้อม Calculation Trace; Dashboard V2 (อ่านอย่างเดียวจากชีตรายเดือน); Import Job (preview/dedupe) | `HubCore.gs`, `HubKpi.gs`, `HubImport.gs`, `hub-block.html` | Parity test: ยอดรวมรายวัน/ทีม/เดือน = Summary เดิม 100%; auth tests |
| 2 | Queue status Draft→Locked ต่อทีม/วัน (เก็บใน `HUB_Queue`), Conflict, Smart Suggestion (deterministic), Queue Confirmation + exception, เชื่อม `Overtime_Logs` | `HubSchedule.gs` | concurrency (LockService) + schedule tests |
| 3 | Workflow engine กลาง, Leave/OT request, Notification prefs + idempotent outbox | `HubWorkflow.gs`, `HubHR.gs` | workflow UAT |
| 4 | Payroll preparation (อ่านโบนัสเดิม ไม่แก้สูตร), payslip PDF เฉพาะเจ้าของ | `HubPayroll.gs` | HR/Finance ยืนยันยอด |
| 5 | PK/Event, Recruitment, Asset/Uniform/Procurement | `HubPk.gs`, `HubAssets.gs`, `HubRecruit.gs` | module UAT |
| 6 | AI Assistant (server-side key, preview ก่อนเขียน), System Health V2 | `HubAi.gs` | security review |

---

## 6. ไฟล์ใหม่ + Minimal Changes ต่อระบบเดิม (ขออนุมัติ)

**ไฟล์ใหม่ (ไม่แตะของเดิม)**: `Hub*.gs` ตามตาราง Phase, block `hub-block.html` วางก่อน `</body>` สุดท้ายของ Index.html (รูปแบบเดียวกับ DayLock/McTools/perf-monitor ที่ live อยู่ — retry รอ `FEAT_PAGES`)

**Minimal diff ต่อไฟล์เดิมที่ขออนุมัติ**

| # | ไฟล์ | การเปลี่ยน | ผลกระทบ |
|---|---|---|---|
| D1 | `Index.html` | แทรก block `<style id="ace-hub">` + `<script id="ace-hub-js">` ก่อน `</body>` สุดท้าย | เพิ่มเมนูกลุ่ม "Operations Hub" เฉพาะเมื่อ flag เปิด; ปิด flag = หน้าเดิมเหมือนเดิมทุกจุด |
| D2 | `AppUpdate.js` + `Index.html` | bump `APP_BUILD_`/`ACE_APP_BUILD`/`ACE_WEB_DEPLOY` + 1 บรรทัด changelog | ตามขั้นตอน deploy ปกติ |
| D3 | `I18nDict.html` + `I18n.js` | เพิ่มคำแปลหน้าใหม่ + bump version | ไม่กระทบคำเดิม |
| D4 | `รหัส.js` | **ไม่มี** ใน Phase 1 | — |

**ชีตใหม่ (สร้างโดย setup แบบ idempotent, ไม่สร้างซ้ำ)**: `HUB_Config`, `HUB_People`, `HUB_Calc_Versions`, `HUB_KPI_Snapshots`, `HUB_Import_Jobs`, `HUB_Import_Rows`, `HUB_Audit` (Phase 1); `HUB_Queue`, `HUB_Queue_Exceptions` (Phase 2)

---

## 7. Data Mapping (Actual → Proposed)

| Entity ใหม่ | แหล่งเดิม (read-only) | คีย์ | หมายเหตุ |
|---|---|---|---|
| Person | `vj mc all` B/C/H/M + `Admin_Users` (MC/OP) | `HUB_People.person_id` (`P-000123`) ↔ alias: ชื่อ, TikTok ID, username | ใช้ Employee ID ถ้ามี (Q11); ชื่อเป็นแค่ alias |
| Team / Room | `Team Data`, `Team_Status`, `Team_Moves`, `Studio_Settings`, `TEAM_ALIASES` | team_key (ชื่อ normalize + alias) | ทีมยุบคงประวัติ |
| Daily metric | ชีตรายเดือน แถว VJ × คอลัมน์วัน | `month|team|vj|day` + unit `DIAMOND` | **ห้ามรวม** แถว Total; Business Date ตัดรอบ 08:00 |
| MC queue | ชีตรายเดือน แถว MC ของทีม × วัน (+ `ACEB_Export_Metadata` col H) | `month|team|day` | Phase 2 เพิ่มสถานะใน `HUB_Queue` โดยไม่แก้เซลล์เดิม |
| KPI target | `KPI_Targets`, `FEAT_GOALS_<month>` | `month|vj` / `month|team` | |
| Revenue THB/USD | `Revenue_Rates`, `Revenue_Config`, `Revenue_Daily_Log` | date | แยกหน่วยเงินจาก Diamond เสมอ |
| Bonus/Commission | `Bonus_Commission_Config`, `Official_Bonus_Reports` | month | **ไม่แก้สูตรเดิม**; Calc Version `legacy-v1` ชี้ฟังก์ชันเดิม |
| OT / Attendance | `Overtime_Logs` (workbook Attendance) | ต้องรู้ header (Q3) | |
| Audit | `System_Logs`, `Edit_History` | — | Hub เขียน `HUB_Audit` แยก + correlation ID |

---

## 8. Dry Run / Migration / Rollback Plan

1. **Backup**: ใช้ nightly backup เดิม + สำเนา spreadsheet ก่อนติดตั้ง (ชื่อ `ACE backup pre-HUB <date>`) และ tag git `pre-hub-v2.1`
2. **Staging**: สร้าง Apps Script deployment ใหม่แยก (Test deployment / `/dev`) ชี้ spreadsheet สำเนา; flag `HUB_ENABLED=false` บน production
3. **Dry run** (`hubSetupDryRun()`): รายงานชีตที่จะสร้าง/มีอยู่แล้ว, จำนวน VJ/MC/ทีมที่ map ได้, รายการชื่อที่ map ไม่ได้/ซ้ำ — **ไม่เขียนอะไรเลย**
4. **Setup จริง** (`hubSetup()`): idempotent สร้างเฉพาะชีต `HUB_*` ที่ยังไม่มี, ใช้ LockService
5. **Backfill People** จาก `vj mc all` พร้อม log ใน `HUB_Import_Jobs`
6. **Parity**: เทียบยอด Hub vs Summary/Dashboard เดิม ทุกทีม × ทุกวันของ 2 เดือนล่าสุด → ต้องตรง 100% ก่อนเปิด
7. **เปิดใช้ทีละโมดูล** ผ่าน `HUB_Config` (`HUB_KPI`, `HUB_DASHBOARD`, `HUB_IMPORT` …) เริ่มจาก SUPER_ADMIN
8. **Rollback**: ปิด flag (หน้าเดิมทำงานต่อทันที) หรือ redeploy version ก่อนหน้า; ชีต `HUB_*` ไม่ถูกลบ, ไม่ restore snapshot ทับข้อมูลใหม่

---

## 9. รายการที่ขออนุมัติ (เฉพาะการเปลี่ยนระบบเดิม/ข้อมูล production)

- [ ] A1 ยืนยันคำตอบ Q1–Q11
- [ ] A2 อนุมัติ D1–D3 (เพิ่ม block ใน Index.html, bump build, เพิ่มคำแปล)
- [ ] A3 อนุมัติให้ `hubSetup()` สร้างชีต `HUB_*` ใน spreadsheet production (หลังผ่าน staging)
- [ ] A4 อนุมัติแผน staging deployment แยก

## 10. หลักฐานการตรวจ

- `node --test tests/dev/system.test.cjs` → pass 9 / fail 0 (2026-12-20)
- ค้นคำ billing/subscription ทั้ง 10 ไฟล์ server → 0
- ตรวจชื่อฟังก์ชันซ้ำข้ามไฟล์ → 0
- ยังไม่ได้ทำ: เปิด Google Sheets จริง, ตรวจ trigger ที่ติดตั้งจริงใน project, UAT — จึง **ไม่อ้างว่า production ready**
