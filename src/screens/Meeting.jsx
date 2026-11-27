import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { claude } from '../lib/api.js'
import { formatDay } from '../lib/dates.js'
import { deckOf } from '../lib/decks.js'
import { DEFAULT_FILTER, describeFilter } from '../lib/filters.js'
import { normalize } from '../lib/grade.js'
import { RULES, meetingPool, meetingStats, monthName, rankOf } from '../lib/meeting.js'
import { gameAction, getState, loadGame, useStore } from '../lib/store.js'
import { Button, Icon, Spinner } from '../components/ui.jsx'
import SpeakButton from '../components/SpeakButton.jsx'
import WordTags from '../components/WordTags.jsx'

const points = (n) => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`
const message = (err) => (err.code === 'offline' ? 'Dafür brauchst du eine Internetverbindung.' : err.message)
const clock = (iso) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })

/** Kurzbeschreibung des gemeinsamen Wortpools, z. B. "Nur Jugendwörter des Jahres". */
const describePool = (filter, vocab) => describeFilter({ ...DEFAULT_FILTER, ...filter }, vocab) || 'Alle Wörter'

/**
 * Meeting-Spiel: drei Woerter ziehen, eins waehlen, im Meeting unterbringen
 * und danach abhaken. Die Kollegen tippen, welches Wort es war. Den Stand
 * haelt der Server (Blaetter "Challenges" und "Tipps"), damit alle dieselbe
 * Rangliste sehen. Im Team laeuft immer nur eine Challenge, und gezogen wird
 * auf dem Server aus dem gemeinsamen Wortpool.
 */
export default function Meeting({ onClose }) {
  const [deck] = useState(() => deckOf(getState().deck))
  const vocab = useStore((s) => s.data.vocab)
  const claudeOn = useStore((s) => s.data.claude)
  const game = useStore((s) => s.game)
  const owner = useStore((s) => s.me.owner)

  const [view, setView] = useState('hub') // hub | draw | challenge | tip | outcome
  const [target, setTarget] = useState(null) // Challenge eines Kollegen, auf die getippt wird
  const [outcome, setOutcome] = useState(null) // nach dem Abhaken: { term, done }
  const [picked, setPicked] = useState(null) // gezogenes Wort, das noch bestaetigt werden muss
  const [confirmPass, setConfirmPass] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const byId = useMemo(() => new Map(vocab.map((w) => [w.id, w])), [vocab])
  // Fuers Tippen: derselbe Wortpool, aus dem gezogen wird
  const pool = useMemo(() => meetingPool(vocab, game?.filter, deck), [vocab, game?.filter, deck])

  useEffect(() => {
    loadGame().then((ok) => {
      setLoading(false)
      if (!ok) setError('Der Spielstand ließ sich nicht laden. Bist du online?')
    })
  }, [])

  /** Fuehrt einen Zug aus; bei einem Fehler bleibt die Ansicht stehen und zeigt ihn. */
  async function act(body, then) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await gameAction(body)
      then?.()
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  const history = game?.history ?? []
  const mine = game?.mine ?? null
  const chosen = mine ? (byId.get(mine.wordId) ?? { id: mine.wordId, term: mine.word, meaning: '' }) : null
  const draw = game?.draw ?? null
  const options = (draw?.options ?? []).map((id) => byId.get(id)).filter(Boolean)

  const back = () => {
    setError('')
    setPicked(null)
    setConfirmPass(false)
    setView('hub')
  }

  /** Zur Auswahl: vorhandene zeigen, sonst auf dem Server ziehen. */
  function openDraw() {
    setError('')
    setPicked(null)
    setConfirmPass(false)
    if (draw) setView('draw')
    else act({ action: 'draw' }, () => setView('draw'))
  }

  const redraw = () => {
    setPicked(null)
    act({ action: 'redraw' })
  }

  const choose = (word) => act({ action: 'choose', wordId: word.id }, () => {
    setPicked(null)
    setView('challenge')
  })

  const pass = () => act({ action: 'pass' }, back)

  const resolve = (said) => {
    const term = mine.word
    act({ action: 'resolve', said }, () => {
      setOutcome({ term, done: said })
      setView('outcome')
    })
  }

  const release = () => act({ action: 'release' })

  let title = 'Meeting-Challenge'
  let body
  let footer = null
  let onBack = null

  if (view === 'outcome' && outcome) {
    const stats = meetingStats(history)
    const others = (game?.players.length ?? 1) > 1
    body = (
      <div className="flex flex-col justify-center pt-16 text-center">
        <p className="font-serif text-4xl font-semibold tracking-tight">{outcome.done ? 'Stark!' : 'Nächstes Mal'}</p>
        <p className="mt-3 text-lg text-ink-2">
          {outcome.done ? `„${outcome.term}“ ist im Meeting gefallen.` : `„${outcome.term}“ hat diesmal nicht gepasst.`}
        </p>
        {outcome.done && others && <p className="mt-2 font-medium text-accent">+{points(game.points.placed)}</p>}
        {outcome.done && others && (game.waiting ?? []).length > 0 && (
          <p className="mt-6 text-sm text-ink-3">Das Wort bleibt geheim, bis alle getippt haben – spätestens bis morgen.</p>
        )}
        <p className="mt-8 text-sm text-ink-3">
          {stats.done} von {stats.tried} {stats.tried === 1 ? 'Challenge' : 'Challenges'} geschafft
          {stats.streak > 1 ? ` · ${stats.streak} in Folge` : ''}
        </p>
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
    footer = (
      <div className="space-y-2">
        <p className="text-center text-sm text-ink-3">Nach dem Meeting:</p>
        <div className="flex gap-2">
          <Button variant="secondary" className="flex-1" disabled={busy} onClick={() => resolve(false)}>Nicht geschafft</Button>
          <Button className="flex-1" disabled={busy} onClick={() => resolve(true)}>
            <Icon name="check" size={18} /> Untergebracht
          </Button>
        </div>
      </div>
    )
  } else if (view === 'draw' && draw) {
    onBack = back
    body = (
      <div>
        <h1 className="font-serif text-2xl font-semibold tracking-tight">Welches Wort schaffst du?</h1>
        <p className="mt-1 text-ink-2">
          Such dir eins aus und bring es im nächsten Meeting unauffällig unter. Festgelegt ist festgelegt – das Wort lässt sich danach nicht mehr wechseln.
        </p>
        <p className="mt-2 text-sm text-ink-3">Für dich reserviert bis {clock(draw.expires)} Uhr.</p>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.ul
            key={draw.options.join(',')}
            className="mt-5 space-y-3"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            {options.map((word) => (
              <li key={word.id}>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPicked(word)}
                  aria-pressed={picked?.id === word.id}
                  className={`w-full rounded-3xl bg-surface p-5 text-left shadow-card active:opacity-80 disabled:opacity-60 ${picked?.id === word.id ? 'ring-2 ring-accent' : ''}`}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-serif text-2xl font-semibold tracking-tight" lang="de">{word.term}</span>
                    <span className="shrink-0 text-sm font-medium text-accent">{picked?.id === word.id ? 'Ausgewählt' : 'Nehmen'}</span>
                  </span>
                  <span className="mt-1 block text-ink-2">{word.meaning}</span>
                  <WordTags word={word} deck={deck} />
                  {word.ex && <span className="mt-2 block text-sm text-ink-3">„{word.ex.replace(/^„|“$/g, '')}“</span>}
                </button>
              </li>
            ))}
          </motion.ul>
        </AnimatePresence>
        {options.length < draw.options.length && (
          <p className="mt-3 text-sm text-ink-3">Ein gezogenes Wort fehlt auf diesem Gerät – gleiche in den Einstellungen mit dem Sheet ab.</p>
        )}
      </div>
    )
    footer = picked ? (
      <div className="rounded-2xl bg-accent-soft p-4">
        <p>
          <span className="font-serif text-lg font-semibold" lang="de">„{picked.term}“</span> festlegen? Danach lässt sich das Wort nicht mehr ändern.
        </p>
        <div className="mt-3 flex gap-2">
          <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setPicked(null)}>Doch nicht</Button>
          <Button className="flex-1" disabled={busy} onClick={() => choose(picked)}>
            {busy ? <Spinner /> : 'Festlegen'}
          </Button>
        </div>
      </div>
    ) : confirmPass ? (
      <div className="rounded-2xl bg-raised p-4">
        <p className="text-sm text-ink-2">Ohne Wort zurückgeben? Dann kannst du heute nicht mehr ziehen, und die Kollegen sind wieder dran.</p>
        <div className="mt-3 flex gap-2">
          <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setConfirmPass(false)}>Abbrechen</Button>
          <Button className="flex-1" disabled={busy} onClick={pass}>Zurückgeben</Button>
        </div>
      </div>
    ) : (
      <div className="space-y-1">
        <Button variant="secondary" className="w-full" disabled={busy || draw.redrawsLeft === 0} onClick={redraw}>
          <Icon name="shuffle" size={18} /> {draw.redrawsLeft > 0 ? 'Neu ziehen' : 'Neu ziehen schon genutzt'}
        </Button>
        <p className="text-center text-xs text-ink-3">
          {draw.redrawsLeft > 0
            ? `Nur ${draw.redrawsLeft === 1 ? 'einmal' : `${draw.redrawsLeft}-mal`} möglich – die drei Wörter hier sind dann weg.`
            : 'Such dir eins der drei Wörter aus.'}
        </p>
        <button type="button" onClick={() => setConfirmPass(true)} disabled={busy} className="w-full py-1 text-sm font-medium text-ink-3">
          Heute keins nehmen
        </button>
      </div>
    )
  } else if (view === 'draw') {
    // Die Auswahl ist verfallen oder jemand anderes war schneller.
    onBack = back
    body = <p className="px-2 pt-10 text-center text-ink-2">Diese Auswahl gilt nicht mehr.</p>
    footer = <Button className="w-full" onClick={back}>Zur Übersicht</Button>
  } else if (!game) {
    body = loading ? (
      <div className="flex justify-center pt-24 text-ink-3"><Spinner size={28} /></div>
    ) : (
      <p className="px-2 pt-10 text-center text-ink-2">Das Meeting-Spiel braucht beim ersten Öffnen eine Internetverbindung.</p>
    )
  } else {
    body = (
      <Hub
        game={game}
        deck={deck}
        vocab={vocab}
        chosen={chosen}
        history={history}
        busy={busy}
        owner={owner}
        onDraw={openDraw}
        onOpen={() => setView('challenge')}
        onResolve={resolve}
        onRelease={release}
        onTip={(t) => {
          setTarget(t)
          setError('')
          setView('tip')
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
          <span className="size-10" />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-3">
          {error && <p role="alert" className="mb-4 rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">{error}</p>}
          {body}
        </div>
        {footer && <footer className="pb-safe px-5 pt-2">{footer}</footer>}
      </div>
    </div>
  )
}

/** Die Spielregeln, aufklappbar. Die Zahlen kommen vom Server, damit Text und Regeln zusammenpassen. */
function Rules({ game, vocab }) {
  const rules = game.rules ?? RULES
  const others = game.players.length > 1
  return (
    <details className="group rounded-3xl bg-surface p-5 shadow-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-semibold">
        Spielregeln
        <Icon name="arrow" size={18} className="rotate-90 text-ink-3 transition-transform group-open:-rotate-90" />
      </summary>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-ink-2">
        <li>Im Team läuft immer nur <strong>eine Challenge</strong>. Wer zieht, ist dran – die anderen warten, bis abgehakt ist.</li>
        <li>
          Du ziehst drei Wörter und darfst <strong>einmal neu ziehen</strong>. Die ersten drei sind dann weg. Die Auswahl bleibt {rules.drawMinutes} Minuten für dich reserviert.
        </li>
        <li>Hast du ein Wort festgelegt, lässt es sich <strong>nicht mehr wechseln</strong>. Nimmst du keins, kannst du an dem Tag nicht noch einmal ziehen.</li>
        <li>
          Bring das Wort im nächsten Meeting unauffällig unter und hak danach ab.
          {others ? ` Untergebracht: ${points(game.points.placed)}.` : ''} Nach {rules.openDays} Tagen ohne Abhaken gilt es als nicht geschafft.
        </li>
        {others && (
          <li>
            Die anderen tippen, welches Wort es war – ein Tipp, nicht änderbar. Wer es als Erste:r richtig hat, bekommt {points(game.points.spotted)}. Aufgelöst wird, wenn alle getippt haben, spätestens am nächsten Tag.
          </li>
        )}
      </ol>
      <p className="mt-3 text-xs text-ink-3">
        Wörter im Spiel: {describePool(game.filter, vocab)} · derbe Wörter nie. Den Wortpool legt der Besitzer der App fest, er gilt für alle.
      </p>
    </details>
  )
}

/** Uebersicht: laufende Challenge, Tipps fuer die Kollegen, Rangliste, Aufloesungen, Regeln. */
function Hub({ game, deck, vocab, chosen, history, busy, owner, onDraw, onOpen, onResolve, onRelease, onTip }) {
  const [scope, setScope] = useState('month') // month | total
  const [confirmRelease, setConfirmRelease] = useState(false)
  const others = game.players.length > 1
  const stats = meetingStats(history)
  const board = [...game.board].sort((a, b) => b[scope] - a[scope] || b.total - a.total || a.name.localeCompare(b.name, 'de'))
  // Eigene Challenge geht vor: Aus der Zeit vor der Teamregel koennen noch mehrere laufen.
  const active = game.active
  const someoneElse = active && !active.mine && !chosen && !game.draw ? active : null

  return (
    <div className="space-y-4 pb-4">
      <section className="rounded-3xl bg-surface p-6 shadow-card">
        <p className="text-xs font-medium text-ink-3">{someoneElse ? 'Gerade dran' : 'Deine Challenge'}</p>
        {someoneElse ? (
          <>
            <p className="mt-2 font-serif text-3xl font-semibold tracking-tight">{someoneElse.player}</p>
            <p className="mt-1 text-ink-2">
              {someoneElse.status === 'drawn'
                ? 'sucht sich gerade ein Wort aus.'
                : `hat seit ${formatDay(someoneElse.since)} ein Wort. Achte im nächsten Meeting darauf!`}
            </p>
            <p className="mt-3 text-sm text-ink-3">Im Team läuft immer nur eine Challenge. Sobald sie abgehakt ist, kann wieder jemand ziehen.</p>
            {owner && (
              confirmRelease ? (
                <div className="mt-4 rounded-2xl bg-raised p-4">
                  <p className="text-sm text-ink-2">
                    Die Challenge von {someoneElse.player} beenden? {someoneElse.status === 'open' ? 'Sie zählt dann als nicht geschafft.' : 'Die Auswahl verfällt.'}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setConfirmRelease(false)}>Abbrechen</Button>
                    <Button className="flex-1" disabled={busy} onClick={() => { setConfirmRelease(false); onRelease() }}>Beenden</Button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmRelease(true)} className="mt-3 text-sm font-medium text-ink-3 underline">
                  Als Besitzer beenden
                </button>
              )
            )}
          </>
        ) : chosen ? (
          <>
            <p className="mt-2 font-serif text-4xl font-semibold tracking-tight break-words" lang="de">{chosen.term}</p>
            {chosen.meaning && <p className="mt-1 text-ink-2">{chosen.meaning}</p>}
            <WordTags word={chosen} deck={deck} />
            <button type="button" onClick={onOpen} className="mt-3 flex items-center gap-1.5 text-sm font-medium text-accent">
              <Icon name="spark" size={16} /> Erklärung und Satzideen
            </button>
            <p className="mt-5 text-sm text-ink-3">Nach dem Meeting:</p>
            <div className="mt-2 grid gap-2">
              <Button disabled={busy} onClick={() => onResolve(true)}>
                <Icon name="check" size={18} /> Untergebracht
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => onResolve(false)}>Nicht geschafft</Button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-2 text-ink-2">
              Zieh drei Wörter, such dir eins aus und bring es im nächsten Meeting unauffällig unter.
              {others ? ` Klappt es, gibt es ${points(game.points.placed)}.` : ''}
            </p>
            {game.draw ? (
              <Button className="mt-4 w-full" disabled={busy} onClick={onDraw}>
                <Icon name="chat" size={18} /> Auswahl ansehen
              </Button>
            ) : game.passed ? (
              <p className="mt-4 rounded-2xl bg-raised px-4 py-3 text-sm text-ink-2">Du hast heute schon gezogen und keins genommen. Morgen bist du wieder dabei.</p>
            ) : (
              <>
                <Button className="mt-4 w-full" disabled={busy || !game.canDraw} onClick={onDraw}>
                  {busy ? <Spinner /> : <Icon name="chat" size={18} />} Drei Wörter ziehen
                </Button>
                <p className="mt-2 text-center text-xs text-ink-3">Einmal neu ziehen ist erlaubt.</p>
              </>
            )}
          </>
        )}
        {game.waiting.map((w) => (
          <p key={w.id} className="mt-4 rounded-2xl bg-accent-soft px-4 py-3 text-sm">
            „{w.word}“ ist abgehakt. Das Wort bleibt geheim, bis alle getippt haben – spätestens bis morgen.
          </p>
        ))}
        {stats.tried > 0 && (
          <p className="mt-4 text-sm text-ink-3">
            {stats.done} von {stats.tried} {stats.tried === 1 ? 'Challenge' : 'Challenges'} geschafft
            {stats.streak > 1 ? ` · ${stats.streak} in Folge` : ''}
          </p>
        )}
      </section>

      {others && (
        <section className="rounded-3xl bg-surface p-5 shadow-card">
          <h2 className="text-sm font-semibold">Was haben die anderen gesagt?</h2>
          <p className="mt-0.5 text-sm text-ink-3">
            Wer ein Wort als Erste:r erkennt, bekommt {points(game.points.spotted)}. Ein Tipp pro Challenge.
          </p>
          {game.targets.length === 0 ? (
            <p className="mt-4 text-ink-2">Gerade hat niemand sonst eine Challenge laufen.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {game.targets.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-medium">{t.player}</p>
                    <p className="text-sm text-ink-3">
                      {t.myTip ? <>Dein Tipp: <span className="text-ink-2">{t.myTip.word}</span> · Auflösung folgt</> : `Challenge seit ${formatDay(t.since)}`}
                    </p>
                  </div>
                  {!t.myTip && (
                    <Button variant="secondary" className="min-h-10 shrink-0 px-4 text-sm" onClick={() => onTip(t)}>Tippen</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {others && (
        <section className="rounded-3xl bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">Rangliste</h2>
            <div role="radiogroup" aria-label="Zeitraum" className="flex gap-1 rounded-xl bg-raised p-1">
              {[['month', monthName(game.month)], ['total', 'Gesamt']].map(([value, label]) => (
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
          <ol className="mt-3 divide-y divide-line">
            {board.map((p) => (
              <li key={p.name} className="flex items-center gap-3 py-2.5">
                <span className="w-5 text-center text-sm font-semibold text-ink-3 tabular-nums">{rankOf(board, p, scope)}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate ${p.name === game.me ? 'font-semibold' : 'font-medium'}`}>
                    {p.name}{p.name === game.me && <span className="font-normal text-ink-3"> · du</span>}
                  </span>
                  <span className="block text-xs text-ink-3">{p.placed}× untergebracht · {p.spotted}× erkannt</span>
                </span>
                <span className="shrink-0 text-lg font-semibold tabular-nums">{p[scope]}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {others && game.feed.length > 0 && (
        <section className="rounded-3xl bg-surface p-5 shadow-card">
          <h2 className="text-sm font-semibold">Aufgelöst</h2>
          <ul className="mt-3 divide-y divide-line">
            {game.feed.map((f) => (
              <li key={f.id} className="py-3">
                <p>
                  <span className="font-medium">{f.player}</span>{' '}
                  {f.said ? 'hat' : 'wollte'} <span className="font-serif text-lg font-semibold" lang="de">„{f.word}“</span>{' '}
                  {f.said ? 'untergebracht' : 'unterbringen – nicht geschafft'}
                </p>
                <p className="mt-0.5 text-sm text-ink-3">
                  {formatDay(f.date)}
                  {f.said && (f.spotter ? ` · erkannt von ${f.spotter}` : ' · von niemandem erkannt')}
                </p>
                {f.tips.some((t) => !t.correct) && (
                  <p className="mt-1 text-sm text-ink-3">
                    Daneben: {f.tips.filter((t) => !t.correct).map((t) => `${t.player} („${t.word}“)`).join(', ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Rules game={game} vocab={vocab} />
    </div>
  )
}

/**
 * Wortliste zum Tippen: suchen, antippen, bestaetigen. Gezeigt wird der
 * gemeinsame Wortpool des Spiels - nur daraus kann gezogen worden sein.
 * Ohne Treffer in der Suche hilft die ganze Liste weiter (z. B. nach einer
 * Aenderung des Filters).
 */
function TipPicker({ target, vocab, pool, busy, onTip }) {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState(null)
  const sort = (list) => [...list].sort((a, b) => a.term.localeCompare(b.term, 'de'))
  const words = useMemo(() => sort(pool.length ? pool : vocab), [pool, vocab])
  const all = useMemo(() => sort(vocab), [vocab])
  const needle = normalize(query)
  const match = (list) => list.filter((w) => normalize(w.term).includes(needle))
  const shown = !needle ? words : match(words).length ? match(words) : match(all)

  return (
    <div>
      <h1 className="font-serif text-2xl font-semibold tracking-tight">Welches Wort hat {target.player} untergebracht?</h1>
      <p className="mt-1 text-ink-2">Du hast einen Tipp, und er lässt sich nicht ändern. Zur Auswahl stehen die {words.length} Wörter im Spiel.</p>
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
            {target.player} hat <span className="font-serif text-lg font-semibold" lang="de">„{picked.term}“</span> gesagt?
          </p>
          <div className="mt-3 flex gap-2">
            <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setPicked(null)}>Doch nicht</Button>
            <Button className="flex-1" disabled={busy} onClick={() => onTip(picked)}>
              {busy ? <Spinner /> : 'Tipp abgeben'}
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
function Challenge({ word, deck, claudeOn }) {
  const [ideas, setIdeas] = useState([])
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
      setError(message(err))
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
          <SpeakButton text={word.term} lang="de" />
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
