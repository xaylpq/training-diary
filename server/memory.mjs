import { check } from './check.mjs'

export function state(db) {
  return db.prepare('SELECT * FROM assistant_state WHERE id=1').get()
}

export function conversation(db) {
  const assistant = state(db)
  const threads = db
    .prepare(
      `SELECT t.id,t.title,count(m.id) AS size FROM threads t
    LEFT JOIN messages m ON m.thread=t.id GROUP BY t.id ORDER BY t.id DESC`,
    )
    .all()
  const thread = db
    .prepare('SELECT * FROM threads WHERE id=?')
    .get(assistant.active)
  const messages = db
    .prepare(`SELECT role,content,calls FROM messages m
      LEFT JOIN tool_logs l ON l.message=m.id WHERE thread=? ORDER BY m.id`)
    .all(thread.id)
    .map(({ role,content,calls }) => calls
      ? { role,content,calls: JSON.parse(calls) }
      : { role,content })
  const suggestions = db
    .prepare(
      `SELECT s.* FROM suggestions s JOIN messages m ON m.id=s.message
    WHERE m.thread=? AND s.decision IS NULL AND s.version=? ORDER BY s.message`,
    )
    .all(thread.id, assistant.version)
  return { assistant, threads, thread, messages, suggestions }
}

export function transaction(db, fn) {
  db.exec('BEGIN IMMEDIATE')
  try {
    fn()
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}

export function manage(db, action, b) {
  transaction(db, () => {
    const a = state(db)
    const active = a.active
    check(active === b.thread, 'Диалог сменился. Обновите страницу.')
    const select = (id) =>
      db.prepare('UPDATE assistant_state SET active=?').run(id)
    const create = () =>
      select(
        db.prepare("INSERT INTO threads(title) VALUES('Новый диалог')").run()
          .lastInsertRowid,
      )
    const thread = db.prepare('SELECT * FROM threads WHERE id=?').get(active)
    check(
      thread.revision === b.revision,
      'Диалог обновился. Перезагрузите страницу.',
    )
    switch (action) {
      case 'newThread':
        return create()
      case 'switchThread':
        check(db.prepare('SELECT 1 FROM threads WHERE id=?').get(b.target))
        return select(b.target)
      case 'renameThread':
        check(
          typeof b.title === 'string' &&
            b.title.trim() &&
            b.title.length <= 100,
        )
        return db
          .prepare('UPDATE threads SET title=?,revision=revision+1 WHERE id=?')
          .run(b.title.trim(), active)
      case 'deleteThread': {
        check(b.confirmed === true)
        const other = db
          .prepare(
            'SELECT id FROM threads WHERE id<>? ORDER BY id DESC LIMIT 1',
          )
          .get(active)
        if (other) select(other.id)
        else create()
        db.prepare('DELETE FROM messages WHERE thread=?').run(active)
        return db.prepare('DELETE FROM threads WHERE id=?').run(active)
      }
      case 'reject':
        return db
          .prepare(
            `UPDATE suggestions SET decision='rejected' WHERE message=? AND decision IS NULL
          AND message IN (SELECT id FROM messages WHERE thread=?)`,
          )
          .run(b.message, active)
      case 'remember': {
        check(b.confirmed === true, 'Необходимо подтверждение пользователя')
        check(
          b.version === a.version,
          'Память изменилась. Сначала обновите страницу.',
        )
        check(
          ['profile', 'memory'].includes(b.field) &&
            typeof b.value === 'string' &&
            b.value.length <= 4000,
        )
        if (b.message != null) {
          check(b.field === 'memory')
          const result = db
            .prepare(
              `UPDATE suggestions SET decision='accepted' WHERE message=? AND version=? AND decision IS NULL
            AND message IN (SELECT id FROM messages WHERE thread=?)`,
            )
            .run(b.message, a.version, active)
          check(result.changes === 1, 'Предложение уже обработано')
        }
        db.prepare(
          'UPDATE assistant_state SET ' + b.field + '=?, version=version+1',
        ).run(b.value.trim())
        return
      }
      default:
        check(false)
    }
  })
}
