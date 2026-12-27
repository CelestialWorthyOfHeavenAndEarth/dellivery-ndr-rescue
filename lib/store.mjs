import { createCipheriv, createDecipheriv, randomBytes, createHmac } from 'node:crypto'
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync, readdirSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { sleep, ServiceError } from './tms.mjs'

const url = process.env.KV_REST_API_URL
const cloud = Boolean(url)
const dir = process.env.DATA_DIR || 'work/state'
async function redis(...command) {
  const response = await fetch(url, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
    headers: {
      Authorization: 'Bearer ' + process.env.KV_REST_API_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
  })
  if (!response.ok) throw new ServiceError(503, 'Storage unavailable')
  const result = await response.json()
  if (result.error) throw new ServiceError(503, 'Storage operation failed')
  return result.result
}

function master() {
  if (process.env.RESCUE_SECRET) return process.env.RESCUE_SECRET
  if (process.env.VERCEL || cloud) throw new ServiceError(503, 'Missing RESCUE_SECRET')
  mkdirSync(dir, { recursive: true })
  const f = dir + '/key'
  if (!existsSync(f)) writeFileSync(f, randomBytes(32), { mode: 0o600, flag: 'wx' })
  return readFileSync(f)
}
export function digest(text) {
  return createHmac('sha256', master()).update(text).digest('hex')
}
function key(name) {
  return Buffer.from(digest('store:' + name), 'hex')
}
function seal(name, obj) {
  const iv = randomBytes(12)
  const box = createCipheriv('aes-256-gcm', key(name), iv)
  const data = Buffer.concat([box.update(gzipSync(JSON.stringify(obj))), box.final()])
  return Buffer.concat([iv, box.getAuthTag(), data])
}
function unseal(name, b) {
  const box = createDecipheriv('aes-256-gcm', key(name), b.subarray(0, 12))
  box.setAuthTag(b.subarray(12, 28))
  const data = Buffer.concat([box.update(b.subarray(28)), box.final()])
  return JSON.parse(gunzipSync(data))
}
export async function read(name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new ServiceError(400, 'Invalid scope')
  if (!cloud) {
    if (process.env.VERCEL) throw new ServiceError(503, 'Connect Redis storage')
    const path = dir + '/' + name
    return { value: existsSync(path) ? unseal(name, readFileSync(path)) : {} }
  }
  const [version, body] = await redis('HMGET', 'rescue:' + name, 'version', 'body')
  return { value: body ? unseal(name, Buffer.from(body, 'base64')) : {}, version: version || '0' }
}
export async function scopes() {
  if (!cloud) return existsSync(dir) ? readdirSync(dir).filter((n) => /^tenant-[a-f0-9]+$/.test(n)) : []
  return redis('ZRANGEBYSCORE', 'rescue:timers', '-inf', Date.now(), 'LIMIT', 0, 20)
}
function deadline(value) {
  let at = value.poll ? value.synced + 60000 : Infinity
  for (const c of Object.values(value.cases || {})) {
    if (c.due) at = Math.min(at, c.due)
    if (value.poll && c.scanDue) at = Math.min(at, c.scanDue)
  }
  return Number.isFinite(at) ? Math.max(at, value.workerUntil || 0) : 0
}
// Commit the snapshot and the next wake-up together, provided the revision we
// read still matches. Never retry a TMS write inside this transaction.
const commit = `
  local previous=redis.call('HGET',KEYS[1],'version') or '0'
  if previous ~= ARGV[1] then return 0 end
  redis.call('HSET',KEYS[1],'version',tonumber(previous)+1,'body',ARGV[2])
  if ARGV[3]=='budget' then
    redis.call('EXPIRE',KEYS[1],180)
  elseif ARGV[4]=='0' then
    redis.call('ZREM',KEYS[2],ARGV[3])
  else
    redis.call('ZADD',KEYS[2],ARGV[4],ARGV[3])
  end
  return 1`

const jobs = new Map()
export async function serial(name, fn) {
  const running = (jobs.get(name) || Promise.resolve()).catch(() => {}).then(fn)
  jobs.set(name, running)
  try {
    return await running
  } finally {
    if (jobs.get(name) === running) jobs.delete(name)
  }
}
// Mutators are synchronous, with no network side-effects. Retry against the
// latest snapshot on concurrent updates from another function instance.
export function change(name, mutate) {
  return serial(name, async () => {
    for (let i = 0; i < 12; i++) {
      const { value, version } = await read(name)
      const result = mutate(value)
      if (result?.skip) return result.value
      const data = seal(name, value)
      if (!cloud) {
        mkdirSync(dir, { recursive: true })
        const path = dir + '/' + name
        writeFileSync(path + '.tmp', data, { mode: 0o600 })
        renameSync(path + '.tmp', path)
        return result
      }
      const ok = await redis(
        'EVAL',
        commit,
        2,
        'rescue:' + name,
        'rescue:timers',
        version,
        data.toString('base64'),
        name.startsWith('rate-') ? 'budget' : name,
        deadline(value),
      )
      if (ok === 1) return result
      await sleep(20 + Math.random() * 100)
    }
    throw new ServiceError(503, 'Busy, please retry')
  })
}
