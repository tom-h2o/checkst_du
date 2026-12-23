// Aussprache als MP3: Google Cloud Text-to-Speech erzeugt die Datei einmal,
// danach liegt sie oeffentlich in Vercel Blob. Ein <audio>-Element spielt sie
// ab - anders als die Sprachausgabe des Geraets auch bei stummem iPhone.
//
// Ablauf
//  - Fuer alle Woerter (Wort + Beispielsatz) erzeugt syncAudio() fehlende
//    Dateien: stuendlich ueber /api/cron und gleich nach einem neuen Wort.
//  - Andere Texte (z. B. Beispielsaetze von Claude) erzeugt ensureAudio()
//    beim ersten Abspielen; danach liegen sie ebenfalls im Speicher.
//  - Die Datei heisst nach dem SHA-256 von Stimme und Text: gleicher Text,
//    gleiche Datei. Eine andere Stimme (TTS_VOICE) erzeugt neue Dateien.
import { createHash } from 'node:crypto'
import type { AudioSync, WordRow } from '../../src/lib/types.js'
import { HttpError, messageOf } from './http.js'
import type { Store } from './store.js'
import { isMock } from './db.js'
import { accessToken } from './google.js'
import { speechText } from '../../src/lib/speechText.js'

/** Speicher der Audio-Dateien; in Tests ersetzbar. */
export interface AudioFiles {
  readManifest(): Promise<Map<string, string>>
  writeManifest(files: Map<string, string>): Promise<void>
  put(path: string, data: Buffer): Promise<string>
}
type Synth = (text: string) => Promise<Buffer>
type Spoken = Pick<WordRow, 'term' | 'ex'>

export const DEFAULT_VOICE = 'de-DE-Chirp3-HD-Kore'
export const MAX_CHARS = 300
const PREFIX = 'aussprache/'
const TTS_URL = 'https://texttospeech.googleapis.com/v1/text:synthesize'
const CLOUD_SCOPE = 'https://www.googleapis.com/auth/cloud-platform'

export const voice = () => process.env.TTS_VOICE || DEFAULT_VOICE

/** Ob Audio-Dateien moeglich sind: Blob-Speicher eingerichtet, keine Test-Datenbank. */
export const audioConfigured = () =>
  !isMock() && Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID)

/** Dateiname im Speicher fuer einen (bereits aufbereiteten) Text. */
export function audioPath(text: string, name = voice()) {
  const hash = createHash('sha256').update(`${name}\n${text}`).digest('hex').slice(0, 32)
  return `${PREFIX}${hash}.mp3`
}

/** Alle Texte, die vorab erzeugt werden: jedes Wort und sein Beispielsatz. */
export function wordTexts(words: Spoken[]) {
  const texts = new Set<string>()
  for (const w of words) {
    for (const t of [w.term, w.ex]) {
      const text = speechText(t)
      if (text && text.length <= MAX_CHARS) texts.add(text)
    }
  }
  return [...texts]
}

/** Prueft und bereitet einen Text fuer die Sprachausgabe auf. */
export function cleanText(input: unknown) {
  const text = speechText(input)
  if (!text) throw new HttpError(400, 'bad_request', 'Kein Text zum Vorlesen.')
  if (text.length > MAX_CHARS) throw new HttpError(400, 'too_long', `Hoechstens ${MAX_CHARS} Zeichen.`)
  return text
}

/** Google Cloud Text-to-Speech: Text -> MP3 (Buffer). */
export async function synthesize(
  text: string,
  { name = voice(), fetchImpl = fetch, token = () => accessToken(CLOUD_SCOPE) }: { name?: string; fetchImpl?: typeof fetch; token?: () => Promise<string> } = {},
) {
  const res = await fetchImpl(TTS_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: name.split('-').slice(0, 2).join('-'), name },
      audioConfig: { audioEncoding: 'MP3' },
    }),
  })
  const json = await res.json().catch(() => ({})) as { audioContent?: string; error?: { message?: string } }
  if (!res.ok || !json.audioContent) {
    const message = json.error?.message || `HTTP ${res.status}`
    // 401/403: API nicht aktiviert, keine Abrechnung oder keine Berechtigung -
    // gilt fuer alle Texte, die App nimmt dann die Geraetestimme.
    if (res.status === 401 || res.status === 403) {
      throw new HttpError(503, 'tts_unavailable', `Google-Sprachausgabe nicht verfuegbar: ${message}`)
    }
    // Alles andere (ein Text, den Google ablehnt, kurz ueberlastet, ...) betrifft nur diesen Versuch.
    throw new HttpError(502, 'tts_failed', `Google-Sprachausgabe fehlgeschlagen: ${message}`)
  }
  return Buffer.from(json.audioContent, 'base64')
}

// Welche Dateien es gibt, steht in einer Index-Datei (Pfad -> URL). Vercel
// Blob zaehlt list() und put() als "Advanced Operations" (Hobby: 2000 im
// Monat); den Index lesen kostet dagegen nur eine einfache Operation.
const MANIFEST = `${PREFIX}index.json`

