// /api/push - Push-Nachrichten: Abos der Geraete und Lern-Erinnerung.
//   GET     Stand und oeffentlicher VAPID-Schluessel
//   POST    { device }                  Endpunkt dieses Geraets; die Antwort nennt seine Schalter
//           { subscription, game }      Geraet anmelden, Spiel-Nachrichten an/aus
//           { unsubscribe }             eigenes Geraet abmelden
//           { test }                    Testnachricht an die eigenen Geraete
//           nur Besitzer: { enabled, hour, tz } taegliche Lern-Erinnerung
// Spiel-Nachrichten schaltet jede Person je Geraet; die Lern-Erinnerung haengt
// am Lernstand des Besitzers und geht an seine Geraete.
import { HttpError, body, endpoint, ownerOnly, text } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import {
  cleanSubscription, deviceOf, ownsDevice, readSettings, reminderConfig, sendPush, subscriptionKey, vapid, writeSettings,
} from './_lib/push.js'
import type { Input } from './_lib/http.js'
import type { SendPush, Settings } from './_lib/push.js'
import type { Store } from './_lib/store.js'
import type { PushStatus, SessionUser } from '../src/lib/types.js'

const describe = (settings: Settings, me: SessionUser, endpointUrl?: unknown): PushStatus => {
  const { enabled, hour, tz } = reminderConfig(settings)
  const device = endpointUrl ? deviceOf(settings, endpointUrl) : null
  return {
    available: Boolean(vapid()),
    publicKey: vapid()?.publicKey || null,
    ...(me.owner ? { enabled, hour, tz } : {}),
    // Bekommt dieses Geraet Spiel-Nachrichten?
    game: Boolean(device && ownsDevice(device, me) && device.game),
  }
}

export async function pushAction(store: Store, me: SessionUser, b: Input, send: SendPush = sendPush): Promise<PushStatus> {
  if (['enabled', 'hour', 'tz'].some((key) => b[key] != null)) ownerOnly({ user: me })
  const settings = await readSettings(store)
  const values: Record<string, string | number> = {}

  if (typeof b.enabled === 'boolean') values.erinnerung_aktiv = b.enabled ? 'ja' : 'nein'
  if (b.hour != null) {
    const hour = Number(b.hour)
    if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
      throw new HttpError(400, 'bad_request', 'hour muss zwischen 0 und 23 liegen.')
    }
    values.erinnerung_stunde = hour
  }
  if (b.tz) values.zeitzone = text(b.tz, 60)

  let current = b.device
  if (b.subscription) {
    const subscription = cleanSubscription(b.subscription)
    if (!subscription) throw new HttpError(400, 'bad_request', 'Ungueltiges Push-Abo.')
    current = subscription.endpoint
    const known = deviceOf(settings, current)
    // Ohne Angabe bleibt der Schalter; meldet sich auf dem Geraet jemand Neues an, beginnt er bei aus.
    const game = typeof b.game === 'boolean' ? b.game : Boolean(known && ownsDevice(known, me) && known.game)
    values[subscriptionKey(subscription.endpoint)] = JSON.stringify({ ...subscription, user: me.name, owner: Boolean(me.owner), game })
  }
  if (typeof b.unsubscribe === 'string') {
    const known = deviceOf(settings, b.unsubscribe)
    if (known && ownsDevice(known, me)) values[known.key] = ''
  }

  let after = settings
  if (Object.keys(values).length) {
    await writeSettings(store, values)
    after = await readSettings(store)
  }
  const result = describe(after, me, current)
  if (!b.test) return result
  const message = { title: 'Checkst du?', body: 'Testnachricht – Push funktioniert auf diesem Gerät.', tag: 'test' }
  return { ...result, test: await send(store, after, message, (device) => ownsDevice(device, me)) }
}

export default endpoint({
  GET: async (req) => describe(await readSettings(getStore()), req.user),
  POST: (req) => pushAction(getStore(), req.user, body(req)),
})
