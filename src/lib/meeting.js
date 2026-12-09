// Meeting-Challenge: Jede Woche laeuft eine Runde. Wer mitspielt, zieht drei
// zufaellige Jugendwoerter, sucht sich eins aus und bringt es im Meeting
// unauffaellig unter; die anderen tippen, welches Wort es war. Regeln und Wortauswahl
// stehen hier, weil App und Server (api/_lib/game.js) sie gemeinsam nutzen:
// Gezogen wird auf dem Server, damit fuer alle derselbe Wortpool und dieselben
// Regeln gelten. Der Lernstand bleibt unberuehrt.
import { DEFAULT_FILTER, filterVocab } from './filters.js'
import { shuffle } from './session.js'

export const MEETING_WORDS = 3

/** Spielregeln - der Server setzt sie durch, die App zeigt sie an. */
export const RULES = {
  redraws: 1, // so oft darf man neu ziehen, bevor man sich festlegt
  drawMinutes: 30, // so lange bleibt eine Auswahl reserviert, ohne dass ein Wort gewaehlt ist
  tipMinutes: 90, // so lange laeuft die Runde nach dem ersten "Untergebracht" noch
  // Wochenschluss: Dann endet die Runde spaetestens, und die naechste beginnt (0 = Sonntag).
  weekEnd: { weekday: 5, hour: 16 },
  trialHours: 2, // eine Proberunde endet spaetestens nach so vielen Stunden von selbst
}

/** Wann das Meeting ist (Wochentag 0 = Sonntag); stellt der Besitzer der App ein. */
export const DEFAULT_MEETING_TIME = { weekday: 5, hour: 9, minute: 0 }

const int = (value, min, max, fallback) => {
  const n = Number(value)
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

/** Nur gueltige Werte uebernehmen - die Zeit kommt aus dem Sheet bzw. aus einer Anfrage. */
export function cleanMeetingTime(value) {
  const v = value && typeof value === 'object' ? value : {}
  return {
    weekday: int(v.weekday, 0, 6, DEFAULT_MEETING_TIME.weekday),
    hour: int(v.hour, 0, 23, DEFAULT_MEETING_TIME.hour),
    minute: int(v.minute, 0, 59, DEFAULT_MEETING_TIME.minute),
  }
}

export const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']

/** "Freitag, 9:00 Uhr" */
export const describeMeetingTime = (t) => `${WEEKDAYS[t.weekday]}, ${t.hour}:${String(t.minute).padStart(2, '0')} Uhr`

const SELECTIONS = ['all', 'year', 'winner']

/** Gemeinsamer Filter des Meeting-Spiels; legt der Besitzer der App fest. */
export const DEFAULT_MEETING_FILTER = { selection: 'all', topics: [] }

/** Nur bekannte Werte uebernehmen - der Filter kommt aus dem Sheet bzw. aus einer Anfrage. */
export function cleanMeetingFilter(value) {
  const v = value && typeof value === 'object' ? value : {}
  const topics = (Array.isArray(v.topics) ? v.topics : []).map((t) => String(t ?? '').trim().slice(0, 60)).filter(Boolean)
  return {
    selection: SELECTIONS.includes(v.selection) ? v.selection : DEFAULT_MEETING_FILTER.selection,
    topics: [...new Set(topics)].slice(0, 50),
  }
}

/**
 * Woerter, die infrage kommen: der gemeinsame Filter des Spiels (nicht der
 * persoenliche zum Lernen), aber nie derbe, abwertende oder sexuelle.
 */
export const meetingPool = (vocab, filter, deck) =>
  filterVocab(vocab, { ...DEFAULT_FILTER, ...cleanMeetingFilter(filter), hideCrude: true }, deck)

/**
 * Zieht drei verschiedene Woerter. Bevorzugt Woerter, die noch nie
 * untergebracht wurden und nicht gerade erst zur Auswahl standen; reicht das
 * nicht, wird mit den uebrigen aufgefuellt.
 * @param {{ id: string, done: boolean }[]} history  bisherige Challenges (auf dem Server: des ganzen Teams)
 * @param {string[]} previous  IDs der zuletzt gezogenen Woerter
 * @returns {string[]} IDs
 */
export function drawMeeting(pool, history = [], previous = [], rng = Math.random) {
  const done = new Set(history.filter((h) => h.done).map((h) => h.id))
  const recent = new Set(previous)
  const tiers = [
    pool.filter((w) => !done.has(w.id) && !recent.has(w.id)),
    pool.filter((w) => !recent.has(w.id)),
    pool,
  ]
  const picked = []
  for (const tier of tiers) {
    for (const w of shuffle(tier, rng)) {
      if (picked.length === MEETING_WORDS) return picked
      if (!picked.includes(w.id)) picked.push(w.id)
    }
  }
  return picked
}

export function meetingStats(history = []) {
  const done = history.filter((h) => h.done).length
  // Serie: wie viele der letzten Challenges in Folge geklappt haben
  let streak = 0
  for (let i = history.length - 1; i >= 0 && history[i].done; i--) streak++
  return { tried: history.length, done, streak }
}

/** "2026-11" -> "November" */
export const monthName = (month) =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString('de-DE', { month: 'long', timeZone: 'UTC' })

/** Platz in einer sortierten Rangliste; gleiche Punktzahl teilt sich den Platz. */
export const rankOf = (board, player, scope = 'month') => board.filter((p) => p[scope] > player[scope]).length + 1

/**
 * Ist gerade Meeting-Zeit? Ab Meeting-Beginn (bzw. in einer Proberunde) bis
 * zum Schluss der Runde - dann gehoert das Spiel auf der Startseite nach oben.
 */
export const meetingNow = (game) => Boolean(game?.round && game.round.phase !== 'closed' && (game.round.canSay || game.round.phase === 'countdown'))

/** Minuten bis zu einem Zeitpunkt (ISO), aufgerundet und nie negativ. */
export const minutesLeft = (iso, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(iso) - now) / 60_000))

/**
 * Kurze Hinweise zum Stand der Runde fuer Startseite und Meeting-Ansicht:
 * wie lange noch getippt werden kann, wer ein Wort hat, wer abgehakt hat, wo
 * der eigene Tipp fehlt. `strong` hebt hervor, was gerade draengt.
 * @returns {{ key: string, text: string, strong?: boolean }[]}
 */
export function roundBadges(game, now = Date.now()) {
  const round = game?.round
  if (!round || round.phase === 'closed') return []
  const badges = []
  if (round.trial) badges.push({ key: 'trial', text: 'Proberunde – zählt nicht', strong: true })
  if (round.tipUntil) {
    const left = minutesLeft(round.tipUntil, now)
    badges.push({ key: 'countdown', text: `Noch ${left} Min. bis zur Auflösung`, strong: true })
  }
  const missing = game.targets.filter((t) => !t.myTip).length
  if (missing > 0) badges.push({ key: 'tip', text: missing === 1 ? 'Ein Tipp fehlt noch' : `${missing} Tipps fehlen noch`, strong: Boolean(round.tipUntil) })
  for (const t of game.targets) badges.push({ key: t.id, text: t.ticked ? `${t.player} hat abgehakt` : `${t.player} hat ein Wort` })
  return badges
}
