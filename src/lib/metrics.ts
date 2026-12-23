// All numbers on the Operations tab come from here. scripts/check-sql.ts runs these same
// functions against sql/queries.sql, so the app and the SQL cannot disagree unnoticed.

export type Stage = 'quote_requested' | 'quote_sent' | 'closed_won' | 'production_handoff' | 'closed_lost'

export interface Account { account_id: string; account_name: string; segment: string }
export interface Deal {
  deal_id: string; account_id: string; deal_name: string; product: string; owner_name: string
  stage: Stage; amount: number; created_at: string; closed_at: string | null
  loss_reason: string | null; close_note: string | null
}
export interface Quote { quote_id: string; deal_id: string; requested_at: string; sent_at: string | null }
export interface Task {
  task_id: string; deal_id: string; title: string; owner_name: string | null
  created_at: string; due_at: string; completed_at: string | null
}
export interface Handoff { handoff_id: string; deal_id: string; handed_off_at: string | null; checklist_complete: boolean }
export interface AuditEntry {
  audit_id: number; deal_id: string; record_id: string; rule_id: string
  old_value: string; new_value: string; approved_by: string; approved_at: string
}
export interface Dataset {
  as_of: string; accounts: Account[]; deals: Deal[]; quotes: Quote[]; tasks: Task[]
  production_handoffs: Handoff[]; audit_log: AuditEntry[]
}

export interface Filters { days: number; rep: string | null }
export const DEFAULT_FILTERS: Filters = { days: 90, rep: null }

export type IssueType = 'unanswered' | 'stalled' | 'unowned' | 'lost' | 'name'
export interface Exception { id: string; type: IssueType; recordId: string; deal: Deal; owner: string | null; ageHours: number }

const HOUR = 3_600_000
const NAME_FORMAT = /^[^—]+ — [^—]+ — (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) [0-9]{4}$/
const ISSUE_ORDER: IssueType[] = ['unanswered', 'stalled', 'unowned', 'lost', 'name']

const round1 = (n: number) => Math.round(n * 10) / 10
const percent = (part: number, whole: number) => (whole ? round1((100 * part) / whole) : null)

/** The deals in view and their related rows, as they stood at `asOf`. */
function scope(data: Dataset, { days, rep }: Filters, asOf: number) {
  // Anything that happened after `asOf` has not happened yet.
  const at = (iso: string | null) => {
    const t = iso === null ? NaN : Date.parse(iso)
    return t <= asOf ? t : null
  }
  const start = asOf - days * 24 * HOUR
  const deals = new Map(
    data.deals
      .filter((d) => {
        const created = Date.parse(d.created_at)
        return created >= start && created <= asOf && (!rep || d.owner_name === rep)
      })
      .map((d) => [d.deal_id, d]),
  )
  const related = <T extends { deal_id: string }>(rows: T[]) =>
    rows.flatMap((row) => {
      const deal = deals.get(row.deal_id)
      return deal ? [{ row, deal }] : []
    })
  const hours = (from: number, to: number | null) => ((to ?? asOf) - from) / HOUR

  return {
    deals: [...deals.values()].map((deal) => ({ deal, closed: at(deal.closed_at), hours: hours(Date.parse(deal.created_at), null) })),
    quotes: related(data.quotes).map(({ row, deal }) => {
      const sent = at(row.sent_at)
      const closed = at(deal.closed_at)
      return {
        row, deal, sent, closed,
        waitHours: hours(Date.parse(row.requested_at), sent),
        decisionHours: sent === null ? null : hours(sent, closed),
      }
    }),
    handoffs: related(data.production_handoffs).flatMap(({ row, deal }) => {
      const won = at(deal.closed_at)
      if (won === null) return []
      const handed = at(row.handed_off_at)
      return [{ row, deal, handed, hours: hours(won, handed) }]
    }),
    tasks: related(data.tasks).flatMap(({ row, deal }) => {
      const created = at(row.created_at)
      return created === null ? [] : [{ row, deal, hours: hours(created, null) }]
    }),
    hoursSince: (t: number) => hours(t, null),
  }
}

