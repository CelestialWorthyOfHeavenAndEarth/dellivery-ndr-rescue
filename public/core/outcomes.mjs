// Keep carrier evidence separate from the agent's acknowledged change.
import { log } from './agent.mjs'

export function applyScan(c, shipment, now = Date.now()) {
  if (!c.resolved || c.outcome === 'opt_out' || (shipment.awb && c.awb !== shipment.awb)) return
  const events = Array.isArray(shipment.timeline) ? shipment.timeline : []
  const marker = {
    reattempt: 'REATTEMPT_SCHEDULED',
    address_update: 'ADDRESS_UPDATED',
    prepaid: 'PAYMENT_LINK_SENT',
    rto: 'RTO_CONFIRMED',
  }[c.outcome]
  const start = events.findLastIndex((e) => e.event === marker)
  const later =
    start < 0
      ? events.filter((e) => Date.parse(e.at || e.timestamp) >= c.resolved)
      : events.slice(start + 1)
  const status = shipment.status
  const latest = later.findLast((e) =>
    ['DELIVERED', 'RTO_DELIVERED', 'RETURNED_TO_ORIGIN', 'RTO_COMPLETED'].includes(e.event),
  )?.event
  const terminal = [status, latest].find((s) =>
    ['DELIVERED', 'RTO_DELIVERED', 'RETURNED_TO_ORIGIN', 'RTO_COMPLETED'].includes(s),
  )
  const scan = (c.scan ??= {})
  if (terminal && !scan.final) {
    scan.final = terminal === 'DELIVERED' ? 'delivered' : 'returned'
    log(
      c,
      scan.final === 'delivered' ? 'Carrier confirmed delivery' : 'Carrier confirmed return to origin',
      now,
    )
  }
  if (c.outcome === 'reattempt' && !scan.next) {
    const next = later.find((e) => ['DELIVERED', 'DELIVERY_FAILED'].includes(e.event))
    if (next) scan.next = next.event === 'DELIVERED' ? 'success' : 'failed'
    else if (Number(shipment.attempt_no) === c.attempt + 1 && status === 'DELIVERED')
      scan.next = 'success'
    if (scan.next) log(c, 'Next attempt · ' + scan.next, now)
  }
  if (
    c.outcome === 'prepaid' &&
    !scan.paid &&
    (shipment.payment_status === 'PAID' ||
      later.some((e) => ['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED', 'PAYMENT_SUCCESS'].includes(e.event)))
  ) {
    scan.paid = true
    log(c, 'Payment confirmed by TMS', now)
  }
  scan.checked = now
  delete scan.error
  c.scanDue =
    (scan.final && (c.outcome !== 'prepaid' || scan.paid)) || now - c.resolved >= 14 * 86400000
      ? null
      : now + 6 * 3600000
}

export function impact(rows) {
  const eligible = rows.filter(
    (c) => c.resolved && ['reattempt', 'address_update', 'prepaid', 'rto'].includes(c.outcome),
  )
  const count = (fn) => eligible.filter(fn).length
  const delivered = count((c) => c.scan?.final === 'delivered')
  const returned = count((c) => c.scan?.final === 'returned')
  return {
    delivered,
    returned,
    awaiting: eligible.length - delivered - returned,
    recovered: count((c) => c.scan?.final === 'delivered' && c.outcome !== 'rto'),
    completed: count((c) => c.outcome === 'reattempt' && c.scan?.next),
    successful: count((c) => c.outcome === 'reattempt' && c.scan?.next === 'success'),
    links: count((c) => c.outcome === 'prepaid'),
    paid: count((c) => c.outcome === 'prepaid' && c.scan?.paid),
    errors: count((c) => c.scan?.error),
  }
}
