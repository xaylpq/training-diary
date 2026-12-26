import { check } from './check.mjs'
import { conversation } from './memory.mjs'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dir } from './auth.mjs'

const schema = readFileSync('db/schema.sql', 'utf8')
export function open(user) {
  const db = new DatabaseSync(dir + '/' + user.id + '.sqlite')
  db.exec(schema)
  if (
    !db
      .prepare(
        "SELECT 1 FROM pragma_table_info('messages') WHERE name='thread'",
      )
      .get()
  ) {
    db.exec('ALTER TABLE messages ADD COLUMN thread INTEGER NOT NULL DEFAULT 1')
  }
  return db
}
export function history(db) {
  return {
    workouts: db
      .prepare(
        'SELECT w.*, p.id IS NOT NULL AS planned FROM workouts w LEFT JOIN plans p ON p.id=w.id ORDER BY date DESC,start DESC,w.rowid DESC',
      )
      .all(),
    sets: db
      .prepare(
        'SELECT s.*, e.name,e.muscle FROM sets s JOIN exercises e ON s.exercise_id=e.id ORDER BY s.rowid',
      )
      .all(),
    exercises: db
      .prepare('SELECT * FROM exercises WHERE alias_of IS NULL ORDER BY name')
      .all(),
    ...conversation(db),
  }
}
function number(v, integer = false) {
  if (v == null || v === '') return null
  check(
    typeof v === 'number' &&
      Number.isFinite(v) &&
      v >= 0 &&
      (!integer || Number.isSafeInteger(v)),
  )
  return v
}
function text(v) {
  check(v == null || typeof v === 'string')
  return v?.trim() || null
}
export function update(db, action, body) {
  db.exec('BEGIN IMMEDIATE')
  try {
    if (action === 'exercise') {
      const fields = [text(body.name), text(body.muscle), text(body.rule)]
      check(fields[0] && fields[1])
      check(
        !db
          .prepare('SELECT 1 FROM exercises WHERE name=? AND id<>?')
          .get(fields[0], body.id ?? -1),
        'Название уже используется',
      )
      if (body.id)
        db.prepare(
          'UPDATE exercises SET name=?,muscle=?,rule=? WHERE id=? AND alias_of IS NULL',
        ).run(...fields, body.id)
      else
        db.prepare('INSERT INTO exercises(name,muscle,rule) VALUES(?,?,?)').run(
          ...fields,
        )
    } else if (action === 'removeExercise') {
      check(
        !db
          .prepare(
            'SELECT 1 FROM sets WHERE exercise_id=? UNION SELECT 1 FROM exercises WHERE alias_of=?',
          )
          .get(body.id, body.id),
        'Упражнение используется в истории или справочнике',
      )
      db.prepare('DELETE FROM exercises WHERE id=?').run(body.id)
    } else {
      const id = body.id || randomUUID()
      if (body.id) {
        check(
          db.prepare('SELECT 1 FROM workouts WHERE id=?').get(id),
          'Запись не найдена',
        )
        db.prepare('DELETE FROM sets WHERE workout_id=?').run(id)
        db.prepare('DELETE FROM plans WHERE id=?').run(id)
      }
      if (action === 'delete')
        db.prepare('DELETE FROM workouts WHERE id=?').run(id)
      else save(db, id, body)
    }
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
}
function time(t) {
  check(!t || /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(t))
  return t || null
}
function save(db, id, w) {
  check(
    text(w.title) &&
      /^\d{4}-\d\d-\d\d$/.test(w.date) &&
      Number.isFinite(Date.parse(w.date)) &&
      new Date(w.date).toISOString().slice(0, 10) === w.date &&
      Array.isArray(w.sets),
  )
  const fields = {
    date: w.date,
    title: text(w.title),
    start: time(w.start),
    notes: text(w.notes),
  }
  for (const key of ['duration_s', 'rest_s', 'steps', 'bpm', 'planned_reps'])
    fields[key] = number(w[key], true)
  for (const key of [
    'kcal',
    'planned_kg',
    'cardio_min',
    'planned_cardio_min',
    'completion',
  ])
    fields[key] = number(w[key])
  const keys = Object.keys(fields)
  db.prepare(
    `INSERT INTO workouts(id,${keys}) VALUES(?,${keys.map(() => '?')})
    ON CONFLICT(id) DO UPDATE SET ${keys.map((k) => k + '=excluded.' + k)}`,
  ).run(id, ...Object.values(fields))
  if (w.planned) db.prepare('INSERT INTO plans VALUES(?)').run(id)
  const counters = new Map()
  for (const s of w.sets) {
    const exercise = number(s.exercise_id, true)
    check(
      db
        .prepare('SELECT id FROM exercises WHERE id=? AND alias_of IS NULL')
        .get(exercise),
      'Выберите упражнение',
    )
    const n = (counters.get(exercise) || 0) + 1
    counters.set(exercise, n)
    const types = [
      'Записанный вес',
      'Вес одной гантели',
      'Противовес',
      'Собственный вес; 0 кг доп. нагрузки (подтверждено)',
      'Вес в источнике не указан',
    ]
    const index = types.indexOf(s.weight_type)
    check(index >= 0 && number(s.reps, true) > 0)
    const weight = index < 3 ? number(s.weight) : null
    check(
      index >= 3 || weight != null,
      'Укажите вес или выберите тип нагрузки без веса',
    )
    const m = index < 2 ? index + 1 : null
    db.prepare(
      `INSERT INTO sets(id,workout_id,recorded,exercise_id,number,weight,weight_type,assistance,reps,multiplier,kg,comment,correction,source,verification)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    ).run(
      s.id || randomUUID(),
      id,
      time(s.recorded) || '',
      exercise,
      n,
      weight,
      s.weight_type,
      index === 2 ? weight : null,
      s.reps,
      m,
      m ? weight * m * s.reps : null,
      text(s.comment),
      text(s.correction),
      s.source || null,
      text(s.verification),
    )
  }
  db.prepare(
    `UPDATE workouts SET (set_count,reps,kg)=(SELECT count(*),coalesce(sum(reps),0),coalesce(sum(kg),0) FROM sets WHERE workout_id=?) WHERE id=?`,
  ).run(id, id)
}
