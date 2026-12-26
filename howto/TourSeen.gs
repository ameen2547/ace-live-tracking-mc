
/** What's-new tour: remember per account that the tour was seen (desktop app cannot keep localStorage). */
function getTourSeen(sessionToken) {
  try {
    var me = requireRole_(sessionToken, 'SESSION');
    var key = 'ACE_TOUR_' + String(me.username || me.name || '').toLowerCase();
    return { success: true, seen: PropertiesService.getScriptProperties().getProperty(key) || '' };
  } catch (e) { return { success: false, error: String(e.message || e) }; }
}
function setTourSeen(tourId, sessionToken) {
  try {
    var me = requireRole_(sessionToken, 'SESSION');
    var id = String(tourId || '').replace(/[^\w-]/g, '').slice(0, 40);
    if (!id) return { success: false, error: 'bad tour id' };
    PropertiesService.getScriptProperties().setProperty('ACE_TOUR_' + String(me.username || me.name || '').toLowerCase(), id);
    return { success: true };
  } catch (e) { return { success: false, error: String(e.message || e) }; }
}
