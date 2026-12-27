# เข้า ACE LIVE ต่อจาก ACE Content TikTok Management System

`node apply.js <โฟลเดอร์ published-system>` ใส่บนโค้ดที่ใช้งานจริง (ทำสำหรับ v174) ถ้าโค้ดจริงไม่ตรงกับที่คาด จะไม่เขียนไฟล์ใดเลย

- รับตั๋ว `?sso=` จากระบบ TikTok ด้วย `ACE_SSO_SECRET` ตัวเดียวกับ ACE WORK กติกาเดียวกับ `docs/work-sso.md`
- ครั้งแรกแต่ละคนเข้าด้วยบัญชี ACE LIVE ของตัวเอง 1 ครั้งแล้วยืนยันเชื่อมบัญชี (ชีต `SSO_Links`, `T:<username>`)
- `SUPER_ADMIN` เปิดได้จาก `SUPER_ADMIN` ของระบบ TikTok เท่านั้น บัญชีที่เปิด 2FA ยังต้องกรอกรหัส
- บนคอมพิวเตอร์ หน้ากั้นส่งต่อให้แอป (1.4.0 ขึ้นไป) ด้วยรหัสสั้นใช้ครั้งเดียว ไม่ต้องอัปเดตแอป ใช้ได้กับการเปิดจาก ACE WORK ด้วย

ทดสอบ: `ACE_SYS=<โฟลเดอร์ที่ใส่แล้ว> TIKTOK_SRC=<รีโป tiktok-user-management> node --test tiktok-sso/server.test.js`
