import { useEffect, useRef, useState, type FormEvent } from 'react'
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'framer-motion'
import { claude } from '../lib/api.js'
import { today } from '../lib/dates.js'
import { deckOf } from '../lib/decks.js'
import { gradeLocal, gradeOffline } from '../lib/grade.js'
import { QUALITY, schedule } from '../lib/sm2.js'
import {
  MODE, answerOf, buildProblemQueue, buildVocabQueue, distractors, makeCloze, modeFor, promptOf, shuffle,
  type QueueCard,
} from '../lib/session.js'
import { getState, recordAnswer, useStore } from '../lib/store.js'
import { DEFAULT_FILTER, filterOf, filterVocab, newPerDayOf } from '../lib/filters.js'
import { Button, Icon, Meter, Spinner } from '../components/ui.jsx'
import { useSpeak } from '../components/SpeakButton.jsx'
import { prefetchAudio } from '../lib/audio.js'
import FlashCard, { type CardResult, type ShownCard } from '../components/FlashCard.jsx'
import { useVisibleArea } from '../lib/useVisibleArea.js'
import type { Deck, Mode, StartOptions, Word } from '../lib/types.js'

/** Eine Karte der Sitzung: fertig fuer die Anzeige, samt Abfrageart. */
type SessionCard = QueueCard & ShownCard & {
  mode: Mode
  storedMode: Mode
  label: string
  options: string[] | null
  /** Zaehlt statt `answer` als richtig (Lueckensatz). */
  accept?: string
}

interface SessionStats {
  answered: number
  correct: number
  missed: { key: string; label: string; meaning: string }[]
}

/** Eine falsch beantwortete Karte kommt nach so vielen anderen Karten wieder. */
const RETRY_GAP = 3
const LOCAL_FEEDBACK: Record<string, string> = {
  accent: 'Achte auf die Akzente.',
  article: 'Der Artikel gehört dazu.',
  typo: 'Kleiner Tippfehler.',
}

/** Ergaenzt eine Karte um alles, was die Anzeige braucht. */
function prepare(item: QueueCard, vocab: Word[], deck: Deck, flip: boolean): SessionCard {
  const wrong = flip || item.entry?.mode === MODE.type ? null : distractors(item, vocab, Math.random, deck.distractors)
  // storedMode kommt in den Lernstand; beim Umdrehen bleibt dort die bisherige Abfrageart stehen.
  const storedMode = flip ? (item.entry?.mode as Mode | undefined) || MODE.mc : modeFor(item, Boolean(wrong))
  const mode = flip ? MODE.flip : storedMode
  const side = item.recognize ? 'meaning' : 'term' // welche Seite der Karte die Antwort ist
  const card: SessionCard = {
    ...item,
    mode,
    storedMode,
    prompt: promptOf(item),
    answer: answerOf(item),
    side,
    label: item.word.term,
    options: mode === MODE.mc ? shuffle([answerOf(item), ...wrong!]) : null,
  }

  // Lueckensatz: bei jeder zweiten Abfrage steht statt der Bedeutung der
  // Beispielsatz mit Luecke da, die Fassung in Standarddeutsch als Hilfe.
  const cloze =
    deck.cloze && side === 'term' && mode !== MODE.mc && (item.entry?.reps ?? 0) % 2 === 1
      ? makeCloze(item.word.term, item.word.ex)
      : null
  if (!cloze) return card
  return {
    ...card,
    prompt: cloze.text,
    clue: item.word.exGloss,
    caption: 'Lückensatz',
    // Auch die im Satz gebeugte Form zaehlt als richtig.
    accept: `${item.word.term} / ${cloze.match}`,
  }
}

/** Sprache der Antwortseite einer Karte (fuer Eingabefeld und Auswahl). */
const answerLang = (item: SessionCard, deck: Deck) => (item.side === 'term' ? deck.termLang : deck.meaningLang)

