import { brandPolicy } from './core/agent.mjs'
import { impact } from './core/outcomes.mjs'
import { languages } from './demo.js'
import { locales } from './core/voice.mjs'
export const actionNames = {
  reattempt: 'Re-attempt',
  address_update: 'Address',
  prepaid: 'Payment link',
  rto: 'Return',
}
const esc = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const date = (at) =>
  new Date(at).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
const hint = (s) => `<p class="muted">${s}</p>`
const btn = (key, label, value = '', cls = 'outline') =>
  `<button type="button" class="${cls}" data-do="${key}" data-val="${esc(value)}">${label}</button>`
export const brandList = (rows) => [...new Set(rows.map((c) => c.brand))].sort()
export function panel(rows, sync, demo) {
  const waiting = rows.filter((c) => c.pending || c.rejected)
  const overdue = rows.filter((c) => c.due && c.due < Date.now() - 600000)
  const delayed =
    sync.workerFailed || overdue.length || Date.now() - (sync.workerAt || sync.synced) > 1200000
  const summary = demo
    ? 'Browser simulation'
    : !sync.polling
      ? 'Polling paused'
      : delayed
        ? 'Check worker'
        : 'Polling enabled'
  const callCount = rows.filter((c) => c.voice).length
  const cards = `<div class="section"><h2>Background processing</h2><strong class="opstate">${summary}</strong>
 ${hint(demo ? 'Timers advance when the demo is open. Connect a test tenant for background polling.' : `Last import ${sync.synced ? date(sync.synced) : 'pending'} · Last worker run ${sync.workerAt ? date(sync.workerAt) : 'pending'}. Polling continues until you disconnect.`)}
 <span class="subtle">${overdue.length} overdue by 10+ min · ${rows.filter((c) => c.due).length} scheduled tasks</span></div>
 <div class="section"><h2>Voice follow-up</h2><strong class="opstate">${demo ? 'Browser call simulator' : sync.voiceEnabled ? 'Test recipient enabled' : 'Phone calls disabled'}</strong>
 ${hint(demo ? 'Try the call after an unanswered reminder. Use fictional information. No phone number is dialled.' : 'Only the configured consenting test recipient can receive a call after 90 minutes of silence.')}
 ${demo ? btn('voice-demo', 'Try voice demo', '', 'primary') : `<span class="subtle">${callCount} voice attempts</span>`}</div>`
  const policies = brandList(rows)
    .map((brand) => {
      const p = brandPolicy(brand, sync.rules)
      return `<div class="oprow"><div><strong>${esc(brand)}</strong><small>${p.tone === 'warm' ? 'Warm' : 'Concise'} · ${p.languages.map((l) => languages[l]).join(', ')}</small><small>${p.actions.map((a) => actionNames[a]).join(' · ') || 'Desk only'}</small></div>${btn('brand', 'Edit', brand)}</div>`
    })
    .join('')
  const queue = waiting
    .map(
      (c) => `<div class="oprow"><div><strong>${esc(c.awb)}</strong>
 <small>${esc(actionNames[c.rejected || c.pendingAction || c.pending?.action] || 'Opt-out')} · ${c.rejected ? 'Rejected by TMS' : c.expired ? 'Slot expired' : c.retryUntil > Date.now() ? 'Retry in progress' : c.due ? 'Next retry ' + date(c.due) : 'Review required'}</small></div>
 <div class="actions">${btn('inspect', 'Open', c.id)}${c.pending && !c.expired && !(c.retryUntil > Date.now()) && (c.retryCount || c.pending.failures || !c.due || c.due <= Date.now()) ? btn('retry', 'Retry', c.id) : ''}</div></div>`,
    )
    .join('')
  return (
    cards +
    `<div class="section"><h2>Brand policies</h2>${hint('Change the greeting, supported languages and actions. New restrictions also apply to open proposals.')}${policies || hint('Load shipments to configure brands.')}</div>
 <div class="section"><h2>Write recovery · ${waiting.length}</h2>${hint('Retry an unconfirmed update using its original operation key. Review rejected or expired changes with dispatch.')}
 ${queue || '<div class="opempty">No unresolved writes</div>'}
 ${demo ? btn('failure-demo', 'Simulate a failed update') : ''}</div>`
  )
}
export function policyForm(brand, rules) {
  const p = brandPolicy(brand, rules)
  const choices = (name, source) =>
    Object.entries(source)
      .map(
        ([k, v]) =>
          `<label class="opchoice"><input type="checkbox" name="${name}" value="${k}" ${p[name].includes(k) ? 'checked' : ''}>${v}</label>`,
      )
      .join('')
  return `<form data-form="policy"><input type="hidden" name="brand" value="${esc(brand)}">
 <label>Greeting<select name="tone"><option value="warm">Warm</option><option value="concise" ${p.tone === 'concise' ? 'selected' : ''}>Concise</option></select></label>
 <fieldset><legend>Allowed languages</legend>${choices('languages', languages)}</fieldset>
 <fieldset><legend>Automated actions</legend>${choices('actions', actionNames)}</fieldset>
 <small>Restricted proposals go to the desk. STOP always applies.</small><button class="primary">Save policy</button></form>`
}
const rate = (n, d) => (d ? Math.round((100 * n) / d) + '%' : '—')
export function results(rows, demo) {
  const a = impact(rows),
    closed = a.delivered + a.returned
  const fact = (title, value, detail) =>
    `<div><small>${title}</small><strong>${value}</strong><small>${detail}</small></div>`
  return `<div class="section outcomes"><h2>${demo ? 'Simulated outcomes' : 'Carrier outcomes'}</h2><div class="opfacts">
 ${fact('Delivered', a.delivered, a.awaiting + ' awaiting final scan')}
 ${fact('RTO rate', rate(a.returned, closed), a.returned + ' of ' + closed + ' final scans')}
 ${fact('Next attempt success', rate(a.successful, a.completed), a.successful + ' of ' + a.completed + ' known attempts')}
 ${fact('Link to payment', rate(a.paid, a.links), a.paid + ' of ' + a.links + ' links paid')}</div>
 ${hint(`${a.recovered} deliveries after a rescue action. If each prevented a return, estimated freight avoided would be ₹${(a.recovered * 150).toLocaleString('en-IN')}–₹${(a.recovered * 200).toLocaleString('en-IN')}. This scenario needs a control group to establish actual savings. Unknown outcomes are excluded from delivery rates.`)}
 ${demo ? btn('demo-scans', 'Simulate carrier updates') : `<span class="subtle">${a.errors} delayed checks · Open a resolved shipment to check its latest status.</span>`}</div>`
}
export function evidence(c, demo) {
  if (!c.resolved || c.outcome === 'opt_out') return ''
  return `<div class="section"><h3>${demo ? 'Simulated carrier status' : 'Carrier status'}</h3>
 <div class="oprow"><div><strong>${{ delivered: 'Delivered', returned: 'Returned to origin' }[c.scan?.final] || 'Awaiting final scan'}</strong>
 <small>${c.scan?.paid ? 'Payment received · ' : ''}${c.scan?.error ? 'Check delayed' : c.scan?.checked ? 'Checked ' + date(c.scan.checked) : 'No scan checked yet'}</small></div></div>
 ${demo ? '' : btn('check', 'Check TMS', c.id)}</div>`
}
let recognition
export function silence() {
  if (recognition) {
    recognition.onresult = null
    recognition.abort()
    recognition = null
  }
  window.speechSynthesis?.cancel()
}
export function speak(lang, text) {
  silence()
  if (!window.speechSynthesis || !text) return
  const speech = new SpeechSynthesisUtterance(text)
  speech.lang = locales[lang]
  speech.rate = 0.96
  window.speechSynthesis.speak(speech)
}
export function listen(lang, done, fail) {
  silence()
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Speech) return fail('Speech recognition unavailable. Type your reply below.')
  const input = (recognition = new Speech())
  input.lang = locales[lang]
  input.onresult = (e) => done(e.results[0][0].transcript)
  input.onerror = () => fail('Could not hear you. Try again or type a reply.')
  input.onend = () => {
    if (recognition === input) recognition = null
  }
  input.start()
}
