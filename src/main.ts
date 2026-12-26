type Workout = {
  planned: number
  id: string
  date: string
  title: string
  notes: string | null
  start?: string
  duration_s?: number
  kcal?: number
  cardio_min?: number
  bpm?: number
}
type Lift = {
  exercise_id: number
  workout_id: string
  name: string
  recorded: string
  number: number
  weight: number | null
  assistance: number | null
  multiplier: number | null
  reps: number
  kg: number | null
  weight_type: string
  comment: string | null
  correction: string | null
}
const fmt = (n: number) => n.toLocaleString('ru-RU')
function label(tag: string, text: string) {
  const node = document.createElement(tag)
  node.textContent = text
  return node
}

function totals(sets: Lift[]) {
  const reps = sets.reduce((sum, s) => sum + s.reps, 0)
  const kg = sets.reduce((sum, s) => sum + (s.kg ?? 0), 0)
  return [sets.length, reps, kg]
}

function describe(s: Lift) {
  if (s.assistance != null) return 'противовес ' + fmt(s.assistance) + ' кг'
  if (s.weight == null)
    return s.weight_type.startsWith('Собственный')
      ? 'свой вес'
      : 'вес неизвестен'
  return (s.multiplier === 2 ? '2 × ' : '') + fmt(s.weight) + ' кг'
}

function details(sets: Lift[]) {
  const drawer = document.createElement('details')
  const [count, reps, kg] = totals(sets)
  drawer.append(
    label(
      'summary',
      count + ' подх. · ' + fmt(reps) + ' повт. · ' + fmt(kg) + ' кг',
    ),
  )
  drawer.ontoggle = () => {
    if (!drawer.open || drawer.childElementCount > 1) return
    const groups = new Map<string, HTMLElement>()
    for (const s of sets) {
      let group = groups.get(s.name)
      if (!group) {
        group = document.createElement('div')
        group.append(label('h4', s.name))
        groups.set(s.name, group)
        drawer.append(group)
      }
      group.append(
        label(
          'div',
          s.recorded.slice(0, 5) +
            '   №' +
            s.number +
            '   ' +
            describe(s) +
            ' · ' +
            s.reps +
            ' повт.',
        ),
      )
      if (s.comment || s.correction)
        group.append(
          label('small', [s.comment, s.correction].filter(Boolean).join(' · ')),
        )
    }
  }
  return drawer
}

