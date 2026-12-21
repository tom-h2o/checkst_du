// Aufbau des Google Sheets: Wortliste, Nutzer, Lernstand aller Nutzer und die
// Blaetter des Meeting-Spiels. Aeltere Sheets werden hier auf den Stand gebracht.
import { HttpError } from './http.js'
import { usersFromRows } from './users.js'
import { AEHNLICH_ZU, JUGENDWOERTER, NEU_IN_V2 } from './jugendwoerter.js'

/** Die Blaetter des Sheets. Die App legt fehlende selbst an (ensureSchema). */
export const TABS = {
  woerter: {
    title: 'Jugendwoerter',
    header: [
      'ID', 'Wort', 'Bedeutung', 'Erklaerung', 'Beispielsatz',
      'Beispielsatz_Standarddeutsch', 'Thema', 'Jahr', 'Hinweis', 'Aehnlich',
    ],
  },
  // Lernstand je Karte und Richtung (W-B, B-W), fuer alle Nutzer in einem
  // Blatt: Die letzte Spalte nennt, wem die Zeile gehoert.
  lernstand: {
    title: 'Lernstand',
    header: [
      'Karten_ID', 'Richtung', 'Intervall', 'Easiness_Faktor', 'Wiederholungen',
      'Naechste_Faelligkeit', 'Letzte_Antwort', 'Fehlerzaehler',
      'Modus', 'Abfragen_gesamt', 'Richtig_gesamt', 'Aktualisiert', 'Wort', 'Nutzer',
    ],
  },
  verlauf: { title: 'Verlauf', header: ['Datum', 'Abfragen', 'Richtig', 'Neue_Karten', 'Nutzer'] },
  // Erinnerung, Push-Abos, Wortpool und Meeting-Termin des Spiels
  einstellungen: { title: 'Einstellungen', header: ['Schluessel', 'Wert'] },
  // Wer die App benutzen darf. Die Zeile mit dem Code OWNER_CODE steht fuer
  // die Person, die sich mit dem App-Passwort anmeldet.
  nutzer: { title: 'Nutzer', header: ['Name', 'Zugangscode'] },
  // Meeting-Spiel: eine Zeile je Wochenrunde (zum Nachlesen; die App rechnet
  // den Stand aus Challenges und Tipps) ...
  runden: {
    title: 'Runden',
    header: ['Runde', 'Beginn', 'Meeting', 'Ende', 'Status', 'Erstes_Untergebracht', 'Geschlossen', 'Mitspieler'],
  },
  // ... wer in welcher Runde welches Wort unterbringen will. Optionen sind die
  // gezogenen Wort-IDs (mit Komma getrennt), Neu_gezogen zaehlt das Neuziehen ...
  challenges: {
    title: 'Challenges',
    header: ['ID', 'Runde', 'Nutzer', 'Wort_ID', 'Wort', 'Status', 'Gestartet', 'Erledigt', 'Optionen', 'Neu_gezogen', 'Festgelegt', 'Neu_gezogen_um'],
  },
  // ... und wer bei wem auf welches Wort tippt.
  tipps: { title: 'Tipps', header: ['Challenge_ID', 'Runde', 'Nutzer', 'Wort_ID', 'Wort', 'Zeit'] },
  // Feedback: Verbesserungsvorschlaege und Fehler aller Nutzer. "Geaendert"
  // setzt jede Aenderung durch den Besitzer (Status, Antwort) - daran erkennt
  // die meldende Person, dass es Neues gibt. "Ich_auch" sind Namen mit Komma.
  feedback: {
    title: 'Feedback',
    header: ['ID', 'Zeit', 'Nutzer', 'Art', 'Text', 'Geraet', 'App_Stand', 'Status', 'Antwort', 'Antwort_Zeit', 'Ich_auch', 'Geaendert'],
  },
  // Wortvorschlaege der Mitspieler. Nimmt der Besitzer einen an, steht das Wort
  // mit neuer ID im Blatt "Jugendwoerter" (Spalte Wort_ID verweist darauf).
  vorschlaege: {
    title: 'Vorschlaege',
    header: [
      'ID', 'Zeit', 'Nutzer', 'Wort', 'Bedeutung', 'Erklaerung', 'Beispielsatz', 'Beispielsatz_Standarddeutsch',
      'Thema', 'Hinweis', 'Mit_Claude', 'Status', 'Begruendung', 'Entschieden', 'Wort_ID',
    ],
  },
}

/** Platzhalter im Blatt "Nutzer" fuer den Zugang mit dem App-Passwort. */
export const OWNER_CODE = 'APP-PASSWORT'

