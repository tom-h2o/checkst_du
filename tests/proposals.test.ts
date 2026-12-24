import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DB_START_MS, all, freshStore } from './db.js'
import { proposalAction } from '../api/proposals.js'
import { createProposal } from '../api/_lib/proposals.js'
import { JUGENDWOERTER } from '../api/_lib/jugendwoerter.js'
import { buildVocabQueue, distractors, makeCloze } from '../src/lib/session.js'
import { topicsOf } from '../src/lib/filters.js'
import { meetingPool, drawMeeting } from '../src/lib/meeting.js'
import { deckOf } from '../src/lib/decks.js'
import { searchWords } from '../src/lib/dictionary.js'
import type { SendToOwner } from '../api/_lib/push.js'
import type { Store } from '../api/_lib/store.js'
import type { SessionUser } from '../src/lib/types.js'

beforeAll(() => freshStore(), DB_START_MS)

const owner = { name: 'Tom', owner: true }
const anna = { name: 'Anna', owner: false }
const ben = { name: 'Ben', owner: false }

async function setup() {
  const store = await freshStore()
  return store
}

const propose = (store: Store, me: SessionUser, patch: Record<string, unknown> = {}) =>
  proposalAction(store, me, { action: 'create', term: 'Rizz', meaning: 'Ausstrahlung beim Flirten', ...patch })

