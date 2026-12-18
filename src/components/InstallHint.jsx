// "Auf den Homescreen legen": einmal als Hinweis auf der Startseite, dauerhaft
// als Abschnitt in den Einstellungen - beides nur auf dem Handy im Browser.
import { useEffect, useState } from 'react'
import {
  canInstall, dismissHint, hasInstallPrompt, hintDismissed, onInstallPromptChange, platformOf, promptInstall,
} from '../lib/install.js'
import { Button, Icon } from './ui.jsx'

/** Teilen-Symbol von Safari, damit man es in der Leiste wiedererkennt. */
function ShareIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="inline -mt-0.5">
      <path d="M12 3v12M8 7l4-4 4 4M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
    </svg>
  )
}

function useInstallPrompt() {
  const [ready, setReady] = useState(hasInstallPrompt)
  useEffect(() => onInstallPromptChange(() => setReady(hasInstallPrompt())), [])
  return ready
}

/** Was man tun muss - je nach Geraet. */
export function InstallSteps() {
  const platform = platformOf()
  const ready = useInstallPrompt()
  const [done, setDone] = useState(false)

  if (done) return <p className="text-sm text-good">Installiert – öffne Checkst du? ab jetzt über das Symbol auf dem Homescreen.</p>

  if (platform === 'android' && ready) {
    return (
      <Button className="w-full" onClick={async () => setDone(await promptInstall())}>
        App installieren
      </Button>
    )
  }

  const steps = platform === 'ios'
    ? [<>Unten in Safari auf <strong>Teilen</strong> <ShareIcon /> tippen.</>, <><strong>„Zum Home-Bildschirm“</strong> wählen und „Hinzufügen“ tippen.</>]
    : [<>Oben rechts das <strong>Menü ⋮</strong> öffnen.</>, <><strong>„App installieren“</strong> oder „Zum Startbildschirm hinzufügen“ wählen.</>]
  return (
    <ol className="space-y-2 text-sm text-ink-2">
      {steps.map((step, i) => (
        <li key={i} className="flex gap-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent">{i + 1}</span>
          <span className="pt-0.5">{step}</span>
        </li>
      ))}
    </ol>
  )
}

export const INSTALL_WHY = 'Dann startet die App wie jede andere im Vollbild und bleibt angemeldet – auch wenn du sie mal länger nicht öffnest.'

/** Einmaliger Hinweis oben auf der Startseite; "×" blendet ihn auf diesem Geraet fuer immer aus. */
export function InstallBanner() {
  const [hidden, setHidden] = useState(() => !canInstall() || hintDismissed())
  const [open, setOpen] = useState(false)
  if (hidden) return null

  const close = () => {
    dismissHint()
    setHidden(true)
  }

  return (
    <section className="rounded-3xl bg-accent-soft p-4">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 text-accent"><Icon name="spark" size={20} /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Leg Checkst du? auf den Homescreen</p>
          <p className="mt-0.5 text-sm text-ink-2">{INSTALL_WHY}</p>
        </div>
        <button type="button" onClick={close} aria-label="Hinweis schließen" className="-mt-1 -mr-1 flex size-10 shrink-0 items-center justify-center rounded-full text-ink-2 active:bg-surface">
          <Icon name="close" size={18} />
        </button>
      </div>
      {open ? (
        <div className="mt-3 rounded-2xl bg-surface p-4">
          <InstallSteps />
        </div>
      ) : (
        <Button variant="outline" className="mt-3 w-full" onClick={() => setOpen(true)}>Anleitung zeigen</Button>
      )}
      <p className="mt-2 text-center text-xs text-ink-3">Dieser Hinweis kommt nur einmal. Die Anleitung steht auch in den Einstellungen.</p>
    </section>
  )
}
