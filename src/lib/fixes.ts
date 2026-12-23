import type { AuditEntry, Dataset, Exception, IssueType } from './metrics.ts'

const LOSS_REASON_BY_NOTE: Record<string, string> = {
  'Said another shop came in cheaper per unit.': 'Price',
  'Already signed with a different printer.': 'Chose competitor',
  'Event date moved up; we could not deliver in time.': 'Timing',
  'Budget was cut for this season.': 'No budget',
}
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })

export const ISSUES: Record<IssueType, { label: string; rule: string; check: string }> = {
  unanswered: { label: 'Quote unanswered over 48h', rule: 'BR-01', check: 'check_unanswered_quotes' },
  stalled: { label: 'Won order not in production', rule: 'BR-06', check: 'check_stalled_handoffs' },
  unowned: { label: 'Follow-up task has no owner', rule: 'BR-02', check: 'check_unowned_tasks' },
  lost: { label: 'Lost deal has no loss reason', rule: 'BR-03', check: 'check_lost_missing_reason' },
  name: { label: 'Deal name breaks the format', rule: 'BR-04', check: 'check_malformed_names' },
}

export function formatAge(hours: number) {
  return hours < 48 ? `${Math.round(hours)}h` : `${Math.floor(hours / 24)}d`
}

export interface Fix {
  current: string; currentDetail: string
  proposed: string; proposedDetail: string
  impact: string; effect: string
}

export function describeFix(e: Exception, data: Dataset): Fix {
  const { deal } = e
  const age = formatAge(e.ageHours)
  switch (e.type) {
    case 'unanswered':
      return {
        current: 'No quote sent', currentDetail: `Waiting ${age}`,
        proposed: 'Quote sent today', proposedDetail: `${deal.owner_name} replies, sales lead copied`,
        impact: 'The sales forecast leaves this deal out until a quote is sent, and the customer may buy elsewhere.',
        effect: 'Lowers Quotes over 48h SLA and Revenue at risk.',
      }
    case 'stalled':
      return {
        current: 'Not handed off', currentDetail: `Won ${age} ago, checklist incomplete`,
        proposed: 'Handed off today', proposedDetail: 'Checklist completed, order in production',
        impact: 'The production schedule cannot see this order, so blanks are not ordered and the ship date slips.',
        effect: 'Lowers Revenue at risk. The on-time rate stays the same because this order already missed 24 hours.',
      }
    case 'unowned': {
      const task = data.tasks.find((t) => t.task_id === e.recordId)!
      return {
        current: 'No owner', currentDetail: task.title,
        proposed: deal.owner_name, proposedDetail: 'Already owns the deal',
        impact: 'Reminders have nobody to go to, so the follow-up never happens and the quote goes cold.',
        effect: 'Raises CRM data hygiene score.',
      }
    }
    case 'lost':
      return {
        current: 'No loss reason', currentDetail: 'Field left blank',
        proposed: LOSS_REASON_BY_NOTE[deal.close_note!], proposedDetail: `Rep's note: “${deal.close_note}”`,
        impact: 'Win/loss reporting cannot explain this loss, so pricing and capacity decisions rest on partial data.',
        effect: 'Raises CRM data hygiene score and moves this deal out of “No reason given”.',
      }
    case 'name': {
      const account = data.accounts.find((a) => a.account_id === deal.account_id)!
      const created = new Date(deal.created_at)
      return {
        current: deal.deal_name, currentDetail: 'Does not match the format',
        proposed: `${account.account_name} — ${deal.product} — ${MONTH.format(created)} ${created.getUTCFullYear()}`,
        proposedDetail: 'Account — Product — Month Year',
        impact: 'Search and account rollups miss this deal, and production cannot match it to a job ticket.',
        effect: 'Raises CRM data hygiene score.',
      }
    }
  }
}

/** Returns a new dataset with the approved fix applied and one audit entry added. */
export function applyFix(data: Dataset, e: Exception): Dataset {
  const fix = describeFix(e, data)
  const now = data.as_of
  const id = e.deal.deal_id
  const editDeal = (change: Partial<Dataset['deals'][number]>) => data.deals.map((d) => (d.deal_id === id ? { ...d, ...change } : d))
  const entry: AuditEntry = {
    audit_id: Math.max(...data.audit_log.map((a) => a.audit_id)) + 1,
    deal_id: id, record_id: e.recordId, rule_id: ISSUES[e.type].rule,
    old_value: fix.current, new_value: fix.proposed, approved_by: 'You (demo)', approved_at: now,
  }
  const next = { ...data, audit_log: [...data.audit_log, entry] }
  switch (e.type) {
    case 'unanswered':
      next.quotes = data.quotes.map((q) => (q.quote_id === e.recordId ? { ...q, sent_at: now } : q))
      next.deals = editDeal({ stage: 'quote_sent' })
      break
    case 'stalled':
      next.production_handoffs = data.production_handoffs.map((h) =>
        h.handoff_id === e.recordId ? { ...h, handed_off_at: now, checklist_complete: true } : h)
      next.deals = editDeal({ stage: 'production_handoff' })
      break
    case 'unowned':
      next.tasks = data.tasks.map((t) => (t.task_id === e.recordId ? { ...t, owner_name: e.deal.owner_name } : t))
      break
    case 'lost':
      next.deals = editDeal({ loss_reason: fix.proposed })
      break
    case 'name':
      next.deals = editDeal({ deal_name: fix.proposed })
      break
  }
  return next
}
