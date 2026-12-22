// Claude-Funktionen (api/claude.js): was die App an die API schickt und wie
// sie mit abgebrochenen Antworten umgeht. Die API selbst wird nachgestellt.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { DB_START_MS, freshStore } from './db.js'

let handler
let answers = []
let requests = []

const answer = (stop_reason, ...texts) => ({
  id: 'msg', type: 'message', role: 'assistant', model: 'm', stop_reason, usage: { input_tokens: 1, output_tokens: 1 },
  content: texts.map((text) => ({ type: 'text', text })),
})

async function tip() {
  const result = {}
  const res = { setHeader() {}, status(code) { result.status = code; return this }, json(data) { result.json = data } }
  await handler({ method: 'POST', headers: { authorization: 'Bearer geheim' }, body: { action: 'mnemonic', term: 'lost' } }, res)
  return result
}

beforeAll(async () => {
  await freshStore()
  vi.stubEnv('APP_PASSWORD', 'geheim')
  vi.stubEnv('ANTHROPIC_API_KEY', 'test')
  vi.stubEnv('ANTHROPIC_MODEL', '')
  vi.stubGlobal('fetch', async (_url, init) => {
    requests.push(JSON.parse(init.body))
    return Response.json(answers.shift())
  })
  handler = (await import('../api/claude.js')).default
}, DB_START_MS)
beforeEach(() => {
  answers = []
  requests = []
})
afterAll(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('Claude', () => {
  it('fragt das Standardmodell und liest den letzten Textblock', async () => {
    answers = [answer('end_turn', 'Moment ...', '{"tip":"Verloren wie im Wald."}')]
    expect(await tip()).toEqual({ status: 200, json: { tip: 'Verloren wie im Wald.' } })
    expect(requests).toMatchObject([{ model: 'claude-sonnet-5-6', output_config: { effort: 'low' }, fallbacks: 'default' }])
  })

  it('versucht es einmal neu, wenn die Antwort nicht zum Schema passt', async () => {
    answers = [answer('schema_enforcement_failed', '{"tip":"abgeschn'), answer('end_turn', '{"tip":"Klappt."}')]
    expect((await tip()).json).toEqual({ tip: 'Klappt.' })

    answers = [answer('schema_enforcement_failed'), answer('schema_enforcement_failed')]
    expect(await tip()).toMatchObject({ status: 502, json: { error: 'claude_invalid' } })
    expect(requests).toHaveLength(4)
  })

  it('meldet eine Ablehnung', async () => {
    answers = [answer('refusal')]
    expect(await tip()).toMatchObject({ status: 502, json: { error: 'claude_refused' } })
  })
})
