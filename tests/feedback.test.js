import { describe, expect, it, vi } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { TABS, ensureSchema } from '../api/_lib/schema.js'
import { feedbackAction } from '../api/feedback.js'
import { notifyOwner } from '../api/_lib/feedback.js'
import { feedbackNews } from '../src/lib/store.js'

const owner = { name: 'Tom', owner: true }
const anna = { name: 'Anna', owner: false }
const ben = { name: 'Ben', owner: false }

const rows = (store) => store.state.tabs.find((t) => t.title === 'Feedback').rows

async function setup() {
  const store = createMockStore({ tabs: [] })
  await ensureSchema(store)
  return store
}

const create = (store, me, patch = {}) =>
  feedbackAction(store, me, { action: 'create', kind: 'bug', text: 'Knopf geht nicht', device: 'iPhone · Safari · als App installiert', version: '2026-12-18', ...patch })

describe('Feedback', () => {
  it('legt das Blatt an und speichert eine Meldung mit dem Namen aus der Anmeldung', async () => {
    const store = await setup()
    expect(rows(store)[0]).toEqual(TABS.feedback.header)
    const { items } = await create(store, anna, { user: 'Ben' })
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ user: 'Anna', mine: true, kind: 'bug', text: 'Knopf geht nicht', status: 'offen', votes: 0, canDelete: true })
    // Das Geraet ist Kontext fuer den Besitzer, nicht fuer alle.
    expect(items[0].device).toBeUndefined()
    expect(rows(store)[1][2]).toBe('Anna')
    expect(rows(store)[1][3]).toBe('Fehler')
  })

  it('zeigt allen alle Meldungen, das Geraet aber nur dem Besitzer', async () => {
    const store = await setup()
    await create(store, anna)
    const forBen = (await feedbackAction(store, ben, { action: 'vote', id: (await create(store, ben, { kind: 'idea', text: 'Mehr Wörter' })).items[0].id })).items
    expect(forBen.map((f) => f.user).sort()).toEqual(['Anna', 'Ben'])
    const { items } = await feedbackAction(store, owner, { action: 'reply', id: forBen.find((f) => f.user === 'Anna').id, text: '' })
    expect(items.find((f) => f.user === 'Anna').device).toBe('iPhone · Safari · als App installiert')
  })

  it('prueft Art, leeren Text und Laenge', async () => {
    const store = await setup()
    await expect(create(store, anna, { kind: 'lob' })).rejects.toMatchObject({ status: 400 })
    await expect(create(store, anna, { text: '   ' })).rejects.toMatchObject({ status: 400 })
    await expect(create(store, anna, { text: 'x'.repeat(2001) })).rejects.toMatchObject({ code: 'too_long' })
    await create(store, anna, { text: 'x'.repeat(2000) })
  })

  it('speichert Text, der wie eine Formel aussieht, unveraendert', async () => {
    const store = await setup()
    const { items } = await create(store, anna, { text: '=HYPERLINK("x")' })
    expect(items[0].text).toBe('=HYPERLINK("x")')
  })

  it('zaehlt "Ich auch", nimmt es zurueck und verbietet es bei der eigenen Meldung', async () => {
    const store = await setup()
    const id = (await create(store, anna)).items[0].id
    let items = (await feedbackAction(store, ben, { action: 'vote', id })).items
    expect(items[0]).toMatchObject({ votes: 1, voted: true })
    items = (await feedbackAction(store, owner, { action: 'vote', id })).items
    expect(items[0]).toMatchObject({ votes: 2, voted: true })
    expect(rows(store)[1][10]).toBe('Ben, Tom')
    items = (await feedbackAction(store, ben, { action: 'vote', id })).items
    expect(items[0]).toMatchObject({ votes: 1, voted: false })
    await expect(feedbackAction(store, anna, { action: 'vote', id })).rejects.toMatchObject({ code: 'own_feedback' })
  })

  it('laesst nur die meldende Person und den Besitzer loeschen; die Zeile bleibt als geloescht stehen', async () => {
    const store = await setup()
    const id = (await create(store, anna)).items[0].id
    await expect(feedbackAction(store, ben, { action: 'delete', id })).rejects.toMatchObject({ status: 403 })
    const { items } = await feedbackAction(store, anna, { action: 'delete', id })
    expect(items).toEqual([])
    expect(rows(store)[1][7]).toBe('gelöscht')
    await expect(feedbackAction(store, owner, { action: 'vote', id })).rejects.toMatchObject({ status: 404 })

    const other = (await create(store, ben)).items[0].id
    expect((await feedbackAction(store, owner, { action: 'delete', id: other })).items).toEqual([])
  })

  it('laesst nur den Besitzer abhaken und antworten und merkt sich die Aenderungszeit', async () => {
    const store = await setup()
    const id = (await create(store, anna)).items[0].id
    await expect(feedbackAction(store, anna, { action: 'done', id, done: true })).rejects.toMatchObject({ code: 'owner_only' })
    await expect(feedbackAction(store, ben, { action: 'reply', id, text: 'ok' })).rejects.toMatchObject({ code: 'owner_only' })

    let items = (await feedbackAction(store, owner, { action: 'done', id, done: true })).items
    expect(items[0].status).toBe('erledigt')
    expect(items[0].changedAt).not.toBe('')
    items = (await feedbackAction(store, owner, { action: 'reply', id, text: 'Ist ab Freitag drin' })).items
    expect(items[0]).toMatchObject({ reply: 'Ist ab Freitag drin' })
    expect(items[0].replyAt).not.toBe('')
    items = (await feedbackAction(store, owner, { action: 'reply', id, text: '' })).items
    expect(items[0]).toMatchObject({ reply: '', replyAt: '' })
    items = (await feedbackAction(store, owner, { action: 'done', id, done: false })).items
    expect(items[0].status).toBe('offen')
  })

  it('findet eine Meldung auch, wenn die Zeilen im Sheet umsortiert wurden', async () => {
    const store = await setup()
    const first = (await create(store, anna, { text: 'eins' })).items[0].id
    await create(store, ben, { text: 'zwei' })
    const tab = rows(store)
    ;[tab[1], tab[2]] = [tab[2], tab[1]]
    await feedbackAction(store, owner, { action: 'done', id: first, done: true })
    expect(rows(store).find((r) => r[0] === first)[7]).toBe('erledigt')
    expect(rows(store).find((r) => r[4] === 'zwei')[7]).toBe('offen')
  })

  it('sortiert offene vor erledigten, darin die neuesten zuerst', async () => {
    const store = await setup()
    const a = (await create(store, anna, { text: 'alt' })).items[0].id
    rows(store)[1][1] = '2026-12-01T10:00:00+01:00'
    const b = (await create(store, ben, { text: 'neu' })).items.find((f) => f.text === 'neu').id
    const c = (await create(store, ben, { text: 'erledigt' })).items.find((f) => f.text === 'erledigt').id
    const { items } = await feedbackAction(store, owner, { action: 'done', id: c, done: true })
    expect(items.map((f) => f.id)).toEqual([b, a, c])
  })

  it('schickt dem Besitzer eine Push-Nachricht und laesst das Melden nie daran scheitern', async () => {
    const store = await setup()
    const send = vi.fn(async () => ({ sent: 1 }))
    await notifyOwner(store, { user: 'Anna', kind: 'bug', text: 'Knopf geht nicht' }, send)
    expect(send.mock.calls[0][2]).toEqual({ title: 'Neues Feedback von Anna: Fehler', body: 'Knopf geht nicht' })

    const broken = vi.fn(async () => { throw new Error('kaputt') })
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(notifyOwner(store, { user: 'Anna', kind: 'idea', text: 'x' }, broken)).resolves.toBeUndefined()
    // Ein haengender Push haelt das Melden hoechstens bis zum Zeitlimit auf.
    const hanging = vi.fn(() => new Promise(() => {}))
    const started = Date.now()
    await notifyOwner(store, { user: 'Anna', kind: 'idea', text: 'x' }, hanging, 50)
    expect(Date.now() - started).toBeLessThan(1000)
    spy.mockRestore()
  })
})

