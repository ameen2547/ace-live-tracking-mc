# Operations Hub V2.1 — Phase 1 slice 1 (Smart KPI + MC roster)

Not deployed. Install only after owner OK, merging onto the latest live editor code:
1. New editor file `HubKpi.gs` = `ops-hub/HubKpi.gs` (uses existing Features.gs helpers; no change to Code.gs).
2. Paste `ops-hub/hub-block.html` before the final `</body>` of Index.html.
3. Bump APP_BUILD_ / ACE_APP_BUILD / ACE_WEB_DEPLOY, deploy new version.
4. SUPER_ADMIN opens "Smart KPI" and presses enable (Script Property HUB_ENABLED). Off = old pages unchanged.

Tests: `node --test tests/hub/hub.test.cjs` (flag off, parity with legacy featForecast_, role checks).
MC roster: vj mc all column D == "MC" (owner decision 2026-12-20) + monthly-sheet MC rows via getMcSchedule.
