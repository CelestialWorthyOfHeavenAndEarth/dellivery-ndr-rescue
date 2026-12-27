import { samples, save, fake, reasons, languages, make, nextDay } from './demo.js'
import { operate, metrics } from './core/ops.mjs'
import { turn, deliver, log, timer, validatePolicy } from './core/agent.mjs'
import { applyScan } from './core/outcomes.mjs'
import { voicePrompt } from './core/voice.mjs'
import { panel, results, evidence, brandList, policyForm, silence, speak, listen } from './operations.js'
const rulesKey = 'rescue.demo.policies'
let voiceId = ''

const $ = (id) => document.getElementById(id)
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (s) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[s],
  )
const icon = (id, size = 17) =>
  `<svg class="i" width="${size}" height="${size}" aria-hidden="true"><use href="/icons.svg#${id}"/></svg>`
const button = (action, label, symbol, cls = 'outline') =>
  `<button class="${cls}" data-do="${action}" aria-label="${esc(label || { back: 'Back to inbox', dismiss: 'Close', details: 'Case details', link: 'Copy 24-hour customer link' }[action])}">${symbol ? icon(symbol) : ''}${label}</button>`
const statuses = {
  waiting: 'Waiting',
  active: 'In chat',
  needs_ops: 'Needs ops',
  human: 'Taken over',
  rescued: 'Rescued',
  returned: 'Returned',
  closed: 'Closed',
  opted_out: 'Opted out',
}
const outcomes = {
  reattempt: 'Re-attempt scheduled',
  address_update: 'Address updated',
  prepaid: 'Payment link sent',
  rto: 'Return confirmed',
  opt_out: 'Opted out',
}
const pending = {
  reattempt: 'New delivery slot',
  address_update: 'Address correction',
  prepaid: 'Switch to prepaid',
  rto: 'Return to sender',
}
const formatTime = new Intl.DateTimeFormat('en-IN', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
  timeZone: 'Asia/Kolkata',
})
const time = (at) => formatTime.format(at).toUpperCase()
const relative = (at) => {
  let n = Math.max(0, Math.floor((Date.now() - at) / 60000))
  return n < 1
    ? 'Now'
    : n < 60
      ? n + 'm'
      : n < 1440
        ? Math.floor(n / 60) + 'h'
        : Math.floor(n / 1440) + 'd'
}
const num = (n) => n.toLocaleString('en-IN')
const price = (n) => '₹' + num(n || 0)
const pill = (c) => `<span class="pill ${c.status}">${statuses[c.status]}</span>`
const avatar = (c) =>
  `<span class="avatar a${(Number(c.awb.slice(-3)) || 0) % 6}">${esc(
    c.name
      .split(/ +/)
      .map((w) => w[0])
      .slice(0, 2)
      .join(''),
  )}</span>`
const last = (c) => c.messages.at(-1)?.at || c.created
const final = (c) => ['closed', 'opted_out', 'returned', 'rescued'].includes(c.status)
let mode = sessionStorage.getItem('source') || 'demo',
  rows = [],
  id = '',
  tab = 'all',
  page = 'inbox',
  filters = {},
  busy = false,
  sync = {},
  toastTimer,
  chatId = '',
  currentThread = ''
