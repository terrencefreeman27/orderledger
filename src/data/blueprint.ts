export const RULES = [
  { id: 'BR-01', title: 'Every quote request gets a quote within 48 hours', trigger: 'Quote request received', enforcement: 'Alert the deal owner at 24h, escalate to the sales lead at 48h', outcome: 'Zero quotes waiting over 48h' },
  { id: 'BR-02', title: 'Every follow-up task has an owner', trigger: 'Task created', enforcement: 'Owner required on save, defaults to the deal owner', outcome: 'Zero tasks with no owner' },
  { id: 'BR-03', title: 'A lost deal needs a loss reason', trigger: 'Deal moved to Closed Lost', enforcement: 'Loss reason required before the stage can change', outcome: '100% of lost deals have a reason' },
  { id: 'BR-04', title: 'Deal names follow Account — Product — Month Year', trigger: 'Deal created or renamed', enforcement: 'Format checked on save, name suggested from deal fields', outcome: '100% of deal names match the format' },
  { id: 'BR-05', title: 'No handoff without a complete checklist', trigger: 'Deal moved to Closed Won', enforcement: 'Handoff blocked until sizes, artwork, and ship date are filled in', outcome: 'Zero orders sent with missing details' },
  { id: 'BR-06', title: 'Won orders reach production within 24 hours', trigger: 'Deal moved to Closed Won', enforcement: 'Escalate to the operations lead at 24h', outcome: 'On-time handoff at 95% or better' },
]

export interface UatCase { id: string; text: string }
export type Area = 'Quote SLA' | 'Data hygiene' | 'Handoff'
export type UatStatus = 'Pass' | 'Verified'

// Every UAT case below is executed by scripts/check-sql.ts against real Postgres.
// Verified = the matching fix was also approved in the running app and the record cleared.
export const RTM: { rule: string; requirement: string; area: Area; check: string; happy: UatCase; negative: UatCase; status: UatStatus }[] = [
  { rule: 'BR-01', requirement: 'FR-01 Flag quote requests with no quote after 48h', area: 'Quote SLA', check: 'check_unanswered_quotes', happy: { id: 'UAT-01A', text: 'Quote sent at 30h → not flagged' }, negative: { id: 'UAT-01B', text: 'No quote at 49h → flagged' }, status: 'Verified' },
  { rule: 'BR-02', requirement: 'FR-02 Flag follow-up tasks with no owner', area: 'Data hygiene', check: 'check_unowned_tasks', happy: { id: 'UAT-02A', text: 'Task with an owner → not flagged' }, negative: { id: 'UAT-02B', text: 'Task with no owner → flagged' }, status: 'Verified' },
  { rule: 'BR-03', requirement: 'FR-03 Flag lost deals with no loss reason', area: 'Data hygiene', check: 'check_lost_missing_reason', happy: { id: 'UAT-03A', text: 'Lost with a reason → not flagged' }, negative: { id: 'UAT-03B', text: 'Lost with only a note → flagged' }, status: 'Verified' },
  { rule: 'BR-04', requirement: 'FR-04 Flag deal names that break the format', area: 'Data hygiene', check: 'check_malformed_names', happy: { id: 'UAT-04A', text: 'Account — Product — Month Year → not flagged' }, negative: { id: 'UAT-04B', text: 'Month missing → flagged' }, status: 'Verified' },
  { rule: 'BR-05', requirement: 'FR-05 Flag handoffs sent with an incomplete checklist', area: 'Handoff', check: 'check_handoff_checklist', happy: { id: 'UAT-05A', text: 'Sent with checklist complete → not flagged' }, negative: { id: 'UAT-05B', text: 'Sent with checklist incomplete → flagged' }, status: 'Pass' },
  { rule: 'BR-06', requirement: 'FR-06 Flag won orders not in production after 24h', area: 'Handoff', check: 'check_stalled_handoffs', happy: { id: 'UAT-06A', text: 'Still waiting at 23h → not flagged' }, negative: { id: 'UAT-06B', text: 'Still waiting at 25h → flagged' }, status: 'Verified' },
]

export const STAGES = ['Quote requested', 'Quote sent', 'Closed won', 'Production handoff', 'Closed lost']
export const LANES = ['Sales CRM', 'Operations', 'Production']

export interface FlowNode { id: string; lane: number; stage: number; text: string; note?: string; rule?: string }
export type LinkKind = 'side' | 'vertical' | 'over' | 'up'
export interface Link { from: string; to: string; kind: LinkKind; end: 'arrow' | 'many' | 'one'; at?: number }

const flowLink = (from: string, to: string, kind: LinkKind = 'side'): Link => ({ from, to, kind, end: 'arrow' })

