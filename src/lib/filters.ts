// Welche Woerter eines Stapels gelernt werden: Auswahl, Themen, Ausblenden
// derber Woerter. Gilt fuer Lernsitzung, Zufallsmodus und die Zahlen auf der
// Startseite; die Statistik zeigt immer den ganzen Stapel.
import { normalize } from './grade.js'
import type { Deck, Selection, Word } from './types.js'

export interface Filter {
  selection: Selection
  topics: string[]
  hideCrude: boolean
}
/** Was der Filter von einem Wort und einem Stapel wissen muss. */
export type FilterWord = Pick<Word, 'term'> & Partial<Pick<Word, 'topic' | 'year' | 'flag'>>
export type FilterDeck = Pick<Deck, 'winners'>

/** Der Teil der Einstellungen, der je Stapel abweichen kann. */
interface DeckSettings {
  newPerDay: number
  newPerDayByDeck?: Record<string, number>
}

export const DEFAULT_FILTER: Filter = {
  selection: 'all', // all | year (Auswahl zum Jugendwort des Jahres) | winner (nur Gewinner)
  topics: [], // leer = alle Themen
  hideCrude: false,
}

export const filterOf = (settings: { filters?: Record<string, Partial<Filter>> }, deckId: string): Filter => ({ ...DEFAULT_FILTER, ...settings.filters?.[deckId] })

/** Neue Karten pro Tag gelten je Stapel; ohne eigenen Wert der allgemeine. */
export const newPerDayOf = (settings: DeckSettings, deckId: string) => settings.newPerDayByDeck?.[deckId] ?? settings.newPerDay

/** Ob ein Wort Jugendwort des Jahres war (nicht nur in der Auswahl). */
export function isWinner(word: Pick<Word, 'term'>, deck: FilterDeck) {
  if (!deck.winners) return false
  const term = normalize(word.term)
  return Object.keys(deck.winners).some((w) => normalize(w) === term)
}

export const isCrude = (word: Partial<Pick<Word, 'flag'>>) => /derb|sexuell|sexistisch|abwertend/i.test(word.flag ?? '')

/** Themen des Stapels, die haeufigsten zuerst. */
export function topicsOf(vocab: Partial<Pick<Word, 'topic'>>[]) {
  const count = new Map<string, number>()
  for (const w of vocab) if (w.topic) count.set(w.topic, (count.get(w.topic) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'de')).map(([topic]) => topic)
}

/** Ausgewaehlte Themen, die es noch gibt; leer heisst: alle. */
export const activeTopics = (filter: Pick<Filter, 'topics'>, vocab: Partial<Pick<Word, 'topic'>>[]) => {
  const known = new Set(vocab.map((w) => w.topic))
  return filter.topics.filter((t) => known.has(t))
}

export function filterVocab<W extends FilterWord>(vocab: W[], filter: Filter, deck: FilterDeck): W[] {
  const topics = new Set(activeTopics(filter, vocab))
  return vocab.filter((w) => {
    if (filter.selection === 'year' && !String(w.year ?? '').trim()) return false
    if (filter.selection === 'winner' && !isWinner(w, deck)) return false
    if (topics.size && !topics.has(w.topic ?? '')) return false
    if (filter.hideCrude && isCrude(w)) return false
    return true
  })
}

export const filterActive = (filter: Filter, vocab: Word[]) =>
  filter.selection !== 'all' || activeTopics(filter, vocab).length > 0 || filter.hideCrude

/** Kurze Beschreibung fuer die Startseite, z. B. "Nur Gewinner · 2 Themen". */
export function describeFilter(filter: Filter, vocab: Word[]) {
  const parts: string[] = []
  if (filter.selection === 'year') parts.push('Jugendwort-Auswahl')
  if (filter.selection === 'winner') parts.push('Nur Jugendwörter des Jahres')
  const topics = activeTopics(filter, vocab)
  if (topics.length === 1) parts.push(topics[0])
  if (topics.length > 1) parts.push(`${topics.length} Themen`)
  if (filter.hideCrude) parts.push('ohne derbe Wörter')
  return parts.join(' · ')
}
