# Daily targets, sign-in renewal, shared page timer

`node apply.js <published-system folder> [--dry]` patches the live text (v158 or newer). Every anchor must match once, or nothing is written.

- `DailyTarget.js`: new server file. Targets are stored in Script Property `FEAT_DAILY_TARGET`.
- `block.html`: page block that colors the figures and holds the settings dialog.
- `server.test.js`, `page.test.js`: need the preview harness; the first comment line shows how to run them.

`../web-parts/parts.js` splits Index.html into one file per block and builds it back byte for byte.
