import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'

test('private accounts, persistent credentials and read-only agent', async (t) => {
  const dir = mkdtempSync(tmpdir() + '/diary-test-')
  process.env.DIARY_DIR = dir
  const { createAccount, login, session, closeAccounts } = await import('./auth.mjs')
  const { open, update, history } = await import('./diary.mjs')
  const { settings, chat } = await import('./provider.mjs')
  async function register(name, owner) {
    const body = { login: name, password: await createAccount(name, owner) }
    const secret = await login(body, 'local')
    assert.ok(secret)
    assert.equal(
      await login({ ...body, login: name + '-again' }, 'local'),
      undefined,
    )
    return session({ headers: { cookie: 'diary=' + secret } })
  }
  const user = await register('a', true)
  const other = await register('b', false)
  assert.equal(user.id, 'diary')
  await assert.rejects(createAccount('another', true))
  await assert.rejects(createAccount('B'))
  let db = open(user)
  const second = open(other)
  t.after(() => {
    db.close()
    second.close()
    closeAccounts()
    rmSync(dir, { recursive: true, force: true })
  })
  for (let i = 1; i <= 8; i++)
    update(db, 'save', {
      date: '2026-01-0' + i,
      title: 'Session ' + i,
      notes: 'note ' + i,
      sets: [],
      planned: i === 8,
    })
  update(second, 'save', {
    date: '2025-01-01',
    title: 'Private entry',
    sets: [],
  })
  let payload, auth
  const mock = createServer(async (req, res) => {
    auth = req.headers.authorization
    let body = ''
    for await (const part of req) body += part
    payload = JSON.parse(body)
    res.end(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                answer: 'OK',
                plan: { title: 'Draft' },
              }),
            },
          },
        ],
      }),
    )
  })
  await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve))
  t.after(() => mock.close())
  const url = 'http://127.0.0.1:' + mock.address().port + '/v1'
  const token = randomUUID()
  const provider = { url, model: 'test' }
  settings(db, user, { ...provider, token }, url)
  assert.throws(() =>
    settings(db, user, { ...provider, url: 'https://example.org/v1' }, url),
  )
  assert.ok(
    !Buffer.from(
      db.prepare('SELECT secret FROM provider').get().secret,
    ).includes(token),
  )
  db.close()
  db = open(user)
  const before = history(db)
  const body = { prompt: 'Plan', provider, thread: 1, revision: 0 }
  await assert.rejects(chat(second, other, body, url))
  await assert.rejects(chat(db, user, { ...body, provider: {} }, url))
  await chat(db, user, body, url)
  assert.equal(auth, 'Bearer ' + token)
  const content = payload.messages[0].content
  for (let i = 1; i <= 8; i++) assert.ok(content.includes('note ' + i))
  assert.ok(!content.includes('Private entry') && !content.includes(token))
  assert.deepEqual(history(db).workouts, before.workouts)
  assert.equal(history(db).messages.length, 2)
  assert.equal(history(second).messages.length, 0)

  db.close()
  db = open(user)
  update(db, 'save', { date: '2026-02-01', title: 'New session', sets: [] })
  await chat(db, user, { ...body, revision: 1, prompt: 'Follow up' }, url)
  assert.ok(payload.messages[0].content.includes('New session'))
  assert.deepEqual(
    payload.messages.slice(1, 3),
    history(db)
      .messages.slice(0, 2)
      .map((m) => ({ ...m })),
  )
  assert.equal(payload.messages[3].content, 'Follow up')
})
