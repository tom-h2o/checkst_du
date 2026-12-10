import { useMemo } from 'react'
import { refresh, useStore } from '../lib/store.js'
import { deckOf } from '../lib/decks.js'
import { describeFilter, filterActive, filterOf, filterVocab, newPerDayOf } from '../lib/filters.js'
import { monthName, rankOf, roundBadges } from '../lib/meeting.js'
import { formatDay, today } from '../lib/dates.js'
import { buildVocabQueue } from '../lib/session.js'
import { summarize } from '../lib/stats.js'
import { Button, Icon, Section, Spinner, percent } from '../components/ui.jsx'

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
      title={sync.message || 'Jetzt mit dem Sheet abgleichen'}
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${sync.status === 'error' ? 'bg-bad-soft text-bad' : 'bg-raised text-ink-2'}`}
    >
      {sync.status === 'syncing' ? <Spinner size={12} /> : <Icon name="sync" size={14} />}
      {label}
    </button>
  )
}

function Tile({ label, value, unit, icon }) {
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

function MeetingTeaser({ onStart, onRules }) {
  // Ein gespeicherter Stand aus einer aelteren App-Version kennt noch keine Runden.
  const game = useStore((s) => (s.game?.round ? s.game : null))
  const round = game?.round
  const mine = game?.mine
  const hasDraw = Boolean(game?.draw)
  const others = (game?.players.length ?? 1) > 1
  const toTip = game?.targets.filter((t) => !t.myTip).length ?? 0
  const me = game?.board.find((p) => p.name === game.me)
  const badges = roundBadges(game)
  const hint = mine
    ? round.trial ? 'Dein Wort für die Proberunde:' : 'Dein Wort für diese Runde:'
    : round?.phase === 'closed'
      ? 'Die Runde ist aufgelöst. Am Freitagnachmittag beginnt die nächste.'
      : round?.phase === 'countdown'
        ? 'Jemand hat sein Wort schon untergebracht – jetzt werden nur noch Tipps abgegeben.'
        : 'Drei Wörter ziehen, eins aussuchen und im nächsten Meeting unauffällig unterbringen.'
  // Was gerade ansteht; "Ziehen" und "Auswahl ansehen" springen direkt zur Auswahl,
  // statt erst in der Übersicht denselben Button noch einmal zu zeigen.
  const [label, start] = mine?.status === 'open' && round?.canSay
    ? ['Wort abhaken']
    : hasDraw
      ? ['Auswahl ansehen', 'draw']
      : game?.canDraw
        ? ['Drei Wörter ziehen', 'draw']
        : toTip > 0
          ? ['Tipp abgeben']
          : ['Zum Spiel']
  const urgent = hasDraw || toTip > 0 || game?.canDraw || (mine?.status === 'open' && round?.canSay)
  return (
    <Section title="Meeting-Challenge" hint={hint}>
      {mine && <p className="-mt-1 mb-4 font-serif text-3xl font-semibold tracking-tight">{mine.word}</p>}
      {badges.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-1.5">
          {badges.map((b) => (
            <li key={b.key} className={`rounded-full px-3 py-1 text-xs font-medium ${b.strong ? 'bg-accent text-accent-ink' : 'bg-accent-soft text-ink'}`}>
              {b.text}
            </li>
          ))}
        </ul>
      )}
      <Button variant={urgent ? 'primary' : 'secondary'} className="w-full" onClick={() => onStart(start)}>
        <Icon name="chat" size={18} /> {label}
      </Button>
      <button type="button" onClick={onRules} className="mt-3 block text-sm font-medium text-accent">
        So geht’s – kurz erklärt
      </button>
      {others && me && (
        <p className="mt-1 text-sm text-ink-3">
          Platz {rankOf(game.board, me)} von {game.board.length} · {me.month} {me.month === 1 ? 'Punkt' : 'Punkte'} im {monthName(game.month)}
        </p>
      )}
    </Section>
  )
}

export default function Home({ onStart, onNavigate }) {
  const { data, progress, days, settings, deck: deckId } = useStore()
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

      {/* Reihenfolge: zuerst das Spiel, dann Stöbern, dann Lernen. */}
      {deck.meetingMode && data.vocab.length > 0 && (
        <MeetingTeaser onStart={(start) => onStart({ kind: 'meeting', start })} onRules={() => onStart({ kind: 'meeting', view: 'guide' })} />
      )}

      {deck.randomMode && data.vocab.length > 0 && (
        <Section title="Zufallswort" hint="Einfach stöbern – ohne Einfluss auf deinen Lernstand.">
          <Button variant="secondary" className="w-full" onClick={() => onStart({ kind: 'random' })}>
            <Icon name="shuffle" size={18} /> Zufälliges Wort zeigen
          </Button>
        </Section>
      )}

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

      <section className="rounded-3xl bg-surface p-6 shadow-card">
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
    </div>
  )
}
