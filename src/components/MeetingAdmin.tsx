import { useEffect, useState } from 'react'
import { needsNetText } from '../lib/api.js'
import { gameAction, loadGame, useStore } from '../lib/store.js'
import { DEFAULT_MEETING_FILTER, DEFAULT_MEETING_TIME, RULES, WEEKDAYS, meetingPool } from '../lib/meeting.js'
import { activeTopics, topicsOf } from '../lib/filters.js'
import type { Deck, MeetingFilter, MeetingTime, Selection, Word } from '../lib/types.js'
import { Segmented, Spinner } from './ui.jsx'

const SELECTIONS: { value: Selection; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'year', label: 'Auswahl' },
  { value: 'winner', label: 'Gewinner' },
]

const SELECTION_HINT: Record<Selection, string> = {
  all: 'Alle Wörter im Wörterbuch.',
  year: 'Nur Wörter aus der Auswahl zum Jugendwort des Jahres.',
  winner: 'Nur die Jugendwörter des Jahres selbst.',
}

/** Auswahl und Themen - gemeinsam fuer den eigenen Lernfilter und den Wortpool des Meeting-Spiels. */
export function SelectionAndTopics({ filter, vocab, onChange, disabled = false }: {
  filter: MeetingFilter
  vocab: Word[]
  onChange: (patch: Partial<MeetingFilter>) => void
  disabled?: boolean
}) {
  const topics = topicsOf(vocab)
  const active = activeTopics(filter, vocab)
  const toggleTopic = (topic: string) => onChange({ topics: active.includes(topic) ? active.filter((t) => t !== topic) : [...active, topic] })

  return (
    <>
      <div className="pb-3">
        <p className="mb-2 font-medium">Wörter</p>
        <Segmented label="Wörter" value={filter.selection} onChange={(selection) => !disabled && onChange({ selection })} options={SELECTIONS} />
        <p className="mt-2 text-sm text-ink-3">{SELECTION_HINT[filter.selection]}</p>
      </div>

      {topics.length > 1 && (
        <div className="border-t border-line py-3">
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <p className="font-medium">Themen</p>
            {active.length > 0 && (
              <button type="button" disabled={disabled} onClick={() => onChange({ topics: [] })} className="text-sm font-medium text-accent">
                Alle
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Themen auswählen">
            {topics.map((topic) => {
              const on = active.length === 0 || active.includes(topic)
              return (
                <button
                  key={topic}
                  type="button"
                  disabled={disabled}
                  aria-pressed={active.includes(topic)}
                  onClick={() => toggleTopic(topic)}
                  className={`rounded-full border px-3 py-1.5 text-sm font-medium ${on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-ink-3'}`}
                >
                  {topic}
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-sm text-ink-3">Ohne Auswahl gelten alle Themen.</p>
        </div>
      )}
    </>
  )
}

/**
 * Wortpool und Meeting-Termin des Spiels - nur fuer den Besitzer. Gilt fuer
 * alle Mitspieler und wird auf dem Server gespeichert.
 * Erreichbar in den Einstellungen und im Spiel unter "Spiel verwalten".
 */
export default function MeetingAdmin({ deck, vocab }: { deck: Deck; vocab: Word[] }) {
  const game = useStore((s) => s.game)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!game?.round) loadGame()
  }, [game])

  if (!game?.round) return <div className="py-3 text-ink-3"><Spinner /></div>

  const filter = { ...DEFAULT_MEETING_FILTER, ...game.filter, hideCrude: true }
  const count = meetingPool(vocab, filter, deck).length

  const meeting = { ...DEFAULT_MEETING_TIME, ...game.meeting }
  const pad = (n: number) => String(n).padStart(2, '0')

  const change = (patch: Partial<MeetingFilter>) => {
    const next = { selection: filter.selection, topics: activeTopics(filter, vocab), ...patch }
    if (meetingPool(vocab, next, deck).length === 0) {
      setMessage('Kein Wort passt dazu – der Filter bleibt, wie er war.')
      return
    }
    save({ filter: next })
  }

  const changeTime = (patch: Partial<MeetingTime>) => save({ meeting: { ...meeting, ...patch } })

  async function save(config: { filter?: MeetingFilter; meeting?: MeetingTime }) {
    setBusy(true)
    setMessage('')
    try {
      await gameAction({ action: 'config', ...config })
    } catch (err) {
      setMessage(needsNetText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SelectionAndTopics filter={filter} vocab={vocab} onChange={change} disabled={busy} />
      <p className="mt-1 rounded-2xl bg-raised px-4 py-2.5 text-sm text-ink-2">
        {busy ? 'Wird gespeichert …' : `${count} von ${vocab.length} Wörtern können gezogen werden.`} Derbe, abwertende und sexuelle Wörter nie.
      </p>
      {message && <p role="status" className="mt-2 text-sm text-bad">{message}</p>}

      <div className="mt-4 border-t border-line pt-4">
        <p className="font-medium">Meeting-Termin</p>
        <p className="mt-0.5 text-sm text-ink-3">
          Ab diesem Zeitpunkt lässt sich „Untergebracht“ abhaken. Die Runde endet spätestens freitags um {RULES.weekEnd.hour} Uhr.
        </p>
        <div className="mt-3 flex gap-2">
          <select
            aria-label="Wochentag des Meetings"
            value={meeting.weekday}
            disabled={busy}
            onChange={(e) => changeTime({ weekday: Number(e.target.value) })}
            className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-3 text-base"
          >
            {[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}
          </select>
          <input
            type="time"
            aria-label="Uhrzeit des Meetings"
            value={`${pad(meeting.hour)}:${pad(meeting.minute)}`}
            disabled={busy}
            onChange={(e) => {
              const [hour, minute] = e.target.value.split(':').map(Number)
              if (Number.isInteger(hour) && Number.isInteger(minute)) changeTime({ hour, minute })
            }}
            className="h-12 rounded-2xl border border-line bg-surface px-3 text-base"
          />
        </div>
      </div>
    </>
  )
}