function buildQueue({ kind, extraNew }: StartOptions) {
  const { data, progress, days, settings, deck: deckId, me } = getState()
  const deck = deckOf(deckId)
  const date = today()
  const filter = deck.filters ? filterOf(settings, deck.id) : DEFAULT_FILTER
  const vocab = filterVocab(data.vocab, filter, deck)
  // Falsche Antworten duerfen aus allen Woertern kommen, nur derbe bleiben weg, wenn ausgeblendet.
  const pool = filterVocab(data.vocab, { ...DEFAULT_FILTER, hideCrude: filter.hideCrude }, deck)
  if (kind === 'problems') {
    // Wie die Statistik: ganzer Stapel, ohne Filter.
    const { items } = buildProblemQueue({ vocab: data.vocab, progress, dirs: deck.dirs, sessionSize: settings.sessionSize })
    return items.map((item) => prepare(item, pool, deck, settings.flipDecks.includes(deck.id)))
  }
  const queue = buildVocabQueue({
    vocab,
    progress,
    dirs: deck.dirs,
    today: date,
    newPerDay: newPerDayOf(settings, deck.id),
    newToday: days[date]?.newCards ?? 0,
    sessionSize: settings.sessionSize,
    ignoreNewLimit: Boolean(extraNew),
    seed: me?.name ?? '',
  })
  return queue.items.map((item) => prepare(item, pool, deck, settings.flipDecks.includes(deck.id)))
}

const formatInterval = (days: number) =>
  days < 30 ? `${days} ${days === 1 ? 'Tag' : 'Tage'}` : `${Math.round(days / 30)} Mon.`

// Erklaerung ueber den Bewertungsknoepfen: die ersten paar Male offen, danach
// auf Wunsch. Gezaehlt wird je Geraet.
const HELP_KEY = 'checkstdu.ratingHelp'
const HELP_TIMES = 3

function readHelpCount() {
  try {
    return Number(localStorage.getItem(HELP_KEY)) || 0
  } catch {
    return 0
  }
}

function RatingHelp({ again, suggested }: { again: boolean; suggested: boolean }) {
  const [open, setOpen] = useState(() => readHelpCount() < HELP_TIMES)
  const counted = useRef(false) // je Karte nur einmal zaehlen, auch wenn der Effekt doppelt laeuft
  useEffect(() => {
    if (counted.current) return
    counted.current = true
    try {
      localStorage.setItem(HELP_KEY, String(readHelpCount() + 1))
    } catch {
      // ohne Speicher bleibt die Erklaerung eben offen
    }
  }, [])
  return (
    <div className="text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="font-medium text-ink-2">Wann soll das Wort wiederkommen?</p>
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="min-h-9 shrink-0 px-1 font-medium text-accent">
          {open ? 'Ausblenden' : 'Was heißt das?'}
        </button>
      </div>
      {open && (
        <p className="mb-1 text-ink-3">
          Unter jedem Knopf steht, in wie vielen Tagen die Karte wieder drankommt. Wusstest du es sicher, nimm „Gut“ oder
          „Leicht“ – dann siehst du das Wort seltener. War es knapp, nimm „Schwer“, dann kommt es bald wieder.
          {again && ' „Nochmal“ fragt es außerdem gleich in dieser Sitzung noch einmal ab.'}
          {suggested && ' Der hervorgehobene Knopf ist der Vorschlag der App.'}
        </p>
      )}
    </div>
  )
}

function RatingButton({ label, hint, primary, onClick }: { label: string; hint?: string; primary?: boolean; onClick: () => void }) {
  return (
    <Button variant={primary ? 'primary' : 'secondary'} className="min-w-0 flex-1 basis-0 flex-col !gap-0 !px-1 py-2" onClick={onClick}>
      <span>{label}</span>
      {hint && <span className="text-xs font-normal whitespace-nowrap opacity-75">{hint}</span>}
    </Button>
  )
}

interface SessionProps {
  options: StartOptions
  onClose: () => void
  onRestart: (options: StartOptions) => void
}

