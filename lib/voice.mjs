import { createHmac, timingSafeEqual } from 'node:crypto'
import { change } from './store.mjs'
import { ServiceError } from './tms.mjs'
import { log, brandPolicy } from '../public/core/agent.mjs'
import { locales, voicePrompt } from '../public/core/voice.mjs'
export { voicePrompt }

// The pilot never derives a dial target from an uploaded row or HTTP input.
function configured(e) {
  return (
    e.VOICE_ENABLED === 'true' &&
    e.VOICE_CONSENT === 'confirmed' &&
    /^AC[a-f0-9]{32}$/i.test(e.TWILIO_ACCOUNT_SID) &&
    !!e.TWILIO_AUTH_TOKEN &&
    [e.TWILIO_FROM, e.VOICE_TEST_TO].every((n) => /^\+[1-9]\d{7,14}$/.test(n)) &&
    !!e.VOICE_TMS_API_KEY &&
    !!e.VOICE_TEST_AWB &&
    /^https:\/\/[a-z0-9.-]+$/i.test(e.VOICE_ORIGIN)
  )
}
export const phoneEnabled = () => Boolean(configured(process.env))
export function voiceAllowed(c, key, e = process.env, now = Date.now()) {
  return (
    configured(e) &&
    e.VOICE_TMS_API_KEY === key &&
    c?.awb === e.VOICE_TEST_AWB &&
    c.status === 'needs_ops' &&
    c.last === 'no_reply' &&
    c.reminded &&
    !c.pending &&
    !c.resolved &&
    !c.voice &&
    (c.policy || brandPolicy(c.brand)).actions.includes('reattempt') &&
    (c.policy || brandPolicy(c.brand)).languages.includes(c.lang) &&
    now - c.created >= 90 * 60000 &&
    !c.messages.some((m) => m.from !== 'agent') &&
    now - c.created < 3 * 3600000
  )
}
const hook = (step, e) => e.VOICE_ORIGIN + '/api/voice/' + step
export async function dispatchVoice(scope, id, e = process.env, request = fetch) {
  // Commit the single attempt before dialling. A lost provider response must
  // never lead to another paid call.
  const claimed = await change(scope, (state) => {
    const c = state.cases[id]
    if (!state.poll || !voiceAllowed(c, state.key, e) || state.stops[c.contact])
      return { skip: true, value: false }
    c.voice = { stage: 'dialing', step: 0, expires: Date.now() + 300000 }
    c.status = 'waiting'
    c.due = c.voice.expires
    c.rev++
    log(c, 'Outbound voice attempt reserved')
    return true
  })
  if (!claimed) return
  let sid
  try {
    const response = await request(
      `https://api.twilio.com/2010-04-01/Accounts/${e.TWILIO_ACCOUNT_SID}/Calls.json`,
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(9000),
        headers: {
          Authorization:
            'Basic ' + Buffer.from(e.TWILIO_ACCOUNT_SID + ':' + e.TWILIO_AUTH_TOKEN).toString('base64'),
        },
        body: new URLSearchParams({
          To: e.VOICE_TEST_TO,
          From: e.TWILIO_FROM,
          Url: hook(0, e),
          Method: 'POST',
          Timeout: '25',
          TimeLimit: '180',
          Record: 'false',
        }),
      },
    )
    if (response.ok) sid = (await response.json()).sid
  } catch {
    /* No automatic redial on ambiguous failure. */
  }
  await change(scope, (state) => {
    const c = state.cases[id]
    if (c.voice?.stage !== 'dialing' || c.status !== 'waiting') return { skip: true }
    if (/^CA[0-9a-f]{32}$/i.test(sid)) {
      c.voice.sid = sid
      log(c, 'Provider accepted voice call')
    } else {
      c.voice.stage = 'ended'
      c.status = 'needs_ops'
      c.due = null
      log(c, 'Call unconfirmed · no redial')
    }
    c.rev++
  })
}

const xml = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
export const endVoice = () => '<Response><Hangup/></Response>'
export function voiceXml(lang, prompt, step, done, e = process.env) {
  if (!prompt) return endVoice()
  const locale = locales[lang] || 'en-IN'
  const say = `<Say voice="Google.${locale}-Standard-A" language="${locale}">${xml(prompt)}</Say>`
  if (done) return `<Response>${say}<Hangup/></Response>`
  return `<Response><Gather action="${hook(step, e)}" input="speech dtmf" numDigits="1" language="${locale}" speechTimeout="auto" timeout="6" actionOnEmptyResult="true" method="POST">${say}</Gather><Hangup/></Response>`
}
export async function verifyVoice(req, step, e = process.env) {
  const denied = new ServiceError(403, 'Call unavailable')
  if (!configured(e) || !req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))
    throw denied
  let b = req.body
  if (b === undefined) {
    b = ''
    req.setEncoding('utf8')
    for await (const chunk of req) {
      b += chunk
      if (b.length > 12000) throw denied
    }
  }
  const form =
    typeof b === 'string' || Buffer.isBuffer(b) ? Object.fromEntries(new URLSearchParams(String(b))) : b
  if (
    !form ||
    form.AccountSid !== e.TWILIO_ACCOUNT_SID ||
    form.To !== e.VOICE_TEST_TO ||
    !/^CA[0-9a-f]{32}$/i.test(form.CallSid) ||
    Object.values(form).some((v) => typeof v !== 'string')
  )
    throw denied
  const canonical =
    hook(step, e) +
    Object.keys(form)
      .sort()
      .map((k) => k + form[k])
      .join('')
  const expected = createHmac('sha1', e.TWILIO_AUTH_TOKEN).update(canonical).digest()
  const actual = Buffer.from(req.headers['x-twilio-signature'] || '', 'base64')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw denied
  return form
}
