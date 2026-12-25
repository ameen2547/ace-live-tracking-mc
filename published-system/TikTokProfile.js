/**
 * TikTokProfile: the picture and name of a TikTok ID for the employee card, and "edit my card".
 *
 * The picture is fetched here once and kept in the sheet TikTok_Profiles. Before this every browser asked
 * unavatar.io itself, which allows only 25 pictures a day per internet connection, so a whole office ran out quickly.
 * Sources: TikTok's own profile page; the two addresses TikTok makes for other sites (embed page, oembed), which still give
 * the name when the profile page is refused; and unavatar.io, picture only (Script Property UNAVATAR_API_KEY raises its
 * limit). The page asks them at the same time, one call each, and shows the first answer. Every request has a short time limit, because
 * UrlFetchApp waits up to 6 minutes by default and TikTok sometimes leaves a request hanging.
 * Only public data is kept: name, bio, counts and picture.
 */
var TTP_SHEET_ = 'TikTok_Profiles';
var TTP_HEAD_ = ['TikTok ID', 'Name', 'Bio', 'Followers', 'Fetched At', 'Source', 'Image 1', 'Image 2', 'Image 3', 'Image 4', 'Following', 'Likes'];
var TTP_CELL_ = 45000; // a sheet cell holds 50,000 characters
var TTP_FRESH_MS_ = 7 * 24 * 60 * 60 * 1000;
var TTP_WAIT_S_ = 6;
var TTP_AGENT_ = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** Image answer as a data URL that fits the sheet, or ''. */
function ttpImage_(response) {
  if (response.getResponseCode() !== 200) return '';
  var bytes = response.getBlob().getBytes(), a = bytes[0] & 255, b = bytes[1] & 255;
  var type = a === 0xff && b === 0xd8 ? 'jpeg' : a === 0x89 && b === 0x50 ? 'png' : a === 0x52 && b === 0x49 && (bytes[8] & 255) === 0x57 ? 'webp' : '';
  if (!type) return '';
  var url = 'data:image/' + type + ';base64,' + Utilities.base64Encode(bytes);
  return url.length <= TTP_CELL_ * 4 ? url : '';
}

/** Reads the profile out of TikTok's page. null = page without profile data (blocked); {missing: true} = no such account. */
function ttpParsePage_(html) {
  var m = String(html).match(/<script[^>]*id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/), detail;
  if (!m) return null;
  try { detail = JSON.parse(m[1]).__DEFAULT_SCOPE__['webapp.user-detail']; } catch (e) { return null; }
  if (!detail) return null;
  var user = detail.userInfo && detail.userInfo.user;
  if (!user || !user.uniqueId) return detail.statusCode === 10202 || detail.statusCode === 10221 ? { missing: true } : null;
  var stats = detail.userInfo.stats || {};
  // Largest first; the 100 px one always fits when the others are too big for the sheet.
  return ttpFound_(user, stats, [user.avatarMedium, user.avatarThumb]);
}

