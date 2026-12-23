// Kleine Bausteine der Oberflaeche.
import type { ComponentProps, ReactNode } from 'react'

const ICONS = {
  home: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4v-5h-6v5H5a1 1 0 0 1-1-1z',
  chart: 'M5 20V11m7 9V5m7 15v-6',
  book: 'M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5zm0 14A1.5 1.5 0 0 0 6.5 21H19v-3M9 8h6',
  settings:
    'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zm8-3.2-1.9-.7a6.3 6.3 0 0 0-.6-1.4l.9-1.8-1.5-1.5-1.8.9c-.4-.3-.9-.5-1.4-.6L13 5h-2l-.7 1.9c-.5.1-1 .3-1.4.6l-1.8-.9-1.5 1.5.9 1.8c-.3.4-.5.9-.6 1.4L4 12v2l1.9.7c.1.5.3 1 .6 1.4l-.9 1.8 1.5 1.5 1.8-.9c.4.3.9.5 1.4.6L11 21h2l.7-1.9c.5-.1 1-.3 1.4-.6l1.8.9 1.5-1.5-.9-1.8c.3-.4.5-.9.6-1.4L20 14z',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  almost: 'M5 9.5c2-2 4.5-2 7 0s5 2 7 0M5 15c2-2 4.5-2 7 0s5 2 7 0',
  arrow: 'M5 12h14m-5-5 5 5-5 5',
  flame: 'M12 21c-3.6 0-6-2.4-6-5.6 0-2.3 1.3-3.8 2.6-5.3C9.800 8.700 11 7.300 11 5c2.800 1.600 7 5.200 7 10.400C18 18.600 15.600 21 12 21z',
  sync: 'M20 12a8 8 0 0 1-13.700 5.600M4 12a8 8 0 0 1 13.700-5.600M17 3v4h-4M7 21v-4h4',
  shuffle: 'M4 7h3.5c2 0 3.2 1 4.5 5s2.500 5 4.500 5H20m0 0-2.500-2.500M20 17l-2.500 2.500M4 17h3.500c1.200 0 2.100-.400 2.900-1.300M20 7h-3.500c-1.200 0-2.100.4-2.900 1.300M20 7l-2.500-2.500M20 7l-2.500 2.500',
  chat: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8.500L7 19.500V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm3.500 6h.010m3.490 0h.010m3.490 0h.010',
  speaker: 'M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11',
  bulb: 'M9 18h6m-5 3h4M12 3a6 6 0 0 0-3.500 10.900c.6.5 1 1.200 1 2.100h5c0-.9.4-1.600 1-2.100A6 6 0 0 0 12 3z',
  spark: 'M12 4v4m0 8v4M4 12h4m8 0h4M6.500 6.500l2.500 2.500m6 6 2.500 2.500m0-11L15 9m-6 6-2.500 2.500',
}

export type IconName = keyof typeof ICONS

export function Icon({ name, size = 20, className = '' }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={ICONS[name]} />
    </svg>
  )
}

const VARIANTS = {
  primary: 'bg-accent text-accent-ink active:opacity-85 disabled:opacity-40',
  secondary: 'bg-raised text-ink active:opacity-80 disabled:opacity-40',
  outline: 'border border-line bg-surface text-ink active:bg-raised disabled:opacity-40',
  ghost: 'text-ink-2 active:bg-raised disabled:opacity-40',
}

export function Button({ variant = 'primary', className = '', children, ...props }: ComponentProps<'button'> & { variant?: keyof typeof VARIANTS }) {
  return (
    <button
      type="button"
      className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold transition-opacity ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  )
}

export function Spinner({ size = 18 }: { size?: number }) {
  return (
    <span
      role="status"
      aria-label="Lädt"
      className="inline-block animate-spin rounded-full border-2 border-current border-t-transparent"
      style={{ width: size, height: size }}
    />
  )
}

/** Fortschrittsbalken: Fuellung in der Akzentfarbe, Spur als hellere Stufe. */
export function Meter({ value, label, className = '' }: { value: number; label: string; className?: string }) {
  const pct = Math.max(0, Math.min(1, value || 0)) * 100
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`h-2 overflow-hidden rounded-full bg-accent-soft ${className}`}
    >
      <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  )
}

/** Auswahl aus wenigen Optionen nebeneinander (wie ein iOS-Segmented-Control). */
export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T
  options: { value: NoInfer<T>; label: string }[]
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-raised p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 rounded-xl px-2 text-sm font-medium ${value === o.value ? 'bg-surface text-ink shadow-card' : 'text-ink-2'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Section({ title, hint, children, className = '' }: { title?: string; hint?: string; children?: ReactNode; className?: string }) {
  return (
    <section className={`rounded-3xl bg-surface p-5 shadow-card ${className}`}>
      {title && (
        <header className="mb-4">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>
          {hint && <p className="mt-0.5 text-sm text-ink-3">{hint}</p>}
        </header>
      )}
      {children}
    </section>
  )
}

export const percent = (rate: number | null | undefined) => (rate == null ? '–' : `${Math.round(rate * 100)} %`)
