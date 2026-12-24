// Meeting-Spiel der App "Checkst du?" (api/_lib/game.ts): Wochenrunden,
// ein Wort je Person und Runde, Countdown nach dem ersten "Untergebracht",
// aenderbare Tipps, Punkte erst mit der Aufloesung.
//
// Die Woche im Test (Europe/Berlin, UTC+1): Die Runde "2026-11-27" beginnt am
// Freitag, 20.11., 16 Uhr; das Meeting ist am Freitag, 27.11., 9 Uhr; Schluss
// ist spaetestens am 27.11. um 16 Uhr.
import { beforeAll, describe, expect, it } from 'vitest'
import { DB_START_MS, all, freshStore } from './db.js'
import { playMove } from '../api/game.js'
import { dayOf, roundAt, roundWindow, stamp } from '../api/_lib/rounds.js'
import {
  POINTS, addTip, chooseWord, closeRound, deleteRound, restartRound, configureGame, drawWords, endTrial, evaluate, gameView, housekeeping, loadGame, passDraw, redrawWords, resolveChallenge, roundProtocol, startTrial,
} from '../api/_lib/game.js'
import { DECKS } from '../src/lib/decks.js'
import { cleanMeetingFilter, cleanMeetingTime, meetingPool } from '../src/lib/meeting.js'

beforeAll(() => freshStore(), DB_START_MS)

const at = (iso: string) => new Date(iso)
// Feste Zufallsfolge, damit die Ziehung in Tests gleich bleibt
const rng = () => 0.42

const MONDAY = '2026-11-23T10:00:00+01:00'
const BEFORE_MEETING = '2026-11-27T08:30:00+01:00'
const MEETING = '2026-11-27T09:00:00+01:00'

async function setup() {
  const store = await freshStore(['Tom', 'Anna', 'Ben', 'Cem'])
  const words = await all(store, 'words')
  const idOf = (term: string) => words.find((w) => w.term === term)!.id
  /** Stand aus Sicht eines Spielers zu einem Zeitpunkt. */
  const view = async (me: string, time: string) => gameView(evaluate(await loadGame(store), at(time)), me)
  /** Ziehen und das erste gezogene Wort festlegen; gibt dessen ID zurueck. */
  const play = async (me: string, time = MONDAY) => {
    await drawWords(store, me, at(time), rng)
    const wordId = (await view(me, time)).draw!.options[0]
    await chooseWord(store, me, wordId, at(time))
    return wordId
  }
  /** Tippt fuer `me` auf das Wort von `player`. */
  const tip = async (me: string, player: string, wordId: string, time: string) => {
    const target = (await view(me, time)).targets.find((t) => t.player === player)!
    await addTip(store, me, target.id, wordId, at(time))
  }
  return { store, idOf, view, play, tip }
}

describe('Wochenrunden', () => {
  it('rechnet die Runde von Freitag 16 Uhr bis Freitag 16 Uhr, auch ueber die Zeitumstellung', () => {
    const round = roundAt(at(MONDAY))
    expect(round.id).toBe('2026-11-27')
    expect(round.start.toISOString()).toBe('2026-11-20T15:00:00.000Z')
    expect(round.meetingAt.toISOString()).toBe('2026-11-27T08:00:00.000Z')
    expect(round.end.toISOString()).toBe('2026-11-27T15:00:00.000Z')
    // Punkt 16 Uhr beginnt die naechste Runde.
    expect(roundAt(at('2026-11-27T15:59:59+01:00')).id).toBe('2026-11-27')
    expect(roundAt(at('2026-11-27T16:00:00+01:00')).id).toBe('2026-12-04')
    // Ende der Sommerzeit am 25.10.2026: Die Runde beginnt bei UTC+2 und endet bei UTC+1.
    const autumn = roundAt(at('2026-10-26T12:00:00Z'))
    expect([autumn.start.toISOString(), autumn.end.toISOString()]).toEqual(['2026-10-23T14:00:00.000Z', '2026-10-30T15:00:00.000Z'])
    // Ein Meeting am Montag liegt in derselben Woche vor dem Schluss, eins am Freitagabend danach.
    expect(roundWindow('2026-11-27', { weekday: 1, hour: 14, minute: 30 }).meetingAt.toISOString()).toBe('2026-11-23T13:30:00.000Z')
    expect(roundWindow('2026-11-27', { weekday: 5, hour: 18, minute: 0 }).meetingAt.toISOString()).toBe('2026-11-20T17:00:00.000Z')
  })

  it('schreibt Zeitstempel in Ortszeit', () => {
    expect(stamp(at('2026-11-27T08:04:39.975Z'))).toBe('2026-11-27T09:04:39+01:00')
    expect(stamp(at('2026-07-03T08:04:39Z'))).toBe('2026-07-03T10:04:39+02:00')
    expect(dayOf('2026-11-27T23:30:00Z')).toBe('2026-11-28')
    expect(cleanMeetingTime({ weekday: 9, hour: '14', minute: 30 })).toEqual({ weekday: 5, hour: 14, minute: 30 })
  })
})

