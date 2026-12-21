// Anmeldung bei Google mit dem Service-Account: fuer die Aussprache (tts.js)
// und die einmalige Uebernahme der Daten aus dem Google Sheet (sheet.js).
import { createSign } from 'node:crypto'
import { ConfigError } from './db.js'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'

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
export async function accessToken(scope) {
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
