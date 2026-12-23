// Liest Zeilen des Google Sheets (Uebernahme, sheet.ts) und der Startliste.

import type { DayEntry, ProgressEntry, WordRow } from '../../src/lib/types.js'

/** Eine Zeile mit den Werten ihrer Spalten. */
export type Cells = unknown[]

export const str = (v: unknown) => (v == null ? '' : String(v).trim())

const num = (v: unknown, fallback = 0) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback
  const n = Number(String(v ?? '').replace(',', '.'))
  return Number.isFinite(n) && String(v ?? '').trim() !== '' ? n : fallback
}

/** Akzeptiert 2026-11-15 und 15.11.2026; alles andere bleibt unveraendert. */
export function isoDate(v: unknown) {
  const s = str(v)
  const de = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(s)
  if (de) return `${de[3]}-${de[2].padStart(2, '0')}-${de[1].padStart(2, '0')}`
  // Als Datum formatierte Zellen liefert Sheets als Tageszahl seit dem 30.12.1899.
  if (/^\d{5}(\.\d+)?$/.test(s)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000).toISOString().slice(0, 10)
  return s.slice(0, 10)
}

// Karten haben in allen Stapeln dieselben Felder:
//   term     das zu lernende Wort        meaning  Uebersetzung bzw. Bedeutung
//   hint     Hilfe auf Knopfdruck        ex       Beispielsatz
//   exGloss  Uebersetzung des Beispiels  note     laengere Erklaerung
//   flag     Hinweis zum Gebrauch (z. B. "derb")

/** Blatt "Jugendwoerter". */
export const slangFromRow = (r: Cells): WordRow => ({
  id: str(r[0]),
  term: str(r[1]),
  meaning: str(r[2]),
  note: str(r[3]),
  ex: str(r[4]),
  exGloss: str(r[5]),
  topic: str(r[6]),
  year: str(r[7]),
  flag: str(r[8]),
  // Woerter mit (fast) gleicher Bedeutung, im Sheet mit Semikolon getrennt
  similar: str(r[9]).split(';').map((t) => t.trim()).filter(Boolean),
})

export const progressFromRow = (r: Cells): ProgressEntry => ({
  id: str(r[0]),
  dir: str(r[1]),
  interval: num(r[2]),
  ef: num(r[3], 2.5),
  reps: num(r[4]),
  due: isoDate(r[5]),
  last: str(r[6]),
  errors: num(r[7]),
  mode: str(r[8]),
  total: num(r[9]),
  correct: num(r[10]),
  ts: str(r[11]),
  word: str(r[12]),
})

export const dayFromRow = (r: Cells): DayEntry => ({
  date: isoDate(r[0]),
  reviews: num(r[1]),
  correct: num(r[2]),
  newCards: num(r[3]),
})

export const progressKey = (p: ProgressEntry) => `${p.id}|${p.dir}`

/** Bei doppelten Zeilen gewinnt der neuere Zeitstempel. */
export function dedupeProgress(list: ProgressEntry[]) {
  const map = new Map<string, ProgressEntry>()
  for (const p of list) {
    if (!p.id || !p.dir) continue
    const prev = map.get(progressKey(p))
    if (!prev || p.ts >= prev.ts) map.set(progressKey(p), p)
  }
  return [...map.values()]
}
