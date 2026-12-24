// Erinnerungen per Web-Push. Abos und Einstellungen liegen in der Tabelle
// "settings" (Schluessel/Wert).
import { createHash } from 'node:crypto'
import { sendNotification, type WebPushError } from 'web-push'
import { ownerFirst } from './users.js'
import type { PushResult, SessionUser } from '../../src/lib/types.js'
import type { Store } from './store.js'
import type { Setting } from './tables.js'

/** Einstellungen als Map: Schluessel -> { value }. */
export type Settings = Map<string, { value: string }>

export interface Subscription {
  endpoint: string
  keys: { p256dh: string; auth: string }
}
/** Ein angemeldetes Geraet mit Besitzer und Schaltern. */
export interface Device {
  key: string
  user: string
  owner: boolean
  game: boolean
  subscription: Subscription
}
export interface PushMessage {
  title: string
  body: string
  tag?: string
  open?: string
  ttl?: number
}
/** Sendet an den Besitzer; in Tests ersetzbar. */
export type SendToOwner = (store: Store, settings: Settings, message: PushMessage) => Promise<unknown>
export type SendPush = (store: Store, settings: Settings, message: PushMessage, wanted: (device: Device) => boolean) => Promise<PushResult>

const SUB_PREFIX = 'push_abo_'

export function vapid() {
  const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null
}

/** Datensaetze der Tabelle "settings" als Map: Schluessel -> { value }. */
export const settingsMap = (list: Setting[]): Settings => new Map(list.map(({ key, value }) => [key, { value }]))

/** Liest alle Einstellungen. */
export const readSettings = async (store: Store) => settingsMap((await store.load('settings')).settings)

export const writeSettings = (store: Store, values: Record<string, string | number>) =>
  store.save('settings', Object.entries(values).map(([key, value]) => ({ key, value: String(value) })))

export const subscriptionKey = (endpoint: string) =>
  SUB_PREFIX + createHash('sha256').update(endpoint).digest('hex').slice(0, 12)

export function reminderConfig(settings: Settings) {
  const hour = Number(settings.get('erinnerung_stunde')?.value)
  return {
    enabled: settings.get('erinnerung_aktiv')?.value === 'ja',
    hour: Number.isInteger(hour) && hour >= 0 && hour <= 23 ? hour : 19,
    tz: settings.get('zeitzone')?.value || 'Europe/Berlin',
    lastSent: settings.get('erinnerung_zuletzt')?.value || '',
  }
}

/**
 * Push-Dienste der Browser (Chrome/Android, Apple, Firefox, Edge). Der Server
 * schickt Anfragen an die Adresse aus dem Abo - andere nimmt er nicht an.
 */
const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/

/** Prueft ein Abo aus einer Anfrage und behaelt nur, was zum Senden noetig ist; sonst null. */
export function cleanSubscription(input: unknown): Subscription | null {
  const { endpoint, keys } = (input ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  if (typeof endpoint !== 'string' || endpoint.length > 1000 || !URL.canParse(endpoint)) return null
  const url = new URL(endpoint)
  if (url.protocol !== 'https:' || url.port || !PUSH_HOSTS.test(url.hostname)) return null
  const { p256dh, auth } = keys ?? {}
  const valid = (k: unknown): k is string => typeof k === 'string' && k.length > 0 && k.length <= 200
  if (!valid(p256dh) || !valid(auth)) return null
  return { endpoint, keys: { p256dh, auth } }
}

/** Das gespeicherte Abo eines Geraets mit Besitzer und Schaltern, oder null. */
export const deviceOf = (settings: Settings, endpoint: unknown) => subscriptions(settings).find((s) => s.key === subscriptionKey(String(endpoint ?? ''))) ?? null

/** Gehoert das Abo dieser Person? */
export const ownsDevice = (device: Device, me: SessionUser) => (device.owner ? me.owner : device.user === me.name)

function subscriptions(settings: Settings) {
  const list: Device[] = []
  for (const [key, { value }] of settings) {
    if (!key.startsWith(SUB_PREFIX) || !value) continue
    try {
      // Aeltere Eintraege nennen niemanden: Damals gab es Push nur fuer den Besitzer.
      const { user = '', owner = !user, game = true, ...subscription } = JSON.parse(value)
      list.push({ key, user, owner, game, subscription })
    } catch {
      // unlesbarer Eintrag - ignorieren
    }
  }
  return list
}

/** Datum (YYYY-MM-DD) und Stunde (0-23) in der angegebenen Zeitzone. */
export function localNow(tz: string, now = new Date()) {
  let zone = tz
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: zone })
  } catch {
    zone = 'Europe/Berlin'
  }
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(now)
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }).format(now))
  return { date, hour }
}

/** Lern-Erinnerung, Feedback und Wortvorschlaege gehen nur an die Geraete des Besitzers. */
export const sendToOwner = (store: Store, settings: Settings, message: PushMessage) => sendPush(store, settings, message, (device) => device.owner)

/** Sendet an die ausgewaehlten Geraete; abgelaufene Abos werden entfernt. */
export async function sendPush(store: Store, settings: Settings, message: PushMessage, wanted: (device: Device) => boolean): Promise<PushResult> {
  const keys = vapid()
  if (!keys) return { sent: 0, failed: 0, reason: 'vapid_missing' }
  const subs = subscriptions(settings).filter(wanted)
  let sent = 0
  let failed = 0
  const expired: Record<string, string> = {}
  await Promise.all(
    subs.map(async ({ key, subscription }) => {
      try {
        await sendNotification(subscription, JSON.stringify(message), { vapidDetails: keys, TTL: message.ttl ?? 6 * 3600, timeout: 5000 })
        sent++
      } catch (e) {
        const err = e as Partial<WebPushError>
        failed++
        if (err.statusCode === 404 || err.statusCode === 410) expired[key] = ''
        else console.error('Push fehlgeschlagen:', err.statusCode, err.body || err.message)
      }
    }),
  )
  if (Object.keys(expired).length) await writeSettings(store, expired)
  return { sent, failed }
}

/** Zaehlt faellige Karten und noch nie abgefragte Vokabelkarten des Besitzers. */
export async function workload(store: Store, today: string) {
  const { words, users, progress } = await store.load('words', 'users', 'progress')
  const owner = ownerFirst(users)[0]
  const cards = progress.filter((p) => p.user === owner.name)
  const due = cards.filter((p) => p.due && p.due <= today).length
  return { due, fresh: Math.max(0, words.length * 2 - cards.length) }
}
