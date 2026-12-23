// Push-Nachrichten: wer welche bekommt, Meldungen des Meeting-Spiels, und der
// App-Start mit einer einzigen Abfrage.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { DB_START_MS, freshStore } from './db.js'
import { announceRounds } from '../api/_lib/announce.js'
import { addTip, chooseWord, closeRound, drawWords, evaluate, gameView, loadGame, resolveChallenge, restartRound } from '../api/_lib/game.js'
import { cleanSubscription, subscriptionKey, writeSettings, type SendPush } from '../api/_lib/push.js'
import { loadData } from '../api/data.js'
import { saveProgress } from '../api/progress.js'
import { pushAction } from '../api/push.js'
import { revealOrder, roundScores } from '../src/lib/meeting.js'
import type { FeedEntry } from '../src/lib/types.js'

beforeAll(() => freshStore(), DB_START_MS)

const at = (iso: string) => new Date(iso)
const MONDAY = at('2026-11-23T10:00:00+01:00')
const MEETING = at('2026-11-27T09:10:00+01:00')
const tom = { name: 'Tom', owner: true }
const anna = { name: 'Anna', owner: false }
const ben = { name: 'Ben', owner: false }
const sub = (id: string) => ({ endpoint: `https://web.push.apple.com/${id}`, keys: { p256dh: 'p', auth: 'a' } })

async function setup() {
  const store = await freshStore(['Tom', 'Anna', 'Ben'])
  /** Fake-Versand: merkt sich je Nachricht die Empfaenger. */
  const sent: { title: string; body: string; to: string[] }[] = []
  const send = vi.fn<SendPush>(async (_, settings, message, wanted) => {
    const devices = [...settings].filter(([k, v]) => k.startsWith('push_abo_') && v.value).map(([, v]) => {
      const { user = '', owner = !user, game = true } = JSON.parse(v.value)
      return { key: '', subscription: sub(''), user, owner, game }
    })
    sent.push({ title: message.title, body: message.body, to: devices.filter(wanted).map((d) => d.user || 'Besitzer') })
    return { sent: 1, failed: 0 }
  })
  const announce = async (now: Date, me: string | null = null) => announceRounds(store, evaluate(await loadGame(store), now), me, { send, enabled: true })
  const play = async (me: string) => {
    await drawWords(store, me, MONDAY)
    const { draw } = gameView(evaluate(await loadGame(store), MONDAY), me)
    await chooseWord(store, me, draw!.options[0], MONDAY)
    return draw!.options[0]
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
    await writeSettings(store, { [subscriptionKey('alt')]: JSON.stringify(sub('alt')) })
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
  it('braucht eine einzige Abfrage und liefert nur den eigenen Lernstand', async () => {
    const { store } = await setup()
    const card = (reps: number) => ({ id: '1', dir: 'W-B', reps, due: '2026-11-24', ts: '2026-11-23T09:00:00.123Z' })
    await saveProgress(store, { cards: [card(1)] }, tom)
    await saveProgress(store, { cards: [card(2)], days: [{ date: '2026-11-23', reviews: 3 }] }, anna)
    const query = vi.spyOn(globalThis.__checkstduDb!, 'query')
    const data = await loadData(store, anna)
    expect(query).toHaveBeenCalledTimes(1)
    query.mockRestore()
    expect(data.vocab.length).toBeGreaterThan(100)
    expect(data).toMatchObject({ me: anna, players: ['Tom', 'Anna', 'Ben'], feedback: [], proposals: [], game: { me: 'Anna' } })
    expect(data.progress).toEqual([expect.objectContaining({ ...card(2), ef: 2.5, last: '' })])
    expect(data.days).toEqual([{ date: '2026-11-23', reviews: 3, correct: 0, newCards: 0 }])
    // Zugangscodes verlassen den Server nie.
    expect(JSON.stringify(data)).not.toContain('-code-1')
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
    for (const s of scores) expect(game.board.find((p) => p.name === s.name)!.total).toBe(s.score)
    expect(game.feed[0].closedAt).toBe('2026-11-27T09:40:00.000Z')
  })

  it('hebt sich das am wenigsten erkannte Wort bis zuletzt auf', () => {
    const e = (player: string, said: boolean, right: number) => ({ player, said, tips: Array.from({ length: right }, () => ({ correct: true })) }) as FeedEntry
    expect(revealOrder([e('unerkannt', true, 0), e('erkannt', true, 2), e('nicht', false, 0)]).map((x) => x.player)).toEqual(['nicht', 'erkannt', 'unerkannt'])
  })
})
