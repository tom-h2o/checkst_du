// Meeting-Spiel der App "Checkst du?": Wer dran ist, zieht drei Woerter,
// legt sich auf eins fest und versucht, es im Meeting unauffaellig
// unterzubringen. Danach hakt er selbst ab, ob es geklappt hat; die Kollegen
// tippen, welches Wort es war.
//
// Im ganzen Team laeuft immer nur eine Challenge: Von "Woerter ziehen" bis
// zum Abhaken kann niemand sonst ziehen. Neu ziehen geht einmal (RULES in
// src/lib/meeting.js). Gezogen wird hier auf dem Server aus dem gemeinsamen
// Wortpool, den der Besitzer der App festlegt (Einstellung "meeting_filter").
//
// Punkte: Wort untergebracht = POINTS.placed fuer den Sprecher. Wer das Wort
// als Erster richtig tippt, bekommt POINTS.spotted. Nur das gezogene Wort zaehlt.
//
// Ein Tipp je Challenge und Person, er laesst sich nicht aendern. Aufgeloest
// wird, sobald alle Kollegen getippt haben, spaetestens am Tag nach dem
// Abhaken - bis dahin bleibt das Wort geheim.
import { HttpError } from './http.js'
import { localNow, readSettings, writeSettings } from './push.js'
import { TABS, dataRange } from './schema.js'
import { slangFromRow } from './rows.js'
import { DECKS } from '../../src/lib/decks.js'
import { RULES, cleanMeetingFilter, drawMeeting, meetingPool } from '../../src/lib/meeting.js'

export const POINTS = { placed: 3, spotted: 1 }
export const STATUS = {
  drawn: 'gezogen', // Woerter gezogen, noch keins gewaehlt
  open: 'offen', // Wort festgelegt, Meeting steht aus
  said: 'gesagt',
  missed: 'nicht geschafft',
  cancelled: 'abgebrochen',
}

const TZ = 'Europe/Berlin'
const FEED_SIZE = 20
const FILTER_KEY = 'meeting_filter'
const MINUTE = 60_000
const DAY = 86_400_000
const str = (v) => String(v ?? '').trim()

/** Kalendertag (Berlin) eines Zeitstempels. */
export const dayOf = (iso) => (iso ? localNow(TZ, new Date(iso)).date : '')
export const todayBerlin = (now = new Date()) => localNow(TZ, now).date

export const challengeFromRow = (r, i) => ({
  row: i + 2,
  id: str(r[0]),
  player: str(r[1]),
  wordId: str(r[2]),
  word: str(r[3]),
  status: str(r[4]),
  started: str(r[5]),
  done: str(r[6]),
  options: str(r[7]).split(',').map(str).filter(Boolean),
  redraws: Number(r[8]) || 0,
})
const challengeToRow = (c) => [c.id, c.player, c.wordId, c.word, c.status, c.started, c.done, c.options.join(','), c.redraws]

export const tipFromRow = (r) => ({
  challengeId: str(r[0]),
  player: str(r[1]),
  wordId: str(r[2]),
  word: str(r[3]),
  time: str(r[4]),
})

/** Laeuft die Challenge noch (gezogen oder festgelegt)? Dann kann niemand sonst ziehen. */
export const isActive = (c) => c.status === STATUS.drawn || c.status === STATUS.open
export const activeOf = (challenges) => challenges.find(isActive) ?? null

/**
 * Liegengebliebenes aufraeumen, damit niemand das Spiel blockiert: Eine
 * Auswahl ohne gewaehltes Wort verfaellt nach RULES.drawMinutes, eine
 * festgelegte Challenge ohne Abhaken gilt nach RULES.openDays als nicht geschafft.
 */
export function settle(c, now = new Date()) {
  if (!isActive(c)) return c
  const started = Date.parse(c.started)
  const limit = c.status === STATUS.drawn ? RULES.drawMinutes * MINUTE : RULES.openDays * DAY
  if (Number.isFinite(started) && started + limit > now.getTime()) return c
  const end = Number.isFinite(started) ? new Date(started + limit) : now
  return { ...c, status: c.status === STATUS.drawn ? STATUS.cancelled : STATUS.missed, done: end.toISOString(), expired: true }
}

