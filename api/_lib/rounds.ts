// Zeitrechnung des Meeting-Spiels: Eine Runde dauert eine Woche und endet
// spaetestens am Wochenschluss (RULES.weekEnd, Freitag 16 Uhr). Alles laeuft
// in der Zeitzone des Teams, auch ueber die Zeitumstellung hinweg.
import { DEFAULT_MEETING_TIME, RULES } from '../../src/lib/meeting.js'
import type { MeetingTime } from '../../src/lib/types.js'

/** Von wann bis wann eine Runde laeuft. */
export interface RoundWindow {
  id: string
  start: Date
  end: Date
  meetingAt: Date
  trial?: boolean
}

export const TZ = 'Europe/Berlin'

const pad = (n: number, len = 2) => String(n).padStart(len, '0')

const partsFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
})

/** Datum und Uhrzeit eines Zeitpunkts in der Zeitzone des Teams. */
export function localParts(date: Date) {
  const p = Object.fromEntries(partsFormat.formatToParts(date).map((x) => [x.type, x.value]))
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second }
}

/** Abstand der Ortszeit zu UTC in Millisekunden. */
function offsetAt(date: Date) {
  const p = localParts(date)
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(date.getTime() / 1000) * 1000
}

/** Zeitpunkt zu einer Ortszeit; `day` darf ueber den Monat hinauslaufen. */
export function zoned(year: number, month: number, day: number, hour = 0, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute)
  const first = new Date(wall - offsetAt(new Date(wall)))
  return new Date(wall - offsetAt(first))
}

/** Kalendertag (YYYY-MM-DD) in der Zeitzone des Teams. */
export function dayOf(value: Date | string) {
  if (!value) return ''
  const p = localParts(value instanceof Date ? value : new Date(value))
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

/**
 * Zeitstempel: Ortszeit auf die Sekunde mit Abstand zu UTC, z. B.
 * 2026-11-27T09:04:39+01:00 - gut lesbar und trotzdem eindeutig.
 */
export function stamp(date: Date) {
  const p = localParts(date)
  const offset = Math.round(offsetAt(date) / 60000)
  const sign = offset < 0 ? '-' : '+'
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}:${pad(p.second)}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
}

/** Wochentag eines Kalendertags (0 = Sonntag). */
const weekdayOf = (year: number, month: number, day: number) => new Date(Date.UTC(year, month - 1, day)).getUTCDay()

/**
 * Fenster der Runde mit Schluss am Kalendertag `id` (YYYY-MM-DD, ein Freitag).
 * Das Meeting ist der eingestellte Wochentag innerhalb dieser Woche.
 */
export function roundWindow(id: string, meeting: MeetingTime = DEFAULT_MEETING_TIME): RoundWindow {
  const [year, month, day] = id.split('-').map(Number)
  const { hour } = RULES.weekEnd
  const end = zoned(year, month, day, hour)
  const start = zoned(year, month, day - 7, hour)
  let back = (weekdayOf(year, month, day) - meeting.weekday + 7) % 7
  let meetingAt = zoned(year, month, day - back, meeting.hour, meeting.minute)
  if (meetingAt > end) meetingAt = zoned(year, month, day - (back += 7), meeting.hour, meeting.minute)
  return { id, start, end, meetingAt }
}

/** Die Runde, die zu einem Zeitpunkt laeuft: bis zum naechsten Wochenschluss. */
export function roundAt(now: Date, meeting: MeetingTime = DEFAULT_MEETING_TIME) {
  const p = localParts(now)
  const ahead = (RULES.weekEnd.weekday - weekdayOf(p.year, p.month, p.day) + 7) % 7
  let end = zoned(p.year, p.month, p.day + ahead, RULES.weekEnd.hour)
  if (end <= now) end = zoned(p.year, p.month, p.day + ahead + 7, RULES.weekEnd.hour)
  return roundWindow(dayOf(end), meeting)
}

// Proberunden startet der Besitzer von Hand. Ihre ID traegt den Startzeitpunkt,
// damit sich das Fenster auch spaeter noch daraus ergibt.
const TRIAL_PREFIX = 'probe-'

export const isTrial = (id: string) => String(id).startsWith(TRIAL_PREFIX)
export const trialId = (now: Date) => TRIAL_PREFIX + now.getTime().toString(36)

/** Gueltige Runden-ID: Kalendertag des Wochenschlusses oder eine Proberunde. */
export const isRoundId = (id: string) => /^\d{4}-\d{2}-\d{2}$/.test(id) || (isTrial(id) && Number.isFinite(parseInt(id.slice(TRIAL_PREFIX.length), 36)))

/** Fenster einer Proberunde: ab dem Start, ohne Warten aufs Meeting, hoechstens RULES.trialHours. */
export function trialWindow(id: string): RoundWindow {
  const start = new Date(parseInt(id.slice(TRIAL_PREFIX.length), 36))
  return { id, start, end: new Date(start.getTime() + RULES.trialHours * 3_600_000), meetingAt: start, trial: true }
}
