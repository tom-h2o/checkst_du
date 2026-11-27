// /api/push - Erinnerungs-Einstellungen und Push-Abos der Geraete.
//   GET     aktueller Stand und oeffentlicher VAPID-Schluessel
//   POST    Einstellungen speichern, Geraet an-/abmelden, Testnachricht senden
import { HttpError, body, endpoint, ownerOnly, text } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { ensureSchema } from './_lib/schema.js'
import {
  readSettings, reminderConfig, sendToAll, subscriptionKey, vapid, writeSettings,
} from './_lib/push.js'

const describe = (settings) => {
  const { enabled, hour, tz } = reminderConfig(settings)
  return { available: Boolean(vapid()), publicKey: vapid()?.publicKey || null, enabled, hour, tz }
}

export default endpoint({
  async GET(req) {
    // Die Erinnerung richtet sich nach dem Lernstand des Besitzers.
    ownerOnly(req)
    const store = getStore()
    await ensureSchema(store)
    return describe(await readSettings(store))
  },

  async POST(req) {
    ownerOnly(req)
    const b = body(req)
    const store = getStore()
    await ensureSchema(store)
    const settings = await readSettings(store)
    const values = {}

    if (typeof b.enabled === 'boolean') values.erinnerung_aktiv = b.enabled ? 'ja' : 'nein'
    if (b.hour != null) {
      const hour = Number(b.hour)
      if (!Number.isInteger(hour) || hour < 0 || hour > 23) {
        throw new HttpError(400, 'bad_request', 'hour muss zwischen 0 und 23 liegen.')
      }
      values.erinnerung_stunde = hour
    }
    if (b.tz) values.zeitzone = text(b.tz, 60)

    if (b.subscription) {
      const endpointUrl = b.subscription.endpoint
      if (typeof endpointUrl !== 'string' || !endpointUrl.startsWith('https://') || !b.subscription.keys) {
        throw new HttpError(400, 'bad_request', 'Ungueltiges Push-Abo.')
      }
      values[subscriptionKey(endpointUrl)] = JSON.stringify(b.subscription)
    }
    if (typeof b.unsubscribe === 'string') values[subscriptionKey(b.unsubscribe)] = ''

    if (Object.keys(values).length) await writeSettings(store, settings, values)
    const current = await readSettings(store)

    if (b.test) {
      const result = await sendToAll(store, current, {
        title: 'Checkst du?',
        body: 'Testnachricht – die Erinnerung funktioniert.',
      })
      return { ...describe(current), test: result }
    }
    return describe(current)
  },
})
