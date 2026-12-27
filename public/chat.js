const ticket = location.hash.slice(1)
const form = document.querySelector('form')
const input = form.querySelector('input')
const status = document.querySelector('#status')
const messages = document.querySelector('#messages')
let count = -1,
  busy = false,
  closed = false
async function update(text) {
  if (busy || closed) return
  busy = true
  if (text) form.querySelector('button').disabled = true
  try {
    const r = await fetch('/api/channel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket, text }),
    })
    const data = await r.json()
    if (!r.ok) {
      if ([403, 404].includes(r.status)) closed = true
      throw Error(data.error)
    }
    if (text) input.value = ''
    document.querySelector('#order').textContent = data.brand + ' · Shipment ending ' + data.awb
    if (count !== data.messages.length) {
      count = data.messages.length
      messages.replaceChildren()
      for (const m of data.messages) {
        const row = document.createElement('div')
        row.className = 'bubbleRow' + (m.from === 'customer' ? ' right' : '')
        const box = document.createElement('div')
        box.className = 'bubble'
        box.textContent = m.text
        const at = document.createElement('time')
        at.textContent = new Date(m.at).toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
          timeZone: 'Asia/Kolkata',
        })
        box.append(at)
        row.append(box)
        messages.append(row)
      }
      messages.scrollTop = messages.scrollHeight
    }
    closed = ['opted_out', 'closed', 'rescued', 'returned'].includes(data.status)
    form.hidden = closed || data.pending
    status.textContent = closed
      ? 'Conversation closed'
      : data.pending
        ? 'Confirming with the courier…'
        : 'Reply STOP to opt out'
  } catch (e) {
    if (closed) document.querySelector('#order').textContent = 'This link is no longer available.'
    status.textContent = e.message
  } finally {
    busy = false
    form.querySelector('button').disabled = false
  }
}
form.onsubmit = (e) => {
  e.preventDefault()
  if (input.value.trim()) update(input.value.trim())
}
await update()
setInterval(() => {
  if (!document.hidden) update()
}, 10000)
