# OrderLedger

Quote-to-Production SLA & CRM Audit

**Live demo:** _link to be added after deployment_

OrderLedger shows where custom-apparel orders get stuck between quote and production, and which CRM records need fixing today. It is a business systems analysis demo for a fictional company, Meridian Custom Apparel. All data is synthetic.

## What it shows

**Operations tab**
- Four numbers: quotes over the 48-hour SLA, on-time production handoff, revenue at risk, and CRM data hygiene score. Click a card to see the records behind it.
- Average time in each stage against its target, and why deals were lost.
- An exception queue. Click a row to review the proposed fix. Nothing changes until you approve it; approving updates every number and adds an audit-log entry.
- **View SQL** opens the PostgreSQL query behind each number.

**System Blueprint tab**
- Before and after process maps
- Six business rules with trigger, enforcement point, and outcome
- The data model
- A traceability matrix from each rule to its requirement, SQL check, and UAT cases

## Run it locally

Needs Node 22.18 or later.

```bash
npm install
npm run dev
```

`npm run build` creates the static site in `dist/`. There is no backend, database, or sign-in.

## Run the SQL check

```bash
npm run check:sql
```

This loads `sql/schema.sql` and `sql/seed.sql` into [PGlite](https://pglite.dev) (PostgreSQL compiled to WebAssembly, so nothing to install), then:

1. runs every query in `sql/queries.sql`
2. compares the KPIs, charts, and exception records with the values the app shows on load
3. compares the tables and columns in the data model diagram with the real schema
4. runs the 12 UAT cases in the traceability matrix

To use your own PostgreSQL 14+ instead:

```bash
createdb orderledger
psql orderledger -f sql/schema.sql -f sql/seed.sql -f sql/queries.sql
```

## Dataset

Fixed and reproducible, frozen at Dec 18, 2026, 17:00 UTC. `npm run data` regenerates the app data and `sql/seed.sql` together from one script.

| Table | Records |
|---|---|
| accounts | 36 |
| deals | 110 |
| quotes | 110 |
| tasks | 70 |
| production_handoffs | 48 |
| audit_log | 3 |

Planted problems, 32 in total:

| Problem | Records |
|---|---|
| Quote unanswered over 48h | 7 |
| Won order not in production after 24h | 4 |
| Follow-up task with no owner | 6 |
| Lost deal with no loss reason | 8 |
| Malformed deal name | 7 |

## How the numbers are defined

- **Period** filters by the date the deal was opened. **Rep** filters by deal owner.
- **On-time handoff** counts orders handed off, plus orders still waiting past 24 hours. An order that already missed 24 hours stays late after it is fixed.
- **Revenue at risk** is the value of deals with an unanswered quote or a stalled handoff.
- **Hygiene score** is the share of data checks that pass: deal name format, loss reason on lost deals, and an owner on every task.

## Stack

Vite, React, and TypeScript with plain CSS. Design rules are in `DESIGN.md`; scope is in `specs/mvp.md`.
