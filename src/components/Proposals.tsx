// Wortvorschlaege im Tab "Woerter": Knopf zum Vorschlagen (fuer den Besitzer:
// direkt hinzufuegen), darunter die offenen Vorschlaege aller und die eigenen
// entschiedenen. Das Formular kann leere Felder von Claude ausfuellen lassen.
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { loadProposals, markProposalsSeen, proposalAction, useStore } from '../lib/store.js'
import { claude, errorText } from '../lib/api.js'
import { findExact, fold } from '../lib/dictionary.js'
import { topicsOf } from '../lib/filters.js'
import type { Proposal, ProposalFields, ProposalMove, ProposalStatus, Word } from '../lib/types.js'
import { Button, Icon, Spinner } from './ui.jsx'

const FLAGS = ['derb', 'abwertend', 'sexuell', 'veraltet']
const EMPTY: ProposalFields = { term: '', meaning: '', ex: '', topic: '', note: '', exGloss: '', flag: '' }
const MORE: (keyof ProposalFields)[] = ['note', 'exGloss', 'flag']
/** Felder, die Claude ausfuellen kann. */
const FILLABLE = ['meaning', 'note', 'ex', 'exGloss', 'topic', 'flag'] as const

const inputClass = 'w-full rounded-2xl border border-line bg-surface px-4 py-3 text-base outline-none focus:border-accent'
const small = 'inline-flex min-h-10 items-center justify-center rounded-xl px-4 text-sm font-semibold disabled:opacity-40'

const when = (time: string) => new Date(time).toLocaleString('de-DE', { day: 'numeric', month: 'short' })

const STATUS_TONE: Partial<Record<ProposalStatus, string>> = {
  offen: 'bg-raised text-ink-2',
  angenommen: 'bg-good-soft text-good',
  abgelehnt: 'bg-bad-soft text-bad',
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-sm font-medium text-ink-2">
        {label}
        {hint && <span className="font-normal text-ink-3"> · {hint}</span>}
      </span>
      {children}
    </label>
  )
}

/**
 * Formular als Vollbild. Ohne `proposal`: neuer Vorschlag (Besitzer: Wort
 * hinzufuegen). Mit `proposal` (nur Besitzer): pruefen, bearbeiten, annehmen
 * oder ablehnen.
 */
