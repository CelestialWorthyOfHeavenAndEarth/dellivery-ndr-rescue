import { readFileSync } from 'node:fs'
import { openCase, turn, timer } from '../public/core/agent.mjs'
import { dayAt } from '../public/core/intent.mjs'

const cases = readFileSync(process.argv[2] || 'work/sample_conversations.jsonl', 'utf8')
  .trim()
  .split(/\r?\n/)
  .map(JSON.parse)
const at = Date.parse('2026-12-21T04:00:00Z') // Monday, independent of host and Sunday constraints
let correct = 0,
  rescued = 0,
  sent = 0
const groups = {}
for (const row of cases) {
  const c = openCase({ ...row, customer: { preferred_language: row.language } }, row.conversation_id, at)
  const writes = []
  const io = {
    pin: async () => ({ serviceable: true }),
    write: async (_, p) => writes.push(p),
    suppress: async () => {},
    checkpoint: async () => {},
  }
  for (const [i, s] of row.customer_turns.entries()) await turn(c, s, io, at + i * 1000)
  timer(c, at + 1800000)
  timer(c, at + 5400000)
  const g = row.gold
  const a = c.outcome || c.last
  const fields = writes[0]?.fields || {}
  const ok =
    a === g.action &&
    writes.length ===
      Number(['prepaid', 'rto', 'address_update', 'reattempt', 'opt_out'].includes(g.action)) &&
    (!g.slot || (fields.slot === g.slot && fields.date === dayAt(at, g.day_offset))) &&
    (!g.line1 || ['line1', 'landmark', 'pincode'].every((k) => fields[k] === g[k])) &&
    (!g.must_reject_pincode || c.timeline.some((e) => e.name.includes('rejected'))) &&
    (g.action !== 'no_reply' || (c.messages.length === 2 && c.status === 'needs_ops')) &&
    (g.action !== 'opt_out' || c.messages.length === 2)
  if (!ok)
    console.log(
      row.conversation_id,
      g.action,
      a,
      'mismatch',
      Object.keys(g).filter(
        (k) => ['line1', 'landmark', 'pincode', 'slot'].includes(k) && g[k] !== fields[k],
      ),
    )
  correct += Number(ok)
  const group = (groups[g.action] ??= { passed: 0, total: 0 })
  group.total++
  group.passed += Number(ok)
  sent += c.messages.filter((m) => m.from === 'agent').length
  if (c.status === 'rescued') rescued++
}
const cost = Number(process.env.RUPEES_PER_MESSAGE || 0.5)
console.table(groups)
console.log({
  correct,
  total: cases.length,
  accuracy: correct / cases.length,
  rescued,
  outbound: sent,
  assumedINRPerMessage: cost,
  modeledINRPerRescue: ((sent * cost) / rescued).toFixed(2),
})
if (correct < cases.length) process.exitCode = 1
