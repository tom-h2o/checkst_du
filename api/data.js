// GET /api/data - liefert alles, was die App beim Start braucht: Woerter,
// Lernstand und Tagesverlauf des angemeldeten Nutzers, Mitspieler, Spielstand,
// Feedback und Wortvorschlaege. Alles kommt mit einer einzigen Leseanfrage aus
// dem Sheet: Google erlaubt nur 60 je Minute, zusammen fuer alle Nutzer - und
// kurz vor dem Meeting oeffnen alle gleichzeitig die App.
import { endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { TABS, USER_COLUMN, dataRange, ensureSchema, ownsRow, schemaCurrent, withSchema } from './_lib/schema.js'
import { publicUser, usersFromRows } from './_lib/users.js'
import { dayFromRow, dedupeProgress, progressFromRow, slangFromRow } from './_lib/rows.js'
import { GAME_RANGES, evaluate, gameView, parseGame } from './_lib/game.js'
import { feedbackFromRows, feedbackView } from './_lib/feedback.js'
import { proposalView, proposalsFromRows } from './_lib/proposals.js'

const KEYS = ['woerter', 'lernstand', 'verlauf', 'feedback', 'vorschlaege']
// Mit Kopfzeile: Daran ist ohne weitere Anfrage zu sehen, ob das Sheet aktuell ist.
const RANGES = [...KEYS.map((key) => ({ tab: TABS[key].title, range: dataRange(TABS[key]).replace('A2', 'A1') })), ...GAME_RANGES]

async function readAll(store) {
  const data = await store.read(RANGES)
  const tabs = Object.fromEntries(KEYS.map((key, i) => [key, data[i]]))
  const game = data.slice(KEYS.length)
  const headers = { ...Object.fromEntries(KEYS.map((key) => [key, tabs[key][0]])), challenges: game[0][0], tipps: game[1][0] }
  const body = Object.fromEntries(KEYS.map((key) => [key, tabs[key].slice(1)]))
  return { ...body, game, current: schemaCurrent(headers) }
}

export async function loadData(store, me) {
  const sheet = await withSchema(store, async () => {
    const first = await readAll(store)
    if (first.current) return first
    await ensureSchema(store)
    return readAll(store)
  })
  // Lernstand und Verlauf teilen sich alle; hier zaehlen nur die Zeilen des angemeldeten Nutzers.
  const mine = (key) => sheet[key].filter((r) => ownsRow(r, USER_COLUMN[key], me))
  return {
    vocab: sheet.woerter.map(slangFromRow).filter((v) => v.id && v.term),
    progress: dedupeProgress(mine('lernstand').map(progressFromRow)),
    days: mine('verlauf').map(dayFromRow).filter((d) => d.date),
    claude: Boolean(process.env.ANTHROPIC_API_KEY),
    me,
    // Mitspieler fuer das Meeting-Spiel
    players: usersFromRows(sheet.game[3]).map((u) => publicUser(u).name),
    game: gameView(evaluate(parseGame(sheet.game)), me.name),
    feedback: feedbackView(feedbackFromRows(sheet.feedback), me),
    proposals: proposalView(proposalsFromRows(sheet.vorschlaege), me),
  }
}

export default endpoint({
  GET: (req) => loadData(getStore(), req.user),
})
