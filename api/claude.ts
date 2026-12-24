// POST /api/claude - die Claude-Funktionen der App:
//   action "evaluate"  bewertet eine frei formulierte Bedeutung
//   action "sentence"  erzeugt einen neuen Beispielsatz
//   action "mnemonic"  liefert eine Eselsbruecke fuer ein Problemwort
//   action "meeting"   Satz, um ein Jugendwort im Meeting unterzubringen
//   action "word"      fuellt die Felder eines vorgeschlagenen Worts vor
// Der API-Key bleibt auf dem Server (ANTHROPIC_API_KEY).
import Anthropic from '@anthropic-ai/sdk'
import type { ClaudeAction, ClaudeResults } from '../src/lib/types.js'
import { HttpError, body, endpoint, text, type Input } from './_lib/http.js'

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-6'

const SLANG_LEARNER = `The learner is a German-speaking adult who wants to understand how \
teenagers in Germany talk today.`

const MEETING_SCHEMA = {
  type: 'object',
  properties: { sentence: { type: 'string' }, situation: { type: 'string' } },
  required: ['sentence', 'situation'],
  additionalProperties: false,
}

const SENTENCE_SCHEMA = {
  type: 'object',
  properties: { text: { type: 'string' }, gloss: { type: 'string' } },
  required: ['text', 'gloss'],
  additionalProperties: false,
}

const TIP_SCHEMA = {
  type: 'object',
  properties: { tip: { type: 'string' } },
  required: ['tip'],
  additionalProperties: false,
}

const WORD_SCHEMA = {
  type: 'object',
  properties: {
    known: { type: 'boolean' },
    meaning: { type: 'string' },
    note: { type: 'string' },
    ex: { type: 'string' },
    exGloss: { type: 'string' },
    topic: { type: 'string' },
    flag: { type: 'string' },
  },
  required: ['known', 'meaning', 'note', 'ex', 'exGloss', 'topic', 'flag'],
  additionalProperties: false,
}

const VERDICT_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['correct', 'almost', 'wrong'] },
    feedback: { type: 'string' },
  },
  required: ['verdict', 'feedback'],
  additionalProperties: false,
}

// Jede Karte hat ein "term" (das Jugendwort) und ein "meaning" (die Bedeutung).
interface Task<R = unknown> {
  system: string
  schema: { [key: string]: unknown }
  input: (b: Input) => Record<string, unknown>
  output?: (result: R, b: Input) => R
  maxTokens?: number
  effort?: 'low' | 'medium' | 'high'
}

const TASKS: { [A in ClaudeAction]: Task<ClaudeResults[A]> } = {
  evaluate: {
    system: `You grade answers in a flashcard app for German youth slang. ${SLANG_LEARNER}

The learner saw a slang word and typed, in their own words, what it means. You get the word, \
the app's reference meaning and a longer explanation. Decide whether the learner's answer \
shows that they understand the word:

- "correct": it captures the core meaning. Wording, length and examples do not matter; a \
fitting synonym or paraphrase is enough.
- "almost": it goes in the right direction but is too vague, covers only part of the meaning, \
or misses what makes the word what it is, such as its tone, its irony or who it is aimed at.
- "wrong": a different meaning, or no real attempt.

Write the feedback as one short sentence addressed to the learner with "du". Say what was \
missing, or confirm that they got it.`,
    schema: VERDICT_SCHEMA,
    input: (b) => ({
      word: text(b.prompt),
      reference_meaning: text(b.expected),
      explanation: text(b.note, 600),
      learner_answer: text(b.answer, 400),
    }),
  },

  sentence: {
    system: `You write example sentences for a flashcard app about German youth slang. \
${SLANG_LEARNER}

Write one new sentence that shows how teenagers in Germany would naturally use the given slang \
word in an everyday situation, and give a paraphrase in plain standard German as the gloss. \
Keep the sentence to about 12 words at most and make it different from the existing example. \
Match the register of the word, but do not add other insults or explicit content beyond the \
word itself.`,
    schema: SENTENCE_SCHEMA,
    input: (b) => ({
      word: text(b.term),
      meaning: text(b.meaning),
      explanation: text(b.note, 600),
      existing_example: text(b.ex),
    }),
  },

  mnemonic: {
    system: `You help someone remember a German youth slang word they keep getting wrong in a \
flashcard app. ${SLANG_LEARNER}

Give one memory aid in at most two short sentences. Use whatever actually helps for this word: \
where it comes from (English, Arabic, Turkish, gaming, a meme), a vivid image, or the \
difference to a word it is easily confused with. If the learner's recent wrong answer is \
given, address that confusion directly.`,
    schema: TIP_SCHEMA,
    input: (b) => ({
      word: text(b.term),
      meaning: text(b.meaning),
      explanation: text(b.note, 600),
      recent_wrong_answer: text(b.wrong),
    }),
  },

  meeting: {
    system: `You help with a game. The user is a German-speaking adult with an office job who \
tries to slip a German youth slang word into a work meeting so casually that colleagues barely \
notice. ${SLANG_LEARNER}

Write one sentence the user could say in an ordinary team meeting, for example in a status \
update, while planning, giving feedback on a draft or in the small talk before the start. It \
must use the given word naturally and in its correct meaning. Apart from that one word the \
sentence should sound like normal workplace German, and it should be short enough to say in \
passing. If earlier suggestions are given, write a clearly different one. In "situation", say \
in a few words when in the meeting it fits best.`,
    schema: MEETING_SCHEMA,
    input: (b) => ({
      word: text(b.term),
      meaning: text(b.meaning),
      explanation: text(b.note, 600),
      earlier_suggestions: (Array.isArray(b.previous) ? b.previous : []).slice(-5).map((p) => text(p)),
    }),
  },

  word: {
    system: `You help fill in a new entry for a dictionary of German youth slang in a flashcard \
app. ${SLANG_LEARNER}

You get a word someone proposed, maybe with a meaning, an example or a topic they already wrote, \
and the list of topics the app uses. Fill in the entry:

- "known": true only if you are confident you know this word as German youth slang. Brand-new \
slang may be unknown to you. Never invent a meaning: if you are not confident, set "known" to \
false and leave "meaning", "note", "ex" and "exGloss" empty.
- If the person already wrote a meaning, keep its sense. Only improve the wording if needed, \
and if you think it is wrong, keep it anyway and say so in "note".
- "meaning": a short meaning, a few words, like a dictionary entry.
- "note": one or two sentences: where it comes from and how it is used.
- "ex": one natural example sentence of about 12 words at most, as teenagers would say it.
- "exGloss": the same sentence in plain standard German.
- "topic": exactly one of the given topics, or "" if none fits.
- "flag": "derb", "abwertend", "sexuell", "veraltet" or "" - only when it clearly applies.

Match the register of the word, but do not add other insults or explicit content.`,
    schema: WORD_SCHEMA,
    input: (b) => ({
      word: text(b.term, 80),
      meaning_given: text(b.meaning),
      example_given: text(b.ex),
      topic_given: text(b.topic, 60),
      topics: (Array.isArray(b.topics) ? b.topics : []).slice(0, 30).map((t) => text(t, 60)),
    }),
    output: (r, b) => {
      const topics = Array.isArray(b.topics) ? b.topics.map(String) : []
      return { ...r, topic: topics.includes(r.topic) ? r.topic : '' }
    },
  },
}

