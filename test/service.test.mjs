import { test, after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'

process.env.NODE_ENV = 'test'
process.env.DATA_DIR = 'work/test-' + randomUUID()
mkdirSync(process.env.DATA_DIR, { recursive: true })
const { server } = await import('../server.mjs')
const { sweep, tenant } = await import('../lib/service.mjs')
const original = global.fetch
const rows = {}
const operations = new Map()
const key = 'disposable-' + randomUUID()
let base
before(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  base = 'http://127.0.0.1:' + server.address().port + '/api/'
  global.fetch = async (url, options) => {
    const u = new URL(url)
    assert.equal(u.hostname, 'd2fx6o52qv8n2b.cloudfront.net')
    const awb = u.searchParams.get('awb') || 'TEST111'
    const e = (rows[awb] ??= {
      awb,
      ndr_id: 'ndr' + awb,
      brand: 'Test',
      reason_code: 'CUSTOMER_NOT_REACHABLE',
      customer: { phone: '919876543210', name: 'Sample' },
      address: { city: 'Delhi' },
    })
    if (u.pathname === '/v1/ndr') return Response.json({ data: [e], next_page: null, total: 1 })
    const id = options.headers['Idempotency-Key']
    assert.ok(id)
    operations.set(id, u.pathname)
    return Response.json({ ok: true })
  }
})
after(() => {
  global.fetch = original
  server.close()
})
async function call(path, body, cookie = '') {
  const res = await original(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  })
  return {
    body: await res.json(),
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    status: res.status,
  }
}
const start = (awb, k = key) => call('eval/conversations', { awb, tms_api_key: k })
const send = (id, text) => call('eval/conversations/' + id + '/messages', { text })
test('HTTP contracts, disabled hooks, duplicate starts, concurrent customer confirmations', async () => {
  process.env.ENABLE_EVAL = 'false'
  assert.equal((await start('TEST111')).status, 404)
  process.env.ENABLE_EVAL = 'true'
  const { body } = await start('TEST111')
  const id = body.conversation_id
  assert.ok(body.messages[0].text)
  assert.equal((await start('TEST111')).body.conversation_id, id)
  assert.equal((await send(id, 'tomorrow morning')).body.messages.length, 1)
  const results = await Promise.all([send(id, 'yes'), send(id, 'yes')])
  assert.deepEqual(results.map((r) => r.body.messages.length).sort(), [0, 1])
  assert.equal(operations.size, 1)
  assert.equal((await call('desk')).status, 401)
  assert.equal((await call('tick')).status, 401)
})
test('desk takeover is tenant-bound, opt-out suppresses future shipments and reminders', async () => {
  const { cookie } = await call('connect', { tms_api_key: key })
  const other = (await start('TEST222', 'different')).body.conversation_id
  const id = (await start('TEST333')).body.conversation_id
  assert.equal((await call('desk', { id: other, op: 'take' }, cookie)).status, 403)
  assert.equal((await call('desk', { id, op: 'take' }, cookie)).status, 200)
  assert.deepEqual((await send(id, 'Tomorrow')).body.messages, [])
  assert.equal((await call('desk', { id, op: 'reply', text: 'How can I help?' }, cookie)).status, 200)
  const { ticket } = (await call('link', { id }, cookie)).body
  assert.equal((await call('channel', { ticket: ticket + 'x' })).status, 403)
  const channel = (await call('channel', { ticket, text: 'Tomorrow afternoon' })).body
  assert.equal(channel.messages.at(-1).text, 'Tomorrow afternoon')
  assert.equal(channel.messages.at(-2).text, 'How can I help?')
  assert.equal(channel.timeline, undefined)
  assert.equal(channel.awb.length, 4)
  assert.deepEqual((await send(id, 'STOP')).body.messages, [])
  const next = await start('TEST444')
  assert.deepEqual(next.body.messages, [])
  await sweep(tenant(key), Date.now() + 99999999)
  const cases = (await call('desk', null, cookie)).body.cases
  assert.equal(cases.find((c) => c.id === next.body.conversation_id).messages.length, 0)
  assert.equal(cases.find((c) => c.id === id).messages.at(-1).text, 'STOP')
  assert.ok(!JSON.stringify(cases).includes('919876543210'))
  assert.ok(!JSON.stringify(cases).includes(key))
  for (const file of readdirSync(process.env.DATA_DIR)) {
    const bytes = readFileSync(process.env.DATA_DIR + '/' + file)
    assert.equal(bytes.includes(key), false)
    assert.equal(bytes.includes('TEST333'), false)
  }
})
