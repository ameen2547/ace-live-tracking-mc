/**
 * App update prompt: the page asks which build the server is running.
 * Bump APP_BUILD_ here AND in Index.html (ACE_APP_BUILD) on every deploy.
 */
var APP_BUILD_ = '2026-12-13-calc2';

function getAppBuildInfo() {
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  return { success: true, build: APP_BUILD_, url: url };
}
