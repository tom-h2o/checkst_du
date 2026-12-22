// Wortvorschlaege: Mitspieler schlagen neue Jugendwoerter vor, der Besitzer
// nimmt sie an (dann stehen sie mit neuer ID in "Jugendwoerter") oder lehnt
// sie mit Begruendung ab. Alle sehen die offenen Vorschlaege; entschiedene
// sieht nur, wer vorgeschlagen hat. Der Besitzer fuegt eigene Woerter direkt
// hinzu. Zurueckziehen und Entscheiden aendern nur den Status - die Zeile
// bleibt im Sheet stehen.
import { randomBytes } from 'node:crypto'
import { HttpError } from './http.js'
import { TABS, dataRange } from './schema.js'
import { stamp } from './rounds.js'
import { pushOwner } from './feedback.js'
import { sendToOwner } from './push.js'

const TAB = TABS.vorschlaege
const WORDS = TABS.woerter
export const STATUS = { open: 'offen', accepted: 'angenommen', rejected: 'abgelehnt', withdrawn: 'zurückgezogen' }

// Feldname -> Hoechstlaenge
const FIELDS = { term: 80, meaning: 200, note: 600, ex: 300, exGloss: 300, topic: 60, flag: 40 }

const str = (v) => String(v ?? '').trim()

export const proposalFromRow = (r) => ({
  id: str(r[0]),
  at: str(r[1]),
  user: str(r[2]),
  term: str(r[3]),
  meaning: str(r[4]),
  note: str(r[5]),
  ex: str(r[6]),
  exGloss: str(r[7]),
  topic: str(r[8]),
  flag: str(r[9]),
  claude: str(r[10]) === 'ja',
  status: str(r[11]) || STATUS.open,
  reason: str(r[12]),
  decidedAt: str(r[13]),
  wordId: str(r[14]),
})

const proposalToRow = (p) => [
  p.id, p.at, p.user, p.term, p.meaning, p.note, p.ex, p.exGloss, p.topic, p.flag,
  p.claude ? 'ja' : '', p.status, p.reason, p.decidedAt, p.wordId,
]

/** Felder aus einer Anfrage: gekuerzt; Wort und Bedeutung sind Pflicht. */
export function cleanFields(input) {
  const out = {}
  for (const [key, max] of Object.entries(FIELDS)) {
    const value = str(input?.[key])
    if (value.length > max) throw new HttpError(400, 'too_long', `${key} darf höchstens ${max} Zeichen haben.`)
    out[key] = value
  }
  if (!out.term) throw new HttpError(400, 'bad_request', 'Bitte gib das Wort an.')
  if (!out.meaning) throw new HttpError(400, 'bad_request', 'Bitte gib an, was das Wort bedeutet.')
  return out
}

async function loadAll(store) {
  const [rows] = await store.read([{ tab: TAB.title, range: dataRange(TAB) }])
  return proposalsFromRows(rows)
}

/** Datenzeilen (ohne Kopfzeile) -> Vorschlaege. */
export const proposalsFromRows = (rows) => rows.map((r, i) => ({ ...proposalFromRow(r), row: i + 2 })).filter((p) => p.id)

/**
 * Was ein Nutzer sieht: offene Vorschlaege aller (neueste zuerst), dazu die
 * eigenen entschiedenen. Zurueckgezogene sieht niemand mehr. Der Besitzer
 * entscheidet selbst und fuegt direkt hinzu - er sieht nur die offenen.
 */
export function proposalView(list, me) {
  const visible = list.filter((p) =>
    p.status === STATUS.open || (!me.owner && p.user === me.name && (p.status === STATUS.accepted || p.status === STATUS.rejected)))
  const rank = (p) => (p.status === STATUS.open ? 0 : 1)
  return visible
    .sort((a, b) => rank(a) - rank(b) || (b.decidedAt || b.at).localeCompare(a.decidedAt || a.at))
    .map(({ row, ...p }) => ({ ...p, mine: p.user === me.name }))
}

export async function loadProposals(store, me) {
  return proposalView(await loadAll(store), me)
}

async function find(store, id) {
  const p = (await loadAll(store)).find((x) => x.id === str(id))
  if (!p) throw new HttpError(404, 'not_found', 'Diesen Vorschlag gibt es nicht mehr.')
  if (p.status !== STATUS.open) throw new HttpError(409, 'decided', 'Über diesen Vorschlag ist schon entschieden.')
  return p
}

const save = (store, p) => store.write([{ tab: TAB.title, row: p.row, values: [proposalToRow(p)] }])

/** Haengt ein Wort an "Jugendwoerter" an; die ID ist die hoechste bisherige plus eins. */
async function addWord(store, f) {
  const [rows] = await store.read([{ tab: WORDS.title, range: dataRange(WORDS) }])
  const id = String(Math.max(0, ...rows.map((r) => Number(r[0]) || 0)) + 1)
  await store.append(WORDS.title, [[id, f.term, f.meaning, f.note, f.ex, f.exGloss, f.topic, '', f.flag, '']])
  return id
}

/**
 * Neuer Vorschlag. Vom Besitzer landet das Wort sofort im Woerterbuch (der
 * Vorschlag wird als angenommen vermerkt); sonst bekommt er eine Push-Nachricht.
 */
export async function createProposal(store, me, input, now = new Date(), send = sendToOwner) {
  const fields = cleanFields(input)
  const p = {
    id: `wv-${randomBytes(4).toString('hex')}`,
    at: stamp(now),
    user: me.name,
    ...fields,
    claude: Boolean(input.claude),
    status: STATUS.open,
    reason: '',
    decidedAt: '',
    wordId: '',
  }
  if (me.owner) {
    p.wordId = await addWord(store, fields)
    p.status = STATUS.accepted
    p.decidedAt = p.at
  }
  await store.append(TAB.title, [proposalToRow(p)])
  if (!me.owner) {
    await pushOwner(store, { title: `Neuer Wortvorschlag von ${me.name}`, body: `${fields.term} – ${fields.meaning}` }, send)
  }
  return p
}

/** Eigenen offenen Vorschlag zurueckziehen. */
export async function withdrawProposal(store, me, id) {
  const p = await find(store, id)
  if (p.user !== me.name) throw new HttpError(403, 'not_yours', 'Zurückziehen kann nur, wer vorgeschlagen hat.')
  await save(store, { ...p, status: STATUS.withdrawn })
}

function ownerOnly(me) {
  if (!me.owner) throw new HttpError(403, 'owner_only', 'Das kann nur der Besitzer der App.')
}

/** Annehmen (nur Besitzer); die Felder kommen aus seiner Bearbeitung. */
export async function acceptProposal(store, me, id, input, now = new Date()) {
  ownerOnly(me)
  const p = await find(store, id)
  const fields = cleanFields({ ...p, ...input })
  const wordId = await addWord(store, fields)
  await save(store, { ...p, ...fields, claude: p.claude || Boolean(input?.claude), status: STATUS.accepted, decidedAt: stamp(now), wordId })
  return wordId
}

/** Ablehnen (nur Besitzer), mit optionaler Begruendung. */
export async function rejectProposal(store, me, id, reason, now = new Date()) {
  ownerOnly(me)
  const p = await find(store, id)
  const text = str(reason)
  if (text.length > 300) throw new HttpError(400, 'too_long', 'Die Begründung darf höchstens 300 Zeichen haben.')
  await save(store, { ...p, status: STATUS.rejected, reason: text, decidedAt: stamp(now) })
}
