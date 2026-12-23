// Feedback: Verbesserungsvorschlaege und Fehler, die jeder Nutzer melden kann.
// Alle sehen alle Meldungen (die Gruppe kennt sich), "Ich auch" zaehlt, wen
// es noch betrifft. Status und Antwort setzt nur der Besitzer; loeschen darf
// die meldende Person und der Besitzer. Geloescht wird nur als Status, die
// Meldung bleibt gespeichert.
import { randomBytes } from 'node:crypto'
import type { FeedbackItem, FeedbackKind, SessionUser } from '../../src/lib/types.js'
import { HttpError, messageOf, type Input } from './http.js'
import { stamp } from './rounds.js'
import { readSettings, sendToOwner, type PushMessage, type SendToOwner } from './push.js'
import type { Store } from './store.js'
import type { FeedbackRow } from './tables.js'

export const KINDS: Record<FeedbackKind, string> = { idea: 'Verbesserung', bug: 'Fehler' }
export const STATUS = { open: 'offen', done: 'erledigt', deleted: 'gelöscht' } as const
export const MAX_TEXT = 2000
export const MAX_REPLY = 1000

const str = (v: unknown) => String(v ?? '').trim()

export const loadFeedback = async (store: Store) => (await store.load('feedback')).feedback

/**
 * Was ein Nutzer sieht: alles ausser Geloeschtem, offene zuerst, darin die
 * neuesten oben. Das Geraet sieht nur der Besitzer - es ist Kontext fuer ihn.
 */
export function feedbackView(list: FeedbackRow[], me: SessionUser): FeedbackItem[] {
  const rank = (f: FeedbackRow) => (f.status === STATUS.done ? 1 : 0)
  return list
    .filter((f) => f.status !== STATUS.deleted)
    .sort((a, b) => rank(a) - rank(b) || b.at.localeCompare(a.at))
    .map((f) => ({
      id: f.id,
      at: f.at,
      user: f.user,
      mine: f.user === me.name,
      kind: f.kind,
      text: f.text,
      ...(me.owner ? { device: f.device, version: f.version } : {}),
      status: f.status,
      reply: f.reply,
      replyAt: f.replyAt,
      votes: f.votes.length,
      voted: f.votes.includes(me.name),
      changedAt: f.changedAt,
      canDelete: me.owner || f.user === me.name,
    }))
}

/** Aendert eine Meldung: `change` bekommt den aktuellen Stand und nennt die neuen Werte. */
const update = (store: Store, id: unknown, change: (f: FeedbackRow) => Partial<FeedbackRow>) =>
  store.locked('feedback', async (tx) => {
    const [f] = (await tx.load(['feedback', { id: str(id) }])).feedback
    if (!f || f.status === STATUS.deleted) throw new HttpError(404, 'not_found', 'Diese Meldung gibt es nicht mehr.')
    await tx.save('feedback', [{ ...f, ...change(f) }])
  })

/** Neue Meldung. Der Besitzer bekommt eine Push-Nachricht, wenn er sie eingeschaltet hat. */
export async function createFeedback(store: Store, me: SessionUser, input: Input, now = new Date()) {
  const kind = String(input.kind) in KINDS ? (input.kind as FeedbackKind) : null
  const text = str(input.text)
  if (!kind) throw new HttpError(400, 'bad_request', 'Bitte wähle „Verbesserung“ oder „Fehler“.')
  if (!text) throw new HttpError(400, 'bad_request', 'Bitte schreib, worum es geht.')
  if (text.length > MAX_TEXT) throw new HttpError(400, 'too_long', `Höchstens ${MAX_TEXT} Zeichen.`)
  const f: FeedbackRow = {
    id: `fb-${randomBytes(4).toString('hex')}`,
    at: stamp(now),
    user: me.name,
    kind,
    text,
    device: str(input.device).slice(0, 120),
    version: str(input.version).slice(0, 40),
    status: STATUS.open,
    reply: '',
    replyAt: '',
    votes: [],
    changedAt: '',
  }
  await store.save('feedback', [f])
  if (!me.owner) await notifyOwner(store, f)
  return f
}

/**
 * Push an die Geraete des Besitzers. Darf das Melden nie scheitern lassen und
 * nicht lange aufhalten - sonst schickt jemand die Meldung ein zweites Mal ab.
 */
export async function pushOwner(store: Store, message: PushMessage, send: SendToOwner = sendToOwner, limit = 4000) {
  let timer: NodeJS.Timeout | undefined
  try {
    const settings = await readSettings(store)
    const push = send(store, settings, message)
    const slow = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('Zeitlimit')), limit) })
    await Promise.race([push, slow])
  } catch (err) {
    console.error('Push an den Besitzer fehlgeschlagen:', messageOf(err))
  } finally {
    clearTimeout(timer)
  }
}

export const shorten = (text: string, max = 80) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

export function notifyOwner(store: Store, f: Pick<FeedbackRow, 'user' | 'kind' | 'text'>, send: SendToOwner = sendToOwner, limit = 4000) {
  return pushOwner(store, { title: `Neues Feedback von ${f.user}: ${KINDS[f.kind]}`, body: shorten(f.text) }, send, limit)
}

/** "Ich auch" an- oder abschalten; nicht bei der eigenen Meldung. */
export const toggleVote = (store: Store, me: SessionUser, id: unknown) =>
  update(store, id, (f) => {
    if (f.user === me.name) throw new HttpError(400, 'own_feedback', 'Bei deiner eigenen Meldung geht „Ich auch“ nicht.')
    return { votes: f.votes.includes(me.name) ? f.votes.filter((n) => n !== me.name) : [...f.votes, me.name] }
  })

export const deleteFeedback = (store: Store, me: SessionUser, id: unknown) =>
  update(store, id, (f) => {
    if (!me.owner && f.user !== me.name) throw new HttpError(403, 'not_yours', 'Löschen kann nur, wer gemeldet hat.')
    return { status: STATUS.deleted }
  })

function ownerOnly(me: SessionUser) {
  if (!me.owner) throw new HttpError(403, 'owner_only', 'Das kann nur der Besitzer der App.')
}

/** Erledigt bzw. wieder offen (nur Besitzer). */
export async function setDone(store: Store, me: SessionUser, id: unknown, done: boolean, now = new Date()) {
  ownerOnly(me)
  await update(store, id, () => ({ status: done ? STATUS.done : STATUS.open, changedAt: stamp(now) }))
}

/** Antwort setzen, aendern oder mit leerem Text entfernen (nur Besitzer). */
export async function setReply(store: Store, me: SessionUser, id: unknown, text: unknown, now = new Date()) {
  ownerOnly(me)
  const reply = str(text)
  if (reply.length > MAX_REPLY) throw new HttpError(400, 'too_long', `Höchstens ${MAX_REPLY} Zeichen.`)
  await update(store, id, () => ({ reply, replyAt: reply ? stamp(now) : '', changedAt: stamp(now) }))
}