describe('Meeting-Spiel: Ziehen und Festlegen', () => {
  it('laesst jeden ein Wort je Runde haben, und jedes Wort nur einmal', async () => {
    const { store, view, play } = await setup()
    const toms = await play('Tom')
    const annas = await play('Anna')
    expect(annas).not.toBe(toms)
    await expect(drawWords(store, 'Tom', at(MONDAY), rng)).rejects.toMatchObject({ code: 'has_word' })

    const tom = await view('Tom', MONDAY)
    expect(tom.mine).toMatchObject({ wordId: toms, status: 'open' })
    expect(tom.canDraw).toBe(false)
    expect(tom.round).toMatchObject({ id: '2026-11-27', phase: 'pick', canSay: false, players: [{ name: 'Tom', ticked: false }, { name: 'Anna', ticked: false }] })
    // Die anderen sehen, dass jemand ein Wort hat - aber nicht, welches.
    const ben = await view('Ben', MONDAY)
    expect(ben.canDraw).toBe(true)
    expect(ben.targets.map((t) => t.player)).toEqual(['Tom', 'Anna'])
    expect(JSON.stringify(ben)).not.toContain(`"wordId":"${toms}"`)
    expect(ben.feed).toEqual([])
  })

  it('zieht nichts, was ein anderer gerade zur Auswahl hat', async () => {
    const { store, view } = await setup()
    await configureGame(store, { filter: { selection: 'winner' } })
    const seen = new Set()
    for (const player of ['Tom', 'Anna', 'Ben']) {
      await drawWords(store, player, at(MONDAY), rng)
      for (const id of (await view(player, MONDAY)).draw!.options) {
        expect(seen.has(id)).toBe(false)
        seen.add(id)
      }
    }
    expect(seen.size).toBe(9)
  })

  it('erlaubt genau einmal neu ziehen und nur Woerter aus der Auswahl', async () => {
    const { store, view, idOf } = await setup()
    await drawWords(store, 'Tom', at(MONDAY), rng)
    const first = (await view('Tom', MONDAY)).draw!
    expect(first.options).toHaveLength(3)
    expect(first.redrawsLeft).toBe(1)
    // Nochmal "ziehen" aendert nichts: Die Auswahl steht.
    await drawWords(store, 'Tom', at(MONDAY), rng)
    expect((await view('Tom', MONDAY)).draw!.options).toEqual(first.options)

    await redrawWords(store, 'Tom', at(MONDAY), rng)
    const second = (await view('Tom', MONDAY)).draw!
    expect(second.redrawsLeft).toBe(0)
    expect(second.options.some((id) => first.options.includes(id))).toBe(false)
    await expect(redrawWords(store, 'Tom', at(MONDAY), rng)).rejects.toMatchObject({ code: 'no_redraw' })

    const other = [idOf('cringe'), idOf('lost')].find((id) => !second.options.includes(id))!
    await expect(chooseWord(store, 'Tom', other, at(MONDAY))).rejects.toMatchObject({ code: 'bad_request' })
    await chooseWord(store, 'Tom', second.options[1], at(MONDAY))
    await expect(chooseWord(store, 'Tom', second.options[0], at(MONDAY))).rejects.toMatchObject({ code: 'already_chosen' })
  })

  it('haelt die Auswahl reserviert, auch ueber Tage, bis jemand untergebracht hat', async () => {
    const { store, view } = await setup()
    await drawWords(store, 'Tom', at(MONDAY), rng)
    const options = (await view('Tom', MONDAY)).draw!.options
    // App geschlossen, zwei Tage spaeter: dieselbe Auswahl, noch waehlbar.
    const later = await view('Tom', '2026-11-25T18:00:00+01:00')
    expect(later.draw!.options).toEqual(options)
    expect(later).not.toHaveProperty('passed')
    await chooseWord(store, 'Tom', options[2], at('2026-11-26T08:59:00+01:00'))
    expect((await view('Tom', '2026-11-26T09:00:00+01:00')).mine!.wordId).toBe(options[2])
  })

  it('gibt nach dem Zurueckgeben dieselbe Auswahl zurueck - neu ziehen bleibt einmalig', async () => {
    const { store, view } = await setup()
    await drawWords(store, 'Tom', at(MONDAY), rng)
    await redrawWords(store, 'Tom', at(MONDAY), rng)
    const second = (await view('Tom', MONDAY)).draw!.options
    // Aeltere App-Versionen konnten zurueckgeben; wer wieder zieht, bekommt dieselben Woerter.
    await passDraw(store, 'Tom', at(MONDAY))
    expect(await view('Tom', MONDAY)).toMatchObject({ draw: null, canDraw: true })
    await drawWords(store, 'Tom', at('2026-11-23T10:05:00+01:00'), rng)
    const back = (await view('Tom', '2026-11-23T10:05:00+01:00')).draw!
    expect(back).toMatchObject({ options: second, redrawsLeft: 0 })

    // Hat sich inzwischen jemand eins der Woerter geholt, kommt dafuer ein anderes.
    await passDraw(store, 'Tom', at('2026-11-23T10:06:00+01:00'))
    await drawWords(store, 'Anna', at('2026-11-23T10:07:00+01:00'), rng)
    const annaOptions = (await view('Anna', '2026-11-23T10:07:00+01:00')).draw!.options
    expect(annaOptions.some((id) => second.includes(id))).toBe(false)
    await drawWords(store, 'Tom', at('2026-11-23T10:08:00+01:00'), rng)
    const again = (await view('Tom', '2026-11-23T10:08:00+01:00')).draw!.options
    expect(again).toEqual(second)
  })

  it('zieht nur aus dem gemeinsamen Wortpool, nie derbe Woerter', async () => {
    const { store, view } = await setup()
    const vocab = await all(store, 'words')
    await configureGame(store, { filter: { selection: 'winner', topics: ['gibt es nicht'] } })
    const filter = (await view('Tom', MONDAY)).filter
    expect(filter).toEqual({ selection: 'winner', topics: ['gibt es nicht'] })
    const pool = new Set(meetingPool(vocab, filter, DECKS.jw).map((w) => w.id))
    await drawWords(store, 'Anna', at(MONDAY), rng)
    for (const id of (await view('Anna', MONDAY)).draw!.options) expect(pool.has(id)).toBe(true)
    expect(cleanMeetingFilter({ selection: 'kaputt', topics: 'x' })).toEqual({ selection: 'all', topics: [] })
    await expect(configureGame(store, { filter: { topics: ['Anrede'], selection: 'winner' } })).rejects.toMatchObject({ code: 'empty_pool' })
  })
})

