// Meeting-Challenge: drei zufaellige Jugendwoerter ziehen, eins aussuchen
// und im naechsten Meeting unauffaellig unterbringen. Regeln und Wortauswahl
// stehen hier, weil App und Server (api/_lib/game.js) sie gemeinsam nutzen:
// Gezogen wird auf dem Server, damit fuer alle derselbe Wortpool und dieselben
// Regeln gelten. Der Lernstand bleibt unberuehrt.
import { DEFAULT_FILTER, filterVocab } from './filters.js'
import { shuffle } from './session.js'

export const MEETING_WORDS = 3

/** Spielregeln - der Server setzt sie durch, die App zeigt sie an. */
export const RULES = {
  // Im ganzen Team laeuft immer nur eine Challenge (gezogen oder festgelegt).
  redraws: 1, // so oft darf man neu ziehen, bevor man sich festlegt
  drawMinutes: 30, // so lange bleibt eine Auswahl reserviert, ohne dass ein Wort gewaehlt ist
  openDays: 3, // nach so vielen Tagen ohne Abhaken gilt eine Challenge als nicht geschafft
}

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