/** Stand des Spiels; abgelaufene Challenges sind schon aufgeraeumt (expired: true). */
export async function readGame(store, now = new Date()) {
  const [challenges, tips] = await store.read([
    { tab: TABS.challenges.title, range: 'A2:I' },
    { tab: TABS.tipps.title, range: 'A2:E' },
  ])
  return {
    challenges: challenges.map(challengeFromRow).filter((c) => c.id && c.player).map((c) => settle(c, now)),
    tips: tips.map(tipFromRow).filter((t) => t.challengeId && t.player),
  }
}

/** Gemeinsamer Wortfilter des Spiels aus dem Blatt "Einstellungen". */
export async function readMeetingFilter(store) {
  const raw = (await readSettings(store)).get(FILTER_KEY)?.value
  try {
    return cleanMeetingFilter(raw ? JSON.parse(raw) : null)
  } catch {
    return cleanMeetingFilter(null)
  }
}

export async function saveMeetingFilter(store, filter) {
  await writeSettings(store, await readSettings(store), { [FILTER_KEY]: JSON.stringify(cleanMeetingFilter(filter)) })
}

async function readWords(store) {
  const [rows] = await store.read([{ tab: TABS.woerter.title, range: dataRange(TABS.woerter) }])
  return rows.map(slangFromRow).filter((w) => w.id && w.term)
}

/** Was das Team schon versucht hat - untergebrachte Woerter werden seltener gezogen. */
const teamHistory = (challenges) =>
  challenges.filter((c) => c.status === STATUS.said || c.status === STATUS.missed).map((c) => ({ id: c.wordId, done: c.status === STATUS.said }))

/** Schreibt aufgeraeumte Challenges ins Sheet, damit dort nichts ewig "offen" steht. */
async function persistSettled(store, challenges) {
  const updates = challenges
    .filter((c) => c.expired)
    .map((c) => ({ tab: TABS.challenges.title, row: c.row, values: [challengeToRow(c)] }))
  await store.write(updates)
}

/** Ist das Wort einer Challenge fuer alle sichtbar? */
export function isRevealed(challenge, tips, players, today) {
  if (challenge.status === STATUS.missed) return true
  if (challenge.status !== STATUS.said) return false
  if (dayOf(challenge.done) < today) return true
  const tipped = new Set(tips.filter((t) => t.challengeId === challenge.id).map((t) => t.player))
  return players.filter((p) => p !== challenge.player).every((p) => tipped.has(p))
}

/** Tipps der Kollegen zu einer Challenge, aelteste zuerst. */
const tipsFor = (challenge, tips) =>
  tips
    .filter((t) => t.challengeId === challenge.id && t.player !== challenge.player)
    .map((t, order) => ({ ...t, order, correct: t.wordId === challenge.wordId }))
    .sort((a, b) => a.time.localeCompare(b.time) || a.order - b.order)

/** Wer das Wort als Erster richtig getippt hat (oder null). */
export const spotterOf = (challenge, tips) => tipsFor(challenge, tips).find((t) => t.correct)?.player ?? null

/**
 * Rangliste: Punkte im laufenden Monat und insgesamt.
 * Der Punkt fuers Erkennen zaehlt erst mit der Aufloesung, sonst verriete die
 * Rangliste, ob ein Tipp stimmt.
 */
export function leaderboard({ challenges, tips }, players, today) {
  const month = today.slice(0, 7)
  const board = new Map(players.map((name) => [name, { name, month: 0, total: 0, placed: 0, spotted: 0 }]))
  const add = (name, points, kind, day) => {
    const entry = board.get(name)
    if (!entry) return // nicht mehr im Blatt "Nutzer"
    entry.total += points
    entry[kind]++
    if (day.startsWith(month)) entry.month += points
  }
  for (const c of challenges) {
    if (c.status !== STATUS.said) continue
    const day = dayOf(c.done)
    add(c.player, POINTS.placed, 'placed', day)
    const spotter = isRevealed(c, tips, players, today) ? spotterOf(c, tips) : null
    if (spotter) add(spotter, POINTS.spotted, 'spotted', day)
  }
  return [...board.values()].sort((a, b) => b.month - a.month || b.total - a.total || a.name.localeCompare(b.name, 'de'))
}

