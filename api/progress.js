// POST /api/progress - schreibt geaenderte Karten in "Lernstand" und
// Tageswerte in "Verlauf" des angemeldeten Nutzers. Vorhandene Zeilen werden
// ueberschrieben, neue angehaengt (Schluessel: Karten_ID + Richtung bzw. Datum).
import { HttpError, body, endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { TABS, ensureSchema, userTabs } from './_lib/schema.js'
import { dayToRow, isoDate, progressKey, progressToRow } from './_lib/rows.js'

const MAX_CARDS = 1000

export async function saveProgress(store, { cards = [], days = [] }, tabs = TABS) {
  if (!Array.isArray(cards) || !Array.isArray(days)) {
    throw new HttpError(400, 'bad_request', 'cards und days muessen Listen sein.')
  }
  if (cards.length > MAX_CARDS) {
    throw new HttpError(413, 'too_large', `Hoechstens ${MAX_CARDS} Karten pro Anfrage.`)
  }
  const valid = cards.filter((c) => c && c.id && c.dir)
  const validDays = days.filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(isoDate(d.date)))
  if (valid.length === 0 && validDays.length === 0) return { cards: 0, days: 0 }

  const lernstand = tabs.lernstand.title
  const verlauf = tabs.verlauf.title
  const dayColumns = tabs.verlauf.header.length
  const [keys, dates] = await store.read([
    { tab: lernstand, range: 'A2:B' },
    { tab: verlauf, range: 'A2:A' },
  ])

  // Zeile im Sheet = Index + 2 (Kopfzeile). Bei Duplikaten zaehlt die erste.
  const rowOfCard = new Map()
  keys.forEach((r, i) => {
    const key = `${String(r[0] ?? '').trim()}|${String(r[1] ?? '').trim()}`
    if (!rowOfCard.has(key)) rowOfCard.set(key, i + 2)
  })
  const rowOfDay = new Map()
  dates.forEach((r, i) => {
    const date = isoDate(r[0])
    if (!rowOfDay.has(date)) rowOfDay.set(date, i + 2)
  })

  const updates = []
  const newCards = new Map()
  for (const card of valid) {
    const key = progressKey({ id: String(card.id).trim(), dir: String(card.dir).trim() })
    const row = rowOfCard.get(key)
    if (row) updates.push({ tab: lernstand, row, values: [progressToRow(card)] })
    else newCards.set(key, progressToRow(card))
  }
  const newDays = new Map()
  for (const day of validDays) {
    const row = rowOfDay.get(isoDate(day.date))
    if (row) updates.push({ tab: verlauf, row, values: [dayToRow(day, dayColumns)] })
    else newDays.set(isoDate(day.date), dayToRow(day, dayColumns))
  }
  // Kopfzeile mitschreiben: Blaetter aus aelteren Versionen bekommen so die
  // Ueberschriften spaeter hinzugekommener Spalten, ohne eigenen Lesezugriff.
  if (validDays.length > 0) updates.push({ tab: verlauf, row: 1, values: [tabs.verlauf.header] })

  await store.write(updates)
  await store.append(lernstand, [...newCards.values()])
  await store.append(verlauf, [...newDays.values()])
  return { cards: valid.length, days: validDays.length }
}

export default endpoint({
  async POST(req) {
    const payload = body(req)
    const store = getStore()
    const tabs = userTabs(TABS, req.user)
    try {
      return await saveProgress(store, payload, tabs)
    } catch (err) {
      // Fehlt ein Blatt (z. B. von Hand geloescht), neu anlegen und wiederholen.
      if (err instanceof HttpError || (await ensureSchema(store, req.user)).length === 0) throw err
      return saveProgress(store, payload, tabs)
    }
  },
})
