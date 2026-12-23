// Kartenauswahl und Lernstand-Fortschreibung. Reine Funktionen ohne
// Seiteneffekte, damit sie sich direkt testen lassen.
import { DEFAULT_EF, schedule } from './sm2.js'
import { normalize } from './grade.js'
import type { Deck, Direction, Directions, Mode, Progress, ProgressEntry, Verdict, Word } from './types.js'

export const MODE = { mc: 'MC', type: 'Tippen', flip: 'Umdrehen' } as const satisfies Record<string, Mode>

/** Eine Frage: ein Wort in einer Richtung. */
export interface Card {
  type: 'vocab'
  id: string
  dir: Direction
  word: Word
  /** Das Wort wird gezeigt, die Bedeutung ist gesucht. */
  recognize: boolean
}
interface Queued extends Card {
  /** Karten desselben Worts */
  group: string
}
interface KnownCard extends Queued {
  entry: ProgressEntry
  isNew: false
}
interface FreshCard extends Queued {
  entry: null
  isNew: true
}
/** Karte in der Warteschlange einer Sitzung, mit bisherigem Lernstand. */
export type QueueCard = KnownCard | FreshCard

interface QueueOptions {
  vocab: Word[]
  progress: Progress
  dirs: Directions
  sessionSize: number
  rng?: () => number
}
/** Eine Antwort, wie sie in den Lernstand eingeht. */
export interface Answer {
  id: string
  dir: Direction
  quality: number
  verdict: Verdict | 'self' | 'browse'
  mode: Mode
  word: string
  today: string
  now: string
}

/** Nach so vielen gewussten Abfragen wechselt eine Karte von MC zum Tippen. */
export const MC_GRADUATION = 2
/** Ab so vielen Fehlern gilt ein Wort als Problemwort. */
export const PROBLEM_ERRORS = 3
/** Nach so vielen richtigen Antworten in Folge ist es keins mehr. */
export const PROBLEM_CLEARED = 3

/**
 * Problemkarte: oft falsch und seither nicht sicher gewusst. `reps` zaehlt
 * die richtigen Antworten in Folge (SM-2 setzt sie bei Fehlern auf 0).
 */
export const isProblem = (entry: Pick<ProgressEntry, 'errors' | 'reps'> | null | undefined) =>
  entry != null && entry.errors >= PROBLEM_ERRORS && (entry.reps ?? 0) < PROBLEM_CLEARED

export const cardKey = (id: string, dir: Direction) => `${id}|${dir}`

export function shuffle<T>(list: T[], rng = Math.random) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Zufaellige Reihenfolge fuer den Zufallsmodus. `avoidFirst` ist das zuletzt
 * gezeigte Wort: Es steht im neuen Durchgang nicht an erster Stelle.
 */
export function drawOrder(ids: string[], avoidFirst?: string, rng = Math.random) {
  const order = shuffle(ids, rng)
  if (order.length > 1 && order[0] === avoidFirst) [order[0], order[1]] = [order[1], order[0]]
  return order
}

/**
 * Zufallszahlen aus einem Text (z. B. Datum und Name): gleicher Text,
 * gleiche Folge. So bleibt die Reihenfolge neuer Karten ueber den Tag stabil.
 */
