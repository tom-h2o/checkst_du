// POST /api/progress - speichert geaenderte Karten (Lernstand) und Tageswerte
// (Verlauf) des angemeldeten Nutzers. Vorhandene werden ersetzt (Schluessel:
// Wort + Richtung bzw. Datum).
import { HttpError, body, endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { isoDate, str } from './_lib/rows.js'

const MAX_CARDS = 1000

/** @param {{ name: string, owner: boolean }} user  wem der Lernstand gehoert */
export async function saveProgress(store, { cards = [], days = [] }, user) {
  if (!Array.isArray(cards) || !Array.isArray(days)) {
    throw new HttpError(400, 'bad_request', 'cards und days muessen Listen sein.')
  }
  if (cards.length > MAX_CARDS || days.length > MAX_CARDS) {
    throw new HttpError(413, 'too_large', `Hoechstens ${MAX_CARDS} Karten pro Anfrage.`)
  }
  const valid = cards.filter((c) => c && c.id && c.dir)
  const validDays = days.filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(isoDate(d.date)) && Number.isFinite(Date.parse(isoDate(d.date))))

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
