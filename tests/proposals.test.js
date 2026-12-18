import { describe, expect, it, vi } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { TABS, ensureSchema } from '../api/_lib/schema.js'
import { proposalAction } from '../api/proposals.js'
import { createProposal } from '../api/_lib/proposals.js'
import { JUGENDWOERTER } from '../api/_lib/jugendwoerter.js'
import { slangFromRow } from '../api/_lib/rows.js'
import { buildVocabQueue, distractors, makeCloze } from '../src/lib/session.js'
import { topicsOf } from '../src/lib/filters.js'
import { meetingPool, drawMeeting } from '../src/lib/meeting.js'
import { deckOf } from '../src/lib/decks.js'
import { searchWords } from '../src/lib/dictionary.js'

const owner = { name: 'Tom', owner: true }
const anna = { name: 'Anna', owner: false }
const ben = { name: 'Ben', owner: false }

const tab = (store, title) => store.state.tabs.find((t) => t.title === title).rows

async function setup() {
  const store = createMockStore({ tabs: [] })
  await ensureSchema(store)
  return store
}

const propose = (store, me, patch = {}) =>
  proposalAction(store, me, { action: 'create', term: 'Rizz', meaning: 'Ausstrahlung beim Flirten', ...patch })

describe('Wortvorschlaege', () => {
  it('legt das Blatt an und speichert einen Vorschlag mit dem Namen aus der Anmeldung', async () => {
    const store = await setup()
    expect(tab(store, 'Vorschlaege')[0]).toEqual(TABS.vorschlaege.header)
    const { items, wordId } = await propose(store, anna, { user: 'Ben', claude: true, topic: 'Liebe & Beziehung' })
    expect(wordId).toBeNull()
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ user: 'Anna', mine: true, term: 'Rizz', status: 'offen', claude: true, topic: 'Liebe & Beziehung' })
    // Noch nicht im Woerterbuch
    expect(tab(store, 'Jugendwoerter')).toHaveLength(JUGENDWOERTER.length + 1)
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
    const row = tab(store, 'Jugendwoerter').at(-1)
    expect(row.slice(0, 5)).toEqual([String(maxId + 1), 'Rizz', 'Charme, Ausstrahlung', '', 'Er hat einfach Rizz.'])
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

  it('laesst die vorschlagende Person zurueckziehen; die Zeile bleibt stehen', async () => {
    const store = await setup()
    const id = (await propose(store, anna)).items[0].id
    const { items } = await proposalAction(store, anna, { action: 'withdraw', id })
    expect(items).toEqual([])
    expect(tab(store, 'Vorschlaege')[1][11]).toBe('zurückgezogen')
  })

  it('fuegt Woerter des Besitzers direkt hinzu', async () => {
    const store = await setup()
    const { items, wordId } = await propose(store, owner, { term: 'Aura', meaning: 'Ausstrahlung' })
    expect(wordId).not.toBeNull()
    expect(items).toEqual([])
    expect(tab(store, 'Jugendwoerter').at(-1)[1]).toBe('Aura')
    expect(tab(store, 'Vorschlaege')[1][11]).toBe('angenommen')
  })

  it('schickt dem Besitzer bei fremden Vorschlaegen eine Push-Nachricht', async () => {
    const store = await setup()
    const send = vi.fn(async () => ({ sent: 1 }))
    await createProposal(store, anna, { term: 'Rizz', meaning: 'Ausstrahlung' }, new Date(), send)
    expect(send.mock.calls[0][2]).toEqual({ title: 'Neuer Wortvorschlag von Anna', body: 'Rizz – Ausstrahlung' })
    send.mockClear()
    await createProposal(store, owner, { term: 'Aura', meaning: 'Ausstrahlung' }, new Date(), send)
    expect(send).not.toHaveBeenCalled()
  })

  it('kommt mit einem Wort nur aus Wort und Bedeutung ueberall zurecht', async () => {
    const store = await setup()
    await propose(store, owner, { term: 'Glazing', meaning: 'jemanden übertrieben loben' })
    const vocab = tab(store, 'Jugendwoerter').slice(1).map(slangFromRow)
    const word = vocab.at(-1)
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
