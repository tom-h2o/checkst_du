// Push-Nachrichten: wer welche bekommt, Meldungen des Meeting-Spiels, und der
// App-Start mit einer einzigen Leseanfrage.
import { describe, expect, it, vi } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { OWNER_CODE, TABS, ensureSchema, withSchema } from '../api/_lib/schema.js'
import { announceRounds } from '../api/_lib/announce.js'
import { addTip, chooseWord, closeRound, drawWords, evaluate, gameView, loadGame, resolveChallenge, restartRound } from '../api/_lib/game.js'
import { cleanSubscription, readSettings, subscriptionKey, writeSettings } from '../api/_lib/push.js'
import { loadData } from '../api/data.js'
import { pushAction } from '../api/push.js'
import { revealOrder, roundScores } from '../src/lib/meeting.js'

const at = (iso) => new Date(iso)
const MONDAY = at('2026-11-23T10:00:00+01:00')
const MEETING = at('2026-11-27T09:10:00+01:00')
const tom = { name: 'Tom', owner: true }
const anna = { name: 'Anna', owner: false }
const ben = { name: 'Ben', owner: false }
const sub = (id) => ({ endpoint: `https://web.push.apple.com/${id}`, keys: { p256dh: 'p', auth: 'a' } })

async function setup() {
  const store = createMockStore({ tabs: [] })
  await ensureSchema(store)
  await store.write([{ tab: 'Nutzer', row: 2, values: [['Tom', OWNER_CODE], ['Anna', 'anna-code-1'], ['Ben', 'ben-code-22']] }])
  /** Fake-Versand: merkt sich je Nachricht die Empfaenger. */
  const sent = []
  const send = vi.fn(async (_, settings, message, wanted) => {
    const devices = [...settings].filter(([k, v]) => k.startsWith('push_abo_') && v.value).map(([, v]) => {
      const { user = '', owner = !user, game = true } = JSON.parse(v.value)
      return { user, owner, game }
    })
    sent.push({ title: message.title, body: message.body, to: devices.filter(wanted).map((d) => d.user || 'Besitzer') })
    return { sent: 1, failed: 0 }
  })
  const announce = async (now, me) => announceRounds(store, evaluate(await loadGame(store), now), me, { send, enabled: true })
  const play = async (me) => {
    await drawWords(store, me, MONDAY)
    const { draw } = gameView(evaluate(await loadGame(store), MONDAY), me)
    await chooseWord(store, me, draw.options[0], MONDAY)
    return draw.options[0]
  }
  return { store, sent, send, announce, play }
}

describe('Push-Abos', () => {
  it('nimmt nur Adressen echter Push-Dienste an', () => {
    expect(cleanSubscription(sub('x'))).toEqual(sub('x'))
    expect(cleanSubscription({ ...sub('x'), endpoint: 'https://fcm.googleapis.com/fcm/send/1' })).not.toBeNull()
    for (const endpoint of ['https://intern.example.com/x', 'http://web.push.apple.com/x', 'https://push.apple.com.example.com/x', 'https://web.push.apple.com:8443/x', 'kaputt', null]) {
      expect(cleanSubscription({ ...sub('x'), endpoint })).toBeNull()
    }
    expect(cleanSubscription({ endpoint: sub('x').endpoint })).toBeNull()
  })

  it('schaltet Spiel-Nachrichten je Geraet, die Lern-Erinnerung nur beim Besitzer', async () => {
    const { store } = await setup()
    expect(await pushAction(store, anna, { subscription: sub('anna'), game: true })).toMatchObject({ game: true })
    expect(await pushAction(store, anna, { device: sub('anna').endpoint })).toMatchObject({ game: true })
    expect(await pushAction(store, ben, { device: sub('anna').endpoint })).toMatchObject({ game: false })
    await expect(pushAction(store, anna, { enabled: true })).rejects.toMatchObject({ status: 403 })
    await expect(pushAction(store, anna, { hour: 8 })).rejects.toMatchObject({ status: 403 })
    // Fremde Geraete lassen sich nicht abmelden, das eigene schon.
    await pushAction(store, ben, { unsubscribe: sub('anna').endpoint })
    expect(await pushAction(store, anna, { device: sub('anna').endpoint })).toMatchObject({ game: true })
    expect(await pushAction(store, anna, { subscription: sub('anna'), game: false })).toMatchObject({ game: false })
    // Meldet sich jemand anderes auf dem Geraet an, uebernimmt er den Schalter nicht.
    await pushAction(store, anna, { subscription: sub('anna'), game: true })
    expect(await pushAction(store, tom, { subscription: sub('anna'), enabled: true })).toMatchObject({ game: false, enabled: true })
  })

  it('schickt die Testnachricht nur an eigene Geraete', async () => {
    const { store, send, sent } = await setup()
    for (const me of [tom, anna]) await pushAction(store, me, { subscription: sub(me.name), game: true })
    await pushAction(store, anna, { test: true }, send)
    await pushAction(store, tom, { test: true }, send)
    expect(sent.map((s) => s.to)).toEqual([['Anna'], ['Tom']])
  })
})

