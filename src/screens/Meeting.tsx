import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { claude, needsNetText } from '../lib/api.js'
import { formatDay } from '../lib/dates.js'
import { deckOf } from '../lib/decks.js'
import { normalize } from '../lib/grade.js'
import { boardBefore, markRevealSeen, meetingPool, meetingStats, minutesLeft, monthName, revealKey, roundBadges, unseenReveal } from '../lib/meeting.js'
import { gameAction, getState, loadGame, useStore } from '../lib/store.js'
import type {
  BoardEntry, BoardScope, ClaudeResults, Deck, FeedRound as FeedRoundData, GameMove, GameRound, GameTarget, GameView, MeetingHistoryEntry,
  MeetingView, MyWordStatus, OwnerAction, Phase, Word,
} from '../lib/types.js'
import { Button, Icon, Spinner } from '../components/ui.jsx'
import SpeakButton from '../components/SpeakButton.jsx'
import WordTags from '../components/WordTags.jsx'
import Board from '../components/Board.jsx'
import DealtCard from '../components/DealtCard.jsx'
import RoundLog from '../components/RoundLog.jsx'
import SecretWord from '../components/SecretWord.jsx'
import Reveal from '../components/Reveal.jsx'
import MeetingAdmin from '../components/MeetingAdmin.jsx'
import MeetingRules from './MeetingRules.jsx'
import MeetingGuide, { guideSeen } from './MeetingGuide.jsx'

/** Das eigene Wort. Fehlt es noch im Woerterbuch dieses Geraets, sind nur Wort und ID bekannt. */
type ChosenWord = Pick<Word, 'id' | 'term' | 'meaning'> & Partial<Word> & { status: MyWordStatus }

