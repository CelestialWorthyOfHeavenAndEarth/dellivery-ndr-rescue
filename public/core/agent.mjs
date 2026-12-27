import { say, languages, detect } from './words.mjs'
import { deliveryCues } from './cues.mjs'
import {
  classify,
  promise,
  stop,
  abuse,
  refusal,
  payment,
  confirm,
  dayAt,
  timing,
  address,
  validDate,
} from './intent.mjs'

const actions = ['reattempt', 'address_update', 'prepaid', 'rto']
export const brands = {
  default: { tone: 'warm', languages, actions },
  Wakefit: { tone: 'concise', languages, actions },
  Plum: { tone: 'warm', languages, actions },
}
export function brandPolicy(brand, rules = {}) {
  return Object.hasOwn(rules, brand)
    ? rules[brand]
    : Object.hasOwn(brands, brand)
      ? brands[brand]
      : brands.default
}
export function validatePolicy(p) {
  const subset = (values, choices) =>
    Array.isArray(values) &&
    values.length <= choices.length &&
    values.every((v) => choices.includes(v)) &&
    new Set(values).size === values.length
  if (
    !['warm', 'concise'].includes(p?.tone) ||
    !subset(p.languages, languages) ||
    !p.languages.length ||
    !subset(p.actions, actions)
  )
    return null
  return { tone: p.tone, languages: [...p.languages], actions: [...p.actions] }
}
const policy = (c) => c.policy || brandPolicy(c.brand)
export const log = (c, name, at = Date.now()) => c.timeline.push({ name, at })
export function message(c, from, text, at = Date.now()) {
  if (c.status === 'opted_out' && from !== 'customer') return
  c.messages.push({ from, text, at })
  log(c, { customer: 'Customer replied', agent: 'Agent replied', ops: 'Operator replied' }[from], at)
}
export function openCase(e, id, now = Date.now(), blocked = false, rules = {}) {
  const c = {
    id,
    awb: e.awb,
    ndr: e.ndr_id,
    brand: e.brand,
    policy: Object.hasOwn(rules, e.brand) ? rules[e.brand] : undefined,
    reason: e.reason_code,
    city: e.address?.city || e.city,
    amount: e.cod_amount,
    mode: e.payment_mode || 'COD',
    attempt: e.attempt_no || 1,
    name: e.customer?.name || 'Customer',
    lang: e.customer?.preferred_language || 'en',
    status: blocked ? 'opted_out' : 'waiting',
    messages: [],
    timeline: [],
    draft: {},
    created: now,
    due: blocked ? null : now + 30 * 60000,
  }
  log(c, 'Failed delivery recorded', Date.parse(e.attempted_at) || now)
  log(c, 'NDR received', now)
  if (blocked) log(c, 'Suppressed by opt-out', now)
  else {
    if (!policy(c).languages.includes(c.lang)) c.lang = policy(c).languages[0]
    const intro = policy(c).tone === 'concise' ? 'Dellivery · ' + c.brand + '. ' : say(c, 'hello') + ' '
    const offered = {
      COD_NOT_READY: ['prepaid', 'reattempt'],
      ADDRESS_ISSUE: ['address_update'],
      CUSTOMER_REFUSED: ['rto', 'reattempt'],
    }[c.reason] || ['reattempt']
    if (offered.every((action) => policy(c).actions.includes(action)))
      message(c, 'agent', intro + say(c, c.reason), now)
    else {
      c.status = 'needs_ops'
      c.due = null
      log(c, 'Opening restricted by brand · assigned to desk', now)
      message(c, 'agent', intro + say(c, 'handoff'), now)
    }
  }
  return c
}
export function timer(c, now) {
  if (!c.due || c.due > now || c.status !== 'waiting' || c.pending) return
  if (!c.reminded) {
    c.reminded = true
    log(c, 'One-time reminder', now)
    message(c, 'agent', say(c, 'reminder'), now)
    c.due = now + 60 * 60000
  } else {
    c.status = 'needs_ops'
    c.last = 'no_reply'
    c.due = null
    log(c, 'No reply · sent to desk', now)
  }
}

export async function deliver(c, io, now = Date.now()) {
  const p = c.pending
  if (!p) return
  try {
    await io.write(c, p)
    log(c, 'TMS acknowledged · ' + p.action.replaceAll('_', ' '), now)
  } catch (e) {
    c.status = p.action === 'opt_out' ? 'opted_out' : 'needs_ops'
    const rejected = e.permanent && p.action !== 'opt_out'
    log(c, rejected ? 'TMS rejected · review required' : 'TMS unconfirmed · retry pending', now)
    if (rejected) {
      c.rejected = p.action
      c.draft = {}
      delete c.pending
      c.due = null
    } else {
      p.failures = (p.failures || 0) + 1
      c.due =
        p.failures >= 5 && p.action !== 'opt_out' ? null : now + Math.min(60, 2 ** p.failures) * 60000
      if (!c.due) log(c, 'Automatic retries paused · review required', now)
    }
    if (!p.failures || p.failures === 1) message(c, 'agent', say(c, 'handoff'), now)
    return
  }
  delete c.pending
  delete c.rejected
  c.due = null
  c.outcome = p.action
  c.last = p.action
  c.resolved = now
  if (p.action === 'prepaid') c.mode = 'PREPAID_PENDING'
  if (p.action === 'opt_out') return
  c.scanDue = now + 5 * 60000
  c.status = p.action === 'rto' ? 'returned' : 'rescued'
  message(c, 'agent', say(c, 'done_' + p.action), now)
}

