// Aufbau des Google Sheets: Wortliste, Nutzer, Lernstand je Nutzer und die
// Blaetter des Meeting-Spiels.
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
  // Lernstand je Karte und Richtung (W-B, B-W). Die Spalten hinter
  // Fehlerzaehler braucht die App fuer Modus und Statistik.
  lernstand: {
    title: 'Lernstand',
    header: [
      'Karten_ID', 'Richtung', 'Intervall', 'Easiness_Faktor', 'Wiederholungen',
      'Naechste_Faelligkeit', 'Letzte_Antwort', 'Fehlerzaehler',
      'Modus', 'Abfragen_gesamt', 'Richtig_gesamt', 'Aktualisiert', 'Wort',
    ],
  },
  verlauf: { title: 'Verlauf', header: ['Datum', 'Abfragen', 'Richtig', 'Neue_Karten'] },
  // Erinnerung, Push-Abos und Wortpool des Meeting-Spiels
  einstellungen: { title: 'Einstellungen', header: ['Schluessel', 'Wert'] },
  // Wer die App benutzen darf. Die Zeile mit dem Code OWNER_CODE steht fuer
  // die Person, die sich mit dem App-Passwort anmeldet.
  nutzer: { title: 'Nutzer', header: ['Name', 'Zugangscode'] },
  // Meeting-Spiel: wer welches Wort unterbringen will. Optionen sind die
  // gezogenen Wort-IDs (mit Komma getrennt), Neu_gezogen zaehlt das Neuziehen.
  challenges: {
    title: 'Challenges',
    header: ['ID', 'Nutzer', 'Wort_ID', 'Wort', 'Status', 'Gestartet', 'Erledigt', 'Optionen', 'Neu_gezogen'],
  },
  // ... und wer bei wem welches Wort erkannt haben will.
  tipps: { title: 'Tipps', header: ['Challenge_ID', 'Nutzer', 'Wort_ID', 'Wort', 'Zeit'] },
}

/** Platzhalter im Blatt "Nutzer" fuer den Zugang mit dem App-Passwort. */
export const OWNER_CODE = 'APP-PASSWORT'

/**
 * Die Blaetter eines Nutzers: Lernstand und Verlauf hat jeder fuer sich, alles
 * andere ist gemeinsam. Der Besitzer behaelt die Blaetter ohne Namenszusatz.
 * @param {{ name: string, owner: boolean } | null | undefined} user
 */
export function userTabs(tabs, user) {
  if (!user || user.owner || !user.name) return tabs
  return {
    ...tabs,
    lernstand: { ...tabs.lernstand, title: `${tabs.lernstand.title} ${user.name}` },
    verlauf: { ...tabs.verlauf, title: `${tabs.verlauf.title} ${user.name}` },
  }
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
  if (String(rows[0]?.[column - 1] ?? '').trim() === tab.header[column - 1]) return []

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

const lastCol = (tab) => String.fromCharCode(64 + tab.header.length)

/** Bereich aller Datenzeilen eines Blatts, z. B. "A2:I". */
export const dataRange = (tab) => `A2:${lastCol(tab)}`

/** Startinhalte fuer neu angelegte Blaetter. */
const SEED = new Map([
  [TABS.woerter, JUGENDWOERTER],
  [TABS.nutzer, [['Ich', OWNER_CODE]]],
])

/**
 * Legt fehlende Blaetter an und fuellt sie mit Startinhalten; ein Blatt
 * "Jugendwoerter" aus der ersten Version wird auf den Stand gebracht.
 * Mit einem Nutzer werden auch dessen eigene Blaetter (Lernstand, Verlauf) angelegt.
 * Gibt die Titel der neu angelegten bzw. geaenderten Blaetter zurueck.
 */
export async function ensureSchema(store, user = null) {
  const titles = new Set((await store.tabs()).map((t) => t.title))
  const changed = []

  const mine = userTabs(TABS, user)
  const missing = [...Object.values(TABS), mine.lernstand, mine.verlauf].filter(
    (t, i, all) => !titles.has(t.title) && all.findIndex((x) => x.title === t.title) === i,
  )
  // Ein schon vorhandenes Blatt aus einer aelteren Version auf den Stand bringen.
  if (!missing.includes(TABS.woerter)) changed.push(...(await upgradeJugendwoerter(store)))
  if (missing.length === 0) return changed

  await store.addTabs(missing.map((t) => t.title))
  const writes = missing.map((t) => ({ tab: t.title, row: 1, values: [t.header] }))
  for (const tab of missing) {
    if (SEED.has(tab)) writes.push({ tab: tab.title, row: 2, values: SEED.get(tab) })
  }
  await store.write(writes)
  changed.push(...missing.map((t) => t.title))
  return changed
}