export const FLOWS: Record<'before' | 'after', { summary: string; nodes: FlowNode[]; links: Link[] }> = {
  before: {
    summary: 'Before: 6 break points. Nothing tracked time, required an owner, or confirmed that production had the order.',
    nodes: [
      { id: 'b-req', lane: 0, stage: 0, text: 'Request lands in a shared inbox', note: 'No reply deadline' },
      { id: 'b-sent', lane: 0, stage: 1, text: 'Quote emailed, follow-up task logged', note: 'Task often has no owner' },
      { id: 'b-won', lane: 0, stage: 2, text: 'Deal marked won', note: 'Deal named by hand' },
      { id: 'b-lost', lane: 0, stage: 4, text: 'Deal marked lost', note: 'No loss reason' },
      { id: 'b-retype', lane: 1, stage: 2, text: 'Order details retyped into a spreadsheet', note: 'Sizes and artwork missing' },
      { id: 'b-prod', lane: 2, stage: 3, text: 'Production starts when someone notices', note: 'No handoff deadline' },
    ],
    links: [flowLink('b-req', 'b-sent'), flowLink('b-sent', 'b-won'), flowLink('b-sent', 'b-lost', 'over'), flowLink('b-won', 'b-retype', 'vertical'), flowLink('b-retype', 'b-prod')],
  },
  after: {
    summary: 'After: 6 controls added — quote SLA escalation, task owner, required loss reason, name format, handoff checklist, 24h handoff escalation.',
    nodes: [
      { id: 'a-req', lane: 0, stage: 0, text: 'Request logged, 48h clock starts', note: 'Owner alerted at 24h', rule: 'BR-01' },
      { id: 'a-sent', lane: 0, stage: 1, text: 'Quote sent, follow-up task created', note: 'Owner required', rule: 'BR-02' },
      { id: 'a-won', lane: 0, stage: 2, text: 'Deal marked won', note: 'Name format checked', rule: 'BR-04' },
      { id: 'a-lost', lane: 0, stage: 4, text: 'Deal marked lost', note: 'Loss reason required', rule: 'BR-03' },
      { id: 'a-esc', lane: 1, stage: 0, text: 'If late, sales lead steps in', note: 'Escalated at 48h', rule: 'BR-01' },
      { id: 'a-check', lane: 1, stage: 2, text: 'Handoff checklist completed', note: 'Blocks incomplete orders', rule: 'BR-05' },
      { id: 'a-stall', lane: 1, stage: 3, text: 'If late, operations lead steps in', note: 'Escalated at 24h', rule: 'BR-06' },
      { id: 'a-prod', lane: 2, stage: 3, text: 'Production accepts the order' },
    ],
    links: [
      flowLink('a-req', 'a-sent'), flowLink('a-req', 'a-esc', 'vertical'), flowLink('a-sent', 'a-won'), flowLink('a-sent', 'a-lost', 'over'),
      flowLink('a-won', 'a-check', 'vertical'), flowLink('a-check', 'a-prod'), flowLink('a-check', 'a-stall'), flowLink('a-stall', 'a-prod', 'vertical'),
    ],
  },
}

export interface Column { name: string; key?: 'PK' | 'FK'; ref?: string }
const pk = (name: string): Column => ({ name, key: 'PK' })
const fk = (name: string, ref: string): Column => ({ name, key: 'FK', ref })
const cols = (...names: string[]): Column[] => names.map((name) => ({ name }))

// Mirrors sql/schema.sql; scripts/check-sql.ts compares this against the loaded database.
export const TABLES: { name: string; columns: Column[] }[] = [
  { name: 'accounts', columns: [pk('account_id'), ...cols('account_name', 'segment')] },
  { name: 'deals', columns: [pk('deal_id'), fk('account_id', 'accounts'), ...cols('deal_name', 'product', 'owner_name', 'stage', 'amount', 'created_at', 'closed_at', 'loss_reason', 'close_note')] },
  { name: 'quotes', columns: [pk('quote_id'), fk('deal_id', 'deals'), ...cols('requested_at', 'sent_at')] },
  { name: 'tasks', columns: [pk('task_id'), fk('deal_id', 'deals'), ...cols('title', 'owner_name', 'created_at', 'due_at', 'completed_at')] },
  { name: 'production_handoffs', columns: [pk('handoff_id'), fk('deal_id', 'deals'), ...cols('handed_off_at', 'checklist_complete')] },
  { name: 'audit_log', columns: [pk('audit_id'), fk('deal_id', 'deals'), ...cols('record_id', 'rule_id', 'old_value', 'new_value', 'approved_by', 'approved_at')] },
]

export const RELATIONSHIPS: Link[] = [
  { from: 'accounts.account_id', to: 'deals.account_id', kind: 'side', end: 'many' },
  { from: 'deals.deal_id', to: 'quotes.deal_id', kind: 'side', end: 'many' },
  { from: 'deals', to: 'tasks', kind: 'up', end: 'many', at: 0.25 },
  { from: 'deals', to: 'production_handoffs', kind: 'up', end: 'one', at: 0.5 },
  { from: 'deals', to: 'audit_log', kind: 'up', end: 'many', at: 0.75 },
]
