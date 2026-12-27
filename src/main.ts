import { mountShell, mountDiary, styleSelect } from './design'
import '@xaylpq/ui-kit/styles.css'
import './style.css'
import '@fontsource-variable/roboto-mono/wght.css'
import './pwa'
import { Marked } from 'marked'
import DOMPurify from 'dompurify'

const markdown = new Marked({
  breaks: true,
  renderer: {
    html: () => '',
    image: () => '',
  },
})
function coachAnswer(text: string) {
  const box = document.createElement('div')
  box.className = 'coach'
  box.append(
    DOMPurify.sanitize(markdown.parse(text, { async: false }), {
      RETURN_DOM_FRAGMENT: true,
      ALLOWED_TAGS: [
        'p',
        'strong',
        'em',
        'del',
        'br',
        'hr',
        'ul',
        'ol',
        'li',
        'pre',
        'code',
        'h1',
        'h2',
        'h3',
        'h4',
        'h5',
        'h6',
        'blockquote',
        'table',
        'thead',
        'tbody',
        'tr',
        'th',
        'td',
      ],
      ALLOWED_ATTR: ['start'],
    }) ?? text,
  )
  for (const table of box.querySelectorAll('table')) {
    const wrap = label('div', '')
    wrap.className = 'table-scroll'
    wrap.tabIndex = 0
    wrap.setAttribute('role', 'region')
    wrap.setAttribute('aria-label', 'Таблица тренера')
    table.replaceWith(wrap)
    wrap.append(table)
  }
  const notes = []
  if (/гравитрон|противовес/iu.test(text))
    notes.push(
      'В гравитроне больший противовес облегчает подтягивание при том же весе тела.',
    )
  if (/отдых/iu.test(text))
    notes.push('Дневник хранит среднее время отдыха между подходами.')
  if (notes.length)
    box.prepend(label('aside', 'Как читать данные. ' + notes.join(' ')))
  return box
}

type Report = {
  title: string
  columns: string[]
  rows: (string | number | null)[][]
}
type ToolCall = {
  args: { mode?: string; from?: string; to?: string; workout_id?: string }
  result?: { next?: number | null }
  tables?: Report[]
  error?: string
}
const decimal = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 8 })
function reader(title: string, source: HTMLElement) {
  const dialog = document.createElement('dialog')
  dialog.className = 'reader'
  dialog.setAttribute('aria-label', title)
  const head = label('div', '')
  const body = label('div', '')
  body.className = 'reading-body'
  const copy = source.cloneNode(true) as HTMLElement
  copy.classList.remove('folded')
  copy.querySelectorAll('button,.tool-log').forEach((el) => el.remove())
  copy.querySelectorAll('details').forEach((el) => (el.open = true))
  body.append(copy)
  head.append(
    label('b', title),
    button('Закрыть', () => dialog.close()),
  )
  dialog.append(head, body)
  document.body.append(dialog)
  dialog.onclose = () => dialog.remove()
  dialog.showModal()
  body.tabIndex = 0
  body.focus()
}

function iconButton(name: string, path: string, fn: () => void) {
  const b = button('', fn)
  b.setAttribute('aria-label', name)
  b.title = name
  b.classList.add('chat-icon')
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const shape = document.createElementNS(svg.namespaceURI, 'path')
  shape.setAttribute('d', path)
  svg.append(shape)
  b.append(svg)
  return b
}
function reportView(report: Report) {
  const section = label('div', '')
  section.className = 'report'
  const heading = label('header', '')
  heading.append(
    label('h3', report.title),
    iconButton(
      'Развернуть таблицу',
      'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
      () => reader(report.title, scroll),
    ),
  )
  section.append(heading)
  const scroll = label('div', '')
  scroll.tabIndex = 0
  scroll.setAttribute('role', 'region')
  scroll.setAttribute('aria-label', report.title)
  const table = document.createElement('table')
  const head = table.createTHead().insertRow()
  for (const name of report.columns) head.append(label('th', name))
  const body = table.createTBody()
  for (const values of report.rows) {
    const row = body.insertRow()
    if (values[0] === 'Итого за период') row.className = 'total'
    values.forEach((value, i) => {
      const cell = row.insertCell()
      if (typeof value !== 'number') {
        cell.textContent = value ?? '—'
        return
      }
      const column = report.columns[i]
      const sign = column.startsWith('Изм') && value > 0 ? '+' : ''
      cell.textContent =
        sign + decimal.format(value) + (column.endsWith('%') ? '%' : '')
    })
  }
  scroll.append(table)
  section.append(
    report.rows.length ? scroll : label('p', 'За выбранный период нет данных.'),
  )
  return section
}
function toolHistory(calls: ToolCall[]) {
  const log = document.createElement('details')
  log.className = 'tool-log'
  log.append(label('summary', 'Журнал вызовов · ' + calls.length))
  for (const call of calls) {
    const entry = document.createElement('details')
    entry.append(
      label('summary', 'read_diary · ' + (call.args.mode ?? 'details')),
      label('strong', 'Параметры'),
      label('pre', JSON.stringify(call.args, null, 2)),
      label('strong', call.error ? 'Ошибка' : 'Результат'),
      label('pre', call.error ?? JSON.stringify(call.result, null, 2)),
    )
    log.append(entry)
  }
  return log
}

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
export type Data = {
  thread: { id: number; title: string; summary: string; revision: number }
  threads: { id: number; title: string; size: number }[]
  assistant: { version: number; memory: string; profile: string }
  suggestions: Suggestion[]
  usage: { used: number; limit: number }
  login: string
  workouts: Workout[]
  sets: Lift[]
  exercises: Exercise[]
  messages: { role: string; content: string; calls?: ToolCall[] }[]
  provider?: { url: string; model: string }
}
const auth = document.querySelector<HTMLFormElement>('#auth')!
const app = document.querySelector<HTMLElement>('#app')!
const view = document.querySelector<HTMLElement>('#view')!
function scrollToStart() {
  document.querySelector('main')!.scrollTop = 0
  window.scrollTo(0, 0)
}
function navigate(name: string) {
  page = name
  render()
  scrollToStart()
}
const shell = mountShell(navigate)
async function logout() {
  await request('logout', {})
  location.reload()
}
let clearDiary: (() => void) | undefined
const alertBox = document.querySelector('[role=alert]')!
let data: Data
let page = 'Обзор'
let coachDraft = ''
const drafts = new Map<number, string>()
const expandedReplies = new Set<string>()
const pending = new Set<number>()
const positions = new Map<
  number,
  {
    offset: number
    scroll: number
    size: number
    anchor?: string
    distance: number
  }
