// Meeting-Spiel der App "Checkst du?" in Wochenrunden.
//
// Eine Runde laeuft von Wochenschluss zu Wochenschluss (RULES.weekEnd, Freitag
// 16 Uhr). Wer mitspielt, zieht drei Woerter, legt sich auf eins fest und
// versucht, es im Meeting unauffaellig unterzubringen. Die anderen tippen,
// welches Wort es war - ab dem Festlegen, aenderbar bis zum Schluss der Runde.
//
// Ablauf einer Runde:
//   Auswahl    Jeder kann ein Wort ziehen und festlegen (eins je Runde).
//   Countdown  Das erste "Untergebracht" (erst ab Meeting-Beginn moeglich)
//              sperrt das Ziehen und Neuziehen und startet RULES.tipMinutes.
//              Wer schon gezogen hat, darf sich bis zum Schluss noch auf
//              eins seiner drei Woerter festlegen.
//   Schluss    nach dem Countdown, spaetestens zum Wochenschluss - oder
//              sofort, wenn alle Mitspieler abgehakt und getippt haben. Wer
//              dann nicht abgehakt hat, hat "nicht geschafft". Erst jetzt
//              werden Woerter, Tipps und Punkte sichtbar.
//
// Punkte: Wort untergebracht = POINTS.placed fuer den Sprecher (Ehrensache),
// jeder richtige Tipp darauf = POINTS.spotted.
//
// Der Besitzer kann die laufende Runde vorzeitig schliessen (z. B. wenn das
// Meeting ausfaellt), sie neu starten (alles dieser Runde wird verworfen, auch
// ein vorzeitiger Schluss) und jederzeit eine Proberunde starten: Sie laeuft wie
// eine echte Runde, aber ohne Warten aufs Meeting und ohne Countdown - sie
// endet, wenn alle fertig sind, wenn der Besitzer sie beendet, spaetestens
// nach RULES.trialHours. Solange sie laeuft, ersetzt sie die Wochenrunde in
// der Anzeige; fuer Rangliste und Bilanz zaehlt sie nicht.
//
// Der Stand wird bei jedem Abruf aus den Tabellen "challenges" und "tips"
// berechnet. Wer einen Zug macht, tut das in store.locked('game', ...), siehe
// api/game.ts: Zuege laufen nacheinander, sonst zoegen zwei dasselbe Wort.
import type {
  BoardEntry, CloseReason, GameView, MeetingFilter, MeetingTime, Phase, ProtocolEvent, ProtocolRound, User, WordRow,
} from '../../src/lib/types.js'
import { HttpError } from './http.js'
import { settingsMap, writeSettings, type Settings } from './push.js'
import { ownerFirst } from './users.js'
import { dayOf, isRoundId, isTrial, roundAt, roundWindow, stamp, trialId, trialWindow, type RoundWindow } from './rounds.js'
import type { Store } from './store.js'
import type { Challenge, Setting, Tip } from './tables.js'
import { DECKS } from '../../src/lib/decks.js'
import { RULES, cleanMeetingFilter, cleanMeetingTime, describeMeetingTime, drawMeeting, meetingPool } from '../../src/lib/meeting.js'

export { dayOf }

export const POINTS = { placed: 3, spotted: 1 }
export const STATUS = {
  drawn: 'gezogen', // Woerter gezogen, noch keins gewaehlt
  open: 'offen', // Wort festgelegt, noch nicht abgehakt
  said: 'gesagt',
  missed: 'nicht geschafft',
  cancelled: 'abgebrochen', // Auswahl zurueckgegeben oder verfallen
} as const

/** Spielstand, wie er in den Tabellen steht. */
export interface GameState {
  challenges: Challenge[]
  tips: Tip[]
  /** Zuege neu gestarteter Runden */
  voided?: { challenges: Challenge[]; tips: Tip[] }
  players: string[]
  settings: Settings
  filter: MeetingFilter
  meeting: MeetingTime
  /** ID der zuletzt gestarteten Proberunde */
  trial: string | null
  /** Vom Besitzer geschlossene Runden: ID -> Zeitpunkt (ms) */
  forced: Map<string, number>
  words: WordRow[]
}

/** Challenge nach dem Auswerten; `expired`: ist gerade verfallen und noch nicht gespeichert. */
export type EvaluatedChallenge = Challenge & { expired?: boolean }

/** Stand einer Runde; Zeitpunkte ohne Date sind Millisekunden. */
export interface RoundInfo extends RoundWindow {
  parts: EvaluatedChallenge[]
  pending: boolean
  firstSaid: number | null
  firstBy: string | null
  countdown: boolean
  deadline: number
  closedAt: number | null
  phase: Phase
}
type ClosedRound = RoundInfo & { closedAt: number }

