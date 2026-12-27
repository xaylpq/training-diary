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
const { closeAccounts } = await import('./auth.mjs')
test.after(() => {
  closeAccounts()
  rmSync(dir, { recursive: true, force: true })
})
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

test('a late reply stays in the original thread, never in the current or deleted thread', async t => {
  const db = open({ id: 'background' })
  t.after(() => db.close())
  await ask(db, async () => {
    act(db,'newThread')
    return {content: '{"answer":"Ответ","memory":"Предложение"}'}
  })
  assert.equal(conversation(db).messages.length,0)
  assert.equal(conversation(db).suggestions.length,0)
  act(db,'switchThread',{target:1})
  assert.equal(conversation(db).messages.length,2)
  assert.equal(conversation(db).suggestions.length,1)
  assert.equal(state(db).memory,'')
  await assert.rejects(ask(db, async () => {
    act(db,'deleteThread',{confirmed:true})
    return {content:'Поздний ответ'}
  }))
  assert.equal(conversation(db).messages.length,0)
})

test('coach analytics use completed sessions, exact totals and assistance', async (t) => {
  const db = open({ id: 'stats' })
  t.after(() => db.close())
  update(db, 'exercise', { name: 'Test', muscle: 'Back' })
  for (const n of [1, 2, 3]) {
    update(db, 'save', {
      date: '2025-01-0' + n, title: 'Session', rest_s: 90, planned: n === 3,
      sets: [
        { exercise_id: 1, weight_type: 'Вес одной гантели', weight: n + 0.25, reps: 3 },
        { exercise_id: 1, weight_type: 'Противовес', weight: 20 - n, reps: 6 },
      ],
    })
  }
  const before = history(db).workouts
  const [, second, first] = before
  const stages = []
  async function query(args) {
    let result
    await runChat(db, user, { ...current(db), prompt: 'test' }, async messages => {
      if (messages.at(-1).content === 'test')
        return { content: JSON.stringify({ read_diary: args }) }
      const data = messages.findLast(m => m.content?.startsWith('Данные read_diary: '))
      result = JSON.parse(data.content.slice('Данные read_diary: '.length))
      return { content: 'Проверено' }
    }, stage => stages.push(stage))
    return result
  }
  const detail = (await query({ workout_id: first.id })).workouts[0]
  assert.equal(detail.average_rest_seconds, 90)
  assert.equal(detail.exerciseTotals[0].kg, 7.5)
  assert.equal(detail.exerciseTotals[1].kg, null)
  assert.match(detail.sets[1].loadRule, /уменьшает/)
  const pair = { mode: 'compare', workout_id: first.id, compare_id: second.id }
  const compared = await query(pair)
  assert.equal(compared.secondMinusFirst.kg, 6)
  assert.equal(compared.tables[0].rows[2][4], 80)
  assert.ok(stages.includes('Сравниваю тренировки'))
  await assert.rejects(query({ ...pair, compare_id: before[0].id }))
  const records = (await query({ mode: 'records' })).rows
  assert.equal(records.length, 2)
  assert.ok(records.some(row => row.assistance === 18))
  assert.ok(records.some(row => row.weight === 2.25))
  const trend = await query({ mode: 'trend', exercise_id: 1, to: first.date })
  assert.equal(trend.rows.length, 2)
  assert.equal(trend.summary.kg, 7.5)
  const all = await query({ mode: 'trend', exercise_id: 1 })
  assert.equal(all.tables[0].rows.at(-1)[5], 21)
  assert.equal(all.changes.length, 2)
  const muscles = await query({ mode: 'muscles' })
  const single = await query({ mode: 'muscles', workout_id: first.id })
  assert.equal(single.summary.kg, 7.5)
  assert.equal(muscles.tables[0].rows[0][6], 100)
  assert.deepEqual(muscles.rows,
    [{ muscle: 'Back', sets: 4, reps: 18, kg: 21 }])
  let step = 0
  await ask(db, async () => ({content: [
    '{"read_diary":{"mode":"muscles"}}', 'Ошибка 999', 'Основная нагрузка на спину.',
  ][step++]}))
  const last = conversation(db).messages.at(-1)
  assert.equal(last.content, 'Основная нагрузка на спину.')
  assert.equal(last.calls[0].result.summary.kg, 21)
  let attempt = 0
  await ask(db, async () => ({content: [
    '{"read_diary":{"exercise_id":1"},"read_diary":{}}',
    '{"read_diary":[{"mode":"records","exercise_id":1},{"mode":"muscles"}]}',
    'Результаты готовы.',
  ][attempt++]}))
  assert.equal(conversation(db).messages.at(-1).calls.length, 2)
  act(db,'newThread')
  assert.equal(conversation(db).messages.length, 0)
  assert.deepEqual(history(db).workouts, before)
})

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
  const xml = `<tool_call>
<function=read_diary>
<parameter=from>
2026-02-28
</parameter>
<parameter=to>
2026-03-01
</parameter>
<parameter=offset>
0
</parameter>
</function>
</tool_call>`
  await ask(db, async (messages) => {
    assert.match(messages[0].content, /"firstCompletedWorkout":\{[^}]*2026-03-01/)
    if (messages.at(-1).content === 'Вопрос') return { content: xml }
    assert.match(messages.at(-1).content, /^Данные read_diary: .*detail-1!/)
    assert.doesNotMatch(messages.at(-1).content, /detail-2!/)
    return { content: 'Проверено' }
  })
  const saved = conversation(db).messages
  assert.equal(saved.at(-1).content, 'Проверено')
  assert.ok(!saved.some((m) => m.content.includes('<tool_call>')))
  for (const invalid of [xml.replace('read_diary', 'delete'), xml.replace('offset', 'unknown'), xml.slice(0, -1)]) {
    await assert.rejects(ask(db, async () => ({ content: invalid })), /некорректный вызов/)
  }
  assert.deepEqual(conversation(db).messages, saved)
  db.close()
})
