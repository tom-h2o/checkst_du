// /api/game - das Meeting-Spiel der App "Checkst du?" (siehe _lib/game.ts).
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
//         action "delete_round" { id }         beendete Runde samt Zuegen, Tipps und Punkten loeschen
//         action "trial_start" / "trial_end"   Proberunde starten bzw. beenden
//         action "protocol"                    Zeitprotokoll aller Runden (ohne Woerter)
// Die Antwort ist der neue Stand, bei "protocol" { protocol }.
import type { SessionUser } from '../src/lib/types.js'
import { HttpError, body, endpoint, ownerOnly, type Input } from './_lib/http.js'
import { getStore, type Store } from './_lib/store.js'
import { announceRounds } from './_lib/announce.js'
import {
  addTip, chooseWord, roundProtocol, closeRound, configureGame, deleteRound, drawWords, endTrial, evaluate, gameView, housekeeping, loadGame, passDraw, redrawWords, resolveChallenge, restartRound, startTrial,
} from './_lib/game.js'

/** Ein Zug; gibt den Stand danach zurueck. Alle Zuege laufen nacheinander. */
export const playMove = (store: Store, user: SessionUser, b: Input) =>
  store.locked('game', async (tx) => {
    const me = user.name
    switch (b.action) {
      case 'draw':
        await drawWords(tx, me)
        break
      case 'redraw':
        await redrawWords(tx, me)
        break
      case 'choose':
        await chooseWord(tx, me, b.wordId)
        break
      case 'pass':
        await passDraw(tx, me)
        break
      case 'resolve':
        await resolveChallenge(tx, me, Boolean(b.said))
        break
      case 'tip':
        await addTip(tx, me, b.challengeId, b.wordId)
        break
      case 'config':
        ownerOnly({ user })
        await configureGame(tx, { filter: b.filter, meeting: b.meeting })
        break
      case 'close_round':
        ownerOnly({ user })
        await closeRound(tx)
        break
      case 'restart_round':
        ownerOnly({ user })
        await restartRound(tx)
        break
      case 'delete_round':
        ownerOnly({ user })
        await deleteRound(tx, b.id)
        break
      case 'trial_start':
        ownerOnly({ user })
        await startTrial(tx)
        break
      case 'trial_end':
        ownerOnly({ user })
        await endTrial(tx)
        break
      default:
        throw new HttpError(400, 'bad_request', 'Unbekannte action.')
    }
    const ev = evaluate(await loadGame(tx))
    await housekeeping(tx, ev)
    return ev
  })

export default endpoint({
  async GET(req) {
    const store = getStore()
    const ev = evaluate(await loadGame(store))
    // Laeuft der Countdown ab, merkt es zuerst, wer die App gerade offen hat.
    await announceRounds(store, ev, req.user.name)
    return gameView(ev, req.user.name)
  },

  async POST(req) {
    const store = getStore()
    const b = body(req)
    if (b.action === 'protocol') {
      ownerOnly(req)
      return { protocol: roundProtocol(evaluate(await loadGame(store))) }
    }
    const ev = await playMove(store, req.user, b)
    await announceRounds(store, ev, req.user.name)
    return gameView(ev, req.user.name)
  },
})