const points = (n: number) => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`
// Uhrzeiten des Spiels gelten in der Zeitzone des Teams, egal wo das Geraet steht.
const TZ = 'Europe/Berlin'
const clock = (iso: string) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
const weekdayClock = (iso: string) => `${new Date(iso).toLocaleDateString('de-DE', { weekday: 'long', timeZone: TZ })}, ${clock(iso)} Uhr`

// So oft holt die offene Meeting-Ansicht den Stand neu: Im Meeting sollen alle
// sehen, wer abgehakt hat und wie lange noch getippt werden kann.
const POLL_MS = 20_000

/** Rueckmeldung nach einem Zug des Besitzers. */
const OWNER_NOTICE: Record<OwnerAction, string> = {
  trial_start: 'Proberunde gestartet – alle sehen sie jetzt.',
  trial_end: 'Proberunde beendet und aufgelöst.',
  close_round: 'Runde geschlossen – Wörter und Punkte sind sichtbar.',
  restart_round: 'Runde neu gestartet – alle können neu ziehen.',
}
const NOTICE_MS = 4000

/**
 * Meeting-Spiel in Wochenrunden: drei Woerter ziehen, eins waehlen, im Meeting
 * unterbringen und abhaken. Die Kollegen tippen, welches Wort es war. Den
 * Stand haelt der Server (Blaetter "Challenges" und "Tipps"), damit alle
 * dieselbe Runde und dieselbe Rangliste sehen.
 *
 * Von der Startseite aus geht es immer in die Uebersicht; gezogen wird nur
 * dort, mit eigenem Tipp auf "Drei Wörter ziehen". Der Besitzer erreicht
 * ueber das Zahnrad oben rechts "Spiel verwalten".
 */
export default function Meeting({ onClose, initialView }: { onClose: () => void; initialView?: MeetingView }) {
  const [deck] = useState(() => deckOf(getState().deck))
  const vocab = useStore((s) => s.data.vocab)
  const claudeOn = useStore((s) => s.data.claude)
  const game = useStore((s) => s.game)
  const owner = useStore((s) => s.me.owner)

  // Beim ersten Oeffnen zeigt das Spiel seine Kurzanleitung. Die Verwaltung gibt es nur fuer den Besitzer.
  const [view, setView] = useState<MeetingView | 'draw' | 'challenge' | 'tip' | 'outcome'>(() => (initialView === 'admin' && !owner ? 'hub' : initialView) ?? (guideSeen() ? 'hub' : 'guide'))
  const [targetId, setTargetId] = useState<string | null>(null) // Challenge eines Kollegen, auf die getippt wird
  const [outcome, setOutcome] = useState<{ done: boolean } | null>(null) // nach dem Abhaken
  const [picked, setPicked] = useState<Word | null>(null) // gezogenes Wort, das noch bestaetigt werden muss
  const [confirmResolve, setConfirmResolve] = useState<boolean | null>(null) // true = untergebracht, false = nicht geschafft
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reveal, setReveal] = useState<FeedRoundData | null>(null) // aufgeloeste Runde, die gerade inszeniert wird
  const [deal, setDeal] = useState(false) // frisch gezogen: Karten erst verdeckt hinlegen
  const [before, setBefore] = useState<BoardEntry[] | null>(null) // Rangliste vor der gerade gezeigten Aufloesung
  const [notice, setNotice] = useState('') // Rueckmeldung nach einem Zug des Besitzers
  const [now, setNow] = useState(() => Date.now())

  const byId = useMemo(() => new Map(vocab.map((w) => [w.id, w])), [vocab])
  // Fuers Tippen: derselbe Wortpool, aus dem gezogen wird
  const pool = useMemo(() => meetingPool(vocab, game?.filter, deck), [vocab, game?.filter, deck])

  useEffect(() => {
    loadGame().then((ok) => {
      setLoading(false)
      if (!ok) setError('Der Spielstand ließ sich nicht laden. Bist du online?')
    })
    // Solange die Ansicht offen und sichtbar ist, den Stand regelmaessig neu holen.
    const timer = setInterval(() => {
      setNow(Date.now())
      if (document.visibilityState === 'visible') loadGame()
    }, POLL_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(''), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  /**
   * Fuehrt einen Zug aus; bei einem Fehler bleibt die Ansicht stehen und zeigt
   * ihn. `done` ist eine Rueckmeldung, die nach Erfolg kurz erscheint.
   */
  async function act(body: GameMove, then?: (() => void) | null, done = '') {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await gameAction(body)
      setNow(Date.now())
      if (done) setNotice(done)
      then?.()
    } catch (err) {
      setError(needsNetText(err))
    } finally {
      setBusy(false)
    }
  }

  // Neue Aufloesung zeigen, sobald man in der Uebersicht ist - nicht mitten in einem Tipp.
  const fresh = view === 'hub' && !loading ? unseenReveal(game) : null
  const freshKey = revealKey(fresh)
  useEffect(() => {
    if (freshKey) setReveal((shown) => shown ?? fresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [freshKey])

  const history = game?.history ?? []
  const mine = game?.mine ?? null
  const chosen: ChosenWord | null = mine ? { ...(byId.get(mine.wordId) ?? { id: mine.wordId, term: mine.word, meaning: '' }), status: mine.status } : null
  const draw = game?.draw ?? null
  const options = (draw?.options ?? []).map((id) => byId.get(id)).filter((w) => w !== undefined)
  const target = game?.targets.find((t) => t.id === targetId) ?? null
  const canSay = Boolean(game?.round.canSay)

  const back = () => {
    setError('')
    setNotice('')
    setPicked(null)
    setConfirmResolve(null)
    setBefore(null)
    setView('hub')
  }

  const openAdmin = () => {
    setError('')
    setNotice('')
    setView('admin')
  }

  /** Zur Auswahl: vorhandene zeigen, sonst auf dem Server ziehen. Liest den neuesten Stand. */
  function openDraw() {
    setError('')
    setPicked(null)
    const current = getState().game
    setDeal(!current?.draw)
    if (current?.draw) setView('draw')
    else if (current?.canDraw) act({ action: 'draw' }, () => setView('draw'))
    else setView('hub')
  }

  const redraw = () => {
    setPicked(null)
    setDeal(true)
    act({ action: 'redraw' })
  }

  const choose = (word: Word) => act({ action: 'choose', wordId: word.id }, () => {
    setPicked(null)
    setView('challenge')
  })


  const resolve = (said: boolean) => {
    setConfirmResolve(null)
    act({ action: 'resolve', said }, () => {
      setOutcome({ done: said })
      setView('outcome')
    })
  }

  /** Abhaken laesst sich nicht zuruecknehmen: erst nachfragen. */
  const resolveBar = game && chosen?.status === 'open' && (
    <ResolveBar
      game={game}
      canSay={canSay}
      busy={busy}
      confirm={confirmResolve}
      onAsk={setConfirmResolve}
      onResolve={resolve}
    />
  )

  let title = 'Meeting-Challenge'
  let body: ReactNode
  let footer: ReactNode = null
  let overlay: ReactNode = null
  let onBack: (() => void) | null = null

  if (view === 'rules') {
    // Die Regeln lassen sich auch ohne Spielstand lesen (z. B. offline).
    title = 'Spielregeln'
    onBack = back
    body = <MeetingRules game={game?.round ? game : null} vocab={vocab} />
  } else if (view === 'admin' && owner) {
    title = 'Spiel verwalten'
    onBack = back
    body = game?.round ? (
      <AdminView
        game={game}
        deck={deck}
        vocab={vocab}
        busy={busy}
        now={now}
        onOwner={(action) => act({ action }, null, OWNER_NOTICE[action])}
      />
    ) : loading ? (
      <div className="flex justify-center pt-24 text-ink-3"><Spinner size={28} /></div>
    ) : (
      <p className="px-2 pt-10 text-center text-ink-2">Zum Verwalten braucht das Spiel eine Internetverbindung.</p>
    )
  } else if (view === 'outcome' && outcome) {
    const closed = game?.round.phase === 'closed'
    body = (
      <div className="flex flex-col justify-center pt-16 text-center">
        <p className="font-serif text-4xl font-semibold tracking-tight">{outcome.done ? 'Stark!' : 'Nächstes Mal'}</p>
        <p className="mt-3 text-lg text-ink-2">
          {outcome.done ? 'Dein Wort ist im Meeting gefallen.' : 'Dein Wort hat diesmal nicht gepasst.'}
        </p>
        {!closed && (
          <p className="mt-6 text-sm text-ink-3">
            Dein Wort bleibt geheim, bis die Runde schließt
            {game?.round.tipUntil ? ` – spätestens um ${clock(game.round.tipUntil)} Uhr` : ''}.
            {outcome.done && game ? ` Dann gibt es ${points(game.points.placed)}.` : ''}
          </p>
        )}
        {closed && <p className="mt-6 text-sm text-ink-3">Damit ist die Runde aufgelöst – schau in die Übersicht.</p>}
      </div>
    )
    footer = <Button className="w-full" onClick={back}>Zur Übersicht</Button>
  } else if (view === 'tip' && target) {
    title = `Tipp für ${target.player}`
    onBack = back
    body = (
      <TipPicker
        target={target}
        vocab={vocab}
        pool={pool}
        busy={busy}
        onTip={(word) => act({ action: 'tip', challengeId: target.id, wordId: word.id }, back)}
      />
    )
  } else if (view === 'challenge' && chosen) {
    onBack = back
    body = <Challenge word={chosen} deck={deck} claudeOn={claudeOn} />
    footer = resolveBar || null
  } else if (view === 'draw' && game && draw) {
    onBack = back
    body = (
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight">Welches Wort schaffst du?</h1>
        <p className="mt-1 text-ink-2">
          Such dir eins aus und bring es im nächsten Meeting unauffällig unter. Festgelegt ist festgelegt – das Wort lässt sich danach nicht mehr wechseln.
        </p>
        {draw.locked && game.round.firstSaid ? (
          <p role="status" className="mt-3 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
            {game.round.firstSaid.name} hat schon ein Wort untergebracht. Neu ziehen geht deshalb nicht mehr. Leg dich auf eins dieser drei Wörter fest – das geht noch {minutesLeft(game.round.chooseUntil!, now)} Minuten, bis zur Auflösung.
          </p>
        ) : (
          <p className="mt-2 text-sm text-ink-3">
            Kein Grund zur Eile: Die drei Wörter bleiben für dich reserviert – auch wenn du jetzt zurückgehst oder die App schließt. Festlegen kannst du, bis die Runde aufgelöst wird; neu ziehen nur bis zum ersten „Untergebracht“.
          </p>
        )}
        <AnimatePresence mode="popLayout">
          <motion.ul
            key={draw.options.join(',')}
            className="mt-5 space-y-3"
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
          >
            {options.map((word, i) => (
              <li key={word.id}>
                <DealtCard index={i} deal={deal}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPicked(word)}
                  aria-pressed={picked?.id === word.id}
                  className={`w-full rounded-3xl bg-surface p-5 text-left shadow-card active:opacity-80 disabled:opacity-60 ${picked?.id === word.id ? 'ring-2 ring-accent' : ''}`}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-serif text-2xl font-semibold tracking-tight" lang="de">{word.term}</span>
                    <span className="shrink-0 text-sm font-medium text-accent">Nehmen</span>
                  </span>
                  <span className="mt-1 block text-ink-2">{word.meaning}</span>
                  <WordTags word={word} deck={deck} />
                  {word.ex && <span className="mt-2 block text-sm text-ink-3">„{word.ex.replace(/^„|“$/g, '')}“</span>}
                </button>
                </DealtCard>
              </li>
            ))}
          </motion.ul>
        </AnimatePresence>
        {options.length < draw.options.length && (
          <p className="mt-3 text-sm text-ink-3">Ein gezogenes Wort fehlt auf diesem Gerät – gleiche in den Einstellungen ab.</p>
        )}
      </div>
    )
    // Ein Tipp auf ein Wort fragt sofort nach - es gibt kein "ausgewaehlt, aber noch nicht festgelegt".
    overlay = picked && (
      <ConfirmSheet
        title={<>„<span lang="de">{picked.term}</span>“ festlegen?</>}
        text="Danach lässt sich das Wort nicht mehr ändern."
        confirm="Festlegen"
        busy={busy}
        onCancel={() => setPicked(null)}
        onConfirm={() => choose(picked)}
      />
    )
    footer = (
      <div className="space-y-1">
        <Button variant="secondary" className="w-full" disabled={busy || draw.redrawsLeft === 0 || draw.locked} onClick={redraw}>
          <Icon name="shuffle" size={18} />{' '}
          {draw.locked ? 'Neu ziehen gesperrt – das erste Wort ist schon untergebracht' : draw.redrawsLeft > 0 ? 'Neu ziehen' : 'Neu ziehen schon genutzt'}
        </Button>
        <p className="text-center text-sm text-ink-3">
          {draw.redrawsLeft > 0 && !draw.locked
            ? `Nur ${draw.redrawsLeft === 1 ? 'einmal' : `${draw.redrawsLeft}-mal`} möglich – die drei Wörter hier sind dann weg.`
            : 'Tipp auf ein Wort, um es festzulegen.'}
        </p>
      </div>
    )
  } else if (view === 'draw') {
    // Das Ziehen ist inzwischen gesperrt (erstes "Untergebracht") oder die Runde ist vorbei.
    onBack = back
    body = <p className="px-2 pt-10 text-center text-ink-2">Diese Auswahl gilt nicht mehr.</p>
    footer = <Button className="w-full" onClick={back}>Zur Übersicht</Button>
  } else if (view !== 'hub') {
    // Die Runde hat inzwischen geschlossen (z. B. waehrend des Tippens).
    onBack = back
    body = <p className="px-2 pt-10 text-center text-ink-2">Das geht gerade nicht mehr – der Stand hat sich geändert.</p>
    footer = <Button className="w-full" onClick={back}>Zur Übersicht</Button>
  } else if (!game?.round) {
    body = loading ? (
      <div className="flex justify-center pt-24 text-ink-3"><Spinner size={28} /></div>
    ) : (
      <p className="px-2 pt-10 text-center text-ink-2">Das Meeting-Spiel braucht beim ersten Öffnen eine Internetverbindung.</p>
    )
  } else {
    body = (
      <Hub
        game={game}
        before={before}
        deck={deck}
        chosen={chosen}
        history={history}
        busy={busy}
        now={now}
        resolveBar={resolveBar}
        owner={owner}
        onAdmin={openAdmin}
        onDraw={openDraw}
        onOpen={() => setView('challenge')}
        onRules={() => setView('rules')}
        onGuide={() => setView('guide')}
        onReveal={setReveal}
        onTip={(t) => {
          setTargetId(t.id)
          setError('')
          setView('tip')
        }}
      />
    )
  }

  if (view === 'guide') {
    // Nach der Anleitung immer in die Uebersicht - gezogen wird erst auf eigenen Tipp.
    return <MeetingGuide game={game?.round ? game : null} onDone={back} onRules={() => setView('rules')} />
  }

  const showing = reveal ?? fresh
  if (showing && game) {
    return (
      <Reveal
        key={revealKey(showing)}
        round={showing}
        points={game.points}
        me={game.me}
        onClose={() => {
          // Nur beim ersten Mal rutscht die Rangliste danach vom alten auf den neuen Stand.
          const first = revealKey(unseenReveal(game)) === revealKey(showing)
          setBefore(first ? boardBefore(game.board, showing, game.points, game.month) : null)
          markRevealSeen(showing)
          setReveal(null)
        }}
      />
    )
  }

  return (
    <div className="fixed inset-0 bg-bg">
      <div className="mx-auto flex h-full max-w-xl flex-col">
        <header className="pt-safe flex items-center justify-between gap-4 px-4 pb-2">
          {onBack ? (
            <button type="button" onClick={onBack} aria-label="Zurück zur Übersicht" className="flex size-10 items-center justify-center rounded-full text-ink-2 active:bg-raised">
              <Icon name="arrow" className="rotate-180" />
            </button>
          ) : (
            <button type="button" onClick={onClose} aria-label="Meeting-Challenge schließen" className="flex size-10 items-center justify-center rounded-full text-ink-2 active:bg-raised">
              <Icon name="close" />
            </button>
          )}
          <span className="text-sm font-medium text-ink-3">{title}</span>
          {/* Der Besitzer erreicht die Verwaltung von der Uebersicht aus immer oben rechts. */}
          {owner && !onBack && view !== 'admin' ? (
            <button type="button" onClick={openAdmin} aria-label="Spiel verwalten" title="Spiel verwalten" className="flex size-10 items-center justify-center rounded-full text-ink-2 active:bg-raised">
              <Icon name="settings" />
            </button>
          ) : (
            <span className="size-10" />
          )}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {error && <p role="alert" className="mb-4 rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">{error}</p>}
          {notice && <p role="status" className="mb-4 flex items-center gap-2 rounded-2xl bg-good-soft px-4 py-3 text-sm text-good"><Icon name="check" size={16} /> {notice}</p>}
          {body}
        </div>
        {footer && <footer className="pb-safe px-5 pt-2">{footer}</footer>}
      </div>
      <AnimatePresence>{overlay}</AnimatePresence>
    </div>
  )
}

/** Rueckfrage als Blatt von unten, ueber der ganzen Ansicht. */
function ConfirmSheet({ title, text, confirm, busy, onCancel, onConfirm }: {
  title: ReactNode
  text: string
  confirm: string
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}) {
  return (
    <motion.div
      className="fixed inset-0 z-20 flex items-end justify-center bg-black/25 px-3"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={busy ? undefined : onCancel}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="glass glass-strong pb-safe mb-3 w-full max-w-xl rounded-3xl p-5"
        initial={{ y: 40 }}
        animate={{ y: 0 }}
        exit={{ y: 40 }}
        transition={{ duration: 0.18 }}
        onClick={(e) => e.stopPropagation()}
      >
        <p id="confirm-title" className="font-serif text-2xl font-semibold tracking-tight">{title}</p>
        <p className="mt-1 text-ink-2">{text}</p>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" className="flex-1" disabled={busy} onClick={onCancel}>Abbrechen</Button>
          <Button className="flex-1" disabled={busy} onClick={onConfirm}>{busy ? <Spinner /> : confirm}</Button>
        </div>
      </motion.div>
    </motion.div>
  )
}

/**
 * Eigenes Wort abhaken. "Untergebracht" geht erst ab Meeting-Beginn; beides
 * laesst sich nicht zuruecknehmen und wird deshalb bestaetigt. Das Wort selbst
 * steht hier nicht: Abgehakt wird im Meeting, wo andere mitlesen koennen.
 */
function ResolveBar({ game, canSay, busy, confirm, onAsk, onResolve }: {
  game: GameView
  canSay: boolean
  busy: boolean
  confirm: boolean | null
  onAsk: (said: boolean | null) => void
  onResolve: (said: boolean) => void
}) {
  const first = game.round.phase === 'pick'
  if (confirm !== null) {
    return (
      <div className="rounded-2xl bg-accent-soft p-4">
        <p className="text-sm">
          {confirm ? (
            <>
              Dein Wort ist im Meeting gefallen?{' '}
              {!first
                ? 'Das lässt sich nicht zurücknehmen.'
                : game.round.trial
                  ? 'Du bist die erste Person: Danach kann niemand mehr ein Wort ziehen.'
                  : `Du bist die erste Person: Danach kann niemand mehr ein Wort ziehen, und die Runde schließt nach ${game.rules.tipMinutes} Minuten.`}
            </>
          ) : (
            'Dein Wort als nicht geschafft abhaken? Das lässt sich nicht zurücknehmen.'
          )}
        </p>
        <div className="mt-3 grid gap-2">
          <Button disabled={busy} onClick={() => onResolve(confirm)}>
            {busy ? <Spinner /> : confirm ? 'Ja, untergebracht' : 'Ja, nicht geschafft'}
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => onAsk(null)}>Doch nicht</Button>
        </div>
      </div>
    )
  }
  return (
    <div className="grid gap-2">
      {canSay ? (
        <Button disabled={busy} onClick={() => onAsk(true)}>
          <Icon name="check" size={18} /> Untergebracht
        </Button>
      ) : (
        // Vor dem Meeting kein ausgegrauter Button, sondern ein klarer Hinweis
        <p className="rounded-2xl bg-raised px-4 py-3 text-center text-sm text-ink-2">
          „Untergebracht“ abhaken ab Meeting-Beginn: <span className="font-medium text-ink">{weekdayClock(game.round.meetingAt)}</span>
        </p>
      )}
      <Button variant="secondary" disabled={busy} onClick={() => onAsk(false)}>Nicht geschafft</Button>
    </div>
  )
}

/**
 * Nur fuer den Besitzer: Proberunde starten und beenden, die Wochenrunde
 * vorzeitig schliessen. Was sich nicht zuruecknehmen laesst, wird bestaetigt.
 */
function OwnerPanel({ round, busy, onOwner }: { round: GameRound; busy: boolean; onOwner: (action: OwnerAction) => void }) {
  const [confirm, setConfirm] = useState<Exclude<OwnerAction, 'trial_start'> | null>(null)
  const ask = {
    restart_round: 'Die Runde dieser Woche neu starten? Alle gezogenen und festgelegten Wörter und alle Tipps dieser Runde werden verworfen, auch ein vorzeitiger Schluss. Danach können alle neu ziehen – Punkte aus dieser Runde gibt es keine.',
    close_round: 'Die Runde jetzt für alle schließen? Wer nicht abgehakt hat, hat „nicht geschafft“; Wörter und Punkte werden sichtbar. Die nächste Runde beginnt wie immer am Freitagnachmittag.',
    trial_end: 'Die Proberunde jetzt für alle beenden und auflösen?',
  }
  const run = (action: OwnerAction) => {
    setConfirm(null)
    onOwner(action)
  }
  return (
    <section className="rounded-3xl bg-surface p-5 shadow-card">
      <h2 className="text-sm font-semibold">Für dich als Besitzer</h2>
      {confirm ? (
        <div className="mt-3 rounded-2xl bg-raised p-4">
          <p className="text-sm text-ink-2">{ask[confirm]}</p>
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setConfirm(null)}>Abbrechen</Button>
            <Button className="flex-1" disabled={busy} onClick={() => run(confirm)}>
              {{ trial_end: 'Beenden', restart_round: 'Neu starten', close_round: 'Schließen' }[confirm]}
            </Button>
          </div>
        </div>
      ) : round.trial ? (
        <>
          <p className="mt-0.5 text-sm text-ink-3">Die Proberunde läuft für alle. Sie endet, wenn du sie beendest – oder von selbst, wenn alle fertig sind.</p>
          <Button className="mt-3 w-full" disabled={busy} onClick={() => setConfirm('trial_end')}>Proberunde beenden und auflösen</Button>
        </>
      ) : (
        <>
          <p className="mt-0.5 text-sm text-ink-3">
            Proberunde: zum Vorführen, jederzeit, ohne Punkte. Die Wochenrunde ruht solange und geht danach unverändert weiter.
          </p>
          <Button variant="secondary" className="mt-3 w-full" disabled={busy} onClick={() => run('trial_start')}>Proberunde starten</Button>
          <Button variant={round.phase === 'closed' ? 'primary' : 'outline'} className="mt-2 w-full" disabled={busy} onClick={() => setConfirm('restart_round')}>
            Runde neu starten
          </Button>
          {round.phase === 'closed' && (
            <p className="mt-1 text-center text-sm text-ink-3">Öffnet die Runde dieser Woche wieder, alles beginnt von vorn.</p>
          )}
          {round.phase !== 'closed' && (
            <button type="button" disabled={busy} onClick={() => setConfirm('close_round')} className="mt-3 w-full text-sm font-medium text-ink-3 underline">
              Runde jetzt schließen (z. B. Meeting fällt aus)
            </button>
          )}
        </>
      )}
    </section>
  )
}

const PHASE_LABEL: Record<Phase, string> = { pick: 'Auswahl läuft – Wörter können gezogen werden', countdown: 'Countdown – nur noch Tipps und Festlegen', closed: 'Aufgelöst' }

/**
 * "Spiel verwalten" - nur fuer den Besitzer: Stand der Runde auf einen Blick,
 * Proberunde und Rundensteuerung, gemeinsamer Wortpool und Meeting-Termin.
 */
function AdminView({ game, deck, vocab, busy, now, onOwner }: {
  game: GameView
  deck: Deck
  vocab: Word[]
  busy: boolean
  now: number
  onOwner: (action: OwnerAction) => void
}) {
  const { round } = game
  const players = round.players ?? []
  const ticked = players.filter((p) => p.ticked).length
  const left = round.tipUntil ? minutesLeft(round.tipUntil, now) : null
  return (
    <div className="space-y-4 pb-4">
      <section className="rounded-3xl bg-surface p-5 shadow-card">
        <h2 className="text-sm font-semibold">{round.trial ? 'Proberunde' : 'Diese Runde'}</h2>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-ink-3">Stand</dt>
          <dd>{PHASE_LABEL[round.phase]}{left != null ? ` · noch ${left} Min.` : ''}</dd>
          {!round.trial && (
            <>
              <dt className="text-ink-3">Meeting</dt>
              <dd>{weekdayClock(round.meetingAt)}</dd>
              <dt className="text-ink-3">Schluss</dt>
              <dd>spätestens {weekdayClock(round.end)}</dd>
            </>
          )}
          <dt className="text-ink-3">Mit Wort</dt>
          <dd>
            {players.length === 0
              ? round.phase === 'closed' ? '–' : 'noch niemand'
              : `${players.map((p) => p.name).join(', ')} (${ticked} abgehakt)`}
          </dd>
        </dl>
      </section>

      <OwnerPanel round={round} busy={busy} onOwner={onOwner} />

      <RoundLog />

      <section className="rounded-3xl bg-surface p-5 shadow-card">
        <h2 className="text-sm font-semibold">Wortpool und Termin</h2>
        <p className="mt-0.5 mb-4 text-sm text-ink-3">Gilt für alle Mitspieler, unabhängig von ihrem eigenen Lernfilter.</p>
        <MeetingAdmin deck={deck} vocab={vocab} />
      </section>

      <p className="px-1 text-sm text-ink-3">
        Mitspieler einladen, neue Codes oder entfernen: unter Einstellungen → Mitspieler.
      </p>
    </div>
  )
}

/** Eine aufgeloeste Runde: wer was gesagt hat, wer es erkannt hat. `highlight` hebt die juengste hervor. */
function FeedRound({ round: r, highlight = false, onReveal }: { round: FeedRoundData; highlight?: boolean; onReveal?: () => void }) {
  return (
    <section className={`rounded-3xl bg-surface p-5 shadow-card ${highlight ? 'ring-2 ring-accent' : ''}`}>
      <h2 className="text-sm font-semibold">
        {highlight ? 'Zuletzt aufgelöst' : 'Aufgelöst'} · {r.trial ? 'Proberunde' : 'Runde'} vom {formatDay(r.date)}
      </h2>
      {r.trial && <p className="mt-0.5 text-sm text-ink-3">Nur zum Ausprobieren – ohne Punkte.</p>}
      <ul className="mt-3 divide-y divide-line">
        {r.entries.map((f) => {
          const right = f.tips.filter((t) => t.correct)
          const wrong = f.tips.filter((t) => !t.correct)
          return (
            <li key={f.player} className="py-3">
              <p>
                <span className="font-medium">{f.player}</span>{' '}
                {f.said ? 'hat' : 'wollte'} <span className="font-serif text-lg font-semibold" lang="de">„{f.word}“</span>{' '}
                {f.said ? 'untergebracht' : 'unterbringen – nicht geschafft'}
              </p>
              {f.said && (
                <p className="mt-0.5 text-sm text-ink-3">
                  {right.length ? `Erkannt von ${right.map((t) => t.player).join(', ')}` : 'Von niemandem erkannt'}
                </p>
              )}
              {wrong.length > 0 && (
                <p className="mt-0.5 text-sm text-ink-3">
                  Daneben: {wrong.map((t) => `${t.player} („${t.word}“)`).join(', ')}
                </p>
              )}
            </li>
          )
        })}
      </ul>
      {onReveal && revealKey(r) && (
        <button type="button" onClick={onReveal} className="mt-2 flex items-center gap-1.5 py-1 text-sm font-medium text-accent">
          <Icon name="spark" size={16} /> Auflösung noch einmal ansehen
        </button>
      )}
    </section>
  )
}

/**
 * Uebersicht: Stand der Runde, eigenes Wort, Tipps fuer die Kollegen, die
 * juengste Aufloesung, Rangliste, fruehere Runden (eingeklappt), Regeln.
 */
function Hub({ game, before, deck, chosen, history, busy, now, resolveBar, owner, onDraw, onOpen, onTip, onRules, onGuide, onAdmin, onReveal }: {
  game: GameView
  before: BoardEntry[] | null
  deck: Deck
  chosen: ChosenWord | null
  history: MeetingHistoryEntry[]
  busy: boolean
  now: number
  resolveBar: ReactNode
  owner: boolean
  onDraw: () => void
  onOpen: () => void
  onTip: (target: GameTarget) => void
  onRules: () => void
  onGuide: () => void
  onAdmin: () => void
  onReveal: (round: FeedRoundData) => void
}) {
  const [scope, setScope] = useState<BoardScope>('month')
  const [showFeed, setShowFeed] = useState(false)
  const [latest, ...earlier] = game.feed
  const others = game.players.length > 1
  const stats = meetingStats(history)
  const { round } = game
  const badges = roundBadges(game, now)

  return (
    <div className="space-y-4 pb-4">
      <section className="rounded-3xl bg-surface p-6 shadow-card">
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-medium text-ink-3">
            {round.trial
              ? 'Proberunde zum Ausprobieren'
              : round.phase === 'closed' ? 'Runde beendet' : `Runde bis ${formatDay(round.id)} · Meeting ${weekdayClock(round.meetingAt)}`}
          </p>
          {/* Laeuft eine Proberunde, fuehrt der Besitzer sie von hier aus zu Ende. */}
          {owner && round.trial && (
            <button type="button" onClick={onAdmin} className="shrink-0 text-xs font-medium text-accent">
              Verwalten
            </button>
          )}
        </div>
        {badges.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {badges.map((b) => (
              <li key={b.key} className={`rounded-full px-3 py-1 text-xs font-medium ${b.strong ? 'bg-accent text-accent-ink' : 'bg-accent-soft text-ink'}`}>
                {b.text}
              </li>
            ))}
          </ul>
        )}

        {round.phase === 'closed' ? (
          <p className="mt-4 text-ink-2">
            Diese Runde ist aufgelöst. Die nächste beginnt am {weekdayClock(round.end)} – dann kann wieder gezogen werden.
          </p>
        ) : chosen ? (
          <>
            <p className="mt-4 text-xs font-medium text-ink-3">Dein Wort</p>
            <SecretWord className="mt-1">
              <p className="font-serif text-4xl font-semibold tracking-tight break-words" lang="de">{chosen.term}</p>
              {chosen.meaning && <p className="mt-1 text-ink-2">{chosen.meaning}</p>}
              <WordTags word={chosen} deck={deck} />
            </SecretWord>
            <button type="button" onClick={onOpen} className="mt-3 flex items-center gap-1.5 text-sm font-medium text-accent">
              <Icon name="spark" size={16} /> Erklärung und Satzideen
            </button>
            {chosen.status === 'open' ? (
              <div className="mt-5">
                <p className="mb-2 text-sm text-ink-3">Nach dem Meeting:</p>
                {resolveBar}
              </div>
            ) : (
              <p className="mt-5 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
                Abgehakt: {chosen.status === 'said' ? 'untergebracht' : 'nicht geschafft'}. Dein Wort bleibt geheim, bis die Runde schließt
                {round.tipUntil ? ` – spätestens um ${clock(round.tipUntil)} Uhr` : ''}.
              </p>
            )}
          </>
        ) : game.draw ? (
          <>
            <p role="status" className="mt-4 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
              Du hast noch kein Wort festgelegt – das geht bis zur Auflösung
              {round.phase === 'countdown' && round.chooseUntil ? ` (noch ${minutesLeft(round.chooseUntil, now)} Min.).` : ' der Runde.'}
            </p>
            <Button className="mt-4 w-full" disabled={busy} onClick={onDraw}>
              <Icon name="chat" size={18} /> Auswahl ansehen
            </Button>
          </>
        ) : round.phase === 'countdown' ? (
          <p className="mt-4 text-ink-2">
            {round.firstSaid
              ? `Diese ${round.trial ? 'Proberunde' : 'Runde'} läuft schon: ${round.firstSaid.name} hat um ${clock(round.firstSaid.at)} Uhr ein Wort untergebracht. `
              : `In dieser ${round.trial ? 'Proberunde' : 'Runde'} hat schon jemand ein Wort untergebracht. `}
            {round.trial ? 'Ziehen geht hier nicht mehr.' : `Ziehen geht erst wieder in der nächsten Runde (ab ${weekdayClock(round.end)}).`} Tippen kannst du trotzdem.
          </p>
        ) : (
          <>
            <p className="mt-4 text-ink-2">
              {round.trial
                ? 'Zum Ausprobieren: Zieh drei Wörter, such dir eins aus und hak es gleich ab. Punkte gibt es in der Proberunde nicht.'
                : `Zieh drei Wörter, such dir eins aus und bring es im Meeting unauffällig unter.${others ? ` Klappt es, gibt es ${points(game.points.placed)}.` : ''}`}
            </p>
            <Button className="mt-4 w-full" disabled={busy || !game.canDraw} onClick={onDraw}>
              {busy ? <Spinner /> : <Icon name="chat" size={18} />} Drei Wörter ziehen
            </Button>
            <p className="mt-2 text-center text-sm text-ink-3">Einmal neu ziehen ist erlaubt. Ziehen geht, bis die erste Person ihr Wort untergebracht hat.</p>
          </>
        )}
        {stats.tried > 0 && (
          <p className="mt-4 text-sm text-ink-3">
            {stats.done} von {stats.tried} {stats.tried === 1 ? 'Wort' : 'Wörtern'} untergebracht
            {stats.streak > 1 ? ` · ${stats.streak} in Folge` : ''}
          </p>
        )}
      </section>

      {others && round.phase !== 'closed' && (
        <section className="rounded-3xl bg-surface p-5 shadow-card">
          <h2 className="text-sm font-semibold">Was sagen die anderen?</h2>
          <p className="mt-0.5 text-sm text-ink-3">
            {round.trial ? 'In der Proberunde gibt es keine Punkte.' : `Jeder richtige Tipp bringt ${points(game.points.spotted)}.`} Du kannst deinen Tipp ändern, bis die Runde schließt.
          </p>
          {game.targets.length === 0 ? (
            <p className="mt-4 text-ink-2">Noch hat niemand sonst ein Wort.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {game.targets.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {t.player}
                      {t.ticked && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium">abgehakt</span>}
                    </p>
                    <p className="text-sm text-ink-3">
                      {t.myTip ? <>Dein Tipp: <span className="text-ink-2">{t.myTip.word}</span></> : `Hat ein Wort seit ${formatDay(t.since)}`}
                    </p>
                  </div>
                  <Button variant={t.myTip ? 'outline' : 'secondary'} className="min-h-10 shrink-0 px-4 text-sm" onClick={() => onTip(t)}>
                    {t.myTip ? 'Tipp ändern' : 'Tipp abgeben'}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {latest && <FeedRound round={latest} highlight onReveal={() => onReveal(latest)} />}

      {others && (
        <section className="rounded-3xl bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Rangliste</h2>
            <div role="radiogroup" aria-label="Zeitraum" className="flex gap-1 rounded-xl bg-raised p-1">
              {([['month', monthName(game.month)], ['total', 'Gesamt']] as const).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={scope === value}
                  onClick={() => setScope(value)}
                  className={`rounded-lg px-3 py-1 text-xs font-medium ${scope === value ? 'bg-surface text-ink shadow-card' : 'text-ink-2'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <Board board={game.board} before={before} scope={scope} me={game.me} />
          <p className="mt-2 text-sm text-ink-3">Punkte zählen, sobald eine Runde aufgelöst ist.</p>
        </section>
      )}

      {/* Aeltere Aufloesungen nur auf Wunsch - die Uebersicht bleibt kurz. */}
      {earlier.length > 0 &&
        (showFeed ? (
          earlier.map((r) => <FeedRound key={r.id} round={r} />)
        ) : (
          <button
            type="button"
            onClick={() => setShowFeed(true)}
            className="w-full rounded-3xl bg-surface p-4 text-sm font-medium text-ink-2 shadow-card active:opacity-80"
          >
            Frühere Runden ({earlier.length})
          </button>
        ))}

      {owner && (
        <button type="button" onClick={onAdmin} className="flex w-full items-center justify-between gap-3 rounded-3xl bg-surface p-5 text-left shadow-card active:opacity-80">
          <span>
            <span className="block text-sm font-semibold">Spiel verwalten</span>
            <span className="block text-sm text-ink-2">Proberunde, Runde schließen oder neu starten, Wortpool und Termin.</span>
          </span>
          <Icon name="settings" size={20} className="shrink-0 text-ink-2" />
        </button>
      )}

      <section className="rounded-3xl bg-surface p-5 shadow-card">
        <button type="button" onClick={onGuide} className="flex w-full items-center justify-between gap-3 text-left active:opacity-80">
          <span>
            <span className="block text-sm font-semibold">So geht’s</span>
            <span className="block text-sm text-ink-2">Das Spiel in 6 Schritten, kurz erklärt.</span>
          </span>
          <Icon name="arrow" size={18} className="shrink-0 text-ink-2" />
        </button>
        <button type="button" onClick={onRules} className="mt-3 py-1 text-sm font-medium text-accent">
          Alle Regeln im Detail
        </button>
      </section>
    </div>
  )
}