function Summary({ stats, options, onClose, onRestart }: SessionProps & { stats: SessionStats }) {
  const more = buildQueue(options).length
  const empty = stats.answered === 0
  return (
    <div className="pt-safe pb-safe mx-auto flex h-full max-w-xl flex-col px-6">
      <div className="flex flex-1 flex-col justify-center">
        <h1 className="font-serif text-4xl font-semibold tracking-tight">{empty ? 'Nichts zu tun' : 'Geschafft'}</h1>
        <p className="mt-2 text-lg text-ink-2">
          {empty
            ? 'Im Moment ist hier nichts fällig.'
            : `${stats.answered} ${stats.answered === 1 ? 'Karte' : 'Karten'}, davon ${stats.correct} gewusst.`}
        </p>
        {stats.missed.length > 0 && (
          <div className="mt-8">
            <h2 className="text-sm font-semibold text-ink-3">Morgen noch einmal</h2>
            <ul className="mt-2 divide-y divide-line">
              {stats.missed.map((m) => (
                <li key={m.key} className="flex justify-between gap-4 py-2.5">
                  <span className="font-medium">{m.label}</span>
                  <span className="text-right text-ink-3">{m.meaning}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3 py-4">
        {more > 0 && !empty && (
          <Button variant="secondary" onClick={() => onRestart(options)}>
            Weiter lernen ({more})
          </Button>
        )}
        <Button onClick={onClose}>Fertig</Button>
      </div>
    </div>
  )
}

// Wie ein Kartenstapel: Gewusste Karten fliegen nach rechts weg, die anderen
// nach links zurueck in den Stapel; die naechste rueckt von unten nach. Mit
// "Bewegung reduzieren" bleibt davon nur das Ueberblenden.
const CARD: Variants = {
  waiting: { opacity: 0, y: 14, scale: 0.95 },
  shown: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0, transition: { duration: 0.28, ease: [0.2, 0.8, 0.2, 1] } },
  gone: ({ known, still }: { known: boolean; still: boolean | null }) => ({
    opacity: 0,
    ...(!still && { x: known ? 140 : -140, rotate: known ? 9 : -9 }),
    transition: { duration: 0.22, ease: 'easeIn' },
  }),
}

export default function Session({ options, onClose, onRestart }: SessionProps) {
  const claudeOn = useStore((s) => s.data.claude)

  const autoSpeak = useStore((s) => s.settings.autoSpeak)
  const [deck] = useState(() => deckOf(getState().deck)) // der Stapel steht fuer die Sitzung fest
  const say = useSpeak()
  const area = useVisibleArea()

  const [queue, setQueue] = useState(() => buildQueue(options))
  const [index, setIndex] = useState(0)
  const [phase, setPhase] = useState<'ask' | 'checking' | 'result' | 'done'>(() => (queue.length ? 'ask' : 'done'))
  const [result, setResult] = useState<CardResult | null>(null)
  const [input, setInput] = useState('')
  const [stats, setStats] = useState<SessionStats>({ answered: 0, correct: 0, missed: [] })
  const still = useReducedMotion()
  const [known, setKnown] = useState(true) // letzte Bewertung: bestimmt, wohin die Karte fliegt
  const inputRef = useRef<HTMLInputElement>(null)
  const attempt = useRef(0)

  const item = queue[index]
  const typing = item?.mode === MODE.type
  const entryBase = item?.entry ?? { interval: 0, ef: 2.5, reps: 0 }
  const intervalFor = (quality: number) => formatInterval(schedule(entryBase, quality, today()).interval)

  // Vorgeschlagene Bewertung (Enter); bei Selbstbewertung gibt es keine.
  const defaultQuality =
    !result || result.verdict === 'wrong' ? QUALITY.again
    : result.verdict === 'almost' ? QUALITY.hard
    : result.verdict === 'self' ? null
    : QUALITY.good

  useEffect(() => {
    if (typing && phase === 'ask') inputRef.current?.focus({ preventScroll: true })
  }, [index, typing, phase])

  // Aussprache der Karte vorladen, damit sie beim Antippen sofort klingt.
  useEffect(() => {
    if (item?.word) prefetchAudio(item.word.term, item.word.ex)
  }, [index]) // eslint-disable-line react-hooks/exhaustive-deps

  // Automatisch vorlesen: das Stichwort, sobald die Karte erscheint; in der
  // Gegenrichtung und bei Verbformen erst die Aufloesung.
  useEffect(() => {
    if (!autoSpeak || !deck.autoSpeak || !item) return
    const termIsPrompt = item.type === 'vocab' && item.recognize
    if (phase === 'ask' && termIsPrompt) say(item.prompt)
    if (phase === 'result' && !termIsPrompt) say(item.word.term)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, phase === 'result'])

  function show(next: CardResult) {
    setResult(next)
    setPhase('result')
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault()
    const given = input.trim()
    if (phase !== 'ask' || !typing || !given) return

    const expected = item.accept ?? item.answer
    const local = gradeLocal(given, expected, { spanish: false })
    if (local.verdict) return show({ verdict: local.verdict, given, feedback: LOCAL_FEEDBACK[local.reason ?? ''] ?? '' })

    // Ohne Claude: nachsichtige lokale Pruefung. Eine frei formulierte
    // Erklaerung laesst sich so nicht beurteilen - dann vergleicht man selbst.
    const withoutClaude = () => {
      if (deck.selfGradeOffline && item.side === 'meaning') return show({ verdict: 'self', given, feedback: '' })
      const fallback = gradeOffline(given, expected, { spanish: false })
      show({ verdict: fallback.verdict, given, feedback: LOCAL_FEEDBACK[fallback.reason ?? ''] ?? '' })
    }
    if (!deck.claudeGrades[item.side] || !claudeOn || !navigator.onLine) return withoutClaude()

    const token = ++attempt.current
    setPhase('checking')
    try {
      const r = await claude('evaluate', {
        deck: deck.id,
        direction: item.recognize ? 'recognize' : 'produce',
        prompt: item.prompt,
        expected,
        answer: given,
        pos: item.word.pos,
        note: item.word.note,
      })
      if (token === attempt.current) show({ verdict: r.verdict, given, feedback: r.feedback })
    } catch {
      if (token === attempt.current) withoutClaude()
    }
  }

  const giveUp = () => phase === 'ask' && show({ verdict: 'wrong', given: '', feedback: '' })

  // Abfrageart "Karte umdrehen": Loesung ansehen und sich selbst bewerten.
  const flipCard = () => phase === 'ask' && show({ verdict: 'self', given: '', feedback: '' })

  const choose = (option: string) =>
    phase === 'ask' && show({ verdict: option === item.answer ? 'correct' : 'wrong', given: option, feedback: '' })

  function rate(quality: number) {
    if (phase !== 'result' || !result) return
    const known = quality >= 3
    let nextQueue = queue

    if (!item.retry) {
      // "Als richtig werten" ueberstimmt ein falsches Urteil.
      const verdict = !known ? 'wrong' : result.verdict === 'wrong' ? 'correct' : result.verdict
      recordAnswer({ item, quality, verdict, mode: item.storedMode ?? item.mode, word: item.label })
      setStats((s) => ({
        answered: s.answered + 1,
        correct: s.correct + (known ? 1 : 0),
        missed: known
          ? s.missed
          : [...s.missed, { key: `${item.id}|${item.dir}`, label: item.label, meaning: item.type === 'vocab' ? item.word.meaning : item.answer }],
      }))
    }
    if (!known) {
      const again = { ...item, retry: true, options: item.options && shuffle(item.options) }
      const at = Math.min(queue.length, index + 1 + RETRY_GAP)
      nextQueue = [...queue.slice(0, at), again, ...queue.slice(at)]
      setQueue(nextQueue)
    }

    setKnown(known)
    attempt.current++
    setResult(null)
    setInput('')
    if (index + 1 >= nextQueue.length) {
      inputRef.current?.blur()
      setPhase('done')
      return
    }
    // Fokus noch im Tipp-Ereignis setzen, sonst oeffnet iOS die Tastatur nicht.
    if (nextQueue[index + 1].mode === MODE.type) inputRef.current?.focus({ preventScroll: true })
    else inputRef.current?.blur()
    setIndex(index + 1)
    setPhase('ask')
  }

  // Enter dreht eine Karte um bzw. uebernimmt nach der Aufloesung die
  // vorgeschlagene Bewertung.
  useEffect(() => {
    const flipping = phase === 'ask' && item?.mode === MODE.flip
    if (phase !== 'result' && !flipping) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || (event.target as Element).closest?.('button')) return
      if (flipping) return flipCard()
      if (defaultQuality == null) return
      event.preventDefault()
      rate(defaultQuality)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (phase === 'done') return <Summary stats={stats} options={options} onClose={onClose} onRestart={onRestart} />

  const asking = phase === 'ask' || phase === 'checking'
  const showInput = typing && asking
  const mc = item.mode === MODE.mc

  return (
    <div className="fixed inset-x-0 bg-bg" style={{ top: area.top, height: area.height }}>
      <div className="mx-auto flex h-full max-w-xl flex-col">
        <header className="pt-safe flex items-center gap-4 px-4 pb-2">
          <button type="button" onClick={onClose} aria-label="Sitzung beenden" className="flex size-10 items-center justify-center rounded-full text-ink-2 active:bg-raised">
            <Icon name="close" />
          </button>
          <Meter className="flex-1" value={index / queue.length} label="Fortschritt der Sitzung" />
          <span className="w-12 text-right text-sm text-ink-3 tabular-nums">{index + 1}/{queue.length}</span>
        </header>

        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-5 py-3">
          <AnimatePresence mode="wait" initial={false} custom={{ known, still }}>
            <motion.div
              key={`${index}`}
              variants={CARD}
              custom={{ known, still }}
              initial="waiting"
              animate="shown"
              exit="gone"
              onClick={item.mode === MODE.flip && phase === 'ask' ? flipCard : undefined}
            >
              <FlashCard item={item} result={result} claudeOn={claudeOn} deck={deck} />
            </motion.div>
          </AnimatePresence>
        </div>

        <footer className="pb-safe px-5 pt-2">
          {/* Das Eingabefeld bleibt die ganze Sitzung im DOM, damit der Fokus
              (und auf dem iPhone die Tastatur) von Karte zu Karte erhalten bleibt. */}
          <form onSubmit={submit} className={showInput ? 'space-y-3' : 'pointer-events-none absolute size-0 overflow-hidden opacity-0'} aria-hidden={!showInput}>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                value={input}
                onChange={(e) => asking && setInput(e.target.value)}
                readOnly={phase === 'checking'}
                tabIndex={showInput ? 0 : -1}
                lang={answerLang(item, deck)}
                placeholder={deck.placeholder[item.side]}
                aria-label={deck.answerLabel[item.side]}
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="off"
                spellCheck={false}
                enterKeyHint="done"
                className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-lg outline-none focus:border-accent"
              />
              <Button type="submit" disabled={!input.trim() || phase === 'checking'} className="min-w-24">
                {phase === 'checking' ? <Spinner /> : 'Prüfen'}
              </Button>
            </div>
            <button type="button" onClick={giveUp} disabled={phase === 'checking'} className="w-full py-1 text-sm font-medium text-ink-3">
              Weiß ich nicht
            </button>
          </form>

          {item.mode === MODE.flip && asking && (
            <Button variant="secondary" className="w-full" onClick={flipCard}>
              Karte umdrehen
            </Button>
          )}

          {mc && asking && (
            <div className="grid gap-2">
              {item.options?.map((option) => (
                <Button key={option} variant="outline" className="w-full justify-start text-left font-medium" onClick={() => choose(option)}>
                  <span lang={answerLang(item, deck)}>{option}</span>
                </Button>
              ))}
            </div>
          )}

          {phase === 'result' && result && (
            <div className="space-y-2">
              {result.verdict === 'self' ? (
                <>
                <RatingHelp again suggested={false} />
                <div className="flex gap-2">
                  <RatingButton label="Nochmal" hint={intervalFor(QUALITY.again)} onClick={() => rate(QUALITY.again)} />
                  <RatingButton label="Schwer" hint={intervalFor(QUALITY.hard)} onClick={() => rate(QUALITY.hard)} />
                  <RatingButton label="Gut" hint={intervalFor(QUALITY.good)} onClick={() => rate(QUALITY.good)} />
                  <RatingButton label="Leicht" hint={intervalFor(QUALITY.easy)} onClick={() => rate(QUALITY.easy)} />
                </div>
                </>
              ) : item.retry || mc ? (
                <Button className="w-full" onClick={() => rate(defaultQuality!)}>
                  Weiter <Icon name="arrow" size={18} />
                </Button>
              ) : result.verdict === 'wrong' ? (
                <>
                  <Button className="w-full" onClick={() => rate(QUALITY.again)}>
                    Weiter <Icon name="arrow" size={18} />
                  </Button>
                  {result.given && (
                    <button type="button" onClick={() => rate(QUALITY.hard)} className="w-full py-1 text-sm font-medium text-ink-3">
                      Als richtig werten
                    </button>
                  )}
                </>
              ) : (
                <>
                <RatingHelp again={result.verdict === 'almost'} suggested />
                <div className="flex gap-2">
                  {result.verdict === 'almost' && <RatingButton label="Nochmal" hint={intervalFor(QUALITY.again)} onClick={() => rate(QUALITY.again)} />}
                  <RatingButton label="Schwer" hint={intervalFor(QUALITY.hard)} primary={result.verdict === 'almost'} onClick={() => rate(QUALITY.hard)} />
                  <RatingButton label="Gut" hint={intervalFor(QUALITY.good)} primary={result.verdict === 'correct'} onClick={() => rate(QUALITY.good)} />
                  {result.verdict === 'correct' && <RatingButton label="Leicht" hint={intervalFor(QUALITY.easy)} onClick={() => rate(QUALITY.easy)} />}
                </div>
                </>
              )}
            </div>
          )}
        </footer>
      </div>
    </div>
  )
}
