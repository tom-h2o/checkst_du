// /api/tts - Aussprache als Audio-Datei (siehe api/_lib/tts.js)
//   GET   { enabled, audio: { Text: URL } }  fertige Dateien aller Woerter
//   POST  { text } -> { url }                 Datei zu einem Text, bei Bedarf neu erzeugt
// Ohne Blob-Speicher (oder im Test-Sheet) ist enabled false; die App liest
// dann mit der Stimme des Geraets vor.
import { HttpError, body, endpoint } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { audioConfigured, audioMap, cleanText, ensureAudio } from './_lib/tts.js'

export default endpoint({
  async GET() {
    if (!audioConfigured()) return { enabled: false, audio: {} }
    return { enabled: true, audio: await audioMap(getStore()) }
  },
  async POST(req) {
    if (!audioConfigured()) throw new HttpError(503, 'tts_unavailable', 'Kein Speicher fuer Audio-Dateien eingerichtet.')
    return { url: await ensureAudio(cleanText(body(req).text)) }
  },
})