export function getExceptions(data: Dataset, filters: Filters, asOf = Date.parse(data.as_of)): Exception[] {
  const s = scope(data, filters, asOf)
  const make = (type: IssueType, recordId: string, deal: Deal, ageHours: number, owner: string | null = deal.owner_name) => ({
    id: `${type}:${recordId}`, type, recordId, deal, owner, ageHours,
  })
  return [
    ...s.quotes.filter((q) => q.sent === null && q.waitHours > 48).map((q) => make('unanswered', q.row.quote_id, q.deal, q.waitHours)),
    ...s.handoffs.filter((h) => h.handed === null && h.hours > 24).map((h) => make('stalled', h.row.handoff_id, h.deal, h.hours)),
    ...s.tasks.filter((t) => t.row.owner_name === null).map((t) => make('unowned', t.row.task_id, t.deal, t.hours, null)),
    ...s.deals.flatMap((d) =>
      d.deal.stage === 'closed_lost' && d.closed !== null && d.deal.loss_reason === null
        ? [make('lost', d.deal.deal_id, d.deal, s.hoursSince(d.closed))]
        : [],
    ),
    ...s.deals.filter((d) => !NAME_FORMAT.test(d.deal.deal_name)).map((d) => make('name', d.deal.deal_id, d.deal, d.hours)),
  ].sort((a, b) => ISSUE_ORDER.indexOf(a.type) - ISSUE_ORDER.indexOf(b.type) || b.ageHours - a.ageHours || (a.recordId < b.recordId ? -1 : 1))
}

export type KpiKey = 'quotes' | 'handoff' | 'revenue' | 'hygiene'
export type Kpis = { quotes: number; handoff: number | null; revenue: number; hygiene: number | null }

/** Which exceptions sit behind each KPI. Used by the card filters. */
export const KPI_ISSUES: Record<KpiKey, IssueType[]> = {
  quotes: ['unanswered'],
  handoff: ['stalled'],
  revenue: ['unanswered', 'stalled'],
  hygiene: ['unowned', 'lost', 'name'],
}

export function getKpis(data: Dataset, filters: Filters, asOf = Date.parse(data.as_of)): Kpis {
  const s = scope(data, filters, asOf)
  const exceptions = getExceptions(data, filters, asOf)
  const behind = (kpi: KpiKey) => exceptions.filter((e) => KPI_ISSUES[kpi].includes(e.type))
  const due = s.handoffs.filter((h) => h.handed !== null || h.hours > 24)
  const checks = s.deals.length + s.deals.filter((d) => d.deal.stage === 'closed_lost' && d.closed !== null).length + s.tasks.length
  const stuck = new Map(behind('revenue').map((e) => [e.deal.deal_id, e.deal.amount]))
  return {
    quotes: behind('quotes').length,
    handoff: percent(due.filter((h) => h.hours <= 24).length, due.length),
    revenue: [...stuck.values()].reduce((sum, amount) => sum + amount, 0),
    hygiene: percent(checks - behind('hygiene').length, checks),
  }
}

/** The KPIs recomputed as they stood on each of the last 30 days, ending now. */
export function getKpiHistory(data: Dataset, filters: Filters): Kpis[] {
  const now = Date.parse(data.as_of)
  return Array.from({ length: 31 }, (_, i) => getKpis(data, filters, now - (30 - i) * 24 * HOUR))
}

export interface StageRow { step: number; label: string; avgHours: number | null; target: number; waitingOver: number }

export function getStages(data: Dataset, filters: Filters): StageRow[] {
  const s = scope(data, filters, Date.parse(data.as_of))
  const row = (step: number, label: string, target: number, items: { hours: number; done: boolean }[]): StageRow => ({
    step, label, target,
    avgHours: items.length ? round1(items.reduce((sum, i) => sum + i.hours, 0) / items.length) : null,
    waitingOver: items.filter((i) => !i.done && i.hours > target).length,
  })
  return [
    row(1, 'Quote requested → sent', 48, s.quotes.map((q) => ({ hours: q.waitHours, done: q.sent !== null }))),
    row(2, 'Quote sent → decision', 120, s.quotes.flatMap((q) => (q.decisionHours === null ? [] : [{ hours: q.decisionHours, done: q.closed !== null }]))),
    row(3, 'Closed won → production', 24, s.handoffs.map((h) => ({ hours: h.hours, done: h.handed !== null }))),
  ]
}

export const NO_REASON = 'No reason given'

export function getLostCauses(data: Dataset, filters: Filters) {
  const lost = scope(data, filters, Date.parse(data.as_of)).deals.filter((d) => d.deal.stage === 'closed_lost')
  const counts = new Map<string, number>()
  for (const { deal } of lost) {
    const cause = deal.loss_reason ?? NO_REASON
    counts.set(cause, (counts.get(cause) ?? 0) + 1)
  }
  return [...counts]
    .map(([cause, count]) => ({ cause, count, share: percent(count, lost.length) ?? 0 }))
    .sort((a, b) => Number(b.cause === NO_REASON) - Number(a.cause === NO_REASON) || b.count - a.count || (a.cause < b.cause ? -1 : 1))
}
