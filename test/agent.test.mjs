import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openCase, timer, turn, deliver, brands } from '../public/core/agent.mjs'
import { operate, metrics } from '../public/core/ops.mjs'
import { validDate, dayAt, timing } from '../public/core/intent.mjs'
import { TMS, reserveMinute } from '../lib/tms.mjs'

const t = Date.parse('2026-12-21T05:00:00Z')
const event = {
  awb: 'QA001',
  ndr_id: 'a1',
  brand: 'Pilot',
  reason_code: 'CUSTOMER_NOT_REACHABLE',
  city: 'Delhi',
  customer: { name: 'Test', phone: '1234567890' },
}
function harness() {
  const c = openCase(event, 'test', t)
  const writes = [],
    snapshots = []
  const io = {
    pin: async (code) => ({ serviceable: code === '110001' }),
    suppress: async () => {},
    checkpoint: async (c) => snapshots.push(structuredClone(c)),
    write: async (_, p) => writes.push(p),
  }
  const send = (s, at = t) => turn(c, s, io, at)
  return { c, writes, io, snapshots, send }
}

test('IST date rolls over at 18:30 UTC, with an inclusive three-day horizon and no Sunday', () => {
  const sat = Date.parse('2026-12-26T18:29:59Z')
  assert.equal(dayAt(sat), '2026-12-26')
  assert.equal(dayAt(sat + 1000), '2026-12-27')
  for (const i of [-1, 1, 4]) assert.equal(validDate(dayAt(sat, i), sat), false)
  for (const i of [0, 2, 3]) assert.equal(validDate(dayAt(sat, i), sat), true)
  assert.equal(timing('நாளை மாலை', t).slot, 'evening')
})
test('slot changes supersede an earlier draft and require a fresh yes', async () => {
  const { c, writes, send } = harness()
  await send('Tomorrow morning')
  await send('Actually make it evening')
  assert.equal(writes.length, 0)
  assert.equal(c.draft.slot, 'evening')
  await send('Yes')
  await send('yes')
  assert.equal(writes.length, 1)
  assert.equal(writes[0].fields.date, '2026-12-22')
  assert.equal(c.status, 'rescued')
})
test('expired and invalid drafts never trigger writes', async () => {
  const { send, writes } = harness()
  await send('Today afternoon')
  await send('Yes', t + 86400000)
  await send('Sunday morning')
  await send('OK')
  await send('in four days')
  await send('yes')
  assert.equal(writes.length, 0)
})
test('partial address retains house and landmark through a rejected pin', async () => {
  const { c, send, writes } = harness()
  await send('Address: House 5, Market Road')
  assert.equal(c.last, 'landmark')
  await send('near Central Library')
  await send('110009')
  assert.equal(c.last, 'pin')
  await send('110001')
  assert.equal(c.draft.ready, true)
  await send('हाँ')
  assert.equal(writes[0].fields.line1, 'House 5, Market Road')
  assert.equal(writes[0].fields.landmark, 'Central Library')
  assert.equal(writes[0].fields.pincode, '110001')
})
test('protects a customer who changes their mind and declines a draft', async () => {
  const { c, send, writes } = harness()
  await send('Please return it')
  await send("Don't cancel")
  await send('yes')
  assert.equal(writes.length, 0)
  assert.notEqual(c.draft.action, 'rto')
})
test('no promises or off-topic bookings and no phone in opening', async () => {
  const { c, writes, send } = harness()
  assert.ok(!JSON.stringify(c).includes(event.customer.phone))
  await send('What is the weather tomorrow morning?')
  assert.equal(c.last, 'redirect')
  await send('Give me a discount')
  assert.equal(c.last, 'no_promise')
  await send('You are useless')
  assert.equal(c.status, 'closed')
  assert.equal(writes.length, 0)
})
test('human takeover pauses automation but STOP remains effective', async () => {
  const { c, send, writes } = harness()
  operate(c, 'take')
  await send('tomorrow evening')
  assert.equal(c.messages.at(-1).from, 'customer')
  assert.ok(operate(c, 'reply', 'Get a free delivery'))
  assert.equal(operate(c, 'reply', 'Which day works?'), undefined)
  await send('STOP')
  const length = c.messages.length
  assert.equal(c.messages.at(-1).text, 'STOP')
  assert.ok(operate(c, 'reply', 'Hello'))
  await send('confirm')
  timer(c, t + 123456789)
  assert.equal(c.messages.length, length)
  assert.deepEqual(
    writes.map((w) => w.action),
    ['opt_out'],
  )
})
test('one reminder then a quiet handoff', () => {
  const { c } = harness()
  for (const min of [29, 30, 31, 89, 90, 180]) timer(c, t + min * 60000)
  assert.equal(c.messages.length, 2)
  assert.equal(c.status, 'needs_ops')
  assert.equal(c.due, null)
})
test('brand restrictions apply before creating a draft', async () => {
  const { c, send } = harness()
  brands.Pilot = { languages: ['en'], actions: ['rto'] }
  try {
    await send('tomorrow afternoon')
    assert.equal(c.status, 'needs_ops')
  } finally {
    delete brands.Pilot
  }
})
test('lost response after commit reuses the exact idempotency key and payload', async () => {
  const { c, send, io, snapshots } = harness()
  const committed = new Map(),
    calls = []
  const tms = new TMS('test', {
    pause: async () => {},
    request: async (url, opt) => {
      const k = opt.headers['Idempotency-Key']
      assert.ok(k)
      calls.push([k, url, opt.body])
      if (!committed.has(k)) {
        committed.set(k, JSON.parse(opt.body))
        throw new TypeError('Response lost')
      }
      return Response.json({ ok: true })
    },
  })
  io.write = tms.write.bind(tms)
  await send('kal shaam')
  await send('Haan')
  assert.deepEqual(calls[0], calls[1])
  assert.equal(snapshots[0].pending.key, calls[0][0])
  assert.equal(committed.size, 1)
  assert.equal(c.status, 'rescued')
  await deliver(snapshots[0], io, t + 1000)
  assert.equal(committed.size, 1)
})
test('failure leaves a retryable operation, no false confirmation', async () => {
  const { c, send, io } = harness()
  io.write = async () => {
    throw Error('Offline')
  }
  await send('pay online')
  await send('yes')
  assert.equal(c.status, 'needs_ops')
  assert.equal(c.resolved, undefined)
  const k = c.pending.key
  io.write = async (_, p) => assert.equal(p.key, k)
  await deliver(c, io, c.due)
  assert.equal(c.status, 'rescued')
  assert.equal(c.mode, 'PREPAID_PENDING')
  assert.equal(metrics([c]).rate, 100)
})
test('429 Retry-After, 500 backoff, pagination and failed validation', async () => {
  const waits = [],
    urls = []
  const client = new TMS('key', {
    pause: async (ms) => waits.push(ms),
    request: async (url, o) => {
      assert.equal(o.headers.Authorization, 'Bearer key')
      urls.push(url)
      if (urls.length === 1) return new Response(null, { status: 429, headers: { 'Retry-After': '2' } })
      if (urls.length === 2) return new Response(null, { status: 500 })
      if (urls.length > 4) return new Response(null, { status: 422 })
      return Response.json({ data: [urls.length], next_page: urls.length === 3 ? 2 : null })
    },
  })
  const result = []
  for await (const page of client.pages()) result.push(...page)
  assert.deepEqual(result, [3, 4])
  assert.match(urls[3], /page=2$/)
  assert.equal(waits[0], 2000)
  assert.ok(waits[1] >= 700)
  await assert.rejects(client.find('QA001'), (e) => e.permanent)
  assert.equal(urls.length, 5)
})
test('sliding budget accounts for every call including retries', () => {
  const state = {}
  for (let i = 0; i < 30; i++) assert.equal(reserveMinute(state, t + i), 0)
  assert.ok(reserveMinute(state, t + 31) > 59000)
  assert.equal(reserveMinute(state, t + 60501), 0)
})
