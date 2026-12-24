// Zugriff auf die Daten der App. Kennt nur vier Dinge: laden, speichern,
// entfernen und "eins nach dem anderen" (locked). Was die Tabellen enthalten,
// steht in tables.ts.
import { getDb } from './db.js'
import { setup } from './setup.js'
import { fromRecord, quoted, tableOf, toRecord, type TableName, type Tables } from './tables.js'
import type { Database, Queryable } from './db.js'

export { ConfigError, isMock } from './db.js'

/** Nur Datensaetze, bei denen alle genannten Felder passen. */
type Filter<N extends TableName> = Partial<Tables[N]>

type Wanted = TableName | { [T in TableName]: [T, Filter<T>] }[TableName]
type NameOf<W> = W extends [infer N extends TableName, unknown] ? N : W extends TableName ? W : never
type Loaded<W extends Wanted[]> = { [T in NameOf<W[number]>]: Tables[T][] }

/** Die Zugriffe ueber eine einzelne Verbindung, siehe storeFor(). */
export interface Access {
  /** Ein Filter gilt fuer genau eine Tabelle: ['progress', { user: 'Anna' }] */
  load<W extends Wanted[]>(...wanted: W): Promise<Loaded<W>>
  save<N extends TableName>(name: N, rows: Partial<Tables[N]>[]): Promise<void>
  remove<N extends TableName>(name: N, filter: Filter<N>): Promise<void>
}
export interface Store extends Access {
  locked<T>(topic: string, run: (tx: Store) => Promise<T>): Promise<T>
}
export interface StoreContext {
  schema: string
  ref: (name: TableName) => string
  storeFor: (q: Queryable) => Access
}

/**
 * Vorschau-Versionen auf Vercel arbeiten in einem eigenen Bereich derselben
 * Datenbank: Ausprobieren darf die echten Daten nie veraendern.
 */
export const schemaName = () => (process.env.VERCEL_ENV === 'preview' ? 'vorschau' : 'public')
const ref = (name: TableName) => `"${schemaName()}"."${name}"`

// 42P01 Tabelle fehlt, 42703 Spalte fehlt, 3F000 Bereich fehlt
const NOT_SET_UP = new Set(['42P01', '42703', '3F000'])

/**
 * Fuehrt `run` direkt aus. Nur wenn Tabellen fehlen (erster Start, neue
 * Version), legt setup() sie an und `run` laeuft noch einmal.
 */
async function withTables<T>(db: Database, run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch (err) {
    if (!NOT_SET_UP.has((err as { code?: string }).code ?? '')) throw err
    await setup(db, { schema: schemaName(), ref, storeFor })
    return run()
  }
}

/** Die Zugriffe ueber eine Verbindung `q` - einzeln oder innerhalb einer Transaktion. */
function storeFor(q: Queryable): Access {
  return {
    /**
     * Laedt ganze Tabellen mit einer einzigen Abfrage, in der Reihenfolge des Anlegens.
     * `wanted`: Tabelle oder [Tabelle, { Feld: Wert }]
     */
    async load<W extends Wanted[]>(...wanted: W) {
      const params: unknown[] = []
      const parts = wanted.map((entry) => {
        const [name, filter] = Array.isArray(entry) ? entry : [entry, {}]
        const where = Object.entries(filter).map(([field, value]) => `t.${quoted(field)} = $${params.push(value)}`)
        return `(select coalesce(json_agg(t order by t.nr), '[]') from ${ref(name)} t${where.length ? ` where ${where.join(' and ')}` : ''}) as "${name}"`
      })
      const { rows } = await q.query<Record<string, Record<string, unknown>[]>>(`select ${parts.join(', ')}`, params)
      return Object.fromEntries(Object.entries(rows[0]).map(([name, list]) => [name, list.map((r) => fromRecord(name as TableName, r))])) as unknown as Loaded<W>
    },

    /** Legt Datensaetze an oder ersetzt die mit demselben Schluessel (der letzte gilt). */
    async save(name, rows) {
      const { key, columns } = tableOf(name)
      const keyOf = (row: Record<string, unknown>) => JSON.stringify(key.map((field) => row[field]))
      const unique = new Map(rows.map((row) => [keyOf(row), toRecord(name, row)]))
      if (unique.size === 0) return
      const fields = Object.keys(columns)
      const list = fields.map(quoted).join(', ')
      const update = fields.filter((f) => !key.includes(f)).map((f) => `${quoted(f)} = excluded.${quoted(f)}`)
      await q.query(
        `insert into ${ref(name)} (${list}) select ${list} from json_populate_recordset(null::${ref(name)}, $1::json)
         on conflict (${key.map(quoted).join(', ')}) do update set ${update.join(', ')}`,
        [JSON.stringify([...unique.values()])],
      )
    },

    /** Entfernt die Datensaetze, auf die alle Werte passen. */
    async remove(name, filter) {
      const fields = Object.keys(filter)
      if (fields.length === 0) throw new Error('remove() braucht eine Bedingung.')
      await q.query(`delete from ${ref(name)} where ${fields.map((f, i) => `${quoted(f)} = $${i + 1}`).join(' and ')}`, Object.values(filter))
    },
  }
}

export function getStore(): Store {
  const db = getDb()
  const direct = storeFor(db)
  return {
    load: (...wanted) => withTables(db, () => direct.load(...wanted)),
    save: (name, rows) => withTables(db, () => direct.save(name, rows)),
    remove: (name, filter) => withTables(db, () => direct.remove(name, filter)),

    /**
     * Fuehrt `run` in einer Transaktion aus, ganz oder gar nicht. Aufrufe mit
     * demselben `topic` warten aufeinander: So koennen zwei Leute nicht
     * gleichzeitig dasselbe Wort ziehen. In `run` nur den uebergebenen Store
     * benutzen und nichts Langsames tun (z. B. Push senden).
     */
    locked: (topic, run) =>
      withTables(db, () =>
        db.transaction(async (tx) => {
          await tx.query('select pg_advisory_xact_lock(hashtext($1))', [`${schemaName()}:${topic}`])
          const store: Store = { ...storeFor(tx), locked: (_, inner) => inner(store) }
          return run(store)
        }),
      ),
  }
}