/** Spalte "Nutzer" (0-basiert) in den Blaettern, die sich alle teilen. */
export const USER_COLUMN = { lernstand: TABS.lernstand.header.length - 1, verlauf: TABS.verlauf.header.length - 1 }

/**
 * Gehoert eine Zeile aus Lernstand/Verlauf diesem Nutzer? Zeilen ohne Namen
 * stammen aus der Zeit vor den Mitspielern und gehoeren dem Besitzer.
 */
export function ownsRow(row, column, user) {
  const name = String(row[column] ?? '').trim()
  return name ? name === user.name : Boolean(user.owner)
}

/**
 * Version 2 der Jugendwoerter: Spalte "Aehnlich" und zehn weitere Woerter.
 * Laeuft einmal, erkennbar an der fehlenden Spaltenueberschrift. Eigene
 * Eintraege und Aenderungen im Sheet bleiben erhalten.
 */
async function upgradeJugendwoerter(store) {
  const tab = TABS.woerter
  const column = tab.header.length // "Aehnlich" ist die letzte Spalte
  const [rows] = await store.read([{ tab: tab.title, range: `A1:${lastCol(tab)}` }])

  const pad = (row) => Array.from({ length: column - 1 }, (_, i) => row[i] ?? '')
  const updates = [{ tab: tab.title, row: 1, values: [tab.header] }]
  const known = new Set()
  let maxId = 0
  rows.slice(1).forEach((row, i) => {
    const term = String(row[1] ?? '').trim()
    known.add(term)
    maxId = Math.max(maxId, Number(row[0]) || 0)
    if (AEHNLICH_ZU.has(term)) updates.push({ tab: tab.title, row: i + 2, values: [[...pad(row), AEHNLICH_ZU.get(term)]] })
  })
  await store.write(updates)

  const fresh = JUGENDWOERTER.filter((r) => NEU_IN_V2.has(r[1]) && !known.has(r[1])).map((r) => [++maxId, ...r.slice(1)])
  await store.append(tab.title, fresh)
  return [`${tab.title}: Spalte Aehnlich, ${fresh.length} neue Wörter`]
}

const colLetter = (n) => String.fromCharCode(64 + n)
const lastCol = (tab) => colLetter(tab.header.length)

/** Bereich aller Datenzeilen eines Blatts, z. B. "A2:I". */
export const dataRange = (tab) => `A2:${lastCol(tab)}`

const cell = (row, i) => String(row?.[i] ?? '').trim()
const filled = (row) => row.some((v) => String(v ?? '').trim() !== '')
const padded = (row, width) => Array.from({ length: width }, (_, i) => row[i] ?? '')

/**
 * Frueher hatte jede eingeladene Person eigene Blaetter ("Lernstand Anna",
 * "Verlauf Anna"). Sie wandern in die gemeinsamen Blaetter, mit dem Namen in
 * der Spalte "Nutzer"; die alten Blaetter werden danach entfernt. Die Zeilen
 * des Besitzers bekommen seinen Namen.
 */
async function mergeUserTabs(store, existing, headers) {
  const changed = []
  let owner = null
  for (const key of ['lernstand', 'verlauf']) {
    const tab = TABS[key]
    const width = USER_COLUMN[key]
    const old = existing.filter((t) => t.title.startsWith(`${tab.title} `))
    const labelled = cell(headers.get(tab.title), width) === tab.header[width]
    if (labelled && old.length === 0) continue

    if (!labelled) {
      if (!owner) {
        const [users] = await store.read([{ tab: TABS.nutzer.title, range: 'A2:B' }])
        owner = usersFromRows(users)[0].name
      }
      const [rows] = await store.read([{ tab: tab.title, range: dataRange(tab) }])
      const named = rows.map((r) => (filled(r) ? [...padded(r, width), cell(r, width) || owner] : padded([], width + 1)))
      await store.write([{ tab: tab.title, row: 1, values: [tab.header, ...named] }])
      changed.push(`${tab.title}: Spalte Nutzer`)
    }
    for (const t of old) {
      const name = t.title.slice(tab.title.length + 1).trim()
      const [rows] = await store.read([{ tab: t.title, range: `A2:${colLetter(width)}` }])
      await store.append(tab.title, rows.filter(filled).map((r) => [...padded(r, width), name]))
      await store.deleteTabs([t.id])
      changed.push(`${t.title} → ${tab.title}`)
    }
  }
  return changed
}

/**
 * Das Meeting-Spiel laeuft seit dieser Version in Wochenrunden, die Blaetter
 * "Challenges" und "Tipps" haben dafuer die Spalte "Runde". Zeilen aus der
 * Zeit davor passen nicht mehr und werden geleert - die Rangliste beginnt neu.
 */
