// Woerterbuch: suchen, filtern und den eigenen Stand je Wort. Reine Funktionen.
import { cardKey } from './session.js'
import { MATURE_DAYS } from './stats.js'

export const STAGES = { new: 'neu', learning: 'lernend', mature: 'gefestigt' }

/** Kleinbuchstaben ohne Akzente: "Überlegen" findet man auch mit "uberlegen". */
export const fold = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('de')
    .trim()

/**
 * Stand eines Worts ueber alle Richtungen: neu, solange keine Richtung
 * abgefragt wurde; gefestigt, wenn alle Richtungen gefestigt sind; sonst lernend.
 */
export function stageOf(word, progress, dirs) {
  const entries = dirs.map((d) => progress[cardKey(word.id, d)])
  if (entries.every((e) => !e)) return 'new'
  if (entries.every((e) => e && e.reps >= 2 && e.interval >= MATURE_DAYS)) return 'mature'
  return 'learning'
}

/** Stand einer einzelnen Karte, wie in der Statistik. */
export function cardStage(entry) {
  if (!entry) return 'neu'
  if (entry.reps < 2) return 'lernend'
  return entry.interval < MATURE_DAYS ? 'jung' : 'gefestigt'
}

/**
 * Woerter passend zu Suche, Thema und Stand, alphabetisch. Treffer im Wort
 * kommen vor Treffern nur in Bedeutung oder Erklaerung.
 */
export function searchWords(vocab, { query = '', topic = '', stage = '', progress = {}, dirs = [] } = {}) {
  const q = fold(query)
  const list = vocab
    .filter((w) => !topic || w.topic === topic)
    .filter((w) => !stage || stageOf(w, progress, dirs) === stage)
    .map((w) => {
      if (!q) return { w, rank: 0 }
      const term = fold(w.term)
      if (term.startsWith(q)) return { w, rank: 0 }
      if (term.includes(q)) return { w, rank: 1 }
      if (fold(w.meaning).includes(q) || fold(w.note).includes(q)) return { w, rank: 2 }
      return null
    })
    .filter(Boolean)
  return list
    .sort((a, b) => a.rank - b.rank || a.w.term.localeCompare(b.w.term, 'de', { sensitivity: 'base' }))
    .map((x) => x.w)
}

/** Gibt es das Wort (fast) genau so schon? Fuer die Warnung beim Vorschlagen. */
export const findExact = (vocab, term) => {
  const t = fold(term)
  return t ? vocab.find((w) => fold(w.term) === t) ?? null : null
}
