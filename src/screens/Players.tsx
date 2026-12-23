import { useEffect, useState } from 'react'
import { api, needsNetText } from '../lib/api.js'
import type { User, UsersResponse } from '../lib/types.js'
import { loadGame, refresh } from '../lib/store.js'
import { Button, Spinner } from '../components/ui.jsx'

/**
 * Adresse fuer Einladungen: immer die eigene Domain, egal unter welcher
 * Adresse der Besitzer die App gerade offen hat. VITE_APP_URL (Vercel) kann
 * sie ueberschreiben; lokal beim Entwickeln gilt die Adresse des Dev-Servers.
 */
export const APP_URL = (import.meta.env.VITE_APP_URL || (import.meta.env.PROD ? 'https://checkstdu.040labs.de' : window.location.origin)).replace(/\/+$/, '')

/** Einladungslink: meldet beim Oeffnen direkt an (siehe loginFromLink in lib/store.ts). */
export const inviteLink = (code: string) => `${APP_URL}/?code=${encodeURIComponent(code)}`

const inviteText = (name: string, code: string) =>
  `Hallo ${name}, hier ist dein Zugang zu „Checkst du?“ – unserem Meeting-Spiel:\n${inviteLink(code)}\n\n` +
  `Der Link meldet dich direkt an. Falls die App nach dem Anmelden fragt (z. B. wenn du sie auf dem iPhone zum Home-Bildschirm hinzufügst), gib diesen Code ein: ${code}`

type PlayerAction = 'add' | 'reset' | 'remove'

/**
 * Mitspieler verwalten - nur fuer den Besitzer: Person hinzufuegen, Einladung
 * teilen, neuen Code erzeugen, Person entfernen. Nur fuer den Besitzer.
 */
export default function Players() {
  const [users, setUsers] = useState<User[] | null>(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fresh, setFresh] = useState<{ name: string; action: PlayerAction } | null>(null) // gerade angelegt oder neuer Code - Teilen hervorheben
  const [confirm, setConfirm] = useState<{ name: string; action: 'reset' | 'remove' } | null>(null)
  const [shared, setShared] = useState('')

  useEffect(() => {
    api<UsersResponse>('users')
      .then((r) => setUsers(r.users))
      .catch((err) => setError(needsNetText(err)))
  }, [])

  async function run(body: { action: PlayerAction; name: string }, then?: () => void) {
    setBusy(true)
    setError('')
    try {
      const r = await api<UsersResponse>('users', { method: 'POST', body })
      setUsers(r.users)
      setFresh(r.changed ? { name: r.changed.name, action: body.action } : null)
      then?.()
      // Mitspielerliste und Rangliste in der App nachziehen
      refresh()
      loadGame()
    } catch (err) {
      setError(needsNetText(err))
    } finally {
      setBusy(false)
      setConfirm(null)
    }
  }

  async function share(user: User) {
    const text = inviteText(user.name, user.code)
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Checkst du?', text })
      } else {
        await navigator.clipboard.writeText(text)
        setShared(user.name)
        setTimeout(() => setShared(''), 2500)
      }
    } catch (err) {
      // Teilen abgebrochen - kein Fehler. Ohne Zwischenablage den Text zum Abschreiben zeigen.
      if ((err as Error | undefined)?.name !== 'AbortError') window.prompt('Einladung kopieren:', text)
    }
  }

  if (!users) {
    return error ? <p role="alert" className="text-sm text-bad">{error}</p> : <div className="py-3 text-ink-3"><Spinner /></div>
  }

  return (
    <div>
      <ul className="divide-y divide-line">
        {users.map((u) => (
          <li key={u.name} className="py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{u.name}{u.owner && <span className="font-normal text-ink-3"> · du</span>}</p>
                <p className="truncate text-sm text-ink-3">
                  {u.owner ? 'Anmeldung mit dem App-Passwort' : <>Code: <span className="font-mono text-ink-2">{u.code}</span></>}
                </p>
              </div>
              {!u.owner && (
                <Button variant={fresh?.name === u.name ? 'primary' : 'secondary'} className="min-h-11 shrink-0 px-4 text-sm" onClick={() => share(u)}>
                  {shared === u.name ? 'Kopiert ✓' : 'Einladen'}
                </Button>
              )}
            </div>
            {fresh?.name === u.name && (
              <p className="mt-2 rounded-2xl bg-accent-soft px-3 py-2 text-sm">
                {fresh.action === 'add'
                  ? `${u.name} ist angelegt. Schick die Einladung – sie enthält Link und Code.`
                  : `Neuer Code für ${u.name}. Der alte gilt nicht mehr – schick die neue Einladung.`}
              </p>
            )}
            {!u.owner && (
              confirm?.name === u.name ? (
                <div className="mt-2 rounded-2xl bg-raised p-3">
                  <p className="text-sm text-ink-2">
                    {confirm.action === 'reset'
                      ? `Neuen Code für ${u.name} erzeugen? Der alte gilt sofort nicht mehr – ${u.name} braucht dann die neue Einladung.`
                      : `${u.name} entfernen? ${u.name} kann sich dann nicht mehr anmelden. Lernstand und Punkte bleiben gespeichert.`}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button variant="outline" className="min-h-11 text-sm" disabled={busy} onClick={() => setConfirm(null)}>Abbrechen</Button>
                    <Button className="min-h-11 text-sm" disabled={busy} onClick={() => run({ action: confirm.action, name: u.name })}>
                      {busy ? <Spinner /> : confirm.action === 'reset' ? 'Neuer Code' : 'Entfernen'}
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="mt-1 flex gap-4">
                  <button type="button" disabled={busy} onClick={() => setConfirm({ name: u.name, action: 'reset' })} className="py-1.5 text-sm font-medium text-accent">
                    Neuer Code
                  </button>
                  <button type="button" disabled={busy} onClick={() => setConfirm({ name: u.name, action: 'remove' })} className="py-1.5 text-sm font-medium text-ink-2">
                    Entfernen
                  </button>
                </div>
              )
            )}
          </li>
        ))}
      </ul>

      <form
        className="mt-3 flex gap-2 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (name.trim()) run({ action: 'add', name }, () => setName(''))
        }}
      >
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
          aria-label="Name der neuen Person"
          maxLength={24}
          autoCapitalize="words"
          className="h-12 min-w-0 flex-1 rounded-2xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"
        />
        <Button type="submit" className="shrink-0" disabled={busy || !name.trim()}>
          {busy ? <Spinner /> : 'Hinzufügen'}
        </Button>
      </form>
      {error && <p role="alert" className="mt-2 text-sm text-bad">{error}</p>}
    </div>
  )
}