/** Zugriff auf Vercel Blob. */
export async function blobStore(): Promise<AudioFiles> {
  const { head, put, BlobNotFoundError } = await import('@vercel/blob')
  const options = (contentType: string, maxAge: number) => ({
    access: 'public' as const,
    contentType,
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: maxAge,
  })
  return {
    async readManifest() {
      let meta: { url: string }
      try {
        meta = await head(MANIFEST)
      } catch (err) {
        if (err instanceof BlobNotFoundError) return new Map()
        throw err
      }
      // Am Zwischenspeicher vorbei, sonst fehlen frisch erzeugte Dateien.
      const res = await fetch(`${meta.url}?t=${Date.now()}`)
      if (!res.ok) throw new Error(`Index nicht lesbar (${res.status})`)
      const { files } = await res.json() as { files?: Record<string, string> }
      return new Map(Object.entries(files || {}))
    },
    async writeManifest(files) {
      await put(MANIFEST, JSON.stringify({ files: Object.fromEntries(files) }), options('application/json', 60))
    },
    async put(path, data) {
      // Gleicher Name = gleicher Inhalt: darf lange zwischengespeichert werden.
      return (await put(path, data, options('audio/mpeg', 365 * 24 * 3600))).url
    },
  }
}

// Index, kurz zwischengespeichert (je Server-Instanz).
let listed: { at: number; files: Map<string, string> } | null = null
const LIST_TTL = 60_000

async function existing(files: AudioFiles, now = Date.now()) {
  if (!listed || now - listed.at > LIST_TTL) listed = { at: now, files: await files.readManifest() }
  return listed.files
}

export const forgetListing = () => {
  listed = null
}

/** Neue Dateien in den Index schreiben (frisch gelesen, damit nichts verloren geht). */
async function addToManifest(files: AudioFiles, added: Map<string, string>) {
  if (!added.size) return
  const current = await files.readManifest()
  for (const [path, url] of added) current.set(path, url)
  await files.writeManifest(current)
  listed = { at: Date.now(), files: current }
}

async function create(text: string, files: AudioFiles, synth: Synth): Promise<[path: string, url: string]> {
  const path = audioPath(text)
  return [path, await files.put(path, await synth(text))]
}

/** URL der Datei zum Text; erzeugt sie, falls es sie noch nicht gibt. */
export async function ensureAudio(text: string, { files, synth = synthesize }: { files?: AudioFiles; synth?: Synth } = {}) {
  files ??= await blobStore()
  const known = (await existing(files)).get(audioPath(text))
  if (known) return known
  const [path, url] = await create(text, files, synth)
  await addToManifest(files, new Map([[path, url]]))
  return url
}

const readWords = async (store: Store) => (await store.load('words')).words

/** Zuordnung Text -> URL fuer alle Woerter, deren Datei es schon gibt. */
export async function audioMap(store: Store, { files }: { files?: AudioFiles } = {}) {
  files ??= await blobStore()
  const have = await existing(files)
  const map: Record<string, string> = {}
  for (const text of wordTexts(await readWords(store))) {
    const url = have.get(audioPath(text))
    if (url) map[text] = url
  }
  return map
}

/** Dateien fuer ein einzelnes Wort (Wort + Beispielsatz), z. B. gleich nach dem Annehmen. */
export async function audioForWord(store: Store, wordId: string, { files, synth = synthesize }: { files?: AudioFiles; synth?: Synth } = {}) {
  files ??= await blobStore()
  const word = (await readWords(store)).find((w) => w.id === wordId)
  if (!word) return 0
  const texts = wordTexts([word])
  for (const text of texts) await ensureAudio(text, { files, synth })
  return texts.length
}

/**
 * Erzeugt fehlende Dateien fuer alle Woerter, bis die Zeit um ist.
 * Fehler bei einzelnen Texten brechen nicht ab; die Zusammenfassung zaehlt sie.
 * Der Index wird am Ende einmal geschrieben (spart Blob-Operationen).
 */
export async function syncAudio(
  store: Store,
  { files: given, synth = synthesize, budgetMs = 40_000, parallel = 4, now = Date.now }: { files?: AudioFiles; synth?: Synth; budgetMs?: number; parallel?: number; now?: () => number } = {},
): Promise<AudioSync> {
  const files = given ?? (await blobStore())
  const start = now()
  const have = await existing(files)
  const missing = wordTexts(await readWords(store)).filter((t) => !have.has(audioPath(t)))
  const added = new Map<string, string>()
  let failed = 0
  let lastError = ''
  let next = 0
  const worker = async () => {
    while (next < missing.length && now() - start < budgetMs) {
      const text = missing[next++]
      try {
        const [path, url] = await create(text, files, synth)
        added.set(path, url)
      } catch (err) {
        failed++
        lastError = messageOf(err)
        // Ist die Google-API gar nicht freigeschaltet, braucht es keine weiteren Versuche.
        if ((err as Partial<HttpError>).code === 'tts_unavailable') next = missing.length
      }
    }
  }
  await Promise.all(Array.from({ length: parallel }, worker))
  await addToManifest(files, added)
  return { created: added.size, failed, remaining: missing.length - added.size, ...(lastError ? { error: lastError } : {}) }
}
