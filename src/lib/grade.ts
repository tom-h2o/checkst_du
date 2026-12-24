// Lokale Antwortpruefung. Sie entscheidet die eindeutigen Faelle sofort und
// offline; alles andere (Synonyme, Tippfehler) bewertet Claude.

import type { Verdict } from './types.js'

export interface Grade {
  /** null heisst: lokal nicht entscheidbar, Claude fragen. */
  verdict: Verdict | null
  reason?: 'empty' | 'accent' | 'article' | 'typo'
}

const ARTICLES_ES = /^(el|la|los|las|un|una|unos|unas)\s+/
const ARTICLES_EN = /^(the|a|an)\s+/

/** Kleinschreibung, Satzzeichen und Klammerzusaetze entfernen. */
export function normalize(text: unknown) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFC')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[¿?¡!.,;:"“”«»]/g, ' ')
    .replace(/[’`´]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

/** Akzente und Tilde entfernen (á -> a, ñ -> n, ü -> u). */
export const stripAccents = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC')

/** "time; weather" oder "el gato / la gata" -> einzelne gueltige Antworten. */
export function alternatives(expected: unknown) {
  return String(expected ?? '')
    .split(/[\/;,]| o (?=\S)/)
    .map(normalize)
    .filter(Boolean)
}

const core = (text: string, spanish: boolean) =>
  spanish ? text.replace(ARTICLES_ES, '') : text.replace(/^to\s+/, '').replace(ARTICLES_EN, '')

export function levenshtein(a: string, b: string) {
  if (a === b) return 0
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = row
  }
  return prev[b.length]
}

/**
 * Vergleicht die Eingabe des Lernenden mit der Loesung.
 * `spanish`: ob die Antwort Spanisch ist
 */
export function gradeLocal(answer: string, expected: string, { spanish }: { spanish: boolean }): Grade {
  const given = normalize(answer)
  if (!given) return { verdict: 'wrong', reason: 'empty' }
  const options = alternatives(expected)
  if (options.length === 0) return { verdict: null }

  if (options.includes(given)) return { verdict: 'correct' }
  // Die vollstaendige Loesung mit allen Varianten abgetippt.
  if (normalize(expected) === given) return { verdict: 'correct' }

  if (!spanish) {
    // Englisch: "to" und Artikel sind egal.
    if (options.some((o) => core(o, false) === core(given, false))) return { verdict: 'correct' }
    return { verdict: null }
  }

  if (options.some((o) => stripAccents(o) === stripAccents(given))) {
    return { verdict: 'almost', reason: 'accent' }
  }
  if (options.some((o) => core(o, true) === core(given, true))) {
    return { verdict: 'almost', reason: 'article' }
  }
  return { verdict: null }
}

/** Ersatz fuer Claude, wenn die API nicht erreichbar ist. */
export function gradeOffline(answer: string, expected: string, { spanish }: { spanish: boolean }): Grade & { verdict: Verdict } {
  const local = gradeLocal(answer, expected, { spanish })
  if (local.verdict) return { ...local, verdict: local.verdict }
  const given = core(stripAccents(normalize(answer)), spanish)
  const close = alternatives(expected).some((o) => {
    const target = core(stripAccents(o), spanish)
    return target.length >= 5 && levenshtein(given, target) <= (target.length >= 9 ? 2 : 1)
  })
  return close ? { verdict: 'almost', reason: 'typo' } : { verdict: 'wrong' }
}
