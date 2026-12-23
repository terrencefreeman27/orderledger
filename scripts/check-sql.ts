// Loads schema + seed into PGlite (PostgreSQL compiled to WASM), runs every query in
// sql/queries.sql, and compares the results with the functions the app itself uses.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { RTM, TABLES } from '../src/data/blueprint.ts'
import { ISSUES } from '../src/lib/fixes.ts'
import { DEFAULT_FILTERS, getExceptions, getKpis, getLostCauses, getStages, type Dataset, type IssueType } from '../src/lib/metrics.ts'
import { parseQueries } from '../src/lib/queries.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const data: Dataset = JSON.parse(read('src/data/dataset.json'))
const queries = parseQueries(read('sql/queries.sql'))

const db = new PGlite()
await db.exec(read('sql/schema.sql'))
await db.exec(read('sql/seed.sql'))
console.log((await db.query<{ version: string }>('SELECT version()')).rows[0].version, '\n')

type Row = Record<string, unknown>
const run = async (name: string) => {
  const query = queries.find((q) => q.name === name)
  assert(query, `No query named ${name}`)
  return (await db.query<Row>(query.sql)).rows
}

let failures = 0
const compare = (label: string, sql: unknown, app: unknown) => {
  let ok = true
  try { assert.deepEqual(sql, app) } catch { ok = false; failures++ }
  const show = (v: unknown) => (Array.isArray(v) ? `${v.length} rows` : String(v))
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label.padEnd(44)} SQL ${show(sql).padEnd(10)} App ${show(app)}`)
  if (!ok) console.log('  SQL:', JSON.stringify(sql), '\n  App:', JSON.stringify(app))
}

const ran = new Set<string>()
for (const q of queries) { await run(q.name); ran.add(q.name) }
console.log(`Ran ${ran.size} of ${queries.length} queries without error\n`)

console.log('Dataset and schema')
for (const table of TABLES) {
  const rows = (await db.query<Row>(`SELECT COUNT(*) AS n FROM ${table.name}`)).rows
  compare(`${table.name} record count`, Number(rows[0].n), (data[table.name as keyof Dataset] as unknown[]).length)
}
const columns = (await db.query<Row>(
  `SELECT table_name || '.' || column_name AS col FROM information_schema.columns WHERE table_schema = 'public' ORDER BY 1`)).rows
compare('ERD columns match the schema', columns.map((c) => c.col).sort(), TABLES.flatMap((t) => t.columns.map((c) => `${t.name}.${c.name}`)).sort())

console.log('\nKPIs')
const kpis = getKpis(data, DEFAULT_FILTERS)
compare('Quotes over 48h SLA', Number((await run('kpi_quotes_over_sla'))[0].quotes_over_sla), kpis.quotes)
compare('On-time production handoff %', Number((await run('kpi_on_time_handoff'))[0].on_time_pct), kpis.handoff)
compare('Revenue at risk $', Number((await run('kpi_revenue_at_risk'))[0].revenue_at_risk), kpis.revenue)
compare('CRM data hygiene score %', Number((await run('kpi_hygiene_score'))[0].hygiene_pct), kpis.hygiene)

console.log('\nCharts')
compare('Stage bottleneck',
  (await run('stage_bottleneck')).map((r) => [Number(r.step), Number(r.avg_hours), Number(r.target_hours), Number(r.waiting_over_target)]),
  getStages(data, DEFAULT_FILTERS).map((s) => [s.step, s.avgHours, s.target, s.waitingOver]))
compare('Lost-deal causes',
  (await run('lost_deal_causes')).map((r) => [r.cause, Number(r.lost_deals), Number(r.share_pct)]),
  getLostCauses(data, DEFAULT_FILTERS).map((c) => [c.cause, c.count, c.share]))

console.log('\nExceptions')
const exceptions = getExceptions(data, DEFAULT_FILTERS)
compare('Exception queue (same records, same order)', (await run('exception_queue')).map((r) => r.record_id), exceptions.map((e) => e.recordId))
for (const type of Object.keys(ISSUES) as IssueType[]) {
  compare(ISSUES[type].label,
    (await run(ISSUES[type].check)).map((r) => r.record_id),
    exceptions.filter((e) => e.type === type).map((e) => e.recordId))
}
compare('Handoffs with an incomplete checklist', (await run('check_handoff_checklist')).length, 0)

// UAT: insert one record per case, run the audit check, expect it flagged or not, roll back.
console.log('\nUAT cases')
const hoursAgo = (h: number) => `demo_now() - INTERVAL '${h} hours'`
const deal = (stage: string, closed: string, reason = 'NULL', name = 'Harbor Rowing Club — Tees — Dec 2026') =>
  `INSERT INTO deals VALUES ('UAT', 'A-001', '${name}', 'Tees', 'Dana Whitfield', '${stage}', 100, ${hoursAgo(200)}, ${closed}, ${reason}, 'Too expensive');`
const quote = (requested: number, sent: string) => deal('quote_requested', 'NULL') + `INSERT INTO quotes VALUES ('UAT', 'UAT', ${hoursAgo(requested)}, ${sent});`
const task = (owner: string) => deal('quote_sent', 'NULL') + `INSERT INTO tasks VALUES ('UAT', 'UAT', 'Follow up', ${owner}, ${hoursAgo(5)}, demo_now(), NULL);`
const handoff = (won: number, handed: string, done: boolean) => deal('closed_won', hoursAgo(won)) + `INSERT INTO production_handoffs VALUES ('UAT', 'UAT', ${handed}, ${done});`
const setup: Record<string, string> = {
  'UAT-01A': quote(60, hoursAgo(30)),
  'UAT-01B': quote(49, 'NULL'),
  'UAT-02A': task(`'Dana Whitfield'`),
  'UAT-02B': task('NULL'),
  'UAT-03A': deal('closed_lost', hoursAgo(5), `'Price'`),
  'UAT-03B': deal('closed_lost', hoursAgo(5)),
  'UAT-04A': deal('quote_sent', 'NULL'),
  'UAT-04B': deal('quote_sent', 'NULL', 'NULL', 'Harbor Rowing Club — Tees'),
  'UAT-05A': handoff(10, hoursAgo(1), true),
  'UAT-05B': handoff(10, hoursAgo(1), false),
  'UAT-06A': handoff(23, 'NULL', false),
  'UAT-06B': handoff(25, 'NULL', false),
}
for (const row of RTM) {
  for (const [uat, expected] of [[row.happy, false], [row.negative, true]] as const) {
    await db.exec('BEGIN')
    await db.exec(setup[uat.id])
    const flagged = (await run(row.check)).some((r) => r.record_id === 'UAT')
    await db.exec('ROLLBACK')
    if (flagged !== expected) failures++
    console.log(`${flagged === expected ? 'PASS' : 'FAIL'}  ${uat.id}  ${uat.text}`)
  }
}

await db.close()
console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed')
process.exitCode = failures ? 1 : 0
