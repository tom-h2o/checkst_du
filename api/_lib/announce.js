// Push-Nachrichten des Meeting-Spiels: "Jemand hat untergebracht" (jetzt noch
// tippen) und "Runde aufgeloest". Geprueft wird nach jedem Zug, bei jedem Abruf
// des Spielstands und regelmaessig ueber api/tick.js - gemeldet wird trotzdem
// nur einmal: Was raus ist, steht in den Einstellungen.
import { readSettings, sendPush, vapid, writeSettings } from './push.js'
import { TZ } from './rounds.js'

const KEY = 'spiel_gemeldet'
const KEEP = 20
/** Aeltere Ereignisse meldet niemand mehr (z. B. nach einem Ausfall). */
const FRESH_MS = 6 * 3_600_000
const LIMIT_MS = 4000

const clock = (time) => new Date(time).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: TZ })

/** Welche Ereignisse der Runden eine Nachricht wert sind. Nennt nie ein Wort. */
export function roundEvents(ev) {
  const now = ev.now.getTime()
  const events = []
  for (const round of ev.rounds.values()) {
    if (round.parts.length === 0) continue
    const trial = round.trial ? 'Proberunde: ' : ''
    if (round.closedAt != null) {
      if (now - round.closedAt > FRESH_MS) continue
      events.push({
        id: `${round.id}|auf|${round.closedAt}`,
        message: { title: `${trial}Runde aufgelöst`, body: 'Wer hat was gesagt, und wer hat es gemerkt? Schau dir die Auflösung an.' },
      })
    } else if (round.firstSaid != null && now - round.firstSaid <= FRESH_MS) {
      events.push({
        id: `${round.id}|gesagt|${round.firstSaid}`,
        except: round.firstBy,
        message: {
          title: `${trial}${round.firstBy} hat ein Wort untergebracht`,
          body: round.countdown ? `Welches war es? Tippen kannst du bis ${clock(round.deadline)} Uhr.` : 'Welches war es? Gib jetzt deinen Tipp ab.',
          // Nach dem Schluss der Runde soll die Nachricht nicht mehr ankommen.
          ttl: Math.max(60, Math.round((round.deadline - now) / 1000)),
        },
      })
    }
  }
  return events
}

const readSent = (settings) => {
  try {
    const list = JSON.parse(settings.get(KEY)?.value || '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

/**
 * Meldet neue Ereignisse an alle Mitspieler, die Spiel-Nachrichten
 * eingeschaltet haben - ausser an `me`, die Person mit der App in der Hand.
 * Scheitert nie: Ein Zug darf nicht an einer Nachricht haengen bleiben.
 */
export async function announceRounds(store, ev, me = null, { send = sendPush, enabled = Boolean(vapid()), limit = LIMIT_MS } = {}) {
  if (!enabled) return { announced: 0 }
  let timer
  try {
    const newIn = (settings) => {
      const sent = readSent(settings)
      return { sent, fresh: roundEvents(ev).filter((e) => !sent.includes(e.id)) }
    }
    if (newIn(ev.settings).fresh.length === 0) return { announced: 0 }
    // Erst vermerken, dann senden: lieber eine Nachricht zu wenig als zwei. Bemerken
    // es mehrere zugleich, meldet nur, wer hier zuerst dran ist.
    const fresh = await store.locked('announce', async (tx) => {
      const { sent, fresh } = newIn(await readSettings(tx))
      if (fresh.length > 0) await writeSettings(tx, { [KEY]: JSON.stringify([...sent, ...fresh.map((e) => e.id)].slice(-KEEP)) })
      return fresh
    })
    if (fresh.length === 0) return { announced: 0 }
    const nameOf = (device) => (device.owner ? ev.players[0] : device.user) // der Besitzer steht immer zuerst
    const all = (async () => {
      for (const { message, except } of fresh) {
        await send(store, ev.settings, { ...message, tag: 'spiel', open: 'meeting' }, (device) => {
          const name = nameOf(device)
          return device.game && name !== me && name !== except && ev.players.includes(name)
        })
      }
    })()
    const slow = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('Zeitlimit')), limit) })
    await Promise.race([all, slow])
    return { announced: fresh.length }
  } catch (err) {
    console.error('Spiel-Nachricht fehlgeschlagen:', err.message)
    return { announced: 0, error: err.message }
  } finally {
    clearTimeout(timer)
  }
}
