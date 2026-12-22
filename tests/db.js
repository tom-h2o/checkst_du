// Test-Datenbank: ein echtes Postgres im Arbeitsspeicher (PGlite). Benutzen die
// Tests und der Dev-Server ohne DATABASE_URL (vite.config.js).
import { PGlite } from '@electric-sql/pglite'
import { getStore } from '../api/_lib/store.js'
import { TABLES } from '../api/_lib/tables.js'

/** Zeitgrenze fuers Starten in beforeAll: Auf GitHub dauert das mehrere Sekunden. */
export const DB_START_MS = 60_000

/** Startet die Datenbank und stellt sie der App bereit (api/_lib/db.js). */
export async function openTestDb() {
  const lite = await PGlite.create()
  globalThis.__checkstduDb = {
    query: (sql, params) => lite.query(sql, params),
    transaction: (run) => lite.transaction((tx) => run({ query: (sql, params) => tx.query(sql, params) })),
  }
  return globalThis.__checkstduDb
}

/** Frisch eingerichtete Datenbank mit der Startliste; `users`: Namen, der Besitzer zuerst. */
export async function freshStore(users = ['Ich']) {
  const db = globalThis.__checkstduDb ?? (await openTestDb())
  const { rows } = await db.query("select tablename from pg_tables where schemaname = 'public'")
  if (rows.length) await db.query(`truncate ${Object.keys(TABLES).map((name) => `"${name}"`).join(', ')} restart identity`)
  else await getStore().load('users') // legt die Tabellen an und fuellt sie
  const store = getStore()
  if (rows.length) await store.save('words', await startWords())
  await db.query('delete from users')
  await store.save('users', users.map((name, i) => ({ name, code: i === 0 ? '' : `${name.toLowerCase()}-code-1`, owner: i === 0 })))
  return store
}

let words = null
async function startWords() {
  if (!words) {
    const [{ JUGENDWOERTER }, { slangFromRow }] = await Promise.all([import('../api/_lib/jugendwoerter.js'), import('../api/_lib/rows.js')])
    words = JUGENDWOERTER.map(slangFromRow)
  }
  return words
}

/** Alle Datensaetze einer Tabelle. */
export const all = async (store, name) => (await store.load(name))[name]
