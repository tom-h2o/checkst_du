// Die Tabellen der App. Spaltennamen entsprechen den Feldern im Code
// (wordId -> word_id). Jede Tabelle hat zusaetzlich "nr" fuer die Reihenfolge
// des Anlegens.
//
// Typen:  text, int, real, bool
//         list   Liste von Texten
//         day    Kalendertag, im Code "2026-11-27"
//         stamp  Zeitpunkt, im Code Ortszeit auf die Sekunde (siehe rounds.ts)
//         time   Zeitpunkt, im Code UTC auf die Millisekunde
// Leere Zeitangaben sind im Code '' und in der Datenbank null.
import type { ChallengeStatus, DayEntry, FeedbackKind, FeedbackStatus, ProgressEntry, ProposalRow, User, WordRow } from '../../src/lib/types.js'
import { stamp } from './rounds.js'

export interface Challenge {
  id: string
  round: string
  player: string
  wordId: string
  word: string
  status: ChallengeStatus
  started: string
  done: string
  options: string[]
  redraws: number
  chosen: string
  redrawn: string
  voided: boolean
}
export interface Tip {
  challengeId: string
  round: string
  player: string
  wordId: string
  word: string
  time: string
  voided: boolean
}
export interface FeedbackRow {
  id: string
  at: string
  user: string
  kind: FeedbackKind
  text: string
  device: string
  version: string
  status: FeedbackStatus
  reply: string
  replyAt: string
  votes: string[]
  changedAt: string
}
export interface Setting {
  key: string
  value: string
}

/** Ein Datensatz je Tabelle, so wie ihn der Code sieht. */
export interface Tables {
  words: WordRow
  users: User
  progress: ProgressEntry & { user: string }
  days: DayEntry & { user: string }
  settings: Setting
  challenges: Challenge
  tips: Tip
  feedback: FeedbackRow
  proposals: ProposalRow
}
export type TableName = keyof Tables

// Welche Spaltentypen zu einem Feld passen: Eine Liste kann z. B. keine Zahl sein.
type ColumnFor<T> = T extends string[] ? 'list' : T extends boolean ? 'bool' : T extends number ? 'int' | 'real' : 'text' | 'day' | 'stamp' | 'time'
type ColumnType = 'text' | 'int' | 'real' | 'bool' | 'list' | 'day' | 'stamp' | 'time'

interface Table<R> {
  key: (keyof R & string)[]
  columns: { [F in keyof R]-?: ColumnFor<R[F]> }
}

// Jedes Feld aus `Tables` braucht hier seine Spalte - sonst meldet es die Typpruefung.
export const TABLES: { [N in TableName]: Table<Tables[N]> } = {
  words: {
    key: ['id'],
    columns: {
      id: 'text', term: 'text', meaning: 'text', note: 'text', ex: 'text', exGloss: 'text',
      topic: 'text', year: 'text', flag: 'text', similar: 'list',
    },
  },
  // Wer die App benutzen darf. Der Besitzer meldet sich mit APP_PASSWORD an, sein Code ist leer.
  users: { key: ['name'], columns: { name: 'text', code: 'text', owner: 'bool' } },
  // Lernstand je Person, Wort und Richtung (W-B, B-W)
  progress: {
    key: ['user', 'id', 'dir'],
    columns: {
      user: 'text', id: 'text', dir: 'text', interval: 'real', ef: 'real', reps: 'int', due: 'day', last: 'text',
      errors: 'int', mode: 'text', total: 'int', correct: 'int', ts: 'time', word: 'text',
    },
  },
  // Tageswerte je Person
  days: { key: ['user', 'date'], columns: { user: 'text', date: 'day', reviews: 'int', correct: 'int', newCards: 'int' } },
  // Erinnerung, Push-Abos, Wortpool und Meeting-Termin des Spiels
  settings: { key: ['key'], columns: { key: 'text', value: 'text' } },
  // Meeting-Spiel: wer in welcher Runde welches Wort unterbringen will. Den Stand
  // der Runden rechnet die App daraus. "voided": Runde wurde neu gestartet.
  challenges: {
    key: ['id'],
    columns: {
      id: 'text', round: 'text', player: 'text', wordId: 'text', word: 'text', status: 'text', started: 'stamp', done: 'stamp',
      options: 'list', redraws: 'int', chosen: 'stamp', redrawn: 'stamp', voided: 'bool',
    },
  },
  // Je Challenge und Person ein Tipp
  tips: {
    key: ['challengeId', 'player'],
    columns: { challengeId: 'text', round: 'text', player: 'text', wordId: 'text', word: 'text', time: 'stamp', voided: 'bool' },
  },
  feedback: {
    key: ['id'],
    columns: {
      id: 'text', at: 'stamp', user: 'text', kind: 'text', text: 'text', device: 'text', version: 'text',
      status: 'text', reply: 'text', replyAt: 'stamp', votes: 'list', changedAt: 'stamp',
    },
  },
  // Wortvorschlaege; angenommene stehen mit wordId auch in "words"
  proposals: {
    key: ['id'],
    columns: {
      id: 'text', at: 'stamp', user: 'text', term: 'text', meaning: 'text', note: 'text', ex: 'text', exGloss: 'text',
      topic: 'text', flag: 'text', claude: 'bool', status: 'text', reason: 'text', decidedAt: 'stamp', wordId: 'text',
    },
  },
}

