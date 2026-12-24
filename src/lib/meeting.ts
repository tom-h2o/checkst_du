// Meeting-Challenge: Jede Woche laeuft eine Runde. Wer mitspielt, zieht drei
// zufaellige Jugendwoerter, sucht sich eins aus und bringt es im Meeting
// unauffaellig unter; die anderen tippen, welches Wort es war. Regeln und Wortauswahl
// stehen hier, weil App und Server (api/_lib/game.ts) sie gemeinsam nutzen:
// Gezogen wird auf dem Server, damit fuer alle derselbe Wortpool und dieselben
// Regeln gelten. Der Lernstand bleibt unberuehrt.
import { DEFAULT_FILTER, filterVocab, type FilterDeck, type FilterWord } from './filters.js'
import type {
  BoardEntry, BoardScope, FeedEntry, FeedRound, GameView, MeetingFilter, MeetingTime, Points, Rules, Selection,
} from './types.js'
import { shuffle } from './session.js'

export const MEETING_WORDS = 3

/** Spielregeln - der Server setzt sie durch, die App zeigt sie an. */
export const RULES: Rules = {
  redraws: 1, // so oft darf man neu ziehen, bevor man sich festlegt
  tipMinutes: 90, // so lange laeuft die Runde nach dem ersten "Untergebracht" noch
  // Wochenschluss: Dann endet die Runde spaetestens, und die naechste beginnt (0 = Sonntag).
  weekEnd: { weekday: 5, hour: 16 },
  trialHours: 2, // eine Proberunde endet spaetestens nach so vielen Stunden von selbst
}

/** Wann das Meeting ist (Wochentag 0 = Sonntag); stellt der Besitzer der App ein. */
export const DEFAULT_MEETING_TIME: MeetingTime = { weekday: 5, hour: 9, minute: 0 }

const int = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value)
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

/** Nur gueltige Werte uebernehmen - die Zeit kommt aus der Datenbank bzw. aus einer Anfrage. */
export function cleanMeetingTime(value: unknown): MeetingTime {
  const v: { [K in keyof MeetingTime]?: unknown } = value && typeof value === 'object' ? value : {}
  return {
    weekday: int(v.weekday, 0, 6, DEFAULT_MEETING_TIME.weekday),
    hour: int(v.hour, 0, 23, DEFAULT_MEETING_TIME.hour),
    minute: int(v.minute, 0, 59, DEFAULT_MEETING_TIME.minute),
  }
}

export const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag']

/** "Freitag, 9:00 Uhr" */
export const describeMeetingTime = (t: MeetingTime) => `${WEEKDAYS[t.weekday]}, ${t.hour}:${String(t.minute).padStart(2, '0')} Uhr`

const SELECTIONS: Selection[] = ['all', 'year', 'winner']

/** Gemeinsamer Filter des Meeting-Spiels; legt der Besitzer der App fest. */
export const DEFAULT_MEETING_FILTER: MeetingFilter = { selection: 'all', topics: [] }

/** Nur bekannte Werte uebernehmen - der Filter kommt aus der Datenbank bzw. aus einer Anfrage. */
export function cleanMeetingFilter(value: unknown): MeetingFilter {
  const v: { [K in keyof MeetingFilter]?: unknown } = value && typeof value === 'object' ? value : {}
  const topics = (Array.isArray(v.topics) ? v.topics : []).map((t) => String(t ?? '').trim().slice(0, 60)).filter(Boolean)
  return {
    selection: SELECTIONS.find((s) => s === v.selection) ?? DEFAULT_MEETING_FILTER.selection,
    topics: [...new Set(topics)].slice(0, 50),
  }
}

/**
 * Woerter, die infrage kommen: der gemeinsame Filter des Spiels (nicht der
 * persoenliche zum Lernen), aber nie derbe, abwertende oder sexuelle.
 */
export const meetingPool = <W extends FilterWord>(vocab: W[], filter: unknown, deck: FilterDeck) =>
  filterVocab(vocab, { ...DEFAULT_FILTER, ...cleanMeetingFilter(filter), hideCrude: true }, deck)

/**
 * Zieht drei verschiedene Woerter. Bevorzugt Woerter, die noch nie
 * untergebracht wurden und nicht gerade erst zur Auswahl standen; reicht das
 * nicht, wird mit den uebrigen aufgefuellt.
 * @param history  bisherige Challenges (auf dem Server: des ganzen Teams)
 * @param previous  IDs der zuletzt gezogenen Woerter
 * @returns IDs
 */
