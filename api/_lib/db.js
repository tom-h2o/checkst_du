// Verbindung zur Postgres-Datenbank (Neon). Auf Vercel nennt DATABASE_URL die
// Datenbank; lokal und in Tests laeuft stattdessen ein Postgres im
// Arbeitsspeicher (PGlite), das vite.config.js bzw. tests/db.js bereitstellt.
import { attachDatabasePool } from '@vercel/functions'
import pg from 'pg'

export class ConfigError extends Error {}

/** Laeuft die App mit der Test-Datenbank im Speicher? */
export const isMock = () => Boolean(globalThis.__checkstduDb)

let pool = null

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

const pooled = {
  query: (sql, params) => (pool ?? connect()).query(sql, params),
  async transaction(run) {
    const client = await (pool ?? connect()).connect()
    let broken
    try {
      await client.query('begin')
      const result = await run({ query: (sql, params) => client.query(sql, params) })
      await client.query('commit')
      return result
    } catch (err) {
      // Laesst sich nicht zurueckrollen? Dann ist die Verbindung hin und wird verworfen.
      await client.query('rollback').catch((e) => (broken = e))
      throw err
    } finally {
      client.release(broken)
    }
  },
}

export const getDb = () => globalThis.__checkstduDb ?? pooled