async function upgradeGame(store, headers) {
  const old = [TABS.challenges, TABS.tipps].filter((t) => headers.has(t.title) && cell(headers.get(t.title), 1) !== t.header[1])
  if (old.length === 0) return []
  await store.clear([TABS.challenges, TABS.tipps].map((t) => ({ tab: t.title, range: 'A2:Z' })))
  await store.write([TABS.challenges, TABS.tipps].map((t) => ({ tab: t.title, row: 1, values: [t.header] })))
  return ['Meeting-Spiel: Wochenrunden (Challenges und Tipps geleert)']
}

/** Das leere Startblatt eines neuen Google Sheets raeumt die App weg. */
const DEFAULT_TABS = ['Sheet1', 'Tabelle1']

async function dropEmptyDefaultTab(store, existing) {
  const tab = existing.find((t) => DEFAULT_TABS.includes(t.title))
  if (!tab) return
  const [rows] = await store.read([{ tab: tab.title, range: 'A1:Z' }])
  if (!rows.some(filled)) await store.deleteTabs([tab.id])
}

/**
 * Sind alle Blaetter auf dem Stand dieser Version? Geprueft an denselben
 * Spalten wie in ensureSchema - aber aus Kopfzeilen, die ohnehin gelesen wurden.
 * @param {Record<string, unknown[]>} headers  Schluessel aus TABS -> Kopfzeile
 */
export function schemaCurrent(headers) {
  const has = (key, i) => cell(headers[key], i) === TABS[key].header[i]
  return has('woerter', TABS.woerter.header.length - 1) && has('lernstand', USER_COLUMN.lernstand) &&
    has('verlauf', USER_COLUMN.verlauf) && has('challenges', 1) && has('tipps', 1)
}

/**
 * Fuehrt `run` direkt aus und prueft den Aufbau des Sheets nur, wenn das
 * scheitert (z. B. fehlt ein Blatt); dann wird einmal wiederholt. Google
 * erlaubt der App nur 60 Leseanfragen je Minute, zusammen fuer alle Nutzer -
 * eine Pruefung vor jedem Abruf kostet zwei davon.
 */
export async function withSchema(store, run) {
  try {
    return await run()
  } catch (err) {
    // Beim Limit von Google (429) wuerde die Pruefung alles nur schlimmer machen.
    if (err instanceof HttpError || err.status === 429 || (await ensureSchema(store)).length === 0) throw err
    return run()
  }
}

/** Startinhalte fuer neu angelegte Blaetter. */
const SEED = new Map([
  [TABS.woerter, JUGENDWOERTER],
  [TABS.nutzer, [['Ich', OWNER_CODE]]],
])

/**
 * Legt fehlende Blaetter an, fuellt sie mit Startinhalten und bringt Blaetter
 * aus aelteren Versionen auf den Stand (Jugendwoerter, gemeinsamer Lernstand,
 * Wochenrunden). Gibt zurueck, was neu angelegt bzw. geaendert wurde.
 */
export async function ensureSchema(store) {
  const existing = await store.tabs()
  const titles = new Set(existing.map((t) => t.title))
  const changed = []

  const missing = Object.values(TABS).filter((t) => !titles.has(t.title))
  if (missing.length > 0) {
    await store.addTabs(missing.map((t) => t.title))
    const writes = missing.map((t) => ({ tab: t.title, row: 1, values: [t.header] }))
    for (const tab of missing) {
      if (SEED.has(tab)) writes.push({ tab: tab.title, row: 2, values: SEED.get(tab) })
    }
    await store.write(writes)
    changed.push(...missing.map((t) => t.title))
  }

  // Schon vorhandene Blaetter: an der Kopfzeile ist zu sehen, von welchem Stand sie sind.
  const present = Object.values(TABS).filter((t) => !missing.includes(t))
  const rows = present.length === 0 ? [] : await store.read(present.map((t) => ({ tab: t.title, range: 'A1:Z1' })))
  const headers = new Map([...missing.map((t) => [t.title, t.header]), ...present.map((t, i) => [t.title, rows[i][0] ?? []])])

  const woerter = TABS.woerter
  if (headers.has(woerter.title) && cell(headers.get(woerter.title), woerter.header.length - 1) !== woerter.header.at(-1)) {
    changed.push(...(await upgradeJugendwoerter(store)))
  }
  changed.push(...(await mergeUserTabs(store, existing, headers)))
  changed.push(...(await upgradeGame(store, headers)))
  await dropEmptyDefaultTab(store, existing)
  return changed
}
