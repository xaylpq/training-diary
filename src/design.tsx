import { Trail, Bars } from './Trail'
import { createPortal } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import {
  ThemeProvider,
  ThemeBackdrop,
  GlassPanel,
  IconButton,
  Button,
  useTheme,
} from '@xaylpq/ui-kit'
import {
  LayoutDashboard,
  CalendarDays,
  Dumbbell,
  MessagesSquare,
  Settings,
  Check,
  Pipette,
  ImagePlus,
  Plus,
  Layers,
  Repeat2,
  Weight,
  ChevronDown,
  Pencil,
  Clock3,
  Flame,
  HeartPulse,
  SlidersHorizontal,
  Activity,
  ChevronLeft,
  ChevronRight,
  CalendarCheck,
  History as HistoryIcon,
  X,
} from 'lucide-react'
import type { Data } from './main'

type Workout = Data['workouts'][number]
type Sets = Data['sets']
export function styleSelect(el: HTMLSelectElement | null) {
  if (
    !el ||
    !CSS.supports('appearance', 'base-select') ||
    el.querySelector('button')
  )
    return
  const face = document.createElement('button')
  face.type = 'button'
  face.append(document.createElement('selectedcontent'))
  el.prepend(face)
}
const pages = ['Обзор', 'Планы', 'Упражнения', 'Чат', 'Настройки']
const icons = [
  LayoutDashboard,
  CalendarDays,
  Dumbbell,
  MessagesSquare,
  Settings,
]
const backgrounds = {
  none: 'Однотонный',
  haze: 'Дымка',
  dunes: 'Дюны',
  summit: 'Перевал',
  grid: 'Сетка',
  facets: 'Грани',
}
type Wallpaper = keyof typeof backgrounds
const accents = [
  '#68edda',
  '#93c5fd',
  '#b9a2ff',
  '#ff9ab6',
  '#ffc181',
  '#c2ee83',
]

function useWidgetRange(key: string, max: number, fallback: number) {
  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(key)
      const n = Number(raw)
      if (raw?.trim() && Number.isInteger(n) && n >= 0 && n <= max) return n
    } catch {}
    return fallback
  })
  function update(next: number) {
    setValue(next)
    try {
      localStorage.setItem(key, String(next))
    } catch {}
  }
  return { value, max, update }
}

type WidgetRange = ReturnType<typeof useWidgetRange>

function WidgetSlider({
  label,
  unit,
  range,
}: {
  label: string
  unit: string
  range: WidgetRange
}) {
  const text = range.value + unit
  return (
    <label className="widget-slider">
      <span>
        {label} <b aria-hidden="true">{text}</b>
      </span>
      <input
        type="range"
        min="0"
        max={range.max}
        value={range.value}
        aria-valuetext={text}
        onChange={(e) => range.update(e.currentTarget.valueAsNumber)}
      />
    </label>
  )
}

function ThemeBridge({
  storageKey,
  target,
}: {
  storageKey: string
  target: HTMLElement | null
}) {
  // Keep app-specific presets separate from uiKit's fixed set of background names.
  const [wallpaper, setWallpaper] = useState<Wallpaper>(() => {
    try {
      const stored = localStorage.getItem(storageKey)
      if (stored === 'orbit') return 'summit'
      if (stored && Object.hasOwn(backgrounds, stored))
        return stored as Wallpaper
    } catch {}
    return 'none'
  })
  function choose(next: Wallpaper) {
    setWallpaper(next)
    try {
      localStorage.setItem(storageKey, next)
    } catch {}
  }
  const transparency = useWidgetRange(storageKey + '.transparency', 60, 0)
  const blur = useWidgetRange(storageKey + '.blur', 24, 6)
  useLayoutEffect(() => {
    const root = document.documentElement
    root.style.setProperty('--widget-opacity', 100 - transparency.value + '%')
    root.style.setProperty(
      '--widget-filter',
      transparency.value ? `blur(${blur.value}px) brightness(0.55)` : 'none',
    )
  }, [transparency.value, blur.value])
  const { prefs } = useTheme()
  useLayoutEffect(() => {
    const root = document.documentElement
    const raw = /^#[0-9a-f]{6}$/i.test(prefs.accent) ? prefs.accent : '#ffc181'
    const rgb = [1, 3, 5].map((i) => parseInt(raw.slice(i, i + 2), 16))
    // Raise luminance only for interactive foregrounds on dark surfaces.
    // Preserve the actual preference in storage and in the colour picker.
    for (let step = 0; step <= 100; step++) {
      const channels = rgb.map((v) => Math.round(v + ((255 - v) * step) / 100))
      const [r, g, b] = channels.map((v) =>
        v <= 10 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4,
      )
      if (0.2126 * r + 0.7152 * g + 0.0722 * b >= 0.43) {
        root.style.setProperty('--accent', 'rgb(' + channels.join(' ') + ')')
        break
      }
    }
  }, [prefs.accent])
  return (
    <>
      {prefs.background === 'image' ? (
        <ThemeBackdrop />
      ) : (
        <div
          className="diary-wallpaper"
          data-pattern={wallpaper}
          aria-hidden="true"
        />
      )}
      {target &&
        createPortal(
          <Appearance
            wallpaper={wallpaper}
            choose={choose}
            transparency={transparency}
            blur={blur}
          />,
          target,
        )}
    </>
  )
}

