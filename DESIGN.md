# DESIGN.md — OrderLedger

Visual identity for the standalone OrderLedger demo (*Quote-to-Production SLA & CRM Audit*). It does not need to match the portfolio site. Reference layouts: `specs/references/tab1-operations-ref.png` and `specs/references/tab2-blueprint-ref.png` (layout hierarchy only; they are wireframe-flat, and the polish rules below supersede their flatness and their side-by-side Before/After layout). When a reference and this file disagree on a token, this file wins; when they disagree on hierarchy and restraint, the reference wins.

## Taste references
- **Stripe Dashboard**: quiet light chrome, 1px borders, right-aligned tabular numbers, tables as the source of truth.
- **Linear**: calm top nav, one accent color, tight type, no decoration.
- **Attio**: record-centered side drawer; the row you click is the thing you fix.
- **Hex**: progressive disclosure; SQL is one click away behind **View SQL**, never on the main screen.
- Terrence's direction: Notion/Raycast calm, product-first, plain English first, technical depth available but not leading.

## Color tokens
| Token | Value | Use |
|---|---|---|
| `bg` | `#fafaf9` | Page background (warm light) |
| `surface` | `#ffffff` | Cards, tables, drawers |
| `surface-muted` | `#f5f5f4` | Table header rows, segmented-control track, AS-IS lane background |
| `border` | `#e7e5e4` | All 1px borders and dividers |
| `text` | `#18181b` | Primary text, KPI figures |
| `text-muted` | `#52525b` | Labels, secondary text, captions (passes AA on bg and surface) |
| `text-subtle` | `#71717a` | Timestamps, placeholders only; never for essential content under 14px |
| `accent` | `#0f766e` | Slate-teal signature accent: primary buttons, active tab, links, funnel "actual" bars, selected row, sparkline stroke |
| `accent-hover` | `#115e59` | Primary button hover, accent link hover |
| `accent-soft` | `#f0fdfa` | Selected row / active filter background, accent pill tint |
| `status-bad` | `#b91c1c` text on `#fef2f2` | Over SLA, failed, broken (red) |
| `status-warn` | `#b45309` text on `#fffbeb` | At risk, unowned, pending (amber) |
| `status-good` | `#15803d` text on `#f0fdf4` | On time, fixed, verified (green) |
| `status-neutral` | `#52525b` text on `#f5f5f4` | Closed, not applicable |
| `code-bg` | `#0f172a` | **Only** the Inspect SQL drawer |
| `code-text` | `#e2e8f0` | SQL text on `code-bg` |
| `code-keyword` | `#93c5fd` | SQL keywords |
| `code-comment` | `#94a3b8` | SQL comments |

