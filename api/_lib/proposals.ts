// Wortvorschlaege: Mitspieler schlagen neue Jugendwoerter vor, der Besitzer
// nimmt sie an (dann stehen sie mit neuer ID in "words") oder lehnt
// sie mit Begruendung ab. Alle sehen die offenen Vorschlaege; entschiedene
// sieht nur, wer vorgeschlagen hat. Der Besitzer fuegt eigene Woerter direkt
// hinzu. Zurueckziehen und Entscheiden aendern nur den Status - der
// Vorschlag bleibt gespeichert.
import { randomBytes } from 'node:crypto'
import type { Proposal, ProposalFields, ProposalRow, SessionUser } from '../../src/lib/types.js'
import { HttpError, type Input } from './http.js'
import { stamp } from './rounds.js'
import { pushOwner } from './feedback.js'
import { sendToOwner, type SendToOwner } from './push.js'
import type { Store } from './store.js'

export const STATUS = { open: 'offen', accepted: 'angenommen', rejected: 'abgelehnt', withdrawn: 'zurückgezogen' } as const

// Feldname -> Hoechstlaenge
const FIELDS: Record<keyof ProposalFields, number> = { term: 80, meaning: 200, note: 600, ex: 300, exGloss: 300, topic: 60, flag: 40 }

const str = (v: unknown) => String(v ?? '').trim()

/** Felder aus einer Anfrage: gekuerzt; Wort und Bedeutung sind Pflicht. */
export function cleanFields(input: Input | null | undefined): ProposalFields {
  const out = {} as ProposalFields
  for (const [key, max] of Object.entries(FIELDS) as [keyof ProposalFields, number][]) {
    const value = str(input?.[key])
    if (value.length > max) throw new HttpError(400, 'too_long', `${key} darf höchstens ${max} Zeichen haben.`)
    out[key] = value
  }
  if (!out.term) throw new HttpError(400, 'bad_request', 'Bitte gib das Wort an.')
  if (!out.meaning) throw new HttpError(400, 'bad_request', 'Bitte gib an, was das Wort bedeutet.')
  return out
}

/**
 * Was ein Nutzer sieht: offene Vorschlaege aller (neueste zuerst), dazu die
 * eigenen entschiedenen. Zurueckgezogene sieht niemand mehr. Der Besitzer
 * entscheidet selbst und fuegt direkt hinzu - er sieht nur die offenen.
 */
export function proposalView(list: ProposalRow[], me: SessionUser): Proposal[] {
  const visible = list.filter((p) =>
    p.status === STATUS.open || (!me.owner && p.user === me.name && (p.status === STATUS.accepted || p.status === STATUS.rejected)))
  const rank = (p: ProposalRow) => (p.status === STATUS.open ? 0 : 1)
  return visible
    .sort((a, b) => rank(a) - rank(b) || (b.decidedAt || b.at).localeCompare(a.decidedAt || a.at))
    .map((p) => ({ ...p, mine: p.user === me.name }))
}

export async function loadProposals(store: Store, me: SessionUser) {
  return proposalView((await store.load('proposals')).proposals, me)
}

async function find(store: Store, id: unknown) {
  const [p] = (await store.load(['proposals', { id: str(id) }])).proposals
  if (!p) throw new HttpError(404, 'not_found', 'Diesen Vorschlag gibt es nicht mehr.')
  if (p.status !== STATUS.open) throw new HttpError(409, 'decided', 'Über diesen Vorschlag ist schon entschieden.')
  return p
}

/** Nimmt ein Wort ins Woerterbuch auf; die ID ist die hoechste bisherige plus eins. */
async function addWord(store: Store, f: ProposalFields) {
  const { words } = await store.load('words')
  const id = String(Math.max(0, ...words.map((w) => Number(w.id) || 0)) + 1)
  await store.save('words', [{ ...f, id }])
  return id
}

/**
 * Neuer Vorschlag. Vom Besitzer landet das Wort sofort im Woerterbuch (der
 * Vorschlag wird als angenommen vermerkt); sonst bekommt er eine Push-Nachricht.
 */
export async function createProposal(store: Store, me: SessionUser, input: Input, now = new Date(), send: SendToOwner = sendToOwner) {
  const fields = cleanFields(input)
  const p: ProposalRow = {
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
  await store.locked('words', async (tx) => {
    if (me.owner) Object.assign(p, { wordId: await addWord(tx, fields), status: STATUS.accepted, decidedAt: p.at })
    await tx.save('proposals', [p])
  })
  if (!me.owner) {
    await pushOwner(store, { title: `Neuer Wortvorschlag von ${me.name}`, body: `${fields.term} – ${fields.meaning}` }, send)
  }
  return p
}

/** Eigenen offenen Vorschlag zurueckziehen. */
export async function withdrawProposal(store: Store, me: SessionUser, id: unknown) {
  await store.locked('words', async (tx) => {
    const p = await find(tx, id)
    if (p.user !== me.name) throw new HttpError(403, 'not_yours', 'Zurückziehen kann nur, wer vorgeschlagen hat.')
    await tx.save('proposals', [{ ...p, status: STATUS.withdrawn }])
  })
}

function ownerOnly(me: SessionUser) {
  if (!me.owner) throw new HttpError(403, 'owner_only', 'Das kann nur der Besitzer der App.')
}

/** Annehmen (nur Besitzer); die Felder kommen aus seiner Bearbeitung. */
export async function acceptProposal(store: Store, me: SessionUser, id: unknown, input: Input, now = new Date()) {
  ownerOnly(me)
  return store.locked('words', async (tx) => {
    const p = await find(tx, id)
    const fields = cleanFields({ ...p, ...input })
    const wordId = await addWord(tx, fields)
    await tx.save('proposals', [{ ...p, ...fields, claude: p.claude || Boolean(input?.claude), status: STATUS.accepted, decidedAt: stamp(now), wordId }])
    return wordId
  })
}

/** Ablehnen (nur Besitzer), mit optionaler Begruendung. */
export async function rejectProposal(store: Store, me: SessionUser, id: unknown, reason: unknown, now = new Date()) {
  ownerOnly(me)
  const text = str(reason)
  if (text.length > 300) throw new HttpError(400, 'too_long', 'Die Begründung darf höchstens 300 Zeichen haben.')
  await store.locked('words', async (tx) => {
    const p = await find(tx, id)
    await tx.save('proposals', [{ ...p, status: STATUS.rejected, reason: text, decidedAt: stamp(now) }])
  })
}
