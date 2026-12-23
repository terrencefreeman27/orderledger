# Spec: OrderLedger MVP — Quote-to-Production SLA & CRM Audit

Business Systems Analyst portfolio project for Terrence Freeman. Standalone interactive web app on Vercel, no database and no sign-in, backed by a reproducible SQL layer in `sql/`. Follow `DESIGN.md` and the layout references in `specs/references/`. The references show intended hierarchy and restraint; the numbers in them are illustrative, and the demo's real numbers come from the seed data.

## Goal
In about 2 seconds on the Operations tab, a non-technical hiring manager sees what is stuck in a custom-apparel order pipeline and what to fix today. A technical BSA / IT reviewer can open the System Blueprint tab and the SQL drawer and find real requirements, process maps, a normalized data model, traceable UAT, and the SQL behind every number.

## Who uses it
1. Non-technical Business Systems / Operations hiring managers (Operations tab).
2. Technical BSA / IT Systems reviewers (System Blueprint tab, View SQL drawer, `sql/`).

## Domain and data
- Fictional company **Meridian Custom Apparel**. Synthetic data only; no real client or DasFlow data.
- Stages: Quote Requested → Quote Sent → Closed Won → Production Handoff, plus Closed Lost.
- Problem types (modeled on common CRM audit findings): unanswered quotes past 48h, follow-up tasks with no owner, lost deals with no loss reason, malformed deal names, Closed Won deals stalled before production handoff.
- The dataset is fixed and documented in the README with its record counts. The same data drives the app's initial state and `sql/seed.sql`.

## In scope
**Top bar (both tabs):** `OrderLedger` + subtitle "Quote-to-Production SLA & CRM Audit" · tabs **Operations** / **System Blueprint** · time-window and sales-rep filter pills · **Reset demo data** · small "Demo · Synthetic data" label.

**Tab 1 — Operations (default)**
- Exactly 4 KPI cards: **Quotes over 48h SLA**, **On-time production handoff %**, **Revenue at risk**, **CRM data hygiene score**. Sentence-case labels, large tabular figures, target and delta on one line, no icons. Clicking a card filters the Exception Queue to that KPI's records; clicking again clears it. Each card has a subtle **View SQL** link.
- 8/4 row: left, **stage-by-stage SLA bottleneck** (average hours vs SLA target per stage, over-SLA part marked); right, **lost-deal root causes**, with "No reason given" called out as a data problem.
- **Exception Queue** table: flagged records with record, account, issue (plain English), stage, age/amount, owner, status. Issue types: unanswered quote >48h, unowned follow-up task, lost deal missing loss reason, malformed deal name, stalled Closed Won → Production handoff.
- Clicking a row opens the right-side **Review & fix** drawer: record ID, rule breached, current value → proposed fix, downstream system impacted, owner, **Approve fix**. Approving applies the fix, adds an audit-log entry (visible in the drawer or an audit list), marks the row Fixed, and recalculates the 4 KPIs and charts live. Fixes are proposals a person approves; nothing is automatic.
- **Inspect SQL** drawer, closed by default, opened from any View SQL link: the PostgreSQL query behind that KPI or check, tables used, one plain-English line, **Copy**. The SQL shown matches `sql/queries.sql`.
- Filters (time window, rep) update KPIs, charts, and the queue together.
- A one-line plain-English intro under the top bar, e.g. "Where orders get stuck between quote and production, and the records that need fixing today."

**Tab 2 — System Blueprint**
- **Before (AS-IS) vs After (TO-BE) process map**: swimlanes for Sales CRM, Operations, Production across the stages; AS-IS shows where quotes and handoffs broke; TO-BE shows where each control or escalation now sits.
- **Business rules (BRD summary)**: BR-01 … BR-06, each with trigger, enforcement point, and measurable business outcome.
- **Data model (ERD)**: `accounts`, `deals`, `quotes`, `tasks`, `production_handoffs`, `audit_log`, with PK/FK and relationships, matching `sql/schema.sql`.
- **RTM + UAT matrix**: filterable table mapping Business Rule → Functional Requirement → SQL Audit Check → UAT test cases (happy path + negative/edge) → status (Pass / Verified). Clicking a SQL audit check can open its query in the SQL drawer.