function ttpFound_(user, stats, pictures) {
  return { id: String(user.uniqueId), name: String(user.nickname || ''), bio: String(user.signature || ''),
    followers: Number(stats.followerCount) || 0, following: Number(stats.followingCount) || 0, likes: Number(stats.heartCount) || 0,
    pictures: pictures.filter(function (u) { return /^https:\/\/[a-z0-9.-]+\.(tiktokcdn|tiktokcdn-us|tiktokcdn-eu|ibyteimg)\.com\//i.test(String(u || '')); }) };
}

/** Reads TikTok's embed page (made for showing a profile on other sites). null = no profile in it. */
function ttpParseEmbed_(html) {
  var m = String(html).match(/<script[^>]*id="__FRONTITY_CONNECT_STATE__"[^>]*>([\s\S]*?)<\/script>/), data;
  if (!m) return null;
  try { data = JSON.parse(m[1]).source.data; } catch (e) { return null; }
  for (var k in data) { var u = data[k] && data[k].userInfo; if (u && u.uniqueId) return ttpFound_(u, u, [u.avatarThumbUrl]); }
  return null;
}

/** Name only, from TikTok's oembed address. */
function ttpParseOembed_(text) {
  try { var o = JSON.parse(text); } catch (e) { return null; }
  var at = String((o && o.author_url) || '').match(/^https:\/\/www\.tiktok\.com\/@([A-Za-z0-9_.]+)$/);
  return at && o.author_name ? ttpFound_({ uniqueId: at[1], nickname: o.author_name }, {}, []) : null;
}

function ttpGet_(url, headers) {
  return UrlFetchApp.fetch(url, { muteHttpExceptions: true, timeoutSeconds: TTP_WAIT_S_, headers: headers || {} });
}

/** Asks one source ('tiktok', 'embed' or 'unavatar') for a TikTok ID already checked by featCleanTikTokId_. null = no answer. */
function ttpFetch_(id, source) {
  var out = { id: id, name: '', bio: '', followers: 0, following: 0, likes: 0, image: '', source: source };
  try {
    if (source === 'unavatar') {
      var key = featProps_().getProperty('UNAVATAR_API_KEY');
      out.image = ttpImage_(ttpGet_('https://unavatar.io/tiktok/' + encodeURIComponent(id) + '?fallback=false', key ? { 'x-api-key': key } : {}));
    } else {
      var ask = function (path, parse) {
        try {
          var page = ttpGet_('https://www.tiktok.com/' + path, { 'User-Agent': TTP_AGENT_, 'Accept-Language': 'en-US,en;q=0.9' });
          var got = page.getResponseCode() === 200 ? parse(page.getContentText()) : null;
          if (!got) console.warn('TikTok ' + path.split('@')[0] + ': HTTP ' + page.getResponseCode() + ' without a profile');
          return got;
        } catch (e) { console.warn('TikTok ' + path.split('@')[0] + ': ' + e); return null; }
      };
      var at = '@' + encodeURIComponent(id);
      var found = source === 'embed' ? ask('embed/' + at, ttpParseEmbed_) || ask('oembed?url=https://www.tiktok.com/' + at, ttpParseOembed_) : ask(at, ttpParsePage_);
      if (found && found.missing) return { missing: true };
      if (!found || found.id.toLowerCase() !== id.toLowerCase()) return null;
      out.name = found.name; out.bio = found.bio; out.followers = found.followers; out.following = found.following; out.likes = found.likes;
      try { for (var i = 0; i < found.pictures.length && !out.image; i++) out.image = ttpImage_(ttpGet_(found.pictures[i])); } catch (e) { console.warn('TikTok picture: ' + e); }
    }
  } catch (e) { console.warn(source + ': ' + e); }
  return out.image || out.name ? out : null;
}

function ttpRow_(sheet, id) {
  if (!sheet || sheet.getLastRow() < 2) return 0;
  var ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]).trim().toLowerCase() === id.toLowerCase()) return i + 2;
  return 0;
}

function ttpStored_(id) {
  var sheet = openAppSpreadsheet_().getSheetByName(TTP_SHEET_), row = ttpRow_(sheet, id);
  if (!row) return null;
  var r = sheet.getRange(row, 1, 1, TTP_HEAD_.length).getValues()[0];
  return { id: id, name: String(r[1]), bio: String(r[2]), followers: Number(r[3]) || 0, at: Number(new Date(r[4])) || 0, image: r.slice(6, 10).join(''), following: Number(r[10]) || 0, likes: Number(r[11]) || 0 };
}

/** Stores what one source found; fields it does not have keep the stored value. Returns the stored result. */
function ttpSave_(p) {
  return featWithLock_(function () {
    var ss = openAppSpreadsheet_(), sheet = ss.getSheetByName(TTP_SHEET_);
    if (!sheet) { sheet = ss.insertSheet(TTP_SHEET_); sheet.getRange(1, 1, 1, TTP_HEAD_.length).setValues([TTP_HEAD_]); }
    else if (sheet.getLastColumn() < TTP_HEAD_.length) sheet.getRange(1, 1, 1, TTP_HEAD_.length).setValues([TTP_HEAD_]);
    var row = ttpRow_(sheet, p.id), old = row ? ttpStored_(p.id) : null;
    if (old) {
      if (!p.image || (p.source === 'embed' && old.image)) p.image = old.image; // the embed page only has a 100 px picture
      if (!p.name) p.name = old.name;
      if (!p.bio) p.bio = old.bio;
      ['followers', 'following', 'likes'].forEach(function (k) { if (!p[k]) p[k] = old[k]; });
    }
    var cells = [/^\d+$/.test(p.id) ? "'" + p.id : sheetText_(p.id), sheetText_(p.name.substring(0, 100)), sheetText_(p.bio.substring(0, 300)), p.followers, new Date(), p.source];
    for (var i = 0; i < 4; i++) cells.push(p.image.substr(i * TTP_CELL_, TTP_CELL_));
    cells.push(p.following, p.likes);
    sheet.getRange(row || sheet.getLastRow() + 1, 1, 1, cells.length).setValues([cells]);
    return p;
  });
}

