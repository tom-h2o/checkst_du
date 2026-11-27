// POST /api/progress - schreibt geaenderte Karten in "Lernstand" und
// Tageswerte in "Verlauf". Beide Blaetter teilen sich alle Nutzer; die Spalte
// "Nutzer" nennt, wem eine Zeile gehoert. Vorhandene Zeilen des angemeldeten
// Nutzers werden ueberschrieben, neue angehaengt (Schluessel: Karten_ID +
// Richtung bzw. Datum).
import { HttpError, body, endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { TABS, USER_COLUMN, dataRange, ensureSchema, ownsRow } from './_lib/schema.js'
import { dayToRow, isoDate, progressKey, progressToRow } from './_lib/rows.js'

const MAX_CARDS = 1000

/** @param {{ name: string, owner: boolean }} user  wem die Zeilen gehoeren */
export async function saveProgress(store, { cards = [], days = [] }, user) {
  if (!Array.isArray(cards) || !Array.isArray(days)) {
    throw new HttpError(400, 'bad_request', 'cards und days muessen Listen sein.')
  }
  if (cards.length > MAX_CARDS) {
    throw new HttpError(413, 'too_large', `Hoechstens ${MAX_CARDS} Karten pro Anfrage.`)
  }
  const valid = cards.filter((c) => c && c.id && c.dir)
  const validDays = days.filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(isoDate(d.date)))
  if (valid.length === 0 && validDays.length === 0) return { cards: 0, days: 0 }

  const lernstand = TABS.lernstand.title
  const verlauf = TABS.verlauf.title
  const [keys, dates] = await store.read([
    { tab: lernstand, range: dataRange(TABS.lernstand) },
    { tab: verlauf, range: dataRange(TABS.verlauf) },
  ])

  // Zeile im Sheet = Index + 2 (Kopfzeile). Bei Duplikaten zaehlt die erste.
  const rowOfCard = new Map()
  keys.forEach((r, i) => {
    if (!ownsRow(r, USER_COLUMN.lernstand, user)) return
    const key = `${String(r[0] ?? '').trim()}|${String(r[1] ?? '').trim()}`
    if (!rowOfCard.has(key)) rowOfCard.set(key, i + 2)
  })
  const rowOfDay = new Map()
  dates.forEach((r, i) => {
    if (!ownsRow(r, USER_COLUMN.verlauf, user)) return
    const date = isoDate(r[0])
    if (!rowOfDay.has(date)) rowOfDay.set(date, i + 2)
  })
  const cardRow = (card) => [...progressToRow(card), user.name]
  const dayRow = (day) => [...dayToRow(day), user.name]

  const updates = []
  const newCards = new Map()
  for (const card of valid) {
    const key = progressKey({ id: String(card.id).trim(), dir: String(card.dir).trim() })
    const row = rowOfCard.get(key)
    if (row) updates.push({ tab: lernstand, row, values: [cardRow(card)] })
    else newCards.set(key, cardRow(card))
  }
  const newDays = new Map()
  for (const day of validDays) {
    const row = rowOfDay.get(isoDate(day.date))
    if (row) updates.push({ tab: verlauf, row, values: [dayRow(day)] })
    else newDays.set(isoDate(day.date), dayRow(day))
  }
  await store.write(updates)
  await store.append(lernstand, [...newCards.values()])
  await store.append(verlauf, [...newDays.values()])
  return { cards: valid.length, days: validDays.length }
}

export default endpoint({
  async POST(req) {
    const payload = body(req)
    const store = getStore()
    try {
      return await saveProgress(store, payload, req.user)
    } catch (err) {
      // Fehlt ein Blatt (z. B. von Hand geloescht), neu anlegen und wiederholen.
      if (err instanceof HttpError || (await ensureSchema(store)).length === 0) throw err
      return saveProgress(store, payload, req.user)
    }
  },
})
