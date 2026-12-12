// Nutzer der App "Checkst du?": das Blatt "Nutzer" im Sheet nennt Name und
// Zugangscode. Wer sich mit dem App-Passwort anmeldet, ist der Besitzer; sein
// Name steht in der Zeile mit dem Platzhalter OWNER_CODE (siehe isOwnerCode).
import { randomInt } from 'node:crypto'
import { HttpError } from './http.js'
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

/** Nach einer Aenderung am Blatt "Nutzer" sofort neu lesen. */
export const forgetUsers = () => {
  cache = null
}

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

// --- Zugangscodes und Verwaltung durch den Besitzer ---

/**
 * Woerter fuer Zugangscodes: kurz, ohne Umlaute, leicht zu tippen. Ein Code
 * besteht aus zwei Woertern und einer dreistelligen Zahl, z. B.
 * "fuchs-melone-427" - gut lesbar und mit rund 9 Mio. Moeglichkeiten nicht
 * zu erraten (dazu bremst die Anmeldung Fehlversuche, siehe http.js).
 */
const WORDS = [
  'apfel', 'birne', 'kiwi', 'mango', 'melone', 'zitrone', 'banane', 'kirsche', 'pflaume', 'traube',
  'fuchs', 'dachs', 'otter', 'biber', 'igel', 'hase', 'eule', 'adler', 'falke', 'rabe',
  'panda', 'koala', 'tiger', 'zebra', 'lama', 'robbe', 'wal', 'delfin', 'krake', 'qualle',
  'anker', 'boje', 'segel', 'insel', 'strand', 'welle', 'wolke', 'regen', 'blitz', 'donner',
  'sonne', 'mond', 'stern', 'komet', 'rakete', 'planet', 'nebel', 'gipfel', 'tal', 'fluss',
  'wald', 'tanne', 'eiche', 'birke', 'moos', 'farn', 'tulpe', 'rose', 'nelke', 'lilie',
  'kakao', 'kaffee', 'brezel', 'waffel', 'kuchen', 'keks', 'nudel', 'pizza', 'suppe', 'salat',
  'gitarre', 'trommel', 'geige', 'harfe', 'flöte', 'klavier', 'banjo', 'tuba', 'oboe', 'cello',
  'kiesel', 'kristall', 'perle', 'opal', 'jade', 'bernstein', 'feder', 'pinsel', 'kreide', 'tinte',
  'laterne', 'kerze', 'funke', 'flamme', 'kompass', 'karte', 'brücke', 'turm', 'mühle', 'hafen',
].map((w) => w.replace('ö', 'oe').replace('ü', 'ue'))

/** Neuer Zugangscode, z. B. "fuchs-melone-427"; nie einer, den es schon gibt. */
export function newCode(taken = new Set(), random = randomInt) {
  for (;;) {
    const a = WORDS[random(WORDS.length)]
    let b = WORDS[random(WORDS.length)]
    while (b === a) b = WORDS[random(WORDS.length)]
    const code = `${a}-${b}-${100 + random(900)}`
    if (!taken.has(code)) return code
  }
}

/** Rohzeilen des Blatts "Nutzer" mit Zeilennummer; leere Zeilen fallen weg. */
async function readRows(store) {
  const [rows] = await store.read([{ tab: TABS.nutzer.title, range: 'A2:B' }])
  return rows
    .map((r, i) => ({ row: i + 2, name: cleanName(r[0]), code: String(r[1] ?? '').trim() }))
    .filter((r) => r.name || r.code)
}

/**
 * Mitspieler fuer die Verwaltung in der App (nur Besitzer): Name, Code und ob
 * die Zeile gueltig ist. Der Besitzer meldet sich mit dem App-Passwort an und
 * hat keinen eigenen Code.
 */
export async function listUsers(store) {
  const users = usersFromRows((await readRows(store)).map((r) => [r.name, r.code]))
  return users.map((u) => ({ name: u.name, owner: u.owner, code: u.owner ? '' : u.code }))
}

const notFound = () => new HttpError(404, 'not_found', 'Diese Person gibt es im Blatt „Nutzer“ nicht.')

async function findRow(store, name) {
  const rows = await readRows(store)
  const key = cleanName(name).toLowerCase()
  const hit = rows.find((r) => r.name.toLowerCase() === key)
  return { rows, hit }
}

/** Neue Person mit frischem Code anlegen. */
export async function addUser(store, name) {
  const clean = cleanName(name)
  if (!clean) throw new HttpError(400, 'bad_request', 'Bitte einen Namen eingeben.')
  const { rows, hit } = await findRow(store, clean)
  if (hit) throw new HttpError(409, 'name_taken', `„${hit.name}“ gibt es schon. Nimm einen anderen Namen, z. B. mit Nachnamen-Initial.`)
  const code = newCode(new Set(rows.map((r) => r.code)))
  await store.append(TABS.nutzer.title, [[clean, code]])
  forgetUsers()
  return { name: clean, code }
}

/** Neuen Code fuer eine Person erzeugen; der alte gilt sofort nicht mehr. */
export async function resetCode(store, name) {
  const { rows, hit } = await findRow(store, name)
  if (!hit) throw notFound()
  if (isOwnerCode(hit.code)) throw new HttpError(400, 'owner', 'Du meldest dich mit dem App-Passwort an – das änderst du in Vercel.')
  const code = newCode(new Set(rows.map((r) => r.code)))
  await store.write([{ tab: TABS.nutzer.title, row: hit.row, values: [[hit.name, code]] }])
  forgetUsers()
  return { name: hit.name, code }
}

/** Person entfernen: Sie kann sich nicht mehr anmelden; Lernstand und Punkte bleiben im Sheet. */
export async function removeUser(store, name) {
  const { hit } = await findRow(store, name)
  if (!hit) throw notFound()
  if (isOwnerCode(hit.code)) throw new HttpError(400, 'owner', 'Dich selbst kannst du nicht entfernen.')
  await store.clear([{ tab: TABS.nutzer.title, range: `A${hit.row}:B${hit.row}` }])
  forgetUsers()
}