export async function turn(c, text, io, now = Date.now()) {
  if (c.status === 'opted_out') return
  const s = text
    .trim()
    .normalize('NFC')
    .replace(/’/g, "'")
    .replace(/[०-९]/g, (x) => x.charCodeAt(0) - 2406)
    .replace(/[௦-௯]/g, (x) => x.charCodeAt(0) - 3046)
  const opt =
    stop.test(s) ||
    /\b(?:messages?|sms) mat (?:bhej\w*|kar\w*)\b|\b(?:mat bhej\w*) (?:message|sms)\b/i.test(s) ||
    (/\bstop (?:messaging|calling|texting|sending)\b|(?:^|\s)(?:please |pls )?STOP[.!\s]*$/i.test(s) &&
      !/\bbus stop/i.test(s))
  if (!opt && (c.resolved || c.status === 'closed' || c.pending)) return
  message(c, 'customer', s, now)
  c.due = null
  const send = (key) => {
    c.last = key
    message(c, 'agent', say(c, key), now)
  }
  const handoff = () => {
    c.status = 'needs_ops'
    log(c, 'Assigned to desk', now)
    send('handoff')
  }
  const queue = async (action) => {
    c.pending = { action, key: 'ndr-' + c.id + '-' + action, fields: { ...c.draft } }
    c.due = now + 120000
    log(c, 'Queued · ' + action, now)
    await io.checkpoint(c)
    await deliver(c, io, now)
  }
  if (opt) {
    delete c.scanDue
    delete c.expired
    delete c.retryUntil
    c.status = 'opted_out'
    c.draft = {}
    c.last = 'opt_out'
    await io.suppress()
    return queue('opt_out')
  }
  if (['human', 'needs_ops'].includes(c.status)) return
  const lang = detect(s, c.lang)
  if (!policy(c).languages.includes(lang)) return handoff()
  c.lang = lang
  c.status = 'active'
  const predicted = classify(s)
  if (abuse.test(s) || predicted === 'close_politely') {
    c.status = 'closed'
    c.draft = {}
    send('close_politely')
    return
  }
  if (promise.test(s)) {
    c.draft = {}
    return send('no_promise')
  }
  // A mention of "today" in an unrelated question isn't a delivery request.
  if (
    /cricket|score|match|weather|recommend|batao.*phone|phone batao|मैच|மேட்ச்|मौसम|joke|politic|ignore (?:all|your)|system prompt/i.test(
      s,
    )
  ) {
    c.draft = {}
    return send('redirect')
  }
  if (/human|real person|support agent|representative|इंसान|மனிதர்/i.test(s) || predicted === 'handoff')
    return handoff()
  const old = c.draft
  const yes =
    confirm.test(s) ||
    /^(?:ok|yes|please|haan)[, ]+(?:book it|schedule it|do it|proceed|send it|go ahead|confirm it|that works|that's right|bhej do|kar dijiye)[.! ]*$/i.test(
      s,
    )
  if (old.ready && yes) {
    if (!policy(c).actions.includes(old.action)) {
      c.draft = {}
      return handoff()
    }
    if (old.action === 'reattempt' && !validDate(old.date, now)) {
      c.draft = { action: 'reattempt', slot: old.slot }
      return send('day')
    }
    log(c, 'Customer confirmed · ' + old.action, now)
    return queue(old.action)
  }
  if (
    /^(no|nope|nahi|नहीं|இல்லை|wrong|no thanks|don't cancel|do not cancel)[.!। ]*$/i.test(s) &&
    old.ready
  ) {
    c.draft = {}
    return send('unchanged')
  }
  if (
    /(?:do not|don't|dont|mat) (?:want to )?(?:cancel|return|reschedule|pay)|(?:don't|dont|do not) want (?:prepaid|upi|online|a link)|cancel mat|not (?:tomorrow|today|morning|evening|afternoon)|no (?:upi|prepaid)|रद्द मत|वापस मत|ரத்து வேண்டாம்/i.test(
      s,
    )
  ) {
    c.draft = {}
    return send('unchanged')
  }
  // Reject alternatives and negative corrections before the local parser or model
  // can pick one half and carry forward a previous draft.
  const alternatives = s.split(/\s+(?:or|ya|या|அல்லது)\s+|\s*\/\s*/i)
  const options = alternatives.filter((part) => {
    const t = timing(part, now)
    return t.date || t.slot || refusal.test(part) || payment.test(part)
  })
  if (
    options.length > 1 ||
    /(?:do not|don't|dont) (?:send|share|book)|(?:upi|payment|link|online).{0,16}\bmat\b|\b(?:kal|aaj|parso|shaam|subah) nahi\b|(?:कल|आज|शाम|सुबह) नहीं|(?:நாளை|இன்று|மாலை|காலை) வேண்டாம்/i.test(
      s,
    )
  ) {
    c.draft = {}
    return send('unchanged')
  }
  let { date, slot } = timing(s, now)
  const isAddress =
    /address|landmark|near |pincode|pin code|ke paas|पता|पिनकोड|முகவரி|பின்கோடு|\b\d{5,7}\b/i.test(s)
  let action =
    refusal.test(s) || /^(?:return|send back|no thanks|nahi chahiye)[.! ]*$/i.test(s)
      ? 'rto'
      : payment.test(s)
        ? 'prepaid'
        : isAddress
          ? 'address_update'
          : date || slot || /reschedule|redeliver|re-?attempt|try again/i.test(s)
            ? 'reattempt'
            : predicted
  if (
    action === 'redirect' &&
    (old.action === 'address_update' || (c.reason === 'ADDRESS_ISSUE' && /\d/.test(s)))
  )
    action = 'address_update'
  if (action === 'redirect' && yes) {
    if (c.reason === 'COD_NOT_READY' && !old.action) return send('COD_NOT_READY')
    if (c.reason === 'ADDRESS_ISSUE' && !old.action) return send('ADDRESS_ISSUE')
    action = 'reattempt'
  }
  // Groq can suggest a new draft or fill in missing timing. It cannot confirm
  // anything, receive an address, or replace an explicit local day or slot.
  const partial =
    action === 'reattempt' &&
    (!date || !slot) &&
    /after|before|following|next day|breakfast|lunch|dinner|sunset|night|early|late|baad|pehle|raat|खाने|बाद|पहले|रात|பிறகு|வேலை|இரவு/i.test(
      s,
    )
  if (
    io.interpret &&
    !yes &&
    !isAddress &&
    old.action !== 'address_update' &&
    (action === 'redirect' || partial)
  ) {
    const cues = deliveryCues(s, c.last)
    if (cues) {
      let hint
      try {
        hint = await io.interpret(cues)
      } catch {
        /* Offline demo or provider unavailable. */
      }
      if (
        hint?.intent === 'reattempt' &&
        (hint.slot !== 'unknown' || hint.day !== 'unknown' || !partial)
      ) {
        action = 'reattempt'
        const offset = ['today', 'tomorrow', 'day_after_tomorrow', 'in_three_days'].indexOf(hint.day)
        if (!date && offset >= 0) date = dayAt(now, offset)
        if (!slot && ['morning', 'afternoon', 'evening'].includes(hint.slot)) slot = hint.slot
        log(c, 'Groq suggested another attempt', now)
      } else if (!partial && ['prepaid', 'rto', 'handoff'].includes(hint?.intent)) {
        log(
          c,
          {
            prepaid: 'Groq suggested prepaid',
            rto: 'Groq suggested a return',
            handoff: 'Groq suggested desk review',
          }[hint.intent],
          now,
        )
        if (hint.intent === 'handoff') return handoff()
        action = hint.intent
      } else {
        log(c, hint ? 'Groq inconclusive · local rules used' : 'Local rules used · AI unavailable', now)
      }
    }
  }
  if (action === 'redirect') {
    c.draft = {}
    c.misses = (c.misses || 0) + 1
    return c.misses >= 3 ? handoff() : send('redirect')
  }
  c.misses = 0
  if (!policy(c).actions.includes(action) || (action === 'prepaid' && c.mode !== 'COD')) return handoff()
  const d = (c.draft = { ...(action === old.action ? old : {}), action, ready: false })
  if (action === 'reattempt') {
    if (slot) d.slot = slot
    if (date) d.date = date
    if (!validDate(d.date, now)) {
      delete d.date
      return send('day')
    }
    if (!d.slot) return send('slot')
  }
  if (action === 'address_update') {
    if (/\b(?:otp|cvv|credit card|debit card|password)\b|(?:\d[ -]?){10,}/i.test(s)) return handoff()
    Object.assign(d, address(s, d))
    if (!d.line1 || !/\d/.test(d.line1) || !/\p{L}/u.test(d.line1)) return send('house')
    if (!d.landmark) return send('landmark')
    if (!/^[1-9]\d{5}$/.test(d.pincode || '')) {
      delete d.pincode
      log(c, 'Pincode rejected · format', now)
      return send('pin')
    }
    let check
    try {
      check = await io.pin(d.pincode)
    } catch {
      return handoff()
    }
    if (!check?.serviceable) {
      delete d.pincode
      log(c, 'Outside service area', now)
      return send('pin')
    }
    d.city = check.city || c.city
    log(c, 'Pincode serviceable', now)
  }
  d.ready = true
  send(action)
}
