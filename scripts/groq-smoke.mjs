// Production contract check with fictional data. Never prints model internals or keys.
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'
import { TMS } from '../lib/tms.mjs'
import { dayAt, validDate } from '../public/core/intent.mjs'
const { base, key } = await fixture()
const tms = new TMS(key)
const call = async (path, body) => {
  const res = await fetch(base + '/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(120000),
  })
  assert.ok(res.ok, 'HTTP ' + res.status)
  return res.json()
}
const e = await tms.call(
  '/sandbox/ndr',
  { reason_code: 'CUSTOMER_NOT_REACHABLE', language: 'en', customer_name: 'Demo' },
  crypto.randomUUID(),
)
const { conversation_id } = await call('eval/conversations', { awb: e.awb, tms_api_key: key })
const reply = (text) => call('eval/conversations/' + conversation_id + '/messages', { text })
await reply('Could I settle the bill electronically instead?')
const before = await tms.shipment(e.awb)
assert.equal(before.payment_mode, 'COD', 'No write before confirmation')
const messages = await reply('yes')
assert.match(messages.messages.at(-1)?.text || '', /link/i)
const after = await tms.shipment(e.awb)
assert.equal(after.payment_mode, 'PREPAID_PENDING')
await reply('yes')
const latest = await tms.shipment(e.awb)
assert.equal(
  JSON.stringify(after),
  JSON.stringify(latest),
  'Duplicate confirmation must not write again',
)
console.log(
  'Live Groq paraphrase, separate confirmation, prepaid TMS read-back and duplicate protection OK',
)
// A Saturday's "tomorrow" is correctly rejected by the local Sunday guard.
if (validDate(dayAt(Date.now(), 1), Date.now())) {
  for (const [text, yes, slot] of [
    ['Could the driver swing by the following day after lunch?', 'yes', 'afternoon'],
    ['कल खाने के बाद आना', 'हाँ', 'afternoon'],
    ['நாளை வேலை முடிந்து வரவும்', 'ஆம்', 'evening'],
  ]) {
    const e = await tms.call(
      '/sandbox/ndr',
      {
        reason_code: 'CUSTOMER_NOT_REACHABLE',
        language: 'en',
        customer_name: 'Demo',
      },
      crypto.randomUUID(),
    )
    const c = await call('eval/conversations', { awb: e.awb, tms_api_key: key })
    const endpoint = 'eval/conversations/' + c.conversation_id + '/messages'
    const proposal = await call(endpoint, { text })
    console.log(
      'Slot proposal',
      slot,
      proposal.messages.map((m) => m.text),
    )
    const before = await tms.shipment(e.awb)
    assert.ok(!before.next_attempt?.date, 'No scheduling before confirmation')
    await call(endpoint, { text: yes })
    const after = await tms.shipment(e.awb)
    assert.equal(after.next_attempt?.date, dayAt(Date.now(), 1))
    assert.equal(after.next_attempt?.slot, slot)
  }
  console.log('Live Groq English, Hindi and Tamil slot paraphrases and confirmed TMS schedules OK')
}