export function drawMeeting(pool: { id: string }[], history: { id: string; done: boolean }[] = [], previous: string[] = [], rng = Math.random) {
  const done = new Set(history.filter((h) => h.done).map((h) => h.id))
  const recent = new Set(previous)
  const tiers = [
    pool.filter((w) => !done.has(w.id) && !recent.has(w.id)),
    pool.filter((w) => !recent.has(w.id)),
    pool,
  ]
  const picked: string[] = []
  for (const tier of tiers) {
    for (const w of shuffle(tier, rng)) {
      if (picked.length === MEETING_WORDS) return picked
      if (!picked.includes(w.id)) picked.push(w.id)
    }
  }
  return picked
}

export function meetingStats(history: { done: boolean }[] = []) {
  const done = history.filter((h) => h.done).length
  // Serie: wie viele der letzten Challenges in Folge geklappt haben
  let streak = 0
  for (let i = history.length - 1; i >= 0 && history[i].done; i--) streak++
  return { tried: history.length, done, streak }
}

/** "2026-11" -> "November" */
export const monthName = (month: string) =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString('de-DE', { month: 'long', timeZone: 'UTC' })

/** Platz in einer sortierten Rangliste; gleiche Punktzahl teilt sich den Platz. */
export const rankOf = <P extends Partial<BoardEntry>>(board: P[], player: P, scope: BoardScope = 'month') => board.filter((p) => p[scope]! > player[scope]!).length + 1

/** Minuten bis zu einem Zeitpunkt (ISO), aufgerundet und nie negativ. */
export const minutesLeft = (iso: string, now = Date.now()) => Math.max(0, Math.ceil((Date.parse(iso) - now) / 60_000))

export interface Badge {
  key: string
  text: string
  strong?: boolean
}

/**
 * Kurze Hinweise zum Stand der Runde fuer Startseite und Meeting-Ansicht:
 * wie lange noch getippt werden kann, wer ein Wort hat, wer abgehakt hat, wo
 * der eigene Tipp fehlt. `strong` hebt hervor, was gerade draengt.
 * Mit `compact` (Startseite) fasst ein einziger Hinweis zusammen, wie viele
 * Kollegen ein Wort haben und abgehakt haben - statt einem je Person.
 */
export function roundBadges(game: Pick<GameView, 'round' | 'targets'> | null | undefined, now = Date.now(), { compact = false } = {}): Badge[] {
  const round = game?.round
  if (!round || round.phase === 'closed') return []
  const badges: Badge[] = []
  if (round.trial) badges.push({ key: 'trial', text: 'Proberunde – zählt nicht', strong: true })
  if (round.tipUntil) {
    const left = minutesLeft(round.tipUntil, now)
    badges.push({ key: 'countdown', text: `Noch ${left} Min. bis zur Auflösung`, strong: true })
  }
  const missing = game.targets.filter((t) => !t.myTip).length
  if (missing > 0) badges.push({ key: 'tip', text: missing === 1 ? 'Ein Tipp fehlt noch' : `${missing} Tipps fehlen noch`, strong: Boolean(round.tipUntil) })
  if (compact) {
    const total = game.targets.length
    const ticked = game.targets.filter((t) => t.ticked).length
    if (total > 0) {
      const text = ticked === total && total > 1 ? 'Alle haben abgehakt' : ticked > 0 ? `${total} mit Wort · ${ticked} abgehakt` : `${total} mit Wort`
      badges.push({ key: 'players', text })
    }
    return badges
  }
  for (const t of game.targets) badges.push({ key: t.id, text: t.ticked ? `${t.player} hat abgehakt` : `${t.player} hat ein Wort` })
  return badges
}

/**
 * Was die Startseite zum Spiel sagt. Der Knopf heisst immer "Zum Spiel" und
 * fuehrt in die Uebersicht; Hinweis und Hervorhebung zeigen, ob dort etwas
 * zu tun ist. Die erste passende Zeile gewinnt. Fehlende Tipps nennt bei
 * eigenem Wort der Hinweis-Chip (roundBadges), der Text bleibt beim Wort.
 */
