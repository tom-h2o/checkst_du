// Zugriff auf die Daten der App. Kennt nur vier Dinge: laden, speichern,
// entfernen und "eins nach dem anderen" (locked). Was die Tabellen enthalten,
// steht in tables.js.
import { getDb } from './db.js'
import { setup } from './setup.js'
import { TABLES, fromRecord, quoted, toRecord } from './tables.js'

export { ConfigError, isMock } from './db.js'

/**
 * Vorschau-Versionen auf Vercel arbeiten in einem eigenen Bereich derselben
 * Datenbank: Ausprobieren darf die echten Daten nie veraendern.
 */
export const schemaName = () => (process.env.VERCEL_ENV === 'preview' ? 'vorschau' : 'public')
const ref = (name) => `"${schemaName()}"."${name}"`

// 42P01 Tabelle fehlt, 42703 Spalte fehlt, 3F000 Bereich fehlt
const NOT_SET_UP = new Set(['42P01', '42703', '3F000'])

/**
 * Fuehrt `run` direkt aus. Nur wenn Tabellen fehlen (erster Start, neue
 * Version), legt setup() sie an und `run` laeuft noch einmal.
 */
async function withTables(db, run) {
  try {
    return await run()
  } catch (err) {
    if (!NOT_SET_UP.has(err.code)) throw err
    await setup(db, { schema: schemaName(), ref, storeFor })
    return run()
  }
}

/** Die Zugriffe ueber eine Verbindung `q` - einzeln oder innerhalb einer Transaktion. */
function storeFor(q) {
  return {
    /**
     * Laedt ganze Tabellen mit einer einzigen Abfrage, in der Reihenfolge des Anlegens.
     * @param {...(string | [string, object])} wanted  Tabelle oder [Tabelle, { Feld: Wert }]
     * @returns {Promise<Record<string, object[]>>}
     */
    async load(...wanted) {
      const params = []
      const parts = wanted.map((entry) => {
        const [name, filter = {}] = [entry].flat()
        const where = Object.entries(filter).map(([field, value]) => `t.${quoted(field)} = $${params.push(value)}`)
        return `(select coalesce(json_agg(t order by t.nr), '[]') from ${ref(name)} t${where.length ? ` where ${where.join(' and ')}` : ''}) as "${name}"`
      })
      const { rows } = await q.query(`select ${parts.join(', ')}`, params)
      return Object.fromEntries(Object.entries(rows[0]).map(([name, list]) => [name, list.map((r) => fromRecord(name, r))]))
    },

    /** Legt Datensaetze an oder ersetzt die mit demselben Schluessel (der letzte gilt). */
    async save(name, rows) {
      const { key, columns } = TABLES[name]
      const unique = new Map(rows.map((row) => [JSON.stringify(key.map((field) => row[field])), toRecord(name, row)]))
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

export function getStore() {
  const db = getDb()
  const direct = storeFor(db)
  const wrap = (method) => (...args) => withTables(db, () => direct[method](...args))
  return {
    load: wrap('load'),
    save: wrap('save'),
    remove: wrap('remove'),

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
          const store = storeFor(tx)
          return run({ ...store, locked: (_, inner) => inner(store) })
        }),
      ),
  }
}
