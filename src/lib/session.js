// Kartenauswahl und Lernstand-Fortschreibung. Reine Funktionen ohne
// Seiteneffekte, damit sie sich direkt testen lassen.
import { DEFAULT_EF, schedule } from './sm2.js'
import { normalize } from './grade.js'

export const MODE = { mc: 'MC', type: 'Tippen', flip: 'Umdrehen' }

/** Nach so vielen gewussten Abfragen wechselt eine Karte von MC zum Tippen. */
export const MC_GRADUATION = 2
/** Ab so vielen Fehlern gilt ein Wort als Problemwort. */
export const PROBLEM_ERRORS = 3

export const cardKey = (id, dir) => `${id}|${dir}`

export function shuffle(list, rng = Math.random) {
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
export function drawOrder(ids, avoidFirst, rng = Math.random) {
  const order = shuffle(ids, rng)
  if (order.length > 1 && order[0] === avoidFirst) [order[0], order[1]] = [order[1], order[0]]
  return order
}

/** Zwei Richtungen desselben Worts sollen nicht direkt aufeinander folgen. */
function separateSiblings(items) {
  const out = [...items]
  for (let i = 1; i < out.length; i++) {
    if (out[i].group !== out[i - 1].group) continue
    const swap = out.findIndex((x, j) => j > i && x.group !== out[i].group)
    if (swap > -1) [out[i], out[swap]] = [out[swap], out[i]]
  }
  return out
}

const byUrgency = (a, b) => (a.entry.due < b.entry.due ? -1 : a.entry.due > b.entry.due ? 1 : b.entry.errors - a.entry.errors)

/**
 * Stellt eine Sitzung zusammen: faellige Karten zuerst, dann neue.
 * dirs[0] fragt Wort -> Bedeutung ab (erkennen), dirs[1] die Gegenrichtung.
 * Die Gegenrichtung erscheint erst, wenn das Wort einmal erkannt wurde
 * (erst erkennen, dann selbst bilden).
 *
 * @param {{ dirs: [string, string] }} options  z. B. ['ES-EN', 'EN-ES']
 * @returns {{ items: object[], dueTotal: number, newTotal: number, newAllowed: number }}
 */
export function buildVocabQueue({ vocab, progress, dirs, today, newPerDay, newToday, sessionSize, ignoreNewLimit = false, rng }) {
  const [recognizeDir] = dirs
  const due = []
  const fresh = []
  for (const word of vocab) {
    for (const dir of dirs) {
      const entry = progress[cardKey(word.id, dir)]
      const recognize = dir === recognizeDir
      const item = { type: 'vocab', id: word.id, dir, word, group: word.id, recognize }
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
  const picked = dueSorted.slice(0, sessionSize)
  const room = Math.max(0, sessionSize - picked.length)
  picked.push(...fresh.slice(0, Math.min(room, newAllowed)))

  return {
    items: separateSiblings(picked),
    dueTotal: due.length,
    newTotal: fresh.length,
    newAllowed: Math.min(newAllowed, fresh.length),
  }
}

export const promptOf = (item) => (item.recognize ? item.word.term : item.word.meaning)
export const answerOf = (item) => (item.recognize ? item.word.meaning : item.word.term)

/**
 * Drei falsche Antworten fuer Multiple Choice. Gibt null zurueck, wenn das
 * Sheet noch zu wenige Woerter enthaelt.
 *
 * @param {'samePos' | 'sameTopic'} prefer
 *   Welche Woerter zuerst genommen werden: gleiche Wortart bzw. gleiches
 *   Thema. Nahe liegende Antworten machen die Frage schwerer. Woerter, die im
 *   Sheet als "aehnlich" eingetragen sind, bedeuten fast dasselbe und kommen
 *   nur zum Zug, wenn es sonst zu wenige gibt.
 */
export function distractors(item, vocab, rng = Math.random, prefer = 'samePos') {
  const field = item.recognize ? 'meaning' : 'term'
  const correct = normalize(item.word[field])
  const seen = new Set([correct])
  const pool = []
  for (const w of shuffle(vocab, rng)) {
    const key = normalize(w[field])
    if (!key || seen.has(key)) continue
    seen.add(key)
    pool.push(w)
  }
  if (pool.length < 3) return null
  const term = normalize(item.word.term)
  const names = (w) => (w.similar ?? []).map(normalize)
  const tooClose = (w) => names(item.word).includes(normalize(w.term)) || names(w).includes(term)
  const close = (w) =>
    prefer === 'sameTopic' ? Boolean(w.topic) && w.topic === item.word.topic : Boolean(w.pos) && w.pos === item.word.pos

  const usable = pool.filter((w) => !tooClose(w))
  const ordered = [...usable.filter(close), ...usable.filter((w) => !close(w)), ...pool.filter(tooClose)]
  return ordered.slice(0, 3).map((w) => w[field])
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Macht aus einem Beispielsatz einen Lueckensatz. Sucht das Wort (oder eine
 * seiner mit "/" getrennten Varianten) auch mit kurzer Endung ("Talahons").
 * @returns {{ text: string, match: string } | null}  null, wenn es nicht vorkommt
 */
export function makeCloze(term, sentence) {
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
export function modeFor(item, canMc) {
  const stored = item.entry?.mode
  if (stored === MODE.type) return MODE.type
  return canMc ? MODE.mc : MODE.type
}

/**
 * Schreibt den Lernstand einer Karte nach einer Antwort fort.
 * @param {object|null} entry   bisheriger Stand (null bei neuer Karte)
 * @param {{ id, dir, quality, verdict, mode, word, today, now }} answer
 */
export function applyAnswer(entry, { id, dir, quality, verdict, mode, word, today, now }) {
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
