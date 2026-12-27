
// tiktok open

/**
 * The other direction of the shared sign-in: the "ส่งข้อมูล USER" menu opens TikTok User Management as this person.
 * The page gets a ticket (one use, two minutes, no password) signed with ACE_SSO_SECRET; the other system links it to
 * an account of its own the first time. Only people who see that menu get a ticket.
 */
function getTikTokTicket(sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'ADMIN'), secret = aceSsoSecret_();
    if (user.customRolePages && user.customRolePages.indexOf('sendUser') < 0) throw new Error('Role นี้ไม่มีสิทธิ์ใช้งานโมดูลนี้');
    if (secret.length < 32) return { success: false, message: 'ยังไม่ได้ตั้งรหัสเชื่อม (ACE_SSO_SECRET)' };
    var body = Utilities.base64EncodeWebSafe(JSON.stringify({
      v: 1, iss: ACE_SSO_SELF_, aud: 'tiktok', sub: 'L:' + String(user.username).trim().toLowerCase(), name: String(user.name || user.username).slice(0, 100),
      adm: user.role === 'SUPER_ADMIN' ? 1 : 0, // SUPER_ADMIN accounts there open only for a SUPER_ADMIN here
      exp: Date.now() + 2 * 60 * 1000, jti: Utilities.getUuid().replace(/-/g, '')
    }), Utilities.Charset.UTF_8).replace(/=+$/, '');
    logSystemData_('OPEN_TIKTOK', user.name, 'System', 'เปิด TikTok User Management จากระบบนี้', 'SUCCESS');
    return { success: true, ticket: body + '.' + aceSsoBase64_(Utilities.computeHmacSha256Signature(body, secret, Utilities.Charset.UTF_8)) };
  });
}
