import { ServiceError } from '../lib/tms.mjs'
import { interpret } from '../lib/groq.mjs'
import { digest, read, change } from '../lib/store.mjs'
import {
  start,
  act,
  poll,
  sweep,
  maintain,
  scopeFor,
  listCases,
  tenant,
  setPolicy,
  checkShipment,
  handleVoice,
} from '../lib/service.mjs'
import { phoneEnabled } from '../lib/voice.mjs'

async function body(req) {
  if (!req.headers['content-type']?.includes('application/json'))
    throw new ServiceError(415, 'Expected JSON')
  const b = req.body
  let s = ''
  if (b === undefined) {
    req.setEncoding('utf8')
    for await (const chunk of req) {
      s += chunk
      if (s.length > 5000) throw new ServiceError(413, 'Message too large')
    }
  } else s = typeof b === 'string' ? b : JSON.stringify(b)
  if (s.length > 5000) throw new ServiceError(413, 'Message too large')
  try {
    return JSON.parse(s) || {}
  } catch {
    throw new ServiceError(400, 'Invalid JSON')
  }
}
function session(req) {
  const token = req.headers.cookie?.match(/(?:^|; *)rescue=([^;]+)/)?.[1] || ''
  const [scope, expires, signature] = token.split('.')
  if (
    !/^tenant-[a-f0-9]{32}$/.test(scope) ||
    Number(expires) <= Date.now() ||
    signature !== digest('login:' + scope + '.' + expires)
  )
    throw new ServiceError(401, 'Connect your TMS sandbox')
  return scope
}
export default async function handler(req, res) {
  function send(data, status = 200) {
    res.writeHead(status, {
      'Content-Type': 'application/json;charset=utf-8',
      'Cache-Control': 'private,no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(JSON.stringify(data))
  }
  try {
    const url = new URL(req.url, 'http://localhost')
    const path =
      url.pathname === '/api/index' || url.pathname === '/api'
        ? '/api/' + url.searchParams.get('route')
        : url.pathname
    const post = req.method === 'POST'
    if (!post && req.method !== 'GET') throw new ServiceError(405, 'Method unavailable')
    if (path === '/api/health') return send({ ok: true, eval: process.env.ENABLE_EVAL === 'true' })
    if (path === '/api/tick') {
      if (!process.env.CRON_SECRET || req.headers.authorization !== 'Bearer ' + process.env.CRON_SECRET)
        throw new ServiceError(401, 'Unauthorized')
      await maintain()
      return send({ ok: true })
    }
    const voice = path.match(/^\/api\/voice\/([0-6])$/)
    if (post && voice) {
      const xml = await handleVoice(req, Number(voice[1]))
      res.writeHead(200, {
        'Content-Type': 'application/xml;charset=utf-8',
        'Cache-Control': 'no-store',
      })
      return res.end(xml)
    }
    const b = post ? await body(req) : {}
    if (post && path === '/api/demo/intent') {
      return send({ hint: await interpret(b, { demo: true }) })
    }
    if (post && path === '/api/channel') {
      const [id, until, sig] = String(b.ticket || '').split('.')
      const scope = scopeFor(id)
      if (!(Number(until) > Date.now()) || sig !== digest('chat:' + id + '.' + until))
        throw new ServiceError(403, 'Invalid or expired chat link')
      if (b.text !== undefined) await act(id, 'customer', b.text)
      const c = (await sweep(scope)).cases?.[id]
      if (!c) throw new ServiceError(404, 'Conversation not found')
      return send({
        brand: c.brand,
        awb: c.awb.slice(-4),
        messages: c.messages,
        status: c.status,
        pending: !!c.pending,
      })
    }
    if (post && path === '/api/link') {
      const scope = session(req)
      if (scopeFor(b.id) !== scope || !(await read(scope)).value.cases?.[b.id])
        throw new ServiceError(403, 'Unknown case')
      const ticket = b.id + '.' + (Date.now() + 24 * 3600000)
      return send({ ticket: ticket + '.' + digest('chat:' + ticket) })
    }
    if (path.startsWith('/api/eval/') && process.env.ENABLE_EVAL === 'true' && post) {
      if (path === '/api/eval/conversations') {
        const c = await start(b.tms_api_key, b.awb)
        return send({
          conversation_id: c.id,
          messages: c.status === 'opted_out' ? [] : c.messages.slice(0, 1).map(({ text }) => ({ text })),
        })
      }
      const match = path.match(/^\/api\/eval\/conversations\/([a-f0-9]{64})\/messages$/)
      if (match) return send({ messages: await act(match[1], 'customer', b.text) })
    }
    if (path === '/api/connect' && post) {
      const scope = tenant(b.tms_api_key)
      await poll(b.tms_api_key, true)
      const ticket = scope + '.' + (Date.now() + 8 * 3600000)
      res.setHeader(
        'Set-Cookie',
        'rescue=' +
          ticket +
          '.' +
          digest('login:' + ticket) +
          '; HttpOnly; SameSite=Strict; Max-Age=28800; Path=/' +
          (process.env.VERCEL ? '; Secure' : ''),
      )
      return send({ ok: true })
    }
    if (path === '/api/logout' && post) {
      await change(session(req), (state) => {
        state.poll = false
      })
      res.setHeader('Set-Cookie', 'rescue=; HttpOnly; SameSite=Strict; Max-Age=0; Path=/')
      return send({ ok: true })
    }
    if (path === '/api/desk') {
      const scope = session(req)
      if (post) {
        if (b.op === 'policy') await setPolicy(scope, b.brand, b.policy)
        else if (b.op === 'sync' || b.op === 'start') {
          const { value } = await read(scope)
          if (b.op === 'sync') await poll(value.key)
          else return send({ id: (await start(value.key, b.awb)).id })
        } else {
          if (
            scopeFor(b.id) !== scope ||
            !['customer', 'take', 'release', 'reply', 'close', 'retry', 'check'].includes(b.op)
          )
            throw new ServiceError(403, 'Unknown conversation')
          if (b.op === 'check') await checkShipment(b.id)
          else await act(b.id, b.op, b.text)
        }
      }
      const state = await sweep(scope)
      return send({
        cases: listCases(state),
        next: state.next,
        total: state.total,
        synced: state.synced,
        rules: state.rules || {},
        polling: !!state.poll,
        workerAt: state.workerAt,
        workerFailed: state.workerFailed,
        voiceEnabled: phoneEnabled() && state.key === process.env.VOICE_TMS_API_KEY,
      })
    }
    return send({ error: 'Route not found' }, 404)
  } catch (e) {
    if (e instanceof ServiceError) return send({ error: e.message }, e.status)
    // Never log request bodies, identifiers, headers, upstream URLs or stack traces.
    console.error('Rescue request failed', e instanceof TypeError ? 'type' : 'internal')
    return send({ error: 'Request could not be completed. Retry shortly.' }, 500)
  }
}
