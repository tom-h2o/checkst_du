// Nutzer der App "Checkst du?": das Blatt "Nutzer" im Sheet nennt Name und
// Zugangscode. Wer sich mit dem App-Passwort anmeldet, ist der Besitzer; sein
// Name steht in der Zeile mit dem Platzhalter OWNER_CODE (siehe isOwnerCode).
import { TABS } from './schema.js'
import { getStore, isMock } from './store.js'

const CACHE_MS = 30_000
const MIN_CODE = 6

/**
 * Platzhalter fuer den Besitzer. Neben OWNER_CODE ("APP-PASSWORT") gilt auch der Name der
 * Vercel-Variable (APP_PASSWORD) und jede Mischform aus Binde-/Unterstrich
 * und -WORT/-WORD - die beiden Schreibweisen sind leicht zu verwechseln.
 */
export const isOwnerCode = (code) => /^APP[-_ ]?PASSWOR[TD]$/i.test(String(code ?? '').trim())

/** Namen landen in Blatt-Titeln: Zeichen, die Sheets dort nicht erlaubt, fallen weg. */
export const cleanName = (value) =>
  String(value ?? '').replace(/[[\]*?:/\\']/g, '').replace(/\s+/g, ' ').trim().slice(0, 24)

/**
 * @param {unknown[][]} rows  Zeilen des Blatts "Nutzer" ohne Kopfzeile
 * @returns {Array<{ name: string, code: string, owner: boolean }>} Besitzer zuerst
 */
export function usersFromRows(rows) {
  const users = []
  const names = new Set()
  const codes = new Set()
  let owner = null
  for (const row of rows) {
    const name = cleanName(row[0])
    const code = String(row[1] ?? '').trim()
    const key = name.toLowerCase()
    if (!name || names.has(key)) continue
    if (isOwnerCode(code)) {
      if (owner) continue
      owner = { name, code: '', owner: true }
      names.add(key)
      continue
    }
    // Zu kurze oder doppelte Codes gelten nicht - sonst waere unklar, wer sich anmeldet.
    if (code.length < MIN_CODE || codes.has(code)) continue
    names.add(key)
    codes.add(code)
    users.push({ name, code, owner: false })
  }
  return [owner ?? { name: names.has('ich') ? 'Besitzer' : 'Ich', code: '', owner: true }, ...users]
}

let cache = null

/** Alle Nutzer; ohne Blatt "Nutzer" (erster Start) nur der Besitzer. */
export async function readUsers(store = getStore()) {
  if (cache && !isMock() && Date.now() - cache.at < CACHE_MS) return cache.users
  let rows = []
  try {
    ;[rows] = await store.read([{ tab: TABS.nutzer.title, range: 'A2:B' }])
  } catch {
    // Das Blatt entsteht beim ersten Laden der Daten.
  }
  const users = usersFromRows(rows)
  cache = { at: Date.now(), users }
  return users
}

/** Fuer die Antwort an die App: nie den Code. */
export const publicUser = (user) => ({ name: user.name, owner: user.owner })
