import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHmac } from 'node:crypto'
import { openCase, timer, turn, deliver, validatePolicy } from '../public/core/agent.mjs'
import { applyScan, impact } from '../public/core/outcomes.mjs'
import { dayAt, validDate } from '../public/core/intent.mjs'
process.env.DATA_DIR = 'work/test-' + randomUUID()
delete process.env.KV_REST_API_URL
delete process.env.GROQ_API_KEY
const { change, read } = await import('../lib/store.mjs')
const { setPolicy, tenant, act, sweep, maintain, handleVoice, listCases } =
  await import('../lib/service.mjs')
const { dispatchVoice, voiceAllowed, voiceXml, verifyVoice } = await import('../lib/voice.mjs')
const now = Date.now()
const example = {
  brand: 'Example',
  awb: 'TEST-A',
  reason_code: 'CUSTOMER_NOT_REACHABLE',
  customer: { preferred_language: 'en' },
}
const base = { tone: 'concise', languages: ['hi'], actions: ['reattempt'] }
const caseFor = (action) => ({ ...openCase(example, 'case'), outcome: action, resolved: now })
const create = async () => {
  const key = randomUUID(),
    scope = tenant(key),
    id = scope.slice(7) + 'd'.repeat(32)
  const c = openCase(example, id, Date.now() - 91 * 60000)
  c.rev = 1
  c.contact = 'anonymous'
  timer(c, c.created + 30 * 60000)
  timer(c, c.created + 90 * 60000)
  await change(scope, (s) =>
    Object.assign(s, { key, poll: true, synced: now, cases: { [id]: c }, stops: {} }),
  )
  return { scope, id, key, c, get: async () => (await read(scope)).value.cases[id] }
}
test('a later attempt can deliver after the first reattempt failed, with no double counts', () => {
  const c = caseFor('reattempt')
  const snapshot = {
    status: 'DELIVERED',
    timeline: ['DELIVERY_FAILED', 'REATTEMPT_SCHEDULED', 'DELIVERY_FAILED', 'DELIVERED'].map(
      (event) => ({ event }),
    ),
  }
  applyScan(c, snapshot)
  const size = c.timeline.length
  applyScan(c, snapshot)
  assert.equal(c.timeline.length, size)
  assert.equal(c.scan.next, 'failed')
  assert.equal(c.scan.final, 'delivered')
  assert.equal(c.scanDue, null)
  const good = caseFor('reattempt')
  applyScan(good, { timeline: [{ event: 'REATTEMPT_SCHEDULED' }, { event: 'DELIVERED' }] })
  const other = caseFor('prepaid')
  applyScan(other, { payment_mode: 'PREPAID_PENDING', timeline: [{ event: 'PAYMENT_LINK_SENT' }] })
  const rto = caseFor('rto')
  applyScan(rto, { status: 'RTO_CONFIRMED' })
  assert.deepEqual(impact([c, good, other, rto]), {
    delivered: 2,
    returned: 0,
    awaiting: 2,
    recovered: 2,
    completed: 2,
    successful: 1,
    links: 1,
    paid: 0,
    errors: 0,
  })
  applyScan(rto, { status: 'RTO_COMPLETED' })
  applyScan(other, { payment_status: 'PAID' })
  assert.equal(impact([other, rto]).paid, 1)
  assert.equal(impact([other, rto]).returned, 1)
})
test('brand limits govern openings and invalidate an unconfirmed draft only in the changed tenant', async () => {
  assert.equal(validatePolicy({ ...base, languages: [] }), null)
  assert.equal(validatePolicy({ ...base, actions: ['opt_out'] }), null)
  const c = openCase(example, 'demo', now, false, { Example: base })
  assert.equal(c.lang, 'hi')
  await turn(c, 'भुगतान लिंक भेजें', {})
  assert.equal(c.status, 'needs_ops')
  const a = await create(),
    b = await create()
  for (const f of [a, b]) {
    await act(f.id, 'take')
    await act(f.id, 'release')
    await act(f.id, 'customer', 'Send a UPI link')
  }
  await setPolicy(a.scope, 'Example', base)
  assert.deepEqual((await a.get()).draft, {})
  assert.equal((await a.get()).status, 'needs_ops')
  assert.equal((await b.get()).draft.action, 'prepaid')
  await assert.rejects(setPolicy(a.scope, 'Unknown', base))
})
test('manual and scheduled retries racing use one locked shipment and original operation key', async (t) => {
  const a = await create(),
    writes = []
  t.mock.method(globalThis, 'fetch', async (url, opt) => {
    writes.push(opt.headers['Idempotency-Key'])
    return Response.json({ ok: true })
  })
  await change(a.scope, (s) =>
    Object.assign(s.cases[a.id], {
      due: now - 100,
      pending: { action: 'prepaid', key: 'stable', fields: {}, failures: 1 },
    }),
  )
  await Promise.all([act(a.id, 'retry'), sweep(a.scope, now), act(a.id, 'retry')])
  assert.deepEqual(writes, ['stable'])
  assert.equal((await a.get()).outcome, 'prepaid')
})
test('expired slots and permanent failures never blindly retry', async () => {
  const a = await create()
  await change(a.scope, (s) =>
    Object.assign(s.cases[a.id], {
      due: now - 100,
      pending: { action: 'reattempt', key: 'stable', fields: { date: '2020-01-01' }, failures: 1 },
    }),
  )
  await sweep(a.scope)
  assert.ok((await a.get()).expired)
  assert.equal((await a.get()).due, null)
  const c = openCase(example, 'demo')
  c.pending = { action: 'prepaid', failures: 4 }
  await deliver(c, {
    write: async () => {
      throw Error('timeout')
    },
  })
  assert.equal(c.pending.failures, 5)
  assert.equal(c.due, null)
  await deliver(c, {
    write: async () => {
      throw { permanent: true }
    },
  })
  assert.equal(c.pending, undefined)
  assert.equal(c.rejected, 'prepaid')
})
const envFor = (a) => ({
  VOICE_ENABLED: 'true',
  VOICE_CONSENT: 'confirmed',
  TWILIO_ACCOUNT_SID: 'AC' + '1'.repeat(32),
  TWILIO_AUTH_TOKEN: 'test-token',
  VOICE_ORIGIN: 'https://example.org',
  VOICE_TEST_TO: '+12025550111',
  TWILIO_FROM: '+12025550112',
  VOICE_TMS_API_KEY: a.key,
  VOICE_TEST_AWB: example.awb,
})
const sid = 'CA' + 'a'.repeat(32)
function signed(e, step, fields = {}) {
  const b = { AccountSid: e.TWILIO_ACCOUNT_SID, To: e.VOICE_TEST_TO, CallSid: sid, ...fields }
  const canonical =
    e.VOICE_ORIGIN +
    '/api/voice/' +
    step +
    Object.keys(b)
      .sort()
      .map((k) => k + b[k])
      .join('')
  const sig = createHmac('sha1', e.TWILIO_AUTH_TOKEN).update(canonical).digest('base64')
  return {
    body: new URLSearchParams(b).toString(),
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'x-twilio-signature': sig },
  }
}
test('consent, opt-out, timeout and single-call gate protect nonresponders', async () => {
  const a = await create(),
    e = envFor(a)
  assert.ok(voiceAllowed(a.c, a.key, e))
  assert.ok(!voiceAllowed(a.c, a.key, { ...e, VOICE_CONSENT: '' }))
  assert.ok(!voiceAllowed(a.c, 'other', e))
  assert.ok(!voiceAllowed({ ...a.c, status: 'opted_out' }, a.key, e))
  assert.ok(!voiceAllowed({ ...a.c, created: now }, a.key, e))
  let calls = 0
  const send = async () => {
    calls++
    throw new Error('lost response')
  }
  await Promise.all([dispatchVoice(a.scope, a.id, e, send), dispatchVoice(a.scope, a.id, e, send)])
  assert.equal(calls, 1)
  assert.equal((await a.get()).status, 'needs_ops')
  await assert.rejects(verifyVoice(signed(e, 1), 2, e))
  assert.ok(!voiceXml('en', '<Wait/> & "hello"', 1, false, e).includes('<Wait/>'))
})
test('signed voice turns require separate consent, ignore replay, and use the existing TMS writer', async (t) => {
  const a = await create(),
    e = envFor(a),
    writes = []
  Object.assign(process.env, e)
  t.after(() => {
    for (const k of Object.keys(e)) delete process.env[k]
  })
  t.mock.method(globalThis, 'fetch', async (url, opt) => {
    writes.push(url)
    return Response.json({ ok: true })
  })
  let form
  await dispatchVoice(a.scope, a.id, e, async (url, opt) => {
    form = opt.body
    return Response.json({ sid })
  })
  assert.equal(form.get('To'), e.VOICE_TEST_TO)
  assert.equal(form.get('Record'), 'false')
  assert.ok(!JSON.stringify(listCases((await read(a.scope)).value)).includes(sid))
  const greeting = await handleVoice(signed(e, 0), 0)
  assert.match(greeting, /Gather/)
  const date = [1, 2].map((i) => dayAt(now, i)).find((d) => validDate(d, now))
  const xml = await handleVoice(signed(e, 1, { SpeechResult: date + ' evening' }), 1)
  assert.match(xml, /evening/)
  assert.equal(writes.length, 0)
  const yes = signed(e, 2, { SpeechResult: 'Yes' })
  assert.match(await handleVoice(yes, 2), /Hangup/)
  await handleVoice(yes, 2)
  assert.equal(writes.length, 1)
  assert.ok(writes[0].endsWith('/reattempt'))
  assert.equal((await a.get()).status, 'rescued')
})
test('voice keypad opt-out is silent and blocks further actions', async (t) => {
  const a = await create(),
    e = envFor(a)
  Object.assign(process.env, e)
  t.after(() => {
    for (const k of Object.keys(e)) delete process.env[k]
  })
  const writes = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    writes.push(url)
    return Response.json({ ok: true })
  })
  await dispatchVoice(a.scope, a.id, e, async () => Response.json({ sid }))
  await handleVoice(signed(e, 0), 0)
  assert.doesNotMatch(await handleVoice(signed(e, 1, { Digits: '9' }), 1), /Say|Gather/)
  assert.equal((await a.get()).status, 'opted_out')
  assert.ok(writes[0].endsWith('/opt-out'))
  assert.equal((await read(a.scope)).value.stops.anonymous, true)
})
test('background worker reconciles due records, avoids overlapping imports, and clears its lease', async (t) => {
  const a = await create()
  await change(a.scope, (s) => {
    s.synced = now - 70000
    Object.assign(s.cases[a.id], {
      outcome: 'reattempt',
      resolved: now - 900000,
      status: 'rescued',
      scanDue: now - 1,
    })
  })
  let pages = 0
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.includes('/ndr?')) {
      if (opts.headers.Authorization === 'Bearer ' + a.key) pages++
      return Response.json({ data: [], total: 0, next_page: null })
    }
    return Response.json({ status: 'DELIVERED', attempt_no: 2 })
  })
  await Promise.all([maintain(), maintain()])
  assert.equal(pages, 1)
  assert.equal((await a.get()).scan.final, 'delivered')
  assert.equal((await read(a.scope)).value.workerUntil, undefined)
})