describe('Wortvorschlaege', () => {
  it('speichert einen Vorschlag mit dem Namen aus der Anmeldung', async () => {
    const store = await setup()
    const { items, wordId } = await propose(store, anna, { user: 'Ben', claude: true, topic: 'Liebe & Beziehung' })
    expect(wordId).toBeNull()
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ user: 'Anna', mine: true, term: 'Rizz', status: 'offen', claude: true, topic: 'Liebe & Beziehung' })
    // Noch nicht im Woerterbuch
    expect(await all(store, 'words')).toHaveLength(JUGENDWOERTER.length)
  })

  it('verlangt Wort und Bedeutung und begrenzt die Laenge', async () => {
    const store = await setup()
    await expect(propose(store, anna, { term: ' ' })).rejects.toMatchObject({ status: 400 })
    await expect(propose(store, anna, { meaning: '' })).rejects.toMatchObject({ status: 400 })
    await expect(propose(store, anna, { note: 'x'.repeat(601) })).rejects.toMatchObject({ code: 'too_long' })
  })

  it('nimmt einen Vorschlag mit bearbeiteten Feldern an und haengt das Wort mit neuer ID an', async () => {
    const store = await setup()
    const id = (await propose(store, anna)).items[0].id
    await expect(proposalAction(store, anna, { action: 'accept', id })).rejects.toMatchObject({ code: 'owner_only' })
    const { items, wordId } = await proposalAction(store, owner, { action: 'accept', id, meaning: 'Charme, Ausstrahlung', ex: 'Er hat einfach Rizz.' })
    const maxId = Math.max(...JUGENDWOERTER.map((r) => Number(r[0])))
    expect(wordId).toBe(String(maxId + 1))
    expect((await all(store, 'words')).at(-1)).toMatchObject({ id: String(maxId + 1), term: 'Rizz', meaning: 'Charme, Ausstrahlung', note: '', ex: 'Er hat einfach Rizz.' })
    // Der Besitzer sieht entschiedene fremde Vorschlaege nicht mehr in der Liste ...
    expect(items).toEqual([])
    // ... die vorschlagende Person schon, mit Status.
    const forAnna = (await proposalAction(store, anna, { action: 'create', term: 'Slay', meaning: 'etwas super machen' })).items
    expect(forAnna.find((p) => p.term === 'Rizz')).toMatchObject({ status: 'angenommen', wordId: String(maxId + 1) })
    expect(forAnna[0].term).toBe('Slay') // offene zuerst
    // Zweimal entscheiden geht nicht.
    await expect(proposalAction(store, owner, { action: 'reject', id })).rejects.toMatchObject({ status: 409 })
  })

  it('lehnt mit Begruendung ab; nur die vorschlagende Person sieht das danach', async () => {
    const store = await setup()
    const id = (await propose(store, anna)).items[0].id
    expect((await proposalAction(store, ben, { action: 'withdraw', id: 'x' }).catch((e) => e)).status).toBe(404)
    await proposalAction(store, owner, { action: 'reject', id, reason: 'Gibt es schon als „Charisma“' })
    const forBen = (await propose(store, ben, { term: 'Aura' })).items
    expect(forBen.map((p) => p.term)).toEqual(['Aura'])
    const forAnna = (await proposalAction(store, anna, { action: 'withdraw', id: forBen[0].id }).catch((e) => e))
    expect(forAnna.status).toBe(403)
    const mine = (await proposalAction(store, anna, { action: 'create', term: 'Glow-up', meaning: 'Verwandlung' })).items
    expect(mine.find((p) => p.term === 'Rizz')).toMatchObject({ status: 'abgelehnt', reason: 'Gibt es schon als „Charisma“' })
  })

  it('laesst die vorschlagende Person zurueckziehen; der Vorschlag bleibt gespeichert', async () => {
    const store = await setup()
    const id = (await propose(store, anna)).items[0].id
    const { items } = await proposalAction(store, anna, { action: 'withdraw', id })
    expect(items).toEqual([])
    expect((await all(store, 'proposals'))[0].status).toBe('zurückgezogen')
  })

  it('fuegt Woerter des Besitzers direkt hinzu', async () => {
    const store = await setup()
    const { items, wordId } = await propose(store, owner, { term: 'Aura', meaning: 'Ausstrahlung' })
    expect(wordId).not.toBeNull()
    expect(items).toEqual([])
    expect((await all(store, 'words')).at(-1)!.term).toBe('Aura')
    expect((await all(store, 'proposals'))[0].status).toBe('angenommen')
  })

  it('schickt dem Besitzer bei fremden Vorschlaegen eine Push-Nachricht', async () => {
    const store = await setup()
    const send = vi.fn<SendToOwner>(async () => ({ sent: 1 }))
    await createProposal(store, anna, { term: 'Rizz', meaning: 'Ausstrahlung' }, new Date(), send)
    expect(send.mock.calls[0][2]).toEqual({ title: 'Neuer Wortvorschlag von Anna', body: 'Rizz – Ausstrahlung' })
    send.mockClear()
    await createProposal(store, owner, { term: 'Aura', meaning: 'Ausstrahlung' }, new Date(), send)
    expect(send).not.toHaveBeenCalled()
  })

  it('kommt mit einem Wort nur aus Wort und Bedeutung ueberall zurecht', async () => {
    const store = await setup()
    await propose(store, owner, { term: 'Glazing', meaning: 'jemanden übertrieben loben' })
    const vocab = await all(store, 'words')
    const word = vocab.at(-1)!
    expect(word).toMatchObject({ term: 'Glazing', topic: '', ex: '', note: '', similar: [] })
    expect(topicsOf(vocab)).not.toContain('')
    expect(searchWords(vocab, { query: 'glazing' }).map((w) => w.term)).toEqual(['Glazing'])
    expect(makeCloze(word.term, word.ex)).toBeNull()
    const deck = deckOf('jw')
    for (const recognize of [true, false]) {
      expect(distractors({ word, recognize }, vocab, Math.random, 'sameTopic')).toHaveLength(3)
    }
    const queue = buildVocabQueue({ vocab: [word], progress: {}, dirs: deck.dirs, today: '2026-12-18', newPerDay: 5, newToday: 0, sessionSize: 10 })
    expect(queue.items.some((item) => item.word.id === word.id)).toBe(true)
    const pool = meetingPool(vocab, { selection: 'all', topics: [] }, deck)
    expect(pool.some((w) => w.id === word.id)).toBe(true)
    expect(drawMeeting([word, ...pool.slice(0, 2)])).toHaveLength(3)
  })
})