>()
const unread = new Set<number>()
const inFlight = new Map<number, string>()
function startCoach(text: string) {
  if (!data.provider) {
    openConnection()
    return
  }
  coachDraft = text
  page = 'Чат'
  render()
  view.querySelector('textarea')?.focus()
}
function meter(value: number, limit: number) {
  const bar = document.createElement('progress')
  bar.max = limit
  bar.value = value
  bar.setAttribute('aria-label', 'Использовано символов')
  return bar
}
function today() {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}
function error(e: unknown) {
  const dialog = view.querySelector('dialog[open]')
  if (dialog) {
    const message = dialog.querySelector('[role=alert]') || label('p', '')
    message.setAttribute('role', 'alert')
    message.textContent = e instanceof Error ? e.message : 'Ошибка соединения'
    dialog.prepend(message)
    message.scrollIntoView()
    return
  }
  alertBox.textContent = e instanceof Error ? e.message : 'Ошибка соединения'
  alertBox.scrollIntoView()
}
async function request(action: string, body?: object, progress?: HTMLElement) {
  const res = await fetch(
    '/api/' + action,
    body
      ? {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: progress ? 'application/x-ndjson' : 'application/json',
          },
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
    drafts.clear()
    expandedReplies.clear()
    positions.clear()
    unread.clear()
    inFlight.clear()
    pending.clear()
    app.hidden = true
    auth.hidden = false
    clearDiary?.()
    view.replaceChildren()
    shell('', '')
    if (action === 'history') return
  }
  if (
    progress &&
    res.body &&
    res.headers.get('Content-Type')?.includes('application/x-ndjson')
  ) {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    let buffer = ''
    const steps = new Set<string>()
    while (true) {
      const { value, done } = await reader.read()
      if (done) throw Error('Связь с тренером прервалась. Обновите диалог.')
      const lines = (buffer + value).split('\n')
      buffer = lines.pop()!
      for (const line of lines) {
        const event = JSON.parse(line)
        if (event.error) throw Error(event.error)
        if (event.done) return
        steps.delete(event.status)
        steps.add(event.status)
        progress.textContent = [...steps].join(' → ') + '…'
      }
    }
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
async function save(
  action: string,
  body: object,
  next = page,
  progress?: HTMLElement,
) {
  await request(action, body, progress)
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
  page = 'Обзор'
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
  styleSelect(el)
  l.append(el)
  parent.append(l)
  return el
}
function editor(title: string) {
  alertBox.textContent = ''
  clearDiary?.()
  view.className = 'editor'
  view.replaceChildren(label('h2', title))
  const form = document.createElement('form')
  view.append(form)
  scrollToStart()
  return form
}
// Keep destructive decisions separate from the form that initiated them.
function reviewChange(
  title: string,
  description: string,
  action: string,
  initial?: string,
) {
  return new Promise<string | null>((resolve) => {
    const dialog = document.createElement('dialog')
    dialog.className = 'review-change'
    dialog.setAttribute('aria-label', title)
    const form = document.createElement('form')
    form.method = 'dialog'
    form.append(label('h2', title), label('p', description))
    const input =
      initial === undefined
        ? null
        : field(form, 'Название', initial, 'text', true)
    if (input) input.maxLength = 100
    const cancel = button('Отмена', () => dialog.close())
    const accept = document.createElement('button')
    accept.textContent = action
    accept.value = 'confirmed'
    form.append(cancel, accept)
    dialog.append(form)
    view.append(dialog)
    dialog.onclose = () => {
      dialog.remove()
      resolve(
        dialog.returnValue === 'confirmed'
          ? (input?.value.trim() ?? 'confirmed')
          : null,
      )
    }
    dialog.showModal()
    if (input) input.select()
    else cancel.focus()
  })
}
function remove(action: string, id: number | string) {
  return button('Удалить', async () => {
    if (confirm('Удалить запись без возможности восстановления?'))
      await save(action, { id })
  })
}
function render() {
  alertBox.textContent = ''
  clearDiary?.()
  view.className =
    (
      {
        Чат: 'chat',
        Настройки: 'provider',
        Память: 'memory',
        Упражнения: 'library',
      } as Record<string, string>
    )[page] || ''
  view.replaceChildren(
    label(
      'h1',
      page === 'Чат' ? 'Чаты' : page === 'Память' ? 'Настройки чатов' : page,
    ),
  )
  if (page === 'Настройки') settings()
  else if (page === 'Чат') chat()
  else if (page === 'Память') memory()
  else if (page === 'Упражнения') catalog()
  else diary()
  shell(page === 'Память' ? 'Чат' : page, data.login)
}
function catalog() {
  const search = document.createElement('input')
  search.type = 'search'
  search.placeholder = 'Название или мышцы'
  search.setAttribute('aria-label', search.placeholder)
  const list = label('div', '')
  list.className = 'catalog'
  const empty = label('p', 'Упражнений не найдено')
  const tools = label('div', '')
  tools.className = 'library-tools'
  tools.append(
    search,
    button('＋ Добавить упражнение', () => exercise()),
  )
  const groups = label('div', '')
  groups.className = 'chips'
  let selected = ''
  const count = label('p', '')
  count.setAttribute('aria-live', 'polite')
  const options = ['', ...new Set(data.exercises.map((e) => e.muscle))]
  for (const name of options) {
    const chip = button(name || 'Все группы', () => {
      selected = name
      groupTitle.textContent = 'Группа мышц · ' + (name || 'Все')
      filters.open = false
      groupTitle.focus()
      for (const child of groups.children)
        child.setAttribute('aria-pressed', String(child === chip))
      draw()
    })
    chip.setAttribute('aria-pressed', String(!name))
    groups.append(chip)
  }
  const filterBar = label('div', '')
  filterBar.className = 'catalog-filter'
  let recordedOnly = false
  const recorded = new Set<number>()
  const toggle = button('С историей', () => {
    recordedOnly = !recordedOnly
    toggle.setAttribute('aria-pressed', String(recordedOnly))
    draw()
  })
  toggle.setAttribute('aria-pressed', 'false')
  filterBar.append(count, toggle)
  const filters = document.createElement('details')
  filters.className = 'filters'
  const groupTitle = label('summary', 'Группа мышц · Все')
  filters.append(groupTitle, groups)
  view.append(tools, filters, filterBar, list, empty)
  for (const e of data.exercises) {
    const row = document.createElement('details')
    row.name = 'exercise-history'
    const sets = data.sets.filter((s) => s.exercise_id === e.id)
    const completed = data.workouts.filter(
      (w) => !w.planned && sets.some((s) => s.workout_id === w.id),
    )
    const summary = label('summary', '')
    const name = label('span', '')
    name.append(
      label('b', e.name),
      label('small', e.muscle + ' · Занятий: ' + completed.length),
    )
    summary.append(
      name,
      label(
        'time',
        completed.length
          ? completed[0].date.split('-').reverse().join('.')
          : 'Нет записей',
      ),
    )
    if (completed.length) {
      recorded.add(e.id)
      const last = sets.filter((s) => s.workout_id === completed[0].id).at(-1)!
      name.append(
        label('small', 'Последний · ' + describe(last) + ' × ' + last.reps),
      )
    }
    row.append(summary)
    row.ontoggle = () => {
      if (!row.open || row.children.length > 1) return
      const panel = label('div', '')
      panel.className = 'exercise-log'
      const top = label('div', '')
      top.className = 'log-heading'
      top.append(
        label('h3', 'История'),
        button('Изменить', () => exercise(e)),
      )
      panel.append(top)
      if (completed.length)
        top.append(
          button('График', () => {
            initialFilter = e.id
            navigate('Обзор')
          }),
        )
      if (e.rule) panel.append(label('p', e.rule))
      const sessions = completed.map((w) => ({
        w,
        lifts: sets.filter((s) => s.workout_id === w.id),
      }))
      const [count, reps, kg] = totals(sessions.flatMap((r) => r.lifts))
      panel.append(
        label(
          'small',
          count
            ? fmt(count) +
                '\u00a0подх. · ' +
                fmt(reps) +
                '\u00a0повт. · ' +
                fmt(kg) +
                '\u00a0кг'
            : 'В выполненных тренировках подходов пока нет.',
        ),
      )
      for (const { w, lifts } of sessions) {
        const entry = document.createElement('details')
        const [, r, k] = totals(lifts)
        const head = label('summary', '')
        const title = label('span', '')
        title.append(
          label('b', w.date.split('-').reverse().join('.')),
          label('small', w.title),
        )
        head.append(
          title,
          label(
            'span',
            lifts.length +
              '\u00a0подх. · ' +
              r +
              '\u00a0повт.' +
              (k ? ' · ' + fmt(k) + '\u00a0кг' : ''),
          ),
        )
        entry.append(head)
        entry.open = w === completed[0]
        for (const lift of lifts) {
          const line = label('div', '')
          line.className = 'lift-line'
          line.append(
            label('span', '№ ' + lift.number),
            label('b', describe(lift)),
            label('span', lift.reps + '\u00a0повт.'),
          )
          entry.append(line)
          if (lift.comment || lift.correction)
            entry.append(
              label(
                'small',
                [lift.comment, lift.correction].filter(Boolean).join(' · '),
              ),
            )
        }
        panel.append(entry)
      }
      row.append(panel)
    }
    list.append(row)
  }
  function draw() {
    const query = search.value.trim().toLowerCase()
    let matches = 0
    data.exercises.forEach((e, i) => {
      const match =
        (!recordedOnly || recorded.has(e.id)) &&
        (!selected || selected === e.muscle) &&
        (e.name + ' ' + e.muscle).toLowerCase().includes(query)
      ;(list.children[i] as HTMLElement).hidden = !match
      if (match) matches++
    })
    empty.hidden = matches > 0
    count.textContent = 'Показано ' + matches + ' из ' + data.exercises.length
  }
  search.oninput = draw
  draw()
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
let initialFilter: number | undefined
function diary() {
  view.replaceChildren()
  view.className = 'dashboard'
  clearDiary = mountDiary(
    view,
    data,
    page === 'Планы',
    (w, begin) => workout(w, undefined, begin),
    details,
    totals,
    () =>
      startCoach(
        'Составь план следующей тренировки с учётом моей истории. Цель и время занятия: ',
      ),
    () => navigate('Планы'),
    initialFilter,
  )
  initialFilter = undefined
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
function workout(w?: Workout, proposal?: Draft, begin = false) {
  const f = editor(proposal ? 'Проверка предложения' : 'Тренировка')
  f.className = 'workout-form'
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
    begin ? 0 : (w?.planned ?? Number(!!proposal || page === 'Планы')),
  )
  if (begin)
    f.prepend(
      label(
        'small',
        'План останется без изменений до сохранения. Проверьте дату и фактические подходы.',
      ),
    )
  const date = field(
    f,
    'Дата',
    proposal?.date ?? w?.date ?? today(),
    'date',
    true,
  )
  const title = field(f, 'Название', proposal?.title ?? w?.title, 'text', true)
  const moreInfo = document.createElement('details')
  moreInfo.append(label('summary', 'Начало, заметки и показатели'))
  const start = field(moreInfo, 'Начало', w?.start, 'time')
  const notes = field(
    moreInfo,
    'Заметки',
    proposal?.notes ?? w?.notes,
    'textarea',
  )
  const extra = label('details', '')
  moreInfo.open = !!proposal
  const inputs = Object.entries(metrics).map(
    ([k, name]) =>
      [k, field(extra, name, w?.[k as keyof Workout], 'number')] as const,
  )
  const rows = label('div', '')
  const counter = label('h3', '')
  counter.setAttribute('aria-live', 'polite')
  moreInfo.append(extra)
  rows.className = 'set-rows'
  const controls = label('div', '')
  controls.className = 'set-controls'
  const increment = choice(
    controls,
    'Шаг, кг',
    ['0.5', '1', '1.25', '2.5', '5'].map((x) => [x, x.replace('.', ',')]),
    '2.5',
  )
  controls.prepend(counter)
  f.append(moreInfo, controls, rows)
  // A repeated set may be inserted in the middle. Save in visible order.
  const getters = new Map<Element, () => Partial<Lift> & { reps: number }>()
  const orderedSets = () =>
    Array.from(rows.children, (el) => getters.get(el)!())
  function activate(entry: HTMLDetailsElement) {
    entry.open = true
    entry.querySelector('summary')?.focus({ preventScroll: true })
    entry.scrollIntoView({ block: 'start' })
  }
  f.addEventListener(
    'invalid',
    (e) => {
      if (e.target instanceof HTMLElement) {
        const first = f.querySelector(':invalid:not(fieldset)')
        if (first === e.target) {
          for (
            let node = e.target.parentElement;
            node && node !== f;
            node = node.parentElement
          ) {
            if (node instanceof HTMLDetailsElement) node.open = true
          }
        }
      }
    },
    true,
  )
  function recount(changed?: Element) {
    const sets = orderedSets()
    counter.textContent =
      'Подходы · ' +
      sets.length +
      ' / ' +
      fmt(sets.reduce((n, s) => n + s.reps, 0)) +
      ' повт.'
    Array.from(rows.children).forEach((el, i) => {
      if (changed && changed !== el) return
      const set = sets[i]
      const title = el.querySelector('summary')!
      const name =
        el.querySelector('select')!.selectedOptions[0]?.textContent ||
        'Упражнение'
      let load = (set.weight ?? '—') + ' кг'
      if (set.weight_type === kinds[1]) load = '2 × ' + load
      if (set.weight_type === kinds[2]) load = 'Противовес ' + load
      if (set.weight_type === kinds[3]) load = 'Свой вес'
      if (set.weight_type === kinds[4]) load = '—'
      title.replaceChildren(
        label('small', String(i + 1).padStart(2, '0')),
        label('b', name),
        label('span', load + ' × ' + (set.reps || '—')),
      )
    })
  }
  rows.oninput = (e) =>
    recount((e.target as HTMLElement).closest('.set-rows>details') ?? undefined)
  function add(s: Partial<Lift> = {}, after?: HTMLDetailsElement) {
    const entry = document.createElement('details')
    entry.name = 'active-set'
    const row = label('fieldset', '')
    entry.append(label('summary', ''), row)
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
    const weight = field(
      row,
      'Вес или противовес, кг',
      s.weight ?? s.assistance,
      'number',
    )
    const reps = field(row, 'Повторения', s.reps, 'number', true)
    reps.setAttribute('min', '1')
    reps.setAttribute('step', '1')
    for (const input of [weight, reps]) {
      const group = label('span', '')
      group.className = 'stepper'
      const adjust = (by: number) => {
        if (input.disabled) return
        const n = Math.max(
          input === reps ? 1 : 0,
          Number(input.value) +
            by * (input === weight ? Number(increment.value) : 1),
        )
        input.value = String(Math.round(n * 1000) / 1000)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }
      const minus = button('−', () => adjust(-1)),
        plus = button('+', () => adjust(1))
      const what = input === reps ? 'повторения' : 'вес в кг'
      minus.setAttribute('aria-label', 'Уменьшить ' + what)
      plus.setAttribute('aria-label', 'Увеличить ' + what)
      input.parentElement!.after(group)
      group.append(minus, input.parentElement!, plus)
    }
    const more = label('details', '')
    more.append(
      label(
        'summary',
        'Время и заметки' + (s.comment || s.correction ? ' · есть записи' : ''),
      ),
    )
    row.append(more)
    const recorded = field(more, 'Время', s.recorded, 'time')
    const comment = field(more, 'Комментарий', s.comment)
    const correction = field(more, 'Уточнение', s.correction)
    function sync() {
      weight.disabled = kind.selectedIndex >= 3
      weight.required = !weight.disabled
      weight
        .closest('.stepper')!
        .querySelectorAll('button')
        .forEach((b) => (b.disabled = weight.disabled))
    }
    kind.onchange = () => {
      sync()
      recount(entry)
    }
    sync()
    const options = document.createElement('details')
    options.className = 'set-options'
    options.append(
      label('summary', 'Упражнение и нагрузка'),
      exercise.parentElement!,
      kind.parentElement!,
    )
    options.open = !s.exercise_id || !!proposal
    row.prepend(options)
    const done = button('Готово · дальше', () => {
      if (
        !exercise.reportValidity() ||
        !weight.reportValidity() ||
        !reps.reportValidity()
      )
        return
      entry.dataset.checked = 'yes'
      const next = entry.nextElementSibling
      if (next instanceof HTMLDetailsElement) activate(next)
      else {
        entry.open = false
        entry.querySelector('summary')!.focus()
      }
    })
    done.className = 'next-set'
    row.oninput = () => delete entry.dataset.checked
    row.append(
      done,
      button('Повторить', () => {
        const copy = add(
          {
            exercise_id: Number(exercise.value) || undefined,
            weight_type: kind.value,
            weight: weight.value ? Number(weight.value) : null,
            reps: Number(reps.value) || undefined,
          },
          entry,
        )
        recount()
        activate(copy)
      }),
      button('Убрать подход', () => {
        const near = entry.nextElementSibling || entry.previousElementSibling
        getters.delete(entry)
        entry.remove()
        if (near instanceof HTMLDetailsElement) activate(near)
        recount()
      }),
    )
    if (after) after.after(entry)
    else rows.append(entry)
    getters.set(entry, () => ({
      ...s,
      exercise_id: Number(exercise.value),
      weight_type: kind.value,
      weight: !weight.disabled && weight.value ? Number(weight.value) : null,
      reps: Number(reps.value),
      recorded: recorded.value,
      comment: comment.value,
      correction: correction.value,
    }))
    return entry
  }
  for (const s of proposal?.sets ?? original) add(s)
  if (rows.firstElementChild instanceof HTMLDetailsElement)
    rows.firstElementChild.open = true
  recount()
  const footer = label('div', '')
  footer.className = 'workout-actions'
  if (data.exercises.length)
    footer.append(
      button('＋ Добавить подход', () => {
        const entry = add()
        recount()
        activate(entry)
      }),
    )
  else f.append(label('small', 'Сначала добавьте упражнения в справочник.'))
  footer.append(
    label('button', proposal ? 'Подтвердить и сохранить' : 'Сохранить'),
  )
  const cancel = button('Отмена', render)
  cancel.className = 'cancel-workout'
  view.querySelector('h2')!.append(cancel)
  f.append(footer)
  if (begin && rows.firstElementChild instanceof HTMLDetailsElement) {
    const first = rows.firstElementChild
    requestAnimationFrame(() => activate(first))
  }
  if (w && !proposal) footer.before(remove('delete', w.id))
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
        sets: orderedSets(),
      },
      status.value === '1' ? 'Планы' : 'Обзор',
    ),
  )
}
function openConnection() {
  navigate('Настройки')
  const panel = view.querySelector<HTMLDetailsElement>('.model-panel')!
  panel.open = true
  panel.querySelector('input')!.focus({ preventScroll: true })
  panel.scrollIntoView({ block: 'start' })
}

