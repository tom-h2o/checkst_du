// /api/proposals - Wortvorschlaege.
//   GET   offene Vorschlaege aller und die eigenen entschiedenen
//   POST  action "create"   { term, meaning, note?, ex?, exGloss?, topic?, flag?, claude? }
//                           vom Besitzer: Wort kommt direkt ins Woerterbuch
//         action "withdraw" { id }                  eigenen offenen Vorschlag zurueckziehen
//         action "accept"   { id, ...Felder }       annehmen, Felder ggf. bearbeitet (nur Besitzer)
//         action "reject"   { id, reason? }         ablehnen (nur Besitzer)
// Die Antwort ist immer die neue Liste; nach create/accept steht die Wort-ID in "wordId".
import type { ProposalsResponse, SessionUser } from '../src/lib/types.js'
import { HttpError, body, endpoint, type Input } from './_lib/http.js'
import { getStore, type Store } from './_lib/store.js'
import { audioConfigured, audioForWord } from './_lib/tts.js'
import { acceptProposal, createProposal, loadProposals, rejectProposal, withdrawProposal } from './_lib/proposals.js'

export async function proposalAction(store: Store, me: SessionUser, b: Input): Promise<ProposalsResponse> {
  let wordId: string | null = null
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
  if (wordId && audioConfigured()) await audioForWord(store, wordId).catch(() => {})
  return { items: await loadProposals(store, me), wordId }
}

export default endpoint({
  GET: async (req) => ({ items: await loadProposals(getStore(), req.user) }),
  POST: (req) => proposalAction(getStore(), req.user, body(req)),
})
