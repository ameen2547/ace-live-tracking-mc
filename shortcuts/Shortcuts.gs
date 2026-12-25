/* ===== Keyboard shortcuts per account (Script Property FEAT_KEYS_<username>). Append to the END of Features.gs. ===== */
function shortcutsProp_(username) {
  return 'FEAT_KEYS_' + encodeURIComponent(featKey_(username)).substring(0, 200); // Thai names stay distinct
}

/** The signed-in user's own shortcuts: { actionId: 'Mod+Shift+K' | '' (off) }. Missing = default. */
function getMyShortcuts(sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var keys = {};
    try { keys = JSON.parse(featProps_().getProperty(shortcutsProp_(me.username)) || '{}') || {}; } catch (e) {}
    return { success: true, keys: keys };
  });
}

/** Replaces the signed-in user's shortcuts. Only known shapes are stored; an empty set removes the property. */
function saveMyShortcuts(keys, sessionToken) {
  return featRun_(sessionToken, function () {
    var me = requireRole_(sessionToken, 'SESSION');
    var out = {}, ids = Object.keys(keys && typeof keys === 'object' ? keys : {});
    if (ids.length > 80) throw new Error('ปุ่มลัดมากเกินไป');
    ids.forEach(function (id) {
      var combo = keys[id];
      if (!/^(p:)?\w{2,30}$/.test(id) || typeof combo !== 'string') throw new Error('ปุ่มลัดไม่ถูกต้อง');
      if (combo && !/^(Mod\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F\d{1,2}|Home|End|PageUp|PageDown|Insert|[\/\\,.;'\[\]=`-])$/.test(combo)) throw new Error('ปุ่มลัดไม่ถูกต้อง');
      out[id] = combo;
    });
    var prop = shortcutsProp_(me.username);
    if (ids.length) featProps_().setProperty(prop, JSON.stringify(out));
    else featProps_().deleteProperty(prop);
    return { success: true };
  });
}