/** Spielstand samt laufender Runde und allen Runden mit Challenges. */
export interface Evaluated extends GameState {
  challenges: EvaluatedChallenge[]
  rounds: Map<string, RoundInfo>
  current: RoundInfo
  now: Date
}
type TipKey = Pick<Tip, 'challengeId' | 'player' | 'time'>

const FEED_ROUNDS = 8
const FILTER_KEY = 'meeting_filter'
const TIME_KEY = 'meeting_termin'
const TRIAL_KEY = 'proberunde' // ID der zuletzt gestarteten Proberunde
const CLOSED_KEY = 'runden_geschlossen' // { Runden-ID: Zeitpunkt } - vom Besitzer vorzeitig geschlossen
const CLOSED_KEEP = 40
const MINUTE = 60_000
const str = (v: unknown) => String(v ?? '').trim()
const ms = (iso: string) => Date.parse(iso)
const iso = (time: number | Date) => new Date(time).toISOString()

/** Hat die Challenge ein festgelegtes Wort? Dann spielt die Person in der Runde mit. */
const hasWord = (c: Challenge) => Boolean(c.wordId) && (c.status === STATUS.open || c.status === STATUS.said || c.status === STATUS.missed)

/** Welche Tabellen das Spiel liest; /api/data holt sie zusammen mit allem anderen. */
export const GAME_TABLES = ['challenges', 'tips', 'settings', 'users'] as const

/** Laedt alles, was das Spiel braucht, mit einer Abfrage. */
export const loadGame = async (store: Store, { words = false } = {}) =>
  parseGame(words ? await store.load(...GAME_TABLES, 'words') : await store.load(...GAME_TABLES))

/** Spielstand aus den geladenen Tabellen. */
export function parseGame(
  { challenges, tips, settings: list, users, words = [] }: { challenges: Challenge[]; tips: Tip[]; settings: Setting[]; users: User[]; words?: WordRow[] },
): GameState {
  const settings = settingsMap(list)
  const json = (key: string): unknown => {
    try {
      return JSON.parse(settings.get(key)?.value || 'null')
    } catch {
      return null
    }
  }
  const trial = str(settings.get(TRIAL_KEY)?.value)
  return {
    challenges: challenges.filter((c) => !c.voided),
    tips: tips.filter((t) => !t.voided),
    // Zuege neu gestarteter Runden zaehlen nicht, stehen aber im Rundenprotokoll.
    voided: { challenges: challenges.filter((c) => c.voided), tips: tips.filter((t) => t.voided) },
    players: ownerFirst(users).map((u) => u.name),
    settings,
    filter: cleanMeetingFilter(json(FILTER_KEY)),
    meeting: cleanMeetingTime(json(TIME_KEY)),
    trial: isRoundId(trial) ? trial : null,
    forced: forcedFrom(json(CLOSED_KEY)),
    words,
  }
}

/** Vorzeitig geschlossene Runden als Map: ID -> Zeitpunkt (ms). */
function forcedFrom(value: unknown) {
  const map = new Map<string, number>()
  for (const [id, time] of Object.entries(value && typeof value === 'object' ? (value as Record<string, string>) : {})) {
    if (isRoundId(id) && Number.isFinite(ms(time))) map.set(id, ms(time))
  }
  return map
}

/**
 * Haben alle Mitspieler der Runde abgehakt und jeder auf jeden getippt? Dann
 * ist nichts mehr offen. Gibt den Zeitpunkt des letzten Zugs zurueck, sonst null.
 * Ab zwei Mitspielern - allein gaebe es niemanden, auf dessen Tipp zu warten waere.
 */
function allDoneAt(parts: Challenge[], tips: TipKey[], pending = false) {
  // Hat noch jemand gezogen, aber nicht festgelegt, kann er noch einsteigen.
  if (pending || parts.length < 2 || parts.some((c) => c.status === STATUS.open)) return null
  let last = 0
  for (const c of parts) {
    last = Math.max(last, ms(c.done) || 0)
    for (const other of parts) {
      if (other.player === c.player) continue
      const tip = tips.find((t) => t.challengeId === c.id && t.player === other.player)
      if (!tip) return null
      last = Math.max(last, ms(tip.time) || 0)
    }
  }
  return last
}

/** Stand einer Runde: Phase, Fristen und wer mitspielt. `forced`: vom Besitzer geschlossen (ms). */
function roundInfo(window: RoundWindow, challenges: Challenge[], tips: Tip[], now: Date, forced?: number): RoundInfo {
  const parts = challenges.filter((c) => c.round === window.id && hasWord(c)).sort((a, b) => ms(a.started) - ms(b.started))
  const said = parts.filter((c) => c.status === STATUS.said).map((c) => ms(c.done)).filter(Number.isFinite)
  const firstSaid = said.length ? Math.min(...said) : null
  const limits = [window.end.getTime()]
  // Der Countdown gilt nur in echten Runden; eine Proberunde beendet der Besitzer.
  const countdown = firstSaid != null && !window.trial
  if (countdown) limits.push(firstSaid + RULES.tipMinutes * MINUTE)
  if (forced != null) limits.push(forced)
  const deadline = Math.min(...limits)
  const pending = challenges.some((c) => c.round === window.id && c.status === STATUS.drawn)
  const done = allDoneAt(parts, tips, pending)
  const closedAt = done != null ? Math.min(done, deadline) : now.getTime() >= deadline ? deadline : null
  const firstBy = firstSaid == null ? null : parts.find((c) => c.status === STATUS.said && ms(c.done) === firstSaid)?.player ?? null
  return { ...window, parts, pending, firstSaid, firstBy, countdown, deadline, closedAt, phase: closedAt != null ? 'closed' : firstSaid != null ? 'countdown' : 'pick' }
}