/**
 * Wortliste zum Tippen (oder Tipp aendern): suchen, antippen, bestaetigen.
 * Gezeigt wird der gemeinsame Wortpool des Spiels - nur daraus kann gezogen
 * worden sein.
 * Ohne Treffer in der Suche hilft die ganze Liste weiter (z. B. nach einer
 * Aenderung des Filters).
 */
function TipPicker({ target, vocab, pool, busy, onTip }: { target: GameTarget; vocab: Word[]; pool: Word[]; busy: boolean; onTip: (word: Word) => void }) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Word | null>(null)
  const sort = (list: Word[]) => [...list].sort((a, b) => a.term.localeCompare(b.term, 'de'))
  const words = useMemo(() => sort(pool.length ? pool : vocab), [pool, vocab])
  const all = useMemo(() => sort(vocab), [vocab])
  const needle = normalize(query)
  const match = (list: Word[]) => list.filter((w) => normalize(w.term).includes(needle))
  const shown = !needle ? words : match(words).length ? match(words) : match(all)

  return (
    <div>
      <h1 className="font-serif text-2xl font-semibold tracking-tight">Welches Wort bringt {target.player} unter?</h1>
      <p className="mt-1 text-ink-2">
        {target.myTip ? <>Dein Tipp bisher: <span className="font-medium">{target.myTip.word}</span>. </> : ''}
        Du kannst den Tipp ändern, bis die Runde schließt. Zur Auswahl stehen die {words.length} Wörter im Spiel.
      </p>
      {target.closing && (
        <p className="mt-3 rounded-2xl bg-raised px-4 py-3 text-sm text-ink-2">
          Dein Tipp schließt die Runde: Alle anderen sind fertig. Danach lässt er sich nicht mehr ändern.
        </p>
      )}
      <input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setPicked(null)
        }}
        type="search"
        placeholder="Wort suchen …"
        aria-label="Wort suchen"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="mt-4 h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"
      />
      {picked && (
        <div className="sticky top-0 z-10 mt-3 rounded-2xl bg-accent-soft p-4">
          <p>
            {target.player} hat <span className="font-serif text-lg font-semibold" lang="de">„{picked.term}“</span>?
          </p>
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setPicked(null)}>Doch nicht</Button>
            <Button className="flex-1" disabled={busy} onClick={() => onTip(picked)}>
              {busy ? <Spinner /> : target.closing ? 'Tipp abgeben und Runde schließen' : 'Tipp abgeben'}
            </Button>
          </div>
        </div>
      )}
      <ul className="mt-3 divide-y divide-line" lang="de">
        {shown.map((w) => (
          <li key={w.id}>
            <button
              type="button"
              onClick={() => setPicked(w)}
              aria-pressed={picked?.id === w.id}
              className={`flex w-full items-baseline justify-between gap-3 px-1 py-2.5 text-left ${picked?.id === w.id ? 'text-accent' : ''}`}
            >
              <span className="font-medium">{w.term}</span>
              <span className="min-w-0 truncate text-sm text-ink-3">{w.meaning}</span>
            </button>
          </li>
        ))}
        {shown.length === 0 && <li className="py-6 text-center text-ink-2">Kein Wort gefunden.</li>}
      </ul>
    </div>
  )
}