describe('Meeting-Spiel: Abhaken und Countdown', () => {
  it('erlaubt "Untergebracht" erst ab Meeting-Beginn', async () => {
    const { store, view, play } = await setup()
    await play('Tom')
    await expect(resolveChallenge(store, 'Tom', true, at(BEFORE_MEETING))).rejects.toMatchObject({ code: 'too_early' })
    expect((await view('Tom', MEETING)).round.canSay).toBe(true)
    await resolveChallenge(store, 'Tom', true, at(MEETING))
    await expect(resolveChallenge(store, 'Tom', false, at(MEETING))).rejects.toMatchObject({ code: 'already_resolved' })
    // Den Termin legt der Besitzer fest.
    await configureGame(store, { meeting: { weekday: 4, hour: 14, minute: 0 } })
    expect((await view('Anna', MONDAY)).meeting).toEqual({ weekday: 4, hour: 14, minute: 0 })
  })

  it('sperrt mit dem ersten "Untergebracht" das Ziehen und startet 90 Minuten Countdown', async () => {
    const { store, view, play } = await setup()
    await play('Tom')
    await play('Anna')
    // "Nicht geschafft" vor dem Meeting startet nichts.
    await resolveChallenge(store, 'Anna', false, at(BEFORE_MEETING))
    expect((await view('Ben', BEFORE_MEETING)).round).toMatchObject({ phase: 'pick', tipUntil: null })
    // Ben hat gerade eine Auswahl offen, als Tom abhakt: Neu ziehen ist gesperrt, festlegen geht noch.
    await drawWords(store, 'Ben', at(BEFORE_MEETING), rng)
    await resolveChallenge(store, 'Tom', true, at('2026-11-27T09:20:00+01:00'))

    const ben = await view('Ben', '2026-11-27T09:21:00+01:00')
    expect(ben.round).toMatchObject({ phase: 'countdown', tipUntil: '2026-11-27T09:50:00.000Z', firstSaid: { name: 'Tom' } })
    expect(ben).toMatchObject({ draw: { locked: true }, canDraw: false })
    await expect(redrawWords(store, 'Ben', at('2026-11-27T09:21:00+01:00'), rng)).rejects.toMatchObject({ code: 'redraw_locked' })
    expect(ben.targets.map((t) => [t.player, t.ticked])).toEqual([['Tom', true], ['Anna', true]])
    await expect(drawWords(store, 'Cem', at('2026-11-27T09:21:00+01:00'), rng)).rejects.toMatchObject({ code: 'round_locked' })

    // Nach 90 Minuten ist Schluss - bis Freitag 16 Uhr laeuft dann nichts mehr.
    const after = await view('Ben', '2026-11-27T10:51:00+01:00')
    expect(after.round.phase).toBe('closed')
    expect(after.targets).toEqual([])
    expect(after.feed).toHaveLength(1)
    await expect(drawWords(store, 'Ben', at('2026-11-27T10:51:00+01:00'), rng)).rejects.toMatchObject({ code: 'round_closed' })
    // Die naechste Runde beginnt am Freitag um 16 Uhr.
    const next = await view('Ben', '2026-11-27T16:00:00+01:00')
    expect(next.round).toMatchObject({ id: '2026-12-04', phase: 'pick' })
    expect(next.canDraw).toBe(true)
  })

  it('laesst festlegen, wer vor dem ersten "Untergebracht" gezogen hat, und schliesst nicht vorher', async () => {
    const { store, view, play, tip } = await setup()
    const tomWord = await play('Tom')
    const annaWord = await play('Anna')
    // Ben zieht im Meeting, legt sich aber noch nicht fest.
    await drawWords(store, 'Ben', at('2026-11-27T09:03:00+01:00'), rng)
    await resolveChallenge(store, 'Anna', true, at('2026-11-27T09:12:00+01:00'))
    await resolveChallenge(store, 'Tom', true, at('2026-11-27T09:24:00+01:00'))
    await tip('Tom', 'Anna', annaWord, '2026-11-27T09:32:00+01:00')
    await tip('Anna', 'Tom', tomWord, '2026-11-27T09:39:00+01:00')
    // Tom und Anna sind fertig - die Runde wartet aber auf Ben.
    const ben = await view('Ben', '2026-11-27T09:40:00+01:00')
    expect(ben.round.phase).toBe('countdown')
    expect(ben.draw).toMatchObject({ locked: true })
    await chooseWord(store, 'Ben', ben.draw!.options[0], at('2026-11-27T09:41:00+01:00'))
    await resolveChallenge(store, 'Ben', true, at('2026-11-27T09:42:00+01:00'))
    const row = (await loadGame(store)).challenges.find((c) => c.player === 'Ben')
    expect(row).toMatchObject({ started: '2026-11-27T09:03:00+01:00', chosen: '2026-11-27T09:41:00+01:00', status: 'gesagt' })
    expect((await view('Ben', '2026-11-27T09:43:00+01:00')).round.players.map((p) => p.name)).toContain('Ben')
  })

  it('laesst eine offene Auswahl erst zum Schluss der Runde verfallen', async () => {
    const { store, view, play } = await setup()
    await play('Tom')
    await drawWords(store, 'Ben', at(BEFORE_MEETING), rng)
    await resolveChallenge(store, 'Tom', true, at('2026-11-27T09:20:00+01:00'))
    expect((await view('Ben', '2026-11-27T10:49:00+01:00')).draw).not.toBeNull()
    const closed = evaluate(await loadGame(store), at('2026-11-27T10:51:00+01:00'))
    expect(closed.challenges.find((c) => c.player === 'Ben')).toMatchObject({ status: 'abgebrochen', done: '2026-11-27T10:50:00+01:00' })
  })

  it('wertet zum Schluss alles, was nicht abgehakt ist, als nicht geschafft', async () => {
    const { store, view, play } = await setup()
    await play('Tom')
    const annas = await play('Anna')
    await resolveChallenge(store, 'Tom', true, at(MEETING))
    await expect(resolveChallenge(store, 'Anna', true, at('2026-11-27T10:31:00+01:00'))).rejects.toMatchObject({ code: 'no_challenge' })

    const ev = evaluate(await loadGame(store), at('2026-11-27T10:31:00+01:00'))
    await housekeeping(store, ev)
    const anna = (await all(store, 'challenges')).find((c) => c.player === 'Anna')
    expect(anna).toMatchObject({ wordId: annas, status: 'nicht geschafft', started: MONDAY, done: '2026-11-27T10:30:00+01:00' })
    expect((await view('Anna', '2026-11-27T10:31:00+01:00')).history).toEqual([expect.objectContaining({ id: annas, done: false })])
  })

  it('schliesst eine Runde ohne Abhaken zum Wochenschluss', async () => {
    const { view, play } = await setup()
    await play('Tom')
    expect((await view('Tom', '2026-11-27T15:59:00+01:00')).mine!.status).toBe('open')
    const next = await view('Tom', '2026-11-27T16:00:00+01:00')
    expect(next).toMatchObject({ mine: null, canDraw: true })
    expect(next.feed[0]).toMatchObject({ id: '2026-11-27', entries: [{ player: 'Tom', said: false }] })
    expect(next.board.every((p) => p.total === 0)).toBe(true)
  })
})

