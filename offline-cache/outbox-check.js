      /** Scores typed on an older copy: compare the cells with the server first, and ask when someone else changed them. */
      function obCheck(item) {
        var norm = function (v) { return String(v == null ? '' : v).replace(/,/g, '').trim().toUpperCase(); };
        var L = ($('appLanguageSelect') || {}).value, p = item.p;
        var done = function (fn) { OB.sending = false; var cur = obList(); cur.forEach(function (x) { if (x.id === item.id) fn(x); }); obSet(cur); };
        realRun({ status: false }).withSuccessHandler(function (now) {
          if (!now || !now.success) return done(function (x) { x.err = (now && (now.error || now.message)) || 'ระบบไม่รับยอดนี้'; });
          var mine = {}; (p.vjs || []).forEach(function (v) { mine[v.row] = v.value; });
          var names = (now.vjs || []).filter(function (v) { return v.row in item.base && norm(v.value) !== norm(item.base[v.row]) && norm(v.value) !== norm(mine[v.row]); }).map(function (v) { return v.vjName + ' = ' + (v.value === '' || v.value == null ? '-' : v.value); });
          if (names.length) {
            var msg = (L === 'en' ? 'Someone else changed these scores while you were offline: {n}. "Send again" replaces them with yours.' : L === 'zh' ? '离线期间有人修改了这些数据：{n}。点"ส่งอีกครั้ง"将以您的数据覆盖。' : 'มีคนแก้ยอดนี้ในระบบระหว่างที่ออฟไลน์: {n} ถ้ากด "ส่งอีกครั้ง" จะใช้ยอดในเครื่องนี้แทน').replace('{n}', names.slice(0, 5).join(', ') + (names.length > 5 ? ' +' + (names.length - 5) : ''));
            done(function (x) { x.err = msg; });
            return toast(msg, 'warning');
          }
          done(function (x) { delete x.base; }); setTimeout(flush, 50);
        }).withFailureHandler(function (err) {
          done(function (x) { if (!netErr(err)) x.err = String((err && err.message) || err); });
        }).getDailyEntryVJs(p.teamName, p.date, p.targetSheetName);
      }
