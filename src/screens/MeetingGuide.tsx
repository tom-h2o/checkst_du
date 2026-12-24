import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { DEFAULT_MEETING_TIME, RULES, describeMeetingTime } from '../lib/meeting.js'
import type { GameView } from '../lib/types.js'
import { Button, Icon } from '../components/ui.jsx'

// Kurzanleitung zum Meeting-Spiel: sechs Schritte mit kleinen Animationen,
// zum Wischen oder Weiterblaettern. Erscheint beim ersten Oeffnen des Spiels
// und laesst sich jederzeit wieder aufrufen. Die ausfuehrlichen Regeln stehen
// in MeetingRules.tsx; Zahlen (Punkte, Countdown, Termin) kommen vom Server.

const SEEN_KEY = 'checkstdu.meetingGuide'
const VERSION = '1'

/** Hat diese Person die Anleitung schon gesehen? Ohne Speicher: so tun, als ob nicht. */
export function guideSeen() {
  try {
    return localStorage.getItem(SEEN_KEY) === VERSION
  } catch {
    return false
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, VERSION)
  } catch {
    // Speicher gesperrt (privater Modus) - dann kommt die Anleitung eben wieder.
  }
}

const points = (n: number) => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`
const SWIPE = 60

/** Spielfiguren fuer die Bilder: echte Namen der Mitspieler, sonst Beispiele. */
function castOf(game: GameView | null) {
  const others = (game?.players ?? []).filter((p) => p !== game?.me)
  const names = others.length >= 2 ? others : ['Olli', 'Colin', 'Philipp']
  return names.slice(0, 3)
}

const initial = (name: string) => name.slice(0, 1).toUpperCase()

function Avatar({ name }: { name: string }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent-soft text-sm font-semibold text-accent">
      {initial(name)}
    </span>
  )
}

/* ---------- Bilder je Schritt ---------- */

/** 1: Drei Karten faechern sich auf, eine wird gewaehlt. */
function DrawArt() {
  const words = ['Vibe', 'Aura', 'lowkey']
  return (
    <div className="relative flex h-full items-center justify-center">
      {words.map((word, i) => {
        const pick = i === 1
        return (
          <motion.div
            key={word}
            className={`absolute flex h-28 w-22 flex-col items-center justify-center rounded-2xl bg-surface shadow-card ${pick ? 'z-10' : ''}`}
            initial={{ x: 0, y: 30, rotate: 0, opacity: 0 }}
            animate={{
              x: (i - 1) * 78,
              y: pick ? [0, 0, -18] : 0,
              rotate: (i - 1) * 9,
              opacity: pick ? 1 : [0, 1, 1, 0.45],
            }}
            transition={{ duration: 1.6, delay: 0.15 + i * 0.08, times: pick ? [0, 0.55, 1] : [0, 0.25, 0.6, 1], ease: 'easeOut' }}
          >
            <span className="font-serif text-xl font-semibold" lang="de">{word}</span>
            {pick && (
              <motion.span
                className="mt-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-accent-ink"
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 1.6, type: 'spring', stiffness: 400, damping: 18 }}
              >
                Dein Wort
              </motion.span>
            )}
            {pick && (
              <motion.span
                className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-accent"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 1.4 }}
              />
            )}
          </motion.div>
        )
      })}
    </div>
  )
}

/** 2: Ein Satz im Meeting, das Wort wird markiert. */
function SayArt({ meeting }: { meeting: string }) {
  const before = 'Ehrlich, die neue Präsentation hat richtig '
  const word = 'Aura'
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-4">
      <motion.span
        className="rounded-full bg-raised px-3 py-1 text-sm font-medium text-ink-2"
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
      >
        Meeting · {meeting}
      </motion.span>
      <motion.div
        className="relative max-w-72 rounded-3xl rounded-bl-md bg-surface px-5 py-4 text-lg leading-snug shadow-card"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 0.2 }}
      >
        {before.split(' ').map((w, i) => (
          <motion.span key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 + i * 0.12 }}>
            {w}{' '}
          </motion.span>
        ))}
        <span className="whitespace-nowrap">
        <motion.span
          className="relative inline-block font-semibold"
          lang="de"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.4 + before.split(' ').length * 0.12 }}
        >
          {word}
          <motion.span
            className="absolute inset-x-0 -bottom-0.5 h-1 origin-left rounded-full bg-accent"
            initial={{ scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{ delay: 1.6, duration: 0.4 }}
          />
        </motion.span>
        .
        </span>
      </motion.div>
      <motion.span
        className="text-sm text-ink-2"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 2.1 }}
      >
        Niemand hat’s gemerkt? Perfekt.
      </motion.span>
    </div>
  )
}

/** 3: "Untergebracht" wird gedrueckt, Punkte steigen auf. */
function TickArt({ placed }: { placed: number }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3">
      <div className="relative">
        <motion.div
          className="flex items-center gap-2 rounded-2xl bg-accent px-6 py-3 text-lg font-semibold text-accent-ink shadow-card"
          animate={{ scale: [1, 1, 0.92, 1] }}
          transition={{ duration: 0.9, times: [0, 0.5, 0.7, 1], delay: 0.4 }}
        >
          <Icon name="check" size={20} /> Untergebracht
        </motion.div>
        <motion.span
          className="absolute -top-2 right-0 font-serif text-3xl font-semibold text-accent"
          initial={{ opacity: 0, y: 0 }}
          animate={{ opacity: [0, 1, 1, 0], y: -56 }}
          transition={{ delay: 1.1, duration: 1.6, times: [0, 0.15, 0.7, 1], repeat: Infinity, repeatDelay: 1.2 }}
        >
          +{placed}
        </motion.span>
      </div>
      <motion.span
        className="rounded-full bg-raised px-3 py-1 text-sm text-ink-2"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.4 }}
      >
        Ehrensache 🤝
      </motion.span>
    </div>
  )
}

/** 4: Bei jedem ein Tipp - Fragezeichen werden zu Woertern, richtige bringen Punkte. */
function TipArt({ cast, spotted }: { cast: string[]; spotted: number }) {
  const guesses = [
    { word: 'Aura', correct: true },
    { word: 'cringe', correct: false },
    { word: 'Vibe', correct: true },
  ]
  return (
    <div className="flex h-full flex-col justify-center gap-2 px-6">
      {cast.map((name, i) => {
        const g = guesses[i % guesses.length]
        const at = 0.4 + i * 0.5
        return (
          <motion.div
            key={name}
            className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-1.5 shadow-card"
            initial={{ opacity: 0, x: -16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.15 }}
          >
            <Avatar name={name} />
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            <span className="relative h-7 w-24">
              <motion.span
                className="absolute inset-0 flex items-center justify-center rounded-full bg-raised text-sm font-semibold text-ink-2"
                initial={{ opacity: 1 }}
                animate={{ opacity: 0, rotateX: 90 }}
                transition={{ delay: at, duration: 0.25 }}
              >
                ?
              </motion.span>
              <motion.span
                className={`absolute inset-0 flex items-center justify-center gap-1 rounded-full text-sm font-semibold ${g.correct ? 'bg-good-soft text-good' : 'bg-bad-soft text-bad'}`}
                initial={{ opacity: 0, rotateX: -90 }}
                animate={{ opacity: 1, rotateX: 0 }}
                transition={{ delay: at + 0.25, duration: 0.25 }}
                lang="de"
              >
                {g.correct && <Icon name="check" size={14} />}
                {g.word}
              </motion.span>
            </span>
            <motion.span
              className="w-8 text-right text-sm font-semibold text-good"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: g.correct ? 1 : 0, scale: 1 }}
              transition={{ delay: at + 0.6 }}
            >
              +{spotted}
            </motion.span>
          </motion.div>
        )
      })}
    </div>
  )
}

/** 5: Countdown-Ring nach dem ersten "Untergebracht", Ziehen gesperrt. */
function CountdownArt({ minutes }: { minutes: number }) {
  const r = 52
  const length = 2 * Math.PI * r
  const [left, setLeft] = useState(minutes)
  useEffect(() => {
    // Die Zahl laeuft im Zeitraffer herunter, passend zum Ring.
    const start = Date.now()
    const timer = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / 4000)
      setLeft(Math.round(minutes * (1 - t * 0.75)))
      if (t === 1) clearInterval(timer)
    }, 80)
    return () => clearInterval(timer)
  }, [minutes])
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      <div className="relative size-36">
        <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
          <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-accent-soft" />
          <motion.circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            className="stroke-accent"
            strokeDasharray={length}
            initial={{ strokeDashoffset: 0 }}
            animate={{ strokeDashoffset: length * 0.75 }}
            transition={{ duration: 4, ease: 'linear' }}
          />
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-3xl font-semibold tabular-nums">{left}</span>
          <span className="text-sm text-ink-2">Min.</span>
        </span>
      </div>
      <motion.span
        className="flex items-center gap-2 rounded-full bg-raised px-3 py-1 text-sm font-medium text-ink-2"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.6 }}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        Ziehen gesperrt
      </motion.span>
    </div>
  )
}

const revealHint = (
  <motion.p
    className="text-center text-sm text-ink-2"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    transition={{ delay: 1.4 }}
  >
    🎉 Jetzt sehen alle Wörter, Tipps und Punkte
  </motion.p>
)

/** 6: Aufloesung - Balken der Rangliste wachsen. */
function BoardArt({ cast, placed, spotted }: { cast: string[]; placed: number; spotted: number }) {
  const scores = [placed + spotted, placed, spotted * 2]
  const rows = cast.map((name, i) => ({ name, score: scores[i % scores.length] })).sort((a, b) => b.score - a.score)
  const max = Math.max(...rows.map((r) => r.score), 1)
  return (
    <div className="flex h-full flex-col justify-center gap-2 px-6">
      {rows.map((row, i) => (
        <div key={row.name} className="flex items-center gap-3">
          <span className="w-4 text-center text-sm font-semibold text-ink-2">{i + 1}</span>
          <Avatar name={row.name} />
          <div className="h-8 flex-1 overflow-hidden rounded-xl bg-raised">
            <motion.div
              className="flex h-full items-center justify-end rounded-xl bg-accent pr-3 text-sm font-semibold text-accent-ink"
              initial={{ width: '0%' }}
              animate={{ width: `${Math.max(18, (row.score / max) * 100)}%` }}
              transition={{ delay: 0.3 + i * 0.2, duration: 0.8, ease: 'easeOut' }}
            >
              {row.score}
            </motion.div>
          </div>
        </div>
      ))}
      {revealHint}
    </div>
  )
}

/* ---------- Ablauf ---------- */

interface GuideStep {
  title: string
  art: ReactNode
  text: string[]
  /** Das Bild zeigt erfundene Tipps und Punkte. */
  example?: boolean
}

function stepsFor(game: GameView | null): GuideStep[] {
  const score = { placed: 3, spotted: 1, ...game?.points }
  const rules = { ...RULES, ...game?.rules }
  const meeting = describeMeetingTime({ ...DEFAULT_MEETING_TIME, ...game?.meeting })
  const cast = castOf(game)
  return [
    {
      title: 'Zieh dein geheimes Wort',
      art: <DrawArt />,
      text: [
        'Jede Woche ziehst du drei Jugendwörter und suchst dir eins aus. Gefallen dir alle nicht, darfst du einmal neu ziehen.',
        'Dein Wort sieht niemand – die anderen wissen nur, dass du eins hast. Zieh es vor dem Meeting!',
      ],
    },
    {
      title: 'Bring es im Meeting unter',
      art: <SayArt meeting={meeting} />,
      text: [
        `Im Meeting (${meeting}) baust du dein Wort ganz beiläufig in einen Satz ein.`,
        'Je unauffälliger, desto besser. Satzideen findest du bei deinem Wort unter „Erklärung und Satzideen“.',
      ],
    },
    {
      title: 'Hak ab, wie es lief',
      art: <TickArt placed={score.placed} />,
      text: [
        `Nach dem Satz tippst du auf „Untergebracht“ – das bringt dir ${points(score.placed)}. Hat es nicht geklappt: „Nicht geschafft“.`,
        'Ob dein Wort gefallen ist, entscheidest du selbst. Ehrensache!',
      ],
    },
    {
      title: 'Rate die Wörter der anderen',
      example: true,
      art: <TipArt cast={cast} spotted={score.spotted} />,
      text: [
        `Gib bei jeder Person einen Tipp ab, welches Wort sie hatte. Jeder richtige Tipp bringt dir ${points(score.spotted)}.`,
        'Falsche Tipps kosten nichts, und du kannst deinen Tipp ändern, bis die Runde schließt.',
      ],
    },
    {
      title: 'Dann läuft die Uhr',
      art: <CountdownArt minutes={rules.tipMinutes} />,
      text: [
        `Sobald die erste Person „Untergebracht“ meldet, kann niemand mehr ziehen, und ${rules.tipMinutes} Minuten Countdown starten. Wer schon gezogen hat, kann sich noch festlegen.`,
        'Haben vorher alle abgehakt und bei allen getippt, geht es sofort weiter.',
      ],
    },
    {
      title: 'Auflösung und Rangliste',
      example: true,
      art: <BoardArt cast={cast} placed={score.placed} spotted={score.spotted} />,
      text: [
        'Am Ende sehen alle, wer welches Wort hatte, wer richtig lag – und die Punkte landen in der Rangliste.',
        'Die Rangliste zählt den Monat und die Gesamtwertung. Nächste Woche geht es von vorn los.',
      ],
    },
  ]
}

/**
 * Kurzanleitung als Vollbild mit sechs Schritten. Wischen oder "Weiter";
 * "Überspringen" und der letzte Schritt schliessen sie und merken sich das.
 */
export default function MeetingGuide({ game, onDone, onRules }: { game: GameView | null; onDone: () => void; onRules: () => void }) {
  const steps = stepsFor(game)
  const [[index, direction], setPage] = useState([0, 0])
  const step = steps[index]
  const last = index === steps.length - 1

  const go = (next: number) => {
    if (next < 0 || next >= steps.length) return
    setPage([next, next > index ? 1 : -1])
  }
  const finish = (then = onDone) => {
    markSeen()
    then()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(index + 1)
      if (e.key === 'ArrowLeft') go(index - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="fixed inset-0 bg-bg">
      <div className="mx-auto flex h-full max-w-xl flex-col">
        <header className="pt-safe flex items-center justify-between gap-4 px-4 pb-2">
          <span className="w-24 pl-2 text-sm font-medium text-ink-2">So geht’s</span>
          <span className="text-sm font-medium text-ink-2 tabular-nums" aria-live="polite">
            {index + 1} / {steps.length}
          </span>
          <button type="button" onClick={() => finish()} className="w-24 py-2 pr-2 text-right text-sm font-medium text-ink-2">
            Überspringen
          </button>
        </header>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false} custom={direction}>
            <motion.section
              key={index}
              custom={direction}
              aria-roledescription="Schritt"
              aria-label={`Schritt ${index + 1} von ${steps.length}: ${step.title}`}
              className="absolute inset-0 flex flex-col overflow-y-auto px-5"
              variants={{
                enter: (d: number) => ({ x: d >= 0 ? '60%' : '-60%', opacity: 0 }),
                center: { x: 0, opacity: 1 },
                exit: (d: number) => ({ x: d >= 0 ? '-60%' : '60%', opacity: 0 }),
              }}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.3, ease: 'easeOut' }}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.25}
              onDragEnd={(_, info) => {
                if (info.offset.x < -SWIPE) go(index + 1)
                else if (info.offset.x > SWIPE) go(index - 1)
              }}
            >
              <div className="flex h-52 shrink-0 flex-col overflow-hidden rounded-3xl bg-accent-soft/60" aria-hidden="true">
                {step.example && (
                  <span className="mt-2.5 mb-0.5 self-center rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-ink-2">Beispiel</span>
                )}
                <div className="min-h-0 flex-1">{step.art}</div>
              </div>
              <h1 className="mt-5 font-serif text-2xl font-semibold tracking-tight">{step.title}</h1>
              <div className="mt-2 space-y-2 pb-2 text-base text-ink-2">
                {step.text.map((t) => <p key={t}>{t}</p>)}
              </div>
              {last && (
                <button type="button" onClick={() => finish(onRules)} className="mt-4 self-start py-2 text-base font-medium text-accent underline">
                  Alle Regeln im Detail
                </button>
              )}
            </motion.section>
          </AnimatePresence>
        </div>

        <footer className="pb-safe px-5 pt-3">
          <div className="mb-4 flex justify-center gap-2" role="tablist" aria-label="Schritte">
            {steps.map((s, i) => (
              <button
                key={s.title}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Schritt ${i + 1}: ${s.title}`}
                onClick={() => go(i)}
                className="flex h-6 items-center"
              >
                <motion.span
                  className="block h-2 rounded-full bg-accent"
                  animate={{ width: i === index ? 24 : 8, opacity: i === index ? 1 : 0.3 }}
                />
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            {index > 0 && (
              <Button variant="secondary" className="flex-1" onClick={() => go(index - 1)}>Zurück</Button>
            )}
            <Button className="flex-1" onClick={() => (last ? finish() : go(index + 1))}>
              {last ? 'Los geht’s!' : <>Weiter <Icon name="arrow" size={18} /></>}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  )
}
