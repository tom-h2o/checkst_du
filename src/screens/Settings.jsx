import { useEffect, useState } from 'react'
import { clearLocalCache, gameAction, loadGame, logout, refresh, updateSettings, useStore } from '../lib/store.js'
import { DEFAULT_MEETING_FILTER, DEFAULT_MEETING_TIME, RULES, WEEKDAYS, meetingPool } from '../lib/meeting.js'
import { deckOf } from '../lib/decks.js'
import {
  disableReminder, enableReminder, needsInstall, pushSupported, reminderStatus, sendTestReminder, setReminderHour,
} from '../lib/push.js'
import { hasVoice, speak, speechSupported } from '../lib/speech.js'
import { activeTopics, filterOf, filterVocab, newPerDayOf, topicsOf } from '../lib/filters.js'
import { Button, Icon, Section, Spinner } from '../components/ui.jsx'
import Players from './Players.jsx'

function Segmented({ value, options, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-raised p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-10 rounded-xl px-2 text-sm font-medium ${value === o.value ? 'bg-surface text-ink shadow-card' : 'text-ink-2'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function Row({ label, hint, children }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="font-medium">{label}</p>
        {hint && <p className="text-sm text-ink-3">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

function Stepper({ value, min, max, step, onChange, label }) {
  const set = (next) => onChange(Math.max(min, Math.min(max, next)))
  const button = 'flex size-10 items-center justify-center rounded-xl bg-raised text-lg font-semibold disabled:opacity-40'
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" className={button} disabled={value <= min} onClick={() => set(value - step)} aria-label="Weniger">−</button>
      <span className="w-8 text-center font-semibold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={button} disabled={value >= max} onClick={() => set(value + step)} aria-label="Mehr">+</button>
    </div>
  )
}

function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-8 w-14 rounded-full transition-colors disabled:opacity-40 ${checked ? 'bg-accent' : 'bg-line'}`}
    >
      <span className={`absolute top-1 left-1 size-6 rounded-full bg-surface shadow transition-transform ${checked ? 'translate-x-6' : ''}`} />
    </button>
  )
}

function Speech({ settings, deck }) {
  const [voiceMissing, setVoiceMissing] = useState(false)
  useEffect(() => {
    hasVoice(deck.voice).then((found) => setVoiceMissing(!found))
  }, [deck.voice])

  if (!speechSupported()) return <p className="text-ink-2">Dieser Browser hat keine Sprachausgabe.</p>

  const region = deck.voice

  return (
    <>
      {deck.autoSpeak ? (
        <Row label="Automatisch vorlesen" hint="Das Wort, sobald es zu sehen ist.">
          <Toggle label="Automatisch vorlesen" checked={settings.autoSpeak} onChange={(autoSpeak) => updateSettings({ autoSpeak })} />
        </Row>
      ) : (
        <p className="mb-3 text-sm text-ink-3">In diesem Stapel wird nur vorgelesen, wenn du auf den Lautsprecher tippst.</p>
      )}
      <div className="space-y-2 pt-1">
        <Segmented
          label="Sprechtempo"
          value={settings.speechRate}
          onChange={(speechRate) => updateSettings({ speechRate })}
          options={[{ value: 'normal', label: 'Normal' }, { value: 'slow', label: 'Langsam' }]}
        />
      </div>
      <div className="mt-2 border-t border-line">
        <Row label="Auch bei stummem iPhone" hint="Beim Antippen den Stummschalter umgehen. Test – bleibt es dann ganz still, wieder ausschalten.">
          <Toggle
            label="Auch bei stummem iPhone vorlesen"
            checked={settings.silentOverride}
            onChange={(silentOverride) => updateSettings({ silentOverride })}
          />
        </Row>
      </div>
      <Button
        variant="secondary"
        className="mt-1 w-full"
        onClick={() => speak(deck.sample, { region, rate: settings.speechRate, tapped: settings.silentOverride })}
      >
        <Icon name="speaker" size={18} /> Probe hören
      </Button>
      {voiceMissing && (
        <p className="mt-3 text-sm text-ink-3">
          Auf diesem Gerät ist keine deutsche Stimme installiert. Auf dem iPhone: Einstellungen →
          Bedienungshilfen → Gesprochene Inhalte → Stimmen → Deutsch.
        </p>
      )}
    </>
  )
}

const SELECTIONS = [
  { value: 'all', label: 'Alle' },
  { value: 'year', label: 'Auswahl' },
  { value: 'winner', label: 'Gewinner' },
]

const SELECTION_HINT = {
  all: 'Alle Wörter im Sheet.',
  year: 'Nur Wörter aus der Auswahl zum Jugendwort des Jahres.',
  winner: 'Nur die Jugendwörter des Jahres selbst.',
}

/** Auswahl und Themen - gemeinsam fuer den eigenen Lernfilter und den Wortpool des Meeting-Spiels. */
function SelectionAndTopics({ filter, vocab, onChange, disabled = false }) {
  const topics = topicsOf(vocab)
  const active = activeTopics(filter, vocab)
  const toggleTopic = (topic) => onChange({ topics: active.includes(topic) ? active.filter((t) => t !== topic) : [...active, topic] })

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
 * alle Mitspieler und wird im Sheet gespeichert (Blatt "Einstellungen").
 */
function MeetingAdmin({ deck, vocab }) {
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
  const pad = (n) => String(n).padStart(2, '0')

  const change = (patch) => {
    const next = { selection: filter.selection, topics: activeTopics(filter, vocab), ...patch }
    if (meetingPool(vocab, next, deck).length === 0) {
      setMessage('Kein Wort passt dazu – der Filter bleibt, wie er war.')
      return
    }
    save({ filter: next })
  }

  const changeTime = (patch) => save({ meeting: { ...meeting, ...patch } })

  async function save(config) {
    setBusy(true)
    setMessage('')
    try {
      await gameAction({ action: 'config', ...config })
    } catch (err) {
      setMessage(err.code === 'offline' ? 'Dafür brauchst du eine Internetverbindung.' : err.message)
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

/** Welche Woerter des Stapels gelernt werden. */
function WordFilter({ settings, deck, vocab }) {
  const filter = filterOf(settings, deck.id)
  const count = filterVocab(vocab, filter, deck).length
  const set = (patch) => updateSettings({ filters: { ...settings.filters, [deck.id]: { ...filter, ...patch } } })

  return (
    <>
      <SelectionAndTopics filter={filter} vocab={vocab} onChange={set} />

      <div className="border-t border-line">
        <Row label="Derbe Wörter ausblenden" hint="Auch abwertende und sexuelle Begriffe.">
          <Toggle label="Derbe Wörter ausblenden" checked={filter.hideCrude} onChange={(hideCrude) => set({ hideCrude })} />
        </Row>
      </div>

      <p className={`mt-1 rounded-2xl px-4 py-2.5 text-sm ${count ? 'bg-raised text-ink-2' : 'bg-bad-soft text-bad'}`}>
        {count ? `${count} von ${vocab.length} Wörtern werden abgefragt.` : 'Kein Wort passt zu diesem Filter.'}
      </p>
    </>
  )
}

function Reminder() {
  const [status, setStatus] = useState(null) // { available, enabled, hour }
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    reminderStatus().then(setStatus, () => setStatus({ available: false, enabled: false, hour: 19, unreachable: true }))
  }, [])

  async function run(task, done) {
    setBusy(true)
    setMessage('')
    try {
      const next = await task()
      setStatus(next)
      if (done) setMessage(done(next))
    } catch (err) {
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (!status) return <div className="py-3 text-ink-3"><Spinner /></div>

  const blocked =
    status.unreachable ? 'Der Server ist gerade nicht erreichbar.' :
    !pushSupported() ? 'Dieser Browser unterstützt keine Push-Benachrichtigungen.' :
    needsInstall() ? 'Auf dem iPhone zuerst über „Teilen → Zum Home-Bildschirm“ installieren und die App von dort öffnen.' :
    !status.available ? 'Auf dem Server sind noch keine VAPID-Schlüssel hinterlegt (siehe README).' : ''

  return (
    <>
      <Row label="Tägliche Erinnerung" hint={blocked || 'Nur wenn etwas fällig ist, höchstens einmal am Tag.'}>
        <Toggle
          label="Tägliche Erinnerung"
          checked={status.enabled}
          disabled={busy || Boolean(blocked)}
          onChange={() => run(() => (status.enabled ? disableReminder() : enableReminder(status.hour)))}
        />
      </Row>
      {status.enabled && (
        <>
          <Row label="Uhrzeit" hint="Zur vollen Stunde, kann sich etwas verspäten.">
            <select
              value={status.hour}
              disabled={busy}
              onChange={(e) => run(() => setReminderHour(Number(e.target.value)))}
              aria-label="Uhrzeit der Erinnerung"
              className="h-10 rounded-xl border border-line bg-surface px-3 text-base font-medium"
            >
              {Array.from({ length: 24 }, (_, h) => (
                <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>
              ))}
            </select>
          </Row>
          <Button
            variant="secondary"
            className="mt-1 w-full"
            disabled={busy}
            onClick={() => run(sendTestReminder, (r) => (r.test?.sent ? 'Testnachricht gesendet.' : 'Die Testnachricht konnte nicht zugestellt werden.'))}
          >
            Testnachricht senden
          </Button>
        </>
      )}
      {message && <p role="status" className="mt-3 text-sm text-ink-2">{message}</p>}
    </>
  )
}

export default function Settings() {
  const settings = useStore((s) => s.settings)
  const sync = useStore((s) => s.sync)
  const data = useStore((s) => s.data)
  const pending = useStore((s) => s.dirty.cards.length)
  const deck = deckOf(useStore((s) => s.deck))
  const flip = settings.flipDecks.includes(deck.id)
  const newPerDay = newPerDayOf(settings, deck.id)
  const [confirmLogout, setConfirmLogout] = useState(false)

  const lastSync = sync.lastSync
    ? new Date(sync.lastSync).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : 'noch nie'
  const me = useStore((s) => s.me)

  return (
    <div className="space-y-4 pb-2">
      <header className="pt-2">
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Einstellungen</h1>
      </header>

      <Section title="Lernen">
        <div className="divide-y divide-line">
          <Row label="Neue Karten pro Tag" hint="Fällige Karten kommen immer zuerst.">
            <Stepper
              value={newPerDay}
              min={0}
              max={50}
              step={5}
              label="Neue Karten pro Tag"
              onChange={(value) => updateSettings({ newPerDayByDeck: { ...settings.newPerDayByDeck, [deck.id]: value } })}
            />
          </Row>
          <div className="py-3">
            <p className="font-medium">Abfrageart</p>
            <p className="mb-2 text-sm text-ink-3">
              {flip ? 'Du drehst die Karte um und bewertest dich selbst.' : 'Erst Multiple Choice, später tippen.'}
            </p>
            <Segmented
              label="Abfrageart"
              value={flip ? 'flip' : 'auto'}
              onChange={(mode) =>
                updateSettings({
                  flipDecks: mode === 'flip' ? [...settings.flipDecks, deck.id] : settings.flipDecks.filter((d) => d !== deck.id),
                })
              }
              options={[{ value: 'auto', label: 'Auswählen & Tippen' }, { value: 'flip', label: 'Karte umdrehen' }]}
            />
          </div>
        </div>
      </Section>

      {deck.filters && data.vocab.length > 0 && (
        <Section
          title="Filter"
          hint={`Gilt für Lernen und Zufallswort. Die Statistik zeigt immer den ganzen Stapel.${deck.meetingMode ? ' Das Meeting-Spiel hat einen eigenen, gemeinsamen Wortpool.' : ''}`}
        >
          <WordFilter settings={settings} deck={deck} vocab={data.vocab} />
        </Section>
      )}

      {/* Gemeinsamer Wortpool des Meeting-Spiels: legt nur der Besitzer fest. */}
      {/* Wer mitspielen darf: nur der Besitzer verwaltet das. */}
      {me.owner && (
        <Section title="Mitspieler" hint="Nur für dich. Jede Person bekommt einen eigenen Code und einen Einladungslink, der direkt anmeldet.">
          <Players />
        </Section>
      )}

      {deck.meetingMode && me.owner && data.vocab.length > 0 && (
        <Section title="Meeting-Spiel · Wortpool und Termin" hint="Nur für dich als Besitzer. Gilt für alle Mitspieler, unabhängig von ihrem eigenen Filter.">
          <MeetingAdmin deck={deck} vocab={data.vocab} />
        </Section>
      )}

      <Section
        title="Claude"
        hint={
          !data.claude
            ? 'Nicht verbunden – Antworten werden ohne Claude geprüft (ANTHROPIC_API_KEY fehlt).'
            : 'Bewertet deine Erklärungen, schreibt Beispielsätze und Eselsbrücken – auf Deutsch.'
        }
      />

      <Section title="Aussprache">
        <Speech settings={settings} deck={deck} />
      </Section>

      <Section title="Allgemein">
        <Row label="Karten pro Sitzung" hint="Etwa 5–10 Minuten bei 20 Karten.">
          <Stepper value={settings.sessionSize} min={5} max={60} step={5} label="Karten pro Sitzung" onChange={(sessionSize) => updateSettings({ sessionSize })} />
        </Row>
        <p className="mb-2 pt-2 font-medium">Darstellung</p>
        <Segmented
          label="Farbschema"
          value={settings.theme}
          onChange={(theme) => updateSettings({ theme })}
          options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Hell' }, { value: 'dark', label: 'Dunkel' }]}
        />
      </Section>

      {/* Die Erinnerung haengt am Lernstand des Besitzers. */}
      {me.owner && (
        <Section title="Erinnerung">
          <Reminder />
        </Section>
      )}

      <Section
        title="Daten"
        hint={`${me.name ? `Angemeldet als ${me.name} · ` : ''}${data.vocab.length} Wörter im Sheet · letzter Abgleich: ${lastSync}${pending ? ` · ${pending} ausstehend` : ''}`}
      >
        {sync.status === 'error' && <p role="alert" className="mb-3 rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">{sync.message}</p>}
        <div className="grid gap-2">
          <Button variant="secondary" disabled={sync.status === 'syncing'} onClick={() => refresh()}>
            {sync.status === 'syncing' ? <Spinner /> : 'Jetzt mit dem Sheet abgleichen'}
          </Button>
          <Button variant="outline" disabled={pending > 0} onClick={() => clearLocalCache()}>
            Lokale Daten neu laden
          </Button>
          {confirmLogout ? (
            <div className="rounded-2xl bg-raised p-4">
              <p className="text-sm text-ink-2">
                {me.name ? `Du bist als ${me.name} angemeldet. ` : ''}Abmelden löscht die Daten auf diesem Gerät{pending ? ` – ${pending} noch nicht übertragene Antworten gehen verloren` : ''}. Die Sheets bleiben unverändert.
              </p>
              <div className="mt-3 flex gap-2">
                <Button variant="outline" className="flex-1" onClick={() => setConfirmLogout(false)}>Abbrechen</Button>
                <Button className="flex-1" onClick={logout}>Abmelden</Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmLogout(true)}>Abmelden</Button>
          )}
        </div>
      </Section>
    </div>
  )
}
