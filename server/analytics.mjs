import { check } from './check.mjs'

export const stages = new Map([
  ['details', 'Читаю дневник'],
  ['compare', 'Сравниваю тренировки'],
  ['trend', 'Проверяю динамику рабочих весов'],
  ['records', 'Ищу личные рекорды'],
  ['muscles', 'Считаю нагрузку по группам мышц'],
])

const totals = 'count(*) AS sets,sum(s.reps) AS reps,sum(s.kg) AS kg'
const source = `FROM sets s JOIN workouts w ON w.id=s.workout_id
  JOIN exercises e ON e.id=s.exercise_id`
const exercise = 's.exercise_id,e.name,s.weight_type'
const metrics = ['Подходы', 'Повторы', 'Тоннаж, кг']
const values = r => [r.sets ?? r.set_count, r.reps, r.kg]
const percent = (n, base) => n == null || !base ? null : Math.round(n / base * 1000) / 10
const table = (title, columns, rows) => ({ title, columns, rows })

function comparison(title, a, b) {
  const first = values(a)
  const second = values(b)
  return table(title, ['Показатель', a.date, b.date, 'Изменение', 'Изм., %'],
    metrics.map((name, i) => {
      const x = first[i], y = second[i]
      const delta = x == null || y == null ? null : y - x
      return [name, x, y, delta, percent(delta, x)]
    }))
}

export function reports(result) {
  const { mode, rows, summary } = result
  if (mode === 'compare') {
    const [a,b] = result.workouts
    const tables = [comparison('Сравнение тренировок', a, b)]
    for (const x of a.exerciseTotals) {
      const y = b.exerciseTotals.find(r => r.exercise_id === x.exercise_id && r.weight_type === x.weight_type)
      if (y) tables.push(comparison(x.name + ' · ' + x.weight_type,
        { ...x, date: a.date }, { ...y, date: b.date }))
    }
    return tables
  }
  if (mode === 'records') return [table('Личные рекорды',
    ['Упражнение','Дата','Критерий','кг','Повторы'], rows.map(r => [
      r.name, r.date, r.assistance != null ? 'Минимум помощи' :
        r.weight == null ? 'Максимум повторов' : 'Максимум веса · ' + r.weight_type,
      r.assistance ?? r.weight, r.reps,
    ]))]
  if (mode === 'muscles') return [table('Нагрузка по группам мышц',
    ['Группа', ...metrics, 'Подходы, %','Повторы, %','Тоннаж, %'],
    [...rows.map(r => [r.muscle, ...values(r), ...values(r).map((v,i) => percent(v, values(summary)[i]))]),
      ['Итого за период', ...values(summary), null,null,null]])]
  if (mode !== 'trend') return []
  const tables = [table(rows[0]?.name ?? 'Динамика',
    ['Дата','Тип нагрузки','кг', ...metrics],
    [...rows.map(r => [r.date,r.weight_type,r.assistance ?? r.weight,...values(r)]),
      ['Итого за период',null,null,...values(summary)]])]
  for (const { first, last } of result.changes) {
    const t = comparison('Первое и последнее занятие · ' + first.weight_type, first, last)
    if (first.load != null && last.load != null) {
      const diff = last.load - first.load
      t.rows.push([first.help ? 'Мин. помощь, кг' : 'Макс. вес, кг', first.load,last.load,diff,percent(diff,first.load)])
    }
    tables.push(t)
  }
  return tables
}

export function breakdown(db, id) {
  return db.prepare(`SELECT ${exercise},${totals} ${source}
    WHERE w.id=? GROUP BY s.exercise_id,s.weight_type ORDER BY min(s.rowid)`).all(id)
}

export function analyze(db, args) {
  const { mode, workout_id, compare_id, exercise_id = null,
    from = '', to = '9999-12-31', offset = 0 } = args
  if (mode === 'compare') {
    check(typeof workout_id === 'string' && typeof compare_id === 'string' &&
      workout_id !== compare_id, 'Для сравнения нужны две разные тренировки.')
    const get = db.prepare(`SELECT id,date,title,set_count,reps,kg FROM workouts
      WHERE id=? AND id NOT IN (SELECT id FROM plans)`)
    const workouts = [workout_id, compare_id].map(id => {
      const row = get.get(id)
      check(row, 'Выполненная тренировка не найдена.')
      const exerciseTotals = breakdown(db, id)
        .filter(r => exercise_id == null || r.exercise_id === exercise_id)
      return { ...row, exerciseTotals }
    })
    const delta = {}
    for (const key of ['set_count', 'reps', 'kg']) {
      const [a, b] = workouts.map(w => w[key])
      delta[key] = a == null || b == null ? null : b - a
    }
    return { mode, workouts, secondMinusFirst: delta }
  }
  const where = `${source} WHERE w.id NOT IN (SELECT id FROM plans)
    AND w.date BETWEEN ? AND ? AND (? IS NULL OR s.exercise_id=?)
    AND (? IS NULL OR w.id=?)`
  let sql
  if (mode === 'muscles') {
    sql = `SELECT e.muscle,${totals} ${where} GROUP BY e.muscle ORDER BY e.muscle`
  } else if (mode === 'trend') {
    check(Number.isSafeInteger(exercise_id), 'Для динамики укажите упражнение.')
    sql = `SELECT w.date,w.id,${exercise},s.weight,s.assistance,${totals} ${where}
      GROUP BY w.id,s.weight_type,s.weight,s.assistance
      ORDER BY w.date DESC,w.id,min(s.rowid)`
  } else {
    check(mode === 'records')
    sql = `SELECT date,id,exercise_id,name,weight_type,weight,assistance,reps FROM (
      SELECT w.date,w.id,${exercise},s.weight,s.assistance,s.reps,
        row_number() OVER (PARTITION BY s.exercise_id,s.weight_type ORDER BY
          s.assistance ASC,s.weight DESC,s.reps DESC,w.date,s.rowid) AS rank
      ${where}) WHERE rank=1 ORDER BY exercise_id,weight_type`
  }
  const params = [from,to,exercise_id,exercise_id,workout_id ?? null,workout_id ?? null]
  const rows = db.prepare(sql + ' LIMIT 61 OFFSET ?').all(...params,offset)
  const result = { mode, rows: rows.slice(0,60), next: rows.length > 60 ? offset + 60 : null }
  if (mode !== 'records')
    result.summary = db.prepare(`SELECT ${totals} ${where}`).get(...params)
  if (mode === 'trend') {
    const sessions = db.prepare(`SELECT w.id,w.date,s.weight_type,${totals},
      min(s.assistance) IS NOT NULL AS help,coalesce(min(s.assistance),max(s.weight)) AS load
      ${where} GROUP BY w.id,s.weight_type ORDER BY w.date,w.start,w.rowid`).all(...params)
    result.changes = Object.values(Object.groupBy(sessions, r => r.weight_type))
      .filter(group => group.length > 1)
      .map(group => ({ first: group[0], last: group.at(-1) }))
  }
  return result
}
