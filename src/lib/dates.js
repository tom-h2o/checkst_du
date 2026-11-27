// Kalendertage als "YYYY-MM-DD" in der Zeitzone des Geraets.

const pad = (n) => String(n).padStart(2, '0')

export const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const today = () => toIso(new Date())

const parse = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso, n) {
  const d = parse(iso)
  d.setDate(d.getDate() + n)
  return toIso(d)
}

export const diffDays = (from, to) => Math.round((parse(to) - parse(from)) / 86400000)

/** Die letzten n Tage bis einschliesslich `end`, aelteste zuerst. */
export const lastDays = (end, n) => Array.from({ length: n }, (_, i) => addDays(end, i - n + 1))

export const formatDay = (iso, options = { day: 'numeric', month: 'short' }) =>
  parse(iso).toLocaleDateString('de-DE', options)
