// Gemeinsamer Rahmen fuer alle Endpunkte: Methode pruefen, App-Passwort
// pruefen, Fehler einheitlich als JSON zurueckgeben.
import { createHash, timingSafeEqual } from 'node:crypto'
import type { IncomingHttpHeaders } from 'node:http'
import pg from 'pg'
import { ConfigError, isMock } from './db.js'
import { publicUser, readUsers } from './users.js'
import type { SessionUser } from '../../src/lib/types.js'

/** Was die Endpunkte von einer Anfrage brauchen; Vercel und der Dev-Server liefern mehr. */
export interface ApiRequest {
  method?: string
  headers: IncomingHttpHeaders
  body?: unknown
  socket?: { remoteAddress?: string }
  user?: SessionUser | null
}
/** Anfrage nach der Anmeldung. */
export interface UserRequest extends ApiRequest {
  user: SessionUser
}
export interface ApiResponse {
  setHeader(name: string, value: string): unknown
  status(code: number): ApiResponse
  json(data: unknown): unknown
}
/** Inhalt einer Anfrage: Von aussen kann alles kommen, jedes Feld wird geprueft. */
export type Input = Record<string, unknown>
type Methods<R> = Record<string, (req: R, res: ApiResponse) => unknown>

/** Text eines Fehlers, egal was geworfen wurde. */
export const messageOf = (err: unknown) => String((err as Error | null)?.message || err)

export class HttpError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

const digest = (value: unknown) => createHash('sha256').update(String(value)).digest()

export const sameSecret = (a: unknown, b: unknown) => timingSafeEqual(digest(a), digest(b))

// Bremse fuer falsche Zugangscodes: Nach MAX_FAILS Fehlversuchen innerhalb
// von FAIL_WINDOW muss diese Adresse BLOCK_MS warten. Gilt je Server-Instanz -
// zusammen mit den langen Zufallscodes reicht das gegen Durchprobieren.
const MAX_FAILS = 10
const FAIL_WINDOW = 10 * 60_000
const BLOCK_MS = 60_000
const FAIL_DELAY = 400
const failures = new Map<string, { first: number; count: number; blockedUntil: number }>()

const clientOf = (req: ApiRequest) => String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unbekannt').split(',')[0].trim()

/** Wartet, wenn eine Adresse gerade gesperrt ist; sonst nichts. */
export function checkThrottle(req: ApiRequest, now = Date.now()) {
  const entry = failures.get(clientOf(req))
  if (entry && entry.blockedUntil > now) {
    const seconds = Math.ceil((entry.blockedUntil - now) / 1000)
    throw new HttpError(429, 'too_many_attempts', `Zu viele falsche Versuche. Bitte warte ${seconds} Sekunden.`)
  }
}

/** Merkt sich einen Fehlversuch; ab MAX_FAILS wird die Adresse kurz gesperrt. */
export function noteFailure(req: ApiRequest, now = Date.now()) {
  const key = clientOf(req)
  const entry = failures.get(key)
  const fresh = !entry || now - entry.first > FAIL_WINDOW
  const next = fresh ? { first: now, count: 1, blockedUntil: 0 } : { ...entry, count: entry.count + 1 }
  if (next.count >= MAX_FAILS) Object.assign(next, { first: now, count: 0, blockedUntil: now + BLOCK_MS })
  failures.set(key, next)
  if (failures.size > 1000) failures.delete(failures.keys().next().value!)
}

export const resetThrottle = () => failures.clear()

const bearer = (req: ApiRequest) => {
  const header = req.headers.authorization || ''
  return header.startsWith('Bearer ') ? header.slice(7) : ''
}

/**
 * Prueft die Anmeldung und nennt den Nutzer. Das App-Passwort gehoert dem
 * Besitzer; daneben gilt jeder Zugangscode aus der Tabelle "users".
 */
async function authenticate(req: ApiRequest): Promise<SessionUser> {
  const expected = process.env.APP_PASSWORD
  const given = bearer(req)
  // Ohne Passwort laeuft nur der lokale Testmodus - nie mit echten Daten.
  if (!expected && !isMock()) throw new HttpError(500, 'not_configured', 'APP_PASSWORD ist auf dem Server nicht gesetzt.')

  checkThrottle(req)
  const isOwner = expected ? Boolean(given) && sameSecret(given, expected) : !given
  const users = await readUsers()
  if (isOwner) return publicUser(users[0])
  const hit = given && users.find((u) => !u.owner && sameSecret(given, u.code))
  if (hit) return publicUser(hit)
  // Nur echte Fehlversuche zaehlen, nicht das Oeffnen der App ohne Code.
  if (given) {
    noteFailure(req)
    await new Promise((done) => setTimeout(done, FAIL_DELAY))
  }
  throw new HttpError(401, 'unauthorized', 'Zugangscode fehlt oder ist falsch.')
}

/**
 * `methods`: Handler je HTTP-Methode; `auth`: eigene Pruefung statt Anmeldung.
 * Der angemeldete Nutzer steht den Handlern als req.user zur Verfuegung.
 */
export function endpoint(methods: Methods<UserRequest>): (req: ApiRequest, res: ApiResponse) => Promise<void>
export function endpoint(methods: Methods<ApiRequest>, options: { auth: (req: ApiRequest) => void }): (req: ApiRequest, res: ApiResponse) => Promise<void>
export function endpoint(methods: Methods<UserRequest>, { auth = authenticate }: { auth?: (req: ApiRequest) => Promise<SessionUser> | void } = {}) {
  return async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store')
    try {
      const run = methods[req.method ?? '']
      if (!run) throw new HttpError(405, 'method_not_allowed', `${req.method} wird nicht unterstuetzt.`)
      req.user = (await auth(req)) ?? null
      const result = await run(req as UserRequest, res)
      res.status(200).json(result ?? { ok: true })
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ error: err.code, message: err.message })
      } else if (err instanceof ConfigError) {
        res.status(500).json({ error: 'not_configured', message: err.message })
      } else {
        console.error(err)
        // Meldungen der Datenbank nennen Server und Tabellen - die gehoeren nur ins Protokoll.
        const { message = '', syscall } = (err ?? {}) as NodeJS.ErrnoException
        const database = err instanceof pg.DatabaseError || Boolean(syscall) || /connection|timeout/i.test(message)
        if (database) res.status(503).json({ error: 'database', message: 'Die Datenbank ist gerade nicht erreichbar. Versuch es gleich noch einmal.' })
        else res.status(502).json({ error: 'upstream', message: message || 'Unbekannter Fehler' })
      }
    }
  }
}

/** JSON-Body als Objekt; Vercel parst ihn bereits, lokal ggf. ein String. */
export function body(req: ApiRequest): Input {
  const raw = req.body
  if (raw && typeof raw === 'object') return raw as Input
  if (typeof raw === 'string' && raw) {
    try {
      return JSON.parse(raw)
    } catch {
      throw new HttpError(400, 'bad_request', 'Body ist kein gueltiges JSON.')
    }
  }
  return {}
}

export const text = (value: unknown, max = 300) => String(value ?? '').slice(0, max)

/** Nur fuer den Besitzer (z. B. Erinnerungen, die an seinem Lernstand haengen). */
export function ownerOnly(req: { user?: SessionUser | null }) {
  if (!req.user?.owner) throw new HttpError(403, 'owner_only', 'Das kann nur der Besitzer der App.')
}
