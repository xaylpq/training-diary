// Each beacon represents a calendar day. Rest days leave a gap in the trail.
export function Trail({ days }: { days: boolean[] }) {
  const heights = [54, 49, 44, 46, 38, 33, 26]
  return (
    <svg
      viewBox="0 0 280 68"
      className="trail"
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="skyline" x2="0" y2="1">
          <stop stopColor="var(--surface)" />
          <stop offset="1" stopColor="var(--ridge)" />
        </linearGradient>
        <path id="pine" d="M0 0h2v3h2v4h2v3H-4V7h2V3h2Z" />
      </defs>
      <path fill="url(#skyline)" d="M0 0h280v68H0z" />
      {[10, 36, 64, 78, 120, 165, 183, 214, 267].map((x, i) => (
        <rect
          key={x}
          x={x}
          y={4 + ((i * 13) % 21)}
          width="1"
          height="1"
          fill="var(--text)"
        />
      ))}
      <path
        fill="var(--accent)"
        d="M144 8h12v2h4v4h2v12h-2v4h-4v2h-12v-2h-4v-4h-2V14h2v-4h4Z"
      />
      <path
        fill="var(--raised)"
        opacity=".45"
        d="M118 19h36v1h-36zm30 5h32v1h-32zM17 25h36v1H17z"
      />
      {[0, 1].map((layer) => (
        <g key={layer}>
          {Array.from({ length: 70 }, (_, i) => {
            const x = i * 4
            const y = Math.round(
              (layer ? 38 : 29) +
                Math.sin(i * 0.17 + layer * 2) * 9 +
                Math.cos(i * 0.48) * 4 +
                Math.sin(i * 2) * 1.5,
            )
            return (
              <g key={i}>
                <rect
                  x={x}
                  y={y}
                  width="4"
                  height={68 - y}
                  fill={layer ? 'var(--raised)' : 'var(--ridge)'}
                />
                {!layer && y < 24 && (
                  <rect
                    x={x}
                    y={y}
                    width="4"
                    height={25 - y}
                    fill="var(--raised)"
                  />
                )}
              </g>
            )
          })}
        </g>
      ))}
      {heights.map((y, i) => (
        <g key={i} transform={'translate(' + i * 40 + ' ' + y + ')'}>
          <path fill="var(--raised)" d="M0 0h40v50H0z" />
          <path fill="var(--raised)" d="M0 0h40v2H0z" />
          <use href="#pine" x="4" y="-10" fill="var(--raised)" />
          <rect
            x="18"
            y="-3"
            width="4"
            height="4"
            fill={days[i] ? 'var(--accent)' : 'var(--muted)'}
          />
          {days[i] && (
            <g>
              <path fill="var(--text)" d="M19 0v-18h2V0z" />
              <path fill="var(--accent)" d="M21-18h11v3h-3v2h3v2H21Z" />
            </g>
          )}
        </g>
      ))}
    </svg>
  )
}
export function Bars({ values }: { values: number[] }) {
  const recent = values.slice(-16)
  const max = Math.max(1, ...recent)
  return (
    <span aria-hidden="true" className="tele-bars">
      {recent.map((n, i) => (
        <i key={i} style={{ height: Math.max(6, (100 * n) / max) + '%' }} />
      ))}
    </span>
  )
}
