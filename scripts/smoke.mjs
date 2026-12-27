import { TMS } from '../lib/tms.mjs'
import { dayAt, validDate } from '../public/core/intent.mjs'
import assert from 'node:assert/strict'

import { fixture } from './fixture.mjs'
const { base, key } = await fixture()
const tms = new TMS(key)
const run = async (path, body) => {
  const response = await fetch(base + '/api/eval/conversations' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const result = await response.json()
  if (!response.ok) throw Error('HTTP ' + response.status + ' ' + result.error)
  return result
}
const now = Date.now()
const date = [1, 2, 3].map((n) => dayAt(now, n)).find((d) => validDate(d, now))
const flows = [
  ['CUSTOMER_NOT_REACHABLE', [date + ' evening', 'Yes, correct'], 'reattempt'],
  ['ADDRESS_ISSUE', ['Flat 15, Lotus Street, near City Park, pin PIN', 'हाँ, सही है'], 'address_update'],
  ['COD_NOT_READY', ['UPI link bhej do', 'Haan sahi hai'], 'prepaid'],
  ['CUSTOMER_REFUSED', ['நான் இதை ஆர்டர் செய்யவில்லை. ரத்து செய்யுங்கள்.', 'ஆம், சரி'], 'rto'],
  ['FUTURE_DELIVERY_REQUESTED', ['STOP'], 'opt_out'],
]
for (const [reason, messages, type] of flows) {
  const e = await tms.call(
    '/sandbox/ndr',
    { reason_code: reason, language: 'en', customer_name: 'QA' },
    crypto.randomUUID(),
  )
  const start = await run('', { awb: e.awb, tms_api_key: key })
  assert.ok(start.conversation_id)
  assert.ok(
    start.messages[0]?.text,
    'No opening. If this test contact opted out previously, run with --fresh.',
  )
  const send = (text) => run('/' + start.conversation_id + '/messages', { text })
  for (const text of messages) {
    const out = await send(text.replace('PIN', e.address.pincode))
    assert.equal(out.messages.length, type === 'opt_out' ? 0 : 1)
  }
  const after = await tms.shipment(e.awb)
  console.log(
    type,
    after.status,
    after.timeline.map((x) => x.event),
    Object.keys(after.next_attempt || {}),
  )
  if (type === 'reattempt') {
    await send('Yes, correct')
    const duplicate = await tms.shipment(e.awb)
    assert.equal(duplicate.timeline.length, after.timeline.length)
    assert.equal(after.next_attempt?.date, date)
    assert.equal(after.next_attempt?.slot, 'evening')
  }
  if (type === 'prepaid') {
    assert.equal(after.payment_mode.toLowerCase(), 'prepaid_pending')
    assert.ok(after.timeline.some((e) => e.event === 'PAYMENT_LINK_SENT'))
  }
  if (type === 'opt_out') {
    assert.ok(after.opted_out)
    const sibling = await tms.call(
      '/sandbox/ndr',
      { reason_code: 'ADDRESS_ISSUE', language: 'en', customer_name: 'QA second order' },
      crypto.randomUUID(),
    )
    if (sibling.customer.phone === e.customer.phone) {
      const blocked = await run('', { awb: sibling.awb, tms_api_key: key })
      assert.deepEqual(blocked.messages, [])
      console.log('STOP suppressed a new shipment for the same contact')
    }
  }
  if (type === 'address_update') assert.ok(after.address.line1 === 'Flat 15, Lotus Street')
  if (type === 'rto') assert.match(after.status, /rto|return/i)
}
