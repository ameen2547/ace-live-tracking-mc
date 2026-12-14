"""Usage: python3 code-patch.py Code.gs  -> adds the two TeamMove hooks (idempotent)."""
import sys
p = sys.argv[1]; s = open(p, encoding='utf-8').read()
if 'teamMoveHidden_' in s:
    print('already patched'); sys.exit(0)
a1 = "        var val = fullData[i][dateColIndex - 1];\n        var profile = profilesMap"
h1 = ("        // TeamMove.gs: VJ moved mid-month uses the old team's row before the move day only.\n"
      "        if (typeof teamMoveHidden_ === 'function' && teamMoveHidden_(sheet.getName(), rowTeam, vjName, selectedDay)) continue;\n")
a2 = "    if (sheet.getMaxColumns() < dateColIndex) {"
h2 = ("    if (typeof teamMoveHidden_ === 'function')\n"
      "      vjs.forEach(function (item) {\n"
      "        var r = Number(item.row);\n"
      "        if (teamMoveHidden_(sheet.getName(), effectiveTeamByRow[r] || '', (currentData[r - 1][currentCols.vjCol] || '').toString().trim(), selectedDay))\n"
      "          throw new Error('VJ ' + item.vjName + ' ย้ายทีมแล้วในวันที่เลือก กรุณาโหลดรายชื่อใหม่');\n"
      "      });\n")
assert s.count(a1) == 1 and s.count(a2) == 1, (s.count(a1), s.count(a2))
s = s.replace(a1, h1 + a1).replace(a2, h2 + a2)
open(p, 'w', encoding='utf-8').write(s); print('patched')
