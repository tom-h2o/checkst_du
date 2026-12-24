import { useState } from 'react'

/**
 * Saeulendiagramm fuer eine einzelne Reihe. Antippen oder Ueberfahren waehlt
 * eine Saeule aus; ihr Wert steht ueber dem Diagramm. Die Werte stehen
 * zusaetzlich als Tabelle fuer Screenreader bereit.
 */
export default function ColumnChart({ data, unit, title, empty, initial = data.length - 1 }: {
  data: { key: string; label: string; value: number; tick?: string }[]
  unit: (n: number) => string
  title: string
  /** Hinweis, solange alle Werte null sind. */
  empty?: string
  initial?: number
}) {
  const [selected, setSelected] = useState(initial)
  const max = Math.max(1, ...data.map((d) => d.value))
  const current = data[Math.min(selected, data.length - 1)]
  const height = 96

  return (
    <figure>
      <figcaption className="mb-3 flex items-baseline justify-between gap-3">
        <span className="text-2xl font-semibold">{unit(current.value)}</span>
        <span className="text-sm text-ink-3">{current.label}</span>
      </figcaption>

      <div
        className="relative flex items-end border-b border-line"
        style={{ height }}
        onPointerLeave={() => setSelected(initial)}
        aria-hidden="true"
      >
        {data.map((d, i) => (
          <button
            key={d.key}
            type="button"
            tabIndex={-1}
            onPointerEnter={() => setSelected(i)}
            onClick={() => setSelected(i)}
            className="flex h-full flex-1 items-end justify-center px-px"
          >
            <span
              className={`w-full max-w-6 rounded-t-[4px] transition-colors ${i === selected ? 'bg-accent' : 'bg-seq-1'}`}
              style={{ height: d.value ? Math.max(3, (d.value / max) * (height - 4)) : 0 }}
            />
          </button>
        ))}
        {empty && data.every((d) => !d.value) && (
          <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-sm text-ink-3">{empty}</p>
        )}
      </div>
      <div className="mt-1.5 flex text-xs text-ink-3" aria-hidden="true">
        {data.map((d) => (
          <span key={d.key} className="flex-1 overflow-visible text-center whitespace-nowrap">
            {d.tick ?? ''}
          </span>
        ))}
      </div>

      {empty && data.every((d) => !d.value) && <p className="sr-only">{empty}</p>}
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.key}>
              <th scope="row">{d.label}</th>
              <td>{unit(d.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
