// Zugriff auf das Google Sheet ueber die Sheets-REST-API mit einem
// Service-Account. Mit MOCK_SHEET=1 wird stattdessen ein Sheet im Speicher
// benutzt (lokale Entwicklung und Tests).
import { createSign } from 'node:crypto'
import { createMockStore, mockState } from './mock.js'

const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const API = 'https://sheets.googleapis.com/v4/spreadsheets'

export class ConfigError extends Error {}

function serviceAccount() {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!raw) throw new ConfigError('GOOGLE_SERVICE_ACCOUNT_JSON fehlt.')
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')
  let json
  try {
    json = JSON.parse(text)
  } catch {
    throw new ConfigError('GOOGLE_SERVICE_ACCOUNT_JSON ist kein gueltiges JSON (roh oder Base64).')
  }
  if (!json.client_email || !json.private_key) {
    throw new ConfigError('GOOGLE_SERVICE_ACCOUNT_JSON enthaelt weder client_email noch private_key.')
  }
  return json
}

const b64url = (input) => Buffer.from(input).toString('base64url')

const cachedTokens = new Map() // je Berechtigung (scope) ein Token

/** Zugriffstoken des Service-Accounts fuer die angegebene Berechtigung. */
export async function accessToken(scope = SHEETS_SCOPE) {
  const now = Math.floor(Date.now() / 1000)
  const cached = cachedTokens.get(scope)
  if (cached && cached.exp - 60 > now) return cached.value

  const sa = serviceAccount()
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(
    JSON.stringify({ iss: sa.client_email, scope, aud: TOKEN_URL, iat: now, exp: now + 3600 }),
  )
  const signature = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(sa.private_key, 'base64url')

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${signature}`,
    }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new Error(`Google-Anmeldung fehlgeschlagen (${res.status}): ${json.error_description || json.error || ''}`)
  }
  cachedTokens.set(scope, { value: json.access_token, exp: now + (json.expires_in || 3600) })
  return json.access_token
}

const a1 = (tab, range) => `'${tab.replace(/'/g, "''")}'!${range}`

/** ID des Google Sheets */
const SHEET_ENV = 'GOOGLE_SHEET_ID'

function createGoogleStore() {
  const id = process.env[SHEET_ENV]
  if (!id) throw new ConfigError(`${SHEET_ENV} fehlt.`)

  // Google begrenzt die Anfragen pro Minute. Eine abgewiesene Anfrage (429) wurde
  // nicht ausgefuehrt und laesst sich gefahrlos wiederholen; bei Serverfehlern
  // gilt das nur fuers Lesen - ein Anhaengen koennte sonst doppelt ankommen.
  // Die Wartezeit streut, damit gleichzeitig Abgewiesene nicht gleichzeitig wiederkommen.
  const RETRY_WAIT = [500, 1500, 4000]

  async function call(path, { method = 'GET', body } = {}) {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`${API}/${id}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${await accessToken()}`,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      })
      const json = await res.json().catch(() => ({}))
      if (res.ok) return json
      const retry = res.status === 429 || (method === 'GET' && res.status >= 500)
      if (retry && attempt < RETRY_WAIT.length) {
        await new Promise((done) => setTimeout(done, RETRY_WAIT[attempt] * (1 + Math.random())))
        continue
      }
      if (res.status === 429) {
        console.error('Google Sheets: Limit erreicht', json.error?.message || '')
        throw Object.assign(new Error('Gerade sind viele gleichzeitig in der App. Versuch es in einer Minute noch einmal.'), { status: 429 })
      }
      const err = new Error(`Google Sheets ${res.status}: ${json.error?.message || res.statusText}`)
      err.status = res.status
      throw err
    }
  }

  return {
    async tabs() {
      const json = await call('?fields=sheets.properties(sheetId,title)')
      return (json.sheets || []).map((s) => ({ id: s.properties.sheetId, title: s.properties.title }))
    },

    /** Liest mehrere Bereiche; Ergebnis in der Reihenfolge der Anfrage. */
    async read(ranges) {
      if (ranges.length === 0) return []
      const query = new URLSearchParams({
        valueRenderOption: 'UNFORMATTED_VALUE',
        dateTimeRenderOption: 'FORMATTED_STRING',
      })
      for (const r of ranges) query.append('ranges', a1(r.tab, r.range))
      const json = await call(`/values:batchGet?${query}`)
      return (json.valueRanges || []).map((v) => v.values || [])
    },

    /** Schreibt Zeilenbloecke ab Spalte A der angegebenen Zeile. */
    async write(updates) {
      if (updates.length === 0) return
      await call('/values:batchUpdate', {
        method: 'POST',
        body: {
          valueInputOption: 'RAW',
          data: updates.map((u) => ({ range: a1(u.tab, `A${u.row}`), values: u.values })),
        },
      })
    },

    async append(tab, rows) {
      if (rows.length === 0) return
      const query = new URLSearchParams({ valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' })
      await call(`/values/${encodeURIComponent(a1(tab, 'A1'))}:append?${query}`, {
        method: 'POST',
        body: { values: rows },
      })
    },

    /** Leert Bereiche (z. B. alle Datenzeilen eines Blatts). */
    async clear(ranges) {
      if (ranges.length === 0) return
      await call('/values:batchClear', { method: 'POST', body: { ranges: ranges.map((r) => a1(r.tab, r.range)) } })
    },

    async deleteTabs(sheetIds) {
      if (sheetIds.length === 0) return
      await call(':batchUpdate', {
        method: 'POST',
        body: { requests: sheetIds.map((sheetId) => ({ deleteSheet: { sheetId } })) },
      })
    },

    async addTabs(titles) {
      if (titles.length === 0) return
      await call(':batchUpdate', {
        method: 'POST',
        body: { requests: titles.map((title) => ({ addSheet: { properties: { title } } })) },
      })
    },

    async renameTab(sheetId, title) {
      await call(':batchUpdate', {
        method: 'POST',
        body: {
          requests: [{ updateSheetProperties: { properties: { sheetId, title }, fields: 'title' } }],
        },
      })
    },
  }
}

export const isMock = () => process.env.MOCK_SHEET === '1'

export function getStore() {
  return isMock() ? createMockStore(mockState()) : createGoogleStore()
}
