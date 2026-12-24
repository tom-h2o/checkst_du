// /api/tts - Aussprache als Audio-Datei (siehe api/_lib/tts.ts)
//   GET   { enabled, audio: { Text: URL } }  fertige Dateien aller Woerter;
//         beim Besitzer werden vorher fehlende Dateien erzeugt (bis 25 s) -
//         so entstehen sie auch ohne eingerichteten Cron von selbst.
//   POST  { text } -> { url }                 Datei zu einem Text, bei Bedarf neu erzeugt
// Ohne Blob-Speicher (oder mit der Test-Datenbank) ist enabled false; die App liest
// dann mit der Stimme des Geraets vor.
import type { AudioList, AudioSync } from '../src/lib/types.js'
import { HttpError, body, endpoint, messageOf } from './_lib/http.js'
import { getStore } from './_lib/store.js'
import { audioConfigured, audioMap, cleanText, ensureAudio, syncAudio } from './_lib/tts.js'

export default endpoint({
  async GET(req): Promise<AudioList> {
    if (!audioConfigured()) return { enabled: false, audio: {} }
    const store = getStore()
    const sync: AudioSync | undefined = req.user?.owner ? await syncAudio(store, { budgetMs: 25_000 }).catch((err) => ({ error: messageOf(err) })) : undefined
    return { enabled: true, audio: await audioMap(store), ...(sync ? { sync } : {}) }
  },
  async POST(req) {
    if (!audioConfigured()) throw new HttpError(503, 'tts_unavailable', 'Kein Speicher fuer Audio-Dateien eingerichtet.')
    return { url: await ensureAudio(cleanText(body(req).text)) }
  },
})