/** Das gewaehlte Wort mit Erklaerung und Satzvorschlaegen von Claude. */
function Challenge({ word, deck, claudeOn }: { word: ChosenWord; deck: Deck; claudeOn: boolean }) {
  const [ideas, setIdeas] = useState<ClaudeResults['meeting'][]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function suggest() {
    setBusy(true)
    setError('')
    try {
      const r = await claude('meeting', {
        deck: deck.id,
        term: word.term,
        meaning: word.meaning,
        note: word.note,
        previous: ideas.map((i) => i.sentence),
      })
      setIdeas((list) => [...list, r])
    } catch (err) {
      setError(needsNetText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <section className="rounded-3xl bg-surface p-6 shadow-card">
        <p className="text-xs font-medium text-ink-3">Deine Challenge</p>
        <div className="mt-3 flex items-start justify-between gap-2">
          <p className="font-serif text-4xl font-semibold tracking-tight break-words" lang="de">{word.term}</p>
          <SpeakButton text={word.term} />
        </div>
        <p className="mt-1 text-lg text-ink-2">{word.meaning}</p>
        <WordTags word={word} deck={deck} />
        {word.note && <p className="mt-3 text-sm text-ink-2">{word.note}</p>}
        {word.ex && (
          <div className="mt-4 border-t border-line pt-4">
            <p>{word.ex}</p>
            {word.exGloss && <p className="mt-0.5 text-sm text-ink-3">{word.exGloss}</p>}
          </div>
        )}
      </section>

      {claudeOn && (
        <section className="rounded-3xl bg-surface p-5 shadow-card">
          <p className="text-sm font-semibold">Satz fürs Meeting</p>
          {ideas.length === 0 && <p className="mt-1 text-sm text-ink-3">Claude schlägt vor, wie das Wort unauffällig unterkommt.</p>}
          <ul className="mt-3 space-y-3">
            {ideas.map((idea, i) => (
              <li key={i} className="rounded-2xl bg-accent-soft p-3">
                <p>„{idea.sentence}“</p>
                <p className="mt-1 text-sm text-ink-3">{idea.situation}</p>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={suggest}
            disabled={busy}
            className="mt-3 flex items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-sm font-medium text-ink-2 active:bg-raised disabled:opacity-50"
          >
            {busy ? <Spinner size={14} /> : <Icon name="spark" size={16} />} {ideas.length ? 'Noch ein Vorschlag' : 'Vorschlag holen'}
          </button>
          {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
        </section>
      )}
    </div>
  )
}