/**
 * Hat jemand heute schon gezogen und kein Wort genommen (zurueckgegeben oder
 * verfallen)? Dann ist er fuer heute raus - sonst liesse sich die Regel
 * "einmal neu ziehen" durch Zurueckgeben und Neuziehen umgehen.
 */
export const passedToday = (challenges, me, today) =>
  challenges.some((c) => c.player === me && c.status === STATUS.cancelled && !c.wordId && c.options.length > 0 && dayOf(c.started) === today)

/** Alles, was ein Nutzer vom Spiel sehen darf - nie das Wort einer laufenden Challenge anderer. */
export function gameView(state, me, players, today, { filter = cleanMeetingFilter(null) } = {}) {
  const { challenges, tips } = state
  // Gezogen, aber noch kein Wort: zaehlt weder fuer Tipps noch fuer die Bilanz.
  const live = challenges.filter((c) => c.status !== STATUS.cancelled && c.status !== STATUS.drawn)
  const mine = live.filter((c) => c.player === me)
  const open = mine.find((c) => c.status === STATUS.open)
  const active = activeOf(challenges)
  const myDraw = active?.player === me && active.status === STATUS.drawn ? active : null
  const passed = passedToday(challenges, me, today)

  const targets = live
    .filter((c) => c.player !== me && players.includes(c.player) && !isRevealed(c, tips, players, today))
    .map((c) => {
      const tip = tips.find((t) => t.challengeId === c.id && t.player === me)
      return { id: c.id, player: c.player, since: dayOf(c.started), myTip: tip ? { wordId: tip.wordId, word: tip.word } : null }
    })

  const feed = live
    .filter((c) => c.status !== STATUS.open && isRevealed(c, tips, players, today))
    .sort((a, b) => b.done.localeCompare(a.done))
    .slice(0, FEED_SIZE)
    .map((c) => ({
      id: c.id,
      player: c.player,
      word: c.word,
      said: c.status === STATUS.said,
      date: dayOf(c.done),
      spotter: c.status === STATUS.said ? spotterOf(c, tips) : null,
      tips: tipsFor(c, tips).map((t) => ({ player: t.player, word: t.word, correct: t.correct })),
    }))

  return {
    me,
    players,
    points: POINTS,
    rules: RULES,
    // Gemeinsamer Wortpool des Spiels (legt der Besitzer fest)
    filter,
    month: today.slice(0, 7),
    // Die eine laufende Challenge im Team - ohne Wort, das sehen nur die Spieler selbst.
    active: active ? { player: active.player, status: active.status === STATUS.drawn ? 'drawn' : 'open', since: dayOf(active.started), mine: active.player === me } : null,
    // Eigene gezogene Auswahl, solange noch kein Wort gewaehlt ist
    draw: myDraw
      ? {
          options: myDraw.options,
          redrawsLeft: Math.max(0, RULES.redraws - myDraw.redraws),
          expires: new Date(Date.parse(myDraw.started) + RULES.drawMinutes * MINUTE).toISOString(),
        }
      : null,
    canDraw: !active && !passed,
    // Heute schon gezogen und kein Wort genommen
    passed,
    mine: open ? { id: open.id, wordId: open.wordId, word: open.word, since: dayOf(open.started) } : null,
    // Eigene abgeschlossene Challenges: fuer die eigene Bilanz
    history: mine.filter((c) => c.status !== STATUS.open).map((c) => ({ id: c.wordId, term: c.word, date: dayOf(c.done), done: c.status === STATUS.said })),
    // Abgehakt, aber noch nicht aufgeloest: die Kollegen koennen noch tippen.
    waiting: mine.filter((c) => c.status === STATUS.said && !isRevealed(c, tips, players, today)).map((c) => ({ id: c.id, word: c.word })),
    targets,
    board: leaderboard(state, players, today),
    feed,
  }
}

const newId = (now) => `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`

const busyError = (active) =>
  new HttpError(409, 'busy', `Gerade läuft die Challenge von ${active.player}. Sobald sie abgehakt ist, kannst du ziehen.`)

/**
 * Woerter, die gezogen werden koennen: gemeinsamer Filter, nie derbe, und
 * keins, das gerade noch auf Tipps wartet (sonst waere es zweimal im Spiel).
 */
