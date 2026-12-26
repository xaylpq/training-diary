import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'diary-memory-'))
process.env.DIARY_DIR = dir
const { open, history, update } = await import('./diary.mjs')
const { manage, conversation, state } = await import('./memory.mjs')
const { usage, runChat } = await import('./context.mjs')
test.after(() => rmSync(dir, { recursive: true, force: true }))
const user = { id: 'owner', login: 'test' }
function current(db) {
  const { thread, assistant } = conversation(db)
  return {
    thread: thread.id,
    revision: thread.revision,
    version: assistant.version,
  }
}
function act(db, action, values = {}) {
  return manage(db, action, { ...current(db), ...values })
}
function ask(db, fn, values = {}) {
  return runChat(db, user, { ...current(db), prompt: 'Вопрос', ...values }, fn)
}

test('migrates messages once, scopes summary, rename and deletion to one thread', async () => {
  const legacy = new DatabaseSync(join(dir, 'owner.sqlite'))
  legacy.exec(
    "CREATE TABLE messages(id INTEGER PRIMARY KEY,role TEXT,content TEXT);INSERT INTO messages(role,content) VALUES('user','Старый вопрос')",
  )
  legacy.close()
  let db = open(user)
  assert.equal(history(db).messages.length, 1)
  await ask(db, async () => ({ content: 'Старое резюме' }), { refresh: true })
  act(db, 'newThread')
  act(db, 'renameThread', { title: 'Второй' })
  await ask(db, async (messages) => {
    assert.equal(messages.length, 2)
    assert.ok(!JSON.stringify(messages).includes('Старое резюме'))
    return { content: 'Новый ответ' }
  })
  act(db, 'switchThread', { target: 1 })
  assert.equal(conversation(db).thread.summary, 'Старое резюме')
  assert.throws(() => act(db, 'deleteThread'))
  act(db, 'deleteThread', { confirmed: true })
  db.close()
  db = open(user)
  assert.equal(conversation(db).thread.title, 'Второй')
  assert.equal(conversation(db).threads.length, 1)
  assert.equal(conversation(db).messages.length, 2)
  act(db, 'deleteThread', { confirmed: true })
  assert.equal(conversation(db).messages.length, 0)
  db.close()
})

test('only explicit current approvals can replace, edit or erase memory', async () => {
  const db = open({ id: 'approval' })
  const propose = () =>
    ask(db, async () => ({
      content: JSON.stringify({
        answer: 'Запомнить?',
        memory: 'Не бегать',
        confirmed: true,
      }),
    }))
  await propose()
  assert.equal(state(db).memory, '')
  const message = conversation(db).suggestions[0].message
  const change = { field: 'memory', value: 'Только ходьба', message }
  assert.throws(() => act(db, 'remember', change))
  act(db, 'reject', { message })
  assert.throws(() => act(db, 'remember', { ...change, confirmed: true }))
  assert.equal(state(db).memory, '')
  await propose()
  change.message = conversation(db).suggestions[0].message
  const approval = { ...current(db), ...change, confirmed: true }
  act(db, 'remember', approval)
  assert.throws(() => act(db, 'remember', approval))
  assert.throws(() => act(db, 'remember', { field: 'memory', value: '' }))
  act(db, 'remember', {
    field: 'profile',
    value: 'Цель: выносливость',
    confirmed: true,
  })
  act(db, 'newThread')
  await ask(db, async (messages) => {
    assert.match(messages[0].content, /Только ходьба/)
    assert.match(messages[0].content, /выносливость/)
    return { content: 'OK' }
  })
  act(db, 'remember', { field: 'memory', value: '', confirmed: true })
  assert.equal(state(db).memory, '')
  db.close()
})

test('automatic rolling summary keeps originals, survives errors and cannot write long-term memory', async () => {
  const db = open({ id: 'auto' })
  db.exec('UPDATE assistant_state SET capacity=4096')
  const add = db.prepare(
    "INSERT INTO messages(role,content) VALUES('user',?),('assistant','OK')",
  )
  for (let n = 0; n < 28; n++) add.run('длинный диалог '.repeat(60))
  const before = conversation(db)
  assert.ok(usage(db, user).used >= 3072)
  await assert.rejects(
    ask(db, async () => {
      throw Error('offline')
    }),
  )
  assert.deepEqual(conversation(db), before)
  let calls = 0
  await ask(db, async (messages) => {
    if (messages[0].content.startsWith('Сожми')) {
      calls++
      return { content: 'Обсудили цели' }
    }
    assert.match(messages[0].content, /Обсудили цели/)
    assert.equal(messages.at(-1).content, 'Вопрос')
    return { content: 'Ответ' }
  })
  assert.ok(calls > 0)
  assert.ok(usage(db, user).used < 3072)
  const after = conversation(db)
  assert.deepEqual(after.messages.slice(0, -2), before.messages)
  assert.ok(after.thread.through_id > 0)
  assert.equal(after.assistant.memory, '')
  db.close()
})

test('read-only tool returns historical data outside recent snapshot, blocks write tools', async () => {
  const db = open({ id: 'lookup' })
  for (let n = 1; n <= 12; n++)
    update(db, 'save', {
      date: '2026-03-' + String(n).padStart(2, '0'),
      title: 'Workout ' + n,
      notes: 'detail-' + n + '!',
      sets: [],
    })
  let calls = 0
  await ask(db, async (messages) => {
    if (!calls++) {
      assert.ok(!messages[0].content.includes('detail-1!'))
      return {
        tool_calls: [
          {
            id: 'a',
            type: 'function',
            function: { name: 'read_diary', arguments: '{"to":"2026-03-01"}' },
          },
        ],
      }
    }
    assert.equal(messages.at(-1).role, 'tool')
    assert.match(messages.at(-1).content, /detail-1!/)
    return { content: 'Нашёл' }
  })
  await assert.rejects(
    ask(db, async () => ({ tool_calls: [{ function: { name: 'delete' } }] })),
  )
  assert.equal(history(db).workouts.length, 12)
  db.close()
})