**SQL layer (`sql/`)**
- `schema.sql`: normalized PostgreSQL DDL with PK/FK, sensible CHECK constraints, and indexes. The business rules being audited (e.g. lost deals need a loss reason) are deliberately *not* enforced by constraints, so the seed can contain violations for the audit queries to find.
- `seed.sql`: reproducible synthetic dataset matching the demo's initial state, with planted violations of each issue type.
- `queries.sql`: reporting and reconciliation queries for the 4 KPIs, the stage funnel, lost-deal causes, and each exception type, using CTEs, window functions, SLA aging, and data-integrity checks.
- An automated check that loads schema + seed into PostgreSQL (or a documented compatible engine), runs every query, and confirms the results equal the app's initial KPI values and exception counts.

**Also:** favicon, page title "OrderLedger — Quote-to-Production SLA & CRM Audit", README with live link, what it shows, how to run the SQL, and a short plain-English summary.

## Out of scope
Live HubSpot/Salesforce/OAuth connections, hosted backend database (deployment is fully static/standalone), user accounts or auth, sending email or Slack, editing records beyond the demo's proposed fixes, real company data.

## Acceptance criteria
1. At 1440px and 390px, on both tabs and with either drawer open: `document.documentElement.scrollWidth <= window.innerWidth`; no visible text under 12px; colors, type, borders, and components follow `DESIGN.md`.
2. Default load: Operations tab; SQL drawer closed; exactly 4 KPI cards with the labels above; intro line, bottleneck chart, lost-deal breakdown, and Exception Queue visible; no SQL, raw JSON, or snake_case in visible text.
3. On load, each KPI value and the Exception Queue count equal the output of the matching query in `sql/queries.sql` run on `sql/seed.sql`.
4. Clicking a KPI card filters the queue to only that KPI's records and shows the active filter; clicking again restores the full queue. Changing time window or rep updates KPIs, charts, and queue consistently.
5. Clicking a queue row opens Review & fix with record ID, rule breached, current → proposed, downstream impact, owner. **Approve fix** changes the record, adds one audit-log entry, marks the row Fixed, and changes at least the related KPI in the expected direction (e.g. approving a missing loss reason raises the hygiene score). Approving the same record twice does not add a second audit entry.
6. **Reset demo data** returns every KPI, chart, queue row, and the audit log to the initial state.
7. Each View SQL link opens the dark SQL drawer with the exact query text from `sql/queries.sql` for that KPI or check; Copy copies that text; Esc or Close closes it and focus returns to the trigger.
8. System Blueprint shows the AS-IS/TO-BE swimlanes, BR-01…BR-06 with trigger / enforcement / outcome, the ERD with the six tables and PK/FK, and the RTM + UAT matrix with working filters.
9. The SQL check passes: schema, seed, and every query run without error, and results match the demo's initial numbers.
10. Accessibility: text contrast meets WCAG AA; every control is reachable by Tab with a visible focus ring; drawers trap focus while open; status is never shown by color alone.
11. No console errors and no failed network requests on either tab, including `/favicon.ico`.
12. Production build succeeds and deploys to Vercel as a static/standalone app.

## Verification checklist (before calling it done)
- [ ] Screenshots at 1440px and 390px: Operations, Operations + Review & fix drawer, Operations + SQL drawer, System Blueprint. Compare with `specs/references/` and `DESIGN.md`.
- [ ] Walk criteria 2–7 by clicking through in the browser; note KPI values before and after one Approve fix and after Reset.
- [ ] Run the SQL check and the build once; record output.
- [ ] Check console and network tab for errors/404s on both tabs.

## Build discipline (Claude Opus 5.6 only)
Run tests for what changed once; run the full suite once at the end; list unrelated improvements instead of making them; medium effort by default; at most 2 polish rounds. Run each git command as its own standalone Bash call.
