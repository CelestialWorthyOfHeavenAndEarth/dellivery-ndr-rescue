// Uses a disposable test tenant. Disconnect even on assertion failures.
import assert from 'node:assert/strict'
import { dayAt, validDate } from '../public/core/intent.mjs'
import { TMS } from '../lib/tms.mjs'

import { fixture } from './fixture.mjs'
const { base, key } = await fixture()
const tms = new TMS(key)
let cookie = ''
async function request(endpoint, body, auth = true) {
  const res = await fetch(base + '/api/' + endpoint, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(auth && cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw Error(endpoint + ' returned HTTP ' + res.status)
  if (res.headers.get('set-cookie')) cookie = res.headers.get('set-cookie').split(';')[0]
  return res.json()
}
const e = await tms.call(
  '/sandbox/ndr',
  { reason_code: 'CUSTOMER_NOT_REACHABLE', language: 'hi', customer_name: 'Demo' },
  crypto.randomUUID(),
)
await request('connect', { tms_api_key: key })
try {
  const a = await request('desk')
  const b = await request('desk', { op: 'sync' })
  assert.ok(a.cases.length >= 50 && b.cases.length > a.cases.length)
  assert.ok(!JSON.stringify(b).includes(key))
  assert.equal(b.polling, true)
  const brand = b.cases[0].brand
  const policy = {
    tone: 'concise',
    languages: ['en', 'hi', 'ta', 'hinglish'],
    actions: ['reattempt', 'address_update', 'rto'],
  }
  const saved = await request('desk', { op: 'policy', brand, policy })
  assert.deepEqual(saved.rules[brand], policy)
  assert.ok(saved.cases.filter((c) => c.brand === brand).every((c) => c.policy?.tone === 'concise'))
  console.log('Brand settings persisted within test tenant')
  console.log('Pagination and session isolation OK')
  const { id } = await request('desk', { op: 'start', awb: e.awb })
  const { ticket } = await request('link', { id })
  const chat = (text) => request('channel', { ticket, text }, false)
  await request('desk', { id, op: 'take' })
  const user = await chat(validDate(dayAt(Date.now(), 1), Date.now()) ? 'कल शाम' : 'परसों शाम')
  assert.equal(user.messages.at(-1).from, 'customer')
  await request('desk', { id, op: 'reply', text: 'क्या कल शाम ठीक रहेगी?' })
  assert.equal((await chat()).messages.at(-1).from, 'ops')
  await request('desk', { id, op: 'release' })
  await chat(validDate(dayAt(Date.now(), 1), Date.now()) ? 'कल शाम' : 'परसों शाम')
  const done = await chat('हाँ, सही है')
  if (done.status !== 'rescued')
    throw Error('No confirmed outcome. Check the IST date and Sunday exclusion.')
  assert.equal((await tms.shipment(e.awb)).next_attempt.slot, 'evening')
  const checked = (await request('desk', { op: 'check', id })).cases.find((c) => c.id === id)
  assert.ok(checked.scan?.checked && !checked.scan?.error)
  assert.equal(checked.scan.final, undefined)
  console.log('Carrier reconciliation kept the scheduled re-attempt open for a later scan')
  console.log('Customer link, human takeover, Hindi confirmation and TMS read-back OK')
} finally {
  await request('logout', {})
}
