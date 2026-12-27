// node apply.js <published-system folder>: short links from ACE Connect (go.acecn.workers.dev) in place of TinyURL, on top of live v166 or later (made for v175).
// Until an ACE Connect key is saved, a stored TinyURL token goes on working. Writes nothing when any anchor is missing.
const fs = require('fs'), path = require('path');
const dir = process.argv[2], BUILD = '2026-12-27-aceconnect', out = {};
const read = (f) => fs.readFileSync(path.join(dir, f), 'utf8');
// each [old, new] must be there exactly once
const change = (f, edits) => {
  const raw = read(f), crlf = raw.includes('\r\n');
  const next = edits.reduce((s, [a, b]) => {
    const n = s.split(a).length - 1;
    if (n !== 1) throw new Error(f + ': anchor found ' + n + ' times, expected 1: ' + a.slice(0, 90));
    return s.split(a).join(b);
  }, raw.replace(/\r\n/g, '\n'));
  out[f] = crlf ? next.replace(/\n/g, '\r\n') : next;
};
const old = read('AppUpdate.js').match(/APP_BUILD_ = '([^']+)'/)[1], deploy = +read('Index.html').match(/ACE_WEB_DEPLOY = (\d+)/)[1];
if (read('รหัส.js').includes('function aceConnectShorten_(')) throw new Error('already applied');

