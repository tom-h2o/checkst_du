import { NewsList } from '../components/WhatsNew.jsx'
import Feedback from '../components/Feedback.jsx'
import { INSTALL_WHY, InstallSteps } from '../components/InstallHint.jsx'
import { canInstall } from '../lib/install.js'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { errorText } from '../lib/api.js'
import { clearLocalCache, logout, refresh, updateSettings, useStore, type Settings as AppSettings } from '../lib/store.js'
import { deckOf } from '../lib/decks.js'
import {
  disableReminder, enableReminder, needsInstall, pushStatus, pushSupported, sendTestPush, setGamePush, setReminderHour,
} from '../lib/push.js'
import { canSpeak, hasVoice, speak } from '../lib/speech.js'
import { filterOf, filterVocab, newPerDayOf, type Filter } from '../lib/filters.js'
import type { Deck, PushStatus, TabTarget, Word } from '../lib/types.js'
import { Button, Icon, Section, Segmented, Spinner } from '../components/ui.jsx'
import MeetingAdmin, { SelectionAndTopics } from '../components/MeetingAdmin.jsx'
import Players from './Players.jsx'

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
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

function Stepper({ value, min, max, step, onChange, label }: {
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  label: string
}) {
  const set = (next: number) => onChange(Math.max(min, Math.min(max, next)))
  const button = 'flex size-10 items-center justify-center rounded-xl bg-raised text-lg font-semibold disabled:opacity-40'
  return (
    <div className="flex items-center gap-2" role="group" aria-label={label}>
      <button type="button" className={button} disabled={value <= min} onClick={() => set(value - step)} aria-label="Weniger">−</button>
      <span className="w-8 text-center font-semibold tabular-nums" aria-live="polite">{value}</span>
      <button type="button" className={button} disabled={value >= max} onClick={() => set(value + step)} aria-label="Mehr">+</button>
    </div>
  )
}

