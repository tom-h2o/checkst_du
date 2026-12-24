// GET /api/data - liefert alles, was die App beim Start braucht: Woerter,
// Lernstand und Tagesverlauf des angemeldeten Nutzers, Mitspieler, Spielstand,
// Feedback und Wortvorschlaege - mit einer einzigen Abfrage an die Datenbank.
import { endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { ownerFirst } from './_lib/users.js'
import { GAME_TABLES, evaluate, gameView, parseGame } from './_lib/game.js'
import { feedbackView } from './_lib/feedback.js'
import { proposalView } from './_lib/proposals.js'
import type { Store } from './_lib/store.js'
import type { DataResponse, SessionUser } from '../src/lib/types.js'

const withoutUser = <T extends { user: string }>({ user, ...row }: T) => row

export async function loadData(store: Store, me: SessionUser): Promise<DataResponse> {
  const mine = { user: me.name }
  const data = await store.load('words', ['progress', mine], ['days', mine], 'feedback', 'proposals', ...GAME_TABLES)
  return {
    vocab: data.words,
    progress: data.progress.map(withoutUser),
    days: data.days.map(withoutUser),
    claude: Boolean(process.env.ANTHROPIC_API_KEY),
    me,
    // Mitspieler fuer das Meeting-Spiel
    players: ownerFirst(data.users).map((u) => u.name),
    game: gameView(evaluate(parseGame(data)), me.name),
    feedback: feedbackView(data.feedback, me),
    proposals: proposalView(data.proposals, me),
  }
}

export default endpoint({
  GET: (req) => loadData(getStore(), req.user),
})
