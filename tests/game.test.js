// Meeting-Spiel der App "Checkst du?" (api/_lib/game.js): eine Challenge im
// ganzen Team, einmal neu ziehen, gemeinsamer Wortpool, Tipps und Punkte.
import { describe, expect, it } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { TABS, ensureSchema } from '../api/_lib/schema.js'
import { slangFromRow } from '../api/_lib/rows.js'
import {
  POINTS, STATUS, addTip, chooseWord, closeChallenge, configureGame, drawWords, gameView, isRevealed, leaderboard, readGame,
  readMeetingFilter, redrawWords, releaseChallenge,
} from '../api/_lib/game.js'
import { DECKS } from '../src/lib/decks.js'
import { cleanMeetingFilter, meetingPool } from '../src/lib/meeting.js'

const rows = (store, title) => store.state.tabs.find((t) => t.title === title).rows
const players = ['Tom', 'Anna', 'Ben']
const at = (iso) => new Date(iso)
// Feste Zufallsfolge, damit die Ziehung in Tests gleich bleibt
const rng = () => 0.42

async function setup() {
  const store = createMockStore({ tabs: [] })
  await ensureSchema(store, 'jw')
  const words = rows(store, 'Jugendwoerter').slice(1)
  const idOf = (term) => String(words.find((w) => w[1] === term)[0])
  const termOf = (id) => String(words.find((w) => String(w[0]) === id)[1])
  /** Stand aus Sicht eines Spielers zu einem Zeitpunkt (Standard: Mittag des Tages). */
  const view = async (me, today = '2026-11-20', now = at(`${today}T12:00:00Z`)) =>
    gameView(await readGame(store, now), me, players, today, { filter: await readMeetingFilter(store) })
  /** Ziehen und das erste gezogene Wort festlegen; gibt dessen ID zurueck. */
  const play = async (me, time) => {
    await drawWords(store, me, players, at(time), rng)
    const wordId = (await view(me, time.slice(0, 10), at(time))).draw.options[0]
    await chooseWord(store, me, wordId, at(time))
    return wordId
  }
  return { store, idOf, termOf, view, play }
}

