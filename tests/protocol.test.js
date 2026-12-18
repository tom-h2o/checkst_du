// Rundenprotokoll fuer den Besitzer: Zeitstrahl ohne Woerter.
import { describe, expect, it } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { OWNER_CODE, ensureSchema } from '../api/_lib/schema.js'
import { addTip, chooseWord, drawWords, evaluate, loadGame, redrawWords, resolveChallenge, restartRound, roundProtocol } from '../api/_lib/game.js'

const at = (iso) => new Date(iso)
const rng = () => 0.42

async function setup() {
  const store = createMockStore({ tabs: [] })
  await ensureSchema(store)
  await store.write([{ tab: 'Nutzer', row: 2, values: [['Tom', OWNER_CODE], ['Anna', 'anna-code-1'], ['Ben', 'ben-code-22']] }])
  const protocol = async (time) => roundProtocol(evaluate(await loadGame(store), at(time)))
  return { store, protocol }
}

describe('Rundenprotokoll', () => {
  it('zeigt Ziehen, Neuziehen, Festlegen, Abhaken, Tipps und den Schluss - ohne Woerter', async () => {
    const { store, protocol } = await setup()
    await drawWords(store, 'Tom', at('2026-11-23T10:00:00+01:00'), rng)
    await redrawWords(store, 'Tom', at('2026-11-23T10:05:00+01:00'), rng)
    let p = await protocol('2026-11-23T10:06:00+01:00')
    const tomWord = (await loadGame(store)).challenges[0].options[0]
    await chooseWord(store, 'Tom', tomWord, at('2026-11-23T10:10:00+01:00'))
    await drawWords(store, 'Anna', at('2026-11-24T08:00:00+01:00'), rng)
    const annaWord = (await loadGame(store)).challenges.find((c) => c.player === 'Anna').options[0]
    await chooseWord(store, 'Anna', annaWord, at('2026-11-24T08:01:00+01:00'))
    await drawWords(store, 'Ben', at('2026-11-27T09:03:00+01:00'), rng)
    await resolveChallenge(store, 'Anna', true, at('2026-11-27T09:12:00+01:00'))
    await resolveChallenge(store, 'Tom', true, at('2026-11-27T09:20:00+01:00'))
    const game = await loadGame(store)
    const id = (player) => game.challenges.find((c) => c.player === player).id
    await addTip(store, 'Tom', id('Anna'), annaWord, at('2026-11-27T09:30:00+01:00'))
    await addTip(store, 'Anna', id('Tom'), annaWord, at('2026-11-27T09:31:00+01:00'))

    p = await protocol('2026-11-27T12:00:00+01:00')
    expect(p).toHaveLength(1)
    const round = p[0]
    expect(round).toMatchObject({ id: '2026-11-27', phase: 'closed', restarted: false })
    const line = (e) => [e.at.slice(11, 16), e.player ?? '', e.kind, e.target ?? '', e.correct ?? '', e.reason ?? '']
    expect(round.events.map(line)).toEqual([
      ['09:00', 'Tom', 'drawn', '', '', ''],
      ['09:05', 'Tom', 'redrawn', '', '', ''],
      ['09:10', 'Tom', 'chosen', '', '', ''],
      ['07:00', 'Anna', 'drawn', '', '', ''],
      ['07:01', 'Anna', 'chosen', '', '', ''],
      ['08:00', '', 'meeting', '', '', ''],
      ['08:03', 'Ben', 'drawn', '', '', ''],
      ['08:12', 'Anna', 'said', '', '', ''],
      ['08:12', 'Anna', 'first_said', '', '', ''],
      ['08:20', 'Tom', 'said', '', '', ''],
      ['08:30', 'Tom', 'tip', 'Anna', true, ''],
      ['08:31', 'Anna', 'tip', 'Tom', false, ''],
      ['09:42', 'Ben', 'lapsed', '', '', ''],
      ['09:42', '', 'closed', '', '', 'countdown'],
    ])
    // Keine Woerter im Protokoll
    expect(JSON.stringify(p)).not.toMatch(/"word"|wordId|options/)
  })

  it('zeigt verworfene Zuege einer neu gestarteten Runde', async () => {
    const { store, protocol } = await setup()
    await drawWords(store, 'Tom', at('2026-11-23T10:00:00+01:00'), rng)
    await restartRound(store, at('2026-11-23T11:00:00+01:00'))
    const [round] = await protocol('2026-11-23T12:00:00+01:00')
    expect(round.restarted).toBe(true)
    expect(round.events.filter((e) => e.player === 'Tom')).toEqual([expect.objectContaining({ kind: 'drawn', voided: true })])
  })
})
