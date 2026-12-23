// Uebernahme aus dem Google Sheet, in dem die App bis Dezember 2026 speicherte.
// Wird nur beim Einrichten der Datenbank gebraucht (setup.ts) und nur gelesen.
import { accessToken } from './google.js'
import { dayFromRow, dedupeProgress, progressFromRow, slangFromRow, str, type Cells } from './rows.js'
import type { ChallengeStatus, FeedbackStatus, ProposalStatus } from '../../src/lib/types.js'
import type { SeedData } from './setup.js'
import { usersFromRows } from './users.js'
import { isRoundId } from './rounds.js'

const SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly'
const VOIDED = ' neu gestartet' // so waren verworfene Zeilen im Sheet markiert

// Blatt -> Ueberschrift, an der der letzte Stand des Aufbaus zu erkennen ist: [Spalte, Titel]
const TABS = {
  Jugendwoerter: [9, 'Aehnlich'],
  Nutzer: [1, 'Zugangscode'],
  Lernstand: [13, 'Nutzer'],
  Verlauf: [4, 'Nutzer'],
  Einstellungen: [1, 'Wert'],
  Challenges: [1, 'Runde'],
  Tipps: [1, 'Runde'],
  Feedback: [11, 'Geaendert'],
  Vorschlaege: [14, 'Wort_ID'],
} satisfies Record<string, [number, string]>
type Tab = keyof typeof TABS
/** Blatt -> Zeilen samt Kopfzeile. */
export type Sheet = Partial<Record<Tab, Cells[]>>

export const sheetConfigured = () => Boolean(process.env.GOOGLE_SHEET_ID && process.env.GOOGLE_SERVICE_ACCOUNT_JSON)

/** Alle Blaetter mit einer Anfrage: { Blatt: Zeilen samt Kopfzeile }. */
export async function readSheet(): Promise<Sheet> {
  const query = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE', dateTimeRenderOption: 'FORMATTED_STRING' })
  for (const tab of Object.keys(TABS)) query.append('ranges', `'${tab}'!A1:Z`)
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${process.env.GOOGLE_SHEET_ID}/values:batchGet?${query}`, {
    headers: { authorization: `Bearer ${await accessToken(SCOPE)}` },
  })
  const json = await res.json().catch(() => ({})) as { error?: { message?: string }; valueRanges: { values?: Cells[] }[] }
  if (!res.ok) throw new Error(`Google Sheet nicht lesbar (${res.status}): ${json.error?.message || res.statusText}`)
  return Object.fromEntries(Object.keys(TABS).map((tab, i) => [tab, json.valueRanges[i].values || []]))
}

const names = (v: unknown) => str(v).split(',').map((n) => n.trim()).filter(Boolean)

/** Bei gleichem Schluessel gilt - wie bisher in der App - die erste Zeile. */
function firstOf<T>(list: T[], key: keyof T) {
  const map = new Map<unknown, T>()
  for (const row of list) if (!map.has(row[key])) map.set(row[key], row)
  return [...map.values()]
}

/** Runden-ID und ob die Zeile zu einer neu gestarteten Runde gehoert. */
function roundOf(value: unknown) {
  const text = str(value)
  const voided = text.endsWith(VOIDED)
  return { round: voided ? text.slice(0, -VOIDED.length) : text, voided }
}

/** Zeilen der Blaetter -> Datensaetze der Tabellen (tables.ts). */
export function fromSheet(sheet: Sheet) {
  const rows = Object.fromEntries((Object.entries(TABS) as [Tab, [number, string]][]).map(([tab, [column, title]]) => {
    const cells = sheet[tab]
    if (!cells || str(cells[0]?.[column]) !== title) {
      throw new Error(`Das Blatt „${tab}“ hat einen aelteren Aufbau (Spalte „${title}“ fehlt). Oeffne einmal die bisherige Version der App, dann stellt sie es um.`)
    }
    return [tab, cells.slice(1)]
  })) as Record<Tab, Cells[]>

  const users = usersFromRows(rows.Nutzer)
  // Zeilen ohne Namen stammen aus der Zeit vor den Mitspielern und gehoeren dem Besitzer.
  const byUser = (tab: Tab, column: number) => {
    const map = new Map<string, Cells[]>()
    for (const row of rows[tab]) {
      const user = str(row[column]) || users[0].name
      map.set(user, [...(map.get(user) ?? []), row])
    }
    return [...map]
  }

  // Die Statuswerte hat die App selbst geschrieben, sie passen zu den Typen.
  return {
    users,
    words: firstOf(rows.Jugendwoerter.map(slangFromRow).filter((w) => w.id && w.term), 'id'),
    progress: byUser('Lernstand', 13).flatMap(([user, list]) => dedupeProgress(list.map(progressFromRow)).map((p) => ({ ...p, user }))),
    days: byUser('Verlauf', 4).flatMap(([user, list]) =>
      firstOf(list.map(dayFromRow).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && Number.isFinite(Date.parse(d.date))), 'date').map((d) => ({ ...d, user }))),
    settings: firstOf(rows.Einstellungen.map((r) => ({ key: str(r[0]), value: String(r[1] ?? '') })).filter((s) => s.key), 'key'),
    challenges: rows.Challenges.map((r) => ({
      id: str(r[0]), ...roundOf(r[1]), player: str(r[2]), wordId: str(r[3]), word: str(r[4]), status: str(r[5]) as ChallengeStatus, started: str(r[6]), done: str(r[7]),
      options: names(r[8]), redraws: Number(r[9]) || 0, chosen: str(r[10]), redrawn: str(r[11]),
    })).filter((c) => c.id && c.player && isRoundId(c.round)),
    // Mehrere Tipps auf dieselbe Challenge: Der letzte gilt (save() behaelt ihn).
    tips: rows.Tipps.map((r) => ({
      challengeId: str(r[0]), ...roundOf(r[1]), player: str(r[2]), wordId: str(r[3]), word: str(r[4]), time: str(r[5]),
    })).filter((t) => t.challengeId && t.player && isRoundId(t.round)),
    feedback: firstOf(rows.Feedback.map((r) => ({
      id: str(r[0]), at: str(r[1]), user: str(r[2]), kind: str(r[3]) === 'Fehler' ? 'bug' as const : 'idea' as const, text: str(r[4]), device: str(r[5]), version: str(r[6]),
      status: (str(r[7]) || 'offen') as FeedbackStatus, reply: str(r[8]), replyAt: str(r[9]), votes: names(r[10]), changedAt: str(r[11]),
    })).filter((f) => f.id), 'id'),
    proposals: firstOf(rows.Vorschlaege.map((r) => ({
      id: str(r[0]), at: str(r[1]), user: str(r[2]), term: str(r[3]), meaning: str(r[4]), note: str(r[5]), ex: str(r[6]), exGloss: str(r[7]),
      topic: str(r[8]), flag: str(r[9]), claude: str(r[10]) === 'ja', status: (str(r[11]) || 'offen') as ProposalStatus, reason: str(r[12]), decidedAt: str(r[13]), wordId: str(r[14]),
    })).filter((p) => p.id), 'id'),
  } satisfies SeedData
}
