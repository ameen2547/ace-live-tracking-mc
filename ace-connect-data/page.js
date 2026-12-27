/* ---------- each VJ's daily diamonds to ACE Connect (AceConnectData.js) ---------- */
function acdLoad() {
  var box = document.getElementById('acdBox');
  if (!box) {
    box = document.createElement('section');
    box.id = 'acdBox';
    box.className = 'feat-card space-y-3';
    var save = document.getElementById('featAutoSave').parentNode;
    save.parentNode.insertBefore(box, save);
  }
  featLoading('acdBox');
  featCall('getAceConnectData', [], acdRender, function (m) { featError('acdBox', m); });
}
function acdRender(s) {
  document.getElementById('acdBox').innerHTML = '<h3 class="feat-section-title">🔗 ส่งยอดรายวันไป ACE Connect</h3>' +
    '<p class="feat-sub">ส่งชื่อ VJ ทีม และ Diamond ของแต่ละวันทุกชั่วโมง เฉพาะแอดมินของ ACE Connect ที่เปิดดูได้</p>' +
    (s.ready ? '' : '<div class="feat-note warn">ยังไม่ได้ใส่ API key ของ ACE Connect (หน้า ตั้งค่าแจ้งเตือน หรือ Script Property ACE_CONNECT_API_KEY)</div>') +
    (s.at || s.on ? '<div class="feat-note ' + (s.ok ? 'ok' : 'warn') + '">' + (s.on ? 'เปิดอยู่' : 'ปิดอยู่') + (s.at ? ' · ครั้งล่าสุด ' + featEsc(s.at) + ': ' + featEsc(s.text) : '') + '</div>' : '') +
    '<div class="feat-row">' + (s.on
      ? '<button type="button" class="feat-btn small" onclick="acdSet(\'send\', this)">ส่งตอนนี้</button><button type="button" class="feat-btn small" onclick="acdSet(\'off\', this)">ปิดการส่งข้อมูล</button>'
      : s.ready ? '<button type="button" class="feat-btn small" onclick="acdSet(\'on\', this)">เปิดการส่งข้อมูล</button>' : '') + '</div>';
}
function acdSet(action, button) {
  if (action === 'on' && !confirm('เปิดส่งยอดรายวันของ VJ แต่ละคนไป ACE Connect ใช่หรือไม่?')) return;
  featCall('setAceConnectData', [action], function (s) { acdRender(s); showToast(s.text || 'บันทึกแล้ว', s.ok ? 'success' : 'error'); }, null, button);
}

