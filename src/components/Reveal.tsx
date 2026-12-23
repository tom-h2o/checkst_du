// Die Aufloesung einer Runde als kleine Show: Karte fuer Karte wird aufgedeckt,
// wer welches Wort hatte und wer es erkannt hat; am Ende das Siegerpodest.
// Jeder Schritt wartet auf einen Tipp - so laesst sie sich gemeinsam ansehen.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion, useReducedMotion, type HTMLMotionProps } from 'framer-motion'
import { revealOrder, roundScores } from '../lib/meeting.js'
import { formatDay } from '../lib/dates.js'
import { Icon } from './ui.jsx'
import CountUp from './CountUp.jsx'
import type { FeedEntry, FeedRound, Points } from '../lib/types.js'

type Still = boolean | null // "Bewegung reduzieren"
type Scores = ReturnType<typeof roundScores>

const pop = (delay = 0): Pick<HTMLMotionProps<'div'>, 'initial' | 'animate' | 'transition'> => ({
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  transition: { delay, duration: 0.3, ease: [0.2, 0.8, 0.2, 1] },
})
const plus = (n: number) => `+${n} ${n === 1 ? 'Punkt' : 'Punkte'}`

const TURN = 0.7 // so lange dreht sich die Karte
const RISE = 0.45 // Abstand zwischen den Stufen des Podests

/** Tipps einer nach dem anderen; `list` sind fertige Texte, getrennt durch Kommas. */
function InTurn({ list, delay, still }: { list: ReactNode[]; delay: number; still: Still }) {
  const gap = Math.min(0.25, 1 / list.length)
  return list.map((text, i) => (
    <motion.span key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: still ? 0 : delay + i * gap, duration: 0.25 }}>
      {i > 0 && ', '}{text}
    </motion.span>
  ))
}

/** Konfetti in den Farben der App; faellt einmal und ist dann weg. */
function Confetti({ after }: { after: number }) {
  const pieces = useMemo(
    () => Array.from({ length: 60 }, (_, i) => ({
      left: Math.random() * 100,
      drift: (Math.random() - 0.5) * 160,
      spin: (Math.random() - 0.5) * 900,
      delay: after + Math.random() * 0.6,
      duration: 2 + Math.random() * 1.6,
      color: ['var(--accent)', 'var(--seq-2)', 'var(--good)', 'var(--warn)'][i % 4],
      size: 6 + Math.random() * 6,
    })),
    [after],
  )
  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden" aria-hidden="true">
      {pieces.map((p, i) => (
        <motion.span
          key={i}
          className="absolute -top-4 rounded-sm"
          style={{ left: `${p.left}%`, width: p.size, height: p.size * 0.6, background: p.color }}
          initial={{ y: 0, opacity: 1 }}
          animate={{ y: '105vh', x: p.drift, rotate: p.spin, opacity: [1, 1, 0] }}
          transition={{ duration: p.duration, delay: p.delay, ease: 'easeIn' }}
        />
      ))}
    </div>
  )
}

