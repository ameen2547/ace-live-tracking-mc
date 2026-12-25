/**
 * I18n.gs - Thai / English / Simplified Chinese UI dictionary.
 * The dictionary lives in I18nDict.html (JSON) and is fetched once by the browser,
 * then cached in localStorage under its version. Thai remains the source language,
 * so nothing here changes stored data, sheet text or saved reports.
 */
var I18N_DICT_VERSION_ = '84fe012d76';

/** Public (no session needed): returns UI translations only, no user data. */
function getI18nDictionary() {
  return { version: I18N_DICT_VERSION_, json: HtmlService.createHtmlOutputFromFile('I18nDict').getContent() };
}
