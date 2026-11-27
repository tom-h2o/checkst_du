// /api/game - das Meeting-Spiel der App "Checkst du?" (siehe _lib/game.js).
//   GET   Stand: laufende Challenge im Team, eigene Auswahl, offene Tipps,
//         Rangliste, letzte Aufloesungen, gemeinsamer Wortfilter
//   POST  action "draw"                        drei Woerter ziehen (nur wenn im Team nichts laeuft)
//         action "redraw"                      einmal neu ziehen
//         action "choose" { wordId }           ein gezogenes Wort festlegen
//         action "pass"                        Auswahl zurueckgeben, ohne ein Wort zu nehmen
//         action "resolve" { said: boolean }   nach dem Meeting abhaken
//         action "tip" { challengeId, wordId } tippen, was ein Kollege gesagt hat
//         nur Besitzer:
//         action "config" { filter }           gemeinsamen Wortfilter setzen
//         action "release"                     haengende Challenge beenden
// Die Antwort ist immer der neue Stand.
import { HttpError, body, endpoint, ownerOnly } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { ensureSchema } from './_lib/schema.js'
import { readUsers } from './_lib/users.js'
import {
  STATUS, addTip, chooseWord, closeChallenge, configureGame, drawWords, gameView, readGame, readMeetingFilter, redrawWords,
  releaseChallenge, todayBerlin,
} from './_lib/game.js'

function setup(req) {
  return { store: getStore(), me: req.user.name }
}

/** Fehlen die Blaetter des Spiels noch (aelteres Sheet), anlegen und einmal wiederholen. */
async function withSchema(store, run) {
  try {
    return await run()
  } catch (err) {
    if (err instanceof HttpError || (await ensureSchema(store)).length === 0) throw err
    return run()
  }
}

const playersOf = async (store) => (await readUsers(store)).map((u) => u.name)

const view = async (store, me) => {
  const [players, state, filter] = await Promise.all([playersOf(store), readGame(store), readMeetingFilter(store)])
  return gameView(state, me, players, todayBerlin(), { filter })
}

export default endpoint({
  async GET(req) {
    const { store, me } = setup(req)
    return withSchema(store, () => view(store, me))
  },

  async POST(req) {
    const { store, me } = setup(req)
    const b = body(req)
    return withSchema(store, async () => {
      switch (b.action) {
        case 'draw':
          await drawWords(store, me, await playersOf(store))
          break
        case 'redraw':
          await redrawWords(store, me, await playersOf(store))
          break
        case 'choose':
        case 'start': // aeltere App-Versionen
          await chooseWord(store, me, b.wordId)
          break
        case 'pass':
        case 'cancel':
          await closeChallenge(store, me, STATUS.cancelled)
          break
        case 'resolve':
          await closeChallenge(store, me, b.said ? STATUS.said : STATUS.missed)
          break
        case 'tip':
          await addTip(store, me, await playersOf(store), b.challengeId, b.wordId)
          break
        case 'config':
          ownerOnly(req)
          await configureGame(store, b.filter)
          break
        case 'release':
          ownerOnly(req)
          await releaseChallenge(store)
          break
        default:
          throw new HttpError(400, 'bad_request', 'Unbekannte action.')
      }
      return view(store, me)
    })
  },
})
