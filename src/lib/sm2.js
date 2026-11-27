// SM-2 (SuperMemo 2, wie in Anki). Qualitaet 0-5; ab 3 gilt die Antwort
// als gewusst. Die App verwendet nur vier Stufen.
import { addDays } from './dates.js'

export const QUALITY = { again: 1, hard: 3, good: 4, easy: 5 }
export const DEFAULT_EF = 2.5
export const MIN_EF = 1.3

/**
 * @param {{ interval: number, ef: number, reps: number }} state
 * @param {number} quality 0-5
 * @param {string} todayIso
 * @returns {{ interval: number, ef: number, reps: number, due: string }}
 */
export function schedule(state, quality, todayIso) {
  const prevEf = state.ef || DEFAULT_EF
  const ef = Math.max(MIN_EF, prevEf + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)))

  if (quality < 3) {
    return { interval: 1, ef, reps: 0, due: addDays(todayIso, 1) }
  }

  const reps = (state.reps || 0) + 1
  let interval
  if (reps === 1) interval = 1
  else if (reps === 2) interval = 6
  else interval = Math.max(1, Math.round((state.interval || 1) * ef))

  return { interval, ef, reps, due: addDays(todayIso, interval) }
}