describe('Hinweis auf Neues im Feedback', () => {
  const item = (patch) => ({ id: 'x', at: '2026-12-18T10:00:00+01:00', mine: false, changedAt: '', ...patch })

  it('zeigt dem Besitzer neue Meldungen der anderen, nicht die eigenen', () => {
    const feedback = [item({}), item({ mine: true }), item({ at: '2026-12-18T08:00:00+01:00' })]
    const seen = { Tom: '2026-12-18T08:30:00+01:00' }
    expect(feedbackNews({ feedback, feedbackSeen: seen, me: owner })).toEqual({ reports: 1, answers: 0 })
    expect(feedbackNews({ feedback, feedbackSeen: {}, me: owner })).toEqual({ reports: 2, answers: 0 })
  })

  it('zeigt der meldenden Person Aenderungen an ihren Meldungen seit dem letzten Blick', () => {
    const feedback = [
      item({ mine: true, changedAt: '2026-12-18T11:00:00+01:00' }),
      item({ mine: true }),
      item({ mine: false, changedAt: '2026-12-18T11:00:00+01:00' }),
    ]
    expect(feedbackNews({ feedback, feedbackSeen: { Anna: '2026-12-18T10:30:00+01:00' }, me: anna })).toEqual({ reports: 0, answers: 1 })
    expect(feedbackNews({ feedback, feedbackSeen: { Anna: '2026-12-18T11:30:00+01:00' }, me: anna })).toEqual({ reports: 0, answers: 0 })
    expect(feedbackNews({ feedback: null, feedbackSeen: {}, me: anna })).toEqual({ reports: 0, answers: 0 })
  })
})
