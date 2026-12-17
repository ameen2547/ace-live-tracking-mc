# OP2 For MC development checks

Run from the repository root with Node.js:

```powershell
node --test tests/dev/system.test.cjs
```

The suite reads the working GAS source under `published-system/`. Server-side
logic runs in a Node VM with stubbed Apps Script helpers; no live spreadsheet,
account, browser, or desktop app is opened, and no deployment is changed.

Current checks cover:

- Day unlock requires a reason, enforces SUPER_ADMIN, writes an audit entry,
  and removes the lock safely.
- The daily lock guard refuses writes to a locked day.
- MC schedules preserve historical team rows and expose counted days with no
  MC assignment.
- The unlock dialog validates and sends its reason to the server.
- Calculator summary contrast and small-screen width rules.
- Syntax parsing of all backend `.js` and `.gs` files as Apps Script V8 JS.

This is a fast development suite, not a live Apps Script integration or visual
regression run. UI rendering, real Google service behavior, and actual app/web
deployment behavior remain outside this suite.