describe('Nachrichten zum Meeting-Spiel', () => {
  it('meldet das erste "Untergebracht" und die Aufloesung je einmal, ohne Woerter zu verraten', async () => {
    const { store, sent, announce, play } = await setup()
    for (const me of [tom, anna, ben]) await pushAction(store, me, { subscription: sub(me.name), game: true })
    await play('Anna')
    await play('Ben')
    await announce(MONDAY, 'Ben')
    expect(sent).toEqual([])

    await resolveChallenge(store, 'Anna', true, MEETING)
    await announce(MEETING, 'Anna')
    await announce(MEETING, 'Ben')
    expect(sent).toEqual([{ title: 'Anna hat ein Wort untergebracht', body: 'Welches war es? Tippen kannst du bis 10:40 Uhr.', to: ['Tom', 'Ben'] }])

    // Countdown abgelaufen: Wer gerade die App offen hat, loest die Meldung aus und bekommt selbst keine.
    const later = at('2026-11-27T10:41:00+01:00')
    await announce(later, 'Ben')
    await announce(later, null)
    expect(sent).toHaveLength(2)
    expect(sent[1]).toMatchObject({ title: 'Runde aufgelöst', to: ['Tom', 'Anna'] })
  })

  it('kennt alte Abos ohne Namen (Besitzer) und laesst Entfernte und Abgeschaltete aus', async () => {
    const { store, sent, announce, play } = await setup()
    await writeSettings(store, await readSettings(store), { [subscriptionKey('alt')]: JSON.stringify(sub('alt')) })
    await pushAction(store, anna, { subscription: sub('anna'), game: false })
    await pushAction(store, { name: 'Weg', owner: false }, { subscription: sub('weg'), game: true })
    await play('Ben')
    await resolveChallenge(store, 'Ben', true, MEETING)
    await announce(MEETING, 'Ben')
    expect(sent[0].to).toEqual(['Besitzer'])
  })

  it('meldet Altes nicht nach und eine neu gestartete Runde wieder', async () => {
    const { store, sent, announce, play } = await setup()
    await play('Anna')
    await closeRound(store, MONDAY)
    await announce(at('2026-11-23T17:00:00+01:00'), null)
    expect(sent).toHaveLength(0)
    await announce(MONDAY, null)
    await restartRound(store, MONDAY)
    await play('Anna')
    await closeRound(store, at('2026-11-23T11:00:00+01:00'))
    await announce(at('2026-11-23T11:00:00+01:00'), null)
    expect(sent.map((s) => s.title)).toEqual(['Runde aufgelöst', 'Runde aufgelöst'])
  })

  it('haengt einen Zug nie an einer Nachricht auf', async () => {
    const { store, play } = await setup()
    await play('Anna')
    await resolveChallenge(store, 'Anna', true, MEETING)
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const ev = evaluate(await loadGame(store), MEETING)
    expect(await announceRounds(store, ev, null, { enabled: true, limit: 30, send: () => new Promise(() => {}) })).toMatchObject({ announced: 0 })
    spy.mockRestore()
  })
})

describe('App-Start', () => {
  const counted = (store) => {
    const calls = { read: 0, tabs: 0 }
    const wrap = (key) => (...args) => (calls[key]++, store[key](...args))
    return { calls, store: { ...store, read: wrap('read'), tabs: wrap('tabs') } }
  }

  it('braucht bei aktuellem Sheet eine einzige Leseanfrage', async () => {
    const { store } = await setup()
    const c = counted(store)
    const data = await loadData(c.store, anna)
    expect(c.calls).toEqual({ read: 1, tabs: 0 })
    expect(data.vocab.length).toBeGreaterThan(100)
    expect(data.vocab[0].term).not.toBe('Wort')
    expect(data).toMatchObject({ me: anna, players: ['Tom', 'Anna', 'Ben'], feedback: [], proposals: [], game: { me: 'Anna' } })
  })

  it('legt ein leeres Sheet an und bringt ein altes auf den Stand', async () => {
    const empty = createMockStore({ tabs: [{ id: 0, title: 'Tabelle1', rows: [] }] })
    expect((await loadData(empty, tom)).vocab.length).toBeGreaterThan(100)

    const { store } = await setup()
    const words = store.state.tabs.find((t) => t.title === 'Jugendwoerter')
    words.rows[0] = words.rows[0].slice(0, 9)
    await loadData(store, tom)
    expect(words.rows[0]).toEqual(TABS.woerter.header)
  })

  it('prueft den Aufbau nicht auch noch, wenn Google wegen des Limits ablehnt', async () => {
    const c = counted((await setup()).store)
    await expect(withSchema(c.store, async () => { throw Object.assign(new Error('voll'), { status: 429 }) })).rejects.toThrow('voll')
    expect(c.calls).toEqual({ read: 0, tabs: 0 })
  })
})

describe('Aufloesung', () => {
  it('zaehlt die Punkte der Runde wie die Rangliste auf dem Server', async () => {
    const { store, play } = await setup()
    const word = await play('Anna')
    await play('Ben')
    const { targets } = gameView(evaluate(await loadGame(store), MEETING), 'Tom')
    for (const t of targets) await addTip(store, 'Tom', t.id, word, MEETING)
    await resolveChallenge(store, 'Anna', true, MEETING)
    await resolveChallenge(store, 'Ben', false, MEETING)
    const game = gameView(evaluate(await loadGame(store), at('2026-11-27T10:41:00+01:00')), 'Tom')
    const scores = roundScores(game.feed[0], game.points)
    expect(scores).toEqual([{ name: 'Anna', score: 3, rank: 1 }, { name: 'Tom', score: 1, rank: 2 }, { name: 'Ben', score: 0, rank: 3 }])
    for (const s of scores) expect(game.board.find((p) => p.name === s.name).total).toBe(s.score)
    expect(game.feed[0].closedAt).toBe('2026-11-27T09:40:00.000Z')
  })

  it('hebt sich das am wenigsten erkannte Wort bis zuletzt auf', () => {
    const e = (player, said, right) => ({ player, said, tips: Array.from({ length: right }, () => ({ correct: true })) })
    expect(revealOrder([e('unerkannt', true, 0), e('erkannt', true, 2), e('nicht', false, 0)]).map((x) => x.player)).toEqual(['nicht', 'erkannt', 'unerkannt'])
  })
})