Rules:
- Slate-teal is the only accent (it keeps OrderLedger distinct from ResolveOps's indigo). No blue accent.
- Red, amber, and green are for status only. Never use them as decoration or for KPI card chrome.
- One accent. No gradients, no glow, no colored card backgrounds.
- Status is never conveyed by color alone: every status has a text label.
- All text/background pairs meet WCAG AA (4.5:1 normal text, 3:1 large text and UI borders of controls).

## Typography
- UI: **Inter** (variable), fallback system sans. SQL, record IDs, table/column names: **JetBrains Mono**.
- Every number in KPIs, tables, funnels, and badges uses `font-variant-numeric: tabular-nums`.
- Scale: page title 20px/600 · section title 15px/600 · body 14px/400 · table cell 13–14px · label 12–13px/500. **Nothing under 12px.**
- KPI figure: 30–32px/600, tabular.
- Labels are sentence case ("Quotes over 48h SLA"), not ALL CAPS. No snake_case in visible UI text.

## Spacing and shape
- 4px base scale: 4, 8, 12, 16, 24, 32, 48.
- Page gutter 32px at ≥1024px, 16px at 390px. Gap between cards 16px. Card padding 24px (16px at 390px).
- Radius: 8px cards and drawers, 6px buttons and inputs, 999px pills.
- Depth: cards sit crisp white on the warm stone canvas with `1px solid #e7e5e4` and a whisper-soft elevation `0 1px 2px rgba(0, 0, 0, 0.03)`. Nothing heavier.
- Drawers may use one soft shadow (`0 8px 24px rgba(24,24,27,0.08)`) to separate from the page.

## Components
- **Top bar**: 56px, white, 1px bottom border. Wordmark `OrderLedger` + muted subtitle · segmented tabs · filter pills · **Reset demo data**.
- **Segmented tabs**: track `surface-muted`, active segment white with 1px border, inactive text muted.
- **KPI card**: label (muted) on top with a small text **View SQL** link at the right; large `tabular-nums` figure with a soft pill delta badge beside or below it (e.g. `−18% vs last 30d`, `Target ≥ 92%`); one line of context ("Target 0 · 5 over target" or "Target 95% · −9 pts"); and a subtle 30-day inline SVG mini sparkline (1.5px `accent` stroke, no fill gradient, no axes, no dots) or a slim 4px target progress bar along the card's lower area. The delta pill is neutral (`surface-muted` fill, muted text) unless it reports status, in which case it uses the matching status tint and keeps a text sign/word so it never relies on color alone. Sparkline values come from the same seeded data as the KPI. Entire card is a button that filters the Exception Queue; selected card gets `accent` 1px border and `accent-soft` background. No icons.
- **Funnel / bars**: horizontal bars on a soft tinted track (`surface-muted`, full width, same height and radius as the bar), actual in `accent`, SLA target as a thin vertical tick; over-SLA portion in `status-bad`. Values printed at the end of each bar.
- **Lost-deal breakdown**: horizontal bars in muted gray on the same soft tinted track; "No reason given" highlighted in `status-warn` because it is a data problem, not a loss cause.
- **Table**: header row `surface-muted`, 12–13px muted labels; rows 44–48px; 1px row dividers; crisp row hover (`surface-muted` background, 150ms, pointer cursor for clickable rows); numeric columns right-aligned. On 390px the table becomes stacked record cards or scrolls inside its own container; the page never scrolls horizontally.
- **Owner chip**: in the Exception Queue, each owner shows a 24px circle avatar chip with the rep's initials (12px/500) on a muted neutral fill (`#f5f5f4`, 1px `#e7e5e4`) beside the name; unowned shows a dashed-outline chip with "—" and the amber "Unowned" status pill. Initials only, no photos.
- **Status pill**: small, pill radius, status text + tinted background from the status tokens.
- **Buttons**: primary `accent` with white text; secondary white with 1px `border`; 36px tall. Visible 2px `accent` focus ring with 2px offset on every interactive element.
- **Drawers** slide in from the right (180–200ms ease) over a dimmed scrim with subtle backdrop blur (`backdrop-blur-[2px]`, `rgba(24,24,27,0.25)`).
- **Review & Fix drawer** (right side, 420–460px): title, record ID in mono, then *Rule breached → Current value → Proposed fix → Downstream impact → Owner*, primary **Approve fix**, secondary **Dismiss**. After approval: green confirmation and an audit-log line.
- **Inspect SQL drawer** (right side or bottom sheet, `code-bg`): query name, plain-English one-line description, tables used, formatted SQL, **Copy** button with "Copied" feedback. This is the only dark surface in the app.
- **Blueprint (Tab 2)**: the **Before (AS-IS) / After (TO-BE)** process map is a clean segmented toggle (same style as the top-bar tabs) that shows one crisp full-width swimlane flow at a time, with a one-line delta summary banner above the flow (e.g. "After: 4 controls added — quote SLA escalation, required loss reason, task owner, handoff checklist"). Do not put the two diagrams side by side. Swimlanes are rows (Sales CRM, Operations, Production), stages are columns; AS-IS breakpoints marked with a red "✕" + label, TO-BE controls marked with an accent or green "control" tag.
- **ERD**: the six tables as white boxes with 1px border, columns listed, `PK` and `FK` as small color-coded pills in mono (`PK` accent tint `#f0fdfa`/`#0f766e`, `FK` neutral `#f5f5f4`/`#52525b`, each with its text label), and proper subtle SVG connector lines (1px `#a8a29e`, crow's-foot or "many" end on the child side) joining FK to PK. On 390px the ERD may stack tables vertically with relationship labels instead of long lines, but never overflows.

## Motion
- 150ms ease for hover, drawer slide, and filter changes. No looping animation. Respect `prefers-reduced-motion`.

## Do not
- Heavy drop shadows, glassmorphism, gradients, decorative or rainbow icons on KPI cards.
- SQL, raw JSON, or snake_case field names on the default Operations view.
- More than 4 KPI cards, more than one accent color, or dark surfaces outside the SQL drawer.
