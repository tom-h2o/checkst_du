// Aufrufe der eigenen Serverless-Funktionen unter /api.

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

let password = ''
export const setPassword = (value) => (password = value || '')

export async function api(path, { method = 'GET', body, timeout = 20000 } = {}) {
  let res
  try {
    res = await fetch(`/api/${path}`, {
      method,
      headers: {
        ...(password ? { authorization: `Bearer ${password}` } : {}),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeout),
    })
  } catch {
    throw new ApiError(0, 'offline', 'Keine Verbindung zum Server.')
  }
  const json = await res.json().catch(() => null)
  if (!res.ok || !json) {
    throw new ApiError(res.status, json?.error || 'server', json?.message || `Serverfehler ${res.status}`)
  }
  return json
}

export const claude = (action, payload, timeout = 30000) => api('claude', { method: 'POST', body: { action, ...payload }, timeout })
