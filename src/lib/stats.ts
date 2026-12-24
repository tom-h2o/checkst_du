// Kennzahlen fuer Startseite und Statistik. Reine Funktionen.
import { addDays, lastDays } from './dates.js'
import { cardKey, isProblem } from './session.js'
import type { DayCounts, DayLog, Direction, Progress, ProgressEntry, Word } from './types.js'

/** Ab diesem Intervall (Tage) gilt eine Karte als gefestigt. */
export const MATURE_DAYS = 21

const isLearned = (entry: ProgressEntry | undefined) => entry !== undefined && entry.reps >= 1

/** Tage in Folge mit mindestens einer Abfrage; heute darf noch fehlen. */
export function streak(days: Record<string, Partial<DayCounts>>, today: string) {
  const active = (iso: string) => (days[iso]?.reviews ?? 0) > 0
  let cursor = active(today) ? today : addDays(today, -1)
  let count = 0
  while (active(cursor)) {
    count++
    cursor = addDays(cursor, -1)
  }
  return count
}

export function accuracy(days: Record<string, Partial<DayCounts>>, dates: string[]) {
  let reviews = 0
  let correct = 0
  for (const iso of dates) {
    reviews += days[iso]?.reviews ?? 0
    correct += days[iso]?.correct ?? 0
  }
  return reviews ? correct / reviews : null
}

export function summarize({ vocab, progress, days, today, dirs }: { vocab: Word[]; progress: Progress; days: DayLog; today: string; dirs: Direction[] }) {
  const vocabIds = new Set(vocab.map((w) => w.id))
  const entries = Object.values(progress)
  const vocabEntries = entries.filter((e) => vocabIds.has(e.id))

  const learnedWord = (w: Word) => dirs.some((d) => isLearned(progress[cardKey(w.id, d)]))
  const wordsLearned = vocab.filter(learnedWord).length
  const wordsStarted = vocab.filter((w) => dirs.some((d) => progress[cardKey(w.id, d)])).length

  const stages = { new: vocab.length * dirs.length - vocabEntries.length, learning: 0, young: 0, mature: 0 }
  for (const e of vocabEntries) {
    if (e.reps < 2) stages.learning++
    else if (e.interval < MATURE_DAYS) stages.young++
    else stages.mature++
  }

  const byDirection = Object.fromEntries(
    dirs.map((dir) => {
      const list = vocabEntries.filter((e) => e.dir === dir)
      const total = list.reduce((n, e) => n + e.total, 0)
      const correct = list.reduce((n, e) => n + e.correct, 0)
      return [dir, { total, correct, rate: total ? correct / total : null }]
    }),
  )

  const byWord = new Map(vocab.map((w) => [w.id, w]))
  // Pro Wort nur die Richtung mit den meisten Fehlern.
  const worst = new Map<string, ProgressEntry>()
  for (const e of vocabEntries) {
    if (isProblem(e) && e.errors > (worst.get(e.id)?.errors ?? 0)) worst.set(e.id, e)
  }
  const problemCards = vocabEntries.filter(isProblem).length
  const problems = [...worst.values()]
    .sort((a, b) => b.errors - a.errors)
    .slice(0, 12)
    .map((e) => ({ entry: e, word: byWord.get(e.id)! }))

  // Wie viele Karten in den naechsten Tagen faellig werden (heute inkl. Rueckstand).
  const forecast = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i)
    const count = entries.filter((e) => (i === 0 ? e.due <= date : e.due === date)).length
    return { date, count }
  })

  // Gelernte Woerter je Thema, groesste Themen zuerst.
  const topics = new Map<string, { total: number; learned: number }>()
  for (const w of vocab) {
    const t = topics.get(w.topic || 'Ohne Thema') ?? { total: 0, learned: 0 }
    t.total++
    if (learnedWord(w)) t.learned++
    topics.set(w.topic || 'Ohne Thema', t)
  }
  const byTopic = [...topics].map(([topic, t]) => ({ topic, ...t })).sort((a, b) => b.total - a.total)

  return {
    byTopic,
    words: vocab.length,
    wordsLearned,
    wordsNew: vocab.length - wordsStarted,
    dueVocab: vocabEntries.filter((e) => e.due <= today).length,
    streak: streak(days, today),
    accuracyWeek: accuracy(days, lastDays(today, 7)),
    accuracyAll: accuracy(days, Object.keys(days)),
    reviewsTotal: Object.values(days).reduce((n, d) => n + (d.reviews ?? 0), 0),
    stages,
    byDirection,
    problems,
    problemCards,
    forecast,
    activity: lastDays(today, 30).map((date) => ({ date, reviews: 0, correct: 0, newCards: 0, ...(days[date] as DayCounts | undefined) })),
  }
}
