const origin = 'https://d2fx6o52qv8n2b.cloudfront.net/v1'
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export class ServiceError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
    this.permanent = status >= 400 && status < 500 && ![408, 429].includes(status)
  }
}

export function reserveMinute(state, now) {
  state.calls = (state.calls || []).filter((t) => t > now - 60500)
  if (state.calls.length >= 30) return state.calls[0] + 60500 - now
  state.calls.push(now)
  return 0
}

export function payload(action, f) {
  const { date, slot, line1, city, pincode, landmark } = f
  switch (action) {
    case 'reattempt':
      return ['reattempt', { date, slot, note: 'Customer confirmed via NDR chat' }]
    case 'address_update':
      return ['address', { line1, landmark, pincode, city }]
    case 'prepaid':
      return ['payment-mode', { mode: 'prepaid' }]
    case 'rto':
      return ['rto', { reason: 'Customer confirmed refusal or unrecognised order' }]
    case 'opt_out':
      return ['opt-out', {}]
    default:
      throw new ServiceError(400, 'Unknown action')
  }
}

export class TMS {
  constructor(key, { permit, request = fetch, pause = sleep, onRetry = () => {} } = {}) {
    this.key = key
    this.request = request
    this.pause = pause
    this.onRetry = onRetry
    this.local = {}
    this.permit = permit || (() => reserveMinute(this.local, Date.now()))
  }
  async call(path, body, idempotency) {
    const headers = { Authorization: 'Bearer ' + this.key, Accept: 'application/json' }
    const options = { headers, redirect: 'error', method: body ? 'POST' : 'GET' }
    if (body) {
      if (!idempotency) throw new Error('Missing operation key')
      headers['Content-Type'] = 'application/json'
      headers['Idempotency-Key'] = idempotency
      options.body = JSON.stringify(body)
    }
    for (let i = 0; i < 5; i++) {
      let wait
      while ((wait = await this.permit()) > 0) await this.pause(wait + 15)
      let retry = 0
      try {
        const res = await this.request(origin + path, { ...options, signal: AbortSignal.timeout(8000) })
        if (res.ok) return res.status === 204 ? {} : await res.json()
        if (res.status < 500 && ![408, 429].includes(res.status)) {
          throw new ServiceError(res.status, 'TMS refused the request (' + res.status + ')')
        }
        const after = res.headers.get('retry-after')
        if (after) retry = Number.isFinite(+after) ? +after * 1000 : Date.parse(after) - Date.now()
      } catch (err) {
        if (err.permanent) throw err
      }
      if (i < 4) {
        this.onRetry(i + 1)
        await this.pause(Math.max(retry || 0, 350 * 2 ** i + Math.random() * 180))
      }
    }
    throw new ServiceError(503, 'TMS unavailable. Try again shortly.')
  }
  async find(awb) {
    const result = await this.call('/ndr?awb=' + encodeURIComponent(awb))
    const e = result.data.find((x) => x.awb === awb)
    if (!e) throw new ServiceError(404, 'No NDR found for this AWB')
    return e
  }
  page(page = 1) {
    return this.call('/ndr?status=open&per_page=50&page=' + page)
  }
  async *pages(start = 1) {
    const seen = new Set()
    let n = start
    while (n && !seen.has(n)) {
      seen.add(n)
      const { data, next_page } = await this.page(n)
      yield data
      n = next_page
    }
  }
  shipment(awb) {
    return this.call('/shipments/' + encodeURIComponent(awb))
  }
  async pin(code) {
    if (!/^[1-9]\d{5}$/.test(code)) return { serviceable: false }
    try {
      return await this.call('/pincodes/' + code)
    } catch (e) {
      if ([400, 404, 422].includes(e.status)) return { serviceable: false }
      throw e
    }
  }
  write(c, p) {
    const [op, body] = payload(p.action, p.fields)
    return this.call('/shipments/' + encodeURIComponent(c.awb) + '/' + op, body, p.key)
  }
}