describe('Meeting-Spiel: eine Challenge im Team', () => {
  it('laesst im ganzen Team nur eine Challenge laufen', async () => {
    const { store, view } = await setup()
    await drawWords(store, 'Tom', players, at('2026-11-20T08:00:00Z'), rng)
    // Anna kann nicht ziehen, solange Tom dran ist - weder bei der Auswahl noch nach dem Festlegen.
    await expect(drawWords(store, 'Anna', players, at('2026-11-20T08:01:00Z'))).rejects.toMatchObject({ code: 'busy' })
    const anna = await view('Anna', '2026-11-20', at('2026-11-20T08:02:00Z'))
    expect(anna.canDraw).toBe(false)
    expect(anna.active).toEqual({ player: 'Tom', status: 'drawn', since: '2026-11-20', mine: false })
    // Die gezogenen Woerter sieht nur Tom.
    expect(anna.draw).toBe(null)
    const tom = await view('Tom', '2026-11-20', at('2026-11-20T08:02:00Z'))
    expect(tom.draw.options).toHaveLength(3)
    expect(tom.draw.redrawsLeft).toBe(1)

    // Nochmal ziehen aendert nichts an Toms Auswahl.
    await drawWords(store, 'Tom', players, at('2026-11-20T08:03:00Z'), () => 0.9)
    expect((await view('Tom', '2026-11-20', at('2026-11-20T08:03:00Z'))).draw.options).toEqual(tom.draw.options)

    await chooseWord(store, 'Tom', tom.draw.options[1], at('2026-11-20T08:05:00Z'))
    await expect(drawWords(store, 'Anna', players, at('2026-11-20T09:00:00Z'))).rejects.toMatchObject({ code: 'busy' })
    const waiting = await view('Anna', '2026-11-20', at('2026-11-20T09:00:00Z'))
    expect(waiting.active).toMatchObject({ player: 'Tom', status: 'open' })
    expect(waiting.mine).toBe(null)

    // Nach dem Abhaken ist wieder jemand dran.
    await closeChallenge(store, 'Tom', STATUS.missed, at('2026-11-20T10:00:00Z'))
    expect((await view('Anna', '2026-11-20', at('2026-11-20T10:01:00Z'))).canDraw).toBe(true)
    await drawWords(store, 'Anna', players, at('2026-11-20T10:01:00Z'), rng)
  })

  it('nimmt bei gleichzeitigem Ziehen die spaetere Zeile zurueck', async () => {
    const { store, view } = await setup()
    // Simuliert: Annas Zeile landet im Sheet, waehrend Tom gerade zieht.
    const append = store.append.bind(store)
    let raced = false
    store.append = async (tab, newRows) => {
      if (!raced && tab === TABS.challenges.title && newRows[0][1] === 'Tom') {
        raced = true
        await append(tab, [['frueher', 'Anna', '', '', STATUS.drawn, '2026-11-20T07:59:00.000Z', '', '1,2,3', 0]])
      }
      return append(tab, newRows)
    }
    await expect(drawWords(store, 'Tom', players, at('2026-11-20T08:00:00Z'), rng)).rejects.toMatchObject({ code: 'busy' })
    const tom = await view('Tom', '2026-11-20', at('2026-11-20T08:01:00Z'))
    expect(tom.active).toMatchObject({ player: 'Anna' })
    // Die zurueckgenommene Zeile zaehlt nicht als Ziehen.
    expect(tom.passed).toBe(false)
  })

  it('laesst den Besitzer eine haengende Challenge beenden', async () => {
    const { store, view, play } = await setup()
    await play('Ben', '2026-11-20T08:00:00Z')
    await releaseChallenge(store, at('2026-11-20T09:00:00Z'))
    const after = await view('Tom')
    expect(after.active).toBe(null)
    expect(after.feed[0]).toMatchObject({ player: 'Ben', said: false })
    await expect(releaseChallenge(store, at('2026-11-20T09:01:00Z'))).rejects.toMatchObject({ code: 'no_challenge' })
  })

  it('liest aeltere Challenges-Zeilen ohne die neuen Spalten', async () => {
    const { store, idOf, view } = await setup()
    // Zwei offene Challenges aus der Zeit vor der Teamregel
    rows(store, 'Challenges').push(
      ['a1', 'Tom', idOf('lost'), 'lost', STATUS.open, '2026-11-20T08:00:00.000Z', ''],
      ['a2', 'Anna', idOf('Aura'), 'Aura', STATUS.open, '2026-11-20T08:05:00.000Z', ''],
    )
    const anna = await view('Anna', '2026-11-20', at('2026-11-20T09:00:00Z'))
    expect(anna.mine).toMatchObject({ word: 'Aura' })
    expect(anna.canDraw).toBe(false)
    // Jede:r kann die eigene alte Challenge abhaken; danach ist der Weg frei.
    await closeChallenge(store, 'Anna', STATUS.said, at('2026-11-20T09:00:00Z'))
    await closeChallenge(store, 'Tom', STATUS.missed, at('2026-11-20T09:01:00Z'))
    expect((await view('Ben', '2026-11-20', at('2026-11-20T09:02:00Z'))).canDraw).toBe(true)
    await drawWords(store, 'Ben', players, at('2026-11-20T09:02:00Z'), rng)
    // Die Kopfzeile kennt danach auch die neuen Spalten.
    expect(rows(store, 'Challenges')[0]).toEqual(TABS.challenges.header)
  })
})


