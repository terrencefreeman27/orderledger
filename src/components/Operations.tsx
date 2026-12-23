import { useState } from 'react'
import { formatAge, ISSUES } from '../lib/fixes'
import { getExceptions, getKpiHistory, getLostCauses, getStages, KPI_ISSUES, NO_REASON, type Dataset, type Exception, type Filters, type KpiKey, type Kpis, type Stage } from '../lib/metrics'
import { AuditLine } from './Drawers'

const PAGE = 12
const STAGE_LABEL: Record<Stage, string> = {
  quote_requested: 'Quote requested', quote_sent: 'Quote sent', closed_won: 'Closed won',
  production_handoff: 'Production handoff', closed_lost: 'Closed lost',
}
const money = (n: number) => `$${n.toLocaleString('en-US')}`
const pct = (n: number | null) => (n === null ? '—' : `${n.toFixed(1)}%`)
const signed = (n: number, format: (n: number) => string) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${format(Math.abs(n))}`
const points = (n: number) => signed(n, (v) => `${v.toFixed(1)} pts`)
const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })

type Tone = 'bad' | 'warn' | 'good' | 'neutral'
interface Card { label: string; sql: string; value: (k: Kpis) => string; target: string; pill: (k: Kpis, open: number) => [Tone, string]; change: (n: number) => string }

const againstTarget = (value: number | null, target: number, missed: Tone): [Tone, string] =>
  value === null ? ['neutral', 'No data'] : value >= target ? ['good', 'On target'] : [missed, `${points(value - target)} vs target`]

const CARDS: Record<KpiKey, Card> = {
  quotes: {
    label: 'Quotes over 48h SLA', sql: 'kpi_quotes_over_sla', target: 'Target 0', value: (k) => String(k.quotes),
    pill: (k) => (k.quotes ? ['bad', `${k.quotes} over target`] : ['good', 'On target']), change: (n) => signed(n, String),
  },
  handoff: {
    label: 'On-time production handoff %', sql: 'kpi_on_time_handoff', target: 'Target 95%', value: (k) => pct(k.handoff),
    pill: (k) => againstTarget(k.handoff, 95, 'bad'), change: points,
  },
  revenue: {
    label: 'Revenue at risk', sql: 'kpi_revenue_at_risk', target: 'Target $0', value: (k) => money(k.revenue),
    pill: (k, open) => (k.revenue ? ['bad', `${open} stuck ${open === 1 ? 'order' : 'orders'}`] : ['good', 'On target']), change: (n) => signed(n, money),
  },
  hygiene: {
    label: 'CRM data hygiene score', sql: 'kpi_hygiene_score', target: 'Target 98%', value: (k) => pct(k.hygiene),
    pill: (k) => againstTarget(k.hygiene, 98, 'warn'), change: points,
  },
}

export function Pill({ tone, children }: { tone: Tone; children: string }) {
  return <span className={`pill ${tone}`}>{children}</span>
}

export function SqlLink({ name, about, onSql }: { name: string; about: string; onSql: (name: string) => void }) {
  return (
    <button className="link sql-link" aria-label={`View SQL for ${about}`} onClick={(e) => { e.currentTarget.focus(); onSql(name) }}>
      View SQL
    </button>
  )
}

function Sparkline({ values }: { values: (number | null)[] }) {
  const known = values.filter((v) => v !== null)
  if (known.length < 2) return <svg className="spark" aria-hidden="true" />
  const min = Math.min(...known)
  const range = Math.max(...known) - min || 1
  const points = values.flatMap((v, i) => (v === null ? [] : [`${(i / (values.length - 1)) * 100},${30 - ((v - min) / range) * 28}`]))
  return (
    <svg className="spark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points.join(' ')} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

export function Operations({ data, initial, fixed, filters, kpi, onKpi, reviewing, onReview, onSql }: {
  data: Dataset; initial: Dataset; fixed: string[]; filters: Filters
  kpi: KpiKey | null; onKpi: (kpi: KpiKey | null) => void
  reviewing: Exception | null; onReview: (e: Exception) => void; onSql: (name: string) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const history = getKpiHistory(data, filters)
  const now = history[history.length - 1]
  const stages = getStages(data, filters)
  const causes = getLostCauses(data, filters)
  const lostTotal = causes.reduce((sum, c) => sum + c.count, 0)

  // Fixed records stay listed (marked Fixed), so rows come from the initial data.
  const inView = (e: Exception) => !kpi || KPI_ISSUES[kpi].includes(e.type)
  const open = getExceptions(data, filters)
  const rows = getExceptions(initial, filters).filter(inView)
  const shown = showAll ? rows : rows.slice(0, PAGE)
  const accounts = new Map(data.accounts.map((a) => [a.account_id, a.account_name]))

  const scale = Math.max(...stages.map((s) => Math.max(s.avgHours ?? 0, s.target))) * 1.08
  const worst = stages.filter((s) => s.avgHours !== null).sort((a, b) => b.avgHours! / b.target - a.avgHours! / a.target)[0]

  return (
    <>
      <div className="page-head">
        <h1>Operations</h1>
        <p className="muted">Where orders get stuck between quote and production, and the records that need fixing today.</p>
      </div>

      <section className="kpis" aria-label="Key numbers">
        {(Object.keys(CARDS) as KpiKey[]).map((key) => {
          const card = CARDS[key]
          const [tone, text] = card.pill(now, open.filter((e) => KPI_ISSUES[key].includes(e.type)).length)
          const before = history[0][key]
          const current = now[key]
          return (
            <article key={key} className={`card kpi ${kpi === key ? 'selected' : ''}`}>
              <div className="kpi-top">
                <button className="kpi-button" aria-pressed={kpi === key} onClick={() => onKpi(kpi === key ? null : key)}>{card.label}</button>
                <SqlLink name={card.sql} about={card.label} onSql={onSql} />
              </div>
              <div className="kpi-main">
                <span className="kpi-value">{card.value(now)}</span>
                <Pill tone={tone}>{text}</Pill>
              </div>
              <p className="kpi-context">
                {card.target}{before !== null && current !== null && <> · {card.change(current - before)} vs 30 days ago</>}
              </p>
              <Sparkline values={history.map((h) => h[key])} />
            </article>
          )
        })}
      </section>

      <div className="charts">
        <section className="card">
          <div className="card-head">
            <h2>Where orders stall</h2>
            <SqlLink name="stage_bottleneck" about="where orders stall" onSql={onSql} />
          </div>
          <p className="muted">
            {worst && worst.avgHours! > worst.target
              ? <>Biggest bottleneck: <strong>{worst.label}</strong>, averaging {worst.avgHours}h against a {worst.target}h target.</>
              : 'Every stage is within its target on average.'}
          </p>
          <ul className="legend" aria-hidden="true">
            <li><i className="key accent" />Average hours</li>
            <li><i className="key over" />Over target</li>
            <li><i className="key tick" />SLA target</li>
          </ul>
          <ul className="stages">
            {stages.map((s) => {
              const avg = s.avgHours ?? 0
              return (
                <li key={s.step}>
                  <div>
                    <span className="stage-name">{s.label}</span>
                    <span className="muted small block">{s.waitingOver ? `${s.waitingOver} waiting past target now` : 'None waiting past target'}</span>
                  </div>
                  <div className="track tall" aria-hidden="true">
                    <span className="bar" style={{ width: `${(Math.min(avg, s.target) / scale) * 100}%` }} />
                    {avg > s.target && <span className="bar over" style={{ left: `${(s.target / scale) * 100}%`, width: `${((avg - s.target) / scale) * 100}%` }} />}
                    <span className="target" style={{ left: `${(s.target / scale) * 100}%` }} />
                  </div>
                  <span className="figure"><strong>{s.avgHours === null ? '—' : `${s.avgHours}h`}</strong> <span className="muted">/ {s.target}h</span></span>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="card">
          <div className="card-head">
            <h2>Why deals were lost</h2>
            <SqlLink name="lost_deal_causes" about="why deals were lost" onSql={onSql} />
          </div>
          <p className="muted">{lostTotal} lost {lostTotal === 1 ? 'deal' : 'deals'}</p>
          <ul className="causes">
            {causes.map((c) => (
              <li key={c.cause} className={c.cause === NO_REASON ? 'missing' : ''}>
                <span>{c.cause}</span>
                <span className="figure">{c.count} · {Math.round(c.share)}%</span>
                <div className="track" aria-hidden="true"><span className="bar" style={{ width: `${(c.count / Math.max(...causes.map((x) => x.count))) * 100}%` }} /></div>
              </li>
            ))}
          </ul>
          {causes[0]?.cause === NO_REASON && (
            <p className="data-problem">“No reason given” is a data problem: nobody recorded why {causes[0].count === 1 ? 'this deal was' : 'these deals were'} lost.</p>
          )}
        </section>
      </div>

      <section className="card flush" aria-labelledby="queue-title">
        <div className="card-head">
          <div className="queue-title">
            <h2 id="queue-title">Exception queue</h2>
            <span className="muted" role="status">{open.filter(inView).length} open</span>
            {kpi && (
              <button className="chip active" onClick={() => onKpi(null)}>Filter: {CARDS[kpi].label} <span aria-hidden="true">✕</span><span className="sr-only">(clear)</span></button>
            )}
          </div>
          <SqlLink name="exception_queue" about="the exception queue" onSql={onSql} />
        </div>
        {rows.length === 0 ? (
          <p className="empty muted">No flagged records for this view. Try a longer period or all reps.</p>
        ) : (
          <table className="data queue">
            <thead>
              <tr><th>Record</th><th>Account</th><th>Issue</th><th>Stage</th><th className="num">Age</th><th className="num">Amount</th><th>Owner</th><th>Status</th></tr>
            </thead>
            <tbody>
              {shown.map((e) => {
                const isFixed = fixed.includes(e.id)
                const deal = data.deals.find((d) => d.deal_id === e.deal.deal_id)!
                const owner = isFixed ? deal.owner_name : e.owner
                return (
                  <tr key={e.id} className={reviewing?.id === e.id ? 'selected' : ''} onClick={(ev) => {
                    ev.currentTarget.querySelector('button')!.focus() // so focus returns here when the drawer closes
                    onReview(e)
                  }}>
                    <td data-label="Record"><button className="link mono" aria-label={`Review ${e.recordId}`}>{e.recordId}</button></td>
                    <td data-label="Account">{accounts.get(deal.account_id)}</td>
                    <td data-label="Issue">{ISSUES[e.type].label}</td>
                    <td data-label="Stage">{STAGE_LABEL[deal.stage]}</td>
                    <td data-label="Age" className="num">{formatAge(e.ageHours)}</td>
                    <td data-label="Amount" className="num">{money(deal.amount)}</td>
                    <td data-label="Owner">
                      <span className="owner">
                        <span className={`avatar ${owner ? '' : 'none'}`} aria-hidden="true">{owner ? owner.split(' ').map((w) => w[0]).join('') : '—'}</span>
                        {owner ?? <Pill tone="warn">Unowned</Pill>}
                      </span>
                    </td>
                    <td data-label="Status">{isFixed ? <Pill tone="good">Fixed</Pill> : KPI_ISSUES.revenue.includes(e.type) ? <Pill tone="bad">Overdue</Pill> : <Pill tone="warn">Needs fix</Pill>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        {rows.length > PAGE && (
          <div className="card-foot">
            <button className="btn" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show fewer' : `Show all ${rows.length} records`}</button>
          </div>
        )}
      </section>

      <section className="card flush">
        <div className="card-head">
          <h2>Audit log</h2>
          <span className="muted">{data.audit_log.length} approved fixes</span>
        </div>
        <ol className="audit">
          {data.audit_log.toReversed().map((entry) => (
            <li key={entry.audit_id}>
              <div><AuditLine entry={entry} /></div>
              <time className="muted" dateTime={entry.approved_at}>{DATE.format(new Date(entry.approved_at))} UTC</time>
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}
