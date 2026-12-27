import { globSync, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { api } from './api.mjs'

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}

export function createApp(root = 'dist') {
  // Serve a snapshot of the build. Request paths never reach the filesystem.
  const files = new Map()
  for (const path of globSync(['*', 'assets/*'], { cwd: root })) {
    const type = types[extname(path)]
    if (!type) continue
    const url = '/' + path.replaceAll('\\', '/')
    files.set(url, { type, data: readFileSync(root + '/' + path) })
  }
  if (!files.has('/index.html')) throw new Error('Run npm run build first')
  const handle = api(process.env)
  return createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    if (req.url.startsWith('/api/')) {
      req.url = req.url.slice(4)
      return handle(req, res)
    }
    const path = req.url.split('?', 1)[0]
    const file = files.get(path === '/' ? '/index.html' : path)
    if (!file) return res.writeHead(404).end()
    if (!['GET', 'HEAD'].includes(req.method))
      return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
    res.writeHead(200, {
      'Content-Type': file.type,
      'Content-Length': file.data.length,
      'Cache-Control': path.startsWith('/assets/')
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    })
    res.end(file.data)
  })
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 3000)
  createApp().listen(port, '127.0.0.1', () => {
    console.log(`Training Diary http://127.0.0.1:${port}`)
  })
}