/**
 * Rechnet den Stand zum Zeitpunkt `now` aus: die laufende Runde, alle Runden
 * mit Challenges, und raeumt Liegengebliebenes auf (expired: true) - eine
 * Auswahl ohne Wort bleibt reserviert, bis die Runde schliesst (auch nach dem
 * ersten "Untergebracht" darf man sich noch festlegen); ein Wort ohne
 * Abhaken gilt zum Schluss als nicht geschafft.
 */
export function evaluate(state: GameState, now = new Date()): Evaluated {
  const weekly = roundAt(now, state.meeting)
  const rounds = new Map<string, RoundInfo>()
  const info = (id: string) => {
    let round = rounds.get(id)
    if (!round) {
      const window = isTrial(id) ? trialWindow(id) : id === weekly.id ? weekly : roundWindow(id, state.meeting)
      round = roundInfo(window, state.challenges, state.tips, now, state.forced.get(id))
      rounds.set(id, round)
    }
    return round
  }
  // Neu gestartete Runden ohne neue Zuege kennt sonst nur das Protokoll.
  for (const c of state.voided?.challenges ?? []) info(c.round)
  // Eine laufende Proberunde geht vor; ist sie zu Ende, gilt wieder die Wochenrunde.
  const trial = state.trial ? info(state.trial) : null
  const current = trial && trial.closedAt == null ? trial : info(weekly.id)
  const challenges = state.challenges.map((c): EvaluatedChallenge => {
    const round = info(c.round)
    if (c.status === STATUS.drawn) {
      // Keine Frist: Die Auswahl gilt, bis die Runde schliesst.
      if (round.closedAt == null || round.closedAt > now.getTime()) return c
      return { ...c, status: STATUS.cancelled, done: stamp(new Date(round.closedAt)), expired: true }
    }
    if (c.status === STATUS.open && round.closedAt != null) {
      return { ...c, status: STATUS.missed, done: stamp(new Date(round.closedAt)), expired: true }
    }
    return c
  })
  // Die Runden kennen jetzt die aufgeraeumten Challenges.
  for (const round of rounds.values()) round.parts = round.parts.map((p) => challenges.find((c) => c.id === p.id)!)
  return { ...state, challenges, rounds, current, now }
}

const closedRounds = (ev: Evaluated) => [...ev.rounds.values()].filter((r): r is ClosedRound => r.closedAt != null).sort((a, b) => b.closedAt - a.closedAt)
/** Nur echte Runden zaehlen fuer Rangliste, Bilanz und die Wortauswahl. */
const countedRounds = (ev: Evaluated) => closedRounds(ev).filter((r) => !r.trial)

/** Tipps der Kollegen auf eine Challenge. */
const tipsOn = (challenge: Challenge, tips: Tip[]) =>
  tips.filter((t) => t.challengeId === challenge.id && t.player !== challenge.player).map((t) => ({ ...t, correct: t.wordId === challenge.wordId }))

/**
 * Rangliste: Punkte im laufenden Monat und insgesamt. Gezaehlt wird erst, wenn
 * eine Runde geschlossen ist - vorher verriete die Rangliste, wer was gesagt hat.
 */
export function leaderboard(ev: Evaluated, players: string[]): BoardEntry[] {
  const month = dayOf(ev.now).slice(0, 7)
  const board = new Map(players.map((name) => [name, { name, month: 0, total: 0, placed: 0, spotted: 0 }]))
  const add = (name: string, points: number, kind: 'placed' | 'spotted', day: string) => {
    const entry = board.get(name)
    if (!entry) return // nicht mehr dabei
    entry.total += points
    entry[kind]++
    if (day.startsWith(month)) entry.month += points
  }
  for (const round of countedRounds(ev)) {
    const day = dayOf(new Date(round.closedAt))
    for (const c of round.parts) {
      if (c.status !== STATUS.said) continue
      add(c.player, POINTS.placed, 'placed', day)
      for (const t of tipsOn(c, ev.tips)) if (t.correct) add(t.player, POINTS.spotted, 'spotted', day)
    }
  }
  return [...board.values()].sort((a, b) => b.month - a.month || b.total - a.total || a.name.localeCompare(b.name, 'de'))
}

