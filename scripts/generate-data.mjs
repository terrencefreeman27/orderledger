// Writes the one fixed synthetic dataset to both places that use it:
//   src/data/dataset.json  (the app's initial state)
//   sql/seed.sql           (the same rows as INSERTs)
// Deterministic: a fixed PRNG seed and a fixed "now", so re-running changes nothing.
import { writeFileSync } from 'node:fs'

const AS_OF = Date.parse('2026-12-18T17:00:00Z')
const root = new URL('../', import.meta.url)

let s = 20261218
function rand() {
  s = (s + 0x6d2b79f5) | 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (min, max) => min + rand() * (max - min)
const pick = (list) => list[Math.floor(rand() * list.length)]
// Timestamps are "hours before now", rounded to the minute.
const ago = (hours) => new Date(AS_OF - Math.round(hours * 60) * 60000).toISOString().replace('.000Z', 'Z')

const REPS = ['Dana Whitfield', 'Marcus Lee', 'Priya Nair', 'Tom Okafor', 'Elena Ruiz']
const PRODUCTS = ['Hoodies', 'Polos', 'Tees', 'Jackets', 'Caps', 'Jerseys', 'Quarter-zips', 'Tote bags']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const NOTES = {
  Price: 'Said another shop came in cheaper per unit.',
  'Chose competitor': 'Already signed with a different printer.',
  Timing: 'Event date moved up; we could not deliver in time.',
  'No budget': 'Budget was cut for this season.',
}
const ACCOUNTS = [
  ['Harbor Rowing Club', 'Sports'], ['Cedar Ridge HOA', 'Community'], ['Northside Brewing', 'Business'],
  ['Lakeview Elementary PTA', 'School'], ['Summit Trail Runners', 'Sports'], ['Bluebird Bakery', 'Business'],
  ['Eastgate Robotics', 'School'], ['Pine Street Church', 'Community'], ['Ironwood CrossFit', 'Sports'],
  ['Riverbend Realty', 'Business'], ['Westfield Marching Band', 'School'], ['Copper Kettle Cafe', 'Business'],
  ['Granite State Climbing', 'Sports'], ['Maple Grove Library', 'Community'], ['Tidewater Sailing', 'Sports'],
  ['Oakmont High Boosters', 'School'], ['Fern & Field Florist', 'Business'], ['Valley Food Bank', 'Community'],
  ['Redstone Cycling', 'Sports'], ['Bright Path Preschool', 'School'], ['Anchor Point Marina', 'Business'],
  ['Hillcrest Volunteer Fire', 'Community'], ['Silver Lake Swim Team', 'Sports'], ['Juniper Yoga Studio', 'Business'],
  ['Fairmont Debate Society', 'School'], ['Prairie Wind Energy', 'Business'], ['Old Mill Theatre', 'Community'],
  ['Kestrel Ultimate', 'Sports'], ['Stonebridge Dental', 'Business'], ['Millbrook Science Club', 'School'],
  ['Union Square Market', 'Community'], ['Coastal Lacrosse', 'Sports'], ['Birchwood Landscaping', 'Business'],
  ['Clearwater Middle School', 'School'], ['Foothills Animal Rescue', 'Community'], ['Quarry Road Hockey', 'Sports'],
].map(([account_name, segment], i) => ({ account_id: `A-${String(i + 1).padStart(3, '0')}`, account_name, segment }))

// One entry per deal, before IDs are assigned. closed / sent / handed are hours before now (null = not yet).
const plans = []
const quoteDelay = () => (rand() < 0.32 ? between(56, 150) : between(6, 42))

for (const age of [216, 150, 122, 98, 77, 63, 52, 30, 14, 5]) {
  plans.push({ stage: 'quote_requested', created: age })
}
for (let i = 0; i < 22; i++) {
  const sent = between(4, 150)
  plans.push({ stage: 'quote_sent', sent, created: sent + quoteDelay() })
}
const won = (closed, handed) => {
  const sent = closed + between(24, 140)
  plans.push({ stage: handed === null ? 'closed_won' : 'production_handoff', closed, handed, sent, created: sent + quoteDelay() })
}
for (const age of [190, 118, 72, 41, 15, 6]) won(age, null) // four stalled past 24h, two still inside it
for (const late of [58, 47, 36, 29]) {
  const closed = between(120, 1500)
  won(closed, closed - late)
}
for (let i = 0; i < 38; i++) {
  const closed = 30 + i * 46 + between(0, 40)
  won(closed, closed - between(5, 22))
}
const LOST = [
  ...Array(9).fill('Price'), ...Array(6).fill('Chose competitor'), ...Array(4).fill('Timing'), ...Array(3).fill('No budget'),
]
for (let i = 0; i < 30; i++) {
  const closed = 40 + ((i * 7) % 30) * 58 + between(0, 50)
  const sent = closed + between(48, 170)
  const reason = LOST[i] ?? pick(Object.keys(NOTES))
  plans.push({ stage: 'closed_lost', closed, sent, created: sent + quoteDelay(), reason, noReason: i >= LOST.length })
}

plans.sort((a, b) => b.created - a.created)

const deals = [], quotes = [], tasks = [], handoffs = []
plans.forEach((p, i) => {
  const n = 1001 + i
  const account = ACCOUNTS[(i * 11) % ACCOUNTS.length]
  const product = pick(PRODUCTS)
  const created_at = ago(p.created)
  const d = new Date(created_at)
  deals.push({
    deal_id: `D-${n}`,
    account_id: account.account_id,
    deal_name: `${account.account_name} — ${product} — ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    product,
    owner_name: REPS[(i * 3 + Math.floor(rand() * 2)) % REPS.length],
    stage: p.stage,
    amount: Math.round(between(60, 820)) * 10,
    created_at,
    closed_at: p.closed === undefined ? null : ago(p.closed),
    loss_reason: p.reason && !p.noReason ? p.reason : null,
    close_note: p.reason ? NOTES[p.reason] : null,
  })
  quotes.push({ quote_id: `Q-${n}`, deal_id: `D-${n}`, requested_at: created_at, sent_at: p.sent === undefined ? null : ago(p.sent) })
  if (p.handed !== undefined) {
    handoffs.push({
      handoff_id: `H-${n}`, deal_id: `D-${n}`,
      handed_off_at: p.handed === null ? null : ago(p.handed),
      checklist_complete: p.handed !== null,
    })
  }
})

// Follow-up tasks: every open sent quote gets one, then closed deals until there are 70.
const TITLES = ['Follow up on quote', 'Confirm artwork', 'Collect size breakdown']
const openSent = deals.filter((d) => d.stage === 'quote_sent')
const closedDeals = deals.filter((d) => d.closed_at)
const taskDeals = [...openSent, ...closedDeals.filter((_, i) => i % 7 !== 3).slice(0, 48)].sort((a, b) => (a.deal_id < b.deal_id ? -1 : 1))
taskDeals.forEach((d) => {
  const sent = Date.parse(quotes.find((q) => q.deal_id === d.deal_id).sent_at)
  const hoursAgo = (AS_OF - sent) / 3600000
  tasks.push({
    task_id: `T-${d.deal_id.slice(2)}`, deal_id: d.deal_id, title: pick(TITLES), owner_name: d.owner_name,
    created_at: ago(hoursAgo - 1), due_at: ago(hoursAgo - 49), completed_at: d.closed_at,
  })
})

// Planted violations: 6 tasks with no owner, 7 malformed deal names.
const oldestFirst = tasks.filter((t) => !t.completed_at)
for (const i of [1, 4, 8, 11, 15, 19]) oldestFirst[i].owner_name = null
const unownedDeals = new Set(tasks.filter((t) => !t.owner_name).map((t) => t.deal_id))
const messy = [
  (a, p) => `${a.toLowerCase()} ${p.toLowerCase()}`,
  (a, p) => `NEW DEAL - ${p}`,
  (a, p) => `Copy of ${a} ${p}`,
  (a, p) => `${a}/${p}/??`,
  (a, p) => `${p} order (use this one)`,
  (a) => `${a} - rush`,
  (a, p) => `${a} — ${p}`,
]
const nameable = [
  ...deals.filter((d) => d.stage === 'production_handoff').filter((_, i) => i % 11 === 5).slice(0, 3),
  ...deals.filter((d) => d.stage === 'closed_lost' && d.loss_reason).filter((_, i) => i % 9 === 4).slice(0, 2),
  ...openSent.filter((d) => !unownedDeals.has(d.deal_id)).slice(2, 4),
]
nameable.forEach((d, i) => {
  d.deal_name = messy[i](ACCOUNTS.find((a) => a.account_id === d.account_id).account_name, d.product)
})

// Three fixes approved before the demo starts, so the audit log is not empty.
const audited = deals.filter((d) => d.stage === 'closed_lost' && d.loss_reason && !nameable.includes(d)).slice(-3)
const audit_log = audited.map((d, i) => ({
  audit_id: i + 1, deal_id: d.deal_id, record_id: d.deal_id, rule_id: 'BR-03',
  old_value: 'No loss reason', new_value: d.loss_reason, approved_by: 'Operations lead',
  approved_at: ago(26 - i * 0.2),
}))

const data = { as_of: ago(0), accounts: ACCOUNTS, deals, quotes, tasks, production_handoffs: handoffs, audit_log }
writeFileSync(new URL('src/data/dataset.json', root), JSON.stringify(data, null, 1) + '\n')

const lit = (v) => (v === null ? 'NULL' : typeof v === 'string' ? `'${v.replaceAll("'", "''")}'` : String(v))
const insert = (table, rows) =>
  `INSERT INTO ${table} (${Object.keys(rows[0]).join(', ')}) VALUES\n${rows.map((r) => `  (${Object.values(r).map(lit).join(', ')})`).join(',\n')};\n`
const tables = ['accounts', 'deals', 'quotes', 'tasks', 'production_handoffs', 'audit_log']
writeFileSync(
  new URL('sql/seed.sql', root),
  `-- Generated by scripts/generate-data.mjs. Synthetic data for the fictional Meridian Custom Apparel.\n-- Same rows as src/data/dataset.json. Run after schema.sql.\n\n${tables.map((t) => insert(t, data[t])).join('\n')}`,
)
console.log(tables.map((t) => `${t}: ${data[t].length}`).join('\n'))