type Params = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming

/** "schema_enforcement_failed" ist neuer als die Typen der eingebauten SDK-Version. */
type StopReason = Anthropic.Beta.Messages.BetaStopReason | 'schema_enforcement_failed' | null

let client: Anthropic | undefined

async function ask(task: Task, payload: unknown, language: string): Promise<unknown> {
  const anthropic = (client ??= new Anthropic())
  const params: Params = {
    model: MODEL,
    max_tokens: task.maxTokens ?? 4000,
    system: `${task.system}\n\nWrite all explanations in ${language}.`,
    messages: [{ role: 'user', content: JSON.stringify(payload, null, 2) }],
    output_config: { effort: task.effort ?? 'low', format: { type: 'json_schema', schema: task.schema } },
  }

  // fallbacks "default": Lehnt das Modell eine Anfrage ab, wiederholt die API
  // sie auf dem dafuer vorgesehenen Ausweichmodell (falls das Modell eines hat).
  const send = () =>
    anthropic.beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })

  // Passt die Antwort nicht zum Schema, bricht die API sie ab. Ein zweiter
  // Versuch klappt meist.
  let response = await send()
  let stop = response.stop_reason as StopReason
  if (stop === 'schema_enforcement_failed') {
    response = await send()
    stop = response.stop_reason as StopReason
  }

  if (stop === 'refusal') {
    throw new HttpError(502, 'claude_refused', 'Claude hat die Anfrage abgelehnt.')
  }
  if (stop === 'max_tokens') {
    throw new HttpError(502, 'claude_truncated', 'Die Antwort von Claude wurde abgeschnitten.')
  }
  if (stop === 'schema_enforcement_failed') {
    throw new HttpError(502, 'claude_invalid', 'Claude hat keine auswertbare Antwort geliefert.')
  }
  const block = response.content.findLast((b) => b.type === 'text')
  try {
    return JSON.parse(block!.text)
  } catch {
    throw new HttpError(502, 'claude_invalid', 'Claude hat keine auswertbare Antwort geliefert.')
  }
}

export default endpoint({
  async POST(req) {
    const b = body(req)
    // Die Antwort haelt sich an `schema`; dass Eingabe und Ausgabe zusammenpassen, stellt TASKS sicher.
    const task = Object.hasOwn(TASKS, String(b.action)) ? (TASKS[b.action as ClaudeAction] as unknown as Task) : null
    if (!task) throw new HttpError(400, 'bad_request', 'Unbekannte action.')
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new HttpError(503, 'claude_unavailable', 'ANTHROPIC_API_KEY ist nicht gesetzt.')
    }

    try {
      const result = await ask(task, task.input(b), 'German')
      return task.output ? task.output(result, b) : result
    } catch (err) {
      if (err instanceof HttpError) throw err
      if (err instanceof Anthropic.AuthenticationError) {
        throw new HttpError(500, 'not_configured', 'ANTHROPIC_API_KEY ist ungueltig.')
      }
      if (err instanceof Anthropic.RateLimitError) {
        throw new HttpError(429, 'claude_rate_limited', 'Claude ist gerade ausgelastet.')
      }
      if (err instanceof Anthropic.APIError) {
        throw new HttpError(502, 'claude_error', `Claude-API-Fehler ${err.status ?? ''}: ${err.message}`)
      }
      throw err
    }
  },
})
