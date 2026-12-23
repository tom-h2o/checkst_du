// Anmeldung bei Google mit dem Service-Account: fuer die Aussprache (tts.ts)
// und die einmalige Uebernahme der Daten aus dem Google Sheet (sheet.ts).
import { createSign } from 'node:crypto'
import { ConfigError } from './db.js'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'

interface ServiceAccount {
  client_email: string
  private_key: string
}

function serviceAccount(): ServiceAccount {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!raw) throw new ConfigError('GOOGLE_SERVICE_ACCOUNT_JSON fehlt.')
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')
  let json: Partial<ServiceAccount>
  try {
    json = JSON.parse(text)
  } catch {
    throw new ConfigError('GOOGLE_SERVICE_ACCOUNT_JSON ist kein gueltiges JSON (roh oder Base64).')
  }
  if (!json.client_email || !json.private_key) {
    throw new ConfigError('GOOGLE_SERVICE_ACCOUNT_JSON enthaelt weder client_email noch private_key.')
  }
  return json as ServiceAccount
}

const b64url = (input: string) => Buffer.from(input).toString('base64url')

const cachedTokens = new Map<string, { value: string; exp: number }>() // je Berechtigung (scope) ein Token

/** Zugriffstoken des Service-Accounts fuer die angegebene Berechtigung. */
export async function accessToken(scope: string) {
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
  const json = await res.json().catch(() => ({})) as { access_token: string; expires_in?: number; error?: string; error_description?: string }
  if (!res.ok) {
    throw new Error(`Google-Anmeldung fehlgeschlagen (${res.status}): ${json.error_description || json.error || ''}`)
  }
  cachedTokens.set(scope, { value: json.access_token, exp: now + (json.expires_in || 3600) })
  return json.access_token
}
