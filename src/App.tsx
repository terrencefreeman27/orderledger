import { useEffect, useReducer, useState } from 'react'
import queriesFile from '../sql/queries.sql?raw'
import { Blueprint } from './components/Blueprint'
import { ReviewDrawer, SqlDrawer } from './components/Drawers'
import { Operations } from './components/Operations'
import dataset from './data/dataset.json'
import { applyFix } from './lib/fixes'
import { DEFAULT_FILTERS, type Dataset, type Exception, type Filters, type KpiKey } from './lib/metrics'
import { parseQueries } from './lib/queries'

const INITIAL = dataset as Dataset
const QUERIES = parseQueries(queriesFile)
const REPS = [...new Set(INITIAL.deals.map((d) => d.owner_name))].sort()

interface Ledger { data: Dataset; fixed: string[] }
const START: Ledger = { data: INITIAL, fixed: [] }

function ledger(state: Ledger, action: Exception | 'reset'): Ledger {
  if (action === 'reset') return START
  if (state.fixed.includes(action.id)) return state // approving twice changes nothing
  return { data: applyFix(state.data, action), fixed: [...state.fixed, action.id] }
}

type Tab = 'operations' | 'blueprint'
const currentTab = (): Tab => (location.pathname.startsWith('/blueprint') ? 'blueprint' : 'operations')

export function App() {
  const [{ data, fixed }, dispatch] = useReducer(ledger, START)
  const [tab, setTab] = useState(currentTab)
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS)
  const [kpi, setKpi] = useState<KpiKey | null>(null)
  const [reviewing, setReviewing] = useState<Exception | null>(null)
  const [sqlName, setSqlName] = useState<string | null>(null)

  useEffect(() => {
    const sync = () => setTab(currentTab())
    addEventListener('popstate', sync)
    return () => removeEventListener('popstate', sync)
  }, [])

  const go = (next: Tab) => {
    if (next === tab) return
    history.pushState(null, '', next === 'blueprint' ? '/blueprint' : '/')
    setTab(next)
  }
  const reset = () => { dispatch('reset'); setFilters(DEFAULT_FILTERS); setKpi(null) }
  const query = QUERIES.find((q) => q.name === sqlName)

  return (
    <>
      <header className="topbar">
        <div className="brand"><strong>OrderLedger</strong><span className="muted">Quote-to-Production SLA &amp; CRM Audit</span></div>
        <nav className="segmented" aria-label="Views">
          <button aria-current={tab === 'operations' ? 'page' : undefined} onClick={() => go('operations')}>Operations</button>
          <button aria-current={tab === 'blueprint' ? 'page' : undefined} onClick={() => go('blueprint')}>System Blueprint</button>
        </nav>
        <div className="controls">
          <label className="select">Period
            <select value={filters.days} onChange={(e) => setFilters({ ...filters, days: Number(e.target.value) })}>
              {[30, 60, 90].map((d) => <option key={d} value={d}>Last {d} days</option>)}
            </select>
          </label>
          <label className="select">Rep
            <select value={filters.rep ?? ''} onChange={(e) => setFilters({ ...filters, rep: e.target.value || null })}>
              <option value="">All reps</option>
              {REPS.map((r) => <option key={r}>{r}</option>)}
            </select>
          </label>
          <span className="demo-label">Demo · Synthetic data</span>
          <button className="btn" onClick={reset}>Reset demo data</button>
        </div>
      </header>
      <main>
        {tab === 'operations' ? (
          <Operations data={data} initial={INITIAL} fixed={fixed} filters={filters} kpi={kpi} onKpi={setKpi} reviewing={reviewing} onReview={setReviewing} onSql={setSqlName} />
        ) : (
          <Blueprint queries={QUERIES} onSql={setSqlName} />
        )}
        <p className="muted small page-foot">Meridian Custom Apparel is a fictional company. Data is frozen at Dec 18, 2026, 5:00 PM UTC.{tab === 'blueprint' && ' Period and rep filters apply to the Operations tab.'}</p>
      </main>
      {reviewing && (
        <ReviewDrawer
          key={reviewing.id} exception={reviewing} initial={INITIAL}
          audit={fixed.includes(reviewing.id) ? data.audit_log[INITIAL.audit_log.length + fixed.indexOf(reviewing.id)] : undefined}
          onApprove={() => dispatch(reviewing)} onClose={() => setReviewing(null)} onSql={setSqlName}
        />
      )}
      {query && <SqlDrawer query={query} onClose={() => setSqlName(null)} />}
    </>
  )
}