let drafts = {}
function toast(t) {
  $('toast').textContent = t
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4000)
}
async function api(path, data) {
  const res = await fetch(
    '/api/' + path,
    data
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
      : { cache: 'no-store' },
  )
  const body = await res.json()
  if (!res.ok) throw Error(body.error || 'Could not reach server')
  return body
}
function current() {
  return rows.find((c) => c.id === id)
}
function subset() {
  const q = $('search').value.trim().toLowerCase()
  return rows.filter(
    (c) =>
      [c.name, c.awb, c.city, c.brand].join(' ').toLowerCase().includes(q) &&
      Object.entries(filters).every(([k, v]) => !v || v === c[k]),
  )
}
function visible(base, t = tab) {
  return base.filter(
    (c) =>
      t === 'all' ||
      (t === 'ops'
        ? ['needs_ops', 'human'].includes(c.status)
        : t === 'done'
          ? final(c)
          : !final(c) && !['needs_ops', 'human'].includes(c.status)),
  )
}
function renderMetrics() {
  const m = metrics(rows)
  const values = [
    ['Contacted', num(m.contacted), 'messages-square', 'blue', 'Shipments sent a first message'],
    ['Resolved', num(m.resolved), 'circle-check', 'violet', 'Confirmed rescue or return'],
    [
      'Rescue rate',
      m.rate + '%',
      'package-check',
      'green',
      m.rescued + ' positive TMS actions ÷ ' + m.contacted + ' contacted',
    ],
    [
      'Median resolution',
      m.median === null
        ? '—'
        : Math.floor(m.median / 60000) + 'm ' + Math.round((m.median % 60000) / 1000) + 's',
      'clock-3',
      'gold',
      'First message to confirmed outcome',
    ],
  ]
  const series = rows.slice().sort((a, b) => a.created - b.created)
  const points = Array.from({ length: 14 }, (_, i) =>
    metrics(series.slice(0, Math.ceil(((i + 1) * series.length) / 14))),
  )
  function spark(idx) {
    const vs = points.map((p) => [p.contacted, p.resolved, p.rate, p.median || 0][idx])
    if (rows.length < 5) return ''
    const lo = Math.min(...vs),
      range = Math.max(1, Math.max(...vs) - lo)
    const path = vs
      .map((v, i) => (i ? 'L' : 'M') + i * 8 + ' ' + (29 - (24 * (v - lo)) / range))
      .join(' ')
    return `<svg class="spark" viewBox="0 0 104 36" aria-hidden="true"><defs><linearGradient id="g${idx}" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".2"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path d="${path} L104 36 L0 36Z" fill="url(#g${idx})"/><path d="${path}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>`
  }
  $('metrics').innerHTML = values
    .map(
      ([label, val, sym, cls, hint], i) =>
        `<div class="stat ${cls}" title="${esc(hint)}"><div class="statTop"><span>${icon(sym, 18)}</span>${label}</div><div class="value">${val}${spark(i)}</div></div>`,
    )
    .join('')
}
function renderList() {
  const base = subset(),
    list = visible(base)
  $('filter').classList.toggle('selected', Object.values(filters).some(Boolean))
  $('tabs').innerHTML = [
    ['all', 'All'],
    ['open', 'Open'],
    ['ops', 'Needs ops'],
    ['done', 'Closed'],
  ]
    .map(
      ([key, label]) =>
        `<button data-do="tab" data-val="${key}" class="${tab === key ? 'selected' : ''}">${label} <small>${visible(base, key).length}</small></button>`,
    )
    .join('')
  if (!list.some((c) => c.id === id)) id = list[0]?.id || ''
  const scroll = $('list').scrollTop
  $('list').innerHTML =
    list
      .map(
        (
          c,
        ) => `<button data-do="select" class="row ${id === c.id ? 'chosen' : ''}" data-val="${esc(c.id)}">${avatar(c)}<div class="rowbody">
    <div><strong>${esc(c.name)}</strong><time>${relative(last(c))}</time></div>
    <span class="tracking">${esc(c.awb)} · ${esc(c.brand)}</span>
    <div><span class="reason">${esc(reasons[c.reason])}</span>${pill(c)}</div>
    </div></button>`,
      )
      .join('') ||
    `<div class="empty">No matching conversations.${button('reset', 'Clear filters', 'rotate-ccw')}</div>`
  $('list').scrollTop = scroll
}
function bubbles(c, customer = false) {
  return c.messages
    .map((m) => {
      const me = customer ? m.from === 'customer' : m.from !== 'customer'
      return `<div class="bubbleRow ${me ? 'right' : ''}">
    <div class="bubble">${!customer && m.from !== 'customer' ? `<b>${icon(m.from === 'ops' ? 'headset' : 'bot', 15)}${m.from === 'ops' ? 'Operator' : 'Rescue agent'}</b>` : ''}
    <div>${esc(m.text)}</div><time>${time(m.at)}${me ? icon('check-check', 15) : ''}</time></div></div>`
    })
    .join('')
}
function composer(c, customer) {
  const ops = !customer && c.status === 'human'
  const key = (ops ? 'ops' : 'user') + c.id
  if (final(c) || c.pending)
    return `<div class="closedMsg">${icon(c.pending ? 'clock-3' : 'circle-check')}${c.pending ? 'TMS confirmation pending' : outcomes[c.outcome] || statuses[c.status]}</div>`
  return `<form class="composer" data-form="${ops ? 'reply' : 'customer'}" data-id="${c.id}"><input data-draft="${key}" required maxlength="1000" placeholder="${ops ? 'Reply as operator…' : 'Type a message…'}" aria-label="Message" value="${esc(drafts[key] || '')}"><button class="send" aria-label="Send message">${icon('send-horizontal', 19)}</button></form>`
}
function renderThread() {
  const c = current()
  if (!c) {
    $('thread').innerHTML = '<div class="empty">Select a conversation to see its history.</div>'
    $('details').innerHTML = ''
    currentThread = ''
    return
  }
  const signature = JSON.stringify(c)
  if (signature === currentThread) return
  currentThread = signature
  const human = c.status === 'human'
  const can = !final(c) && !c.pending
  const lastDay = new Date(last(c)).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  const today = new Date().toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  $('thread').innerHTML = `<div class="chatHead">
  ${button('back', '', 'arrow-left', 'back icononly')}\n${avatar(c)}<div class="person"><h2>${esc(c.name)}</h2><span>${icon('languages', 14)}${languages[c.lang]}<i></i>${can ? (human ? 'Operator' : c.status === 'needs_ops' ? 'Needs ops' : 'AI agent') : statuses[c.status]}</span></div>
  ${can ? button(human ? 'release' : 'take', human ? 'Resume AI' : 'Take over', human ? 'bot' : 'headset') : pill(c)}
  ${button('details', '', 'panel-right-open', 'mobileDetails icononly')}
  </div>
  <div class="messages" id="messages"><div class="day">${lastDay === today ? 'Today' : lastDay}</div>${bubbles(c)}</div>
  <div class="threadFoot">${human ? composer(c, false) : `<div class="agentState">${icon(can ? 'bot' : 'circle-check', 20)}<span>${c.pending ? 'Awaiting TMS' : c.status === 'needs_ops' ? 'Waiting for an operator' : can ? 'Agent handling chat' : outcomes[c.outcome] || statuses[c.status]}</span></div>`}
  <div class="actions">${mode === 'live' ? button('link', '', 'link-2', 'icononly') : ''}${button('chat', 'Customer chat', 'smartphone', 'outline chatButton')}</div></div>`
  $('messages').scrollTop = $('messages').scrollHeight
  const d = c.draft
  const facts = [
    ['AWB', c.awb],
    ['Brand', c.brand],
    ['Destination', c.city],
    ['Payment', (c.mode === 'PREPAID_PENDING' ? 'Link sent' : c.mode) + ' · ' + price(c.amount)],
    ['Attempt', '#' + c.attempt],
  ]
  const summary = c.pending ? 'Awaiting TMS' : outcomes[c.outcome] || pending[d.action]
  const events = c.timeline.slice().reverse()
  $('details').innerHTML = `<div class="section"><h3>${icon('package', 19)}Shipment details</h3>
  <dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
  <div class="issue">${icon('circle-alert', 16)}${esc(reasons[c.reason])}</div></div>
  ${summary ? `<div class="section proposal"><h3>${icon('clipboard-list', 18)}${c.outcome ? 'Outcome' : 'Proposed action'}</h3><strong>${summary}</strong>${d.date ? `<p>${esc(d.date)} · ${esc(d.slot)}</p>` : ''}<span>${c.outcome ? (mode === 'demo' ? 'Simulated TMS' : 'TMS acknowledged') : c.pending ? 'Syncing' : d.ready ? 'Awaiting confirmation' : 'Collecting details'}</span></div>` : ''}
  ${evidence(c, mode === 'demo')}
  <div class="section history"><h3>${icon('history', 18)}Timeline</h3>${events.map((e) => `<div class="event"><span>${esc(e.name)}</span><time title="${new Date(e.at).toLocaleString('en-IN')}">${time(e.at)}</time></div>`).join('')}</div>`
}
function render() {
  $('nav').innerHTML =
    button('inbox', 'Inbox', 'inbox', page === 'inbox' ? 'activeNav' : '') +
    button('stats', 'Performance', 'chart-no-axes-combined', page === 'stats' ? 'activeNav' : '') +
    button('operations', 'Operations', 'sliders-horizontal', page === 'operations' ? 'activeNav' : '')
  $('source').innerHTML =
    icon('database', 15) + (mode === 'demo' ? 'Demo data' : 'TMS sandbox') + icon('chevron-down', 14)
  $('help').innerHTML = icon('circle-help', 20)
  $('title').textContent = { inbox: 'Rescue inbox', stats: 'Performance', operations: 'Operations' }[
    page
  ]
  $('live').innerHTML = `<span class="pulse"></span>${mode === 'demo' ? 'Simulation' : 'Live'}`
  $('refresh').innerHTML =
    icon('refresh-cw', 16) + (mode === 'demo' ? 'Refresh' : sync.next ? 'Load next 50' : 'Sync TMS')
  $('add').innerHTML = icon('plus', 18) + (mode === 'demo' ? 'New conversation' : 'Open AWB')
  $('searchIcon').innerHTML = icon('search', 17)
  $('filter').innerHTML = icon('sliders-horizontal', 17)
  $('workspace').hidden = page !== 'inbox'
  $('analysis').hidden = page !== 'stats'
  $('operations').hidden = page !== 'operations'
  if (page === 'operations') $('operations').innerHTML = panel(rows, sync, mode === 'demo')
  renderMetrics()
  renderList()
  renderThread()
  if (page === 'stats') analytics()
  if (chatId && $('modal').open) renderChat()
}
function analytics() {
  const m = metrics(rows)
  function panel(title, entries) {
    return `<div class="section"><h2>${title}</h2>${entries.map(([name, n]) => `<div class="barrow"><span>${esc(name)}</span><div><i style="width:${(100 * n) / (rows.length || 1)}%"></i></div><b>${n}</b></div>`).join('')}</div>`
  }
  $('analysis').innerHTML =
    results(rows, mode === 'demo') +
    panel(
      'Failure reasons',
      Object.entries(reasons).map(([k, v]) => [v, rows.filter((c) => c.reason === k).length]),
    ) +
    panel(
      'Conversation status',
      Object.entries(statuses).map(([k, v]) => [v, rows.filter((c) => c.status === k).length]),
    ) +
    `<div class="section"><h2>Cost per rescue</h2><h1>${m.rescued ? '₹' + ((0.5 * m.outbound) / m.rescued).toFixed(2) : '—'}</h1><p>Modelled at ₹0.50 per outbound message. ${m.outbound} messages, ${m.rescued} positive actions. Excludes operator time and hosting.</p></div><div class="section"><h2>About these metrics</h2><p>${mode === 'demo' ? 'Simulated shipments' : rows.length + ' loaded shipments'} · all time. Rescues count confirmed slots, address changes and payment links. A link does not confirm payment. Delivery success requires a later scan.</p><p>Return confirmations count toward resolution. Times are shown in IST.</p></div>`
}

