import { isWinner, type FilterDeck, type FilterWord } from '../lib/filters.js'

/** Kennzeichen eines Worts: Hinweis (z. B. "veraltet") und Jahr der Wahl zum Jugendwort des Jahres. */
export default function WordTags({ word, deck, className = 'mt-2' }: { word: FilterWord; deck: FilterDeck; className?: string }) {
  if (!word.flag && !word.year) return null
  return (
    <span className={`flex flex-wrap gap-1.5 text-xs font-medium text-ink-2 ${className}`}>
      {word.flag && <span className="rounded-full bg-warn-soft px-2.5 py-1 text-warn">{word.flag}</span>}
      {word.year &&
        (isWinner(word, deck) ? (
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-ink">Jugendwort des Jahres {word.year}</span>
        ) : (
          <span className="rounded-full bg-raised px-2.5 py-1">Jugendwort-Auswahl {word.year}</span>
        ))}
    </span>
  )
}
