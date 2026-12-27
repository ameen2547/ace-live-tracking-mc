# ย่อลิงก์ด้วย ACE Connect แทน TinyURL

`node apply.js <โฟลเดอร์ published-system>` ใส่บนโค้ดที่ใช้งานจริง (ทำสำหรับ v175) ถ้าโค้ดจริงไม่ตรงกับที่คาด จะไม่เขียนไฟล์ใดเลย

- ใช้กับลิงก์แชร์หน้า และลิงก์หน้าสรุปในข้อความ LINE
- API: `POST https://go.acecn.workers.dev/api/v1/links` ส่งเฉพาะลิงก์ของแอป (`?s=<รหัส>` หรือ `?page=summary`) กับชื่อหน้า
- SUPER_ADMIN วาง API key (สิทธิ์ `links.create`) ในหน้าตั้งค่าแจ้งเตือนแชท ระบบลองย่อลิงก์จริงก่อนบันทึก และเก็บไว้ใน Script Property `ACE_CONNECT_API_KEY`
- ยังไม่มี key: ใช้ TinyURL เดิมต่อ ถ้า ACE Connect ล่ม: ใช้ TinyURL ถ้ายังมี token ไม่เช่นนั้นลิงก์แชร์ใช้ลิงก์เต็มของแอป

ทดสอบ: `ACE_SYS=<โฟลเดอร์ที่ใส่แล้ว> SRV=test-server.js node server.test.js`

## ทุกปุ่มคัดลอกลิงก์

`node copy-links.js <โฟลเดอร์ published-system>` ใส่ต่อจาก `apply.js`

- ลิงก์แอปและลิงก์สมัครสมาชิก (`?join=`) ย่ออัตโนมัติเมื่อกดคัดลอก ย่อครั้งเดียวแล้วใช้ลิงก์เดิม ถ้าย่อไม่ได้จะคัดลอกลิงก์เต็ม
- ลิงก์สั้นไม่มี `?account=` ต่อท้ายแล้ว
- QR และ Webhook ของ LINE ยังใช้ลิงก์เต็ม

ทดสอบ: `ACE_SYS=<โฟลเดอร์> SRV=test-server.js LIB=<dev-harness/real-server/lib.js> node copy-links.test.js`

## ลองซ้ำและบอกสาเหตุ

`node retry.js <โฟลเดอร์ published-system>` ใส่ต่อจาก `apply.js` ถ้า ACE Connect ไม่ตอบ ระบบลองอีก 1 ครั้ง และข้อความแจ้งเตือนบอกสาเหตุ (ไม่แสดง key) ทดสอบด้วย `retry.test.js`