/** Eine Person: erst die verdeckte Karte, nach dem Tippen das Wort und die Tipps. */
function PlayerCard({ entry, open, trial, points, me, still }: { entry: FeedEntry; open: boolean; trial: boolean; points: Points; me: string; still: Still }) {
  const right = entry.tips.filter((t) => t.correct)
  const wrong = entry.tips.filter((t) => !t.correct)
  const mine = entry.player === me
  const wrongAt = TURN + 0.3 + Math.min(1, right.length * 0.25)
  return (
    <div className="w-full">
      <div style={{ perspective: 1200 }}>
        <motion.div
          className={still ? '' : 'flip grid'}
          initial={false}
          animate={still ? {} : { rotateY: open ? 180 : 0 }}
          transition={{ duration: 0.7, ease: [0.3, 0.1, 0.2, 1] }}
        >
          {(!still || !open) && (
            <div className="flip-face flex min-h-60 flex-col items-center justify-center rounded-3xl bg-accent p-6 text-center text-accent-ink shadow-card" aria-hidden={open}>
              <p className="text-lg opacity-85">Welches Wort {mine ? 'hattest' : 'hatte'}</p>
              <p className="mt-1 font-serif text-4xl font-semibold tracking-tight break-words">{mine ? 'du' : entry.player}?</p>
            </div>
          )}
          {/* Vor dem Aufdecken steht das Wort nicht im Dokument. */}
          <div className={`flip-face flex min-h-60 flex-col items-center justify-center rounded-3xl bg-surface p-6 text-center shadow-card ${still ? (open ? '' : 'hidden') : 'flip-back'}`}>
            {open && (
              <>
                <p className="text-ink-2">{mine ? 'Du' : entry.player}</p>
                <p className="mt-1 max-w-full font-serif text-5xl font-semibold tracking-tight break-words" lang="de">{entry.word}</p>
                <p className={`mt-4 flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium ${entry.said ? 'bg-good-soft text-good' : 'bg-raised text-ink-2'}`}>
                  <Icon name={entry.said ? 'check' : 'close'} size={16} />
                  {entry.said ? `Untergebracht${trial ? '' : ` · ${plus(points.placed)}`}` : 'Nicht geschafft'}
                </p>
              </>
            )}
          </div>
        </motion.div>
      </div>

      <div className="mt-5 min-h-28 space-y-2 text-center" aria-live="polite">
        {open && (
          <>
            <motion.p {...pop(still ? 0 : TURN)} className="text-lg font-medium">
              {entry.tips.length === 0 ? 'Niemand hat getippt.'
                : right.length === 0 ? (entry.said ? 'Niemand hat es gemerkt!' : 'Niemand lag richtig.')
                : <>{entry.said ? 'Erkannt' : 'Richtig getippt'} von <InTurn list={right.map((t) => t.player)} delay={TURN + 0.25} still={still} /></>}
            </motion.p>
            {wrong.length > 0 && (
              <motion.p {...pop(still ? 0 : wrongAt)} className="text-sm text-ink-3">
                Daneben: <InTurn list={wrong.map((t) => `${t.player} („${t.word}“)`)} delay={wrongAt + 0.2} still={still} />
              </motion.p>
            )}
          </>
        )}
      </div>
    </div>
  )
}

const HEIGHT: Record<number, string> = { 1: 'h-32', 2: 'h-22', 3: 'h-16' }

const onStage = (scores: Scores) => scores.slice(0, 3).filter((p) => p.score > 0)
/** Wann eine Stufe hochfaehrt: der letzte Platz zuerst, der Sieg zuletzt. */
const riseAt = (top: Scores, rank: number) => (Math.max(...top.map((p) => p.rank)) - rank) * RISE

