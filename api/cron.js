// GET /api/cron - wird stuendlich von aussen aufgerufen (siehe README) und
// verschickt hoechstens einmal pro Tag die Lern-Erinnerung, sobald die
// eingestellte Stunde erreicht ist und es etwas zu lernen gibt. Ausserdem
// erzeugt er fehlende Aussprache-Dateien fuer neue Woerter (api/_lib/tts.js).
import { HttpError, endpoint, sameSecret } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { ensureSchema } from './_lib/schema.js'
import { audioConfigured, syncAudio } from './_lib/tts.js'
import {
  localNow, readSettings, reminderConfig, sendToAll, workload, writeSettings,
} from './_lib/push.js'

function cronAuth(req) {
  const secret = process.env.CRON_SECRET
  if (!secret) throw new HttpError(500, 'not_configured', 'CRON_SECRET ist nicht gesetzt.')
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ') || !sameSecret(header.slice(7), secret)) {
    throw new HttpError(401, 'unauthorized', 'CRON_SECRET fehlt oder ist falsch.')
  }
}

export async function runReminder(store, now = new Date(), { title = 'Checkst du noch alles?' } = {}) {
  const settings = await readSettings(store)
  const config = reminderConfig(settings)
  if (!config.enabled) return { sent: 0, reason: 'disabled' }

  const { date, hour } = localNow(config.tz, now)
  if (config.lastSent === date) return { sent: 0, reason: 'already_sent' }
  if (hour < config.hour) return { sent: 0, reason: 'too_early' }

  const { due, fresh } = await workload(store, date)
  if (due === 0 && fresh === 0) return { sent: 0, reason: 'nothing_to_learn' }

  const text =
    due > 0
      ? `${due} ${due === 1 ? 'Karte ist' : 'Karten sind'} fällig. Fünf Minuten reichen.`
      : 'Neue Wörter warten auf dich.'
  const result = await sendToAll(store, settings, { title, body: text })
  if (result.sent > 0) await writeSettings(store, settings, { erinnerung_zuletzt: date })
  return result
}

export default endpoint(
  {
    async GET() {
      const store = getStore()
      await ensureSchema(store)
      const reminder = await runReminder(store)
      // Danach fehlende Aussprache-Dateien erzeugen; ein Fehler dort darf die Erinnerung nicht stoeren.
      let audio = { skipped: true }
      if (audioConfigured()) audio = await syncAudio(store).catch((err) => ({ error: String(err.message || err) }))
      return { ...reminder, audio }
    },
  },
  { auth: cronAuth },
)
