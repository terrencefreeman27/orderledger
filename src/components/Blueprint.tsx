import { useState } from 'react'
import { FLOWS, LANES, RELATIONSHIPS, RTM, RULES, STAGES, TABLES, type Area, type UatStatus } from '../data/blueprint'
import type { Query } from '../lib/queries'
import { Connectors } from './Connectors'
import { Pill } from './Operations'

const AREAS: Area[] = ['Quote SLA', 'Data hygiene', 'Handoff']

export function Blueprint({ queries, onSql }: { queries: Query[]; onSql: (name: string) => void }) {
  return (
    <>
      <div className="page-head">
        <h1>System Blueprint</h1>
        <p className="muted">How orders moved before, the rules and data model that fix it, and the tests that prove each rule works.</p>
      </div>
      <ProcessMap />
      <div className="halves">
        <section className="card flush">
          <div className="card-head"><h2>Business rules</h2><span className="muted">BRD summary</span></div>
          <ol className="rules">
            {RULES.map((r) => (
              <li key={r.id}>
                <span className="mono muted">{r.id}</span>
                <div>
                  <h3>{r.title}</h3>
                  <dl>
                    <dt>Trigger</dt><dd>{r.trigger}</dd>
                    <dt>Enforcement</dt><dd>{r.enforcement}</dd>
                    <dt>Outcome</dt><dd>{r.outcome}</dd>
                  </dl>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className="card">
          <div className="card-head"><h2>Data model</h2><span className="muted">6 tables, normalized</span></div>
          <div className="erd">
            <Connectors links={RELATIONSHIPS} />
            {TABLES.map((t) => (
              <div key={t.name} className="entity" data-box data-node={t.name}>
                <h3 className="mono">{t.name}</h3>
                <ul>
                  {t.columns.map((c) => (
                    <li key={c.name} className="mono" data-node={`${t.name}.${c.name}`}>
                      <span>{c.name}{c.ref && <span className="ref"> → {c.ref}</span>}</span>
                      {c.key && <span className={`key-pill ${c.key.toLowerCase()}`}>{c.key}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="muted small erd-note">Each deal belongs to one account and can have many quotes, tasks, and audit entries, but only one production handoff.</p>
        </section>
      </div>
      <Traceability queries={queries} onSql={onSql} />
    </>
  )
}

function ProcessMap() {
  const [view, setView] = useState<'before' | 'after'>('before')
  const flow = FLOWS[view]
  return (
    <section className="card">
      <div className="card-head">
        <h2>Process map</h2>
        <div className="segmented" role="group" aria-label="Process map version">
          <button aria-pressed={view === 'before'} onClick={() => setView('before')}>Before (AS-IS)</button>
          <button aria-pressed={view === 'after'} onClick={() => setView('after')}>After (TO-BE)</button>
        </div>
      </div>
      <p className={`banner ${view}`} role="status">{flow.summary}</p>
      <div className={`flow ${view}`} key={view}>
        <Connectors links={flow.links} />
        <div className="lane stages-head" aria-hidden="true"><span />{STAGES.map((s) => <span key={s}>{s}</span>)}</div>
        {LANES.map((lane, li) => (
          <div className="lane" key={lane}>
            <h3>{lane}</h3>
            {flow.nodes.filter((n) => n.lane === li).map((n) => (
              <div key={n.id} className="node" data-node={n.id} style={{ gridColumn: n.stage + 2 }}>
                <span className="node-stage">{STAGES[n.stage]}</span>
                <span>{n.text}</span>
                {n.note && (view === 'before'
                  ? <span className="break">✕ {n.note}</span>
                  : <span className="control"><span className="control-tag">Control {n.rule}</span>{n.note}</span>)}
              </div>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}

function Traceability({ queries, onSql }: { queries: Query[]; onSql: (name: string) => void }) {
  const [area, setArea] = useState<Area | null>(null)
  const [status, setStatus] = useState<UatStatus | ''>('')
  const rows = RTM.filter((r) => (!area || r.area === area) && (!status || r.status === status))
  return (
    <section className="card flush">
      <div className="card-head">
        <h2>Requirements traceability &amp; UAT</h2>
        <span className="muted">{rows.length} {rows.length === 1 ? 'rule' : 'rules'} · {rows.length * 2} test cases</span>
      </div>
      <div className="rtm-filters">
        <div className="chips" role="group" aria-label="Filter by area">
          {[null, ...AREAS].map((a) => (
            <button key={a ?? 'All'} className={`chip ${area === a ? 'active' : ''}`} aria-pressed={area === a} onClick={() => setArea(a)}>{a ?? 'All'}</button>
          ))}
        </div>
        <label className="select">Status
          <select value={status} onChange={(e) => setStatus(e.target.value as UatStatus | '')}>
            <option value="">All</option><option>Pass</option><option>Verified</option>
          </select>
        </label>
      </div>
      {rows.length === 0 ? <p className="empty muted">No rules match these filters.</p> : (
        <table className="data rtm">
          <thead><tr><th>Rule</th><th>Functional requirement</th><th>SQL audit check</th><th>UAT · happy path</th><th>UAT · negative or edge</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.rule}>
                <td data-label="Rule" className="mono">{r.rule}</td>
                <td data-label="Requirement">{r.requirement}</td>
                <td data-label="SQL check"><button className="link" onClick={(e) => { e.currentTarget.focus(); onSql(r.check) }}>{queries.find((q) => q.name === r.check)!.title}</button></td>
                {[r.happy, r.negative].map((c, i) => (
                  <td key={c.id} data-label={i ? 'Negative' : 'Happy path'}><span><span className="mono muted small block">{c.id}</span>{c.text}</span></td>
                ))}
                <td data-label="Status"><Pill tone="good">{r.status}</Pill></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="muted small rtm-note">Pass: both cases run against PostgreSQL in the automated SQL check. Verified: also confirmed by approving a fix in this app.</p>
    </section>
  )
}
