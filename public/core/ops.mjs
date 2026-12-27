import { log, message } from './agent.mjs'
import { promise } from './intent.mjs'

export function operate(c, op, text = '', now = Date.now()) {
  if (c.pending || c.resolved || ['closed', 'opted_out'].includes(c.status))
    return 'Conversation is closed or syncing'
  if (op === 'take') {
    c.status = 'human'
    c.due = null
    c.draft = {}
    log(c, 'Operator took over', now)
  } else if (c.status !== 'human') return 'Take over first'
  else if (op === 'release') {
    c.status = 'active'
    log(c, 'Agent resumed', now)
  } else if (op === 'reply') {
    if (
      !text.trim() ||
      text.length > 1000 ||
      promise.test(text) ||
      /\bfree\b|\bOTP\b|https?:|\d+%|फ्री|guarantee|waive/i.test(text)
    )
      return 'Only delivery assistance is allowed'
    message(c, 'ops', text.trim(), now)
  } else if (op === 'close') {
    c.status = 'closed'
    log(c, 'Closed by operator', now)
  } else return 'Unknown operation'
}

export function metrics(rows) {
  const contacted = rows.filter((c) => c.messages.some((m) => m.from !== 'customer')).length
  const finished = rows.filter((c) => ['rescued', 'returned'].includes(c.status))
  const rescued = finished.filter((c) => c.status === 'rescued').length
  const times = finished.map((c) => c.resolved - c.created).sort((a, b) => a - b)
  const n = times.length
  const median = n ? (times[Math.floor(n / 2)] + times[Math.floor((n - 1) / 2)]) / 2 : null
  const outbound = rows.reduce(
    (sum, c) => sum + c.messages.filter((m) => m.from !== 'customer').length,
    0,
  )
  return {
    contacted,
    resolved: n,
    rescued,
    median,
    outbound,
    rate: contacted ? Math.round((100 * rescued) / contacted) : 0,
  }
}