change('รหัส.js', [
  ['/** Cache one short URL for the login-protected summary view. */\n', `/**
 * Short link from ACE Connect (https://go.acecn.workers.dev/docs). The key needs the scope links.create only.
 * idempotencyKey (optional): the same key and link give the same short link again for 24 hours.
 */
function aceConnectShorten_(key, longUrl, title, idempotencyKey) {
  var headers = { Authorization:'Bearer ' + key, Accept:'application/json' }, response, body = {};
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  try {
    response = UrlFetchApp.fetch('https://go.acecn.workers.dev/api/v1/links', {
      method:'post', contentType:'application/json', muteHttpExceptions:true, timeoutSeconds:10,
      headers:headers, payload:JSON.stringify({ url:longUrl, title:title })
    });
    body = JSON.parse(response.getContentText() || '{}') || {};
  } catch (err) {
    console.warn('ACE Connect: ' + (err.message || err));
    throw new Error('ติดต่อ ACE Connect ไม่ได้ กรุณาลองใหม่อีกครั้ง');
  }
  var shortUrl = String(body.success && body.data && body.data.short_url || '').trim();
  if (/^https:\\/\\/[^\\s"'<>]+$/i.test(shortUrl)) return shortUrl;
  var code = String(body.error && body.error.code || 'HTTP ' + response.getResponseCode());
  console.warn('ACE Connect: ' + code + ' ' + String(body.meta && body.meta.request_id || ''));
  if (code === 'INVALID_API_KEY' || code === 'UNAUTHORIZED') throw new Error('API key ของ ACE Connect ไม่ถูกต้อง หมดอายุ หรือถูกยกเลิก');
  if (code === 'FORBIDDEN') throw new Error('API key ของ ACE Connect ไม่มีสิทธิ์ links.create');
  throw new Error('ACE Connect ย่อลิงก์ไม่สำเร็จ (' + code + ')');
}

/** Make the summary link with this ACE Connect key and keep it for the next messages. */
function aceConnectSummaryLink_(props, key, longUrl) {
  var shortUrl = aceConnectShorten_(key, longUrl, 'ACE LIVE: summary');
  props.setProperty('CHAT_SUMMARY_SHORT_LONG_URL', longUrl);
  props.setProperty('CHAT_SUMMARY_SHORT_URL', shortUrl);
  return shortUrl;
}
function chatSummaryLongUrl_() {
  var base = '';
  try { base = ScriptApp.getService().getUrl() || ''; } catch (ignore) {}
  if (!/^https:\\/\\//i.test(base)) throw new Error('ยังไม่พบ URL ของ Web App ที่ Deploy แล้ว');
  return base.split('?')[0] + '?page=summary';
}

/** Cache one short URL for the login-protected summary view. */
`],
  [`  var props = PropertiesService.getScriptProperties(), base = '';
  try { base = ScriptApp.getService().getUrl() || ''; } catch (ignore) {}
  if (!/^https:\\/\\//i.test(base)) throw new Error('ยังไม่พบ URL ของ Web App ที่ Deploy แล้ว');
  var longUrl = base.split('?')[0] + '?page=summary';
`, `  var props = PropertiesService.getScriptProperties(), longUrl = chatSummaryLongUrl_();
  var connectKey = (props.getProperty('ACE_CONNECT_API_KEY') || '').trim();
`],
  [`  if (savedLong === longUrl && /^https:\\/\\/tinyurl\\.com\\//i.test(savedShort)) return savedShort;
  var token = (props.getProperty('TINYURL_API_TOKEN') || '').trim();
  if (!token) throw new Error('ยังไม่ได้ตั้ง TinyURL API token');
`, `  /* A link kept from TinyURL is replaced once ACE Connect has a key. */
  if (savedLong === longUrl && /^https:\\/\\//i.test(savedShort) && /^https:\\/\\/tinyurl\\.com\\//i.test(savedShort) === !connectKey) return savedShort;
  var token = (props.getProperty('TINYURL_API_TOKEN') || '').trim();
  if (connectKey) {
    try { return aceConnectSummaryLink_(props, connectKey, longUrl); } catch (err) { if (!token) throw err; }
  }
  if (!token) throw new Error('ยังไม่ได้ตั้ง API key ของ ACE Connect');
`],
  ['ลิงก์สั้นยังไม่พร้อม กรุณาตรวจ TinyURL API token', 'ลิงก์สั้นยังไม่พร้อม กรุณาตรวจ API key ของ ACE Connect'],
  ["summaryShortLinkConfigured: !!(properties.getProperty('TINYURL_API_TOKEN') || '').trim(),",
   "summaryShortLinkConfigured: !!(properties.getProperty('ACE_CONNECT_API_KEY') || '').trim(),\n      summaryShortLinkOld: !!(properties.getProperty('TINYURL_API_TOKEN') || '').trim(),"],
  ['เลือกได้อย่างใดอย่างหนึ่งระหว่างลบ TinyURL API token หรือกรอกค่าใหม่', 'เลือกได้อย่างใดอย่างหนึ่งระหว่างลบ API key ของ ACE Connect หรือกรอกค่าใหม่'],
  [`    if (payload.clearShortUrlToken) properties.deleteProperty('TINYURL_API_TOKEN');
    else if (shortUrlToken) {
      if (/\\s/.test(shortUrlToken)) return { success:false, message:'TinyURL API token ไม่ถูกต้อง' };
      properties.setProperty('TINYURL_API_TOKEN', shortUrlToken);
    }
    if (payload.useLine && !payload.clearLine && !properties.getProperty('TINYURL_API_TOKEN'))
      return { success:false, message:'เพิ่ม TinyURL API token เพื่อแนบลิงก์หน้าสรุปแบบย่อก่อนเปิด LINE' };
`, `    if (payload.clearShortUrlToken) {
      properties.deleteProperty('ACE_CONNECT_API_KEY');
      properties.deleteProperty('TINYURL_API_TOKEN');
    } else if (shortUrlToken) {
      if (!/^ace_[\\x21-\\x7e]+$/.test(shortUrlToken)) return { success:false, message:'API key ของ ACE Connect ต้องขึ้นต้นด้วย ace_' };
      /* Making the summary link with the new key proves that it works; a key that fails is not saved. */
      aceConnectSummaryLink_(properties, shortUrlToken, chatSummaryLongUrl_());
      properties.setProperty('ACE_CONNECT_API_KEY', shortUrlToken);
    }
    if (payload.useLine && !payload.clearLine && !properties.getProperty('ACE_CONNECT_API_KEY') && !properties.getProperty('TINYURL_API_TOKEN'))
      return { success:false, message:'เพิ่ม API key ของ ACE Connect เพื่อแนบลิงก์หน้าสรุปแบบย่อก่อนเปิด LINE' };
`]
]);