function drawPool(words, filter, { challenges, tips }, players, today) {
  const inPlay = new Set(challenges.filter((c) => c.status === STATUS.said && !isRevealed(c, tips, players, today)).map((c) => c.wordId))
  return meetingPool(words, filter, DECKS.jw).filter((w) => !inPlay.has(w.id))
}

/**
 * Drei Woerter ziehen. Im ganzen Team darf nur eine Challenge laufen; wer
 * zieht, ist dran. Untergebrachte Woerter (des ganzen Teams) kommen seltener.
 */
export async function drawWords(store, me, players, now = new Date(), rng = Math.random) {
  const [game, words, filter] = await Promise.all([readGame(store, now), readWords(store), readMeetingFilter(store)])
  await persistSettled(store, game.challenges)
  const active = activeOf(game.challenges)
  if (active?.player === me) return // schon gezogen: die Auswahl steht im Stand
  if (active) throw busyError(active)

  const today = todayBerlin(now)
  if (passedToday(game.challenges, me, today)) {
    throw new HttpError(409, 'passed', 'Du hast heute schon Wörter gezogen und keins genommen. Morgen kannst du wieder ziehen.')
  }
  const pool = drawPool(words, filter, game, players, today)
  if (pool.length === 0) {
    throw new HttpError(409, 'empty_pool', 'Kein Wort passt zum Filter des Spiels. Der Besitzer der App kann ihn in den Einstellungen lockern.')
  }

  const id = newId(now)
  const options = drawMeeting(pool, teamHistory(game.challenges), [], rng)
  const row = { id, player: me, wordId: '', word: '', status: STATUS.drawn, started: now.toISOString(), done: '', options, redraws: 0 }
  // Kopfzeile mitschreiben: aeltere Sheets kennen die Spalten Optionen und Neu_gezogen noch nicht.
  await store.write([{ tab: TABS.challenges.title, row: 1, values: [TABS.challenges.header] }])
  await store.append(TABS.challenges.title, [challengeToRow(row)])

  // Haben zwei gleichzeitig gezogen, gilt die fruehere Zeile. Die spaetere wird
  // ohne Optionen zurueckgenommen - sie war nie zu sehen und zaehlt nicht als Ziehen.
  const after = await readGame(store, now)
  const winner = activeOf(after.challenges)
  if (winner && winner.id !== id) {
    const mine = after.challenges.find((c) => c.id === id)
    if (mine) {
      await store.write([{ tab: TABS.challenges.title, row: mine.row, values: [challengeToRow({ ...mine, options: [], status: STATUS.cancelled, done: now.toISOString() })] }])
    }
    throw busyError(winner)
  }
}

/** Die eigene gezogene Auswahl, solange noch kein Wort gewaehlt ist. */
function myDraw(challenges, me) {
  const active = activeOf(challenges)
  if (!active || active.player !== me) {
    throw new HttpError(409, 'no_draw', active ? 'Gerade ist jemand anderes dran.' : 'Du hast gerade keine Wörter gezogen.')
  }
  if (active.status !== STATUS.drawn) throw new HttpError(409, 'already_chosen', 'Du hast dein Wort schon festgelegt.')
  return active
}

/** Einmal neu ziehen (RULES.redraws); moeglichst andere Woerter als vorher. */
export async function redrawWords(store, me, players, now = new Date(), rng = Math.random) {
  const [game, words, filter] = await Promise.all([readGame(store, now), readWords(store), readMeetingFilter(store)])
  await persistSettled(store, game.challenges)
  const draw = myDraw(game.challenges, me)
  if (draw.redraws >= RULES.redraws) throw new HttpError(409, 'no_redraw', 'Du hast schon neu gezogen. Such dir eins der drei Wörter aus.')
  const pool = drawPool(words, filter, game, players, todayBerlin(now))
  const options = drawMeeting(pool, teamHistory(game.challenges), draw.options, rng)
  // Die Frist fuer die Auswahl beginnt neu.
  const next = { ...draw, options, redraws: draw.redraws + 1, started: now.toISOString() }
  await store.write([{ tab: TABS.challenges.title, row: draw.row, values: [challengeToRow(next)] }])
}

