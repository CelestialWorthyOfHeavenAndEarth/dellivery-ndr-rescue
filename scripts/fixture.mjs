// This helper is restricted to the official sandbox and is never deployed.
export async function fixture() {
  const args = process.argv.slice(2)
  const base = args.find((arg) => !arg.startsWith('--')) || 'http://127.0.0.1:3080'
  if (!args.includes('--fresh')) {
    if (!process.env.TMS_API_KEY) throw Error('Use --fresh or set a disposable TMS_API_KEY')
    return { base, key: process.env.TMS_API_KEY }
  }
  const response = await fetch('https://d2fx6o52qv8n2b.cloudfront.net/v1/sandbox/tenants', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Rescue QA' }),
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw Error('Could not provision sandbox tenant (' + response.status + ')')
  const { api_key } = await response.json()
  if (!api_key) throw Error('Invalid sandbox response')
  return { base, key: api_key }
}
