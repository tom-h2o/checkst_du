// /api/game - das Meeting-Spiel der App "Checkst du?" (siehe _lib/game.js).
//   GET   Stand: laufende Runde, eigene Auswahl und eigenes Wort, Tipps,
//         Rangliste, aufgeloeste Runden, Wortpool und Meeting-Termin
//   POST  action "draw"                        drei Woerter ziehen
//         action "redraw"                      einmal neu ziehen
//         action "choose" { wordId }           ein gezogenes Wort festlegen
//         action "pass"                        Auswahl zurueckgeben, ohne ein Wort zu nehmen
//         action "resolve" { said: boolean }   eigenes Wort abhaken
//         action "tip" { challengeId, wordId } tippen (oder Tipp aendern), was ein Kollege gesagt hat
//         nur Besitzer:
//         action "config" { filter?, meeting? } Wortpool und Meeting-Termin setzen
//         action "close_round"                 laufende Wochenrunde sofort schliessen
//         action "restart_round"               Wochenrunde neu starten (alles dieser Runde verwerfen)
//         action "trial_start" / "trial_end"   Proberunde starten bzw. beenden
//         action "protocol"                    Zeitprotokoll aller Runden (ohne Woerter)
// Die Antwort ist der neue Stand, bei "protocol" { protocol }.
import { HttpError, body, endpoint, ownerOnly } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { ensureSchema } from './_lib/schema.js'
import {
  addTip, chooseWord, roundProtocol, closeRound, configureGame, drawWords, endTrial, evaluate, gameView, housekeeping, loadGame, passDraw, redrawWords, resolveChallenge, restartRound, startTrial,
} from './_lib/game.js'

/** Fehlen die Blaetter des Spiels noch (aelteres Sheet), anlegen und einmal wiederholen. */
async function withSchema(store, run) {
  try {
    return await run()
  } catch (err) {
    if (err instanceof HttpError || (await ensureSchema(store)).length === 0) throw err
    return run()
  }
}

export default endpoint({
  async GET(req) {
    const store = getStore()
    return withSchema(store, async () => gameView(evaluate(await loadGame(store)), req.user.name))
  },

  async POST(req) {
    const store = getStore()
    const me = req.user.name
    const b = body(req)
    return withSchema(store, async () => {
      if (b.action === 'protocol') {
        ownerOnly(req)
        return { protocol: roundProtocol(evaluate(await loadGame(store))) }
      }
      switch (b.action) {
        case 'draw':
          await drawWords(store, me)
          break
        case 'redraw':
          await redrawWords(store, me)
          break
        case 'choose':
          await chooseWord(store, me, b.wordId)
          break
        case 'pass':
          await passDraw(store, me)
          break
        case 'resolve':
          await resolveChallenge(store, me, Boolean(b.said))
          break
        case 'tip':
          await addTip(store, me, b.challengeId, b.wordId)
          break
        case 'config':
          ownerOnly(req)
          await configureGame(store, { filter: b.filter, meeting: b.meeting })
          break
        case 'close_round':
          ownerOnly(req)
          await closeRound(store)
          break
        case 'restart_round':
          ownerOnly(req)
          await restartRound(store)
          break
        case 'trial_start':
          ownerOnly(req)
          await startTrial(store)
          break
        case 'trial_end':
          ownerOnly(req)
          await endTrial(store)
          break
        default:
          throw new HttpError(400, 'bad_request', 'Unbekannte action.')
      }
      const ev = evaluate(await loadGame(store))
      await housekeeping(store, ev)
      return gameView(ev, me)
    })
  },
})
