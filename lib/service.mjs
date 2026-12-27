import { TMS, reserveMinute, ServiceError } from './tms.mjs'
import { change, read, digest, serial, scopes } from './store.mjs'
import { turn, timer, openCase, deliver, log, validatePolicy } from '../public/core/agent.mjs'
import { applyScan } from '../public/core/outcomes.mjs'
import { validDate } from '../public/core/intent.mjs'
import { dispatchVoice, voiceAllowed, voicePrompt, voiceXml, endVoice, verifyVoice } from './voice.mjs'
import { operate } from '../public/core/ops.mjs'
import { interpret, groqEnabled } from './groq.mjs'

export function tenant(key) {
  if (typeof key !== 'string' || !key.trim() || key.length > 512 || /\s/.test(key))
    throw new ServiceError(400, 'Enter a valid sandbox key')
  return 'tenant-' + digest('tenant:' + key).slice(0, 32)
}
const checkAwb = (awb) => {
  if (typeof awb !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(awb))
    throw new ServiceError(400, 'Invalid AWB')
}
function client(scope, key, onRetry) {
  return new TMS(key, {
    onRetry,
    permit: () =>
      change('rate-' + scope, (state) => {
        const wait = reserveMinute(state, Date.now())
        return wait ? { skip: true, value: wait } : 0
      }),
  })
}
function insert(state, scope, e) {
  const id = scope.slice(7) + digest(scope + '|' + e.awb + '|' + e.ndr_id).slice(0, 32)
  const existing = state.cases[id]
  if (existing) return existing
  if (e.status === 'closed') throw new ServiceError(409, 'NDR is closed')
  const contact = digest(scope + ':contact:' + (e.customer?.phone || e.awb))
  const c = openCase(e, id, Date.now(), !!state.stops[contact] || e.opted_out, state.rules)
  c.contact = contact
  c.rev = 1
  state.cases[id] = c
  return c
}
function init(state, key) {
  state.key = key
  state.cases ??= {}
  state.stops ??= {}
}
export async function start(key, awb) {
  const scope = tenant(key)
  checkAwb(awb)
  const { value } = await read(scope)
  const found = Object.values(value.cases || {}).find((c) => c.awb === awb && !c.resolved)
  if (found) return found
  const e = await client(scope, key).find(awb)
  return change(scope, (state) => {
    init(state, key)
    const c = insert(state, scope, e)
    return c
  })
}
export async function poll(key, reset = false, batch = 1) {
  const scope = tenant(key)
  return serial('poll-' + scope, async () => {
    const { value } = await read(scope)
    let page = reset ? 1 : value.next || 1
    const api = client(scope, key)
    const data = []
    let total = 0
    for (let n = 0; n < batch && page; n++) {
      const result = await api.page(page)
      data.push(...result.data)
      total = result.total
      page = result.next_page
    }
    return change(scope, (state) => {
      init(state, key)
      for (const e of data) insert(state, scope, e)
      state.next = page
      state.synced = Date.now()
      state.total = total
      if (reset) {
        state.poll = true
        delete state.pollUntil
      }
      return { added: data.length, next: state.next }
    })
  })
}
export function listCases(state) {
  return Object.values(state.cases || {}).map((c) => {
    const { contact, pending, voice, ...row } = c
    return {
      ...row,
      voice: voice ? { stage: voice.stage } : undefined,
      pending: !!pending,
      retryCount: pending?.failures || 0,
      pendingAction: pending?.action,
    }
  })
}
export function setPolicy(scope, brand, config) {
  const p = validatePolicy(config)
  if (!p || typeof brand !== 'string' || ['constructor', 'prototype', '__proto__'].includes(brand))
    throw new ServiceError(400, 'Choose a valid policy and at least one language')
  return change(scope, (state) => {
    const rows = Object.values(state.cases).filter((c) => c.brand === brand)
    if (!rows.length) throw new ServiceError(404, 'Unknown brand')
    state.rules ??= {}
    state.rules[brand] = p
    for (const c of rows) {
      if (c.resolved || c.pending || ['opted_out', 'closed'].includes(c.status)) continue
      c.policy = p
      if (!p.languages.includes(c.lang) || (c.draft.action && !p.actions.includes(c.draft.action))) {
        c.draft = {}
        c.due = null
        if (c.status !== 'human') c.status = 'needs_ops'
        if (c.voice) c.voice.stage = 'ended'
        log(c, 'Assigned to desk · brand policy changed')
      }
      c.rev++
    }
  })
}
export async function checkShipment(id, now = Date.now()) {
  const scope = scopeFor(id)
  const { value } = await read(scope)
  const c = getCase(value, id)
  if (!c.resolved || c.outcome === 'opt_out') throw new ServiceError(409, 'No confirmed action to check')
  let shipment
  try {
    shipment = await client(scope, value.key).shipment(c.awb)
  } catch {
    /* reschedule below */
  }
  return change(scope, (state) => {
    const row = getCase(state, id)
    if (row.rev !== c.rev) return { skip: true }
    if (shipment) applyScan(row, shipment, now)
    else {
      row.scan = { ...row.scan, error: true }
      row.scanDue = now + 15 * 60000
      log(row, 'Shipment check deferred', now)
    }
    row.rev++
  })
}
function getCase(state, id) {
  const c = state.cases?.[id]
  if (!c) throw new ServiceError(404, 'Conversation not found')
  return c
}
export function scopeFor(id) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new ServiceError(404, 'Conversation not found')
  return 'tenant-' + id.slice(0, 32)
}
function save(scope, c, stop = false) {
  return change(scope, (state) => {
    if (getCase(state, c.id).rev !== c.rev)
      throw new ServiceError(409, 'Conversation changed. Refresh and try again.')
    if (stop) {
      state.stops[c.contact] = true
      for (const other of Object.values(state.cases)) {
        if (other.id === c.id || other.contact !== c.contact) continue
        other.status = 'opted_out'
        other.due = null
        delete other.pending
        other.rev++
        log(other, 'Contact opted out')
      }
    }
    state.cases[c.id] = { ...c, rev: c.rev + 1 }
    return c.rev + 1
  })
}
export function act(id, op, text = '', now = Date.now(), call) {
  const scope = scopeFor(id)
  return serial('case-' + id, async () => {
    const { value } = await read(scope)
    const c = getCase(value, id)
    const offset = c.messages.length
    const api = client(scope, value.key, (n) => log(c, 'TMS retry ' + n))
    let stopping = false
    const io = {
      interpret: groqEnabled() ? interpret : undefined,
      suppress: () => {
        stopping = true
      },
      checkpoint: async () => {
        c.rev = await save(scope, c, stopping)
      },
      pin: (code) => api.pin(code),
      write: (row, p) => api.write(row, p),
    }
    if (op === 'retry' || (op === 'timer' && c.pending)) {
      if (!c.pending || (op === 'timer' && (!c.due || c.due > now))) return []
      if (c.retryUntil > now || (!c.pending.failures && c.due > now))
        throw new ServiceError(409, 'Write already in progress')
      if (c.pending.action === 'reattempt' && !validDate(c.pending.fields.date, now)) {
        c.due = null
        c.expired = true
        log(c, 'Slot expired · verify with dispatch', now)
      } else {
        c.retryUntil = now + 180000
        c.due = c.retryUntil
        log(c, op === 'retry' ? 'Operator requested retry' : 'Automatic retry', now)
        await io.checkpoint()
        await deliver(c, io, now)
        delete c.retryUntil
      }
    } else if (op === 'timer') {
      if (!c.due || c.due > now) return []
      timer(c, now)
    } else if (op === 'speech') {
      const v = c.voice
      if (
        !v ||
        !call ||
        v.sid !== call.sid ||
        v.step !== call.step ||
        now >= v.expires ||
        !['dialing', 'speaking'].includes(v.stage) ||
        !['active', 'waiting'].includes(c.status) ||
        c.pending ||
        c.resolved
      )
        return endVoice()
      v.step++
      v.stage = 'speaking'
      if (call.step === 0) {
        log(c, 'Voice call answered', now)
      } else if (!text.trim() || text.length > 500) {
        c.status = 'needs_ops'
        log(c, 'No voice response · assigned to desk', now)
      } else {
        await turn(c, text, io, now)
      }
      if (v.step >= 7 && ['waiting', 'active'].includes(c.status)) c.status = 'needs_ops'
      const done = !['waiting', 'active'].includes(c.status) || !!c.pending
      if (done) v.stage = 'ended'
      c.due = done ? (c.pending ? c.due : null) : v.expires
      await save(scope, c)
      const prompt =
        call.step === 0
          ? voicePrompt(c.lang)
          : c.messages.slice(offset).find((m) => m.from === 'agent')?.text
      return voiceXml(c.lang, prompt, v.step, done)
    } else if (op === 'customer') {
      if (typeof text !== 'string' || !text.trim() || text.length > 1200)
        throw new ServiceError(400, 'Send a short text')
      if (c.voice) c.voice.stage = 'ended'
      await turn(c, text, io, now)
    } else {
      if (c.voice) c.voice.stage = 'ended'
      const error = operate(c, op, text, now)
      if (error) throw new ServiceError(409, error)
    }
    if (c.messages.length === offset && op === 'customer') return []
    await save(scope, c)
    return c.messages
      .slice(offset)
      .filter((m) => m.from === 'agent')
      .map(({ text }) => ({ text }))
  })
}
export async function sweep(scope, now = Date.now()) {
  const { value } = await read(scope)
  const due = Object.values(value.cases || {}).filter((c) => c.due && c.due <= now)
  if (!due.length) return value
  // Batch no-reply timers for large imports. Retry unsent writes individually.
  if (due.some((c) => !c.pending))
    await change(scope, (state) => {
      for (const c of Object.values(state.cases)) {
        if (c.due && c.due <= now && !c.pending) {
          if (c.voice && ['speaking', 'dialing'].includes(c.voice.stage)) {
            c.voice.stage = 'ended'
            c.status = 'needs_ops'
            c.due = null
            log(c, 'Voice call timed out · assigned to desk', now)
          } else timer(c, now)
          c.rev++
        }
      }
    })
  for (const c of due.filter((c) => c.pending).slice(0, 3)) await act(c.id, 'timer', '', now)
  return (await read(scope)).value
}
export async function maintain() {
  const failures = []
  const started = Date.now()
  for (const scope of await scopes()) {
    if (Date.now() - started > 110000) break
    const lease = Date.now() + 180000
    const claimed = await change(scope, (state) => {
      if (state.workerUntil > Date.now()) return { skip: true, value: false }
      state.workerUntil = lease
      return true
    })
    if (!claimed) continue
    try {
      const value = await sweep(scope)
      if (value.poll) {
        const rows = Object.values(value.cases)
        const target = rows.find((c) => voiceAllowed(c, value.key))
        if (target) await dispatchVoice(scope, target.id)
        const due = rows
          .filter((c) => c.scanDue && c.scanDue <= Date.now() && c.outcome !== 'opt_out')
          .sort((a, b) => a.scanDue - b.scanDue)
        for (const c of due.slice(0, 4)) {
          if (Date.now() - started > 110000) break
          await checkShipment(c.id)
        }
        if (Date.now() - value.synced >= 60000) await poll(value.key, false, 5)
      }
    } catch {
      failures.push(scope)
    } finally {
      await change(scope, (state) => {
        if (state.workerUntil !== lease) return { skip: true }
        delete state.workerUntil
        state.workerAt = Date.now()
        state.workerFailed = failures.includes(scope)
      })
    }
  }
  if (failures.length) throw new ServiceError(503, 'Some maintenance tasks were deferred')
}

export async function handleVoice(req, step) {
  const form = await verifyVoice(req, step)
  const scope = tenant(process.env.VOICE_TMS_API_KEY)
  const { value } = await read(scope)
  const c = Object.values(value.cases || {}).find(
    (c) => c.awb === process.env.VOICE_TEST_AWB && c.voice?.sid === form.CallSid,
  )
  if (!c || !value.poll || value.stops?.[c.contact]) return endVoice()
  const text =
    form.Digits === '9' ? 'STOP' : form.Digits === '1' && c.draft.ready ? 'yes' : form.SpeechResult || ''
  return act(c.id, 'speech', text, Date.now(), { step, sid: form.CallSid })
}
