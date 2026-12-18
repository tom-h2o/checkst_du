// /api/feedback - Verbesserungsvorschlaege und Fehler melden (Blatt "Feedback").
//   GET   alle Meldungen (ohne geloeschte)
//   POST  action "create" { kind: 'idea' | 'bug', text, device, version }
//         action "vote"   { id }          "Ich auch" an/aus (nicht bei der eigenen)
//         action "delete" { id }          eigene Meldung; der Besitzer jede
//         action "done"   { id, done }    erledigt / wieder offen (nur Besitzer)
//         action "reply"  { id, text }    Antwort setzen, leer = entfernen (nur Besitzer)
// Die Antwort ist immer die neue Liste.
import { HttpError, body, endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { ensureSchema } from './_lib/schema.js'
import {
  createFeedback, deleteFeedback, feedbackView, loadFeedback, setDone, setReply, toggleVote,
} from './_lib/feedback.js'

export async function feedbackAction(store, me, b) {
  switch (b.action) {
    case 'create':
      await createFeedback(store, me, b)
      break
    case 'vote':
      await toggleVote(store, me, b.id)
      break
    case 'delete':
      await deleteFeedback(store, me, b.id)
      break
    case 'done':
      await setDone(store, me, b.id, Boolean(b.done))
      break
    case 'reply':
      await setReply(store, me, b.id, b.text)
      break
    default:
      throw new HttpError(400, 'bad_request', 'Unbekannte action.')
  }
  return { items: feedbackView(await loadFeedback(store), me) }
}

export default endpoint({
  async GET(req) {
    const store = getStore()
    await ensureSchema(store)
    return { items: feedbackView(await loadFeedback(store), req.user) }
  },

  async POST(req) {
    const store = getStore()
    await ensureSchema(store)
    return feedbackAction(store, req.user, body(req))
  },
})
