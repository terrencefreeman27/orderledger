import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { RULES } from '../data/blueprint'
import { describeFix, ISSUES } from '../lib/fixes'
import type { AuditEntry, Dataset, Exception } from '../lib/metrics'
import type { Query } from '../lib/queries'

function Drawer({ className, label, onClose, children }: { className: string; label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const dialog = ref.current!
    const trigger = document.activeElement as HTMLElement | null
    dialog.showModal()
    return () => {
      dialog.close()
      trigger?.focus()
    }
  }, [])

  // showModal makes the page inert; this also keeps Tab from leaving for the browser toolbar.
  const wrapTab = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const items = ref.current!.querySelectorAll<HTMLElement>('button, [tabindex="0"]')
    const first = items[0]
    const last = items[items.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
  }

  return (
    <dialog
      ref={ref} className={`drawer ${className}`} aria-label={label} onKeyDown={wrapTab}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
    >
      <div className="drawer-inner">{children}</div>
    </dialog>
  )
}

export function AuditLine({ entry }: { entry: AuditEntry }) {
  return (
    <>
      <span className="mono">{entry.record_id}</span> · {entry.rule_id} · {entry.old_value} → <strong>{entry.new_value}</strong>
      <span className="muted block">Approved by {entry.approved_by}</span>
    </>
  )
}

export function ReviewDrawer({ exception, initial, audit, onApprove, onClose, onSql }: {
  exception: Exception; initial: Dataset; audit: AuditEntry | undefined
  onApprove: () => void; onClose: () => void; onSql: (name: string) => void
}) {
  const issue = ISSUES[exception.type]
  const fix = describeFix(exception, initial)
  const account = initial.accounts.find((a) => a.account_id === exception.deal.account_id)!
  return (
    <Drawer className="review" label={`Review and fix ${exception.recordId}`} onClose={onClose}>
      <header className="drawer-head">
        <div>
          <h2>Review &amp; fix</h2>
          <p className="muted"><span className="mono">{exception.recordId}</span> · {account.account_name}</p>
        </div>
        <button className="btn" onClick={onClose}>Close</button>
      </header>
      <div className="drawer-body">
        <section>
          <h3>Rule breached</h3>
          <p><strong>{issue.rule}</strong> · {RULES.find((r) => r.id === issue.rule)!.title}</p>
          <button className="link" onClick={(e) => { e.currentTarget.focus(); onSql(issue.check) }}>View SQL</button>
        </section>
        <section className="change">
          <div>
            <h3>Current value</h3>
            <div className="value bad"><strong>{fix.current}</strong><span>{fix.currentDetail}</span></div>
          </div>
          <span className="change-arrow" aria-hidden="true">→</span>
          <div>
            <h3>Proposed fix</h3>
            <div className="value good"><strong>{fix.proposed}</strong><span>{fix.proposedDetail}</span></div>
          </div>
        </section>
        <section>
          <h3>Downstream impact</h3>
          <p>{fix.impact}</p>
        </section>
        <section>
          <h3>Owner</h3>
          <p>{exception.owner ?? <>Unowned → <strong>{exception.deal.owner_name}</strong></>}</p>
        </section>
        <section>
          <h3>What approving changes</h3>
          <p>{fix.effect}</p>
        </section>
        <div role="status">
          {audit && (
            <div className="confirm">
              <strong>Fixed. Added to the audit log.</strong>
              <p><AuditLine entry={audit} /></p>
            </div>
          )}
        </div>
      </div>
      {!audit && (
        <footer className="drawer-foot">
          <button className="btn" onClick={onClose}>Dismiss</button>
          <button className="btn primary" onClick={onApprove}>Approve fix</button>
        </footer>
      )}
    </Drawer>
  )
}

const KEYWORDS = /\b(WITH|SELECT|FROM|JOIN|ON|WHERE|AND|OR|NOT|AS|UNION|ALL|COUNT|SUM|AVG|ROUND|RANK|ROW_NUMBER|COALESCE|NULLIF|EXTRACT|EPOCH|FILTER|OVER|PARTITION|GROUP|ORDER|BY|DESC|IS|NULL|INTERVAL)\b/

function Highlighted({ sql }: { sql: string }) {
  return sql.split(/('[^']*'|--.*|\b[A-Z_]+\b)/).map((part, i) =>
    part.startsWith('--') ? <span key={i} className="sql-comment">{part}</span>
    : !part.startsWith("'") && KEYWORDS.test(part) ? <span key={i} className="sql-keyword">{part}</span>
    : part)
}

export function SqlDrawer({ query, onClose }: { query: Query; onClose: () => void }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const copy = () => navigator.clipboard.writeText(query.sql).then(() => setCopied('yes'), () => setCopied('failed'))
  return (
    <Drawer className="sql" label={`Inspect SQL: ${query.title}`} onClose={onClose}>
      <header className="drawer-head">
        <div>
          <h2>Inspect SQL · {query.title}</h2>
          <p>{query.about}</p>
        </div>
        <div className="drawer-actions">
          <button className="btn" onClick={copy}><span aria-live="polite">{copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Copy failed' : 'Copy'}</span></button>
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </header>
      <div className="drawer-body">
        <p className="sql-tables">Tables used {query.tables.map((t) => <code key={t}>{t}</code>)}</p>
        <pre tabIndex={0}><code><Highlighted sql={query.sql} /></code></pre>
        <p className="sql-note">Runs on the original data for the default view: last 90 days, all reps.</p>
      </div>
    </Drawer>
  )
}
