import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'

test('production serves the build and routes private requests to the API', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/diary-server-')
  process.env.DIARY_DIR = dir
  const { createApp } = await import('./start.mjs')
  const { closeAccounts } = await import('./auth.mjs')
  const root = dir + '/dist'
  mkdirSync(root + '/assets', { recursive: true })
  writeFileSync(root + '/index.html', 'diary')
  writeFileSync(root + '/assets/app.js', 'test')
  writeFileSync(root + '/master.key', 'private')
  const server = createApp(root)
  t.after(() => {
    server.close()
    closeAccounts()
    rmSync(dir, { recursive: true, force: true })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const get = (path) =>
    fetch('http://127.0.0.1:' + server.address().port + path)
  assert.equal(await (await get('/')).text(), 'diary')
  const js = await get('/assets/app.js?v=1')
  assert.match(js.headers.get('content-type'), /javascript/)
  assert.equal(await js.text(), 'test')
  for (const path of [
    '/master.key',
    '/.private/accounts.sqlite',
    '/server/api.mjs',
  ])
    assert.equal((await get(path)).status, 404)
  const history = await get('/api/history')
  assert.equal(history.status, 401)
  assert.equal(history.headers.get('cache-control'), 'no-store')
})
