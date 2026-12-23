import { useEffect, useMemo, useState } from 'react'
import { feedbackNews, proposalNews, refresh, useStore } from '../lib/store.js'
import { deckOf } from '../lib/decks.js'
import { describeFilter, filterActive, filterOf, filterVocab, newPerDayOf } from '../lib/filters.js'
import { monthName, rankOf, roundBadges, teaserState } from '../lib/meeting.js'
import { formatDay, today } from '../lib/dates.js'
import { buildVocabQueue } from '../lib/session.js'
import { summarize } from '../lib/stats.js'
import type { StartOptions, TabName, TabTarget } from '../lib/types.js'
import { Button, Icon, Section, Spinner, percent, type IconName } from '../components/ui.jsx'
import SecretWord from '../components/SecretWord.jsx'
import { InstallBanner } from '../components/InstallHint.jsx'

function SyncStatus() {
  const sync = useStore((s) => s.sync)
  const pending = useStore((s) => s.dirty.cards.length)
  const label =
    sync.status === 'syncing' ? 'Abgleich läuft' :
    sync.status === 'offline' ? 'Offline' :
    sync.status === 'error' ? 'Abgleich fehlgeschlagen' :
    pending ? `${pending} ausstehend` : 'Abgeglichen'
  return (
    <button
      type="button"
      onClick={() => refresh()}
      title={sync.message || 'Jetzt abgleichen'}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${sync.status === 'error' ? 'bg-bad-soft text-bad' : 'bg-raised text-ink-2'}`}
    >
      {sync.status === 'syncing' ? <Spinner size={12} /> : <Icon name="sync" size={14} />}
      {label}
    </button>
  )
}

function Tile({ label, value, unit, icon }: { label: string; value: string | number; unit?: string; icon?: IconName }) {
  return (
    <div className="rounded-3xl bg-surface p-4 shadow-card">
      <p className="flex items-center gap-1 text-xs font-medium text-ink-3">
        {icon && <Icon name={icon} size={14} />}
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold">
        {value}
        {unit && <span className="ml-1 text-sm font-medium text-ink-3">{unit}</span>}
      </p>
    </div>
  )
}

/**
 * Die Meeting-Challenge auf der Startseite. Der Knopf heisst immer "Zum Spiel"
 * und fuehrt in die Uebersicht - gezogen, abgehakt und getippt wird erst dort.
 * Hinweis, Hervorhebung und Hinweis-Chips zeigen, ob dort etwas ansteht.
 */
function MeetingTeaser({ onOpen, onRules, onAdmin }: { onOpen: () => void; onRules: () => void; onAdmin: () => void }) {
  // Ein gespeicherter Stand aus einer aelteren App-Version kennt noch keine Runden.
  const game = useStore((s) => (s.game?.round ? s.game : null))
  const owner = useStore((s) => s.me.owner)
  const mine = game?.mine
  const others = (game?.players.length ?? 1) > 1
  const me = game?.board.find((p) => p.name === game.me)
  const tipUntil = game?.round.tipUntil
  // Im Countdown jede Minute neu zeichnen, damit "Noch X Min." stimmt.
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setNow(Date.now())
    if (!tipUntil) return
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [tipUntil])
  const { hint, urgent } = teaserState(game)
  const badges = roundBadges(game, now, { compact: true })
  return (
    <Section title="Meeting-Challenge" hint={hint}>
      {mine && (
        <SecretWord className="-mt-1 mb-4">
          <p className="font-serif text-3xl font-semibold tracking-tight break-words" lang="de">{mine.word}</p>
        </SecretWord>
      )}
      {badges.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-1.5">
          {badges.map((b) => (
            <li key={b.key} className={`rounded-full px-3 py-1 text-xs font-medium ${b.strong ? 'bg-accent text-accent-ink' : 'bg-accent-soft text-ink'}`}>
              {b.text}
            </li>
          ))}
        </ul>
      )}
      <Button variant={urgent ? 'primary' : 'secondary'} className="w-full" onClick={onOpen}>
        <Icon name="chat" size={18} /> Zum Spiel
      </Button>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1">
        <button type="button" onClick={onRules} className="text-sm font-medium text-accent">
          So geht’s – kurz erklärt
        </button>
        {owner && (
          <button type="button" onClick={onAdmin} className="text-sm font-medium text-ink-2">
            Spiel verwalten
          </button>
        )}
      </div>
      {game && others && me && (
        <p className="mt-1 text-sm text-ink-3">
          Platz {rankOf(game.board, me)} von {game.board.length} · {me.month} {me.month === 1 ? 'Punkt' : 'Punkte'} im {monthName(game.month)}
        </p>
      )}
    </Section>
  )
}

/** Hinweis auf Neues im Feedback: neue Meldungen (Besitzer) bzw. Antworten (meldende Person). */
function FeedbackHint({ onOpen }: { onOpen: () => void }) {
  const feedback = useStore((s) => s.feedback)
  const feedbackSeen = useStore((s) => s.feedbackSeen)
  const me = useStore((s) => s.me)
  const { reports, answers } = useMemo(() => feedbackNews({ feedback, feedbackSeen, me }), [feedback, feedbackSeen, me])
  if (!reports && !answers) return null
  const text = reports
    ? `${reports === 1 ? '1 neue Meldung' : `${reports} neue Meldungen`} im Feedback`
    : answers === 1 ? 'Neues zu deiner Meldung im Feedback' : `Neues zu ${answers} deiner Meldungen im Feedback`
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center justify-between gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-left text-sm"
    >
      <span className="flex items-center gap-2 font-medium">
        <Icon name="chat" size={18} className="text-accent" />
        {text}
      </span>
      <span className="shrink-0 font-medium text-accent">Ansehen</span>
    </button>
  )
}

function ProposalHint({ onOpen }: { onOpen: () => void }) {
  const proposals = useStore((s) => s.proposals)
  const proposalsSeen = useStore((s) => s.proposalsSeen)
  const me = useStore((s) => s.me)
  const { open, decided } = useMemo(() => proposalNews({ proposals, proposalsSeen, me }), [proposals, proposalsSeen, me])
  if (!open && !decided) return null
  const text = open
    ? open === 1 ? '1 neuer Wortvorschlag' : `${open} neue Wortvorschläge`
    : decided === 1 ? 'Über deinen Wortvorschlag ist entschieden' : `Über ${decided} deiner Wortvorschläge ist entschieden`
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center justify-between gap-3 rounded-2xl bg-accent-soft px-4 py-3 text-left text-sm"
    >
      <span className="flex items-center gap-2 font-medium">
        <Icon name="book" size={18} className="text-accent" />
        {text}
      </span>
      <span className="shrink-0 font-medium text-accent">Ansehen</span>
    </button>
  )
}

export default function Home({ onStart, onNavigate }: { onStart: (options: StartOptions) => void; onNavigate: (tab: TabName, target?: TabTarget) => void }) {
  const { data, progress, days, settings, deck: deckId } = useStore((s) => s)
  const deck = deckOf(deckId)
  const date = today()

  const filter = filterOf(settings, deck.id)
  const newPerDay = newPerDayOf(settings, deck.id)
  // Filter nur, wenn der Stapel welche kennt; ein alter Eintrag soll nichts ausblenden.
  const filtering = deck.filters && filterActive(filter, data.vocab)
  const filtered = useMemo(
    () => (filtering ? filterVocab(data.vocab, filter, deck) : data.vocab),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.vocab, filtering, JSON.stringify(filter), deck],
  )

  const view = useMemo(() => {
    const queue = buildVocabQueue({
      vocab: filtered,
      progress,
      dirs: deck.dirs,
      today: date,
      newPerDay,
      newToday: days[date]?.newCards ?? 0,
      sessionSize: Infinity,
    })
    return {
      queue,
      summary: summarize({ vocab: data.vocab, progress, days, today: date, dirs: deck.dirs }),
    }
  }, [data, filtered, progress, days, newPerDay, date, deck])

  const sync = useStore((s) => s.sync)
  const { queue, summary } = view
  const todo = queue.dueTotal + queue.newAllowed
  const extraNew = queue.newTotal - queue.newAllowed

  return (
    <div className="space-y-4 pb-2">
      <header className="flex items-center justify-between pt-2">
        <div>
          <h1 className="font-serif text-3xl font-semibold tracking-tight">Checkst du?</h1>
          <p className="text-sm text-ink-3">{formatDay(date, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <SyncStatus />
      </header>

      <FeedbackHint onOpen={() => onNavigate('settings', 'feedback')} />
      <ProposalHint onOpen={() => onNavigate('words', 'proposals')} />
      <InstallBanner />

      {/* Reihenfolge: zuerst Lernen (die taegliche Aufgabe), dann das
          Meeting-Spiel, dann Stoebern. Kehrt 4863e4c bewusst um. */}
      {filtering && (
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="flex w-full items-center justify-between gap-3 rounded-2xl bg-accent-soft px-4 py-2.5 text-left text-sm"
        >
          <span>
            <span className="font-medium">Filter: </span>
            {describeFilter(filter, data.vocab)} · {filtered.length} {filtered.length === 1 ? 'Wort' : 'Wörter'}
          </span>
          <span className="shrink-0 font-medium text-accent">Ändern</span>
        </button>
      )}

      <section className="rounded-3xl bg-surface p-5 shadow-card">
        {data.vocab.length > 0 && filtered.length === 0 ? (
          <>
            <p className="text-lg font-semibold">Kein Wort passt zum Filter</p>
            <p className="mt-1 text-ink-2">{describeFilter(filter, data.vocab)}</p>
            <Button variant="outline" className="mt-5 w-full" onClick={() => onNavigate('settings')}>
              Filter ändern
            </Button>
          </>
        ) : data.vocab.length === 0 ? (
          <>
            <p className="text-lg font-semibold">{sync.status === 'syncing' ? 'Lädt …' : 'Noch keine Wörter'}</p>
            {sync.status !== 'syncing' && <p className="mt-1 text-ink-2">{deck.empty}</p>}
          </>
        ) : todo > 0 ? (
          <>
            <p className="text-sm font-medium text-ink-3">Heute</p>
            <p className="mt-1 text-6xl font-semibold tracking-tight">{todo}</p>
            <p className="mt-1 text-ink-2">
              {queue.dueTotal} fällig · {queue.newAllowed} neu
            </p>
            <Button className="mt-5 w-full" onClick={() => onStart({ kind: 'vocab' })}>
              Lernen <Icon name="arrow" size={18} />
            </Button>
          </>
        ) : (
          <>
            <p className="flex items-center gap-2 text-lg font-semibold">
              <Icon name="check" className="text-good" /> Für heute erledigt
            </p>
            <p className="mt-1 text-ink-2">
              {summary.forecast[1]?.count
                ? `Morgen ${summary.forecast[1].count === 1 ? 'wird 1 Karte' : `werden ${summary.forecast[1].count} Karten`} fällig.`
                : 'Morgen ist nichts fällig.'}
            </p>
            {extraNew > 0 && (
              <Button variant="outline" className="mt-5 w-full" onClick={() => onStart({ kind: 'vocab', extraNew: true })}>
                Weitere neue Karten lernen ({extraNew})
              </Button>
            )}
          </>
        )}
      </section>

      <div className="grid grid-cols-3 gap-3">
        <Tile label="Serie" icon="flame" value={summary.streak} unit={summary.streak === 1 ? 'Tag' : 'Tage'} />
        <Tile label="Gelernt" value={`${summary.wordsLearned}/${summary.words}`} />
        <Tile label="Trefferquote" value={percent(summary.accuracyWeek)} />
      </div>

      {deck.meetingMode && data.vocab.length > 0 && (
        <MeetingTeaser
          onOpen={() => onStart({ kind: 'meeting' })}
          onRules={() => onStart({ kind: 'meeting', view: 'guide' })}
          onAdmin={() => onStart({ kind: 'meeting', view: 'admin' })}
        />
      )}

      {deck.randomMode && data.vocab.length > 0 && (
        <Section title="Zufallswort" hint="Einfach stöbern – ohne Einfluss auf deinen Lernstand.">
          <Button variant="secondary" className="w-full" onClick={() => onStart({ kind: 'random' })}>
            <Icon name="shuffle" size={18} /> Zufälliges Wort zeigen
          </Button>
        </Section>
      )}
    </div>
  )
}
