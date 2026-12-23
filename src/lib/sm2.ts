// SM-2 (SuperMemo 2) mit Abstaenden wie in Anki. Qualitaet 0-5; ab 3 gilt
// die Antwort als gewusst. Die App verwendet nur vier Stufen, und anders als
// im reinen SM-2 macht der Knopf schon bei den ersten Wiederholungen einen
// Unterschied: "Schwer" kommt bald wieder, "Leicht" deutlich spaeter.
import { addDays } from './dates.js'

/** Der Teil des Lernstands, mit dem SM-2 rechnet. */
export interface Schedule {
  interval: number
  ef: number
  reps: number
}

export const QUALITY = { again: 1, hard: 3, good: 4, easy: 5 }
export const DEFAULT_EF = 2.5
export const MIN_EF = 1.3
export const HARD_FACTOR = 1.2
export const EASY_BONUS = 1.3
// Tage nach der ersten und zweiten richtigen Antwort, je Knopf
export const FIRST_STEPS = [
  { hard: 1, good: 1, easy: 4 },
  { hard: 3, good: 6, easy: 10 },
]

/** `quality`: 0-5, siehe QUALITY */
export function schedule(state: Schedule, quality: number, todayIso: string): Schedule & { due: string } {
  const prevEf = state.ef || DEFAULT_EF
  const ef = Math.max(MIN_EF, prevEf + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)))

  if (quality < 3) {
    return { interval: 1, ef, reps: 0, due: addDays(todayIso, 1) }
  }

  const reps = (state.reps || 0) + 1
  const level = quality === QUALITY.hard ? 'hard' : quality >= QUALITY.easy ? 'easy' : 'good'
  let interval: number
  if (reps <= 2) {
    interval = FIRST_STEPS[reps - 1][level]
  } else {
    // Wie Anki: Schwer x 1,2, Gut x EF, Leicht x EF x 1,3 - jede Stufe
    // mindestens einen Tag mehr als die vorige.
    const prev = Math.max(1, state.interval || 1)
    const hard = Math.max(prev + 1, Math.round(prev * HARD_FACTOR))
    const good = Math.max(hard + 1, Math.round(prev * ef))
    const easy = Math.max(good + 1, Math.round(prev * ef * EASY_BONUS))
    interval = { hard, good, easy }[level]
  }

  return { interval, ef, reps, due: addDays(todayIso, interval) }
}