describe('Meeting-Spiel: Ziehen', () => {
  it('erlaubt genau einmal neu ziehen und nur Woerter aus der Auswahl', async () => {
    const { store, view } = await setup()
    await drawWords(store, 'Tom', players, at('2026-11-20T08:00:00Z'), rng)
    const first = (await view('Tom', '2026-11-20', at('2026-11-20T08:00:00Z'))).draw.options
    await expect(chooseWord(store, 'Tom', '99999', at('2026-11-20T08:01:00Z'))).rejects.toMatchObject({ status: 400 })

    await redrawWords(store, 'Tom', players, at('2026-11-20T08:02:00Z'), rng)
    const second = (await view('Tom', '2026-11-20', at('2026-11-20T08:02:00Z'))).draw
    expect(second.redrawsLeft).toBe(0)
    // Neu gezogen werden andere Woerter.
    expect(second.options.some((id) => first.includes(id))).toBe(false)
    await expect(redrawWords(store, 'Tom', players, at('2026-11-20T08:03:00Z'), rng)).rejects.toMatchObject({ code: 'no_redraw' })
    // Woerter aus der ersten Ziehung sind weg.
    await expect(chooseWord(store, 'Tom', first[0], at('2026-11-20T08:04:00Z'))).rejects.toMatchObject({ status: 400 })

    await chooseWord(store, 'Tom', second.options[2], at('2026-11-20T08:05:00Z'))
    expect((await view('Tom', '2026-11-20', at('2026-11-20T08:05:00Z'))).mine).toMatchObject({ wordId: second.options[2] })
    // Festgelegt ist festgelegt: weder neu ziehen noch zurueckgeben.
    await expect(redrawWords(store, 'Tom', players, at('2026-11-20T08:06:00Z'))).rejects.toMatchObject({ code: 'already_chosen' })
    await expect(closeChallenge(store, 'Tom', STATUS.cancelled, at('2026-11-20T08:06:00Z'))).rejects.toMatchObject({ code: 'no_challenge' })
  })

  it('laesst nach dem Zurueckgeben erst am naechsten Tag wieder ziehen', async () => {
    const { store, view } = await setup()
    await drawWords(store, 'Ben', players, at('2026-11-20T08:00:00Z'), rng)
    await closeChallenge(store, 'Ben', STATUS.cancelled, at('2026-11-20T08:01:00Z'))
    // Sonst liesse sich "einmal neu ziehen" durch Zurueckgeben umgehen.
    await expect(drawWords(store, 'Ben', players, at('2026-11-20T08:02:00Z'))).rejects.toMatchObject({ code: 'passed' })
    expect(await view('Ben', '2026-11-20', at('2026-11-20T08:02:00Z'))).toMatchObject({ canDraw: false, passed: true })
    // Die anderen sind wieder dran, und am naechsten Tag auch Ben.
    expect((await view('Anna', '2026-11-20', at('2026-11-20T08:02:00Z'))).canDraw).toBe(true)
    await drawWords(store, 'Ben', players, at('2026-11-21T08:00:00Z'), rng)
    // Abgebrochene Auswahlen tauchen in keiner Bilanz und keinem Feed auf.
    const ben = await view('Ben', '2026-11-21', at('2026-11-21T08:01:00Z'))
    expect(ben.history).toEqual([])
    expect(ben.feed).toEqual([])
  })

  it('gibt liegengebliebene Auswahlen nach 30 Minuten frei', async () => {
    const { store, view } = await setup()
    await drawWords(store, 'Tom', players, at('2026-11-20T08:00:00Z'), rng)
    expect((await view('Anna', '2026-11-20', at('2026-11-20T08:29:00Z'))).canDraw).toBe(false)
    expect((await view('Anna', '2026-11-20', at('2026-11-20T08:31:00Z'))).canDraw).toBe(true)
    await expect(chooseWord(store, 'Tom', '1', at('2026-11-20T08:31:00Z'))).rejects.toMatchObject({ code: 'no_draw' })
    // Verfallen gilt wie Zurueckgeben: Tom ist fuer heute raus. Das Sheet wird aufgeraeumt.
    expect((await view('Tom', '2026-11-20', at('2026-11-20T08:32:00Z'))).passed).toBe(true)
    expect(rows(store, 'Challenges')[1][4]).toBe(STATUS.cancelled)
  })

  it('wertet eine Challenge ohne Abhaken nach drei Tagen als nicht geschafft', async () => {
    const { store, view, play } = await setup()
    const wordId = await play('Anna', '2026-11-20T09:00:00Z')
    expect((await view('Tom', '2026-11-23', at('2026-11-23T08:00:00Z'))).active).toMatchObject({ player: 'Anna' })
    const later = await view('Tom', '2026-11-23', at('2026-11-23T10:00:00Z'))
    expect(later.active).toBe(null)
    expect(later.feed[0]).toMatchObject({ player: 'Anna', said: false })
    await drawWords(store, 'Tom', players, at('2026-11-23T10:00:00Z'), rng)
    expect(rows(store, 'Challenges').find((r) => r[2] === wordId)[4]).toBe(STATUS.missed)
  })
})


