// Rundenprotokoll fuer den Besitzer: wer wann gezogen, sich festgelegt,
// abgehakt und getippt hat - ohne die Woerter (siehe roundProtocol in
// api/_lib/game.ts).
import { useEffect, useState } from 'react'
import { api, errorText, needsNetText } from '../lib/api.js'
import { gameAction } from '../lib/store.js'
import type { CloseReason, ProtocolEvent, ProtocolRound } from '../lib/types.js'
import { Button, Icon, Spinner } from './ui.jsx'

const TZ = 'Europe/Berlin'
const time = (iso: string) => new Date(iso).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
const day = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: TZ })
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: TZ })

const REASON: Partial<Record<CloseReason, string>> = {
  all_done: 'alle fertig',
  countdown: 'Countdown abgelaufen',
  week_end: 'Wochenschluss',
  owner: 'von dir geschlossen',
  trial_ended: 'von dir beendet',
  trial_timeout: 'nach zwei Stunden',
}

/** Ein Ereignis als Satz. */
function describe(e: ProtocolEvent) {
  switch (e.kind) {
    case 'drawn':
      return 'hat drei Wörter gezogen'
    case 'redrawn':
      return e.timeUnknown ? 'hat neu gezogen (Zeitpunkt nicht erfasst)' : 'hat neu gezogen'
    case 'chosen':
      return e.drawUnknown ? `hat sich festgelegt${(e.redraws ?? 0) > 0 ? ', vorher einmal neu gezogen' : ''} (Ziehen nicht erfasst)` : 'hat sich festgelegt'
    case 'said':
      return 'hat „Untergebracht“ abgehakt'
    case 'missed':
      return 'hat „Nicht geschafft“ abgehakt'
    case 'missed_auto':
      return 'hat nicht abgehakt – zählt als nicht geschafft'
    case 'returned':
      return 'hat die Auswahl zurückgegeben'
    case 'lapsed':
      return 'hat sich nicht festgelegt – Auswahl verfallen'
    case 'tip':
      return `hat auf ${e.target} getippt${e.correct === true ? ' – richtig' : e.correct === false ? ' – falsch' : ''}`
    case 'meeting':
      return 'Meeting beginnt'
    case 'first_said':
      return `Erstes „Untergebracht“${e.player ? ` (${e.player})` : ''} – Ziehen gesperrt${e.countdown ? ', Countdown läuft' : ''}`
    case 'closed':
      return `Runde geschlossen – ${(e.reason ? REASON[e.reason] : null) ?? 'aufgelöst'}`
    default:
      return e.kind
  }
}

const STATUS: Record<string, string> = { gesagt: 'untergebracht', 'nicht geschafft': 'nicht geschafft', offen: 'offen', abgehakt: 'abgehakt' }

/** Beendete Runde loeschen, mit Rueckfrage. */
function DeleteRound({ round, title, onDeleted }: { round: ProtocolRound; title: string; onDeleted: () => void }) {
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function remove() {
    setBusy(true)
    setError('')
    try {
      await gameAction({ action: 'delete_round', id: round.id })
      onDeleted()
    } catch (err) {
      setError(needsNetText(err))
      setBusy(false)
    }
  }

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className="mb-3 min-h-11 text-sm font-medium text-bad underline">
        Runde löschen
      </button>
    )
  }
  return (
    <div className="mb-3 rounded-2xl bg-raised p-4">
      <p className="text-sm text-ink-2">
        „{title}“ endgültig löschen? Alle Wörter und Tipps dieser Runde verschwinden für alle
        {round.trial ? '. ' : ', und die Punkte daraus fallen aus der Rangliste. '}
        Das lässt sich nicht rückgängig machen.
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
      <div className="mt-3 flex gap-2">
        <Button variant="outline" className="flex-1" disabled={busy} onClick={() => setAsking(false)}>Abbrechen</Button>
        <Button className="flex-1" disabled={busy} onClick={remove}>{busy ? <Spinner /> : 'Löschen'}</Button>
      </div>
    </div>
  )
}

function Round({ round, onDeleted }: { round: ProtocolRound; onDeleted: () => void }) {
  const [open, setOpen] = useState(false)
  const title = round.trial ? `Proberunde vom ${day(round.start)}` : `Runde bis ${day(round.end)}`
  let lastDay: string | null = null
  return (
    <li className="py-1">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 py-2 text-left">
        <span className="min-w-0">
          <span className="font-medium">{title}</span>
          {round.restarted && <span className="ml-2 rounded-full bg-raised px-2 py-0.5 text-xs font-medium text-ink-2">neu gestartet</span>}
          {round.phase !== 'closed' && <span className="ml-2 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium">läuft</span>}
          <span className="block text-sm text-ink-3">
            {round.players.length === 0 ? 'Niemand mit Wort' : round.players.map((p) => `${p.name} (${STATUS[p.status] ?? p.status})`).join(', ')}
          </span>
        </span>
        <Icon name="arrow" size={18} className={`shrink-0 text-ink-3 transition-transform ${open ? 'rotate-90' : ''}`} />
      </button>
      {open && (
        <ol className="mb-3 space-y-1.5 border-l border-line pl-4 text-sm">
          {round.events.map((e, i) => {
            const key = dayKey(e.at)
            const header = key !== lastDay
            lastDay = key
            return (
              <li key={i}>
                {header && <p className="mt-2 text-xs font-medium text-ink-3">{day(e.at)}</p>}
                <p className={e.voided ? 'text-ink-3 line-through decoration-ink-3/40' : e.player ? '' : 'font-medium'}>
                  <span className="mr-2 tabular-nums text-ink-3">{time(e.at)}</span>
                  {e.player && e.kind !== 'first_said' && <span className="font-medium">{e.player} </span>}
                  {describe(e)}
                  {e.voided && <span className="ml-1 no-underline">(verworfen)</span>}
                </p>
              </li>
            )
          })}
        </ol>
      )}
      {open && round.phase === 'closed' && <DeleteRound round={round} title={title} onDeleted={onDeleted} />}
    </li>
  )
}

/** Liste aller Runden; ein Tipp klappt den Zeitstrahl einer Runde auf. */
export default function RoundLog() {
  const [rounds, setRounds] = useState<ProtocolRound[] | null>(null)
  const [error, setError] = useState('')

  const load = () => {
    setError('')
    api<{ protocol: ProtocolRound[] }>('game', { method: 'POST', body: { action: 'protocol' } })
      .then((r) => setRounds(r.protocol))
      .catch((err) => setError(errorText(err) || 'Das Protokoll ließ sich nicht laden.'))
  }
  useEffect(load, [])

  return (
    <section className="rounded-3xl bg-surface p-5 shadow-card">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold">Rundenprotokoll</h2>
        <button type="button" onClick={load} className="text-sm font-medium text-accent">Aktualisieren</button>
      </div>
      <p className="mt-0.5 text-sm text-ink-3">
        Wer wann gezogen, sich festgelegt, abgehakt und getippt hat – ohne die Wörter. Nur für dich sichtbar.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-bad">{error}</p>}
      {rounds == null && !error ? (
        <div className="flex justify-center py-6 text-ink-3"><Spinner /></div>
      ) : rounds?.length === 0 ? (
        <p className="mt-3 text-ink-2">Noch keine Runden.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {rounds?.map((r) => <Round key={r.id} round={r} onDeleted={load} />)}
        </ul>
      )}
    </section>
  )
}
