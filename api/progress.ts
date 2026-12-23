// POST /api/progress - speichert geaenderte Karten (Lernstand) und Tageswerte
// (Verlauf) des angemeldeten Nutzers. Vorhandene werden ersetzt (Schluessel:
// Wort + Richtung bzw. Datum).
import { HttpError, body, endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { isoDate, str } from './_lib/rows.js'
import type { DayEntry, ProgressEntry, SessionUser } from '../src/lib/types.js'
import type { Store } from './_lib/store.js'

const MAX_CARDS = 1000

/**
 * `user`: wem der Lernstand gehoert. Die Eintraege kommen aus einer Anfrage:
 * Welche Werte gueltig sind, prueft erst toRecord() in tables.ts beim Speichern.
 */
export async function saveProgress(store: Store, { cards = [], days = [] }: { cards?: unknown; days?: unknown }, user: SessionUser) {
  if (!Array.isArray(cards) || !Array.isArray(days)) {
    throw new HttpError(400, 'bad_request', 'cards und days muessen Listen sein.')
  }
  if (cards.length > MAX_CARDS || days.length > MAX_CARDS) {
    throw new HttpError(413, 'too_large', `Hoechstens ${MAX_CARDS} Karten pro Anfrage.`)
  }
  const valid = (cards as (Partial<ProgressEntry> | null)[]).filter((c) => c && c.id && c.dir) as Partial<ProgressEntry>[]
  const validDays = (days as (Partial<DayEntry> | null)[]).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(isoDate(d.date)) && Number.isFinite(Date.parse(isoDate(d.date)))) as Partial<DayEntry>[]

  await store.save('progress', valid.map((c) => ({
    ...c,
    user: user.name,
    id: str(c.id),
    dir: str(c.dir),
    ef: Math.round((Number(c.ef) || 2.5) * 100) / 100,
    due: isoDate(c.due),
    word: str(c.word).slice(0, 120),
  })))
  await store.save('days', validDays.map((d) => ({ ...d, user: user.name, date: isoDate(d.date) })))
  return { cards: valid.length, days: validDays.length }
}

export default endpoint({
  POST: (req) => saveProgress(getStore(), body(req), req.user),
})