/** Podest fuer die ersten drei; bei Gleichstand stehen sie gleich hoch. */
function Podium({ scores, me, still }: { scores: Scores; me: string; still: Still }) {
  const top = onStage(scores)
  const rest = scores.slice(top.length)
  const stage = top.length === 3 ? [top[1], top[0], top[2]] : top
  return (
    <div className="w-full">
      {top.length === 0 ? (
        <p className="text-center text-lg text-ink-2">Diesmal gab es keine Punkte. Nächste Woche wird es besser.</p>
      ) : (
        <ol className="flex items-end justify-center gap-2">
          {stage.map((p) => {
            const at = still ? 0 : riseAt(top, p.rank)
            return (
            <li key={p.name} className="flex w-1/3 max-w-36 min-w-0 flex-col items-center">
              <motion.div {...pop(at + (still ? 0 : 0.2))} className="w-full text-center">
                <p className={`truncate ${p.name === me ? 'font-semibold text-accent' : 'font-medium'}`}>{p.name}</p>
                <p className="mb-2 text-sm text-ink-3 tabular-nums">+<CountUp value={p.score} from={0} delay={at + 0.2} /> {p.score === 1 ? 'Punkt' : 'Punkte'}</p>
              </motion.div>
              {/* Die Stufe faehrt aus dem Boden; der Rahmen schneidet ab, was noch darunter ist. */}
              <div className={`w-full overflow-hidden ${HEIGHT[p.rank]}`}>
                <motion.div
                  initial={still ? { opacity: 0 } : { y: '100%' }}
                  animate={still ? { opacity: 1 } : { y: 0 }}
                  transition={{ delay: at, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
                  className={`flex h-full items-start justify-center rounded-t-2xl pt-3 font-serif text-3xl font-semibold ${p.rank === 1 ? 'bg-accent text-accent-ink' : 'bg-accent-soft text-ink'}`}
                >
                  <span className="sr-only">Platz </span>{p.rank}
                </motion.div>
              </div>
            </li>
            )
          })}
        </ol>
      )}
      {rest.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-3xl bg-surface px-5 py-1 shadow-card">
          {rest.map((p) => (
            <li key={p.name} className="flex justify-between gap-3 py-2.5">
              <span className={p.name === me ? 'font-semibold' : ''}>{p.name}</span>
              <span className="text-ink-3 tabular-nums">{p.score}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * Zeigt eine aufgeloeste Runde; `round` ist ein Eintrag aus game.feed.
 */
export default function Reveal({ round, points, me, onClose }: { round: FeedRound; points: Points; me: string; onClose: () => void }) {
  const still = useReducedMotion()
  const entries = useMemo(() => revealOrder(round.entries), [round])
  const scores = useMemo(() => roundScores(round, points), [round, points])
  // 0 = Auftakt, danach je Person zwei Schritte (verdeckt, aufgedeckt), zuletzt das Ergebnis.
  const [step, setStep] = useState(0)
  const last = entries.length * 2 + 1
  const index = Math.floor((step - 1) / 2)
  const open = step % 2 === 0
  const finale = step === last
  const next = useRef<HTMLButtonElement>(null)

  // Der Knopf behaelt den Fokus, damit sich alles mit Enter durchspielen laesst.
  useEffect(() => next.current?.focus({ preventScroll: true }), [step])

  const label = step === 0 ? 'Los geht’s' : finale ? 'Zur Übersicht' : !open ? 'Aufdecken' : index === entries.length - 1 ? (round.trial ? 'Weiter' : 'Zum Ergebnis') : 'Weiter'

  return (
    <div className="fixed inset-0 z-20 bg-bg" role="dialog" aria-modal="true" aria-label="Auflösung der Runde">
      {finale && !still && scores[0]?.score > 0 && !round.trial && <Confetti after={riseAt(onStage(scores), 1) + 0.3} />}
      <div className="mx-auto flex h-full max-w-xl flex-col">
        <header className="pt-safe flex items-center justify-between px-5 pb-2 text-sm font-medium text-ink-3">
          <span>{step > 0 && !finale ? `${index + 1} / ${entries.length}` : ''}</span>
          {!finale && <button type="button" onClick={onClose} className="min-h-10 px-1">Überspringen</button>}
        </header>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-3">
          <motion.div key={step === 0 ? 'start' : finale ? 'end' : index} {...pop()} className="m-auto w-full">
            {step === 0 ? (
              <div className="text-center">
                <p className="text-ink-3">{round.trial ? 'Proberunde' : 'Runde'} vom {formatDay(round.date, { day: 'numeric', month: 'long' })}</p>
                <h1 className="mt-2 font-serif text-5xl font-semibold tracking-tight">Die Auflösung</h1>
                <p className="mt-4 text-lg text-ink-2">
                  {entries.length === 1 ? 'Eine Person hatte ein geheimes Wort.' : `${entries.length} Leute hatten ein geheimes Wort.`} Wer hat was gesagt, und wer hat es gemerkt?
                </p>
              </div>
            ) : finale ? (
              <>
                <h1 className="mb-8 text-center font-serif text-4xl font-semibold tracking-tight">
                  {round.trial ? 'Das war die Proberunde' : 'Punkte dieser Runde'}
                </h1>
                {round.trial
                  ? <p className="text-center text-lg text-ink-2">In einer echten Runde gäbe es jetzt Punkte.</p>
                  : <Podium scores={scores} me={me} still={still} />}
              </>
            ) : (
              <PlayerCard entry={entries[index]} open={open} trial={round.trial} points={points} me={me} still={still} />
            )}
          </motion.div>
        </div>
        <footer className="pb-safe px-5 pt-2">
          <button
            ref={next}
            type="button"
            onClick={() => (finale ? onClose() : setStep(step + 1))}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-accent px-5 text-base font-semibold text-accent-ink active:opacity-85"
          >
            {label}
          </button>
        </footer>
      </div>
    </div>
  )
}