/** Ein Wort aus der eigenen Auswahl festlegen; danach laesst es sich nicht mehr wechseln. */
export async function chooseWord(store, me, wordId, now = new Date()) {
  const [game, words] = await Promise.all([readGame(store, now), readWords(store)])
  await persistSettled(store, game.challenges)
  const draw = myDraw(game.challenges, me)
  if (!draw.options.includes(str(wordId))) throw new HttpError(400, 'bad_request', 'Dieses Wort stand nicht zur Auswahl.')
  const word = words.find((w) => w.id === str(wordId))
  if (!word) throw new HttpError(400, 'bad_request', 'Dieses Wort gibt es im Sheet nicht mehr.')
  const next = { ...draw, wordId: word.id, word: word.term, status: STATUS.open, started: now.toISOString() }
  await store.write([{ tab: TABS.challenges.title, row: draw.row, values: [challengeToRow(next)] }])
}

/**
 * Eigene Challenge abschliessen: untergebracht oder nicht geschafft (nach dem
 * Festlegen) bzw. abgebrochen (Auswahl zurueckgeben, bevor ein Wort gewaehlt ist).
 */
export async function closeChallenge(store, me, status, now = new Date()) {
  const { challenges } = await readGame(store, now)
  await persistSettled(store, challenges)
  const needed = status === STATUS.cancelled ? STATUS.drawn : STATUS.open
  // Nach der eigenen suchen, nicht nach der ersten laufenden: Aus der Zeit vor
  // der Teamregel koennen noch mehrere offene Challenges im Sheet stehen.
  const active = challenges.find((c) => c.player === me && c.status === needed)
  if (!active) {
    throw new HttpError(409, 'no_challenge', status === STATUS.cancelled ? 'Du hast gerade keine Auswahl zum Zurückgeben.' : 'Du hast keine laufende Challenge.')
  }
  await store.write([{ tab: TABS.challenges.title, row: active.row, values: [challengeToRow({ ...active, status, done: now.toISOString() })] }])
}

/**
 * Nur fuer den Besitzer: die laufende Challenge beenden, wenn sie das Team
 * blockiert. Ein festgelegtes Wort gilt als nicht geschafft, eine Auswahl verfaellt.
 */
export async function releaseChallenge(store, now = new Date()) {
  const { challenges } = await readGame(store, now)
  await persistSettled(store, challenges)
  const active = activeOf(challenges)
  if (!active) throw new HttpError(409, 'no_challenge', 'Gerade läuft keine Challenge.')
  const status = active.status === STATUS.open ? STATUS.missed : STATUS.cancelled
  await store.write([{ tab: TABS.challenges.title, row: active.row, values: [challengeToRow({ ...active, status, done: now.toISOString() })] }])
}

/** Nur fuer den Besitzer: gemeinsamen Wortfilter setzen; ein leerer Pool wird abgewiesen. */
export async function configureGame(store, filter) {
  const clean = cleanMeetingFilter(filter)
  if (meetingPool(await readWords(store), clean, DECKS.jw).length === 0) {
    throw new HttpError(400, 'empty_pool', 'Kein Wort passt zu diesem Filter.')
  }
  await saveMeetingFilter(store, clean)
}

/** Tipp abgeben, welches Wort ein Kollege untergebracht hat. */
export async function addTip(store, me, players, challengeId, wordId, now = new Date()) {
  const [{ challenges, tips }, [words]] = await Promise.all([
    readGame(store, now),
    store.read([{ tab: TABS.woerter.title, range: 'A2:B' }]),
  ])
  const challenge = challenges.find((c) => c.id === str(challengeId) && c.status !== STATUS.cancelled)
  if (!challenge) throw new HttpError(404, 'not_found', 'Diese Challenge gibt es nicht mehr.')
  if (challenge.player === me) throw new HttpError(400, 'bad_request', 'Auf die eigene Challenge kannst du nicht tippen.')
  if (isRevealed(challenge, tips, players, todayBerlin(now))) throw new HttpError(409, 'revealed', 'Diese Challenge ist schon aufgelöst.')
  if (tips.some((t) => t.challengeId === challenge.id && t.player === me)) {
    throw new HttpError(409, 'already_tipped', 'Du hast hier schon getippt.')
  }
  const row = words.find((r) => str(r[0]) === str(wordId) && str(r[1]))
  if (!row) throw new HttpError(400, 'bad_request', 'Dieses Wort gibt es im Sheet nicht.')
  await store.append(TABS.tipps.title, [[challenge.id, me, str(row[0]), str(row[1]), now.toISOString()]])
}