describe('Meeting-Spiel: Tipps und Punkte', () => {
  it('laesst ab dem Festlegen tippen und den Tipp bis zum Schluss aendern', async () => {
    const { store, idOf, view, play, tip } = await setup()
    const toms = await play('Tom')
    const wrong = idOf('cringe') === toms ? idOf('lost') : idOf('cringe')
    await tip('Anna', 'Tom', wrong, MONDAY)
    expect((await view('Anna', MONDAY)).targets[0].myTip!.wordId).toBe(wrong)
    await tip('Anna', 'Tom', toms, MEETING)
    expect((await view('Anna', MEETING)).targets[0].myTip!.wordId).toBe(toms)
    expect(await all(store, 'tips')).toHaveLength(1)
    const tom = (await view('Tom', MEETING))
    await expect(addTip(store, 'Tom', tom.mine!.id, toms, at(MEETING))).rejects.toMatchObject({ code: 'bad_request' })
    await expect(addTip(store, 'Anna', tom.mine!.id, 'gibt-es-nicht', at(MEETING))).rejects.toMatchObject({ code: 'bad_request' })

    // Punkte gibt es erst mit der Aufloesung.
    await resolveChallenge(store, 'Tom', true, at(MEETING))
    expect((await view('Anna', MEETING)).board.every((p) => p.total === 0)).toBe(true)
    const late = '2026-11-27T10:30:00+01:00'
    await expect(addTip(store, 'Ben', tom.mine!.id, toms, at(late))).rejects.toMatchObject({ code: 'revealed' })
    const board = (await view('Anna', late)).board
    expect(board.find((p) => p.name === 'Tom')).toMatchObject({ total: POINTS.placed, month: POINTS.placed, placed: 1 })
    expect(board.find((p) => p.name === 'Anna')).toMatchObject({ total: POINTS.spotted, spotted: 1 })
  })

  it('gibt jedem richtigen Tipp einen Punkt und nichts fuer nicht geschaffte Woerter', async () => {
    const { store, idOf, view, play, tip } = await setup()
    const toms = await play('Tom')
    const annas = await play('Anna')
    const wrong = [idOf('cringe'), idOf('lost'), idOf('sus')].find((id) => id !== toms && id !== annas)!
    // Auch wer kein Wort hat, darf tippen.
    await tip('Ben', 'Tom', toms, MONDAY)
    await tip('Cem', 'Tom', toms, MONDAY)
    await tip('Cem', 'Anna', annas, MONDAY)
    await tip('Anna', 'Tom', wrong, MONDAY)
    await resolveChallenge(store, 'Tom', true, at(MEETING))
    await resolveChallenge(store, 'Anna', false, at(MEETING))

    const closed = await view('Ben', '2026-11-27T10:30:00+01:00')
    const points = Object.fromEntries(closed.board.map((p) => [p.name, p.total]))
    expect(points).toEqual({ Tom: 3, Ben: 1, Cem: 1, Anna: 0 })
    expect(closed.feed[0].entries).toEqual([
      { player: 'Tom', word: expect.any(String), said: true, tips: [
        { player: 'Ben', word: expect.any(String), correct: true },
        { player: 'Cem', word: expect.any(String), correct: true },
        { player: 'Anna', word: expect.any(String), correct: false },
      ] },
      { player: 'Anna', word: expect.any(String), said: false, tips: [{ player: 'Cem', word: expect.any(String), correct: true }] },
    ])
    // Im Dezember zaehlen die Punkte nur noch in der Gesamtwertung.
    const december = (await view('Ben', '2026-12-01T10:00:00+01:00')).board.find((p) => p.name === 'Tom')
    expect(december).toMatchObject({ month: 0, total: 3 })
  })

  it('schliesst die Runde sofort, wenn alle Mitspieler abgehakt und getippt haben', async () => {
    const { store, view, play, tip } = await setup()
    const toms = await play('Tom')
    const annas = await play('Anna')
    // Alle tippen schon vor dem Meeting: Die Runde bleibt offen, solange nicht abgehakt ist.
    await tip('Tom', 'Anna', annas, MONDAY)
    await tip('Anna', 'Tom', toms, MONDAY)
    expect((await view('Tom', MONDAY)).round.phase).toBe('pick')

    await resolveChallenge(store, 'Tom', true, at(MEETING))
    expect((await view('Tom', MEETING)).round.phase).toBe('countdown')
    await resolveChallenge(store, 'Anna', true, at('2026-11-27T09:10:00+01:00'))
    const done = await view('Ben', '2026-11-27T09:10:00+01:00')
    expect(done.round.phase).toBe('closed')
    expect(Object.fromEntries(done.board.map((p) => [p.name, p.total]))).toMatchObject({ Tom: 4, Anna: 4 })
    await expect(addTip(store, 'Ben', 'x', toms, at('2026-11-27T09:11:00+01:00'))).rejects.toMatchObject({ code: 'revealed' })
  })

  it('warnt vor dem Tipp, der die Runde schliesst', async () => {
    const { store, view, play, tip } = await setup()
    const toms = await play('Tom')
    const annas = await play('Anna')
    await resolveChallenge(store, 'Tom', true, at(MEETING))
    await resolveChallenge(store, 'Anna', true, at(MEETING))
    expect((await view('Tom', MEETING)).targets[0].closing).toBe(false)
    await tip('Tom', 'Anna', annas, MEETING)
    // Jetzt fehlt nur noch Annas Tipp - und Ben, der kein Wort hat, haelt die Runde nicht auf.
    expect((await view('Anna', MEETING)).targets[0].closing).toBe(true)
    expect((await view('Ben', MEETING)).targets.every((t) => !t.closing)).toBe(true)
    await tip('Anna', 'Tom', toms, MEETING)
    expect((await view('Anna', MEETING)).round.phase).toBe('closed')
  })

  it('wartet bei nur einem Mitspieler den Countdown ab', async () => {
    const { store, view, play, tip } = await setup()
    const toms = await play('Tom')
    await resolveChallenge(store, 'Tom', true, at(MEETING))
    expect((await view('Anna', MEETING)).round.phase).toBe('countdown')
    await tip('Anna', 'Tom', toms, '2026-11-27T10:00:00+01:00')
    expect((await view('Anna', '2026-11-27T10:29:00+01:00')).round.phase).toBe('countdown')
    expect((await view('Anna', '2026-11-27T10:30:00+01:00')).board.find((p) => p.name === 'Anna')!.total).toBe(1)
  })
})

