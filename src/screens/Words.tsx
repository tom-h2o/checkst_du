// Woerterbuch: alle Woerter zum Nachschlagen, mit Suche, Filtern und dem
// eigenen Stand. Zeigt immer alle Woerter, auch derbe - markiert.
import { useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useStore } from '../lib/store.js'
import { deckOf } from '../lib/decks.js'
import { isCrude, topicsOf } from '../lib/filters.js'
import { STAGES, cardStage, searchWords, stageOf, type Stage } from '../lib/dictionary.js'
import type { Deck, Progress, Word } from '../lib/types.js'
import { cardKey } from '../lib/session.js'
import { formatDay } from '../lib/dates.js'
import { Icon, Section, Segmented } from '../components/ui.jsx'

const SAFE_TOP = 'max(env(safe-area-inset-top), 0.75rem)' // wie .pt-safe
import FlashCard, { type ShownCard } from '../components/FlashCard.jsx'

const STAGE_TONE: Record<Stage, string> = {
  new: 'bg-raised text-ink-2',
  learning: 'bg-accent-soft text-ink',
  mature: 'bg-good-soft text-good',
}

function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${STAGE_TONE[stage]}`}>{STAGES[stage]}</span>
}

function Detail({ word, deck, vocab, progress, onOpen, onClose }: {
  word: Word
  deck: Deck
  vocab: Word[]
  progress: Progress
  onOpen: (word: Word) => void
  onClose: () => void
}) {
  const claudeOn = useStore((s) => s.data.claude)

  const similar = word.similar
    .map((term) => vocab.find((w) => w.term.toLocaleLowerCase('de') === term.toLocaleLowerCase('de')) ?? { term })
  const item: ShownCard = {
    type: 'vocab', id: word.id, dir: deck.dirs[0], word, recognize: true,
    side: 'meaning', prompt: word.term, answer: word.meaning, caption: 'Wörterbuch',
  }

  return (
    <motion.div
      className="fixed inset-0 z-40 bg-bg"
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.18 }}
    >
      <div className="mx-auto flex h-full max-w-xl flex-col">
        <header className="pt-safe flex items-center gap-2 px-4 pb-2">
          <button type="button" onClick={onClose} aria-label="Zurück zur Wortliste" className="flex size-10 items-center justify-center rounded-full text-ink-2 active:bg-raised">
            <Icon name="arrow" className="rotate-180" />
          </button>
          <span className="text-sm text-ink-3">Wörterbuch</span>
        </header>
        <div className="pb-safe min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-3">
          <FlashCard key={word.id} item={item} result={{ verdict: 'browse' }} claudeOn={claudeOn} deck={deck} />

          {similar.length > 0 && (
            <Section title="Ähnliche Wörter">
              <div className="flex flex-wrap gap-2">
                {similar.map((s) =>
                  'id' in s ? (
                    <button key={s.term} type="button" onClick={() => onOpen(s)} className="min-h-10 rounded-full bg-accent-soft px-4 text-sm font-medium text-ink active:opacity-80">
                      {s.term}
                    </button>
                  ) : (
                    <span key={s.term} className="flex min-h-10 items-center rounded-full bg-raised px-4 text-sm text-ink-2">{s.term}</span>
                  ),
                )}
              </div>
            </Section>
          )}

          <Section title="Dein Lernstand">
            <ul className="divide-y divide-line">
              {deck.dirs.map((dir) => {
                const entry = progress[cardKey(word.id, dir)]
                return (
                  <li key={dir} className="flex items-baseline justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="text-sm text-ink-2">{deck.dirLabel[dir]}</span>
                    <span className="text-right text-sm">
                      <span className="font-medium">{cardStage(entry)}</span>
                      {entry?.due && <span className="block text-xs text-ink-3">fällig {formatDay(entry.due, { weekday: 'short', day: 'numeric', month: 'short' })}</span>}
                      {entry && entry.errors > 0 && <span className="block text-xs text-ink-3">{entry.errors}× falsch</span>}
                    </span>
                  </li>
                )
              })}
            </ul>
          </Section>
        </div>
      </div>
    </motion.div>
  )
}

export default function Words({ footer, header }: {
  header?: ReactNode
  /** Platz unter der Liste, z. B. fuer "Wort vorschlagen". */
  footer?: (ctx: { query: string; results: Word[]; openWord: (word: Word) => void }) => ReactNode
}) {
  const vocab = useStore((s) => s.data.vocab)
  const progress = useStore((s) => s.progress)
  const deck = deckOf(useStore((s) => s.deck))
  const [query, setQuery] = useState('')
  const [topic, setTopic] = useState('')
  const [stage, setStage] = useState<Stage | ''>('')
  const [open, setOpen] = useState<Word | null>(null)

  const topics = useMemo(() => topicsOf(vocab), [vocab])
  const results = useMemo(
    () => searchWords(vocab, { query, topic, stage, progress, dirs: deck.dirs }),
    [vocab, query, topic, stage, progress, deck],
  )

  return (
    <div className="space-y-4 pb-2">
      {/* Deckt beim Scrollen den Bereich unter der Statusleiste ab (den oberen
          Innenabstand der Seite), damit die Liste nicht ueber der Suche durchscheint. */}
      <div aria-hidden="true" className="sticky z-20 -mx-5 bg-bg" style={{ top: `calc(-1 * ${SAFE_TOP})`, height: SAFE_TOP, marginTop: `calc(-1 * ${SAFE_TOP})`, marginBottom: `calc(-1 * ${SAFE_TOP})` }} />
      <header className="pt-2">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Wörter</h1>
        <p className="text-sm text-ink-3">{vocab.length} Wörter zum Nachschlagen</p>
        {header}
      </header>

      {/* Suche und Filter bleiben beim Scrollen oben stehen. */}
      <div className="sticky top-0 z-10 -mx-5 space-y-3 bg-bg px-5 pt-1 pb-3 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-4 after:bg-gradient-to-b after:from-bg after:to-transparent">
        <label className="relative block">
          <span className="sr-only">Wort suchen</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Wort oder Bedeutung suchen"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"
          />
        </label>
        <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" role="group" aria-label="Thema">
          {['', ...topics].map((t) => (
            <button
              key={t || 'alle'}
              type="button"
              aria-pressed={topic === t}
              onClick={() => setTopic(t)}
              className={`min-h-9 shrink-0 rounded-full px-3.5 text-sm font-medium whitespace-nowrap ${topic === t ? 'bg-accent text-accent-ink' : 'bg-raised text-ink-2'}`}
            >
              {t || 'Alle Themen'}
            </button>
          ))}
        </div>
        <Segmented
          label="Stand"
          value={stage}
          onChange={setStage}
          options={[{ value: '', label: 'Alle' }, { value: 'new', label: 'Neu' }, { value: 'learning', label: 'Lernend' }, { value: 'mature', label: 'Gefestigt' }]}
        />
      </div>

      {results.length > 0 ? (
        <section className="rounded-3xl bg-surface px-2 py-1 shadow-card">
          <p className="sr-only" aria-live="polite">{results.length} Treffer</p>
          <ul className="divide-y divide-line">
            {results.map((w) => (
              <li key={w.id}>
                <button type="button" onClick={() => setOpen(w)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left active:bg-raised">
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2">
                      <span className="font-serif text-lg font-semibold" lang="de">{w.term}</span>
                      {w.flag && (
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${isCrude(w) ? 'bg-bad-soft text-bad' : 'bg-warn-soft text-warn'}`}>{w.flag}</span>
                      )}
                    </span>
                    <span className="line-clamp-2 text-sm text-ink-2">{w.meaning}</span>
                  </span>
                  <StageBadge stage={stageOf(w, progress, deck.dirs)} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="px-1 text-ink-2">{query ? `Nichts gefunden für „${query.trim()}“.` : 'Kein Wort passt zu diesen Filtern.'}</p>
      )}

      {footer?.({ query, results, openWord: setOpen })}

      <AnimatePresence>
        {open && (
          <Detail key="detail" word={open} deck={deck} vocab={vocab} progress={progress} onOpen={setOpen} onClose={() => setOpen(null)} />
        )}
      </AnimatePresence>
    </div>
  )
}