function Appearance({
  wallpaper,
  choose,
  transparency,
  blur,
}: {
  transparency: WidgetRange
  blur: WidgetRange
  wallpaper: Wallpaper
  choose: (key: Wallpaper) => void
}) {
  const { prefs, setPrefs } = useTheme()
  const [notice, notify] = useState('')
  const file = useRef<HTMLInputElement>(null)
  async function upload(image: File) {
    try {
      if (!['image/jpeg', 'image/webp', 'image/png'].includes(image.type))
        throw Error()
      const bitmap = await createImageBitmap(image)
      const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      canvas
        .getContext('2d')!
        .drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      const backgroundImage = canvas.toDataURL('image/webp', 0.82)
      if (backgroundImage.length > 2500000) throw Error()
      setPrefs({
        ...prefs,
        background: 'image',
        backgroundImage,
        scrim: 55,
        imageBlur: 0,
      })
      notify('')
    } catch {
      notify(
        'Не удалось загрузить файл. Выберите изображение поменьше в формате JPG, PNG или WebP.',
      )
    }
  }
  return (
    <GlassPanel className="appearance">
      <h2>Оформление</h2>
      <div className="accent-heading">
        <h3>Акцент</h3>
        <label title="Выбрать свой цвет">
          <Pipette size={16} aria-hidden="true" />
          {prefs.accent.toUpperCase()}
          <input
            aria-label="Свой цвет акцента"
            type="color"
            value={prefs.accent}
            onChange={(e) => setPrefs({ ...prefs, accent: e.target.value })}
          />
        </label>
      </div>
      <div className="swatches">
        {accents.map((color, i) => (
          <button
            key={color}
            style={{ background: color }}
            aria-label={
              ['Мята', 'Голубой', 'Сиреневый', 'Розовый', 'Персиковый', 'Лайм'][
                i
              ]
            }
            aria-pressed={prefs.accent === color}
            onClick={() => setPrefs({ ...prefs, accent: color })}
          >
            {prefs.accent === color && <Check size={18} />}
          </button>
        ))}
      </div>
      <WidgetSlider
        label="Прозрачность виджетов"
        unit="%"
        range={transparency}
      />
      <WidgetSlider label="Размытие под виджетами" unit=" пикс." range={blur} />
      <h3>Фон</h3>
      <div className="backgrounds">
        {(Object.keys(backgrounds) as Wallpaper[]).map((key) => (
          <button
            key={key}
            aria-pressed={prefs.background !== 'image' && wallpaper === key}
            onClick={() => {
              choose(key)
              if (prefs.background !== 'none')
                setPrefs({ ...prefs, background: 'none' })
            }}
          >
            <span
              className="background-sample"
              data-pattern={key}
              aria-hidden="true"
            />
            {backgrounds[key]}
          </button>
        ))}
      </div>
      <input
        ref={file}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        hidden
        onChange={(e) => {
          const image = e.target.files?.[0]
          if (image) void upload(image)
          e.target.value = ''
        }}
      />
      <div className="photo-actions">
        <Button
          icon={<ImagePlus size={17} />}
          onClick={() => file.current?.click()}
        >
          {prefs.backgroundImage?.startsWith('data:')
            ? 'Заменить фото'
            : 'Загрузить фото'}
        </Button>
        {prefs.backgroundImage?.startsWith('data:') && (
          <>
            {prefs.background !== 'image' && (
              <Button
                onClick={() => setPrefs({ ...prefs, background: 'image' })}
              >
                Моё фото
              </Button>
            )}
            <Button
              onClick={() =>
                setPrefs({
                  ...prefs,
                  background:
                    prefs.background === 'image' ? 'none' : prefs.background,
                  backgroundImage: null,
                })
              }
            >
              Удалить фото
            </Button>
          </>
        )}
      </div>
      {prefs.background === 'image' && (
        <label>
          Затемнение · {prefs.scrim}%
          <input
            type="range"
            min="25"
            max="90"
            value={prefs.scrim}
            onChange={(e) => setPrefs({ ...prefs, scrim: +e.target.value })}
          />
        </label>
      )}
      <small role="status">
        {notice || 'Оформление и фото сохраняются в этом браузере.'}
      </small>
    </GlassPanel>
  )
}
export function mountShell(navigate: (name: string) => void) {
  const root = createRoot(document.getElementById('shell')!)
  function show(page: string, login: string) {
    const key = 'diary.glass.' + login
    const target = document.getElementById('appearance')
    let hasTheme = false
    try {
      hasTheme = !!localStorage.getItem(key)
    } catch {}
    root.render(
      <ThemeProvider
        key={key}
        storageKey={key}
        defaultPrefs={{
          mode: 'dark',
          ...(!hasTheme
            ? {
                accent: '#ffc181',
                backgroundImage: null,
                background: 'none' as const,
              }
            : {}),
          opacity: 78,
          blur: 24,
          radius: 16,
        }}
      >
        <ThemeBridge storageKey={key + '.wallpaper'} target={target} />
        <header>
          <div className="brand">
            <svg width="42" height="42" viewBox="0 0 44 44" aria-hidden="true">
              <rect
                x="1"
                y="1"
                width="42"
                height="42"
                rx="14"
                fill="var(--accent)"
              />
              <path
                d="M7 23h7l5-12 6 22 5-12h7"
                stroke="var(--on-accent)"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="3.7"
              />
            </svg>
            Training Diary
          </div>
          {login && (
            <nav aria-label="Разделы">
              {pages.map((name, i) => {
                const Icon = icons[i]
                return (
                  <button
                    key={name}
                    aria-current={page === name ? 'page' : undefined}
                    onClick={() => navigate(name)}
                  >
                    <Icon size={19} />
                    {name}
                  </button>
                )
              })}
            </nav>
          )}
          {login && (
            <button
              className="identity"
              aria-label={
                login.slice(0, 2).toUpperCase() + ' · Настройки аккаунта'
              }
              onClick={() => navigate('Настройки')}
            >
              {login.slice(0, 2).toUpperCase()}
            </button>
          )}
        </header>
      </ThemeProvider>,
    )
  }
  show('', '')
  return show
}

