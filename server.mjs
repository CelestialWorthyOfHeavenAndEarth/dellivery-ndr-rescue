import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import api from './api/index.js'
import { maintain } from './lib/service.mjs'
const mime = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
}
export const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname
  if (path.startsWith('/api/')) return api(req, res)
  const file = path === '/' ? 'index.html' : path.slice(1)
  try {
    if (!/^(core\/)?[\w.-]+$/.test(file)) throw Error()
    const bytes = await readFile(new URL('./public/' + file, import.meta.url))
    res.writeHead(200, { 'Content-Type': mime[file.split('.').pop()] + '; charset=utf-8' })
    res.end(bytes)
  } catch {
    res.writeHead(404)
    res.end('Not found')
  }
})
if (process.env.NODE_ENV !== 'test') {
  const port = Number(process.env.PORT || 3080)
  server.listen(port, process.env.HOST || '127.0.0.1', () =>
    console.log('NDR Rescue http://127.0.0.1:' + port),
  )
  setInterval(() => maintain().catch(() => console.error('Maintenance deferred')), 60000).unref()
}
