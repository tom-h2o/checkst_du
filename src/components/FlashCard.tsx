import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motion, useAnimationControls, useReducedMotion, type Transition } from 'framer-motion'
import { claude, needsNetText } from '../lib/api.js'
import WordTags from './WordTags.jsx'
import { normalize } from '../lib/grade.js'
import { PROBLEM_ERRORS } from '../lib/session.js'
import { saveTip, useStore } from '../lib/store.js'
import type { ClaudeResults, Deck, ProgressEntry, Side, Verdict } from '../lib/types.js'
import type { Card } from '../lib/session.js'
import { Icon, Spinner, type IconName } from './ui.jsx'
import SpeakButton from './SpeakButton.jsx'

/** Eine Karte, fertig fuer die Anzeige. */
export interface ShownCard extends Card {
  /** Welche Seite die Antwort ist. */
  side: Side
  prompt: string
  answer: string
  caption?: string
  /** Hilfe unter der Frage (Lueckensatz). */
  clue?: string
  isNew?: boolean
  retry?: boolean
  entry?: ProgressEntry | null
}

export interface CardResult {
  verdict: Verdict | 'self' | 'browse'
  given?: string
  feedback?: string
}

const VERDICT: Record<CardResult['verdict'], { label: string; icon: IconName | null; tone: string } | null> = {
  correct: { label: 'Richtig', icon: 'check', tone: 'bg-good-soft text-good' },
  almost: { label: 'Fast richtig', icon: 'almost', tone: 'bg-warn-soft text-warn' },
  wrong: { label: 'Falsch', icon: 'close', tone: 'bg-bad-soft text-bad' },
  // Ohne Claude laesst sich eine freie Erklaerung nur selbst beurteilen.
  self: { label: 'Vergleiche selbst', icon: null, tone: 'bg-raised text-ink-2' },
  // Nur ansehen (Zufallsmodus): keine Bewertung.
  browse: null,
}

