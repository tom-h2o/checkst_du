// Die Tabellen der App. Spaltennamen entsprechen den Feldern im Code
// (wordId -> word_id). Jede Tabelle hat zusaetzlich "nr" fuer die Reihenfolge
// des Anlegens.
//
// Typen:  text, int, real, bool
//         list   Liste von Texten
//         day    Kalendertag, im Code "2026-11-27"
//         stamp  Zeitpunkt, im Code Ortszeit auf die Sekunde (siehe rounds.js)
//         time   Zeitpunkt, im Code UTC auf die Millisekunde
// Leere Zeitangaben sind im Code '' und in der Datenbank null.
import { stamp } from './rounds.js'

export const TABLES = {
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

const INDEXES = {
  users: [
    `create unique index if not exists users_name_unique on {users} (lower(name))`,
    `create unique index if not exists users_code_unique on {users} (code) where code <> ''`,
    `create unique index if not exists users_one_owner on {users} (owner) where owner`,
  ],
}

const SQL_TYPES = {
  text: "text not null default ''",
  int: 'integer not null default 0',
  real: 'double precision not null default 0',
  bool: 'boolean not null default false',
  list: "text[] not null default '{}'",
  day: 'date',
  stamp: 'timestamptz',
  time: 'timestamptz',
}

export const column = (field) => field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)
export const quoted = (field) => `"${column(field)}"`

/** Befehle, die fehlende Tabellen und Spalten anlegen; Vorhandenes bleibt. */
export function createStatements(name, ref) {
  const { key, columns } = TABLES[name]
  const defs = Object.entries(columns).map(([field, type]) => `${quoted(field)} ${SQL_TYPES[type]}`)
  return [
    `create table if not exists ${ref(name)} (nr bigint generated always as identity, ${defs.join(', ')}, primary key (${key.map(quoted).join(', ')}))`,
    `alter table ${ref(name)} ${defs.map((def) => `add column if not exists ${def}`).join(', ')}`,
    ...(INDEXES[name] ?? []).map((sql) => sql.replace(`{${name}}`, ref(name))),
  ]
}

// Postgres speichert kein NUL-Zeichen in Texten.
const str = (v) => String(v ?? '').replaceAll('\0', '')
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const time = (v) => (v && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null)

const WRITE = {
  text: str,
  int: (v) => Math.round(num(v)),
  real: num,
  bool: Boolean,
  list: (v) => (v ?? []).map(str),
  day: (v) => (/^\d{4}-\d{2}-\d{2}$/.test(str(v)) && time(v)?.startsWith(v) ? v : null),
  stamp: time,
  time,
}

const READ = {
  day: (v) => v ?? '',
  stamp: (v) => (v ? stamp(new Date(v)) : ''),
  time: (v) => (v ? new Date(v).toISOString() : ''),
}

/** Objekt der App -> Datensatz (JSON) fuer die Datenbank. */
export const toRecord = (name, row) =>
  Object.fromEntries(Object.entries(TABLES[name].columns).map(([field, type]) => [column(field), WRITE[type](row[field])]))

/** Datensatz aus der Datenbank -> Objekt der App. */
export const fromRecord = (name, record) =>
  Object.fromEntries(Object.entries(TABLES[name].columns).map(([field, type]) => {
    const value = record[column(field)]
    return [field, READ[type] ? READ[type](value) : value]
  }))