/** Asks the sources in turn and stores what they give. null = no answer, {missing: true} = no such account. */
function ttpAskAll_(id) {
  var fresh = ttpFetch_(id, 'tiktok');
  if (!fresh) {
    fresh = ttpFetch_(id, 'embed');
    if (fresh) fresh = ttpSave_(fresh);
  }
  if (!(fresh && (fresh.missing || (fresh.image && fresh.source !== 'embed')))) fresh = ttpFetch_(id, 'unavatar') || fresh;
  return fresh && !fresh.missing ? ttpSave_(fresh) : fresh;
}

/** TikTok IDs of all active accounts, as their cards show them (Admin_Users first, then "vj mc all" by name). */
function ttpCardIds_() {
  var sheet = featUsersSheet_(), users = featReadUsers_(sheet), col = signupTikTokCol_(sheet, false), roster = wgRoster_(), seen = {};
  var own = col && users.length ? sheet.getRange(2, col, sheet.getLastRow() - 1, 1).getDisplayValues() : [];
  var ok = function (v) { v = String(v || '').trim().replace(/^@/, ''); return /^[A-Za-z0-9_.]{2,24}$/.test(v) ? v : ''; };
  return users.filter(function (u) { return u.username && !u.disabled && u.role !== 'VJ'; }).map(function (u) {
    var person = roster[wgKey_(u.name)] || roster[wgKey_(u.username)] || {};
    return ok((own[u.row - 2] || [])[0]) || ok(person.tiktok);
  }).filter(function (id) { var k = id.toLowerCase(); return id && !seen[k] && (seen[k] = true); });
}

/**
 * Runs with the hourly trigger: fetches the cards before anyone opens them. Takes IDs without a stored picture and name
 * first, then copies older than 5 days. At most 20 IDs and 90 seconds a run; an ID is tried again after 6 hours at the earliest.
 */