function CardFront({ item, deck }: { item: ShownCard; deck: Deck }) {
  const [showGerman, setShowGerman] = useState(false)
  const german = item.type === 'vocab' ? item.word.hint : ''
  // Das Stichwort selbst ist vorlesbar; die Bedeutung als Frage nicht.
  const promptIsTerm = item.side !== 'term' && !item.clue
  const long = item.prompt.length > 22
  return (
    <>
      <div className="flex items-center justify-between text-xs font-medium text-ink-3">
        <span>{item.caption ?? deck.dirLabel[item.dir]}</span>
        {item.retry ? (
          <span className="rounded-full bg-raised px-2.5 py-1">Nochmal</span>
        ) : item.isNew ? (
          <span className="rounded-full bg-accent-soft px-2.5 py-1 text-ink">Neu</span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col items-center justify-center py-6 text-center">
        <p
          className={`font-serif font-semibold tracking-tight break-words ${long ? 'text-2xl leading-snug' : 'text-4xl'}`}
          lang={promptIsTerm ? deck.termLang : deck.meaningLang}
        >
          {item.prompt}
        </p>
        {promptIsTerm && <SpeakButton text={item.prompt} className="mt-1" />}
        {item.clue && (
          <p className="mt-3 text-sm text-ink-3" lang={deck.meaningLang}>
            {item.clue}
          </p>
        )}
        {item.word.pos && <p className="mt-2 text-sm text-ink-3">{item.word.pos}</p>}
      </div>

      {german && (
        <div className="flex min-h-9 items-center justify-center">
          {showGerman ? (
            <p className="text-ink-2" lang="de">{german}</p>
          ) : (
            <button type="button" onClick={() => setShowGerman(true)} className="rounded-full px-3 py-1.5 text-sm font-medium text-ink-3 active:bg-raised">
              Deutsch zeigen
            </button>
          )}
        </div>
      )}
    </>
  )
}

function CardBack({ item, result, claudeOn, deck }: { item: ShownCard; result: CardResult; claudeOn: boolean; deck: Deck }) {
  const cachedTip = useStore((s) => (item.type === 'vocab' ? s.tips[item.id] : undefined))
  const [example, setExample] = useState<ClaudeResults['sentence'] | null>(null)
  const [busy, setBusy] = useState<'' | 'sentence' | 'mnemonic'>('')
  const [error, setError] = useState('')
  const autoTip = useRef(false)

  const word = item.word
  const verdict = VERDICT[result.verdict]
  const isVocab = item.type === 'vocab'
  const shownExample = example ?? (isVocab && word.ex ? { text: word.ex, gloss: word.exGloss } : null)
  const showTip = cachedTip && result.verdict !== 'correct'

  async function run<A extends 'sentence' | 'mnemonic'>(action: A, payload: Record<string, unknown>, onDone: (result: ClaudeResults[A]) => void) {
    setBusy(action)
    setError('')
    try {
      onDone(await claude(action, { deck: deck.id, ...payload }))
    } catch (err) {
      setError(needsNetText(err))
    } finally {
      setBusy('')
    }
  }

  const newSentence = () =>
    run('sentence', { term: word.term, meaning: word.meaning, pos: word.pos, note: word.note, ex: shownExample?.text ?? '' }, setExample)

  const fetchTip = () =>
    run(
      'mnemonic',
      { term: word.term, meaning: word.meaning, hint: word.hint, pos: word.pos, note: word.note, wrong: result.verdict === 'wrong' ? result.given : '' },
      (r) => saveTip(item.id, r.tip),
    )

  // Wiederholt falsche Woerter bekommen die Eselsbruecke ohne Nachfrage.
  useEffect(() => {
    const repeated = (item.entry?.errors ?? 0) + 1 >= PROBLEM_ERRORS
    if (!isVocab || !claudeOn || cachedTip || autoTip.current) return
    if (result.verdict === 'wrong' && repeated && !item.retry) {
      autoTip.current = true
      fetchTip()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result.verdict])

  const differs = result.given && normalize(result.given) !== normalize(item.answer)

  return (
    <>
      {verdict && (
        <div className={`flex items-center gap-2 self-start rounded-full px-3 py-1.5 text-sm font-semibold ${verdict.tone}`}>
          {verdict.icon && <Icon name={verdict.icon} size={16} />}
          {verdict.label}
        </div>
      )}

      <div className="py-5">
        {isVocab ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <p className="font-serif text-3xl font-semibold tracking-tight break-words" lang={deck.termLang}>{word.term}</p>
              <span className="flex shrink-0">
                <SpeakButton text={word.term} />
              </span>
            </div>
            <p className="mt-1 text-lg text-ink-2" lang={deck.meaningLang}>{word.meaning}</p>
            {word.hint && <p className="text-sm text-ink-3" lang="de">{word.hint}</p>}
            <WordTags word={word} deck={deck} />
            {word.note && <p className="mt-3 text-sm text-ink-2">{word.note}</p>}
          </>
        ) : null}
        {differs && (
          <p className="mt-3 text-sm text-ink-3">
            Deine Antwort: <span className="text-ink-2">{result.given}</span>
          </p>
        )}
        {result.feedback && <p className="mt-2 text-sm text-ink-2">{result.feedback}</p>}
      </div>

      {shownExample && (
        <div className="flex items-start justify-between gap-2 border-t border-line pt-4">
          <div>
            <p lang={deck.termLang}>{shownExample.text}</p>
            <p className="mt-0.5 text-sm text-ink-3" lang={deck.meaningLang}>{shownExample.gloss}</p>
          </div>
          <span className="-mt-1.5 flex shrink-0">
            <SpeakButton text={shownExample.text} />
          </span>
        </div>
      )}

      {showTip && (
        <p className="mt-4 flex gap-2 rounded-2xl bg-accent-soft p-3 text-sm">
          <Icon name="bulb" size={18} className="mt-0.5 shrink-0 text-accent" />
          <span>{cachedTip}</span>
        </p>
      )}

      {isVocab && claudeOn && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={Boolean(busy)} onClick={newSentence} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-medium text-ink-2 active:bg-raised disabled:opacity-50">
            {busy === 'sentence' ? <Spinner size={14} /> : <Icon name="spark" size={16} />} Neuer Beispielsatz
          </button>
          {!showTip && result.verdict !== 'correct' && (
            <button type="button" disabled={Boolean(busy)} onClick={fetchTip} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-medium text-ink-2 active:bg-raised disabled:opacity-50">
              {busy === 'mnemonic' ? <Spinner size={14} /> : <Icon name="bulb" size={16} />} Eselsbrücke
            </button>
          )}
        </div>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
    </>
  )
}

// Mindesthoehe der Karte (min-h-64) und Innenabstand oben + unten (p-6).
const MIN_HEIGHT = 256
const PADDING = 48
const FLIP = { duration: 0.7, ease: [0.45, 0, 0.2, 1] } satisfies Transition

/** Natuerliche Hoehe einer Kartenseite, folgt Aenderungen (z. B. neuer Beispielsatz). */
function useHeight() {
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => setHeight(Math.max(MIN_HEIGHT, el.offsetHeight + PADDING))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, height] as const
}

/**
 * Karteikarte mit Vorder- und Rueckseite. Sobald `result` gesetzt ist, dreht
 * sie sich um, hebt sich dabei kurz an und waechst weich auf die Hoehe der
 * Rueckseite. Mit "Bewegung reduzieren" wird nur sanft ueberblendet.
 */
export default function FlashCard({ item, result, claudeOn, deck }: { item: ShownCard; result: CardResult | null; claudeOn: boolean; deck: Deck }) {
  const flipped = Boolean(result)
  const reduced = useReducedMotion()
  const [frontRef, frontHeight] = useHeight()
  const [backRef, backHeight] = useHeight()
  const height = (flipped ? backHeight : frontHeight) ?? 'auto'

  // Anheben nur beim Umdrehen, nicht wenn die Karte schon offen erscheint.
  const lift = useAnimationControls()
  const wasFlipped = useRef(flipped)
  useEffect(() => {
    if (flipped && !wasFlipped.current && !reduced) {
      lift.start({ scale: [1, 1.05, 1], transition: { duration: FLIP.duration, times: [0, 0.45, 1], ease: 'easeInOut' } })
    }
    wasFlipped.current = flipped
  }, [flipped, reduced, lift])

  const face = 'flip-face flex flex-col rounded-3xl bg-surface p-6 shadow-card'
  const fade = { duration: 0.25 }
  return (
    <div style={{ perspective: 1400 }}>
      <motion.div animate={lift}>
        <motion.div
          className="flip grid"
          // Die Zeile folgt der animierten Hoehe, nicht dem Inhalt der Rueckseite -
          // sonst waere die Karte schon vor dem Drehen gross.
          style={{ gridTemplateRows: '100%' }}
          initial={false}
          animate={{ rotateY: flipped && !reduced ? 180 : 0, height }}
          transition={{ rotateY: FLIP, height: { duration: 0.3, delay: 0.05, ease: 'easeInOut' } }}
        >
          <motion.div
            className={face}
            aria-hidden={flipped}
            style={{ pointerEvents: flipped ? 'none' : 'auto' }}
            initial={false}
            animate={{ opacity: reduced && flipped ? 0 : 1 }}
            transition={fade}
          >
            <div ref={frontRef} className="flex min-h-52 flex-col">
              <CardFront item={item} deck={deck} />
            </div>
          </motion.div>
          <motion.div
            className={`${face} ${reduced ? '' : 'flip-back'}`}
            aria-hidden={!flipped}
            style={{ pointerEvents: flipped ? 'auto' : 'none' }}
            initial={false}
            animate={{ opacity: reduced && !flipped ? 0 : 1 }}
            transition={fade}
          >
            <div ref={backRef} className="flex flex-col">
              {result && <CardBack item={item} result={result} claudeOn={claudeOn} deck={deck} />}
            </div>
          </motion.div>
        </motion.div>
      </motion.div>
    </div>
  )
}