/**
 * Die letzte Auswahl dieser Runde, die jemand ohne Wort zurueckgegeben hat (oder
 * die in aelteren Versionen nach 30 Minuten verfallen ist). Wer wieder zieht,
 * bekommt sie zurueck - so laesst sich "einmal neu ziehen" nicht umgehen.
 */
const lastDrawOf = (ev: Evaluated, me: string) =>
  ev.challenges.filter((c) => c.round === ev.current.id && c.player === me && c.status === STATUS.cancelled && !c.wordId && c.options.length > 0).at(-1) ?? null

const myDrawOf = (ev: Evaluated, me: string) => ev.challenges.find((c) => c.round === ev.current.id && c.player === me && c.status === STATUS.drawn) ?? null
const myWordOf = (ev: Evaluated, me: string) => ev.current.parts.find((c) => c.player === me) ?? null

/** Alles, was ein Nutzer vom Spiel sehen darf - nie Woerter oder Tipps einer laufenden Runde. */
export function gameView(ev: Evaluated, me: string): GameView {
  const { current, players, tips } = ev
  const open = current.phase !== 'closed'
  const draw = open ? myDrawOf(ev, me) : null
  const mine = open ? myWordOf(ev, me) : null

  const targets = !open
    ? []
    : current.parts
        .filter((c) => c.player !== me)
        .map((c) => {
          const tip = tips.find((t) => t.challengeId === c.id && t.player === me)
          // Schliesst mein (erster) Tipp hier die Runde? Dann laesst er sich nicht mehr aendern.
          const closing = !tip && allDoneAt(current.parts, [...tips, { challengeId: c.id, player: me, time: stamp(ev.now) }], current.pending) != null
          return {
            id: c.id,
            player: c.player,
            since: dayOf(c.started),
            ticked: c.status !== STATUS.open,
            myTip: tip ? { wordId: tip.wordId, word: tip.word } : null,
            closing,
          }
        })

  const feed = closedRounds(ev)
    .filter((r) => r.parts.length > 0)
    .slice(0, FEED_ROUNDS)
    .map((r) => ({
      id: r.id,
      trial: Boolean(r.trial),
      date: dayOf(new Date(r.closedAt)),
      // Erkennungszeichen der Aufloesung: eine neu gestartete Runde bekommt eine neue
      closedAt: iso(r.closedAt),
      entries: r.parts.map((c) => ({
        player: c.player,
        word: c.word,
        said: c.status === STATUS.said,
        tips: tipsOn(c, tips).map((t) => ({ player: t.player, word: t.word, correct: t.correct })),
      })),
    }))

  return {
    me,
    players,
    points: POINTS,
    rules: RULES,
    // Gemeinsamer Wortpool und Meeting-Termin (legt der Besitzer fest)
    filter: ev.filter,
    meeting: ev.meeting,
    month: dayOf(ev.now).slice(0, 7),
    round: {
      id: current.id,
      // Proberunde: vom Besitzer gestartet, zaehlt nicht fuer die Rangliste
      trial: Boolean(current.trial),
      phase: current.phase, // pick | countdown (Ziehen gesperrt) | closed
      start: iso(current.start),
      end: iso(current.end),
      meetingAt: iso(current.meetingAt),
      // Bis wann die Runde im Countdown noch laeuft
      tipUntil: current.phase === 'countdown' && current.countdown ? iso(current.deadline) : null,
      // Wer zuerst untergebracht hat (sperrt das Ziehen) - fuer die Hinweise
      firstSaid: open && current.firstSaid != null ? { name: current.firstBy, at: iso(current.firstSaid) } : null,
      // Bis wann sich festlegen kann, wer schon gezogen hat
      chooseUntil: open ? iso(current.deadline) : null,
      // "Untergebracht" geht erst ab Meeting-Beginn
      canSay: ev.now >= current.meetingAt,
      // Wer in dieser Runde ein Wort hat (ohne das Wort) und ob schon abgehakt ist
      players: open ? current.parts.map((c) => ({ name: c.player, ticked: c.status !== STATUS.open })) : [],
    },
    // Eigene gezogene Auswahl, solange noch kein Wort gewaehlt ist
    draw: draw
      ? {
          options: draw.options,
          redrawsLeft: Math.max(0, RULES.redraws - draw.redraws),
          // Nach dem ersten "Untergebracht": nur noch festlegen, nicht mehr neu ziehen
          locked: current.phase === 'countdown',
        }
      : null,
    canDraw: current.phase === 'pick' && !mine && !draw,
    // Eigenes Wort der laufenden Runde
    mine: mine
      ? { id: mine.id, wordId: mine.wordId, word: mine.word, since: dayOf(mine.started), status: mine.status === STATUS.open ? 'open' : mine.status === STATUS.said ? 'said' : 'missed' }
      : null,
    // Eigene Woerter aus geschlossenen Runden: fuer die eigene Bilanz
    history: countedRounds(ev)
      .reverse()
      .flatMap((r) => r.parts.filter((c) => c.player === me).map((c) => ({ id: c.wordId, term: c.word, date: dayOf(new Date(r.closedAt)), done: c.status === STATUS.said }))),
    targets,
    board: leaderboard(ev, players),
    feed,
  }
}