const fmt = (n: number) => n.toLocaleString('ru-RU')
const short = (date: string) => date.slice(5).split('-').reverse().join('.')
const dateOf = (date: string) => new Date(date + 'T12:00:00')

const metrics = ['Время', 'Подходы', 'Повторения', 'Тоннаж']
const glyphs = [Clock3, Layers, Repeat2, Weight]

function curve(points: number[][]) {
  return points
    .map(([x, y], i) => {
      if (!i) return 'M' + x + ' ' + y
      const [px, py] = points[i - 1]
      const mid = (px + x) / 2
      return `C${mid} ${py} ${mid} ${y} ${x} ${y}`
    })
    .join(' ')
}
function sessionCount(n: number) {
  const form = new Intl.PluralRules('ru').select(n)
  return (
    fmt(n) +
    ' ' +
    (form === 'one' ? 'занятие' : form === 'few' ? 'занятия' : 'занятий')
  )
}
function duration(minutes: number) {
  return [
    minutes >= 60 ? Math.floor(minutes / 60) + ' ч' : '',
    minutes % 60 || !minutes ? (minutes % 60) + ' мин' : '',
  ]
    .filter(Boolean)
    .join(' ')
}
type Session = { w: Workout; sets: Sets }
function Comparisons({ rows }: { rows: Session[] }) {
  const [all, setAll] = useState(false)
  const changes = [] as {
    name: string
    load: string
    before: number
    after: number
    dates: string
  }[]
  const seen = new Set<number>()
  for (const [index, { w, sets }] of rows.entries()) {
    for (const lift of sets) {
      if (seen.has(lift.exercise_id)) continue
      seen.add(lift.exercise_id)
      const same = (s: Sets[number]) =>
        s.exercise_id === lift.exercise_id && s.weight_type === lift.weight_type
      const previous = rows.slice(index + 1).find((r) => r.sets.some(same))
      if (!previous) continue
      const common = sets.filter(
        (s) =>
          same(s) &&
          previous.sets.some(
            (t) =>
              same(t) && t.weight === s.weight && t.assistance === s.assistance,
          ),
      )
      if (!common.length) continue
      const best = common.sort(
        (a, b) =>
          (a.assistance ?? 0) - (b.assistance ?? 0) ||
          (b.weight ?? 0) - (a.weight ?? 0),
      )[0]
      const max = (group: Sets) =>
        Math.max(
          ...group
            .filter(
              (s) =>
                same(s) &&
                s.weight === best.weight &&
                s.assistance === best.assistance,
            )
            .map((s) => s.reps),
        )
      const load =
        best.assistance != null
          ? 'Помощь ' + fmt(best.assistance) + ' кг'
          : best.weight != null
            ? (best.multiplier === 2 ? '2 × ' : '') + fmt(best.weight) + ' кг'
            : best.weight_type.split(';')[0]
      if (
        best.weight == null &&
        best.assistance == null &&
        !best.weight_type.startsWith('Собственный')
      )
        continue
      changes.push({
        name: best.name,
        load,
        before: max(previous.sets),
        after: max(sets),
        dates: short(previous.w.date) + ' → ' + short(w.date),
      })
    }
  }
  if (!changes.length) return null
  return (
    <GlassPanel className="progress-card">
      <h2>Повторы при том же весе</h2>
      <small>Лучший подход на двух последних занятиях с упражнением</small>
      {changes.slice(0, all ? undefined : 3).map((c, i) => (
        <div key={i}>
          <span>
            {c.name}
            <small>
              {c.load} · {c.dates}
            </small>
          </span>
          <b>
            {c.before} → {c.after}
          </b>
        </div>
      ))}
      {changes.length > 3 && (
        <button onClick={() => setAll(!all)}>
          {all ? 'Свернуть' : 'Все упражнения · ' + changes.length}
        </button>
      )}
    </GlassPanel>
  )
}
type Point = { date: string; value: number; title: string }
function Chart({ points, metric }: { points: Point[]; metric: number }) {
  const [focus, setFocus] = useState(-1)
  const series = points
  const end = series.length - 1
  const at = focus < 0 || focus > end ? end : focus
  const top = Math.max(1, ...series.map((p) => p.value))
  const coords = series.map(({ value }, i) => [
    end ? (i * 600) / end : 300,
    170 - (155 * value) / top,
  ])
  const [x, y] = coords[at]
  const line = curve(coords)
  return (
    <GlassPanel className="chart">
      <div className="chart-head">
        <h2>
          <Activity size={20} />
          {metric === 0 ? 'Длительность' : metrics[metric]}
        </h2>
        {end > 0 && (
          <div className="arrows">
            <IconButton
              label="Предыдущее занятие"
              disabled={at === 0}
              onClick={() => setFocus(at - 1)}
            >
              <ChevronLeft size={17} />
            </IconButton>
            <IconButton
              label="Следующее занятие"
              disabled={at === end}
              onClick={() => setFocus(at + 1)}
            >
              <ChevronRight size={17} />
            </IconButton>
          </div>
        )}
      </div>
      <div className="reading" aria-live="polite">
        <span>
          {series[at].date.split('-').reverse().join('.')} · {series[at].title}
        </span>
        <b>
          {fmt(series[at].value)}
          {metric === 3 ? ' кг' : metric === 0 ? ' мин' : ''}
        </b>
        <span>
          {at > 0
            ? 'К предыдущему занятию: ' +
              (series[at].value > series[at - 1].value ? '+' : '') +
              fmt(series[at].value - series[at - 1].value) +
              (metric === 3 ? ' кг' : metric === 0 ? ' мин' : '')
            : 'Начало периода'}
        </span>
      </div>
      {series.length >= 4 && (
        <>
          <div
            className="plot"
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect()
              setFocus(
                Math.max(
                  0,
                  Math.min(
                    end,
                    Math.round(((e.clientX - r.left) / r.width) * end),
                  ),
                ),
              )
            }}
          >
            <svg
              viewBox="0 0 600 180"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="wash" x1="0" x2="0" y1="0" y2="1">
                  <stop stopColor="var(--accent)" stopOpacity=".4" />
                  <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
                </linearGradient>
              </defs>
              {[15, 66, 118, 170].map((h) => (
                <path
                  key={h}
                  d={`M0 ${h}H600`}
                  stroke="var(--line)"
                  strokeDasharray="4 6"
                />
              ))}
              <path d={line + ' L600 180H0Z'} fill="url(#wash)" />
              <path
                className="trace"
                pathLength={1}
                d={line}
                fill="none"
                stroke="currentColor"
                strokeWidth="3"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={`M${x} 0V180`}
                stroke="currentColor"
                strokeDasharray="4 4"
              />
            </svg>
            <i style={{ left: x / 6 + '%', top: y / 1.8 + '%' }} />
            <input
              type="range"
              min={0}
              max={end}
              value={at}
              aria-label="Выбрать занятие на графике"
              aria-valuetext={series[at].date + ' ' + fmt(series[at].value)}
              onChange={(e) => setFocus(+e.target.value)}
            />
          </div>
          <div className="axis">
            {Array.from({ length: Math.min(5, series.length) }, (_, i) => {
              const index = Math.round((i * end) / Math.min(4, end))
              return <span key={i}>{short(series[index].date)}</span>
            })}
          </div>
        </>
      )}
      <details className="numbers" open={series.length < 4}>
        <summary>По занятиям · {series.length}</summary>
        <table>
          <thead>
            <tr>
              <th>Дата</th>
              <th>Занятие</th>
              <th>
                {metric === 3 ? 'кг' : metric === 0 ? 'мин' : metrics[metric]}
              </th>
            </tr>
          </thead>
          <tbody>
            {series.map((p, i) => (
              <tr key={i}>
                <td>{short(p.date)}</td>
                <td>{p.title}</td>
                <td>{fmt(p.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </GlassPanel>
  )
}

type DiaryProps = {
  plans: () => void
  initialFilter?: number
  coach: () => void
  data: Data
  planned: boolean
  edit: (w?: Workout, begin?: boolean) => void
  details: (sets: Sets) => HTMLElement
  totals: (sets: Sets) => number[]
}
function SetList({
  sets,
  details,
}: {
  sets: Sets
  details: DiaryProps['details']
}) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = details(sets) as HTMLDetailsElement
    el.open = true
    host.current?.replaceChildren(el)
  }, [sets, details])
  return <div ref={host} className="set-list" />
}
function Diary({
  data,
  planned,
  edit,
  details,
  totals,
  coach,
  plans,
  initialFilter,
}: DiaryProps) {
  const [limit, more] = useState(5)
  const [period, range] = useState(initialFilter ? 0 : 28)
  useEffect(() => {
    if (initialFilter)
      requestAnimationFrame(() =>
        document.querySelector('.chart')?.scrollIntoView({ block: 'center' }),
      )
  }, [initialFilter])
  const [metric, pick] = useState(initialFilter ? 3 : 1)
  const [exercise, filter] = useState(String(initialFilter ?? ''))
  const [opened, expand] = useState('')
  const [date, selectDate] = useState('')
  const [calendarOpen, toggleCalendar] = useState(false)
  const now = new Date()
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
  const upcoming = data.workouts
    .filter((w) => w.planned && w.date >= today)
    .at(-1)
  const [month, changeMonth] = useState(() =>
    dateOf(
      planned
        ? upcoming?.date || today
        : data.workouts.find((w) => !w.planned)?.date || today,
    ),
  )
  const groups = new Map<string, Sets>()
  for (const s of data.sets) {
    if (exercise && s.exercise_id !== Number(exercise)) continue
    if (!groups.has(s.workout_id)) groups.set(s.workout_id, [])
    groups.get(s.workout_id)!.push(s)
  }
  const rows = data.workouts
    .filter((w) => !!w.planned === planned && (!exercise || groups.has(w.id)))
    .map((w) => ({ w, sets: groups.get(w.id) ?? [] }))
  function cutoff(days: number) {
    const d = dateOf(today)
    d.setDate(d.getDate() - days)
    return d
  }
  const span =
    planned || !period
      ? rows
      : rows.filter(
          ({ w }) => w.date <= today && dateOf(w.date) > cutoff(period),
        )
  const previous = period
    ? rows.filter(
        ({ w }) =>
          dateOf(w.date) > cutoff(period * 2) &&
          dateOf(w.date) <= cutoff(period),
      )
    : []
  const timed = span.filter((r) => r.w.duration_s != null)
  const minutes = (list: Session[]) =>
    Math.round(list.reduce((sum, r) => sum + (r.w.duration_s ?? 0), 0) / 60)
  const values = [minutes(timed), ...totals(span.flatMap((r) => r.sets))]
  const prior = [minutes(previous), ...totals(previous.flatMap((r) => r.sets))]
  const muscles = new Map<string, Sets>()
  const names = new Map(data.exercises.map((e) => [e.id, e.muscle]))
  for (const { sets } of span)
    for (const set of sets) {
      const key = names.get(set.exercise_id) || 'Другие'
      if (!muscles.has(key)) muscles.set(key, [])
      muscles.get(key)!.push(set)
    }
  if (planned)
    rows.sort(
      (a, b) =>
        Number(a.w.date < today) - Number(b.w.date < today) ||
        a.w.date.localeCompare(b.w.date),
    )
  const series = span
    .slice()
    .reverse()
    .map(({ w, sets }) => ({
      date: w.date,
      title: w.title,
      id: w.id,
      stats: [Math.round((w.duration_s ?? 0) / 60), ...totals(sets)],
    }))
  const chartSeries =
    metric === 0
      ? series.filter((p) => timed.some((r) => r.w.id === p.id))
      : series
  const year = month.getFullYear(),
    m = month.getMonth()
  const dates = new Set(rows.map((r) => r.w.date))
  const dayKey = (day: number) =>
    [year, String(m + 1).padStart(2, '0'), String(day).padStart(2, '0')].join(
      '-',
    )
  return (
    <>
      <div className="heading">
        <h1>{planned ? 'Планы' : 'Обзор'}</h1>
        <Button
          variant="primary"
          aria-label={planned ? 'Новый план' : 'Новая тренировка'}
          icon={<Plus size={20} />}
          onClick={() => edit()}
        >
          <span>{planned ? 'Новый план' : 'Новая тренировка'}</span>
        </Button>
      </div>
      {!planned && (
        <div className="rhythm">
          <GlassPanel className="week">
            <div className="week-header">
              <h2>
                <CalendarCheck size={18} />
                Последние 7 дней
              </h2>
              <b>
                {sessionCount(
                  rows.filter(
                    (r) => r.w.date <= today && dateOf(r.w.date) > cutoff(7),
                  ).length,
                )}
              </b>
            </div>
            <Trail
              days={Array.from({ length: 7 }, (_, i) =>
                rows.some(
                  (r) => dateOf(r.w.date).getTime() === cutoff(6 - i).getTime(),
                ),
              )}
            />
            <div className="week-days">
              {Array.from({ length: 7 }, (_, i) => {
                const day = cutoff(6 - i)
                const item = rows.find(
                  (r) => dateOf(r.w.date).getTime() === day.getTime(),
                )
                return (
                  <button
                    key={i}
                    disabled={!item}
                    aria-label={
                      item
                        ? day.toLocaleDateString('ru-RU', {
                            weekday: 'short',
                          }) +
                          ' ' +
                          day.toLocaleDateString('ru-RU') +
                          ' ' +
                          item.w.title
                        : undefined
                    }
                    aria-description={
                      item
                        ? undefined
                        : day.toLocaleDateString('ru-RU') + ' · Нет занятий'
                    }
                    onClick={() => {
                      if (item) {
                        selectDate(item.w.date)
                        expand(item.w.id)
                        requestAnimationFrame(() =>
                          document.querySelector('.sessions')?.scrollIntoView(),
                        )
                      }
                    }}
                  >
                    <span>
                      {day.toLocaleDateString('ru-RU', { weekday: 'short' })}
                    </span>
                    <b>{item ? <Dumbbell size={17} /> : day.getDate()}</b>
                  </button>
                )
              })}
            </div>
          </GlassPanel>
          <GlassPanel className="schedule">
            <button
              disabled={!rows.length}
              onClick={() => {
                selectDate(rows[0].w.date)
                expand(rows[0].w.id)
                requestAnimationFrame(() =>
                  document.querySelector('.sessions')?.scrollIntoView(),
                )
              }}
            >
              <HistoryIcon />
              <span>
                <small>Последняя тренировка</small>
                {rows[0]
                  ? short(rows[0].w.date) + ' · ' + rows[0].w.title
                  : 'Пока нет занятий'}
                {rows[0] && (
                  <small className="schedule-note">
                    {rows[0].sets.length} подх. · {fmt(totals(rows[0].sets)[1])}{' '}
                    повт.
                  </small>
                )}
              </span>
              <ChevronRight />
            </button>
            <button
              className="next"
              onClick={() => (upcoming ? edit(upcoming, true) : plans())}
            >
              <CalendarDays />
              <span>
                <small>
                  {upcoming ? 'Начать тренировку' : 'Следующая тренировка'}
                </small>
                {upcoming
                  ? short(upcoming.date) + ' · ' + upcoming.title
                  : 'Создать план'}
                <small className="schedule-note">
                  {upcoming
                    ? data.sets.filter((s) => s.workout_id === upcoming.id)
                        .length + ' подх.'
                    : 'Самостоятельно или с тренером'}
                </small>
              </span>
              <ChevronRight />
            </button>
          </GlassPanel>
        </div>
      )}
      {!planned && (
        <div className="overview-bar" hidden={!rows.length && !exercise}>
          <div className="segments">
            {[7, 28, 90, 0].map((n) => (
              <button
                key={n}
                aria-pressed={period === n}
                onClick={() => range(n)}
              >
                {n ? n + ' дн.' : 'Всё время'}
              </button>
            ))}
          </div>
          <span>
            {sessionCount(span.length)}
            {period
              ? ' · ' +
                fmt(Math.round((span.length * 70) / period) / 10) +
                ' в неделю'
              : ''}
          </span>
        </div>
      )}
      {!planned && exercise && (
        <button
          className="clear selected-exercise"
          onClick={() => {
            filter('')
            selectDate('')
          }}
        >
          {data.exercises.find((e) => e.id === Number(exercise))?.name}{' '}
          <X size={17} />
        </button>
      )}
      {planned ? (
        <GlassPanel className="plan-hero">
          <div>
            <span>{upcoming ? 'Ближайшая тренировка' : 'Планирование'}</span>
            <h2>{upcoming ? upcoming.title : 'Что тренируем дальше?'}</h2>
            <p>
              {upcoming
                ? upcoming.date.split('-').reverse().join('.') +
                  ' · ' +
                  data.sets.filter((s) => s.workout_id === upcoming.id).length +
                  ' подх.'
                : 'Задайте цель и время занятия. Тренер предложит упражнения, а вы проверите план.'}
            </p>
            {upcoming && (
              <Button
                variant="primary"
                icon={<CalendarCheck size={18} />}
                onClick={() => edit(upcoming, true)}
              >
                Начать тренировку
              </Button>
            )}
            <Button icon={<MessagesSquare size={18} />} onClick={coach}>
              Составить с тренером
            </Button>
          </div>
          <div className="plan-count">
            <CalendarDays size={24} />
            <strong>{rows.filter(({ w }) => w.date >= today).length}</strong>
            <small>Впереди</small>
          </div>
        </GlassPanel>
      ) : (
        <div className="metrics" hidden={!rows.length}>
          {metrics.map((name, i) => {
            const Icon = glyphs[i]
            return (
              <button
                key={name}

                aria-pressed={metric === i}
                onClick={() => pick(i)}
              >
                <span>
                  <Icon size={19} />
                  {name}
                </span>
                <b>
                  {i === 0
                    ? timed.length
                      ? duration(values[0])
                      : '—'
                    : fmt(values[i]) + (i === 3 ? ' кг' : '')}
                </b>
                <Bars
                  values={series
                    .filter(
                      (p) => i !== 0 || timed.some((t) => t.w.id === p.id),
                    )
                    .map((p) => p.stats[i])}
                />
                <small className="change">
                  {i === 0
                    ? timed.length
                      ? 'В среднем ' +
                        Math.round(values[0] / timed.length) +
                        ' мин'
                      : 'Нет длительности'
                    : previous.length && period
                      ? (values[i] > prior[i] ? '+' : '') +
                        fmt(values[i] - prior[i]) +
                        ' к пред. ' +
                        period +
                        ' дн.'
                      : span.length
                        ? fmt(Math.round((values[i] / span.length) * 10) / 10) +
                          ' за занятие'
                        : '—'}
                </small>
              </button>
            )
          })}
        </div>
      )}
      <div className={planned ? 'columns planning' : 'columns'}>
        <div className="insights">
          {!planned && !!chartSeries.length && (
            <Chart
              key={[exercise, metric, period].join(':')}
              metric={metric}
              points={chartSeries.map((p) => ({
                ...p,
                value: p.stats[metric],
              }))}
            />
          )}
          {!planned && <Comparisons rows={span} />}
          {!planned && !!values[1] && (
            <GlassPanel className="distribution">
              <h2>Нагрузка по группам мышц</h2>
              <small>Количество подходов · доля от общего числа</small>
              {[...muscles]
                .sort((a, b) => b[1].length - a[1].length)
                .map(([name, group]) => (
                  <div key={name}>
                    <span>{name}</span>
                    <progress
                      max={values[1]}
                      value={group.length}
                      aria-label={name}
                    />
                    <b>
                      {group.length} ·{' '}
                      {Math.round((group.length * 100) / values[1])}%
                    </b>
                  </div>
                ))}
              <details className="numbers">
                <summary>Повторы и тоннаж</summary>
                <table>
                  <thead>
                    <tr>
                      <th>Группа</th>
                      <th>Повт.</th>
                      <th>кг</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...muscles].map(([name, group]) => {
                      const [, reps, kg] = totals(group)
                      return (
                        <tr key={name}>
                          <td>{name}</td>
                          <td>{fmt(reps)}</td>
                          <td>{fmt(kg)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Итого</th>
                      <td>{fmt(values[2])}</td>
                      <td>{fmt(values[3])}</td>
                    </tr>
                  </tfoot>
                </table>
                <small>
                  Без противовеса, собственного и неизвестного веса в тоннаже.
                </small>
              </details>
            </GlassPanel>
          )}
          {!planned && !series.length && (
            <GlassPanel className="quiet">
              За выбранный период занятий нет.{' '}
              <button onClick={() => range(0)}>Показать всё время</button>
            </GlassPanel>
          )}
          <button
            className="calendar-toggle"
            aria-expanded={calendarOpen}
            onClick={() => toggleCalendar(!calendarOpen)}
          >
            <CalendarDays size={18} />
            Календарь занятий
            <ChevronDown className="chevron" />
          </button>
          <GlassPanel
            className={'calendar' + (calendarOpen ? ' expanded' : '')}
          >
            <div className="chart-head">
              <h2>
                <CalendarDays size={20} />
                {month
                  .toLocaleDateString('ru-RU', {
                    month: 'long',
                    year: 'numeric',
                  })
                  .replace(' г.', '')}
              </h2>
              <div className="arrows">
                {[-1, 1].map((n) => (
                  <IconButton
                    key={n}
                    label={n < 0 ? 'Предыдущий месяц' : 'Следующий месяц'}
                    onClick={() => {
                      changeMonth(new Date(year, m + n, 1))
                      selectDate('')
                    }}
                  >
                    {n < 0 ? <ChevronLeft /> : <ChevronRight />}
                  </IconButton>
                ))}
              </div>
            </div>
            <div className="days">
              {'Пн Вт Ср Чт Пт Сб Вс'.split(' ').map((d) => (
                <span key={d}>{d}</span>
              ))}
              {Array.from(
                { length: new Date(year, m + 1, 0).getDate() },
                (_, i) => {
                  const key = dayKey(i + 1)
                  return (
                    <button
                      key={key}
                      style={
                        !i
                          ? {
                              gridColumn:
                                ((new Date(year, m, 1).getDay() + 6) % 7) + 1,
                            }
                          : {}
                      }
                      disabled={!dates.has(key)}
                      aria-pressed={key === date}
                      onClick={() => {
                        selectDate(date === key ? '' : key)
                        toggleCalendar(false)
                      }}
                    >
                      {i + 1}
                    </button>
                  )
                },
              )}
            </div>
          </GlassPanel>
        </div>
        <div className="sessions">
          <div className="chart-head">
            <h2>{planned ? 'Запланировано' : 'Журнал'}</h2>
            <label className="filter">
              <SlidersHorizontal size={16} />
              <select
                ref={styleSelect}
                aria-label="Упражнение"
                value={exercise}
                onChange={(e) => {
                  filter(e.target.value)
                  selectDate('')
                }}
              >
                <option value="">Все упражнения</option>
                {data.exercises.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {date && (
            <button className="clear" onClick={() => selectDate('')}>
              {date.split('-').reverse().join('.')} <X size={15} />
            </button>
          )}
          {!rows.length && (
            <GlassPanel className="empty">
              <Dumbbell size={42} />
              <h3>
                {exercise
                  ? 'Нет совпадений'
                  : planned
                    ? 'Планов пока нет'
                    : 'Здесь появятся тренировки'}
              </h3>
              {planned &&
                !exercise &&
                'Добавьте план вручную или составьте его в чате.'}
            </GlassPanel>
          )}
          {rows
            .filter((r) => !date || r.w.date === date)
            .slice(0, planned || date ? undefined : limit)
            .map(({ w, sets }) => {
              const open = opened === w.id
              const [count, reps, kg] = totals(sets)
              return (
                <GlassPanel key={w.id} className="session" padding="none">
                  <button
                    className="session-head"
                    aria-expanded={open}
                    onClick={() => expand(open ? '' : w.id)}
                  >
                    <span className="date">
                      {w.date.slice(-2)}
                      <em>
                        {dateOf(w.date)
                          .toLocaleDateString('ru-RU', { month: 'short' })
                          .replace('.', '')}
                      </em>
                    </span>
                    <span className="session-info">
                      <b>{w.title}</b>
                      <span>
                        {w.duration_s != null && (
                          <>
                            <Clock3 />
                            {Math.round(w.duration_s / 60)} мин
                          </>
                        )}
                        {w.kcal != null && (
                          <>
                            <Flame />
                            {w.kcal} ккал
                          </>
                        )}
                        {w.bpm != null && (
                          <>
                            <HeartPulse />
                            {w.bpm}
                          </>
                        )}
                      </span>
                    </span>
                    <ChevronDown className="chevron" />
                  </button>
                  <div className="session-foot">
                    <span>{count} подх.</span>
                    <span>{fmt(reps)} повт.</span>
                    <b>{fmt(kg)} кг</b>
                    <IconButton
                      label={'Изменить ' + w.title}
                      onClick={() => edit(w)}
                    >
                      <Pencil size={16} />
                    </IconButton>
                  </div>
                  {planned && (
                    <button className="plan-edit" onClick={() => edit(w, true)}>
                      {w.date < today ? 'Дата прошла · ' : ''}Начать
                    </button>
                  )}
                  {open && (
                    <div className="session-body">
                      {w.date.split('-').reverse().join('.')}{' '}
                      {w.start?.slice(0, 5)}
                      {w.cardio_min != null &&
                        ' · Кардио ' + w.cardio_min + ' мин'}
                      {w.notes && <p>{w.notes}</p>}
                      {!!sets.length && (
                        <SetList sets={sets} details={details} />
                      )}
                    </div>
                  )}
                </GlassPanel>
              )
            })}
          {!planned && !date && rows.length > limit && (
            <button className="older" onClick={() => more(limit + 5)}>
              Ещё занятия · {rows.length - limit}
            </button>
          )}
        </div>
      </div>
    </>
  )
}
export function mountDiary(
  node: HTMLElement,
  data: Data,
  planned: boolean,
  edit: DiaryProps['edit'],
  details: DiaryProps['details'],
  totals: DiaryProps['totals'],
  coach: DiaryProps['coach'],
  plans: () => void,
  initialFilter?: number,
) {
  const root = createRoot(node)
  root.render(
    <Diary
      {...{ data, planned, edit, details, totals, coach, plans, initialFilter }}
    />,
  )
  return () => root.unmount()
}
