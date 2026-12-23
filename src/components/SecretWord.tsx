import { useEffect, useState, type ReactNode } from 'react'

/**
 * Verdeckt das eigene geheime Wort, damit im Meeting niemand mitliest.
 * Gedrueckt halten zeigt es, Loslassen verdeckt es wieder; der Knopf daneben
 * schaltet um (Tastatur, Screenreader). Verdeckt steht der Inhalt gar nicht im
 * Dokument, und der Platzhalter ist immer gleich lang.
 */
export default function SecretWord({ children, className = '' }: { children: ReactNode; className?: string }) {
  const [held, setHeld] = useState(false)
  const [open, setOpen] = useState(false)
  const shown = held || open

  // Wechselt man die App, ist das Wort bei der Rueckkehr wieder verdeckt.
  useEffect(() => {
    const cover = () => {
      if (document.visibilityState === 'visible') return
      setHeld(false)
      setOpen(false)
    }
    document.addEventListener('visibilitychange', cover)
    return () => document.removeEventListener('visibilitychange', cover)
  }, [])

  // Losgelassen wird vielleicht ausserhalb, weil sich beim Aufdecken die Hoehe aendert.
  useEffect(() => {
    if (!held) return
    const release = () => setHeld(false)
    window.addEventListener('pointerup', release)
    window.addEventListener('pointercancel', release)
    return () => {
      window.removeEventListener('pointerup', release)
      window.removeEventListener('pointercancel', release)
    }
  }, [held])

  return (
    <div className={`flex items-start justify-between gap-3 ${className}`}>
      <div
        className="min-w-0 flex-1 select-none"
        style={{ WebkitTouchCallout: 'none' }}
        onPointerDown={(e) => e.button === 0 && setHeld(true)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {shown ? children : (
          <>
            <p className="font-serif text-4xl leading-none font-semibold tracking-widest text-ink-3" aria-hidden="true">••••••</p>
            <p className="mt-1 text-sm text-ink-3">Zum Lesen gedrückt halten</p>
          </>
        )}
      </div>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? 'Geheimes Wort verdecken' : 'Geheimes Wort anzeigen'} className="min-h-10 shrink-0 px-1 text-sm font-medium text-accent">
        {open ? 'Verdecken' : 'Zeigen'}
      </button>
    </div>
  )
}
