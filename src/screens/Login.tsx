import { useState, type FormEvent } from 'react'
import { login, useStore } from '../lib/store.js'
import { Button, Spinner } from '../components/ui.jsx'

export default function Login() {
  const authError = useStore((s) => s.authError)
  const sync = useStore((s) => s.sync)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!password || busy) return
    setBusy(true)
    await login(password)
    setBusy(false)
  }

  const message = authError || (sync.status !== 'idle' ? sync.message : '')

  return (
    <form onSubmit={submit} className="pt-safe pb-safe mx-auto flex h-full max-w-sm flex-col justify-center gap-6 px-6">
      <div>
        <h1 className="font-serif text-4xl font-semibold tracking-tight">Checkst du?</h1>
        <p className="mt-2 text-ink-2">Jugendwörter mit Erklärung und Beispielen, zum Wiederholen.</p>
      </div>
      <label className="block">
        <span className="mb-2 block text-sm font-medium text-ink-2">Zugangscode</span>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          autoFocus
          className="h-12 w-full rounded-2xl border border-line bg-surface px-4 text-base outline-none focus:border-accent"
        />
      </label>
      {message && (
        <p role="alert" className="rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">
          {message}
        </p>
      )}
      <Button type="submit" disabled={!password || busy}>
        {busy ? <Spinner /> : 'Anmelden'}
      </Button>
      <p className="text-sm text-ink-3">
        {'Deinen Zugangscode bekommst du von der Person, die dich eingeladen hat.'}
      </p>
    </form>
  )
}
