/** Small stand-ins for Apps Script spreadsheets. */
function bangkok(date, pattern) {
  const p = new Date(date.getTime() + 7 * 3600e3).toISOString();
  return pattern.replace('yyyy', p.slice(0, 4)).replace('MM', p.slice(5, 7)).replace('dd', p.slice(8, 10)).replace('HH', p.slice(11, 13)).replace('mm', p.slice(14, 16));
}
function sheet(rows) {
  const range = (values) => ({ getValues: () => values, getDisplayValues: () => values.map((r) => r.map((v) => String(v == null ? '' : v))) });
  return {
    getLastRow: () => rows.length,
    getLastColumn: () => rows[0].length,
    getDataRange: () => range(rows),
    getRange: (r, c, n, w) => range(rows.slice(r - 1, r - 1 + n).map((x) => Array.from({ length: w }, (_, i) => (x[c - 1 + i] == null ? '' : x[c - 1 + i])))),
  };
}
const book = (sheets) => ({ getSheetByName: (name) => sheets[name] || null });
module.exports = { bangkok, sheet, book };