/** Schluessel und Spalten einer Tabelle ohne den genauen Typ ihrer Felder. */
export const tableOf = (name: TableName) => TABLES[name] as { key: string[]; columns: Record<string, ColumnType> }

const INDEXES: Partial<Record<TableName, string[]>> = {
  users: [
    `create unique index if not exists users_name_unique on {users} (lower(name))`,
    `create unique index if not exists users_code_unique on {users} (code) where code <> ''`,
    `create unique index if not exists users_one_owner on {users} (owner) where owner`,
  ],
}

const SQL_TYPES: Record<ColumnType, string> = {
  text: "text not null default ''",
  int: 'integer not null default 0',
  real: 'double precision not null default 0',
  bool: 'boolean not null default false',
  list: "text[] not null default '{}'",
  day: 'date',
  stamp: 'timestamptz',
  time: 'timestamptz',
}

export const column = (field: string) => field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
export const quoted = (field: string) => `"${column(field)}"`

/** Befehle, die fehlende Tabellen und Spalten anlegen; Vorhandenes bleibt. */
export function createStatements(name: TableName, ref: (name: TableName) => string) {
  const { key, columns } = tableOf(name)
  const defs = Object.entries(columns).map(([field, type]) => `${quoted(field)} ${SQL_TYPES[type]}`)
  return [
    `create table if not exists ${ref(name)} (nr bigint generated always as identity, ${defs.join(', ')}, primary key (${key.map(quoted).join(', ')}))`,
    `alter table ${ref(name)} ${defs.map((def) => `add column if not exists ${def}`).join(', ')}`,
    ...(INDEXES[name] ?? []).map((sql) => sql.replace(`{${name}}`, ref(name))),
  ]
}

// Postgres speichert kein NUL-Zeichen in Texten.
const str = (v: unknown) => String(v ?? '').replaceAll('\0', '')
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const time = (v: unknown) => (v && Number.isFinite(Date.parse(String(v))) ? new Date(String(v)).toISOString() : null)

const WRITE: Record<ColumnType, (v: unknown) => unknown> = {
  text: str,
  int: (v) => Math.round(num(v)),
  real: num,
  bool: Boolean,
  list: (v) => ((v ?? []) as unknown[]).map(str),
  day: (v) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) && time(v)?.startsWith(str(v)) ? v : null),
  stamp: time,
  time,
}

const READ: Partial<Record<ColumnType, (v: unknown) => unknown>> = {
  day: (v) => v ?? '',
  stamp: (v) => (v ? stamp(new Date(String(v))) : ''),
  time: (v) => (v ? new Date(String(v)).toISOString() : ''),
}

/** Objekt der App -> Datensatz (JSON) fuer die Datenbank. */
export const toRecord = <N extends TableName>(name: N, row: Partial<Tables[N]>) => {
  const values = row as Record<string, unknown>
  return Object.fromEntries(Object.entries(tableOf(name).columns).map(([field, type]) => [column(field), WRITE[type](values[field])]))
}

/** Datensatz aus der Datenbank -> Objekt der App. */
export const fromRecord = <N extends TableName>(name: N, record: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(tableOf(name).columns).map(([field, type]) => {
    const value = record[column(field)]
    return [field, READ[type]?.(value) ?? value]
  })) as unknown as Tables[N]
