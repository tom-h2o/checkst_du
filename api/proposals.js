// /api/proposals - Wortvorschlaege (Blatt "Vorschlaege").
//   GET   offene Vorschlaege aller und die eigenen entschiedenen
//   POST  action "create"   { term, meaning, note?, ex?, exGloss?, topic?, flag?, claude? }
//                           vom Besitzer: Wort kommt direkt ins Woerterbuch
//         action "withdraw" { id }                  eigenen offenen Vorschlag zurueckziehen
//         action "accept"   { id, ...Felder }       annehmen, Felder ggf. bearbeitet (nur Besitzer)
//         action "reject"   { id, reason? }         ablehnen (nur Besitzer)
// Die Antwort ist immer die neue Liste; nach create/accept steht die Wort-ID in "wordId".
import { HttpError, body, endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { ensureSchema } from './_lib/schema.js'
import { audioConfigured, syncAudio } from './_lib/tts.js'
import { acceptProposal, createProposal, loadProposals, rejectProposal, withdrawProposal } from './_lib/proposals.js'

export async function proposalAction(store, me, b) {
  let wordId = null
  switch (b.action) {
    case 'create':
      wordId = (await createProposal(store, me, b)).wordId || null
      break
    case 'withdraw':
      await withdrawProposal(store, me, b.id)
      break
    case 'accept':
      wordId = await acceptProposal(store, me, b.id, b)
      break
    case 'reject':
      await rejectProposal(store, me, b.id, b.reason)
      break
    default:
      throw new HttpError(400, 'bad_request', 'Unbekannte action.')
  }
  // Neues Wort: Aussprache gleich erzeugen (sonst holt es der stuendliche Cron nach).
  if (wordId && audioConfigured()) await syncAudio(store, { budgetMs: 8_000 }).catch(() => {})
  return { items: await loadProposals(store, me), wordId }
}

export default endpoint({
  async GET(req) {
    const store = getStore()
    await ensureSchema(store)
    return { items: await loadProposals(store, req.user) }
  },

  async POST(req) {
    const store = getStore()
    await ensureSchema(store)
    return proposalAction(store, req.user, body(req))
  },
})
