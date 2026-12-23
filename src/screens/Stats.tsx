import { useMemo, useState } from 'react'
import { claude, needsNetText } from '../lib/api.js'
import { formatDay, today } from '../lib/dates.js'
import { deckOf } from '../lib/decks.js'
import { summarize } from '../lib/stats.js'
import { saveTip, useStore } from '../lib/store.js'
import type { Deck, ProgressEntry, StartOptions, Word } from '../lib/types.js'
import { Button, Icon, Meter, Section, Spinner, percent } from '../components/ui.jsx'
import ColumnChart from '../components/ColumnChart.jsx'

type StageCounts = ReturnType<typeof summarize>['stages']

const STAGES: { key: keyof StageCounts; label: string; color: string }[] = [
  { key: 'new', label: 'Neu', color: 'bg-line' },
  { key: 'learning', label: 'Lernend', color: 'bg-seq-1' },
  { key: 'young', label: 'Jung', color: 'bg-seq-2' },
  { key: 'mature', label: 'Gefestigt', color: 'bg-seq-3' },
]

const cards = (n: number) => `${n} ${n === 1 ? 'Karte' : 'Karten'}`
const reviews = (n: number) => `${n} ${n === 1 ? 'Abfrage' : 'Abfragen'}`


function Figure({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-3">{label}</p>
      <p className="mt-0.5 text-2xl font-semibold">{value}</p>
    </div>
  )
}