function Toggle({ checked, onChange, label, disabled }: { checked: boolean | undefined; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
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

function Speech({ settings, deck }: { settings: AppSettings; deck: Deck }) {
  const [voiceMissing, setVoiceMissing] = useState(false)
  const [lastVoice, setLastVoice] = useState<'audio' | 'device' | null>(null) // nach "Probe hören"
  useEffect(() => {
    hasVoice(deck.voice).then((found) => setVoiceMissing(!found))
  }, [deck.voice])

  if (!canSpeak()) return <p className="text-ink-2">Dieser Browser hat keine Sprachausgabe.</p>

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
      <Button
        variant="secondary"
        className="mt-1 w-full"
        onClick={() => speak(deck.sample, { region, rate: settings.speechRate, tapped: true }).then(setLastVoice)}
      >
        <Icon name="speaker" size={18} /> Probe hören
      </Button>
      {lastVoice === 'audio' && (
        <p className="mt-3 text-sm text-ink-3">Google-Stimme – klingt auch, wenn das iPhone stumm geschaltet ist.</p>
      )}
      {lastVoice === 'device' && (
        <p className="mt-3 text-sm text-ink-3">
          Gerätestimme – die Google-Stimme ist gerade nicht erreichbar (z. B. offline). Bei stummem iPhone bleibt es still.
        </p>
      )}
      {lastVoice === 'device' && voiceMissing && (
        <p className="mt-3 text-sm text-ink-3">
          Auf diesem Gerät ist keine deutsche Stimme installiert. Auf dem iPhone: Einstellungen →
          Bedienungshilfen → Gesprochene Inhalte → Stimmen → Deutsch.
        </p>
      )}
    </>
  )
}

/** Welche Woerter des Stapels gelernt werden. */
function WordFilter({ settings, deck, vocab }: { settings: AppSettings; deck: Deck; vocab: Word[] }) {
  const filter = filterOf(settings, deck.id)
  const count = filterVocab(vocab, filter, deck).length
  const set = (patch: Partial<Filter>) => updateSettings({ filters: { ...settings.filters, [deck.id]: { ...filter, ...patch } } })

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

/** Push-Nachrichten: zum Spiel fuer alle, dazu die Lern-Erinnerung fuer den Besitzer. */
function Notifications({ owner }: { owner: boolean }) {
  const [status, setStatus] = useState<(Omit<PushStatus, 'publicKey'> & { unreachable?: boolean }) | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useEffect(() => {
    pushStatus().then(setStatus, () => setStatus({ available: false, game: false, enabled: false, hour: 19, unreachable: true }))
  }, [])

  async function run(task: () => Promise<PushStatus>, done?: (status: PushStatus) => string) {
    setBusy(true)
    setMessage('')
    try {
      const next = await task()
      setStatus(next)
      if (done) setMessage(done(next))
    } catch (err) {
      setMessage(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  if (!status) return <div className="py-3 text-ink-3"><Spinner /></div>

  const blocked =
    status.unreachable ? 'Der Server ist gerade nicht erreichbar.' :
    needsInstall() ? 'Auf dem iPhone zuerst über „Teilen → Zum Home-Bildschirm“ installieren und die App von dort öffnen.' :
    !pushSupported() ? 'Dieser Browser unterstützt keine Push-Benachrichtigungen.' :
    !status.available ? 'Push ist auf dem Server noch nicht eingerichtet.' : ''

  return (
    <>
      {blocked && <p className="mb-1 rounded-2xl bg-raised px-4 py-3 text-sm text-ink-2">{blocked}</p>}
      <Row label="Meeting-Spiel" hint="Wenn jemand als Erstes sein Wort untergebracht hat und wenn die Runde aufgelöst ist. Gilt für dieses Gerät.">
        <Toggle
          label="Nachrichten zum Meeting-Spiel"
          checked={status.game}
          disabled={busy || Boolean(blocked)}
          onChange={(on) => run(() => setGamePush(on))}
        />
      </Row>
      {owner && (
        <Row label="Tägliche Lern-Erinnerung" hint="Nur wenn etwas fällig ist, höchstens einmal am Tag.">
          <Toggle
            label="Tägliche Lern-Erinnerung"
            checked={status.enabled}
            disabled={busy || Boolean(blocked)}
            onChange={(on) => run(() => (on ? enableReminder(status.hour!) : disableReminder()))}
          />
        </Row>
      )}
      {owner && status.enabled && (
        <Row label="Uhrzeit" hint="Kann sich bis zu einer halben Stunde verspäten.">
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
      )}
      {(status.game || status.enabled) && (
        <Button
          variant="secondary"
          className="mt-1 w-full"
          disabled={busy}
          onClick={() => run(sendTestPush, (r) => (r.test?.sent ? 'Testnachricht gesendet.' : 'Die Testnachricht konnte nicht zugestellt werden.'))}
        >
          Testnachricht senden
        </Button>
      )}
      {message && <p role="status" className="mt-3 text-sm text-ink-2">{message}</p>}
    </>
  )
}

export default function Settings({ focus }: { focus: TabTarget | null }) {
  const feedbackRef = useRef<HTMLDivElement>(null)
  // Vom Hinweis auf der Startseite: direkt zum Feedback springen.
  useEffect(() => {
    if (focus === 'feedback') feedbackRef.current?.scrollIntoView({ block: 'start' })
  }, [focus])
  const [showNews, setShowNews] = useState(false)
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
        <Section title="Meeting-Spiel · Wortpool und Termin" hint="Nur für dich als Besitzer. Gilt für alle Mitspieler, unabhängig von ihrem eigenen Filter. Auch im Spiel erreichbar: Zahnrad oben rechts.">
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

      {canInstall() && (
        <Section title="App auf den Homescreen" hint={INSTALL_WHY}>
          <InstallSteps />
        </Section>
      )}

      <Section title="Benachrichtigungen">
        <Notifications owner={me.owner} />
      </Section>

      <div ref={feedbackRef} className="scroll-mt-4">
        <Section
          title="Feedback"
          hint={me.owner ? 'Verbesserungsvorschläge und Fehler aller Mitspieler. Du kannst sie abhaken und beantworten.' : 'Verbesserungsvorschlag oder Fehler? Schreib es hier – alle sehen die Meldungen.'}
        >
          <Feedback />
        </Section>
      </div>

      <Section title="Was ist neu" hint="Die letzten Änderungen an der App.">
        {showNews ? <NewsList /> : (
          <Button variant="secondary" className="w-full" onClick={() => setShowNews(true)}>Änderungen anzeigen</Button>
        )}
      </Section>

      <Section
        title="Daten"
        hint={`${me.name ? `Angemeldet als ${me.name} · ` : ''}${data.vocab.length} Wörter · letzter Abgleich: ${lastSync}${pending ? ` · ${pending} ausstehend` : ''}`}
      >
        {sync.status === 'error' && <p role="alert" className="mb-3 rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">{sync.message}</p>}
        <div className="grid gap-2">
          <Button variant="secondary" disabled={sync.status === 'syncing'} onClick={() => refresh()}>
            {sync.status === 'syncing' ? <Spinner /> : 'Jetzt abgleichen'}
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
