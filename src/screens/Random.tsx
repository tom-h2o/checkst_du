import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { deckOf } from '../lib/decks.js'
import { drawOrder } from '../lib/session.js'
import { getState, useStore } from '../lib/store.js'
import { DEFAULT_FILTER, filterOf, filterVocab } from '../lib/filters.js'
import { Button, Icon } from '../components/ui.jsx'
import FlashCard, { type ShownCard } from '../components/FlashCard.jsx'

/**
 * Zufallsmodus: zeigt ein zufaelliges Wort des Stapels zum Stoebern. Jedes
 * Wort kommt einmal pro Durchgang; der Lernstand bleibt unberuehrt.
 */
export default function Random({ onClose }: { onClose: () => void }) {
  const [deck] = useState(() => deckOf(getState().deck))
  const allVocab = useStore((s) => s.data.vocab)
  // Der Filter des Stapels gilt auch hier; er steht fuer die Dauer des Modus fest.
  const [filter] = useState(() => (deck.filters ? filterOf(getState().settings, deck.id) : DEFAULT_FILTER))
  const vocab = useMemo(() => filterVocab(allVocab, filter, deck), [allVocab, filter, deck])
  const claudeOn = useStore((s) => s.data.claude)


  const byId = useMemo(() => new Map(vocab.map((w) => [w.id, w])), [vocab])
  const [order, setOrder] = useState(() => drawOrder(vocab.map((w) => w.id)))
  const [position, setPosition] = useState(0)
  const [revealed, setRevealed] = useState(false)

  const word = byId.get(order[position])

  function next() {
    setRevealed(false)
    if (position + 1 < order.length) return setPosition(position + 1)
    // Durchgang zu Ende: neu mischen, ohne dasselbe Wort direkt zu wiederholen.
    setOrder(drawOrder([...byId.keys()], order[position]))
    setPosition(0)
  }

  const advance = () => (revealed ? next() : setRevealed(true))

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.key !== 'Enter' && event.key !== ' ') || (event.target as Element).closest?.('button')) return
      event.preventDefault()
      advance()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const header = (
    <header className="pt-safe flex items-center justify-between gap-4 px-4 pb-2">
      <button type="button" onClick={onClose} aria-label="Zufallsmodus beenden" className="flex size-10 items-center justify-center rounded-full text-ink-2 active:bg-raised">
        <Icon name="close" />
      </button>
      {word && <span className="text-sm text-ink-3 tabular-nums">{position + 1} / {order.length}</span>}
    </header>
  )

  if (!word) {
    return (
      <div className="fixed inset-0 bg-bg">
        <div className="mx-auto flex h-full max-w-xl flex-col">
          {header}
          <p className="px-6 pt-10 text-center text-ink-2">
            {allVocab.length ? 'Kein Wort passt zum Filter.' : 'In diesem Stapel gibt es noch keine Wörter.'}
          </p>
        </div>
      </div>
    )
  }

  const item: ShownCard = {
    type: 'vocab',
    id: word.id,
    dir: deck.dirs[0],
    word,
    recognize: true,
    side: 'meaning',
    prompt: word.term,
    answer: word.meaning,
    caption: 'Zufallswort',
  }

  return (
    <div className="fixed inset-0 bg-bg">
      <div className="mx-auto flex h-full max-w-xl flex-col">
        {header}

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={word.id}
              initial={{ opacity: 0, x: 28 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -28 }}
              transition={{ duration: 0.2 }}
              // Die ganze Vorderseite ist antippbar; hinten bleiben die Knoepfe der Karte bedienbar.
              onClick={revealed ? undefined : () => setRevealed(true)}
            >
              <FlashCard item={item} result={revealed ? { verdict: 'browse' } : null} claudeOn={claudeOn} deck={deck} />
            </motion.div>
          </AnimatePresence>
        </div>

        <footer className="pb-safe px-5 pt-2">
          <Button className="w-full" variant={revealed ? 'primary' : 'secondary'} onClick={advance}>
            {revealed ? (
              <>
                Nächstes Wort <Icon name="arrow" size={18} />
              </>
            ) : (
              'Bedeutung zeigen'
            )}
          </Button>
        </footer>
      </div>
    </div>
  )
}