function ProposalForm({ initialTerm = '', proposal, onClose, onDone, onOpenWord, onShowProposal }: {
  initialTerm?: string
  proposal?: Proposal
  onClose: () => void
  onDone: (message: string) => void
  onOpenWord: (word: Word) => void
  onShowProposal: (proposal: Proposal) => void
}) {
  const owner = useStore((s) => s.me.owner)
  const vocab = useStore((s) => s.data.vocab)
  const claudeOn = useStore((s) => s.data.claude)
  const proposals = useStore((s) => s.proposals)
  const topics = useMemo(() => topicsOf(vocab), [vocab])

  const [fields, setFields] = useState<ProposalFields>(() => (proposal ? { ...EMPTY, ...pick(proposal) } : { ...EMPTY, term: initialTerm }))
  const [more, setMore] = useState(() => MORE.some((k) => proposal?.[k]))
  const [usedClaude, setUsedClaude] = useState(Boolean(proposal?.claude))
  const [asking, setAsking] = useState(false)
  const [claudeNote, setClaudeNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')

  const set = (key: keyof ProposalFields) => (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setFields((f) => ({ ...f, [key]: e.target.value }))
  const term = fields.term.trim()
  const existing = term ? findExact(vocab, term) : null
  const twin = term
    ? (proposals ?? []).find((p) => p.status === 'offen' && p.id !== proposal?.id && fold(p.term) === fold(term))
    : null
  const ready = term && fields.meaning.trim()
  const topicOptions = fields.topic && !topics.includes(fields.topic) ? [...topics, fields.topic] : topics

  async function askClaude() {
    if (!term || asking) return
    setAsking(true)
    setClaudeNote('')
    setError('')
    try {
      const r = await claude('word', { term, meaning: fields.meaning, ex: fields.ex, topic: fields.topic, topics })
      // Nur leere Felder fuellen - was jemand selbst geschrieben hat, bleibt.
      // Was waehrend der Anfrage getippt wurde, gewinnt ebenfalls.
      const filled = FILLABLE.filter((key) => String(r[key] ?? '').trim() && !fields[key].trim())
      setFields((f) => {
        const next = { ...f }
        for (const key of filled) if (!f[key].trim()) next[key] = String(r[key]).trim()
        return next
      })
      if (filled.length) setUsedClaude(true)
      if (filled.some((k) => MORE.includes(k))) setMore(true)
      setClaudeNote(
        !r.known
          ? `Claude kennt „${term}“ nicht sicher und hat deshalb keine Bedeutung erfunden.${filled.length ? ' Thema oder Hinweis hat Claude trotzdem ergänzt.' : ''}`
          : filled.length ? 'Claude hat die leeren Felder ergänzt – bitte kurz prüfen.' : 'Alle Felder waren schon ausgefüllt.',
      )
    } catch (err) {
      setError(errorText(err))
    } finally {
      setAsking(false)
    }
  }

  async function run(body: ProposalMove, message: string) {
    setBusy(true)
    setError('')
    try {
      await proposalAction(body)
      onDone(message)
    } catch (err) {
      setError(errorText(err))
    } finally {
      setBusy(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready || busy) return
    if (proposal) run({ action: 'accept', id: proposal.id, ...fields, claude: usedClaude }, `„${term}“ ist jetzt im Wörterbuch.`)
    else run({ action: 'create', ...fields, claude: usedClaude }, owner ? `„${term}“ ist jetzt im Wörterbuch.` : 'Danke! Dein Vorschlag ist angekommen.')
  }

  const title = proposal ? 'Vorschlag prüfen' : owner ? 'Wort hinzufügen' : 'Wort vorschlagen'

  return (
    <motion.div
      className="fixed inset-0 z-40 bg-bg"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 24 }}
      transition={{ duration: 0.18 }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <form onSubmit={submit} className="mx-auto flex h-full max-w-xl flex-col">
        <header className="pt-safe flex items-center gap-2 px-4 pb-2">
          <button type="button" onClick={onClose} aria-label="Schließen" className="flex size-10 items-center justify-center rounded-full text-ink-2 active:bg-raised">
            <Icon name="close" />
          </button>
          <h2 className="font-serif text-xl font-semibold">{title}</h2>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-3">
          {proposal && (
            <p className="text-sm text-ink-3">
              Von {proposal.user} · {when(proposal.at)}{proposal.claude ? ' · mit Claude ergänzt' : ''}
            </p>
          )}

          <Field label="Wort" hint="Pflicht">
            <input value={fields.term} onChange={set('term')} maxLength={80} autoCapitalize="none" autoCorrect="off" spellCheck={false} className={`${inputClass} font-serif text-lg`} required />
          </Field>
          {existing && (
            <p className="rounded-2xl bg-warn-soft px-4 py-3 text-sm">
              „{existing.term}“ steht schon im Wörterbuch.{' '}
              <button type="button" onClick={() => onOpenWord(existing)} className="font-medium text-accent underline">Ansehen</button>
            </p>
          )}
          {!existing && twin && (
            <p className="rounded-2xl bg-warn-soft px-4 py-3 text-sm">
              „{twin.term}“ hat {twin.mine ? 'du' : twin.user} schon vorgeschlagen – es wartet noch auf eine Entscheidung.{' '}
              <button type="button" onClick={() => onShowProposal(twin)} className="font-medium text-accent underline">Ansehen</button>
            </p>
          )}

          <Field label="Bedeutung" hint="Pflicht">
            <input value={fields.meaning} onChange={set('meaning')} maxLength={200} placeholder="Was bedeutet das?" className={inputClass} required />
          </Field>
          <Field label="Beispielsatz" hint="optional">
            <textarea value={fields.ex} onChange={set('ex')} maxLength={300} rows={2} placeholder="So sagt man es" className={`${inputClass} resize-y`} />
          </Field>
          <Field label="Thema" hint="optional">
            <select value={fields.topic} onChange={set('topic')} className={`${inputClass} appearance-none`}>
              <option value="">Kein Thema</option>
              {topicOptions.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>

          {more ? (
            <>
              <Field label="Erklärung" hint="Herkunft, wie man es benutzt">
                <textarea value={fields.note} onChange={set('note')} maxLength={600} rows={3} className={`${inputClass} resize-y`} />
              </Field>
              <Field label="Beispielsatz in Standarddeutsch">
                <textarea value={fields.exGloss} onChange={set('exGloss')} maxLength={300} rows={2} className={`${inputClass} resize-y`} />
              </Field>
              <Field label="Hinweis">
                <select value={fields.flag} onChange={set('flag')} className={`${inputClass} appearance-none`}>
                  <option value="">Kein Hinweis</option>
                  {[...new Set([...FLAGS, fields.flag].filter(Boolean))].map((f) => <option key={f} value={f}>{f}</option>)}
                </select>
              </Field>
            </>
          ) : (
            <button type="button" onClick={() => setMore(true)} className="min-h-10 text-sm font-medium text-accent">
              + Weitere Angaben (Erklärung, Standarddeutsch, Hinweis)
            </button>
          )}

          {claudeOn && (
            <div className="space-y-2">
              <Button variant="outline" className="w-full" onClick={askClaude} disabled={!term || asking}>
                {asking ? <Spinner /> : <><Icon name="spark" size={18} /> {proposal ? 'Mit Claude ergänzen' : 'Mit Claude ausfüllen'}</>}
              </Button>
              {claudeNote && <p role="status" className="text-sm text-ink-2">{claudeNote}</p>}
              {!claudeNote && <p className="text-xs text-ink-3">Füllt nur leere Felder. Kennt Claude das Wort nicht, sagt Claude das, statt etwas zu erfinden.</p>}
            </div>
          )}

          {error && <p role="alert" className="rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">{error}</p>}

          {proposal && rejecting && (
            <div className="space-y-2 rounded-2xl border border-line p-4">
              <Field label="Begründung" hint="optional, sieht nur wer vorgeschlagen hat">
                <textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} rows={2} className={`${inputClass} resize-y`} />
              </Field>
              <div className="flex gap-2">
                <button type="button" className={`${small} flex-1 border border-line bg-surface text-ink`} disabled={busy} onClick={() => setRejecting(false)}>Abbrechen</button>
                <button
                  type="button"
                  className={`${small} flex-1 bg-bad text-white`}
                  disabled={busy}
                  onClick={() => run({ action: 'reject', id: proposal.id, reason }, `Vorschlag „${proposal.term}“ abgelehnt.`)}
                >
                  {busy ? <Spinner size={16} /> : 'Ablehnen'}
                </button>
              </div>
            </div>
          )}
        </div>

        <footer className="pb-safe flex gap-2 border-t border-line px-5 pt-3">
          {proposal && !rejecting && (
            <Button variant="outline" className="flex-1" onClick={() => setRejecting(true)} disabled={busy}>Ablehnen</Button>
          )}
          <Button type="submit" className="flex-1" disabled={!ready || busy || rejecting}>
            {busy && !rejecting ? <Spinner /> : proposal ? 'Annehmen' : owner ? 'Hinzufügen' : 'Vorschlagen'}
          </Button>
        </footer>
      </form>
    </motion.div>
  )
}

const pick = (p: Proposal) => Object.fromEntries((Object.keys(EMPTY) as (keyof ProposalFields)[]).map((k) => [k, p[k] ?? '']))

function Item({ item, owner, onReview }: { item: Proposal; owner: boolean; onReview: (item: Proposal) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const open = item.status === 'offen'

  async function withdraw() {
    setBusy(true)
    setError('')
    try {
      await proposalAction({ action: 'withdraw', id: item.id })
    } catch (err) {
      setError(errorText(err))
      setBusy(false)
    }
  }

  return (
    <li id={`vorschlag-${item.id}`} className="scroll-mt-4 rounded-2xl border border-line p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className={`rounded-full px-2.5 py-0.5 font-medium ${STATUS_TONE[item.status] ?? STATUS_TONE.offen}`}>{item.status}</span>
        {item.claude && <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-medium text-ink">mit Claude ergänzt</span>}
        <span className="text-ink-3">{item.mine ? 'Du' : item.user} · {when(item.at)}</span>
      </div>
      <p className="mt-2 font-serif text-lg font-semibold" lang="de">{item.term}</p>
      <p className="text-sm text-ink-2">{item.meaning}</p>
      {item.ex && <p className="mt-1 text-sm italic text-ink-3">„{item.ex}“</p>}
      {item.status === 'abgelehnt' && item.reason && (
        <div className="mt-3 rounded-xl bg-raised px-3 py-2 text-sm">
          <p className="text-xs font-medium text-ink-3">Begründung</p>
          <p className="mt-0.5 whitespace-pre-line break-words text-ink-2">{item.reason}</p>
        </div>
      )}
      {item.status === 'angenommen' && <p className="mt-2 text-sm text-good">Steht jetzt im Wörterbuch – und kommt bald als neue Karte.</p>}
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}

      {open && (owner || item.mine) && (
        confirm ? (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-bad-soft p-2 pl-3 text-sm">
            <span className="flex-1 text-bad">Vorschlag zurückziehen?</span>
            <button type="button" className={`${small} px-3 text-ink-2`} disabled={busy} onClick={() => setConfirm(false)}>Nein</button>
            <button type="button" className={`${small} bg-bad px-3 text-white`} disabled={busy} onClick={withdraw}>{busy ? <Spinner size={16} /> : 'Zurückziehen'}</button>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap justify-end gap-2 text-sm">
            {item.mine && (
              <button type="button" onClick={() => setConfirm(true)} className="min-h-9 px-2 font-medium text-ink-3">Zurückziehen</button>
            )}
            {owner && (
              <button type="button" onClick={() => onReview(item)} className={`${small} bg-accent text-accent-ink`}>Prüfen</button>
            )}
          </div>
        )
      )}
    </li>
  )
}

/** Oben im Tab: kurzer Weg zu den Vorschlaegen unter der langen Wortliste. */
export function ProposalShortcut() {
  const items = useStore((s) => s.proposals)
  const owner = useStore((s) => s.me.owner)
  const open = (items ?? []).filter((p) => p.status === 'offen').length
  const jump = () => document.getElementById('vorschlaege')?.scrollIntoView({ block: 'start' })
  return (
    <button type="button" onClick={jump} className="mt-1 min-h-9 text-sm font-medium text-accent">
      {owner ? 'Wort hinzufügen' : 'Wort vorschlagen'}{open ? ` · ${open} ${open === 1 ? 'offener Vorschlag' : 'offene Vorschläge'}` : ''} ↓
    </button>
  )
}

/** Unter der Wortliste: Knopf, Bestaetigung und die Liste der Vorschlaege. */
export default function Proposals({ query, results, openWord, focus = false }: { query: string; results: Word[]; openWord: (word: Word) => void; focus?: boolean }) {
  const items = useStore((s) => s.proposals)
  const owner = useStore((s) => s.me.owner)
  const [form, setForm] = useState<{ initialTerm: string } | { proposal: Proposal } | null>(null)
  const [message, setMessage] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const [fresh, setFresh] = useState(false)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    let live = true
    loadProposals().then((ok) => live && setFresh(ok))
    return () => { live = false }
  }, [])

  // Vom Hinweis auf der Startseite: gleich zu den Vorschlaegen springen.
  const topRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focus) topRef.current?.scrollIntoView({ block: 'start' })
  }, [focus])

  useEffect(() => {
    const el = listRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Wie beim Feedback: gesehen ist, was frisch geladen wirklich zu sehen war.
  useEffect(() => {
    if (fresh && visible && items) markProposalsSeen(items)
  }, [fresh, visible, items])

  const term = query.trim()
  const missing = term && results.length === 0 && !(items ?? []).some((p) => p.status === 'offen' && fold(p.term) === fold(term))
  const label = owner ? 'Wort hinzufügen' : 'Wort vorschlagen'
  const openCount = (items ?? []).filter((p) => p.status === 'offen').length

  return (
    <div ref={topRef} id="vorschlaege" className="scroll-mt-4 space-y-4">
      {missing ? (
        <Button className="w-full" onClick={() => { setMessage(''); setForm({ initialTerm: term }) }}>
          „{term}“ gibt es noch nicht – {owner ? 'hinzufügen' : 'vorschlagen'}?
        </Button>
      ) : (
        <Button variant="outline" className="w-full" onClick={() => { setMessage(''); setForm({ initialTerm: term }) }}>
          <Icon name="plus" size={18} /> {label}
        </Button>
      )}
      {message && <p role="status" className="rounded-2xl bg-good-soft px-4 py-3 text-sm text-good">{message}</p>}

      <div ref={listRef}>
        {items && items.length > 0 && (
          <section className="space-y-2">
            <h2 className="px-1 text-sm font-medium text-ink-2">
              {owner ? `Offene Vorschläge (${openCount})` : openCount ? `Vorschläge (${items.length})` : 'Deine Vorschläge'}
            </h2>
            <ul className="space-y-3">
              {items.map((item) => <Item key={item.id} item={item} owner={owner} onReview={(proposal) => setForm({ proposal })} />)}
            </ul>
          </section>
        )}
      </div>

      <AnimatePresence>
        {form && (
          <ProposalForm
            key="form"
            {...form}
            onClose={() => setForm(null)}
            onDone={(text) => { setForm(null); setMessage(text) }}
            onOpenWord={(word) => { setForm(null); openWord(word) }}
            onShowProposal={(p) => { setForm(null); requestAnimationFrame(() => document.getElementById(`vorschlag-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}
