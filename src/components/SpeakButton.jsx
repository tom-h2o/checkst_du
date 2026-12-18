import { speak, speechSupported } from '../lib/speech.js'
import { useStore } from '../lib/store.js'
import { Icon } from './ui.jsx'

/**
 * Liest Text mit den Einstellungen des Nutzers vor (deutsche Stimme).
 */
export function useSpeak() {
  const rate = useStore((s) => s.settings.speechRate)
  const silentOverride = useStore((s) => s.settings.silentOverride)
  return (text, { tapped = false } = {}) =>
    speak(text, { region: 'de', rate, tapped: tapped && silentOverride })
}

export default function SpeakButton({ text, className = '' }) {
  const say = useSpeak()
  if (!speechSupported() || !text) return null
  return (
    <button
      type="button"
      onClick={(event) => {
        // Die Karte selbst kann antippbar sein (Zufallsmodus) - nur vorlesen.
        event.stopPropagation()
        // Angetippt: Stummschalter umgehen, falls in den Einstellungen gewuenscht.
        say(text, { tapped: true })
      }}
      // Fokus bleibt im Eingabefeld, damit die Tastatur offen bleibt.
      onPointerDown={(e) => e.preventDefault()}
      aria-label="Aussprache anhören"
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-3 active:bg-raised ${className}`}
    >
      <Icon name="speaker" size={20} />
    </button>
  )
}
