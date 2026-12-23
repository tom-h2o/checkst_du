/**
 * Text, wie er vorgelesen wird: "el gato / la gata (Tier)" -> "el gato, la gata".
 * Varianten bekommen eine Pause, Klammern fallen weg. Server (Audio-Dateien)
 * und App (Zuordnung Text -> Datei) benutzen dieselbe Funktion.
 */
export function speechText(text: unknown) {
  return String(text ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[\/;]/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(', ')
}