const newId = (now: Date) => `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const saveChallenge = (store: Store, c: Partial<Challenge>) => store.save('challenges', [c])

const WEEK_END = `Freitag um ${RULES.weekEnd.hour} Uhr`

/** Ziehen und Festlegen geht nur, solange in der Runde noch niemand "Untergebracht" gemeldet hat. */
function requirePicking(ev: Evaluated) {
  if (ev.current.phase === 'closed') throw new HttpError(409, 'round_closed', `Diese Runde ist vorbei. Die nächste beginnt am ${WEEK_END}.`)
  if (ev.current.phase === 'countdown') {
    throw new HttpError(409, 'round_locked', 'In dieser Runde hat schon jemand sein Wort untergebracht – jetzt kann niemand mehr ein Wort ziehen.')
  }
}

/**
 * Woerter, die gezogen werden koennen: gemeinsamer Filter, nie derbe, und
 * keins, das in dieser Runde schon jemand hat oder gerade zur Auswahl hat -
 * so gibt es jedes Wort nur einmal je Runde.
 */
function drawPool(ev: Evaluated, me: string) {
  const taken = new Set<string>()
  for (const c of ev.challenges) {
    if (c.round !== ev.current.id) continue
    if (hasWord(c)) taken.add(c.wordId)
    else if (c.status === STATUS.drawn && c.player !== me) c.options.forEach((id) => taken.add(id))
  }
  return meetingPool(ev.words, ev.filter, DECKS.jw).filter((w) => !taken.has(w.id))
}

/** Was das Team schon versucht hat - untergebrachte Woerter werden seltener gezogen. */
const teamHistory = (ev: Evaluated) =>
  countedRounds(ev).flatMap((r) => r.parts.map((c) => ({ id: c.wordId, done: c.status === STATUS.said })))

/** Drei Woerter ziehen: einmal je Runde, solange das Ziehen offen ist. */
export async function drawWords(store: Store, me: string, now = new Date(), rng = Math.random) {
  const ev = evaluate(await loadGame(store, { words: true }), now)
  if (myDrawOf(ev, me)) return // schon gezogen: die Auswahl steht im Stand
  requirePicking(ev)
  if (myWordOf(ev, me)) throw new HttpError(409, 'has_word', 'Du hast in dieser Runde schon ein Wort.')
  const pool = drawPool(ev, me)
  if (pool.length === 0) {
    throw new HttpError(409, 'empty_pool', 'Kein Wort passt zum Filter des Spiels. Der Besitzer der App kann ihn in den Einstellungen lockern.')
  }
  // Schon einmal gezogen und zurueckgegeben? Dann dieselbe Auswahl wieder -
  // Woerter, die inzwischen jemand anderes hat, werden ersetzt.
  const last = lastDrawOf(ev, me)
  const free = new Set(pool.map((w) => w.id))
  const kept = last ? last.options.filter((id) => free.has(id)) : []
  const options = last
    ? [...kept, ...drawMeeting(pool.filter((w) => !kept.includes(w.id)), teamHistory(ev), last.options, rng)].slice(0, last.options.length)
    : drawMeeting(pool, teamHistory(ev), [], rng)
  await saveChallenge(store, {
    id: newId(now), round: ev.current.id, player: me, status: STATUS.drawn, started: stamp(now), options, redraws: last?.redraws ?? 0,
  })
}

function requireDraw(ev: Evaluated, me: string) {
  const draw = myDrawOf(ev, me)
  if (draw) return draw
  requirePicking(ev)
  if (myWordOf(ev, me)) throw new HttpError(409, 'already_chosen', 'Du hast dein Wort schon festgelegt.')
  throw new HttpError(409, 'no_draw', 'Du hast gerade keine Wörter gezogen.')
}

/** Einmal neu ziehen (RULES.redraws); moeglichst andere Woerter als vorher. */
export async function redrawWords(store: Store, me: string, now = new Date(), rng = Math.random) {
  const ev = evaluate(await loadGame(store, { words: true }), now)
  const draw = requireDraw(ev, me)
  if (ev.current.phase !== 'pick') {
    throw new HttpError(409, 'redraw_locked', 'Neu ziehen geht nicht mehr – das erste Wort ist schon untergebracht. Such dir eins der drei Wörter aus.')
  }
  if (draw.redraws >= RULES.redraws) throw new HttpError(409, 'no_redraw', 'Du hast schon neu gezogen. Such dir eins der drei Wörter aus.')
  const options = drawMeeting(drawPool(ev, me), teamHistory(ev), draw.options, rng)
  await saveChallenge(store, { ...draw, options, redraws: draw.redraws + 1, redrawn: stamp(now) })
}

/** Ein Wort aus der eigenen Auswahl festlegen; danach laesst es sich nicht mehr wechseln. */
export async function chooseWord(store: Store, me: string, wordId: unknown, now = new Date()) {
  const ev = evaluate(await loadGame(store, { words: true }), now)
  const draw = requireDraw(ev, me)
  if (!draw.options.includes(str(wordId))) throw new HttpError(400, 'bad_request', 'Dieses Wort stand nicht zur Auswahl.')
  const word = ev.words.find((w) => w.id === str(wordId))
  if (!word) throw new HttpError(400, 'bad_request', 'Dieses Wort gibt es nicht mehr.')
  if (ev.current.parts.some((c) => c.wordId === word.id)) {
    throw new HttpError(409, 'taken', 'Dieses Wort hat sich gerade jemand anderes geschnappt. Nimm ein anderes.')
  }
  // "Gestartet" bleibt der Zeitpunkt des Ziehens; das Festlegen steht in "Festgelegt".
  await saveChallenge(store, { ...draw, wordId: word.id, word: word.term, status: STATUS.open, chosen: stamp(now) })
}

/** Auswahl zurueckgeben, ohne ein Wort zu nehmen (nur noch fuer aeltere App-Versionen). */
export async function passDraw(store: Store, me: string, now = new Date()) {
  const ev = evaluate(await loadGame(store), now)
  const draw = myDrawOf(ev, me)
  if (!draw) throw new HttpError(409, 'no_challenge', 'Du hast gerade keine Auswahl zum Zurückgeben.')
  await saveChallenge(store, { ...draw, status: STATUS.cancelled, done: stamp(now) })
}

/**
 * Eigenes Wort abhaken. "Untergebracht" geht erst ab Meeting-Beginn - das
 * erste sperrt das Ziehen und startet den Countdown der Runde.
 */
export async function resolveChallenge(store: Store, me: string, said: boolean, now = new Date()) {
  const ev = evaluate(await loadGame(store), now)
  const mine = myWordOf(ev, me)
  if (ev.current.phase === 'closed' || !mine) throw new HttpError(409, 'no_challenge', 'Du hast in dieser Runde kein Wort.')
  if (mine.status !== STATUS.open) throw new HttpError(409, 'already_resolved', 'Du hast schon abgehakt.')
  if (said && now < ev.current.meetingAt) {
    throw new HttpError(409, 'too_early', `„Untergebracht“ geht erst ab Meeting-Beginn (${describeMeetingTime(ev.meeting)}).`)
  }
  await saveChallenge(store, { ...mine, status: said ? STATUS.said : STATUS.missed, done: stamp(now) })
}

/** Tipp abgeben oder aendern, welches Wort ein Kollege untergebracht hat. */
export async function addTip(store: Store, me: string, challengeId: unknown, wordId: unknown, now = new Date()) {
  const ev = evaluate(await loadGame(store, { words: true }), now)
  if (ev.current.phase === 'closed') throw new HttpError(409, 'revealed', 'Diese Runde ist schon aufgelöst.')
  const challenge = ev.current.parts.find((c) => c.id === str(challengeId))
  if (!challenge) throw new HttpError(404, 'not_found', 'Diese Challenge gibt es in der laufenden Runde nicht.')
  if (challenge.player === me) throw new HttpError(400, 'bad_request', 'Auf das eigene Wort kannst du nicht tippen.')
  const word = ev.words.find((w) => w.id === str(wordId))
  if (!word) throw new HttpError(400, 'bad_request', 'Dieses Wort gibt es nicht.')
  await store.save('tips', [{ challengeId: challenge.id, round: challenge.round, player: me, wordId: word.id, word: word.term, time: stamp(now) }])
}

/** Nur fuer den Besitzer: gemeinsamen Wortpool und Meeting-Termin setzen. */
export async function configureGame(store: Store, { filter, meeting }: { filter?: unknown; meeting?: unknown } = {}) {
  const state = await loadGame(store, { words: true })
  const values: Record<string, string> = {}
  if (filter) {
    const clean = cleanMeetingFilter(filter)
    if (meetingPool(state.words, clean, DECKS.jw).length === 0) throw new HttpError(400, 'empty_pool', 'Kein Wort passt zu diesem Filter.')
    values[FILTER_KEY] = JSON.stringify(clean)
  }
  if (meeting) values[TIME_KEY] = JSON.stringify(cleanMeetingTime(meeting))
  await writeSettings(store, values)
}

/** Schliesst eine Runde zum Zeitpunkt `now` (Eintrag in den Einstellungen). */
async function forceClose(store: Store, state: GameState, id: string, now: Date) {
  const entries = [...state.forced, [id, now.getTime()] as const].slice(-CLOSED_KEEP).map(([key, time]) => [key, stamp(new Date(time))])
  await writeSettings(store, { [CLOSED_KEY]: JSON.stringify(Object.fromEntries(entries)) })
}

/**
 * Nur fuer den Besitzer: die laufende Wochenrunde sofort schliessen, z. B.
 * wenn das Meeting ausfaellt oder frueh endet. Wer nicht abgehakt hat, hat
 * nicht geschafft; die naechste Runde beginnt wie immer zum Wochenschluss.
 */
export async function closeRound(store: Store, now = new Date()) {
  const ev = evaluate(await loadGame(store), now)
  if (ev.current.trial) throw new HttpError(409, 'trial_running', 'Gerade läuft eine Proberunde. Beende sie zuerst.')
  if (ev.current.phase === 'closed') throw new HttpError(409, 'round_closed', 'Diese Runde ist schon geschlossen.')
  await forceClose(store, ev, ev.current.id, now)
}

/**
 * Nur fuer den Besitzer: die Wochenrunde neu starten - auch eine schon
 * geschlossene. Alle Challenges und Tipps dieser Runde werden verworfen (sie
 * bleiben fuers Rundenprotokoll gespeichert, zaehlen aber nicht),
 * ein vorzeitiger Schluss wird aufgehoben. Danach koennen alle neu ziehen.
 */
export async function restartRound(store: Store, now = new Date()) {
  const ev = evaluate(await loadGame(store), now)
  if (ev.current.trial) throw new HttpError(409, 'trial_running', 'Gerade läuft eine Proberunde. Beende sie zuerst.')
  const id = ev.current.id
  const challenges = ev.challenges.filter((c) => c.round === id)
  const tips = ev.tips.filter((t) => t.round === id)
  if (challenges.length === 0 && !ev.forced.has(id)) {
    throw new HttpError(409, 'nothing_to_restart', 'In dieser Runde ist noch nichts passiert – es gibt nichts neu zu starten.')
  }
  await store.save('challenges', challenges.map((c) => ({ ...c, voided: true })))
  await store.save('tips', tips.map((t) => ({ ...t, voided: true })))
  if (ev.forced.has(id)) {
    const entries = [...ev.forced].filter(([key]) => key !== id).map(([key, time]) => [key, stamp(new Date(time))])
    await writeSettings(store, { [CLOSED_KEY]: JSON.stringify(Object.fromEntries(entries)) })
  }
}

/**
 * Nur fuer den Besitzer: eine beendete Runde endgueltig loeschen - alle Zuege
 * und Tipps, auch verworfene. Punkte, Verlauf und Protokoll verlieren sie damit.
 */
export async function deleteRound(store: Store, id: unknown, now = new Date()) {
  const ev = evaluate(await loadGame(store), now)
  const round = ev.rounds.get(str(id))
  const known = round && [...ev.challenges, ...(ev.voided?.challenges ?? [])].some((c) => c.round === round.id)
  if (!known) throw new HttpError(404, 'not_found', 'Diese Runde gibt es nicht mehr.')
  if (round.closedAt == null) throw new HttpError(409, 'round_open', 'Diese Runde läuft noch. Löschen kannst du sie, sobald sie beendet ist.')
  await store.remove('tips', { round: round.id })
  await store.remove('challenges', { round: round.id })
  // Ohne ihre Zuege ginge eine frueh beendete Runde sonst wieder auf: Sie bleibt bis zum Ende ihrer Zeit geschlossen.
  if (now < round.end) await forceClose(store, ev, round.id, new Date(round.closedAt))
}

/** Nur fuer den Besitzer: eine Proberunde starten. Die Wochenrunde ruht solange. */
export async function startTrial(store: Store, now = new Date()) {
  const ev = evaluate(await loadGame(store), now)
  if (ev.current.trial) throw new HttpError(409, 'trial_running', 'Es läuft schon eine Proberunde.')
  await writeSettings(store, { [TRIAL_KEY]: trialId(now) })
}

/** Nur fuer den Besitzer: die laufende Proberunde beenden und aufloesen. */
export async function endTrial(store: Store, now = new Date()) {
  const ev = evaluate(await loadGame(store), now)
  if (!ev.current.trial) throw new HttpError(409, 'no_trial', 'Gerade läuft keine Proberunde.')
  await forceClose(store, ev, ev.current.id, now)
}

/**
 * Nur fuer den Besitzer: Zeitprotokoll aller Runden, neueste zuerst - wer wann
 * gezogen, neu gezogen, sich festgelegt, abgehakt und getippt hat. Ohne
 * Woerter; ob ein Tipp richtig war, erst nach der Aufloesung. Zuege einer
 * neu gestarteten Runde erscheinen als verworfen. Aeltere (vor Dezember 2026) kennen den
 * Zeitpunkt des Festlegens nur aus `started` und den des Neuziehens nicht.
 */
export function roundProtocol(ev: Evaluated): ProtocolRound[] {
  const voided = ev.voided ?? { challenges: [], tips: [] }
  const ids = new Set([...ev.challenges, ...voided.challenges].map((c) => c.round))
  if (ev.current.parts.length > 0 || ev.challenges.some((c) => c.round === ev.current.id)) ids.add(ev.current.id)
  const at = (value: string) => (Number.isFinite(ms(value)) ? iso(ms(value)) : null)

  const challengeEvents = (c: Challenge, round: RoundInfo, voidedRow: boolean) => {
    const list: ProtocolEvent[] = []
    const add = (time: string, kind: ProtocolEvent['kind'], extra: Partial<ProtocolEvent> = {}) => {
      const t = at(time)
      if (t) list.push({ at: t, player: c.player, kind, ...(voidedRow ? { voided: true } : {}), ...extra })
    }
    const legacy = !c.chosen && Boolean(c.wordId)
    // Aeltere Zuege: `started` ist der Zeitpunkt des Festlegens, das Ziehen ist nicht erfasst.
    if (legacy) add(c.started, 'chosen', { drawUnknown: true, redraws: c.redraws })
    else add(c.started, 'drawn')
    if (c.redrawn) add(c.redrawn, 'redrawn')
    else if (c.redraws > 0 && !legacy) add(c.started, 'redrawn', { timeUnknown: true })
    if (c.chosen) add(c.chosen, 'chosen')
    if (c.status === STATUS.said) add(c.done, 'said')
    else if (c.status === STATUS.missed) add(c.done, ms(c.done) === round.closedAt ? 'missed_auto' : 'missed')
    else if (c.status === STATUS.cancelled && c.options.length > 0) {
      const lapsed = ms(c.done) === round.closedAt || ms(c.done) === round.firstSaid
      add(c.done, lapsed ? 'lapsed' : 'returned')
    }
    return list
  }

  return [...ids]
    .map((id) => ev.rounds.get(id))
    .filter((round) => round !== undefined)
    .sort((a, b) => b.end.getTime() - a.end.getTime())
    .map((round) => {
      const closed = round.closedAt != null
      const mine = ev.challenges.filter((c) => c.round === round.id)
      const events: ProtocolEvent[] = [
        ...mine.flatMap((c) => challengeEvents(c, round, false)),
        ...voided.challenges.filter((c) => c.round === round.id).flatMap((c) => challengeEvents(c, round, true)),
      ]
      const tipEvents = (tips: Tip[], voidedRow: boolean) =>
        tips
          .filter((t) => t.round === round.id)
          .flatMap((t): ProtocolEvent[] => {
            const time = at(t.time)
            if (!time) return []
            const target = [...mine, ...voided.challenges].find((c) => c.id === t.challengeId)
            return [{
              at: time,
              player: t.player,
              kind: 'tip',
              target: target?.player ?? '?',
              ...(closed && !voidedRow && target ? { correct: t.wordId === target.wordId } : {}),
              ...(voidedRow ? { voided: true } : {}),
            }]
          })
      events.push(...tipEvents(ev.tips, false), ...tipEvents(voided.tips, true))
      if (!round.trial && round.meetingAt) events.push({ at: iso(round.meetingAt), kind: 'meeting' })
      if (round.firstSaid != null) events.push({ at: iso(round.firstSaid), kind: 'first_said', player: round.firstBy, countdown: round.countdown })
      if (round.closedAt != null) events.push({ at: iso(round.closedAt), kind: 'closed', reason: closeReason(round, ev) })
      events.sort((a, b) => ms(a.at) - ms(b.at) || Number(a.kind === 'closed') - Number(b.kind === 'closed'))
      return {
        id: round.id,
        trial: Boolean(round.trial),
        start: iso(round.start),
        end: iso(round.end),
        phase: round.phase,
        restarted: voided.challenges.some((c) => c.round === round.id),
        players: round.parts.map((c) => ({ name: c.player, status: closed ? c.status : c.status === STATUS.open ? 'offen' : 'abgehakt' })),
        events,
      }
    })
}

/** Warum eine Runde geschlossen wurde. */
function closeReason(round: RoundInfo, ev: Evaluated): CloseReason {
  const forced = ev.forced.get(round.id)
  if (forced != null && forced === round.closedAt) return round.trial ? 'trial_ended' : 'owner'
  if (round.countdown && round.firstSaid != null && round.closedAt === round.firstSaid + RULES.tipMinutes * MINUTE) return 'countdown'
  if (round.closedAt === round.end.getTime()) return round.trial ? 'trial_timeout' : 'week_end'
  return 'all_done'
}

/** Nach einem Zug: Aufgeraeumtes speichern, damit nichts ewig "offen" steht. */
export const housekeeping = (store: Store, ev: Evaluated) => store.save('challenges', ev.challenges.filter((c) => c.expired))
