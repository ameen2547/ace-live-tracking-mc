# Faster daily-entry page

`node apply.js <published-system folder> [--dry]` patches the live text (v166 or newer). Every anchor must match once, or nothing is written.

- `EntryFast.js`: new server file. One call for the whole page (`getDailyEntryStart`), and a 5-minute copy of the settings sheets that only the entry page's read functions use.
- `block.html`: page side of the combined call.
- `server.test.js <before> <after>`: same answers as before on sample sheets, and the number of sheet reads.
- `page.test.js <packages folder> <before> <after>`: the page itself on sample data; its first lines name the npm packages.
