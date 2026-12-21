// Feedback: Verbesserungsvorschlaege und Fehler, die jeder Nutzer melden kann.
// Alle sehen alle Meldungen (die Gruppe kennt sich), "Ich auch" zaehlt, wen
// es noch betrifft. Status und Antwort setzt nur der Besitzer; loeschen darf
// die meldende Person und der Besitzer. Geloescht wird nur als Status, die
// Zeile bleibt im Sheet stehen.
import { randomBytes } from 'node:crypto'
import { HttpError } from './http.js'
import { TABS, dataRange } from './schema.js'
import { stamp } from './rounds.js'
import { readSettings, sendToOwner } from './push.js'

const TAB = TABS.feedback
export const KINDS = { idea: 'Verbesserung', bug: 'Fehler' }
export const STATUS = { open: 'offen', done: 'erledigt', deleted: 'gelöscht' }
export const MAX_TEXT = 2000
export const MAX_REPLY = 1000

const str = (v) => String(v ?? '').trim()
const names = (v) => str(v).split(',').map((n) => n.trim()).filter(Boolean)
const kindOf = (label) => Object.keys(KINDS).find((k) => KINDS[k] === label) ?? 'idea'

export const feedbackFromRow = (r, row) => ({
  row,
  id: str(r[0]),
  at: str(r[1]),
  user: str(r[2]),
  kind: kindOf(str(r[3])),
  text: str(r[4]),
  device: str(r[5]),
  version: str(r[6]),
  status: str(r[7]) || STATUS.open,
  reply: str(r[8]),
  replyAt: str(r[9]),
  votes: names(r[10]),
  changedAt: str(r[11]),
})

const feedbackToRow = (f) => [
  f.id, f.at, f.user, KINDS[f.kind], f.text, f.device, f.version,
  f.status, f.reply, f.replyAt, f.votes.join(', '), f.changedAt,
]

export async function loadFeedback(store) {
  const [rows] = await store.read([{ tab: TAB.title, range: dataRange(TAB) }])
  return feedbackFromRows(rows)
}

/** Datenzeilen (ohne Kopfzeile) -> Meldungen; im Sheet beginnen sie bei Zeile 2. */
export const feedbackFromRows = (rows) => rows.map((r, i) => feedbackFromRow(r, i + 2)).filter((f) => f.id)

/**
 * Was ein Nutzer sieht: alles ausser Geloeschtem, offene zuerst, darin die
 * neuesten oben. Das Geraet sieht nur der Besitzer - es ist Kontext fuer ihn.
 */
export function feedbackView(list, me) {
  const rank = (f) => (f.status === STATUS.done ? 1 : 0)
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

async function save(store, f) {
  await store.write([{ tab: TAB.title, row: f.row, values: [feedbackToRow(f)] }])
}

/** Sucht die Meldung frisch im Sheet - Zeilen koennen dort verschoben worden sein. */
async function find(store, id) {
  const f = (await loadFeedback(store)).find((x) => x.id === str(id))
  if (!f || f.status === STATUS.deleted) throw new HttpError(404, 'not_found', 'Diese Meldung gibt es nicht mehr.')
  return f
}

/** Neue Meldung. Der Besitzer bekommt eine Push-Nachricht, wenn er sie eingeschaltet hat. */
export async function createFeedback(store, me, input, now = new Date()) {
  const kind = input.kind in KINDS ? input.kind : null
  const text = str(input.text)
  if (!kind) throw new HttpError(400, 'bad_request', 'Bitte wähle „Verbesserung“ oder „Fehler“.')
  if (!text) throw new HttpError(400, 'bad_request', 'Bitte schreib, worum es geht.')
  if (text.length > MAX_TEXT) throw new HttpError(400, 'too_long', `Höchstens ${MAX_TEXT} Zeichen.`)
  const f = {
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
  await store.append(TAB.title, [feedbackToRow(f)])
  if (!me.owner) await notifyOwner(store, f)
  return f
}

/**
 * Push an die Geraete des Besitzers. Darf das Melden nie scheitern lassen und
 * nicht lange aufhalten - sonst schickt jemand die Meldung ein zweites Mal ab.
 */
export async function pushOwner(store, message, send = sendToOwner, limit = 4000) {
  let timer
  try {
    const settings = await readSettings(store)
    const push = send(store, settings, message)
    const slow = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('Zeitlimit')), limit) })
    await Promise.race([push, slow])
  } catch (err) {
    console.error('Push an den Besitzer fehlgeschlagen:', err.message)
  } finally {
    clearTimeout(timer)
  }
}

export const shorten = (text, max = 80) => (text.length > max ? `${text.slice(0, max - 1)}…` : text)

export function notifyOwner(store, f, send = sendToOwner, limit = 4000) {
  return pushOwner(store, { title: `Neues Feedback von ${f.user}: ${KINDS[f.kind]}`, body: shorten(f.text) }, send, limit)
}

/** "Ich auch" an- oder abschalten; nicht bei der eigenen Meldung. */
export async function toggleVote(store, me, id) {
  const f = await find(store, id)
  if (f.user === me.name) throw new HttpError(400, 'own_feedback', 'Bei deiner eigenen Meldung geht „Ich auch“ nicht.')
  const votes = f.votes.includes(me.name) ? f.votes.filter((n) => n !== me.name) : [...f.votes, me.name]
  await save(store, { ...f, votes })
}

export async function deleteFeedback(store, me, id) {
  const f = await find(store, id)
  if (!me.owner && f.user !== me.name) throw new HttpError(403, 'not_yours', 'Löschen kann nur, wer gemeldet hat.')
  await save(store, { ...f, status: STATUS.deleted })
}

function ownerOnly(me) {
  if (!me.owner) throw new HttpError(403, 'owner_only', 'Das kann nur der Besitzer der App.')
}

/** Erledigt bzw. wieder offen (nur Besitzer). */
export async function setDone(store, me, id, done, now = new Date()) {
  ownerOnly(me)
  const f = await find(store, id)
  await save(store, { ...f, status: done ? STATUS.done : STATUS.open, changedAt: stamp(now) })
}

/** Antwort setzen, aendern oder mit leerem Text entfernen (nur Besitzer). */
export async function setReply(store, me, id, text, now = new Date()) {
  ownerOnly(me)
  const reply = str(text)
  if (reply.length > MAX_REPLY) throw new HttpError(400, 'too_long', `Höchstens ${MAX_REPLY} Zeichen.`)
  const f = await find(store, id)
  await save(store, { ...f, reply, replyAt: reply ? stamp(now) : '', changedAt: stamp(now) })
}