describe('Meeting-Spiel: gemeinsamer Wortpool', () => {
  it('zieht fuer alle aus dem gemeinsamen Wortpool, nie derbe Woerter', async () => {
    const { store, termOf, view } = await setup()
    await configureGame(store, { selection: 'winner', topics: [] })
    const winners = Object.keys(DECKS.jw.winners)
    for (const [i, me] of players.entries()) {
      const day = `2026-11-2${i}`
      await drawWords(store, me, players, at(`${day}T08:00:00Z`), Math.random)
      const { draw, filter } = await view(me, day, at(`${day}T08:00:00Z`))
      expect(filter).toEqual({ selection: 'winner', topics: [] })
      expect(draw.options.every((id) => winners.includes(termOf(id)))).toBe(true)
      await closeChallenge(store, me, STATUS.cancelled, at(`${day}T08:01:00Z`))
    }
    const words = rows(store, 'Jugendwoerter').slice(1).map(slangFromRow)
    // Ein Filter ohne Woerter wird abgewiesen (Thema ohne Gewinner), der alte bleibt.
    const noWinner = [...new Set(words.map((w) => w.topic))].find((t) => !words.some((w) => w.topic === t && winners.includes(w.term)))
    await expect(configureGame(store, { selection: 'winner', topics: [noWinner] })).rejects.toMatchObject({ code: 'empty_pool' })
    expect((await readMeetingFilter(store)).selection).toBe('winner')
    // Unbekannte Werte fallen weg.
    await configureGame(store, { selection: 'quatsch', topics: 'auch quatsch' })
    expect(await readMeetingFilter(store)).toEqual({ selection: 'all', topics: [] })

    const crude = words.filter((w) => /derb|abwertend|sexuell/i.test(w.flag)).map((w) => w.id)
    expect(crude.length).toBeGreaterThan(0)
    expect(meetingPool(words, await readMeetingFilter(store), DECKS.jw).some((w) => crude.includes(w.id))).toBe(false)
  })

  it('zieht kein Wort, das noch auf Tipps wartet', async () => {
    const { store, view, play } = await setup()
    await configureGame(store, { selection: 'winner', topics: [] })
    const said = await play('Tom', '2026-11-20T08:00:00Z')
    await closeChallenge(store, 'Tom', STATUS.said, at('2026-11-20T10:00:00Z'))
    // Anna und Ben haben noch nicht getippt: das Wort bleibt aus dem Spiel.
    for (let i = 0; i < 8; i++) {
      await drawWords(store, 'Anna', players, at('2026-11-20T10:05:00Z'), Math.random)
      expect((await view('Anna', '2026-11-20', at('2026-11-20T10:05:00Z'))).draw.options).not.toContain(said)
      // Annas Auswahl wieder entfernen, damit sie erneut ziehen kann
      rows(store, 'Challenges').pop()
    }
  })

  it('bereinigt den Filter aus dem Sheet', () => {
    expect(cleanMeetingFilter(null)).toEqual({ selection: 'all', topics: [] })
    expect(cleanMeetingFilter({ selection: 'year', topics: [' Liebe ', 'Liebe', '', 3] })).toEqual({ selection: 'year', topics: ['Liebe', '3'] })
  })
})