change('Features.js', [
  ['x.account === record.account) same = k;', 'x.account === record.account) { same = k; record.short = x.short; }'],
  ['/** Override: create an actual TinyURL for an opaque, login-protected page token. */', '/** Short link (ACE Connect, or TinyURL until it has a key) for an opaque, login-protected page token. */'],
  ["    var needsTinyUrl = !apiToken;;\n", "    var connectKey = String(props.getProperty('ACE_CONNECT_API_KEY') || '').trim();\n    var needsTinyUrl = !apiToken;\n"],
  ["    var opaqueUrl = base.split('?')[0] + '?s=' + token, response, body = {}; if (needsTinyUrl)",
   `    var opaqueUrl = base.split('?')[0] + '?s=' + token, response, body = {};
    if (connectKey) {
      /* Copying the same page again gives the short link that was made the first time. */
      if (record.short && record.short.to === opaqueUrl) return { success:true, shortUrl:record.short.url, expiresInDays:365 };
      try {
        record.short = { to:opaqueUrl, url:aceConnectShorten_(connectKey, opaqueUrl, 'ACE LIVE: ' + page, 'ace-live-' + token) };
        props.setProperty(SHARE_LINK_PREFIX_ + token, JSON.stringify(record));
        return { success:true, shortUrl:record.short.url, expiresInDays:365 };
      } catch (e) { console.warn('Share link: ' + (e.message || e)); }
    }
    if (needsTinyUrl)`]
]);

change('Index.html', [
  ['>TinyURL API token สำหรับลิงก์หน้าสรุป<input', '>API key ของ ACE Connect สำหรับย่อลิงก์<input'],
  ['placeholder="วาง TinyURL API token หรือเว้นว่างเพื่อใช้ค่าเดิม"', 'placeholder="วาง API key ที่ขึ้นต้นด้วย ace_ หรือเว้นว่างเพื่อใช้ค่าเดิม"'],
  ['                ยังไม่ได้ตรวจสอบ TinyURL token\n              </p>', '                ยังไม่ได้ตรวจสอบ API key\n              </p>\n              <p class="mt-1 text-[10px] text-slate-500">\n                สร้าง key ได้ที่ <a href="https://go.acecn.workers.dev" target="_blank" rel="noopener" class="underline">ACE Connect</a> เลือกสิทธิ์ links.create อย่างเดียว ใช้กับลิงก์แชร์หน้าและลิงก์หน้าสรุปใน LINE\n              </p>'],
  ['ลบ TinyURL API token ที่บันทึกไว้', 'ลบ API key ย่อลิงก์ที่บันทึกไว้ (รวม token TinyURL เดิม)'],
  ['res.summaryShortLinkConfigured?"มี TinyURL token บันทึกอยู่แล้ว · กรอกใหม่เมื่อต้องการเปลี่ยน":"ยังไม่มี TinyURL token บันทึก"',
   'res.summaryShortLinkConfigured?"เชื่อม ACE Connect แล้ว · กรอกใหม่เมื่อต้องการเปลี่ยน":res.summaryShortLinkOld?"ยังใช้ TinyURL เดิมอยู่ · วาง API key เพื่อเปลี่ยนไปใช้ ACE Connect":"ยังไม่มี API key บันทึก"'],
  ["ACE_APP_BUILD = '" + old + "'", "ACE_APP_BUILD = '" + BUILD + "'"],
  ['ACE_WEB_DEPLOY = ' + deploy, 'ACE_WEB_DEPLOY = ' + (deploy + 1)]
]);
change('AppUpdate.js', [
  ["APP_BUILD_ = '" + old + "'", "APP_BUILD_ = '" + BUILD + "'"],
  ['var APP_CHANGELOG_ = [\n', "var APP_CHANGELOG_ = [\n  { build: '" + BUILD + "', date: '2026-12-27', items: ['ลิงก์แชร์หน้าและลิงก์หน้าสรุปใน LINE ย่อด้วย ACE Connect'] },\n"]
]);
for (const f in out) fs.writeFileSync(path.join(dir, f), out[f]);
console.log('old build ' + old + ', new deploy number ' + (deploy + 1) + '; changed: ' + Object.keys(out).join(', '));
