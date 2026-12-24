// Feedback in den Einstellungen: oben das Formular, darunter alle Meldungen.
// Alle sehen alles; der Besitzer kann zusaetzlich abhaken und antworten.
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { errorText } from '../lib/api.js'
import { feedbackAction, loadFeedback, markFeedbackSeen, useStore } from '../lib/store.js'
import { NEWS } from '../lib/news.js'
import type { FeedbackItem, FeedbackKind, FeedbackMove } from '../lib/types.js'
import { Button, Segmented, Spinner } from './ui.jsx'

const MAX_TEXT = 2000
const KIND_LABEL = { idea: 'Verbesserung', bug: 'Fehler' }

/** Kurzform von Geraet und Browser, z. B. "iPhone · Safari · als App installiert". */
export function deviceSummary(ua = navigator.userAgent, standalone = isStandalone()) {
  const device =
    /iPhone/.test(ua) ? 'iPhone' :
    /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad' :
    /Android/.test(ua) ? 'Android' :
    /Macintosh/.test(ua) ? 'Mac' :
    /Windows/.test(ua) ? 'Windows' :
    /Linux/.test(ua) ? 'Linux' : 'Unbekannt'
  const browser =
    /Edg\//.test(ua) ? 'Edge' :
    /Firefox|FxiOS/.test(ua) ? 'Firefox' :
    /Chrome|CriOS/.test(ua) ? 'Chrome' :
    /Safari/.test(ua) ? 'Safari' : 'Browser'
  return [device, browser, standalone ? 'als App installiert' : 'im Browser'].join(' · ')
}

function isStandalone() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  } catch {
    return false
  }
}

const when = (time: string) =>
  new Date(time).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

// Kleine Knoepfe in einer Meldung (der grosse Button aus ui.tsx ist dafuer zu wuchtig).
const small = 'inline-flex min-h-10 items-center justify-center rounded-xl px-4 text-sm font-semibold disabled:opacity-40'

const inputClass = 'w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base outline-none focus:border-accent'

function Form() {
  const [kind, setKind] = useState<FeedbackKind>('idea')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function send(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await feedbackAction({ action: 'create', kind, text, device: deviceSummary(), version: NEWS[0]?.id ?? '' })
      setText('')
      setSent(true)
    } catch (err) {
      // Der Text bleibt stehen, damit nichts verloren geht.
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={send} className="space-y-3">
      <Segmented
        label="Art der Meldung"
        value={kind}
        onChange={(k) => { setKind(k); setSent(false) }}
        options={[{ value: 'idea', label: 'Verbesserung' }, { value: 'bug', label: 'Fehler' }]}
      />
      <div>
        <textarea
          value={text}
          onChange={(e) => { setText(e.target.value); setSent(false) }}
          maxLength={MAX_TEXT}
          rows={4}
          aria-label={kind === 'bug' ? 'Was ist passiert?' : 'Was wäre besser?'}
          placeholder={kind === 'bug' ? 'Was ist passiert? Was hast du davor gemacht?' : 'Was wäre besser oder fehlt dir?'}
          className={`${inputClass} resize-y`}
        />
        {text.length > MAX_TEXT - 200 && (
          <p className="mt-1 text-right text-xs text-ink-3">{text.length} / {MAX_TEXT}</p>
        )}
      </div>
      {error && <p role="alert" className="rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">{error}</p>}
      {sent && <p role="status" className="rounded-2xl bg-good-soft px-4 py-3 text-sm text-good">Danke, ist angekommen.</p>}
      <Button type="submit" className="w-full" disabled={busy || !text.trim()}>
        {busy ? <Spinner /> : 'Senden'}
      </Button>
      <p className="text-xs text-ink-3">Alle sehen deine Meldung mit deinem Namen. Gerät und Browser ({deviceSummary()}) sieht nur der Besitzer.</p>
    </form>
  )
}

/** Was sich an einer vorhandenen Meldung tun laesst (die ID kommt dazu). */
type WithoutId<Move> = Move extends { id: string } ? Omit<Move, 'id'> : never
type ItemMove = WithoutId<FeedbackMove>

