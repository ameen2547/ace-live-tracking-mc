#!/usr/bin/env python3
"""Apply 'one LINE OA for every alert' onto a clasp-pulled published-system folder.
Usage: python apply-line-hub.py <folder> <new_build_string>
Aborts without writing anything if any anchor is missing."""
import sys, os, re, io
D, BUILD = sys.argv[1], sys.argv[2]
HERE = os.path.dirname(os.path.abspath(__file__))
files = {}
def rd(n):
    if n not in files:
        p = os.path.join(D, n)
        files[n] = io.open(p, encoding='utf-8', newline='').read().replace('\r\n', '\n')
    return files[n]
def sub(n, a, b, cnt=1):
    s = rd(n); c = s.count(a)
    if c != cnt: sys.exit('ANCHOR %s x%d (want %d): %r' % (n, c, cnt, a[:80]))
    files[n] = s.replace(a, b)
F = 'Features.js'
sub(F, "function featSendLine_(text) {", "function featSendLine_(text, kind) {")
sub(F, """  if (!token || !to.length) return { sent: 0, skipped: 'ยังไม่ได้ตั้งค่า LINE' };
  var sent = 0,""", """  var personal = 0;
  if (kind && typeof loaRoute_ === 'function') {
    try {
      var rt = loaRoute_(kind, text);
      personal = rt.personal || 0;
      if (!rt.group) return { sent: 0, personal: personal, skipped: 'ไม่ได้ส่งเข้ากลุ่ม (ตั้งค่าเส้นทาง LINE)' };
    } catch (e) { console.warn('LINE route: ' + e); }
  }
  if (!token || !to.length) return { sent: 0, personal: personal, skipped: 'ยังไม่ได้ตั้งค่า LINE' };
  var sent = 0,""")
sub(F, "  return { sent: sent, errors: errors };\n}\n\nfunction featSendEmail_", "  return { sent: sent, personal: personal, errors: errors };\n}\n\nfunction featSendEmail_")
sub(F, "if (s.reminderLine) result.line = featSendLine_(text);", "if (s.reminderLine) result.line = featSendLine_(text, 'reminder');")
sub(F, "function featDeliverSummary_(report, subject) {", "function featDeliverSummary_(report, subject, kind) {")
sub(F, "if (s.summaryLine) result.line = featSendLine_(report.text);", "if (s.summaryLine) result.line = featSendLine_(report.text, kind || 'summary');")
sub(F, "featDeliverSummary_(r, '[ACE LIVE] สรุปยอดวันที่ ' + r.period)", "featDeliverSummary_(r, '[ACE LIVE] สรุปยอดวันที่ ' + r.period, 'dailySummary')")
sub(F, "featDeliverSummary_(r, '[ACE LIVE] สรุปยอดรายสัปดาห์ ' + r.period)", "featDeliverSummary_(r, '[ACE LIVE] สรุปยอดรายสัปดาห์ ' + r.period, 'weeklySummary')")
sub(F, "' (' + username + ') รอ SUPER_ADMIN อนุมัติ');", "' (' + username + ') รอ SUPER_ADMIN อนุมัติ', 'signup');")
sub('OpsExec.js', "lineResult = featSendLine_(text.slice(0, 40).join('\\n'));", "lineResult = featSendLine_(text.slice(0, 40).join('\\n'), 'opsReturn');")
sub('OpsExec.js', "if (s.summaryLine) result.line = featSendLine_(r.text);", "if (s.summaryLine) result.line = featSendLine_(r.text, 'opsWeekly');")
sub('QuickTools.js', "  featSendLine_(text);\n", "  featSendLine_(text, 'health');\n")
S = 'script.js'
sub(S, "    var r = featSendLine_(text);\n    groupSent", "    var r = featSendLine_(text, 'mcReminder');\n    groupSent")
sub(S, "(req.reason ? '\\nเหตุผล: ' + String(req.reason).substring(0, 200) : ''));", "(req.reason ? '\\nเหตุผล: ' + String(req.reason).substring(0, 200) : ''), 'swapRequest');")
sub(S, "(note ? '\\nหมายเหตุ: ' + String(note).substring(0, 200) : ''));", "(note ? '\\nหมายเหตุ: ' + String(note).substring(0, 200) : ''), 'swapResult');")
# LineOA: take the reference file's prefs/command edits + appended routes section
L = 'LineOA.js'
ref = io.open(os.path.join(HERE, 'LineOA.js'), encoding='utf-8').read()
sub(L, """  return { mute: !!p.mute };""", """  return { mute: !!p.mute, off: Array.isArray(p.off) ? p.off.slice(0, 30) : [] };""")
sub(L, """    all[username] = { mute: !!(prefs && prefs.mute) };""", """    var old = all[username] || {};
    all[username] = {
      mute: prefs && prefs.mute !== undefined ? !!prefs.mute : !!old.mute,
      off: prefs && Array.isArray(prefs.off)
        ? prefs.off.filter(function (k) { return LOA_KINDS_[k]; })
        : (Array.isArray(old.off) ? old.off : [])
    };""")
sub(L, """  loaLog_(username, prefs && prefs.mute ? 'mute LINE' : 'unmute LINE');""", """  loaLog_(username, 'LINE prefs ' + JSON.stringify(loaPrefs_(username)));""")
a = "  var m = text.match(/^(ปิด|เปิด)แจ้งเตือน$/)"
i = ref.index("  if (/^(?:ยังไม่กรอก"); j = ref.index(a, i)
sub(L, a, ref[i:j] + a)
k = ref.index('// =====================================================================\n// LINE notification routes')
files[L] = rd(L).rstrip('\n') + '\n\n' + ref[k:]
# Index: block before last </body>, bump build strings + deploy counter
I = 'Index.html'
blk = io.open(os.path.join(HERE, 'line-routes-block.html'), encoding='utf-8').read()
s = rd(I)
if 'ace-line-routes-js' in s: sys.exit('block already present')
p = s.rfind('</body>'); s = s[:p] + blk + s[p:]
m = re.search(r"ACE_APP_BUILD = '([^']+)'", s); old = m.group(1)
s = s.replace("ACE_APP_BUILD = '%s'" % old, "ACE_APP_BUILD = '%s'" % BUILD)
m2 = re.search(r"ACE_WEB_DEPLOY = (\d+)", s); dep = int(m2.group(1)) + 1
s = s.replace(m2.group(0), "ACE_WEB_DEPLOY = %d" % dep, 1)
files[I] = s
A = 'AppUpdate.js'
sub(A, "APP_BUILD_ = '%s'" % old, "APP_BUILD_ = '%s'" % BUILD)
for n, t in files.items():
    io.open(os.path.join(D, n), 'w', encoding='utf-8', newline='\n').write(t)
print('OK build %s -> %s, ACE_WEB_DEPLOY %d, files: %s' % (old, BUILD, dep, ', '.join(sorted(files))))
