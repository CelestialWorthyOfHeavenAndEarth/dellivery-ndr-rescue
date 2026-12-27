import { TMS, reserveMinute, ServiceError } from './tms.mjs'
import { change, read, digest, serial, scopes } from './store.mjs'
import { turn, timer, openCase, deliver, log } from '../public/core/agent.mjs'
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
  const c = openCase(e, id, Date.now(), !!state.stops[contact] || e.opted_out)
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
        state.pollUntil = Date.now() + 8 * 3600000
      }
      return { added: data.length, next: state.next }
    })
  })
}
export function listCases(state) {
  return Object.values(state.cases || {}).map((c) => {
    const { contact, pending, ...row } = c
    return { ...row, pending: !!pending }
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
export function act(id, op, text = '', now = Date.now()) {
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
    if (op === 'timer') {
      if (!c.due || c.due > now) return []
      if (c.pending) await deliver(c, io, now)
      else timer(c, now)
    } else if (op === 'customer') {
      if (typeof text !== 'string' || !text.trim() || text.length > 1200)
        throw new ServiceError(400, 'Send a short text')
      await turn(c, text, io, now)
    } else {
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
          timer(c, now)
          c.rev++
        }
      }
    })
  for (const c of due.filter((c) => c.pending).slice(0, 3)) await act(c.id, 'timer', '', now)
  return (await read(scope)).value
}
export async function maintain() {
  const failures = []
  for (const scope of await scopes()) {
    try {
      const value = await sweep(scope)
      if (value.poll && Date.now() >= value.pollUntil)
        await change(scope, (s) => {
          s.poll = false
        })
      else if (value.poll && Date.now() - value.synced >= 60000) await poll(value.key, false, 10)
    } catch {
      failures.push(scope)
    }
  }
  if (failures.length) throw new ServiceError(503, 'Some maintenance tasks were deferred')
}