export function teaserState(game: GameView | null | undefined): { hint: string; urgent: boolean } {
  const round = game?.round
  if (!round) return { hint: 'Drei Wörter ziehen, eins aussuchen und im Meeting unauffällig unterbringen.', urgent: false }
  const mine = game.mine
  const missing = (game.targets ?? []).filter((t) => !t.myTip).length
  if (mine?.status === 'open' && round.canSay) return { hint: 'Dein Wort für diese Runde – nach dem Meeting abhaken:', urgent: true }
  if (mine) return { hint: round.trial ? 'Dein Wort für die Proberunde:' : 'Dein Wort für diese Runde:', urgent: missing > 0 }
  if (game.draw) return { hint: 'Deine Auswahl wartet – such dir ein Wort aus.', urgent: true }
  if (game.canDraw) {
    return { hint: round.trial ? 'Proberunde: Du kannst drei Wörter ziehen.' : 'Diese Woche ist noch alles offen: Du kannst drei Wörter ziehen.', urgent: true }
  }
  if (missing > 0) return { hint: missing === 1 ? 'Ein Tipp fehlt noch.' : `${missing} Tipps fehlen noch.`, urgent: true }
  if (round.phase === 'countdown') return { hint: 'Jemand hat sein Wort schon untergebracht – jetzt werden nur noch Tipps abgegeben.', urgent: false }
  if (round.phase === 'closed') return { hint: 'Runde aufgelöst – schau dir an, wer was gesagt hat.', urgent: Boolean(unseenReveal(game)) }
  return { hint: 'Schau dir an, wer schon ein Wort hat.', urgent: false }
}

/** Punkte einer aufgeloesten Runde je Person (wie auf dem Server gezaehlt), beste zuerst. */
export function roundScores(round: Pick<FeedRound, 'entries'>, points: Points) {
  const scores = new Map<string, number>()
  const add = (name: string, n: number) => scores.set(name, (scores.get(name) ?? 0) + n)
  for (const e of round.entries) {
    add(e.player, e.said ? points.placed : 0)
    for (const t of e.tips) add(t.player, e.said && t.correct ? points.spotted : 0)
  }
  const list = [...scores].map(([name, score]) => ({ name, score }))
  return list
    .map((p) => ({ ...p, rank: list.filter((o) => o.score > p.score).length + 1 }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'de'))
}

/** Rangliste nach Punkten im Monat oder insgesamt (`scope`). */
export const sortBoard = (board: BoardEntry[], scope: BoardScope = 'month') =>
  [...board].sort((a, b) => b[scope] - a[scope] || b.total - a.total || a.name.localeCompare(b.name, 'de'))

/** Rangliste, wie sie vor dieser aufgeloesten Runde war; null, wenn die Runde nichts geaendert hat. */
export function boardBefore(board: BoardEntry[], round: FeedRound | null | undefined, points: Points, month: string) {
  if (!round || round.trial) return null
  const gained = new Map(roundScores(round, points).map((p) => [p.name, p.score]))
  if (!board.some((p) => (gained.get(p.name) ?? 0) > 0)) return null
  const counts = round.date.startsWith(month)
  return board.map((p) => {
    const n = gained.get(p.name) ?? 0
    return { ...p, total: p.total - n, month: p.month - (counts ? n : 0) }
  })
}

/** Reihenfolge der Aufloesung: erst wer es nicht geschafft hat, zuletzt wer am wenigsten erkannt wurde. */
export function revealOrder(entries: FeedEntry[]) {
  const spotted = (e: FeedEntry) => e.tips.filter((t) => t.correct).length
  return [...entries].sort((a, b) => Number(a.said) - Number(b.said) || spotted(b) - spotted(a))
}

/** Kennung einer Aufloesung: Eine neu gestartete Runde wird noch einmal gezeigt. */
export const revealKey = (round: Pick<FeedRound, 'id' | 'closedAt'> | null | undefined) => (round?.closedAt ? `${round.id}|${round.closedAt}` : null)

const REVEAL_KEY = 'checkstdu.revealSeen'
const REVEAL_DAYS = 7
let closedReveal: string | null = null // auch ohne beschreibbaren Speicher nicht zweimal zeigen

/** Aufloesung, die dieses Geraet noch nicht gezeigt hat (hoechstens eine Woche alt), sonst null. */
export function unseenReveal(game: Pick<GameView, 'feed'> | null | undefined, now = Date.now()): FeedRound | null {
  const latest = game?.feed?.[0]
  const key = revealKey(latest)
  if (!latest || !key || now - Date.parse(latest.closedAt) > REVEAL_DAYS * 86_400_000) return null
  try {
    return localStorage.getItem(REVEAL_KEY) === key || closedReveal === key ? null : latest
  } catch {
    return null
  }
}

export function markRevealSeen(round: FeedRound) {
  closedReveal = revealKey(round)
  try {
    localStorage.setItem(REVEAL_KEY, revealKey(round) ?? '')
  } catch {
    // Speicher gesperrt - unseenReveal zeigt dann nichts von selbst.
  }
}
