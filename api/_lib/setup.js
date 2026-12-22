// Erster Start: legt die Tabellen an und fuellt sie. Ist noch ein Google Sheet
// eingerichtet (die App speicherte bis Dezember 2026 dort), uebernimmt sie
// dessen Daten; sonst beginnt sie mit der Startliste. Das Sheet wird nur
// gelesen und bleibt, wie es ist.
import { isMock } from './db.js'
import { JUGENDWOERTER } from './jugendwoerter.js'
import { slangFromRow } from './rows.js'
import { fromSheet, readSheet, sheetConfigured } from './sheet.js'
import { TABLES, createStatements } from './tables.js'

/** Lokale Mitspieler zum Ausprobieren: MOCK_USERS="Tom:APP-PASSWORT,Anna:anna-code". */
function startUsers() {
  const list = String(isMock() ? process.env.MOCK_USERS ?? '' : '').split(',').map((e) => e.split(':').map((p) => p.trim())).filter((e) => e[0] && e[1])
  if (list.length === 0) return [{ name: process.env.OWNER_NAME?.trim() || 'Ich', code: '', owner: true }]
  return list.map(([name, code], i) => ({ name, code: i === 0 ? '' : code, owner: i === 0 }))
}

const startData = () => ({ words: JUGENDWOERTER.map(slangFromRow), users: startUsers() })

export async function setup(db, { schema, ref, storeFor }, { read = sheetConfigured() ? readSheet : null } = {}) {
  await db.transaction(async (tx) => {
    // Starten mehrere Server zugleich, richtet nur einer ein.
    await tx.query('select pg_advisory_xact_lock(hashtext($1))', [`${schema}:einrichten`])
    if (schema !== 'public') await tx.query(`create schema if not exists "${schema}"`)
    for (const name of Object.keys(TABLES)) {
      for (const sql of createStatements(name, ref)) await tx.query(sql)
    }
    const { rows } = await tx.query(`select exists (select 1 from ${ref('users')}) as filled`)
    if (rows[0].filled) return

    // Scheitert das Lesen, wird alles zurueckgerollt: lieber eine Fehlermeldung
    // als eine App, die ohne die bisherigen Daten von vorn beginnt.
    const data = read ? fromSheet(await read()) : startData()
    // Vorschau-Versionen duerfen niemandem Nachrichten schicken.
    if (schema !== 'public' && data.settings) data.settings = data.settings.filter((s) => !s.key.startsWith('push_abo_'))
    const store = storeFor(tx)
    for (const [name, list] of Object.entries(data)) await store.save(name, list)
    console.log('Datenbank eingerichtet:', JSON.stringify({ schema, quelle: read ? 'Google Sheet' : 'Startliste', ...Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])) }))
  })
}