export function seededRng(text: string) {
  let h = 2166136261
  for (const ch of String(text)) h = Math.imul(h ^ ch.codePointAt(0)!, 16777619)
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Benachbarte Eintraege mit gleichem Schluessel auseinanderschieben, soweit moeglich. */
function separateBy<T>(items: T[], keyOf: (item: T) => string) {
  const out = [...items]
  for (let i = 1; i < out.length; i++) {
    const key = keyOf(out[i])
    if (!key || key !== keyOf(out[i - 1])) continue
    const swap = out.findIndex((x, j) => j > i && keyOf(x) !== key)
    if (swap > -1) [out[i], out[swap]] = [out[swap], out[i]]
  }
  return out
}

/**
 * Gemischte Liste so umordnen, dass kein Thema zweimal direkt hintereinander
 * kommt, wo das moeglich ist. Nimmt jeweils die naechste Karte mit anderem
 * Thema; droht ein Thema am Ende uebrig zu bleiben, kommt es vorher dran.
 */
function spreadTopics<T extends Queued>(items: T[]) {
  const topicOf = (x: T) => x.word.topic || `#${x.id}`
  const rest = [...items]
  const left = new Map<string, number>()
  for (const x of rest) left.set(topicOf(x), (left.get(topicOf(x)) ?? 0) + 1)
  const out: T[] = []
  while (rest.length) {
    const prev = out.length ? topicOf(out[out.length - 1]) : null
    const [top, count] = [...left].reduce((a, b) => (b[1] > a[1] ? b : a))
    let i: number
    if (count * 2 > rest.length && top !== prev) i = rest.findIndex((x) => topicOf(x) === top)
    else i = rest.findIndex((x) => topicOf(x) !== prev)
    if (i < 0) i = 0
    const [x] = rest.splice(i, 1)
    left.set(topicOf(x), left.get(topicOf(x))! - 1)
    out.push(x)
  }
  return out
}

/** Zwei Richtungen desselben Worts sollen nicht direkt aufeinander folgen. */
const separateSiblings = (items: QueueCard[]) => separateBy(items, (x) => x.group)

/**
 * Reihenfolge neuer Karten: zuerst Gegenrichtungen schon erkannter Woerter,
 * dann ganz neue Woerter; jeweils gemischt und nach Thema entzerrt.
 */
function orderFresh(fresh: FreshCard[], rng: () => number) {
  const spread = (list: FreshCard[]) => spreadTopics(shuffle(list, rng))
  return [...spread(fresh.filter((x) => !x.recognize)), ...spread(fresh.filter((x) => x.recognize))]
}

const byUrgency = (a: KnownCard, b: KnownCard) => (a.entry.due < b.entry.due ? -1 : a.entry.due > b.entry.due ? 1 : b.entry.errors - a.entry.errors)

/**
 * Stellt eine Sitzung zusammen: faellige Karten zuerst, dann neue.
 * dirs[0] fragt Wort -> Bedeutung ab (erkennen), dirs[1] die Gegenrichtung.
 * Die Gegenrichtung erscheint erst, wenn das Wort einmal erkannt wurde
 * (erst erkennen, dann selbst bilden).
 *
 * Neue Karten kommen nicht in der Reihenfolge des Anlegens, sondern gemischt
 * (siehe orderFresh). `seed` (z. B. Name des Nutzers) und `today` legen die
 * Mischung fest: Sie bleibt ueber den Tag gleich und ist je Person anders.
 */
export function buildVocabQueue(
  { vocab, progress, dirs, today, newPerDay, newToday, sessionSize, ignoreNewLimit = false, seed = '', rng }:
    QueueOptions & { today: string; newPerDay: number; newToday: number; ignoreNewLimit?: boolean; seed?: string },
) {
  const [recognizeDir] = dirs
  const due: KnownCard[] = []
  const fresh: FreshCard[] = []
  for (const word of vocab) {
    for (const dir of dirs) {
      const entry = progress[cardKey(word.id, dir)]
      const recognize = dir === recognizeDir
      const item: Queued = { type: 'vocab', id: word.id, dir, word, group: word.id, recognize }
      if (entry) {
        if (entry.due <= today) due.push({ ...item, entry, isNew: false })
      } else if (recognize || (progress[cardKey(word.id, recognizeDir)]?.reps ?? 0) >= 1) {
        fresh.push({ ...item, entry: null, isNew: true })
      }
    }
  }

  // Gleich dringende Karten nicht immer in derselben Reihenfolge zeigen.
  const dueSorted = shuffle(due, rng).sort(byUrgency)
  const newAllowed = ignoreNewLimit ? fresh.length : Math.max(0, newPerDay - newToday)
  const freshOrdered = orderFresh(fresh, seededRng(`${today}|${seed}`))
  const picked: QueueCard[] = dueSorted.slice(0, sessionSize)
  const room = Math.max(0, sessionSize - picked.length)
  picked.push(...freshOrdered.slice(0, Math.min(room, newAllowed)))

  return {
    items: separateSiblings(picked),
    dueTotal: due.length,
    newTotal: fresh.length,
    newAllowed: Math.min(newAllowed, fresh.length),
  }
}

/**
 * Sitzung "Problemwoerter ueben": alle Problemkarten in beiden Richtungen,
 * auch noch nicht faellige; die mit den meisten Fehlern zuerst.
 */
export function buildProblemQueue({ vocab, progress, dirs, sessionSize, rng }: QueueOptions) {
  const [recognizeDir] = dirs
  const items: KnownCard[] = []
  for (const word of vocab) {
    for (const dir of dirs) {
      const entry = progress[cardKey(word.id, dir)]
      if (!isProblem(entry)) continue
      items.push({ type: 'vocab', id: word.id, dir, word, group: word.id, recognize: dir === recognizeDir, entry, isNew: false })
    }
  }
  const sorted = shuffle(items, rng).sort((a, b) => b.entry.errors - a.entry.errors)
  return { items: separateSiblings(sorted.slice(0, sessionSize)), total: items.length }
}

export const promptOf = (item: Card) => (item.recognize ? item.word.term : item.word.meaning)
export const answerOf = (item: Card) => (item.recognize ? item.word.meaning : item.word.term)

/**
 * Drei falsche Antworten fuer Multiple Choice. Gibt null zurueck, wenn das
 * Woerterbuch noch zu wenige Woerter enthaelt.
 *
 * `prefer`:
 *   Welche Woerter zuerst genommen werden: gleiche Wortart bzw. gleiches
 *   Thema. Nahe liegende Antworten machen die Frage schwerer. Woerter, die im
 *   Woerterbuch als "aehnlich" eingetragen sind, bedeuten fast dasselbe und kommen
 *   nur zum Zug, wenn es sonst zu wenige gibt.
 */
export function distractors(item: Pick<Card, 'word' | 'recognize'>, vocab: Word[], rng = Math.random, prefer: Deck['distractors'] = 'samePos') {
  const field = item.recognize ? 'meaning' : 'term'
  const correct = normalize(item.word[field])
  const seen = new Set([correct])
  const pool: Word[] = []
  for (const w of shuffle(vocab, rng)) {
    const key = normalize(w[field])
    if (!key || seen.has(key)) continue
    seen.add(key)
    pool.push(w)
  }
  if (pool.length < 3) return null
  const term = normalize(item.word.term)
  const names = (w: Word) => (w.similar ?? []).map(normalize)
  const tooClose = (w: Word) => names(item.word).includes(normalize(w.term)) || names(w).includes(term)
  const close = (w: Word) =>
    prefer === 'sameTopic' ? Boolean(w.topic) && w.topic === item.word.topic : Boolean(w.pos) && w.pos === item.word.pos

  const usable = pool.filter((w) => !tooClose(w))
  const ordered = [...usable.filter(close), ...usable.filter((w) => !close(w)), ...pool.filter(tooClose)]
  return ordered.slice(0, 3).map((w) => w[field])
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Macht aus einem Beispielsatz einen Lueckensatz. Sucht das Wort (oder eine
 * seiner mit "/" getrennten Varianten) auch mit kurzer Endung ("Talahons").
 * Ergebnis: null, wenn es nicht vorkommt.
 */
export function makeCloze(term: string, sentence: string) {
  for (const variant of String(term ?? '').split('/').map((t) => t.trim()).filter(Boolean)) {
    const pattern = new RegExp(`(^|[^\\p{L}\\p{N}])(${escapeRegex(variant)}[\\p{L}]*)`, 'giu')
    for (const m of String(sentence ?? '').matchAll(pattern)) {
      if (m[2].length > variant.length + 2) continue // z. B. "Fit" in "Fitness"
      const start = m.index + m[1].length
      return { text: `${sentence.slice(0, start)}_____${sentence.slice(start + m[2].length)}`, match: m[2] }
    }
  }
  return null
}

/** Modus einer Karte in dieser Sitzung. */
export function modeFor(item: { entry?: Pick<ProgressEntry, 'mode'> | null }, canMc: boolean): Mode {
  const stored = item.entry?.mode
  if (stored === MODE.type) return MODE.type
  return canMc ? MODE.mc : MODE.type
}

/**
 * Schreibt den Lernstand einer Karte nach einer Antwort fort.
 * `entry`: bisheriger Stand (null bei neuer Karte)
 */
export function applyAnswer(entry: ProgressEntry | null, { id, dir, quality, verdict, mode, word, today, now }: Answer): ProgressEntry {
  const base = entry ?? { interval: 0, ef: DEFAULT_EF, reps: 0, errors: 0, total: 0, correct: 0 }
  const next = schedule(base, quality, today)
  const known = quality >= 3
  const graduated = mode === MODE.mc && next.reps >= MC_GRADUATION
  return {
    id,
    dir,
    ...next,
    last: !known ? 'falsch' : verdict === 'almost' ? 'fast richtig' : 'richtig',
    errors: base.errors + (known ? 0 : 1),
    mode: graduated ? MODE.type : mode,
    total: base.total + 1,
    correct: base.correct + (known ? 1 : 0),
    ts: now,
    word,
  }
}
