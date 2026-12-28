// ACE_SRC=<patched Index.html> H=<dev-harness real-server copy> OUT=<folder for pictures> node page.test.js : the page against the real server files, with a pretend Google
const path = require('path'), H = path.resolve(process.env.H), O = process.env.OUT, { open, chromium, mock } = require(H + '/lib'), { setup } = require(H + '/server'), vm = require('vm');
let bad = 0; const ok = (n, c, d) => { if (!c) bad++; console.log(c ? 'PASS' : 'FAIL', n, c ? '' : JSON.stringify(d)); };
const D = 'https://drive.google.com/drive/folders/', P = 'https://photos.app.goo.gl/';
const sub = [['subNewYear01', '2026-12-24 ปาร์ตี้ปีใหม่ ACE'], ['subStudio001', '2026-12-10 วันถ่ายสตูดิโอใหม่'], ['subAward0001', '2026-11-28 มอบรางวัล VJ ประจำเดือน'], ['subMeeting01', '2026-10-15 ประชุมทีม OP'], ['subHallo0001', '2025-10-31 Halloween Live']];
const data = { folders: { mainFolder01: { title: 'กิจกรรม 2026', folders: sub }, mcFolder0001: { title: 'MC', photos: 48 } }, albums: { [P + 'trip']: { id: 'TRIP', title: 'ทริปบริษัท พัทยา', photos: 635 } } };
sub.forEach((s, i) => { data.folders[s[0]] = { title: s[1], photos: [130, 64, 41, 23, 88][i] }; });
const s = setup(), calls = require('./fake-google')(s.c, data), boss = s.login('boss'), mint = s.login('mint');
[{ urls: D + 'mainFolder01', split: true, category: 'กิจกรรม' }, { urls: P + 'trip', date: '2026-08-20', category: 'ทริป' }, { urls: D + 'mcFolder0001', title: 'โปรไฟล์ทีม MC', date: '2026-07-01', category: 'ทีมงาน' }].forEach((x) => { const r = s.c.savePhotoAlbum(x, boss); if (!r.success) throw new Error(r.message); });
const w = { window: {}, sessionStorage: {} }; w.window.window = w.window; vm.createContext(w); vm.runInContext('(' + mock + ')()', w);
const R = w.window.__R; Object.keys(R).forEach((n) => { s.c[n] = (...a) => R[n](...a); });
s.c.ScriptApp = { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) };
let delay = 60; const seen = [];
const gas = async (n, a) => { if (/Photo/.test(n)) { seen.push([n, a.replace(/[\w-]{40,}/g, '')]); await new Promise((r) => setTimeout(r, delay)); s.c.pgFolders_ = {}; } try { return JSON.stringify({ v: s.c[n](...JSON.parse(a)) }); } catch (e) { return JSON.stringify({ e: e.message }); } };
const names = Object.keys(s.c).filter((n) => typeof s.c[n] === 'function' && !n.endsWith('_'));
// Drawn scenes in place of photos: sky, light, hills.
const scene = (u) => { const h = [...u.replace(/=w.*/, '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), hue = [262, 285, 318, 214, 24, 338][h % 6], x = 20 + (h >> 4) % 120, y = 28 + (h >> 9) % 40;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480" viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="hsl(${hue},62%,30%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},80%,72%)"/></linearGradient></defs><rect width="160" height="120" fill="url(#g)"/><circle cx="${x}" cy="${y}" r="${9 + h % 8}" fill="#fff" opacity=".85"/><path d="M0 ${84 - h % 14}Q40 ${56 + h % 20} 82 84T160 ${70 + h % 16}V120H0z" fill="hsl(${hue},45%,28%)" opacity=".75"/><path d="M0 100Q50 ${78 + h % 12} 100 98T160 92V120H0z" fill="hsl(${hue},50%,17%)"/></svg>`; };
(async () => {
  const b = await chromium.launch(), images = async (p) => { p.now = 0; p.top = 0; p.asked = []; p.slow = 90; const f = async (r) => { p.asked.push(r.request().url()); p.top = Math.max(p.top, ++p.now); await new Promise((q) => setTimeout(q, p.slow)); p.now--; await r.fulfill({ contentType: 'image/svg+xml', body: scene(r.request().url()) }).catch(() => {}); }; await p.route(zip, (r) => r.fulfill({ contentType: 'text/javascript', body: PAGE_JS })); await p.route(/lh3\.googleusercontent\.com/, f); };
  const zip = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js', PAGE_JS = require('fs').readFileSync(process.env.JSZIP, 'utf8');
  const calm = (p) => p.evaluate(() => document.querySelectorAll('.fixed.inset-0').forEach((m) => /tatus|pendingAlert/.test(m.id) && m.classList.add('hidden')) || [...document.querySelectorAll('button')].filter((x) => x.offsetWidth && x.textContent.trim() === 'ข้าม').forEach((x) => x.click()));
  for (const [tag, o] of [['pc', { desktop: true, w: 1440, h: 900 }], ['phone', { w: 390, h: 844 }]].filter((x) => !process.env.ONLY || x[0] === process.env.ONLY)) {
    seen.length = 0; delay = 60;
    const p = await open(b, { ...o, dpr: 2, gas, names, token: boss }); await images(p);
    await p.waitForTimeout(1500); await calm(p); ok(tag + ' nothing asked before the page is opened', !seen.length && await p.evaluate(() => !document.querySelector('#pagePhotoGallery img')), seen);
    delay = 900; await p.evaluate(() => switchNavPage('photoGallery')); await calm(p); await p.waitForTimeout(400); await p.screenshot({ path: `${O}/${tag}-0-loading.png` });
    delay = 60; await p.waitForSelector('.apg-card[data-id] img.in', { timeout: 15000 }); await p.waitForTimeout(2500); await calm(p);
    let r = await p.evaluate(() => ({ cards: document.querySelectorAll('.apg-card[data-id]').length, slides: document.querySelectorAll('.apg-slide').length, wide: document.documentElement.scrollWidth - innerWidth, hero: [...document.querySelectorAll('.apg-slide img')].filter((x) => x.src).length, nav: !document.getElementById('navBtnPhotoGallery').classList.contains('hidden'), text: document.querySelector('.apg-info').innerText, small: [...document.querySelectorAll('#pagePhotoGallery button,#pagePhotoGallery input,#pagePhotoGallery select')].filter((x) => x.offsetWidth && x.offsetHeight < 40).map((x) => x.className) }));
    ok(tag + ' albums and slides', r.cards === 7 && r.slides >= 4 && r.wide <= 0 && r.nav && r.hero < r.slides && /0 · 130/.test(r.text) && !r.small.length, r);
    ok(tag + ' no pictures of an album before it is opened', !seen.some((x) => x[0] === 'getPhotoPart'), seen);
    await p.screenshot({ path: `${O}/${tag}-1-albums.png` });
    // slideshow
    r = await p.evaluate(async () => { const t = document.querySelector('.apg-track'), a = []; for (let i = 0; i < 2; i++) { await new Promise((q) => setTimeout(q, 5600)); a.push(Math.round(t.scrollLeft / t.clientWidth)); } document.querySelector('.apg-hold').click(); const x = t.scrollLeft; await new Promise((q) => setTimeout(q, 5600)); return [a, x === t.scrollLeft]; });
    ok(tag + ' slides move by themselves and stop', r[0][0] !== r[0][1] && r[0][1] > 0 && r[1], r);
    // filters
    r = await p.evaluate(async () => { const n = () => document.querySelectorAll('.apg-card[data-id]').length, q = apgQ, out = []; document.querySelector('[data-a=tab][data-id=albums]').click(); q.value = 'พัทยา'; q.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((z) => setTimeout(z, 300)); out.push(n()); q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((z) => setTimeout(z, 300)); apgYear.value = '2025'; apgYear.dispatchEvent(new Event('change', { bubbles: true })); out.push(n()); apgYear.value = ''; apgYear.dispatchEvent(new Event('change', { bubbles: true })); apgCat.value = 'ทริป'; apgCat.dispatchEvent(new Event('change', { bubbles: true })); out.push(n(), apgYear.options[1].text, apgMonth.options.length); apgCat.value = ''; apgCat.dispatchEvent(new Event('change', { bubbles: true })); return out; });
    ok(tag + ' search, year, month, category', r.join() === '1,1,1,2569,6', r);
    // a big album, part by part
    p.asked.length = 0; p.top = 0; p.slow = 250; delay = 700; seen.length = 0;
    await p.evaluate(() => [...document.querySelectorAll('.apg-card')].find((c) => /พัทยา/.test(c.innerText)).click()); await p.waitForTimeout(250);
    ok(tag + ' grey tiles while loading', await p.evaluate(() => document.querySelectorAll('.apg-ghost').length > 5 && scrollY < 5));
    await p.waitForFunction(() => document.querySelectorAll('.apg-tile img.in').length > 5); await p.screenshot({ path: `${O}/${tag}-2-album-loading.png` });
    await p.waitForTimeout(2500); r = [seen.length, p.asked.length, p.top]; ok(tag + ' only the first part and the pictures near the screen', r[0] <= 2 && r[1] < 75 && r[2] <= 6, r);
    await p.screenshot({ path: `${O}/${tag}-3-album.png` });
    // leaving the page stops everything
    p.slow = 60; delay = 60; await p.evaluate(() => { scrollTo(0, 1e6); }); await p.waitForTimeout(120); await p.evaluate(() => switchNavPage('summary')); await p.waitForTimeout(500); const c0 = [seen.length, p.asked.length]; await p.waitForTimeout(1500); ok(tag + ' nothing is loaded while another page is open', seen.length === c0[0] && p.asked.length === c0[1], [c0, seen.length, p.asked.length]);
    await p.evaluate(() => switchNavPage('photoGallery')); await calm(p);
    for (let i = 0; i < 80 && await p.evaluate(() => !document.querySelector('.apg-load').hidden); i++) { await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(200); }
    r = await p.evaluate(() => [document.querySelectorAll('.apg-tile[data-a]').length, document.querySelectorAll('.apg-ghost').length, document.querySelector('#apgTools > span').innerText]);
    ok(tag + ' all 635 pictures after scrolling', r[0] === 635 && r[1] === 0 && /635/.test(r[2]), r);
    // one picture
    await p.evaluate(() => { scrollTo(0, 0); document.querySelector('.apg-tile').click(); }); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(700); await p.screenshot({ path: `${O}/${tag}-4-photo.png` });
    r = await p.evaluate(() => [document.querySelector('#apgBox .bar span').textContent, !!document.querySelector('#apgBox .pic img:not(.s)'), [...document.querySelectorAll('#apgBox .bar button')].map((x) => x.textContent).join()]); await p.keyboard.press('Escape');
    ok(tag + ' picture on the full screen', r[0] === '2 / 635' && r[1] && /^ตั้งเป็นปก,ดาวน์โหลด/.test(r[2]) && await p.evaluate(() => apgBox.hidden), r);
    // cover, choose, download
    await p.evaluate(() => { document.querySelectorAll('.apg-tile')[2].click(); document.querySelector('#apgBox [data-b=cover]').click(); }); await p.waitForTimeout(500);
    r = await p.evaluate(() => [document.querySelector('#apgBox [data-b=cover]').textContent, acePhotoGallery.state.cur.pinned, document.querySelector('#apgSlides img').src]); ok(tag + ' cover chosen', r[0] === 'ยกเลิกปก' && r[1] && /TRIP-2=/.test(r[2]), r); await p.keyboard.press('Escape');
    await p.evaluate(() => { window.__files = []; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) fetch(this.href).then((x) => x.blob()).then((b) => __files.push([this.download, b.size])); else c.call(this); }; navigator.canShare = () => true; navigator.share = (o) => { __files.push(['share', (o.files || []).length]); return Promise.resolve(); };
      document.querySelector('[data-a=pick]').click(); document.querySelectorAll('.apg-tile').forEach((t, i) => i < 6 && t.click()); }); await p.waitForTimeout(200); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(200); await p.screenshot({ path: `${O}/${tag}-3b-choose.png` });
    await p.evaluate(() => document.querySelector('[data-a=getpicked]').click()); await p.waitForTimeout(900); if (await p.evaluate(() => !!document.querySelector('[data-a=keep]'))) { await p.evaluate(() => document.querySelector('[data-a=keep]').click()); await p.waitForTimeout(500); }
    r = await p.evaluate(() => [__files, acePhotoGallery.state.picking, document.querySelector('#apgTools > span').innerText]); ok(tag + ' six chosen pictures saved in one file', r[0].length === 1 && (r[0][0][0] === 'ทริปบริษัท พัทยา.zip' && r[0][0][1] > 600 || r[0][0].join() === 'share,6') && !r[1] && /ดาวน์โหลดแล้ว 6/.test(r[2]), r);
    // public link
    await p.evaluate(() => document.querySelector('[data-a=share]').click()); await p.waitForTimeout(300); await p.evaluate(() => document.querySelector('[data-a=kind][data-id=open]').click()); await p.evaluate(() => document.querySelector('[data-a=public]').click()); await p.waitForTimeout(500); await p.screenshot({ path: `${O}/${tag}-4b-public.png` });
    r = await p.evaluate(() => document.querySelector('.lk').value); ok(tag + ' public link', /\?album=[a-f0-9]{32}$/.test(r), r); const pubToken = r.split('album=')[1];
    { const ctx = await b.newContext({ viewport: { width: o.w, height: o.h } }), v = await ctx.newPage(), errs = []; v.on('pageerror', (e) => errs.push(e.message)); await images(v); await v.exposeFunction('__pub', (...a) => { s.c.pgFolders_ = {}; return JSON.stringify(s.c.getPublicAlbum(...a)); });
      await v.addInitScript(() => { const mk = (f) => ({ withSuccessHandler: (h) => mk(h), withFailureHandler: () => mk(f), getPublicAlbum: (...a) => window.__pub(...a).then((x) => f(JSON.parse(x))) }); window.google = { script: { run: mk() } }; });
      let html = ''; s.c.HtmlService = { createTemplateFromFile: (n) => { const t = { evaluate: () => { html = require('fs').readFileSync(path.join(path.dirname(process.env.ACE_SRC), n + '.html'), 'utf8').replace('<?!= data ?>', () => t.data); const u = { setTitle: () => u, addMetaTag: () => u }; return u; } }; return t; } };
      s.c.doGet({ parameter: { album: pubToken } }); await v.route('https://album.test/', (q) => q.fulfill({ contentType: 'text/html; charset=utf-8', body: html })); await v.goto('https://album.test/'); await v.waitForSelector('#g img.on'); await v.waitForTimeout(400); await v.screenshot({ path: `${O}/${tag}-9-outside.png` });
      for (let i = 0; i < 70 && await v.evaluate(() => !m.hidden); i++) { await v.evaluate(() => scrollTo(0, 1e6)); await v.waitForTimeout(60); }
      r = await v.evaluate(() => { g.children[1].click(); return [g.children.length, document.querySelector('h1').textContent, document.getElementById('v').hidden]; }); ok(tag + ' outside page shows the whole album', r[0] === 635 && r[1] === 'ทริปบริษัท พัทยา' && !r[2] && !errs.length, [r, errs]); await ctx.close(); }
    await p.evaluate(() => document.querySelector('[data-a=private]').click()); await p.waitForTimeout(400); ok(tag + ' public link closed', !s.c.getPublicAlbum(pubToken, 0, '').success); await p.evaluate(() => { const b = document.querySelector('[data-a=unshare]'); if (b) b.click(); });
    // share: same dialog, same call as every page
    await p.evaluate(() => { window.__copied = ''; window.featCopyText = (t) => { window.__copied = t; }; document.querySelector('[data-a=share]').click(); }); await p.waitForTimeout(300); await p.evaluate(() => document.querySelector('[data-a=sharein]').click()); await p.waitForTimeout(500); await p.screenshot({ path: `${O}/${tag}-5-share.png` });
    r = await p.evaluate(() => document.getElementById('aceShareConfirm') ? aceShareConfirm.innerText : ''); ok(tag + ' share dialog names the album', /คลังรูปภาพ: ทริปบริษัท พัทยา/.test(r), r);
    await p.evaluate(() => [...aceShareConfirm.querySelectorAll('button')].pop().click()); await p.waitForTimeout(900);
    r = await p.evaluate(() => [window.__copied, aceSharePageId()]); const token = (r[0].match(/\?s=([a-f0-9]{16})$/) || [])[1], meta = token && s.c.getSharePageLinkMeta(token);
    ok(tag + ' short link of the album', !!meta && meta.page === r[1] && /^photoAlbum[a-z]{20}$/.test(r[1]), [r, meta]); s.link = token;
    // back, all photos, manage, form
    await p.evaluate(() => document.querySelector('[data-a=back]').click()); ok(tag + ' back to the albums', await p.evaluate(() => document.querySelectorAll('.apg-card[data-id]').length === 7 && aceSharePageId() === ''));
    await p.evaluate(() => document.querySelector('[data-a=tab][data-id=all]').click()); await p.waitForTimeout(1500); await p.screenshot({ path: `${O}/${tag}-6-all.png` });
    for (let i = 0; i < 12; i++) { await p.evaluate(() => scrollTo(0, 1e6)); await p.waitForTimeout(250); } r = await p.evaluate(() => document.querySelectorAll('.apg-tile[data-a]').length); ok(tag + ' all photos goes on to the next albums', r > 194, r);
    await p.evaluate(() => { document.querySelector('[data-a=manage]').click(); scrollTo(0, 0); }); await p.waitForTimeout(300); await p.screenshot({ path: `${O}/${tag}-7-manage.png` });
    await p.evaluate(() => { document.querySelector('[data-a=add]:not([data-id])').click(); document.querySelector('.apg-form textarea').value = 'https://drive.google.com/drive/folders/privateFolder1'; document.querySelector('.apg-form .primary').click(); }); await p.waitForTimeout(700); await p.screenshot({ path: `${O}/${tag}-8-add.png` });
    r = await p.evaluate(() => document.querySelector('.apg-form .err').textContent); ok(tag + ' a private link is refused with the reason', /ทุกคนที่มีลิงก์/.test(r), r);
    await p.evaluate(() => { const f = document.querySelector('.apg-form'); f.elements.urls.value = 'https://drive.google.com/drive/folders/mcFolder0001'; f.elements.title.value = '<img src=x onerror=window.__xss=1>'; f.requestSubmit(); }); await p.waitForFunction(() => document.querySelectorAll('.apg-card[data-id]').length === 8);
    r = await p.evaluate(() => [window.__xss || 0, document.documentElement.scrollWidth - innerWidth]); ok(tag + ' album added, name shown as text', !r[0] && r[1] <= 0, r);
    p.on('dialog', (d) => d.accept()); await p.evaluate(() => { document.querySelector('[data-a=manage]').click(); document.querySelectorAll('.apg-src [data-a=edit]')[3].click(); }); await p.evaluate(() => { window.confirm = () => true; document.querySelector('[data-a=delete]').click(); }); await p.waitForTimeout(900);
    ok(tag + ' album deleted', await p.evaluate(() => document.querySelectorAll('.apg-card[data-id]').length === 7));
    ok(tag + ' no script errors', !p.errs.length, p.errs); await p.context().close();
    // An MC opens the shared link: straight to the album, nothing to manage
    const html = require('fs').readFileSync(process.env.ACE_SRC, 'utf8').replace(/google\.script\.url\.getLocation\(function \(loc\) \{/, (m) => m + `loc={parameter:{s:'${s.link}'}};`);
    const q = await open(b, { ...o, dpr: 1, gas, names, token: mint, role: 'ADMIN', html }); await images(q); await q.waitForFunction(() => document.querySelector('.apg-tile img.in'), null, { timeout: 9000 }).catch(() => {});
    r = await q.evaluate(() => [featState.curPage, (document.querySelector('#apgHead h2') || {}).textContent, !!document.querySelector('[data-a=edit],[data-a=manage]')]); ok(tag + ' shared link opens the album for an MC', r[0] === 'photoGallery' && r[1] === 'ทริปบริษัท พัทยา' && !r[2], r); await q.context().close();
  }
  await b.close(); console.log(bad ? bad + ' FAILED' : 'all page tests passed'); process.exit(bad ? 1 : 0);
})();