function Item({ item, owner }: { item: FeedbackItem; owner: boolean }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [replying, setReplying] = useState(false)
  const [reply, setReply] = useState(item.reply)
  const done = item.status === 'erledigt'

  async function run(body: ItemMove, after?: () => void) {
    setBusy(true)
    setError('')
    try {
      await feedbackAction({ id: item.id, ...body })
      after?.()
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="rounded-2xl border border-line p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className={`rounded-full px-2.5 py-0.5 font-medium ${item.kind === 'bug' ? 'bg-bad-soft text-bad' : 'bg-accent-soft text-ink'}`}>
          {KIND_LABEL[item.kind]}
        </span>
        {done && <span className="rounded-full bg-good-soft px-2.5 py-0.5 font-medium text-good">erledigt</span>}
        <span className="text-ink-3">{item.mine ? 'Du' : item.user} · {when(item.at)}</span>
      </div>
      <p className="mt-2 whitespace-pre-line break-words">{item.text}</p>
      {owner && item.device && <p className="mt-1 text-xs text-ink-3">{item.device}{item.version ? ` · Stand ${item.version}` : ''}</p>}

      {item.reply && !replying && (
        <div className="mt-3 rounded-xl bg-raised px-3 py-2 text-sm">
          <p className="text-xs font-medium text-ink-3">Antwort{item.replyAt ? ` · ${when(item.replyAt)}` : ''}</p>
          <p className="mt-0.5 whitespace-pre-line break-words text-ink-2">{item.reply}</p>
        </div>
      )}

      {replying && (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => { e.preventDefault(); run({ action: 'reply', text: reply }, () => setReplying(false)) }}
        >
          <textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            maxLength={1000}
            rows={3}
            aria-label="Antwort"
            placeholder="Kurze Antwort – leer lassen, um sie zu entfernen"
            className={`${inputClass} resize-y`}
          />
          <div className="flex gap-2">
            <button type="button" className={`${small} flex-1 border border-line bg-surface text-ink`} disabled={busy} onClick={() => { setReplying(false); setReply(item.reply) }}>Abbrechen</button>
            <button type="submit" className={`${small} flex-1 bg-accent text-accent-ink`} disabled={busy}>{busy ? <Spinner size={16} /> : 'Speichern'}</button>
          </div>
        </form>
      )}

      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}

      {confirmDelete ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-bad-soft p-2 pl-3 text-sm">
          <span className="flex-1 text-bad">Meldung löschen?</span>
          <button type="button" className={`${small} px-3 text-ink-2`} disabled={busy} onClick={() => setConfirmDelete(false)}>Nein</button>
          <button type="button" className={`${small} bg-bad px-3 text-white`} disabled={busy} onClick={() => run({ action: 'delete' })}>{busy ? <Spinner size={16} /> : 'Löschen'}</button>
        </div>
      ) : !replying && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          {item.mine ? (
            item.votes > 0 && <span className="text-ink-3">{item.votes}× „Ich auch“</span>
          ) : (
            <button
              type="button"
              disabled={busy}
              aria-pressed={item.voted}
              onClick={() => run({ action: 'vote' })}
              className={`min-h-9 rounded-full px-3 font-medium ${item.voted ? 'bg-accent text-accent-ink' : 'bg-raised text-ink-2'}`}
            >
              👍 Ich auch{item.votes > 0 ? ` · ${item.votes}` : ''}
            </button>
          )}
          <span className="flex-1" />
          {owner && (
            <>
              <button type="button" disabled={busy} onClick={() => setReplying(true)} className="min-h-9 px-2 font-medium text-accent">
                {item.reply ? 'Antwort ändern' : 'Antworten'}
              </button>
              <button type="button" disabled={busy} onClick={() => run({ action: 'done', done: !done })} className="min-h-9 px-2 font-medium text-accent">
                {done ? 'Wieder öffnen' : 'Erledigt'}
              </button>
            </>
          )}
          {item.canDelete && (
            <button type="button" disabled={busy} onClick={() => setConfirmDelete(true)} className="min-h-9 px-2 font-medium text-ink-3">
              Löschen
            </button>
          )}
        </div>
      )}
    </li>
  )
}

export default function Feedback() {
  const items = useStore((s) => s.feedback)
  const owner = useStore((s) => s.me.owner)
  const listRef = useRef<HTMLDivElement>(null)
  const [fresh, setFresh] = useState(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let live = true
    loadFeedback().then((ok) => live && setFresh(ok))
    return () => { live = false }
  }, [])

  useEffect(() => {
    const el = listRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Gesehen ist, was frisch geladen tatsaechlich auf dem Bildschirm stand -
  // nicht schon, wenn jemand die Einstellungen nur fuer etwas anderes oeffnet.
  // Ohne Netz bleibt der Hinweis, Neues vom Server ist dann noch gar nicht da.
  useEffect(() => {
    if (fresh && visible && items) markFeedbackSeen(items)
  }, [fresh, visible, items])

  return (
    <div className="space-y-5">
      <Form />
      <div ref={listRef}>
      {items == null ? (
        <p className="text-sm text-ink-3">Meldungen werden geladen …</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-ink-3">Noch keine Meldungen.</p>
      ) : (
        <div>
          <p className="mb-2 text-sm font-medium text-ink-2">Meldungen aller ({items.length})</p>
          <ul className="space-y-3">
            {items.map((item) => <Item key={item.id} item={item} owner={owner} />)}
          </ul>
        </div>
      )}
      </div>
    </div>
  )
}