describe('Meeting-Spiel: Besitzer', () => {
  it('schliesst die laufende Runde vorzeitig', async () => {
    const { store, view, play, tip } = await setup()
    const toms = await play('Tom')
    await play('Anna')
    await tip('Ben', 'Tom', toms, MONDAY)
    await resolveChallenge(store, 'Tom', true, at(MEETING))
    // Das Meeting endet frueh: Der Besitzer schliesst, statt den Countdown abzuwarten.
    await closeRound(store, at('2026-11-27T09:15:00+01:00'))

    const after = await view('Anna', '2026-11-27T09:16:00+01:00')
    expect(after.round).toMatchObject({ id: '2026-11-27', phase: 'closed', trial: false })
    expect(after.feed[0].entries.map((e) => [e.player, e.said])).toEqual([['Tom', true], ['Anna', false]])
    expect(Object.fromEntries(after.board.map((p) => [p.name, p.total]))).toMatchObject({ Tom: 3, Ben: 1, Anna: 0 })
    await expect(closeRound(store, at('2026-11-27T09:17:00+01:00'))).rejects.toMatchObject({ code: 'round_closed' })
    // Die naechste Runde beginnt trotzdem erst zum Wochenschluss.
    expect((await view('Anna', '2026-11-27T16:00:00+01:00')).round).toMatchObject({ id: '2026-12-04', phase: 'pick' })
  })

  it('laesst eine Proberunde jederzeit spielen, ohne Punkte und ohne die Wochenrunde anzutasten', async () => {
    const { store, view, play, tip } = await setup()
    const real = await play('Tom') // echtes Wort der Woche
    const TUE = '2026-11-24T14:00:00+01:00'
    await expect(endTrial(store, at(TUE))).rejects.toMatchObject({ code: 'no_trial' })
    await startTrial(store, at(TUE))
    await expect(startTrial(store, at(TUE))).rejects.toMatchObject({ code: 'trial_running' })
    await expect(closeRound(store, at(TUE))).rejects.toMatchObject({ code: 'trial_running' })

    // In der Proberunde beginnen alle neu - auch Tom, der in der Woche schon ein Wort hat.
    const start = await view('Tom', TUE)
    expect(start.round).toMatchObject({ trial: true, phase: 'pick', canSay: true })
    expect(start).toMatchObject({ mine: null, canDraw: true })
    const toms = await play('Tom', TUE)
    const annas = await play('Anna', TUE)
    await tip('Ben', 'Tom', toms, TUE)
    await tip('Ben', 'Anna', toms, TUE)
    // "Untergebracht" geht sofort; es sperrt das Ziehen, startet aber keinen Countdown.
    await resolveChallenge(store, 'Tom', true, at(TUE))
    const running = await view('Ben', '2026-11-24T15:45:00+01:00')
    expect(running.round).toMatchObject({ trial: true, phase: 'countdown', tipUntil: null })
    await expect(drawWords(store, 'Ben', at(TUE), rng)).rejects.toMatchObject({ code: 'round_locked' })

    await endTrial(store, at('2026-11-24T15:50:00+01:00'))
    const after = await view('Tom', '2026-11-24T15:51:00+01:00')
    // Aufgeloest und als Proberunde gekennzeichnet, aber ohne Punkte und ohne Eintrag in der Bilanz.
    expect(after.feed[0]).toMatchObject({ trial: true, entries: [{ player: 'Tom', said: true }, { player: 'Anna', said: false }] })
    expect(after.board.every((p) => p.total === 0)).toBe(true)
    expect(after.history).toEqual([])
    // Die Wochenrunde ist wieder da, mit Toms echtem Wort.
    expect(after.round).toMatchObject({ id: '2026-11-27', trial: false, phase: 'pick' })
    expect(after.mine).toMatchObject({ wordId: real, status: 'open' })
    expect(annas).toBeTruthy()
  })

  it('beendet eine vergessene Proberunde nach zwei Stunden von selbst', async () => {
    const { store, view, play } = await setup()
    await startTrial(store, at(MONDAY))
    await play('Anna', MONDAY)
    expect((await view('Anna', '2026-11-23T11:59:00+01:00')).round.trial).toBe(true)
    const after = await view('Anna', '2026-11-23T12:00:00+01:00')
    expect(after.round).toMatchObject({ id: '2026-11-27', trial: false })
    expect(after.feed[0]).toMatchObject({ trial: true, entries: [{ player: 'Anna', said: false }] })
    // Danach laesst sich eine neue starten.
    await startTrial(store, at('2026-11-23T12:05:00+01:00'))
    expect((await view('Anna', '2026-11-23T12:06:00+01:00')).round).toMatchObject({ trial: true, phase: 'pick' })
  })

  it('startet eine geschlossene Runde neu und verwirft alles aus ihr', async () => {
    const { store, view, play, tip } = await setup()
    await expect(restartRound(store, at(MONDAY))).rejects.toMatchObject({ code: 'nothing_to_restart' })
    // Tom zieht und gibt zurueck, Anna hat ein Wort, Ben tippt - dann schliesst der Besitzer versehentlich.
    await drawWords(store, 'Tom', at(MONDAY), rng)
    await passDraw(store, 'Tom', at(MONDAY))
    const annas = await play('Anna')
    await tip('Ben', 'Anna', annas, MONDAY)
    await closeRound(store, at(MONDAY))
    await housekeeping(store, evaluate(await loadGame(store), at(MONDAY)))
    expect((await view('Tom', MONDAY)).round.phase).toBe('closed')

    await restartRound(store, at('2026-11-23T10:05:00+01:00'))
    const later = '2026-11-23T10:06:00+01:00'
    const tom = await view('Tom', later)
    expect(tom.round).toMatchObject({ id: '2026-11-27', phase: 'pick' })
    // Nach dem Neustart beginnt auch die Auswahl von vorn.
    expect(tom).toMatchObject({ canDraw: true, mine: null, feed: [], targets: [] })
    expect((await view('Anna', later)).mine).toBeNull()
    // Die Zuege bleiben gespeichert, aber als verworfen markiert.
    expect((await all(store, 'challenges')).map((c) => [c.round, c.voided])).toEqual([['2026-11-27', true], ['2026-11-27', true]])
    expect((await all(store, 'tips')).map((t) => t.voided)).toEqual([true])
    expect(JSON.parse((await all(store, 'settings')).find((r) => r.key === 'runden_geschlossen')!.value)).toEqual({})

    // Die neue Runde laeuft ganz normal.
    const toms = await play('Tom', later)
    await resolveChallenge(store, 'Tom', true, at(MEETING))
    const closed = await view('Anna', '2026-11-27T10:30:00+01:00')
    expect(closed.feed[0].entries).toEqual([{ player: 'Tom', word: expect.any(String), said: true, tips: [] }])
    expect(closed.board.find((p) => p.name === 'Tom')!.total).toBe(POINTS.placed)
    expect(toms).toBeTruthy()

    // Waehrend einer Proberunde geht es nicht.
    await startTrial(store, at('2026-11-27T11:00:00+01:00'))
    await expect(restartRound(store, at('2026-11-27T11:01:00+01:00'))).rejects.toMatchObject({ code: 'trial_running' })
  })

  it('loescht eine beendete Runde samt Tipps und Punkten, andere Runden bleiben', async () => {
    const { store, view, play, tip } = await setup()
    // Erste Woche: Anna bringt ihr Wort unter, Ben erkennt es.
    const annas = await play('Anna')
    await tip('Ben', 'Anna', annas, MONDAY)
    await expect(deleteRound(store, '2026-11-27', at(MONDAY))).rejects.toMatchObject({ code: 'round_open' })
    await resolveChallenge(store, 'Anna', true, at(MEETING))
    // Zweite Woche: Tom bringt seins unter.
    await play('Tom', '2026-11-30T10:00:00+01:00')
    await resolveChallenge(store, 'Tom', true, at('2026-12-04T09:00:00+01:00'))
    const later = '2026-12-07T10:00:00+01:00'
    const total = (v: Awaited<ReturnType<typeof view>>, name: string) => v.board.find((p) => p.name === name)!.total
    const before = await view('Anna', later)
    expect([total(before, 'Anna'), total(before, 'Ben'), total(before, 'Tom')]).toEqual([POINTS.placed, POINTS.spotted, POINTS.placed])

    await deleteRound(store, '2026-11-27', at(later))
    const after = await view('Anna', later)
    expect([total(after, 'Anna'), total(after, 'Ben'), total(after, 'Tom')]).toEqual([0, 0, POINTS.placed])
    expect(after.feed.map((r) => r.id)).toEqual(['2026-12-04'])
    expect(after.history).toEqual([])
    expect(roundProtocol(evaluate(await loadGame(store), at(later))).map((r) => r.id)).toEqual(['2026-12-04'])
    expect(await all(store, 'tips')).toEqual([])
    await expect(deleteRound(store, '2026-11-27', at(later))).rejects.toMatchObject({ code: 'not_found' })
    await expect(deleteRound(store, undefined, at(later))).rejects.toMatchObject({ code: 'not_found' })
  })

  it('laesst die laufende Woche nach dem Loeschen geschlossen und loescht auch Verworfenes', async () => {
    const { store, view, play, tip } = await setup()
    await play('Cem')
    await restartRound(store, at(MONDAY)) // Cems Zug ist verworfen
    const annas = await play('Anna')
    const bens = await play('Ben')
    await resolveChallenge(store, 'Anna', true, at(MEETING))
    await resolveChallenge(store, 'Ben', true, at(MEETING))
    await tip('Ben', 'Anna', annas, MEETING)
    await tip('Anna', 'Ben', bens, MEETING) // alle fertig: Die Runde schliesst von selbst
    const later = '2026-11-27T09:10:00+01:00'
    expect((await view('Tom', later)).round.phase).toBe('closed')

    await deleteRound(store, '2026-11-27', at(later))
    expect(await all(store, 'challenges')).toEqual([])
    expect(await view('Tom', later)).toMatchObject({ round: { phase: 'closed' }, canDraw: false, feed: [] })
    // Neu starten oeffnet sie wieder; die naechste Woche beginnt ganz normal.
    expect((await view('Tom', '2026-11-27T16:00:00+01:00')).canDraw).toBe(true)
    await restartRound(store, at(later))
    expect((await view('Tom', later)).canDraw).toBe(true)
  })

  it('holt eine geloeschte Proberunde nicht zurueck und laesst nur den Besitzer loeschen', async () => {
    const { store, view, play } = await setup()
    await startTrial(store, at(MONDAY))
    await play('Anna', MONDAY)
    await endTrial(store, at('2026-11-23T10:10:00+01:00'))
    const later = '2026-11-23T10:15:00+01:00'
    const id = (await view('Tom', later)).feed[0].id
    await expect(playMove(store, { name: 'Anna', owner: false }, { action: 'delete_round', id })).rejects.toMatchObject({ status: 403 })
    await deleteRound(store, id, at(later))
    expect(await view('Tom', later)).toMatchObject({ round: { trial: false, phase: 'pick' }, feed: [] })
  })
})