/** Ein Ganzes in Teilen: Verteilung der Karten auf die Lernstufen. */
function StageBar({ stages }: { stages: StageCounts }) {
  const total = STAGES.reduce((n, s) => n + stages[s.key], 0)
  const summary = STAGES.map((s) => `${s.label}: ${stages[s.key]}`).join(', ')
  return (
    <div>
      <div className="flex h-2 gap-0.5" role="img" aria-label={`Lernstufen – ${summary}`}>
        {STAGES.filter((s) => stages[s.key] > 0).map((s) => (
          <span key={s.key} className={`h-full rounded-full ${s.color}`} style={{ flexGrow: stages[s.key], flexBasis: 0, minWidth: 4 }} />
        ))}
        {total === 0 && <span className="h-full flex-1 rounded-full bg-line" />}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        {STAGES.map((s) => (
          <li key={s.key} className="flex items-center gap-2">
            <span className={`size-2.5 rounded-full ${s.color}`} aria-hidden="true" />
            <span className="text-ink-2">{s.label}</span>
            <span className="ml-auto font-medium tabular-nums">{stages[s.key]}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ProblemWord({ entry, word, claudeOn, deck }: { entry: ProgressEntry; word: Word; claudeOn: boolean; deck: Deck }) {
  const tip = useStore((s) => s.tips[word.id])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function fetchTip() {
    setBusy(true)
    setError('')
    try {
      const r = await claude('mnemonic', {
        deck: deck.id, term: word.term, meaning: word.meaning, hint: word.hint, pos: word.pos, note: word.note,
      })
      saveTip(word.id, r.tip)
    } catch (err) {
      setError(needsNetText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="py-3">
      <div className="flex items-baseline justify-between gap-4">
        <p>
          <span lang={deck.termLang} className="font-medium">{word.term}</span>
          <span className="text-ink-3"> · {word.meaning}</span>
        </p>
        <p className="shrink-0 text-sm text-ink-3">{entry.errors}× falsch</p>
      </div>
      {tip ? (
        <p className="mt-2 flex gap-2 rounded-2xl bg-accent-soft p-3 text-sm">
          <Icon name="bulb" size={18} className="mt-0.5 shrink-0 text-accent" />
          <span>{tip}</span>
        </p>
      ) : (
        claudeOn && (
          <button type="button" onClick={fetchTip} disabled={busy} className="mt-1.5 flex items-center gap-1.5 text-sm font-medium text-ink-2 disabled:opacity-50">
            {busy ? <Spinner size={14} /> : <Icon name="bulb" size={16} />} Eselsbrücke
          </button>
        )
      )}
      {error && <p role="alert" className="mt-1 text-sm text-bad">{error}</p>}
    </li>
  )
}

export default function Stats({ onStart }: { onStart: (options: StartOptions) => void }) {
  const { data, progress, days, deck: deckId } = useStore((s) => s)
  const deck = deckOf(deckId)
  const date = today()
  const s = useMemo(
    () => summarize({ vocab: data.vocab, progress, days, today: date, dirs: deck.dirs }),
    [data, progress, days, date, deck],
  )

  const activity = s.activity.map((d, i) => ({
    key: d.date,
    label: d.date === date ? 'Heute' : formatDay(d.date, { weekday: 'short', day: 'numeric', month: 'short' }),
    value: d.reviews,
    tick: i % 7 === 1 ? formatDay(d.date) : undefined,
  }))
  const forecast = s.forecast.map((d, i) => ({
    key: d.date,
    label: i === 0 ? 'Heute fällig' : i === 1 ? 'Morgen fällig' : `Fällig am ${formatDay(d.date, { weekday: 'long' })}`,
    value: d.count,
    tick: i === 0 ? 'Heute' : formatDay(d.date, { weekday: 'short' }),
  }))

  return (
    <div className="space-y-4 pb-2">
      <header className="pt-2">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Statistik</h1>
      </header>

      <Section>
        <div className="grid grid-cols-3 gap-4">
          <Figure label="Gelernt" value={s.wordsLearned} />
          <Figure label="Fällig" value={s.dueVocab} />
          <Figure label="Neu" value={s.wordsNew} />
          <Figure label="Tage in Serie" value={s.streak} />
          <Figure label="Trefferquote" value={percent(s.accuracyAll)} />
          <Figure label="Abfragen" value={s.reviewsTotal.toLocaleString('de-DE')} />
        </div>
        <p className="mt-4 text-sm text-ink-3">
          „Gelernt“ zählt Wörter, die du mindestens einmal gewusst hast – von {s.words}.
        </p>
      </Section>

      <Section title="Aktivität" hint="Abfragen pro Tag, letzte 30 Tage">
        <ColumnChart data={activity} unit={reviews} title="Abfragen pro Tag" empty="Noch keine Abfragen – sobald du lernst, wächst hier jeden Tag eine Säule." />
      </Section>

      <Section title="Ausblick" hint="Fällige Karten in den nächsten 7 Tagen">
        <ColumnChart data={forecast} unit={cards} title="Fällige Karten pro Tag" initial={0} empty="In den nächsten 7 Tagen wird nichts fällig. Gelernte Karten tauchen hier wieder auf, wenn sie dran sind." />
      </Section>

      <Section title="Lernstufen" hint="Karten in beiden Richtungen">
        <StageBar stages={s.stages} />
      </Section>

      <Section title="Trefferquote nach Richtung">
        <div className="grid grid-cols-2 gap-4">
          {deck.dirs.map((dir) => (
            <Figure key={dir} label={deck.dirLabel[dir]} value={percent(s.byDirection[dir].rate)} />
          ))}
        </div>
      </Section>

      {deck.topicStats && s.byTopic.length > 0 && (
        <Section title="Themen" hint="Gelernte Wörter je Thema">
          <ul className="space-y-3">
            {s.byTopic.map((t) => (
              <li key={t.topic}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-ink-2">{t.topic}</span>
                  <span className="font-medium tabular-nums">{t.learned} / {t.total}</span>
                </div>
                <Meter className="mt-1.5" value={t.learned / t.total} label={`${t.topic}: ${t.learned} von ${t.total} gelernt`} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Problemwörter" hint="Drei oder mehr Fehler, noch nicht dreimal in Folge gewusst">
        {s.problems.length === 0 ? (
          <p className="text-ink-2">Bisher keine – weiter so.</p>
        ) : (
          <ul className="-my-3 divide-y divide-line">
            {s.problems.map(({ entry, word }) => (
              <ProblemWord key={`${entry.id}|${entry.dir}`} entry={entry} word={word} claudeOn={data.claude} deck={deck} />
            ))}
          </ul>
        )}
        {s.problemCards > 0 && onStart && (
          <Button className="mt-5 w-full" onClick={() => onStart({ kind: 'problems' })}>
            Problemwörter üben ({s.problemCards} {s.problemCards === 1 ? 'Karte' : 'Karten'})
          </Button>
        )}
      </Section>
    </div>
  )
}