function settings() {
  const account = label('section', '')
  account.className = 'account-panel'
  const avatar = label('span', data.login.slice(0, 2).toUpperCase())
  avatar.setAttribute('aria-hidden', 'true')
  const identity = label('div', '')
  identity.append(label('small', 'Аккаунт'), label('b', data.login))
  account.append(avatar, identity, button('Выйти', logout))

  const modelBox = document.createElement('details')
  modelBox.className = 'model-panel'
  const summary = label('summary', '')
  const modelInfo = label('span', '')
  modelInfo.append(
    label('b', 'Модель тренера'),
    label(
      'small',
      data.provider
        ? data.provider.model + ' · ' + fmt(data.usage.limit) + ' токенов'
        : 'Настроить подключение',
    ),
  )
  summary.append(modelInfo)
  modelBox.append(summary)

  const appearance = label('div', '')
  appearance.id = 'appearance'
  view.append(account, modelBox, appearance)
  const f = document.createElement('form')
  const url = field(
    f,
    'Адрес API (OpenAI или LiteLLM)',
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
  const presets = label('div', '')
  presets.className = 'chips'
  for (const size of [8, 16, 32, 64, 128]) {
    const preset = button(size + 'K', () => {
      capacity.value = String(size * 1024)
      capacity.dispatchEvent(new Event('input'))
    })
    presets.append(preset)
  }
  capacity.oninput = () =>
    Array.from(presets.children).forEach((el) =>
      el.setAttribute(
        'aria-pressed',
        String(
          Number(capacity.value) === parseInt(el.textContent || '') * 1024,
        ),
      ),
    )
  capacity.dispatchEvent(new Event('input'))
  f.append(presets)
  f.append(label('small', 'Выберите лимит модели или введите точное число.'))
  const token = field(f, 'API-ключ', undefined, 'password', !data.provider)
  token.autocomplete = 'off'
  url.oninput = () => {
    token.required = url.value.trim() !== data.provider?.url
    token.placeholder = token.required
      ? 'Введите ключ для этого адреса'
      : 'Ключ сохранён'
  }
  if (data.provider) token.placeholder = 'Ключ сохранён'
  f.append(
    label(
      'small',
      'Ключ хранится в зашифрованном виде. При смене URL введите новый ключ.',
    ),
    label('button', 'Сохранить и открыть чат'),
  )
  if (data.provider)
    f.append(
      button('Удалить подключение', async () => {
        if (
          await reviewChange(
            'Удалить подключение?',
            'Адрес, модель и ключ будут удалены. Диалоги и память сохранятся.',
            'Удалить подключение',
          )
        )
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
  modelBox.append(f)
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
  const length = label('small', '')
  const bar = meter(area.value.length, 4000)
  f.append(bar, length)
  area.oninput = () => {
    bar.value = area.value.length
    length.textContent = fmt(area.value.length) + ' / 4 000 символов'
  }
  area.dispatchEvent(new Event('input'))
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
    const question =
      'Сейчас\n' +
      (before || 'Пусто') +
      '\n\nПосле подтверждения\n' +
      (value || 'Раздел будет очищен')
    if (
      !(await reviewChange(
        'Проверка изменений',
        question,
        value ? 'Подтвердить замену' : 'Подтвердить удаление',
      ))
    )
      return
    await save('remember', {
      field: key,
      value,
      version: data.assistant.version,
      confirmed: true,
      message: suggestion?.message,
    })
  })
}
function proposals(target: HTMLElement = view) {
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
    target.append(row)
  }
}
function memory() {
  view.append(button('← К диалогам', () => navigate('Чат')))
  const explanation = document.createElement('details')
  explanation.append(
    label('summary', 'Что доступно тренеру?'),
    label(
      'p',
      'Профиль и память доступны во всех диалогах. Переписка и резюме относятся только к текущему диалогу.',
    ),
  )
  if (data.suggestions.length) {
    const queue = document.createElement('details')
    queue.append(label('summary', 'На проверке · ' + data.suggestions.length))
    proposals(queue)
    view.append(queue)
  }
  const grid = label('div', '')
  grid.className = 'memory-grid'
  view.append(grid, explanation)
  for (const key of ['profile', 'memory'] as const) {
    const row = label('details', '')
    const text = data.assistant[key]
    row.append(
      label('summary', key === 'profile' ? 'Профиль' : 'Долгосрочная память'),
      label(
        'small',
        key === 'profile'
          ? 'Цели, ограничения и оборудование'
          : 'Предпочтения и договорённости с тренером',
      ),
      label('p', text || 'Пока пусто'),
      meter(text.length, 4000),
      label('small', fmt(text.length) + ' / 4 000 символов'),
      button(key === 'profile' ? 'Изменить профиль' : 'Изменить память', () =>
        editMemory(key),
      ),
    )
    grid.append(row)
  }
}
function threadControls() {
  const { thread, usage } = data

  const sidebar = document.createElement('aside')
  sidebar.className = 'threads'
  const heading = label('div', '')
  heading.className = 'thread-heading'
  heading.append(
    label('h2', 'Диалоги'),
    label('small', String(data.threads.length)),
  )
  const hide = iconButton(
    'Закрыть список диалогов',
    'M6 6l12 12M18 6L6 18',
    () => sidebar.closest('dialog')?.close(),
  )
  hide.classList.add('hide-dialogs')
  heading.append(hide)
  const search = document.createElement('input')
  search.type = 'search'
  search.placeholder = 'Найти диалог'
  search.setAttribute('aria-label', search.placeholder)
  const list = label('div', '')
  list.className = 'thread-list'
  for (const item of data.threads) {
    const select = button('', async () => {
      if (item.id !== thread.id) await save('switchThread', { target: item.id })
      else sidebar.closest('dialog')?.close()
    })
    select.title = item.title
    select.append(
      label('span', item.title),
      label('small', String(item.size ?? 0)),
    )
    if (item.id === thread.id) select.setAttribute('aria-current', 'true')
    select.dataset.thread = String(item.id)
    if (pending.has(item.id) || unread.has(item.id))
      select.querySelector('small')!.textContent = pending.has(item.id)
        ? '•••'
        : 'Новый'
    list.append(select)
  }
  const noResults = label('small', 'Диалоги не найдены')
  noResults.hidden = true
  search.oninput = () => {
    Array.from(list.children).forEach((el, i) => {
      ;(el as HTMLElement).hidden = !data.threads[i].title
        .toLowerCase()
        .includes(search.value.trim().toLowerCase())
    })
    noResults.hidden = !!list.querySelector('button:not([hidden])')
  }
  const create = button('＋ Новый диалог', () => save('newThread', {}))
  create.classList.add('new-thread')
  list.setAttribute('role', 'region')
  list.setAttribute('aria-label', 'Список диалогов')
  sidebar.append(
    heading,
    create,
    search,
    noResults,
    list,
    button('Настройки чатов', () => navigate('Память')),
  )
  sidebar.id = 'dialogs'
  view.append(sidebar)
  const bar = label('div', '')
  bar.className = 'actions'
  bar.append(
    button('Переименовать', async () => {
      const title = await reviewChange(
        'Переименовать диалог',
        'До 100 символов',
        'Сохранить',
        thread.title,
      )
      if (title) await save('renameThread', { title })
    }),
    button('Удалить диалог', async () => {
      if (
        await reviewChange(
          'Удалить диалог?',
          '«' +
            thread.title +
            '» · Переписка, предложения и резюме будут удалены. Профиль и память останутся.',
          'Удалить диалог',
        )
      )
        await save('deleteThread', { confirmed: true })
    }),
  )
  const progress = document.createElement('progress')
  progress.value = usage.used
  progress.max = usage.limit
  progress.setAttribute('aria-label', 'Заполнение контекста')
  const controls = document.createElement('dialog')
  controls.className = 'chat-controls'
  const pct = Math.round((100 * usage.used) / usage.limit)
  controls.append(
    button('Закрыть', () => controls.close()),
    label('h2', thread.title || 'Новый диалог'),
    label('h3', 'Контекст · ' + pct + '%'),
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
  controls.setAttribute('aria-label', 'Действия диалога')
  controls.addEventListener('click', (e) => {
    if (e.target === controls && outside(controls, e)) controls.close()
  })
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
  controls.append(
    box,
    button('Настройки чатов', () => navigate('Память')),
    bar,
  )
  const title = label(
    'h2',
    thread.title ||
      data.threads.find((t) => t.id === thread.id)?.title ||
      'Новый диалог',
  )
  view.append(controls)
  return { sidebar, title, actions: controls }
}

function outside(dialog: HTMLDialogElement, event: MouseEvent) {
  const r = dialog.getBoundingClientRect()
  return (
    event.clientX < r.left ||
    event.clientX > r.right ||
    event.clientY < r.top ||
    event.clientY > r.bottom
  )
}

function chat() {
  const hasNew = unread.delete(data.thread.id)
  const { sidebar, title, actions } = threadControls()
  const conversation = label('section', '')
  conversation.className = 'conversation'
  const head = label('div', '')
  head.className = 'chat-head'
  const history = label('div', '')
  history.className = 'messages'
  history.tabIndex = 0
  history.setAttribute('aria-label', 'Переписка')
  const panel = label('div', '')
  panel.className = 'message-pane'
  const latest = button('↓ К последним', () => show(0))
  latest.classList.add('latest')
  latest.hidden = true
  panel.append(history, latest)
  const find = document.createElement('input')
  find.type = 'search'
  find.placeholder = 'Поиск в переписке'
  find.setAttribute('aria-label', find.placeholder)
  const search = label('div', '')
  search.className = 'message-search'
  search.hidden = true
  let searchOrigin = { offset: 0, scroll: 0 }
  const hits = label('small', '')
  hits.setAttribute('role', 'status')
  const close = button('Закрыть', () => {
    find.value = ''
    search.hidden = true
    filtered = all
    show(searchOrigin.offset, false, searchOrigin.scroll)
    searchButton.focus()
  })
  search.append(find, hits, close)
  function toggleSearch() {
    if (!search.hidden) return close.click()
    searchOrigin = { offset, scroll: history.scrollTop }
    search.hidden = false
    hits.textContent = ''
    find.focus()
  }
  const drawer = document.createElement('dialog')
  drawer.className = 'mobile-threads'
  drawer.setAttribute('aria-label', 'Диалоги')
  drawer.onclick = (e) => {
    if (e.target === drawer && outside(drawer, e)) drawer.close()
  }
  drawer.onclose = () => {
    if (!drawer.open && view.contains(drawer)) view.prepend(sidebar)
  }
  view.append(drawer)
  const open = iconButton('Диалоги', 'M3 5h18M3 12h18M3 19h12', () => {
    if (!drawer.open) drawer.append(sidebar)
    drawer.showModal()
    sidebar.querySelector('input')!.focus()
    sidebar
      .querySelector<HTMLElement>('[aria-current]')
      ?.scrollIntoView({ block: 'nearest' })
  })
  open.classList.add('open-dialogs')
  open.setAttribute('aria-controls', 'dialogs')
  const newChat = iconButton('Новый диалог', 'M12 4v16M4 12h16', () =>
    save('newThread', {}),
  )
  newChat.classList.add('open-dialogs')
  const searchButton = iconButton(
    'Найти сообщение',
    'M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
    toggleSearch,
  )
  title.title = title.textContent || ''
  const meta = label('div', '')
  meta.className = 'chat-title'
  const usage = Math.round((data.usage.used / data.usage.limit) * 100)
  meta.append(
    title,
    label(
      'small',
      (data.provider?.model || 'Без подключения') + ' · ' + usage + '%',
    ),
  )
  const menu = iconButton(
    'Действия диалога · Контекст ' + usage + '%',
    'M4 12h1m6 0h1m6 0h1',
    () => actions.showModal(),
  )
  menu.classList.add('context-trigger')
  head.append(open, meta, newChat, searchButton, menu)
  conversation.append(head, search, panel)
  view.append(conversation)
  const id = data.thread.id
  const all = data.messages
  const previous = positions.get(id)
  const incoming = inFlight.get(id)
  const size = 12
  let offset = 0
  let filtered = all
  function updateJump() {
    latest.hidden =
      !!find.value.trim() ||
      (!offset &&
        history.scrollHeight - history.scrollTop - history.clientHeight < 120)
  }
  history.onscroll = () => {
    updateJump()
    if (search.hidden && history.isConnected) {
      const top = history.getBoundingClientRect().top
      const first = Array.from(
        history.querySelectorAll<HTMLElement>('[data-message]'),
      ).find((el) => el.getBoundingClientRect().bottom > top)
      positions.set(id, {
        offset,
        scroll: history.scrollTop,
        size: all.length,
        anchor: first?.dataset.message,
        distance: first ? top - first.getBoundingClientRect().top : 0,
      })
    }
  }
  function show(start: number, top = false, restore?: number, readNew = false) {
    offset = start
    const end = filtered.length - start
    history.replaceChildren()
    if (end > size)
      history.append(button('↑ Предыдущие сообщения', () => show(start + size)))
    if (!filtered.length)
      history.append(
        label('h3', all.length ? 'Нет совпадений' : 'Что обсудим?'),
      )
    for (const msg of filtered.slice(Math.max(0, end - size), end)) {
      const row = messageRow(msg)
      if (search.hidden) row.dataset.message = String(all.indexOf(msg))
      if (
        msg.role === 'assistant' &&
        msg !== all.at(-1) &&
        !find.value.trim() &&
        (msg.content.length > 950 || msg.calls?.some((c) => c.tables?.length))
      ) {
        const key = id + ':' + all.indexOf(msg)
        const expanded = expandedReplies.has(key)
        row.classList.toggle('folded', !expanded)
        const expand = button(
          expanded ? 'Свернуть' : 'Показать полностью',
          () => {
            const folded = row.classList.toggle('folded')
            if (folded) expandedReplies.delete(key)
            else expandedReplies.add(key)
            expand.textContent = folded ? 'Показать полностью' : 'Свернуть'
            expand.setAttribute('aria-expanded', String(!folded))
            if (folded) row.scrollIntoView({ block: 'nearest' })
          },
        )
        expand.classList.add('expand-answer')
        expand.setAttribute('aria-expanded', String(expanded))
        row.append(expand)
      }
      history.append(row)
    }
    if (start)
      history.append(
        button('Следующие сообщения ↓', () => show(start - size, true)),
      )
    else if (!find.value.trim()) {
      proposals(history)
      if (incoming && pending.has(id))
        history.append(messageRow({ role: 'user', content: incoming }))
    }
    requestAnimationFrame(() => {
      history.scrollTop = restore ?? (top ? 0 : history.scrollHeight)
      if (readNew) {
        const last = Array.from(
          history.querySelectorAll<HTMLElement>('.from-coach'),
        ).at(-1)
        if (last && last.offsetHeight > history.clientHeight)
          history.scrollTop +=
            last.getBoundingClientRect().top -
            history.getBoundingClientRect().top -
            10
      }
      updateJump()
    })
  }
  find.oninput = () => {
    const query = find.value.trim().toLowerCase()
    filtered = query
      ? all.filter((msg) =>
          [msg.content, JSON.stringify(msg.calls?.map((c) => c.tables))]
            .join(' ')
            .toLowerCase()
            .includes(query),
        )
      : all
    hits.textContent = String(filtered.length)
    show(
      query ? 0 : searchOrigin.offset,
      false,
      query ? 0 : searchOrigin.scroll,
    )
  }
  find.onkeydown = (e) => {
    if (e.key === 'Escape') close.click()
  }
  if (previous && previous.size === all.length && !incoming && !hasNew) {
    show(previous.offset, false, previous.scroll)
    requestAnimationFrame(() => {
      if (!previous.anchor || !history.isConnected) return
      const anchor = history.querySelector(
        '[data-message="' + previous.anchor + '"]',
      )
      if (anchor)
        history.scrollTop +=
          anchor.getBoundingClientRect().top -
          history.getBoundingClientRect().top +
          previous.distance
    })
  } else show(0, false, undefined, !incoming)
  composer(conversation, history, () => {
    find.value = ''
    search.hidden = true
    filtered = all
    show(0)
  })
  conversation.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const templates =
        conversation.querySelector<HTMLDetailsElement>('.templates')
      if (templates?.open) templates.open = false
      else if (!search.hidden) close.click()
    }
  })
}
function messageRow(msg: Data['messages'][number]) {
  const row = label('article', '')
  const agent = msg.role === 'assistant'
  row.classList.add(agent ? 'from-coach' : 'from-me')
  row.append(label('time', agent ? 'Тренер' : 'Вы'))
  let answer = msg.content
  let draft: Draft | undefined
  if (agent) {
    try {
      const parsed = JSON.parse(answer.replace(/^\s*```(?:json)?|```\s*$/g, ''))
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
  if (agent && msg.calls?.length) {
    const seen = new Set<string>()
    for (const call of msg.calls) {
      const tables = call.tables?.filter((t) => {
        const key = JSON.stringify([
          call.args.from,
          call.args.to,
          call.args.workout_id,
          t,
        ])
        if (seen.has(key)) return false
        seen.add(key)
        return true
      })
      if (!tables?.length) continue
      const period =
        [call.args.from, call.args.to].filter(Boolean).join(' — ') ||
        (call.args.mode === 'compare' ? '' : call.args.workout_id)
      row.append(
        label('div', 'Расчёт дневника' + (period ? ' · ' + period : '')),
      )
      for (const report of tables) row.append(reportView(report))
      if (call.result?.next != null)
        row.append(label('p', 'Показана часть строк. Есть продолжение.'))
    }
    if (msg.calls.some((c) => c.tables?.length))
      row.append(label('time', 'Комментарий тренера'))
  }
  const content = agent ? coachAnswer(answer) : label('p', answer)
  const tools = label('div', '')
  tools.className = 'bubble-bar'
  tools.append(row.firstElementChild!)
  const copy = iconButton(
    'Копировать',
    'M9 9h11v12H9zM15 6V3H4v12h2',
    async () => {
      await navigator.clipboard.writeText(
        [
          answer,
          ...Array.from(row.querySelectorAll('table'), (t) => t.innerText),
        ].join('\n'),
      )
      copy.textContent = '✓'
    },
  )
  tools.append(copy)
  if (agent && (answer.length > 400 || msg.calls?.length)) {
    tools.append(
      iconButton('Режим чтения', 'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6', () =>
        reader('Ответ тренера', row),
      ),
    )
  }
  row.prepend(tools)
  row.append(content)
  if (agent && msg.calls?.length) row.append(toolHistory(msg.calls))
  if (draft)
    row.append(
      button('Проверить предложение', () => {
        const current = data.workouts.find((w) => w.id === draft?.id)
        if (draft?.id && !current) throw Error('Исходная запись не найдена')
        workout(current, draft)
      }),
    )
  return row
}
function composer(view: HTMLElement, history: HTMLElement, reset: () => void) {
  const id = data.thread.id
  if (!data.provider) {
    view.append(
      label(
        'small',
        'Подключите модель в настройках, чтобы отправлять сообщения.',
      ),
      button('Подключить модель', openConnection),
    )
    return
  }
  const f = document.createElement('form')
  f.className = 'composer'
  const quick = label('div', '')
  quick.className = 'chips'
  for (const [name, text] of [
    ['Разбор занятия', 'Разбери мою последнюю выполненную тренировку.'],
    ['Сравнение', 'Сравни две последние выполненные тренировки.'],
    ['Рекорды', 'Покажи мои личные рекорды за всю историю.'],
    ['Новый план', 'Предложи план следующей тренировки с учётом моей истории.'],
  ]) {
    quick.append(
      button(name, () => {
        prompt.value += (prompt.value ? '\n' : '') + text
        prompt.dispatchEvent(new Event('input'))
        templates.open = false
        prompt.focus()
      }),
    )
  }
  const templates = document.createElement('details')
  templates.className = 'templates'
  templates.append(label('summary', 'Подсказки'), quick)
  if (data.messages.length) f.append(templates)
  else history.append(quick)
  const disclosure = label('details', '')
  disclosure.append(
    label('summary', data.provider.model + ' · Что получит провайдер'),
    label('small', data.provider.url),
    label(
      'small',
      'Модель получит логин, профиль, память, контекст этого диалога, упражнения, итоги и десять последних занятий и планов. Тренер может запросить подробности любой тренировки. Изменения дневника и памяти требуют подтверждения.',
    ),
  )
  document.querySelector('.chat-controls .actions')?.before(disclosure)
  const prompt = field(f, 'Сообщение тренеру', '', 'textarea', true)
  prompt.setAttribute('rows', '1')
  prompt.setAttribute('aria-label', 'Сообщение тренеру')
  prompt.placeholder = 'Сообщение тренеру…'
  prompt.value = [drafts.get(id), coachDraft].filter(Boolean).join('\n')
  prompt.oninput = () => {
    if (prompt.value) drafts.set(id, prompt.value)
    else drafts.delete(id)
    prompt.style.height = 'auto'
    prompt.style.height = Math.min(116, prompt.scrollHeight) + 'px'
  }
  coachDraft = ''
  prompt.onkeydown = (e) => {
    if (
      !e.isComposing &&
      !e.shiftKey &&
      (e.metaKey || e.ctrlKey) &&
      e.key === 'Enter' &&
      !send.hasAttribute('disabled')
    ) {
      e.preventDefault()
      f.requestSubmit()
    }
  }
  prompt.maxLength = 5000
  const send = document.createElement('button')
  send.type = 'submit'
  send.textContent = '↑'
  send.title = 'Отправить'
  send.setAttribute('aria-label', 'Отправить')
  send.disabled = pending.has(id)
  const progress = label('div', '')
  progress.setAttribute('role', 'status')
  const writing = label('div', '')
  writing.className = 'writing'
  if (data.messages.length) {
    const plus = iconButton('Быстрые запросы', 'M12 4v16M4 12h16', () => {
      templates.open = !templates.open
      plus.setAttribute('aria-expanded', String(templates.open))
    })
    templates.ontoggle = () =>
      plus.setAttribute('aria-expanded', String(templates.open))
    writing.append(plus)
  }
  writing.append(prompt.parentElement!, send)
  const failure = label('div', '')
  failure.setAttribute('role', 'alert')
  f.append(progress, failure, writing)
  if (pending.has(id)) progress.textContent = 'Тренер отвечает…'
  submit(f, async () => {
    if (pending.has(id) || !prompt.value.trim()) return
    failure.textContent = ''
    alertBox.textContent = ''
    const account = data.login
    let sent = false
    const text = prompt.value
    pending.add(id)
    templates.open = false
    reset()
    inFlight.set(id, text)
    const bubble = messageRow({ role: 'user', content: text })
    history.append(bubble)
    history.scrollTop = history.scrollHeight
    prompt.value = ''
    prompt.dispatchEvent(new Event('input'))
    progress.textContent = 'Готовлю контекст…'
    try {
      await request(
        'chat',
        { prompt: text, today: today(), provider: data.provider },
        progress,
      )
      sent = true
      inFlight.delete(id)
      pending.delete(id)
      if (data.thread.id !== id && data.login === account && !app.hidden) {
        unread.add(id)
        const tag = view.querySelector('[data-thread="' + id + '"] small')
        if (tag) tag.textContent = 'Новый'
        return
      }
      const response = await request('history')
      if (response && data.thread.id === id && response.login === data.login) {
        data = response
        if (page === 'Чат' && app.querySelector('.chat')) {
          render()
        }
      }
    } catch (e) {
      if (sent) {
        if (page === 'Чат' && data.thread.id === id && data.login === account)
          error(
            Error(
              'Сообщение отправлено. Обновите страницу, чтобы увидеть ответ.',
            ),
          )
        return
      }
      bubble.remove()
      const restored = [text, drafts.get(id)].filter(Boolean).join('\n')
      if (!app.hidden && account === data.login) drafts.set(id, restored)
      if (
        page === 'Чат' &&
        data.thread.id === id &&
        !app.hidden &&
        account === data.login
      ) {
        const current =
          document.querySelector<HTMLTextAreaElement>('.composer textarea')
        if (current) {
          current.value = restored
          current.dispatchEvent(new Event('input'))
        }
      }
      if (data.login === account && data.thread.id === id && page === 'Чат') {
        const target = document.querySelector('.composer [role=alert]')
        if (target)
          target.textContent =
            (e instanceof Error ? e.message : 'Ошибка связи') +
            ' · Черновик сохранён'
      }
    } finally {
      inFlight.delete(id)
      pending.delete(id)
      progress.textContent = ''
      if (page === 'Чат' && data.thread.id === id) {
        const current = document.querySelector<HTMLButtonElement>(
          '.writing button[type=submit]',
        )
        if (current) current.disabled = false
        const status = document.querySelector<HTMLElement>(
          '.composer [role=status]',
        )
        if (status) status.textContent = ''
      }
    }
  })
  view.append(f)
  if (prompt.value) prompt.dispatchEvent(new Event('input'))
}
let restingHeight = window.innerHeight
function sizeChat() {
  const height = window.visualViewport?.height ?? window.innerHeight
  const editing = document.activeElement?.matches('textarea,input')
  if (!editing) restingHeight = window.innerHeight
  document.documentElement.toggleAttribute(
    'data-keyboard',
    !!editing && restingHeight - height > 100,
  )
  document.documentElement.style.setProperty('--screen-height', height + 'px')
}
window.addEventListener('resize', sizeChat)
window.visualViewport?.addEventListener('resize', sizeChat)
document.addEventListener('focusin', sizeChat)
document.addEventListener('focusout', () => requestAnimationFrame(sizeChat))
sizeChat()
refresh().catch(error)