function modal(title, body, cls = '') {
  $('modal').className = cls
  $('modal').innerHTML =
    `<div class="modalHead"><h2>${esc(title)}</h2>${button('dismiss', '', 'x', 'icononly')}</div>${body}`
  if (!$('modal').open) $('modal').showModal()
}
function select(name, label, vals, chosen = '') {
  return `<label>${label}<select name="${name}">${Object.entries(vals)
    .map(([k, v]) => `<option value="${esc(k)}" ${k === chosen ? 'selected' : ''}>${esc(v)}</option>`)
    .join('')}</select></label>`
}
let chatSig = ''
function renderChat() {
  const c = rows.find((r) => r.id === chatId)
  if (!c) return
  if ($('modal').open && chatSig === JSON.stringify(c)) return
  chatSig = JSON.stringify(c)
  const isHuman = ['needs_ops', 'human'].includes(c.status)
  let choices = c.draft.ready
    ? ['Yes, correct', 'No']
    : c.reason === 'ADDRESS_ISSUE'
      ? ['Flat 3, Lake Road, near City Mall, 560038']
      : c.reason === 'COD_NOT_READY'
        ? ['Send a UPI link', nextDay() + ' morning']
        : [nextDay() + ' morning', 'Return it']
  modal(
    'Dellivery',
    `<div class="customerInfo">${esc(c.brand)} · ${esc(c.awb)} · ${mode === 'demo' ? 'Simulation' : 'Sandbox'}</div>
    <div id="chatBody" class="messages">${bubbles(c, true)}</div>
    ${!final(c) && !isHuman && !c.pending ? `<div class="choices">${choices.map((s) => `<button data-do="choice" data-val="${esc(s)}">${esc(s)}</button>`).join('')}</div>` : ''}
    ${composer(c, true)}<small>Customer view · Reply STOP to opt out</small>`,
    'phone',
  )
  $('chatBody').scrollTop = $('chatBody').scrollHeight
}
function clear() {
  tab = 'all'
  filters = {}
  $('search').value = ''
  id = ''
  currentThread = ''
}
async function refresh() {
  if (mode === 'demo') {
    rows = await samples()
    sync = { rules: JSON.parse(localStorage.getItem(rulesKey) || '{}') }
  } else {
    sync = await api('desk')
    rows = sync.cases
  }
  rows.sort((a, b) => last(b) - last(a))
  render()
}
async function sendOp(op, text = '', caseId = id) {
  const c = rows.find((r) => r.id === caseId)
  if (mode === 'demo') {
    if (op === 'customer')
      await turn(c, text, {
        ...fake,
        interpret: async (cues) => (await api('demo/intent', cues)).hint,
      })
    else {
      const error = operate(c, op, text)
      if (error) throw Error(error)
    }
    save(rows)
  } else {
    const data = await api('desk', { op, text, id: caseId })
    rows = data.cases
    sync = data
  }
  const key = (op === 'reply' ? 'ops' : 'user') + caseId
  delete drafts[key]
  if (!visible(subset()).some((c) => c.id === caseId)) {
    clear()
    id = caseId
  }
  rows.sort((a, b) => last(b) - last(a))
  render()
}
function voiceView(c) {
  const active = !final(c) && !['human', 'needs_ops'].includes(c.status)
  const prompt =
    c.status === 'opted_out'
      ? 'Opted out'
      : c.messages.some((m) => m.from === 'customer')
        ? c.messages.at(-1).text
        : voicePrompt(c.lang)
  modal(
    'Voice demo',
    `<div class="voicebox"><strong>${active ? 'Call connected' : 'Call ended'} · ${languages[c.lang]}</strong>
    <p>${esc(prompt)}</p>${
      active
        ? `<div class="actions">${button('repeat', 'Replay', 'refresh-cw')}${button('listen', 'Speak', 'messages-square')}</div>
    <small id="voiceState">Your browser may process audio remotely. Use fictional replies only.</small>`
        : ''
    }</div>
    ${
      active
        ? `<form data-form="voice"><label>Review or type your reply<input id="spoken" name="text" required maxlength="300" placeholder="Tomorrow after lunch" autocomplete="off"></label>
    <div class="actions"><button class="primary">Send reply</button>${button('hangup', 'End call', '')}</div></form>`
        : button('inspect', 'View timeline', 'history').replace(
            'data-do=',
            `data-val="${esc(c.id)}" data-do=`,
          )
    }`,
  )
  if (c.status !== 'opted_out') speak(c.lang, prompt)
}
function hangup() {
  silence()
  const c = rows.find((c) => c.id === voiceId)
  voiceId = ''
  if (!c || mode !== 'demo') return
  if (!final(c) && c.status !== 'human') {
    c.status = 'needs_ops'
    c.due = null
    c.draft = {}
  }
  c.voice.stage = 'ended'
  log(c, 'Simulated call ended')
  save(rows)
  render()
}
async function handle(action, value) {
  switch (action) {
    case 'brand':
      modal(value + ' policy', policyForm(value, sync.rules))
      break
    case 'inspect':
      if ($('modal').open) $('modal').close()
      clear()
      page = 'inbox'
      id = value
      $('workspace').classList.add('reading')
      render()
      break
    case 'check':
    case 'retry': {
      const c = rows.find((c) => c.id === value)
      if (!c) return
      if (mode === 'demo') {
        if (action !== 'retry' || !c.pending) return
        log(c, 'Operator requested retry')
        await deliver(c, fake)
        save(rows)
        await refresh()
      } else {
        sync = await api('desk', { op: action, id: value })
        rows = sync.cases
        render()
      }
      const row = rows.find((r) => r.id === value)
      if ($('modal').open) $('modal').close()
      toast(
        action === 'check'
          ? row.scan?.error
            ? 'Check deferred'
            : 'Carrier status checked'
          : row.rejected
            ? 'TMS rejected the update · review required'
            : row.pending
              ? 'Still awaiting TMS'
              : 'Update acknowledged',
      )
      break
    }
    case 'demo-scans': {
      if (mode !== 'demo') return
      let n = 0
      for (const c of rows.filter((c) => c.resolved && !c.scan && c.outcome !== 'opt_out')) {
        n++
        const status = c.outcome === 'rto' || n % 6 === 0 ? 'RETURNED_TO_ORIGIN' : 'DELIVERED'
        applyScan(c, {
          status,
          payment_status: c.outcome === 'prepaid' && status === 'DELIVERED' ? 'PAID' : 'UNKNOWN',
          timeline: [
            { event: 'REATTEMPT_SCHEDULED' },
            { event: status === 'DELIVERED' ? 'DELIVERED' : 'DELIVERY_FAILED' },
          ],
        })
      }
      save(rows)
      render()
      toast(n + ' simulated outcomes added')
      break
    }
    case 'failure-demo': {
      if (mode !== 'demo') return
      const c = make(rows.length, Date.now() - 60000, 'CUSTOMER_NOT_REACHABLE', 'en', 'Training')
      await turn(c, nextDay() + ' afternoon', fake)
      await turn(c, 'yes', {
        ...fake,
        write: async () => {
          throw Error('Simulated timeout')
        },
      })
      rows.unshift(c)
      save(rows)
      render()
      toast('Sample update queued for recovery')
      break
    }
    case 'voice-demo':
      if (mode === 'demo')
        modal(
          'Simulate a follow-up',
          `<p>Skip ahead 90 minutes after a missed delivery. Answer a simulated call in this browser after one unanswered reminder.</p><form data-form="ring">${select('lang', 'Call language', languages)}<button class="primary">Answer demo call</button></form>`,
        )
      break
    case 'repeat':
      voiceView(rows.find((r) => r.id === voiceId))
      break
    case 'listen': {
      const c = rows.find((r) => r.id === voiceId)
      if (!c) return
      const status = $('voiceState'),
        field = $('spoken')
      status.textContent = 'Listening…'
      listen(
        c.lang,
        (text) => {
          field.value = text
          status.textContent = 'Check the transcript, then send your reply.'
        },
        (err) => (status.textContent = err),
      )
      break
    }
    case 'hangup':
      $('modal').close()
      break
    case 'operations':
    case 'stats':
    case 'inbox':
      page = action
      render()
      break
    case 'select':
      id = value
      $('workspace').classList.add('reading')
      renderList()
      renderThread()
      break
    case 'back':
      $('workspace').classList.remove('reading')
      break
    case 'details':
      modal('Case overview', $('details').innerHTML)
      break
    case 'dismiss':
      $('modal').close()
      break
    case 'reset':
      clear()
      render()
      $('modal').close()
      break
    case 'tab':
      tab = value
      renderList()
      renderThread()
      break
    case 'add':
      modal(
        mode === 'demo' ? 'New simulation' : 'Open shipment',
        `<form data-form="start">${mode === 'demo' ? select('reason', 'Failure reason', reasons) + select('lang', 'Opening language', languages) + select('brand', 'Brand', Object.fromEntries(brandList(rows).map((b) => [b, b]))) : '<label>AWB<input name="awb" placeholder="Shipment tracking number" required maxlength="80"></label>'}<button class="primary">Start conversation</button></form>`,
      )
      break
    case 'filter':
      modal(
        'Filter inbox',
        `<form data-form="filter">${select('reason', 'Failure reason', { '': 'All reasons', ...reasons }, filters.reason)}${select('status', 'Status', { '': 'All statuses', ...statuses }, filters.status)}${select('lang', 'Language', { '': 'All languages', ...languages }, filters.lang)}${select('brand', 'Brand', { '': 'All brands', ...Object.fromEntries(rows.map((c) => [c.brand, c.brand])) }, filters.brand)}<div class="actions"><button class="outline" data-do="reset" type="button">Reset</button><button class="primary">Apply filters</button></div></form>`,
      )
      break
    case 'source':
      modal(
        'Data source',
        mode === 'demo'
          ? `<p>Demo chats are stored in this browser. Use fictional data only. For unclear replies, Groq can interpret filtered delivery words. Connect a Dellivery test tenant to poll live NDRs and write confirmed actions.</p><form data-form="connect"><label>Sandbox API key<input type="password" autocomplete="off" required name="key" placeholder="Paste your sandbox key"></label><button class="primary">Connect sandbox</button></form><p class="hint">Connecting starts polling for this tenant. You can pause it by disconnecting.</p>`
          : `<p>${rows.length} conversations loaded. The feed has ${sync.total} open NDRs. Use the sync control to load additional pages.</p>${button('disconnect', 'Disconnect sandbox', 'unplug')}`,
      )
      break
    case 'disconnect':
      await api('logout', {})
      sessionStorage.removeItem('source')
      mode = 'demo'
      clear()
      $('modal').close()
      await refresh()
      break
    case 'help':
      modal(
        'Using the rescue desk',
        `<p>Open a shipment and select <b>Customer chat</b> to play the customer in English, Hindi, Hinglish or Tamil. Confirm the proposed action to finish.</p><p><b>Take over</b> pauses automated replies. Send a message as the operator, then use <b>Resume AI</b> to let the assistant handle the next request.</p><p>The demo simulates writes and pincode checks. Select <b>Demo data</b> to connect a sandbox key. All times are IST.</p>`,
      )
      break
    case 'take':
    case 'release':
      await sendOp(action)
      break
    case 'link': {
      const { ticket } = await api('link', { id })
      const url = location.origin + '/chat.html#' + ticket
      try {
        await navigator.clipboard.writeText(url)
        toast('Private customer link copied · expires in 24 hours')
      } catch {
        modal(
          'Private link · expires in 24 hours',
          `<label>Only share with this customer<input readonly value="${esc(url)}"></label>`,
        )
      }
      break
    }
    case 'chat':
      chatId = id
      renderChat()
      break
    case 'choice':
      await sendOp('customer', value, chatId)
      break
    case 'refresh':
      if (mode === 'live') {
        sync = await api('desk', { op: 'sync' })
        rows = sync.cases
        rows.sort((a, b) => last(b) - last(a))
        render()
      } else await refresh()
      toast('Inbox refreshed')
      break
  }
}
async function task(fn) {
  if (busy) return
  busy = true
  document.body.classList.add('busy')
  try {
    await fn()
  } catch (e) {
    toast(e.message)
    if ($('modal').open) {
      $('modal').querySelector('.error')?.remove()
      const p = document.createElement('p')
      p.className = 'error'
      p.textContent = e.message
      $('modal').append(p)
    }
  } finally {
    busy = false
    document.body.classList.remove('busy')
  }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]')
  if (!el) return
  e.preventDefault()
  task(() => handle(el.dataset.do, el.dataset.val))
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  const f = e.target,
    op = f.dataset.form,
    values = Object.fromEntries(new FormData(f))
  task(async () => {
    if (op === 'policy') {
      const data = new FormData(f)
      const p = validatePolicy({
        tone: values.tone,
        languages: data.getAll('languages'),
        actions: data.getAll('actions'),
      })
      if (!p) throw Error('Select at least one language.')
      if (mode === 'demo') {
        sync.rules[values.brand] = p
        localStorage.setItem(rulesKey, JSON.stringify(sync.rules))
        for (const c of rows.filter((r) => r.brand === values.brand && !final(r) && !r.pending)) {
          c.policy = p
          if (!p.languages.includes(c.lang) || (c.draft.action && !p.actions.includes(c.draft.action))) {
            c.draft = {}
            c.due = null
            if (c.status !== 'human') c.status = 'needs_ops'
            log(c, 'Assigned to desk · brand policy changed')
          }
        }
        save(rows)
      } else await api('desk', { op: 'policy', brand: values.brand, policy: p })
      await refresh()
      toast('Brand policy saved')
    }
    if (op === 'ring' && mode === 'demo') {
      const start = Date.now() - 5400000
      const c = make(rows.length, start, 'CUSTOMER_NOT_REACHABLE', values.lang, 'Training')
      timer(c, start + 1800000)
      timer(c, start + 5400000)
      c.status = 'active'
      c.voice = { stage: 'speaking' }
      log(c, 'Simulated outbound call answered')
      rows.unshift(c)
      voiceId = c.id
      save(rows)
      render()
      voiceView(c)
      return
    }
    if (op === 'voice' && mode === 'demo') {
      if (!values.text?.trim()) return
      await sendOp('customer', values.text.trim(), voiceId)
      voiceView(rows.find((r) => r.id === voiceId))
      return
    }
    if (op === 'reply' || op === 'customer') {
      const input = f.querySelector('input')
      if (input.value.trim()) await sendOp(op, input.value.trim(), f.dataset.id)
      return
    }
    if (op === 'filter') {
      filters = values
      tab = 'all'
      render()
    }
    if (op === 'connect') {
      await api('connect', { tms_api_key: values.key.trim() })
      mode = 'live'
      sessionStorage.setItem('source', mode)
      clear()
      await refresh()
    }
    if (op === 'start') {
      clear()
      page = 'inbox'
      if (mode === 'demo') {
        const c = make(rows.length, Date.now(), values.reason, values.lang, values.brand, sync.rules)
        rows.unshift(c)
        save(rows)
        id = c.id
      } else {
        id = (await api('desk', { op: 'start', awb: values.awb.trim() })).id
      }
      await refresh()
      $('list').scrollTop = 0
      $('workspace').classList.add('reading')
    }
    $('modal').close()
  })
})
$('modal').addEventListener('close', () => {
  if (voiceId) hangup()
  chatId = ''
  chatSig = ''
})
document.addEventListener('input', (e) => {
  if (e.target.dataset.draft) drafts[e.target.dataset.draft] = e.target.value
  if (e.target.id === 'search') {
    renderList()
    renderThread()
  }
})
window.addEventListener('storage', () => {
  if (mode === 'demo' && !busy) task(refresh)
})
setInterval(() => {
  if (!busy && !document.hidden) task(refresh)
}, 15000)
await task(async () => {
  try {
    await refresh()
  } catch (err) {
    mode = 'demo'
    sessionStorage.removeItem('source')
    await refresh()
    throw err
  }
})
