// Verbindung zur Postgres-Datenbank (Neon). Auf Vercel nennt DATABASE_URL die
// Datenbank; lokal und in Tests laeuft stattdessen ein Postgres im
// Arbeitsspeicher (PGlite), das vite.config.ts bzw. tests/db.ts bereitstellt.
import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'

type Row = Record<string, unknown>

/** Eine Verbindung, die Abfragen ausfuehrt - auch innerhalb einer Transaktion. */
export interface Queryable {
  query<R = Row>(sql: string, params?: unknown[]): Promise<{ rows: R[] }>
}
export interface Database extends Queryable {
  transaction<T>(run: (tx: Queryable) => Promise<T>): Promise<T>
}

declare global {
  /** Test-Datenbank im Arbeitsspeicher (tests/db.ts). */
  var __checkstduDb: Database | undefined
}

export class ConfigError extends Error {}

/** Laeuft die App mit der Test-Datenbank im Speicher? */
export const isMock = () => Boolean(globalThis.__checkstduDb)

let pool: pg.Pool | null = null

function connect() {
  const url = process.env.DATABASE_URL
  if (!url) throw new ConfigError('DATABASE_URL fehlt. Verbinde in Vercel unter „Storage“ eine Neon-Datenbank mit dem Projekt.')
  // Neon schreibt sslmode=require. pg prueft das Zertifikat dann ebenso wie bei
  // verify-full, warnt aber bei jedem Start.
  pool = new pg.Pool({ connectionString: url.replace('sslmode=require', 'sslmode=verify-full'), max: 5, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10_000 })
  // Ohne diesen Zuhoerer beendet eine getrennte Leerlauf-Verbindung den Prozess.
  pool.on('error', (err) => console.error('Datenbank-Verbindung getrennt:', err.message))
  attachDatabasePool(pool)
  return pool
}

// Die Form der Zeilen legt die Abfrage fest; pg selbst kennt sie nicht.
const queryable = (source: pg.Pool | pg.PoolClient): Queryable => ({
  query: async <R>(sql: string, params?: unknown[]) => ({ rows: (await source.query(sql, params)).rows as R[] }),
})

const pooled: Database = {
  query: (sql, params) => queryable(pool ?? connect()).query(sql, params),
  async transaction(run) {
    const client = await (pool ?? connect()).connect()
    let broken: Error | undefined
    try {
      await client.query('begin')
      const result = await run(queryable(client))
      await client.query('commit')
      return result
    } catch (err) {
      // Laesst sich nicht zurueckrollen? Dann ist die Verbindung hin und wird verworfen.
      await client.query('rollback').catch((e: Error) => (broken = e))
      throw err
    } finally {
      client.release(broken)
    }
  },
}

export const getDb = (): Database => globalThis.__checkstduDb ?? pooled
