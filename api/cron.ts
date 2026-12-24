// GET /api/cron - Ersatzweg fuer api/tick.ts: laesst sich von aussen aufrufen
// (siehe README), falls der Zeitplan von Vercel ausfaellt. Beide erledigen
// dieselbe Arbeit (runJobs); doppelte Aufrufe schaden nicht. runReminder
// verschickt hoechstens einmal pro Tag die Lern-Erinnerung, sobald die
// eingestellte Stunde erreicht ist und es etwas zu lernen gibt. Ausserdem
// erzeugt er fehlende Aussprache-Dateien fuer neue Woerter (api/_lib/tts.ts).
import type { PushResult } from '../src/lib/types.js'
import { HttpError, endpoint, messageOf, sameSecret, type ApiRequest } from './_lib/http.js'
import { getStore, type Store } from './_lib/store.js'
import { announceRounds } from './_lib/announce.js'
import { evaluate, loadGame } from './_lib/game.js'
import { audioConfigured, syncAudio } from './_lib/tts.js'
import {
  localNow, readSettings, reminderConfig, sendToOwner, workload, writeSettings,
} from './_lib/push.js'

function cronAuth(req: ApiRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) throw new HttpError(500, 'not_configured', 'CRON_SECRET ist nicht gesetzt.')
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ') || !sameSecret(header.slice(7), secret)) {
    throw new HttpError(401, 'unauthorized', 'CRON_SECRET fehlt oder ist falsch.')
  }
}

export async function runReminder(store: Store, now = new Date(), { title = 'Checkst du noch alles?' } = {}): Promise<PushResult> {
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
  const result = await sendToOwner(store, settings, { title, body: text, tag: 'lernen' })
  if (result.sent > 0) await writeSettings(store, { erinnerung_zuletzt: date })
  return result
}

const failed = (err: unknown) => {
  console.error(err)
  return { error: messageOf(err) }
}

/**
 * Alles, was regelmaessig ansteht. Die Teile sind unabhaengig: Scheitert
 * einer, laufen die anderen trotzdem.
 */
export async function runJobs(store: Store, { now = new Date(), audio = true } = {}) {
  const game = await loadGame(store).then((state) => announceRounds(store, evaluate(state, now))).catch(failed)
  const reminder = await runReminder(store, now).catch(failed)
  const sound = audio && audioConfigured() ? await syncAudio(store).catch(failed) : { skipped: true }
  return { ...reminder, game, audio: sound }
}

export default endpoint(
  {
    async GET() {
      return runJobs(getStore())
    },
  },
  { auth: cronAuth },
)