function ttpPrefetch_() {
  var start = Date.now(), cache = CacheService.getScriptCache(), sheet = openAppSpreadsheet_().getSheetByName(TTP_SHEET_), kept = {}, done = 0;
  if (sheet && sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues().forEach(function (r) {
    kept[String(r[0]).trim().toLowerCase()] = r[1] && r[6] ? Number(new Date(r[4])) || 0 : 0;
  });
  var at = function (id) { return kept[id.toLowerCase()] || 0; };
  ttpCardIds_().filter(function (id) { return start - at(id) > 5 * 24 * 3600000; }).sort(function (a, b) { return at(a) - at(b); }).some(function (id) {
    if (done >= 20 || Date.now() - start > 90000) return true;
    var key = 'ttp_pre_' + id.toLowerCase();
    if (cache.get(key)) return false;
    cache.put(key, '1', 21600);
    done++;
    try { ttpAskAll_(id); } catch (e) { console.warn('TikTok ' + id + ': ' + e); }
    return false;
  });
  return done;
}

/**
 * Picture, name and followers of a TikTok ID.
 * from: 'stored' = only the copy in the sheet; 'tiktok' / 'embed' / 'unavatar' = ask that source now;
 * anything else = the stored copy while it is fresh (7 days; 1 hour while the name is missing), otherwise ask them in turn.
 * When nobody answers, an older copy is returned with stale = true.
 */
function getTikTokProfile(tiktokId, from, sessionToken) {
  return featRun_(sessionToken, function () {
    var user = requireRole_(sessionToken, 'SESSION'), id = featCleanTikTokId_(tiktokId);
    if (!id) throw new Error('กรุณาใส่ TikTok ID');
    var asked = from === 'tiktok' || from === 'embed' || from === 'unavatar';
    var cache = CacheService.getScriptCache(), missKey = 'ttp_miss_' + id.toLowerCase(), miss = '';
    var answer = function (p, stale) { return { success: true, id: id, found: true, stale: !!stale, name: p.name, bio: p.bio, followers: p.followers, following: p.following, likes: p.likes, image: p.image }; };
    var old = asked ? null : ttpStored_(id);
    if (from === 'stored') return old ? answer(old) : { success: true, id: id, found: false };
    if (old && old.image && Date.now() - old.at < (old.name ? TTP_FRESH_MS_ : 3600000)) return answer(old);
    if (!asked) miss = cache.get(missKey) || '';
    if (!miss) {
      var rateKey = 'ttp_rate_' + String(user.username).toLowerCase(), used = Number(cache.get(rateKey) || 0);
      if (used >= 60) { if (old) return answer(old, true); throw new Error('ดึงข้อมูลจาก TikTok บ่อยเกินไป กรุณารอ 1 ชั่วโมง'); }
      cache.put(rateKey, String(used + 1), 3600);
      var fresh = asked ? ttpFetch_(id, from) : ttpAskAll_(id);
      if (fresh && !fresh.missing) return answer(asked ? ttpSave_(fresh) : fresh);
      miss = fresh ? 'missing' : 'blocked';
      if (!asked) cache.put(missKey, miss, 1800);
    }
    if (asked) old = ttpStored_(id);
    if (old) return answer(old, true);
    return { success: true, id: id, found: false, missing: miss === 'missing' };
  });
}

/** What the signed-in person may change on the card: {displayName, contact}. */
function ttpCard_(user) {
  var p = featProfiles_()['USER|' + featKey_(user.username)] || {}, name = String(p.displayName || '').trim();
  return { displayName: featKey_(name) === featKey_(user.username) ? '' : name, contact: p.contact || '' };
}

/** The TikTok ID column of Admin_Users for this account ('' = none). By username, since two people can share a name. */
function ttpUserTikTok_(user) {
  var sheet = featUsersSheet_(), col = signupTikTokCol_(sheet, false), me = col && featFindUser_(featReadUsers_(sheet), user.username);
  var id = me ? String(sheet.getRange(me.row, col).getDisplayValue() || '').trim().replace(/^@/, '') : '';
  return /^[A-Za-z0-9_.]{2,24}$/.test(id) ? id : '';
}

/** Card of one account for the account page: {name, tiktok, code, displayName, contact}. */
function ttpAccountCard_(account) {
  var roster = wgRoster_(), person = roster[wgKey_(account.name)] || roster[wgKey_(account.username)] || {}, card = ttpCard_(account);
  return { name: account.name || account.username, tiktok: ttpUserTikTok_(account) || (/^[A-Za-z0-9_.]{2,24}$/.test(person.tiktok || '') ? person.tiktok : ''), code: person.code || '',
    displayName: card.displayName, contact: card.contact };
}

/**
 * Saves a card: form = {tiktokId, displayName, contact, username?}. People save their own; SUPER_ADMIN may name another account.
 * The system name and the employee code stay as they are: the schedule, leave and OT are matched by them.
 */
function saveMyCard(form, sessionToken) {
  return featRun_(sessionToken, function () {
    var by = requireRole_(sessionToken, 'SESSION'), user = by;
    if (by.role === 'VJ') throw new Error('role นี้ไม่มีบัตรพนักงาน');
    form = form || {};
    if (form.username && featKey_(form.username) !== featKey_(by.username)) {
      if (!featIsSuper_(by)) throw new Error('แก้บัตรของคนอื่นได้เฉพาะ SUPER_ADMIN');
      user = featFindUser_(featReadUsers_(featUsersSheet_()), form.username);
      if (!user) throw new Error('ไม่พบบัญชีนี้');
    }
    var id = featCleanTikTokId_(form.tiktokId), before = ttpUserTikTok_(user);
    var name = String(form.displayName || '').trim(), contact = String(form.contact || '').trim();
    if (name.length > 60) throw new Error('ชื่อบนบัตรยาวได้ไม่เกิน 60 ตัว');
    if (contact.length > 200) throw new Error('ช่องทางติดต่อยาวได้ไม่เกิน 200 ตัว');
    if (id !== before) {
      featWithLock_(function () {
        var sheet = featUsersSheet_(), users = featReadUsers_(sheet), me = featFindUser_(users, user.username);
        if (!me) throw new Error('ไม่พบบัญชีนี้');
        var col = signupTikTokCol_(sheet, true);
        if (id) users.forEach(function (u) {
          if (u.row !== me.row && !u.disabled && String(sheet.getRange(u.row, col).getDisplayValue()).trim().replace(/^@/, '').toLowerCase() === id.toLowerCase())
            throw new Error('TikTok ID @' + id + ' มีบัญชีอื่นใช้อยู่แล้ว');
        });
        sheet.getRange(me.row, col).setValue(/^\d+$/.test(id) ? "'" + id : sheetText_(id));
      });
      featAudit_('CARD_TIKTOK', by, 'Admin_Users', user.username + ' TikTok ID: ' + (before || '-') + ' → ' + (id || '-'));
    }
    var old = featProfiles_()['USER|' + featKey_(user.username)] || {}, card = ttpCard_(user);
    if (name !== card.displayName || contact !== card.contact) {
      var saved = saveProfile({ type: 'USER', key: user.username, displayName: name || user.username, contact: contact, nickname: old.nickname || '', note: old.note || '' }, sessionToken);
      if (!saved.success) throw new Error(saved.message);
    }
    return { success: true, message: 'บันทึกข้อมูลบนบัตรแล้ว' };
  });
}
