// Aufrufe der eigenen Serverless-Funktionen unter /api.
import type { ClaudeAction, ClaudeResults } from './types.js'

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

let password = ''
export const setPassword = (value: string) => (password = value || '')

/** Text eines Fehlers fuer die Anzeige. */
export const errorText = (err: unknown) => (err as Error).message

/** Wie errorText, aber ohne Netz mit einem Hinweis, was fehlt. */
export const needsNetText = (err: unknown) =>
  err instanceof ApiError && err.code === 'offline' ? 'Dafür brauchst du eine Internetverbindung.' : errorText(err)

/** `T` ist die Form der Antwort, siehe lib/types.ts. */
export async function api<T>(path: string, { method = 'GET', body, timeout = 20000 }: { method?: string; body?: unknown; timeout?: number } = {}): Promise<T> {
  let res: Response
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

export const claude = <A extends ClaudeAction>(action: A, payload: Record<string, unknown>, timeout = 30000) =>
  api<ClaudeResults[A]>('claude', { method: 'POST', body: { action, ...payload }, timeout })
