# ย่อลิงก์ด้วย ACE Connect แทน TinyURL

`node apply.js <โฟลเดอร์ published-system>` ใส่บนโค้ดที่ใช้งานจริง (ทำสำหรับ v175) ถ้าโค้ดจริงไม่ตรงกับที่คาด จะไม่เขียนไฟล์ใดเลย

- ใช้กับลิงก์แชร์หน้า และลิงก์หน้าสรุปในข้อความ LINE
- API: `POST https://go.acecn.workers.dev/api/v1/links` ส่งเฉพาะลิงก์ของแอป (`?s=<รหัส>` หรือ `?page=summary`) กับชื่อหน้า
- SUPER_ADMIN วาง API key (สิทธิ์ `links.create`) ในหน้าตั้งค่าแจ้งเตือนแชท ระบบลองย่อลิงก์จริงก่อนบันทึก และเก็บไว้ใน Script Property `ACE_CONNECT_API_KEY`
- ยังไม่มี key: ใช้ TinyURL เดิมต่อ ถ้า ACE Connect ล่ม: ใช้ TinyURL ถ้ายังมี token ไม่เช่นนั้นลิงก์แชร์ใช้ลิงก์เต็มของแอป

ทดสอบ: `ACE_SYS=<โฟลเดอร์ที่ใส่แล้ว> SRV=<dev-harness/real-server/server.js ที่อ่าน ACE_SYS> node server.test.js`
