// Kalendertage als "YYYY-MM-DD" in der Zeitzone des Geraets.

const pad = (n: number) => String(n).padStart(2, '0')

export const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const today = () => toIso(new Date())

const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso: string, n: number) {
  const d = parse(iso)
  d.setDate(d.getDate() + n)
  return toIso(d)
}

export const diffDays = (from: string, to: string) => Math.round((parse(to).getTime() - parse(from).getTime()) / 86400000)

/** Die letzten n Tage bis einschliesslich `end`, aelteste zuerst. */
export const lastDays = (end: string, n: number) => Array.from({ length: n }, (_, i) => addDays(end, i - n + 1))

export const formatDay = (iso: string, options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  parse(iso).toLocaleDateString('de-DE', options)