type Exercise = { id: number; name: string; muscle: string; rule: string }
type Suggestion = { message: number; proposed: string }
type Data = {
  thread: { id: number; title: string; summary: string; revision: number }
  threads: { id: number; title: string; size: number }[]
  assistant: { version: number; memory: string; profile: string }
  suggestions: Suggestion[]
  usage: { used: number; limit: number }
  login: string
  workouts: Workout[]
  sets: Lift[]
  exercises: Exercise[]
  messages: { role: string; content: string }[]
  provider?: { url: string; model: string }
}
const auth = document.querySelector<HTMLFormElement>('#auth')!
const app = document.querySelector<HTMLElement>('#app')!
const view = document.querySelector<HTMLElement>('#view')!
const nav = document.querySelector('nav')!
const alertBox = document.querySelector('[role=alert]')!
let data: Data
let page = 'История'
function today() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}
function error(e: unknown) {
  alertBox.textContent = e instanceof Error ? e.message : 'Ошибка соединения'
  alertBox.scrollIntoView()
}
async function request(action: string, body?: object) {
  const res = await fetch(
    '/api/' + action,
    body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...body,
            account: data?.login,
            thread: data?.thread.id,
            revision: data?.thread.revision,
          }),
        }
      : {},
  )
  if (res.status === 401) {
    app.hidden = true
    auth.hidden = false
    view.replaceChildren()
    nav.replaceChildren()
    if (action === 'history') return
  }
  const result = await res.json()
  if (!res.ok) throw Error(result.error || 'Войдите заново')
  return result
}
async function refresh() {
  const result = await request('history')
  if (!result) return
  data = result
  app.hidden = false
  auth.hidden = true
  render()
}
async function save(action: string, body: object, next = page) {
  await request(action, body)
  page = next
  await refresh()
}
function submit(form: HTMLFormElement, fn: () => Promise<void>) {
  form.onsubmit = async (e) => {
    e.preventDefault()
    const btn = form.querySelector<HTMLButtonElement>(
      'button[type=submit],button:not([type])',
    )!
    btn.disabled = true
    try {
      await fn()
    } catch (e) {
      error(e)
    } finally {
      btn.disabled = false
    }
  }
}
submit(auth, async () => {
  await request('login', Object.fromEntries(new FormData(auth)))
  auth.reset()
  page = 'История'
  await refresh()
})
function button(name: string, fn: () => unknown) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'secondary'
  b.textContent = name
  b.onclick = async () => {
    try {
      await fn()
    } catch (e) {
      error(e)
    }
  }
  return b
}
function field(
  parent: HTMLElement,
  name: string,
  value: unknown = '',
  type = 'text',
  required = false,
) {
  const l = label('label', name)
  const el =
    type === 'textarea'
      ? document.createElement('textarea')
      : document.createElement('input')
  if (el instanceof HTMLInputElement) {
    el.type = type
    if (type === 'number') {
      el.min = '0'
      el.step = 'any'
    }
    if (type === 'time') el.step = '1'
  }
  el.value = String(value ?? '')
  el.required = required
  l.append(el)
  parent.append(l)
  return el
}
function choice(
  parent: HTMLElement,
  name: string,
  options: string[][],
  value: unknown,
) {
  const l = label('label', name)
  const el = document.createElement('select')
  for (const [id, title] of options) el.add(new Option(title, id))
  if (value != null) el.value = String(value)
  el.required = true
  l.append(el)
  parent.append(l)
  return el
}
function editor(title: string) {
  view.replaceChildren(label('h2', title))
  const form = document.createElement('form')
  view.append(form)
  window.scrollTo(0, 0)
  return form
}
function remove(action: string, id: number | string) {
  return button('Удалить', async () => {
    if (confirm('Удалить запись без возможности восстановления?'))
      await save(action, { id })
  })
}
function render() {
  alertBox.textContent = ''
  nav.replaceChildren()
  for (const name of [
    'История',
    'Планы',
    'Упражнения',
    'Чат',
    'Память',
    'Модель',
  ]) {
    const b = button(name, () => {
      page = name
      render()
    })
    if (page === name) b.className = 'active'
    nav.append(b)
  }
  nav.append(
    button(data.login + ' · Выйти', async () => {
      await request('logout', {})
      location.reload()
    }),
  )
  view.replaceChildren(label('h1', page))
  if (page === 'Модель') settings()
  else if (page === 'Чат') chat()
  else if (page === 'Память') memory()
  else if (page === 'Упражнения') catalog()
  else diary()
}
function catalog() {
  view.append(button('＋ Добавить упражнение', () => exercise()))
  for (const e of data.exercises) {
    const row = label('article', '')
    row.append(
      label('small', e.muscle),
      label('h3', e.name),
      label('p', e.rule || ''),
      button('Изменить', () => exercise(e)),
    )
    view.append(row)
  }
}
function exercise(e?: Exercise) {
  const f = editor('Упражнение')
  const name = field(f, 'Название', e?.name, 'text', true)
  const muscle = field(f, 'Группа мышц', e?.muscle, 'text', true)
  const rule = field(f, 'Примечание', e?.rule, 'textarea')
  f.append(label('button', 'Сохранить'), button('Отмена', render))
  if (e) f.append(remove('removeExercise', e.id))
  submit(f, () =>
    save('exercise', {
      id: e?.id,
      name: name.value,
      muscle: muscle.value,
      rule: rule.value,
    }),
  )
}
function diary() {
  const planned = page === 'Планы'
  const stats = document.createElement('div')
  stats.id = 'stats'
  view.append(
    stats,
    button(planned ? '＋ Новый план' : '＋ Новая тренировка', () => workout()),
  )
  const filter = choice(
    view,
    'Упражнение',
    [
      ['', 'Все упражнения'],
      ...data.exercises.map((e) => [String(e.id), e.name]),
    ],
    '',
  )
  const list = document.createElement('section')
  view.append(list)
  function draw() {
    const sessions = data.workouts.filter((w) => !!w.planned === planned)
    const ids = new Set(sessions.map((w) => w.id))
    const sets = data.sets.filter(
      (s) =>
        ids.has(s.workout_id) &&
        (!filter.value || s.exercise_id === Number(filter.value)),
    )
    const rows = sessions.filter(
      (w) => !filter.value || sets.some((s) => s.workout_id === w.id),
    )
    stats.replaceChildren()
    const values = [rows.length, ...totals(sets)]
    for (const [i, name] of [
      'занятий',
      'подходов',
      'повторений',
      'кг тоннажа',
    ].entries()) {
      const card = label('div', '')
      card.append(label('strong', fmt(values[i])), label('small', name))
      stats.append(card)
    }
    list.replaceChildren()
    if (!rows.length)
      list.append(
        label(
          'p',
          planned
            ? 'Составьте план в чате или добавьте его вручную.'
            : 'Нет тренировок.',
        ),
      )
    for (const w of rows) {
      const row = label('article', '')
      row.append(
        label(
          'time',
          w.date.split('-').reverse().join('.') + ' ' + (w.start || ''),
        ),
        label('h3', w.title),
      )
      if (w.notes) row.append(label('p', w.notes))
      row.append(
        label(
          'small',
          [
            w.duration_s != null && Math.round(w.duration_s / 60) + ' мин',
            w.kcal != null && w.kcal + ' ккал',
            w.bpm != null && w.bpm + ' уд/мин',
            w.cardio_min != null && 'кардио ' + w.cardio_min + ' мин',
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      )
      const lifts = sets.filter((s) => s.workout_id === w.id)
      if (lifts.length) row.append(details(lifts))
      row.append(button('Изменить', () => workout(w)))
      list.append(row)
    }
  }
  filter.onchange = draw
  draw()
}
const kinds = [
  'Записанный вес',
  'Вес одной гантели',
  'Противовес',
  'Собственный вес; 0 кг доп. нагрузки (подтверждено)',
  'Вес в источнике не указан',
]
const metrics: Record<string, string> = {
  duration_s: 'Длительность, с',
  rest_s: 'Средний отдых, с',
  steps: 'Шаги',
  kcal: 'Ккал',
  bpm: 'Средний пульс',
  cardio_min: 'Кардио, мин',
  completion: 'Выполнение, доля',
  planned_reps: 'Цель, повторения',
  planned_kg: 'Цель, кг',
  planned_cardio_min: 'Цель кардио, мин',
}
type Draft = {
  id?: string
  title?: string
  date?: string
  notes?: string
  sets?: Partial<Lift>[]
}
function workout(w?: Workout, proposal?: Draft) {
  const f = editor(proposal ? 'Проверка предложения' : 'Тренировка')
  const original = data.sets.filter((s) => s.workout_id === w?.id)
  if (proposal) {
    f.append(
      label(
        'p',
        w
          ? 'После подтверждения запись и её подходы будут заменены.'
          : 'Это черновик. Сохраните его, только если согласны.',
      ),
    )
    if (w) {
      f.append(
        label('h3', 'Сейчас · ' + w.date + ' ' + w.title),
        label('p', w.notes || ''),
      )
      if (original.length) f.append(details(original))
      f.append(label('h3', 'Предложение'))
    }
  }
  const status = choice(
    f,
    'Статус',
    [
      ['0', 'Выполнено'],
      ['1', 'План'],
    ],
    w?.planned ?? Number(!!proposal || page === 'Планы'),
  )
  const date = field(
    f,
    'Дата',
    proposal?.date ?? w?.date ?? today(),
    'date',
    true,
  )
  const title = field(f, 'Название', proposal?.title ?? w?.title, 'text', true)
  const start = field(f, 'Начало', w?.start, 'time')
  const notes = field(f, 'Заметки', proposal?.notes ?? w?.notes, 'textarea')
  const extra = label('details', '')
  extra.append(label('summary', 'Показатели и цели'))
  const inputs = Object.entries(metrics).map(
    ([k, name]) =>
      [k, field(extra, name, w?.[k as keyof Workout], 'number')] as const,
  )
  const rows = label('div', '')
  f.append(extra, label('h3', 'Подходы'), rows)
  const getters = new Map<HTMLElement, () => object>()
  function add(s: Partial<Lift> = {}) {
    const row = label('fieldset', '')
    const exercise = choice(
      row,
      'Упражнение',
      [
        ['', 'Выберите упражнение'],
        ...data.exercises.map((e) => [String(e.id), e.name]),
      ],
      s.exercise_id,
    )
    const kind = choice(
      row,
      'Нагрузка',
      kinds.map((k) => [k, k.split(';')[0]]),
      s.weight_type === 'Собственный вес' ? kinds[3] : s.weight_type,
    )
    const weight = field(row, 'Вес или противовес, кг', s.weight, 'number')
    const reps = field(row, 'Повторения', s.reps, 'number', true)
    const recorded = field(row, 'Время', s.recorded, 'time')
    const comment = field(row, 'Комментарий', s.comment)
    const correction = field(row, 'Уточнение', s.correction)
    function sync() {
      weight.disabled = kind.selectedIndex >= 3
      weight.required = !weight.disabled
    }
    kind.onchange = sync
    sync()
    row.append(
      button('Убрать подход', () => {
        getters.delete(row)
        row.remove()
      }),
    )
    rows.append(row)
    getters.set(row, () => ({
      ...s,
      exercise_id: Number(exercise.value),
      weight_type: kind.value,
      weight: weight.value ? Number(weight.value) : null,
      reps: Number(reps.value),
      recorded: recorded.value,
      comment: comment.value,
      correction: correction.value,
    }))
  }
  for (const s of proposal?.sets ?? original) add(s)
  if (data.exercises.length) f.append(button('＋ Добавить подход', () => add()))
  else f.append(label('small', 'Сначала добавьте упражнения в справочник.'))
  f.append(
    label('button', proposal ? 'Подтвердить и сохранить' : 'Сохранить'),
    button('Отмена', render),
  )
  if (w && !proposal) f.append(remove('delete', w.id))
  submit(f, () =>
    save(
      'save',
      {
        id: w?.id,
        date: date.value,
        title: title.value,
        start: start.value,
        notes: notes.value,
        planned: status.value === '1',
        ...Object.fromEntries(
          inputs.map(([k, v]) => [k, v.value ? Number(v.value) : null]),
        ),
        sets: Array.from(getters.values(), (get) => get()),
      },
      status.value === '1' ? 'Планы' : 'История',
    ),
  )
}
function settings() {
  const f = document.createElement('form')
  const url = field(
    f,
    'Базовый URL OpenAI API',
    data.provider?.url,
    'url',
    true,
  )
  url.placeholder = 'https://provider.example/v1'
  const model = field(f, 'Модель', data.provider?.model, 'text', true)
  const capacity = field(
    f,
    'Окно контекста, токенов',
    data.usage.limit,
    'number',
    true,
  )
  f.append(
    label('small', 'Укажите лимит вашей модели. По умолчанию 32 768 токенов.'),
  )
  const token = field(f, 'API-ключ', undefined, 'password', !data.provider)
  token.autocomplete = 'off'
  if (data.provider) token.placeholder = 'Сохранён · оставьте пустым без замены'
  f.append(
    label(
      'small',
      'Ключ хранится в зашифрованном виде. При смене URL введите новый ключ.',
    ),
    label('button', 'Сохранить настройки'),
  )
  if (data.provider)
    f.append(
      button('Удалить подключение', async () => {
        if (confirm('Удалить адрес, модель и ключ?'))
          await save('settings', { remove: true })
      }),
    )
  submit(f, () =>
    save(
      'settings',
      {
        url: url.value.trim(),
        model: model.value.trim(),
        capacity: Number(capacity.value),
        token: token.value,
      },
      'Чат',
    ),
  )
  view.append(f)
}
function editMemory(key: 'profile' | 'memory', suggestion?: Suggestion) {
  const before = data.assistant[key]
  const f = editor(key === 'profile' ? 'Профиль' : 'Долгосрочная память')
  f.append(
    label(
      'small',
      'Используется во всех диалогах. Изменения вступят в силу после подтверждения.',
    ),
  )
  f.append(label('strong', 'Сейчас'), label('article', before || 'Пусто'))
  const area = field(
    f,
    'Новый текст',
    suggestion?.proposed ?? before,
    'textarea',
  )
  area.maxLength = 4000
  area.setAttribute('rows', '8')
  if (key === 'profile')
    area.placeholder = 'Цели, ограничения, оборудование и расписание'
  f.append(
    label('small', 'Пустой текст удалит содержимое этого раздела.'),
    label('button', 'Проверить изменения'),
    button('Отмена', render),
  )
  submit(f, async () => {
    const value = area.value.trim()
    if (value === before) throw Error('Текст не изменился')
    const question = value
      ? 'Заменить содержимое раздела этим текстом?\n\n' + value
      : 'Удалить всё содержимое раздела?'
    if (!confirm(question)) return
    await save('remember', {
      field: key,
      value,
      version: data.assistant.version,
      confirmed: true,
      message: suggestion?.message,
    })
  })
}
function proposals() {
  for (const s of data.suggestions) {
    const row = label('article', '')
    row.className = 'proposal'
    row.append(
      label('small', 'Предложение тренера · ещё не сохранено'),
      label('h3', 'Долгосрочная память'),
      label('p', s.proposed || 'Удалить всё содержимое памяти'),
      button('Сравнить и изменить', () => editMemory('memory', s)),
      button('Отклонить', () => save('reject', { message: s.message })),
    )
    view.append(row)
  }
}
function memory() {
  view.append(
    label(
      'p',
      'Эти сведения доступны тренеру в каждом диалоге. Резюме и переписка хранятся отдельно.',
    ),
  )
  for (const key of ['profile', 'memory'] as const) {
    const row = label('article', '')
    row.append(
      label('h3', key === 'profile' ? 'Профиль' : 'Долгосрочная память'),
      label('p', data.assistant[key] || 'Пока пусто'),
      button(key === 'profile' ? 'Изменить профиль' : 'Изменить память', () =>
        editMemory(key),
      ),
    )
    view.append(row)
  }
  proposals()
}
function threadControls() {
  const { thread, usage } = data
  const picker = choice(
    view,
    'История диалогов',
    data.threads.map((t) => [String(t.id), t.title + ' · ' + t.size]),
    thread.id,
  )
  picker.onchange = () =>
    save('switchThread', { target: Number(picker.value) }).catch((e) => {
      picker.value = String(thread.id)
      error(e)
    })
  const bar = label('div', '')
  bar.className = 'actions'
  bar.append(
    button('＋ Новый диалог', () => save('newThread', {})),
    button('Переименовать', async () => {
      const title = prompt('Название диалога', thread.title)?.trim()
      if (title) await save('renameThread', { title })
    }),
    button('Удалить диалог', async () => {
      if (
        confirm(
          'Удалить «' +
            thread.title +
            '», переписку и резюме? Профиль и память останутся.',
        )
      )
        await save('deleteThread', { confirmed: true })
    }),
  )
  const progress = document.createElement('progress')
  progress.value = usage.used
  progress.max = usage.limit
  progress.setAttribute('aria-label', 'Заполнение контекста')
  view.append(
    bar,
    progress,
    label(
      'small',
      'Контекст ≈ ' +
        Math.round((100 * usage.used) / usage.limit) +
        '% · ' +
        fmt(usage.used) +
        ' из ' +
        fmt(usage.limit) +
        ' токенов',
    ),
  )
  const box = label('details', '')
  box.append(
    label('summary', 'Как работает контекст'),
    label(
      'p',
      'При отправке после 75% старые сообщения сворачиваются в резюме этого диалога. Оригиналы остаются в истории. Оценка зависит от модели. Сжатие требует дополнительных запросов.',
    ),
  )
  if (thread.summary)
    box.append(label('h3', 'Текущее резюме'), label('article', thread.summary))
  if (data.provider)
    box.append(
      button('Обновить контекст', async () => {
        if (
          !confirm(
            'Перечитать дневник и отправить несжатую часть диалога провайдеру для обновления резюме?',
          )
        )
          return
        await save('chat', {
          refresh: true,
          provider: data.provider,
          today: today(),
        })
      }),
    )
  view.append(box)
}

function chat() {
  threadControls()
  for (const msg of data.messages) {
    const row = label('article', '')
    const agent = msg.role === 'assistant'
    row.append(label('time', agent ? 'Тренер' : 'Вы'))
    let answer = msg.content
    let draft: Draft | undefined
    if (agent) {
      try {
        const parsed = JSON.parse(
          answer.replace(/^\s*```(?:json)?|```\s*$/g, ''),
        )
        if (typeof parsed.answer === 'string') answer = parsed.answer
        if (parsed.plan && typeof parsed.plan === 'object') {
          const p = parsed.plan
          draft = {
            id: typeof p.id === 'string' ? p.id : undefined,
            date: typeof p.date === 'string' ? p.date : undefined,
            title: typeof p.title === 'string' ? p.title : undefined,
            notes: typeof p.notes === 'string' ? p.notes : undefined,
            sets: Array.isArray(p.sets)
              ? p.sets.map((s: Lift) => ({
                  exercise_id: s.exercise_id,
                  reps: s.reps,
                  weight: s.weight,
                  weight_type: s.weight_type,
                  comment: s.comment,
                }))
              : undefined,
          }
        }
      } catch {
        /* Plain text replies are also supported. */
      }
    }
    row.append(label('p', answer))
    if (draft)
      row.append(
        button('Проверить предложение', () => {
          const current = data.workouts.find((w) => w.id === draft?.id)
          if (draft?.id && !current) throw Error('Исходная запись не найдена')
          workout(current, draft)
        }),
      )
    view.append(row)
  }
  proposals()
  if (!data.provider) {
    view.append(
      button('Подключить модель', () => {
        page = 'Модель'
        render()
      }),
    )
    return
  }
  const f = document.createElement('form')
  f.append(
    label('small', data.provider.model + ' · ' + data.provider.url),
    label(
      'small',
      'Провайдер получит профиль, память, контекст этого диалога и сводку. Тренер может запросить подробности любой тренировки. Изменения дневника и памяти требуют подтверждения.',
    ),
  )
  const prompt = field(f, 'Сообщение тренеру', '', 'textarea', true)
  prompt.maxLength = 5000
  const send = label('button', 'Отправить')
  f.append(send)
  submit(f, async () => {
    send.textContent = 'Тренер отвечает…'
    try {
      await save(
        'chat',
        { prompt: prompt.value, today: today(), provider: data.provider },
        'Чат',
      )
      window.scrollTo(0, document.body.scrollHeight)
    } finally {
      send.textContent = 'Отправить'
    }
  })
  view.append(f)
}
refresh().catch(error)