describe('Meeting-Spiel: Tipps und Punkte', () => {
  it('haelt das Wort geheim, bis alle getippt haben, und verteilt dann die Punkte', async () => {
    const { store, idOf, termOf, view, play } = await setup()
    const wordId = await play('Tom', '2026-11-20T08:00:00Z')
    const word = termOf(wordId)
    const wrong = wordId === idOf('lost') ? idOf('Aura') : idOf('lost')

    // Tom sieht sein Wort, Anna nur, dass es eine Challenge gibt.
    expect((await view('Tom')).mine).toMatchObject({ word })
    const annaBefore = await view('Anna')
    expect(annaBefore.mine).toBe(null)
    expect(annaBefore.targets).toEqual([{ id: expect.any(String), player: 'Tom', since: '2026-11-20', myTip: null }])
    expect(JSON.stringify(annaBefore)).not.toContain(`"${word}"`)
    const id = annaBefore.targets[0].id

    // Ben tippt falsch, Anna richtig - aber spaeter als Ben.
    await addTip(store, 'Ben', players, id, wrong, at('2026-11-20T10:00:00Z'))
    // Feste Zeit: ohne sie gilt das heutige Datum, und die Challenge waere laengst aufgeloest.
    await expect(addTip(store, 'Ben', players, id, wordId, at('2026-11-20T10:01:00Z'))).rejects.toMatchObject({ code: 'already_tipped' })
    await expect(addTip(store, 'Tom', players, id, wordId, at('2026-11-20T10:01:00Z'))).rejects.toMatchObject({ status: 400 })

    // Tom hakt ab: seine Punkte zaehlen sofort, das Wort bleibt geheim, weil Anna noch tippen kann.
    await closeChallenge(store, 'Tom', STATUS.said, at('2026-11-20T10:05:00Z'))
    const mid = await view('Anna')
    expect(mid.targets).toHaveLength(1)
    expect(mid.feed).toEqual([])
    expect(mid.board.find((p) => p.name === 'Tom')).toMatchObject({ month: POINTS.placed, placed: 1 })
    expect((await view('Tom')).waiting).toEqual([{ id, word }])

    await addTip(store, 'Anna', players, id, wordId, at('2026-11-20T10:10:00Z'))
    const done = await view('Anna')
    expect(done.targets).toEqual([])
    expect(done.feed[0]).toMatchObject({ id, player: 'Tom', word, said: true, spotter: 'Anna' })
    expect(done.board.map((p) => [p.name, p.month, p.total])).toEqual([['Tom', 3, 3], ['Anna', 1, 1], ['Ben', 0, 0]])
    await expect(addTip(store, 'Anna', players, id, wordId)).rejects.toMatchObject({ code: 'revealed' })
    expect((await view('Tom')).history).toEqual([{ id: wordId, term: word, date: '2026-11-20', done: true }])
  })

  it('loest spaetestens am naechsten Tag auf und zaehlt nichts fuer nicht geschaffte Woerter', async () => {
    const { store, view, play } = await setup()
    const wordId = await play('Anna', '2026-11-20T08:00:00Z')
    const id = (await view('Tom')).targets[0].id
    await addTip(store, 'Ben', players, id, wordId, at('2026-11-20T09:00:00Z'))
    await closeChallenge(store, 'Anna', STATUS.said, at('2026-11-20T09:30:00Z'))
    const game = await readGame(store, at('2026-11-20T12:00:00Z'))
    expect(isRevealed(game.challenges[0], game.tips, players, '2026-11-20')).toBe(false)
    expect(leaderboard(game, players, '2026-11-20').find((p) => p.name === 'Ben').total).toBe(0)
    const next = await view('Tom', '2026-11-21')
    expect(next.targets).toEqual([])
    expect(next.feed[0]).toMatchObject({ player: 'Anna', spotter: 'Ben' })
    expect(next.board.map((p) => [p.name, p.total])).toEqual([['Anna', 3], ['Ben', 1], ['Tom', 0]])
    expect((await view('Tom', '2026-12-01')).board.find((p) => p.name === 'Anna')).toMatchObject({ month: 0, total: 3 })

    // Nicht geschafft: sofort aufgeloest, kein Punkt - auch nicht fuer den richtigen Tipp.
    const benWord = await play('Ben', '2026-11-21T08:00:00Z')
    const benId = (await view('Tom', '2026-11-21')).targets[0].id
    await addTip(store, 'Tom', players, benId, benWord, at('2026-11-21T09:00:00Z'))
    await closeChallenge(store, 'Ben', STATUS.missed, at('2026-11-21T10:00:00Z'))
    const after = await view('Tom', '2026-11-21')
    expect(after.feed[0]).toMatchObject({ player: 'Ben', said: false, spotter: null })
    expect(after.board.find((p) => p.name === 'Tom').total).toBe(0)
  })
})

