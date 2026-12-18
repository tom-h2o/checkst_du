import { describe, expect, it, vi } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { TABS, ensureSchema } from '../api/_lib/schema.js'
import { proposalAction } from '../api/proposals.js'
import { createProposal } from '../api/_lib/proposals.js'
import { JUGENDWOERTER } from '../api/_lib/jugendwoerter.js'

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
})
