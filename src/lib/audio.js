// Aussprache als Audio-Datei (siehe api/tts.js). Ein <audio>-Element spielt
// auch bei stummem iPhone - anders als die Sprachausgabe des Geraets.
//
//  - Beim Abgleich laedt die App die Liste Text -> Datei-URL (loadAudio) und
//    legt die Dateien im Hintergrund in den Cache: Dann geht es auch offline.
//  - Fehlt ein Text (z. B. ein neuer Beispielsatz von Claude), erzeugt der
//    Server die Datei beim ersten Abspielen.
//  - Klappt nichts davon, liest speech.js mit der Geraetestimme vor.
import { api } from './api.js'
import { speechText } from './speechText.js'

const CACHE = 'checkstdu-audio-v1'
const MAP_KEY = 'checkstdu.audioMap'
export const PLAYBACK = { normal: 1, slow: 0.75 }

let enabled = true // bis der Server etwas anderes sagt
let urls = new Map(readMap()) // Text -> URL
const objectUrls = new Map() // URL -> blob:-URL aus dem Cache
let player = null
let unlocked = false

function readMap() {
  try {
    return Object.entries(JSON.parse(localStorage.getItem(MAP_KEY)) || {})
  } catch {
    return []
  }
}

function writeMap() {
  try {
    localStorage.setItem(MAP_KEY, JSON.stringify(Object.fromEntries(urls)))
  } catch {
    // ohne Speicher wird die Liste beim naechsten Start neu geladen
  }
}

const online = () => typeof navigator === 'undefined' || navigator.onLine !== false
const cacheApi = () => (typeof caches !== 'undefined' ? caches : null)

export const audioSupported = () => typeof Audio !== 'undefined'

// Die Liste aendert sich selten: hoechstens zweimal am Tag holen, dazu bei
// neuen Woertern. Jeder Abruf kostet eine der knappen Anfragen ans Sheet.
const RELOAD_MS = 12 * 3_600_000
const LOADED_KEY = 'checkstdu.audioLoaded'
function readLoaded() {
  try {
    return JSON.parse(localStorage.getItem(LOADED_KEY) || 'null')
  } catch {
    return null
  }
}
function writeLoaded(value) {
  try {
    localStorage.setItem(LOADED_KEY, JSON.stringify(value))
  } catch {
    // ohne Speicher wird die Liste eben jedes Mal geholt
  }
}

/** Liste der fertigen Dateien vom Server holen und im Hintergrund zwischenspeichern. */
export async function loadAudio({ precache = true, words = 0 } = {}) {
  const loaded = readLoaded()
  if (urls.size && loaded?.words === words && Date.now() - loaded.at < RELOAD_MS) {
    enabled = true
    if (precache) precacheAll()
    return
  }
  try {
    const res = await api('tts', { timeout: 40000 }) // beim Besitzer erzeugt der Server dabei fehlende Dateien
    enabled = Boolean(res.enabled)
    if (!enabled) return
    for (const [text, url] of Object.entries(res.audio || {})) urls.set(text, url)
    writeMap()
    // Hat der Server noch nicht alle erzeugt (Besitzer), beim naechsten Mal wieder fragen.
    if (!res.sync?.remaining && !res.sync?.error) writeLoaded({ at: Date.now(), words })
    if (precache) precacheAll()
  } catch {
    // offline oder Server-Fehler: es bleibt bei der gespeicherten Liste
  }
}

let precaching = null
/** Legt alle bekannten Dateien in den Cache (je 3 gleichzeitig, nur Fehlende). */
export function precacheAll() {
  const store = cacheApi()
  if (!store || precaching) return precaching
  precaching = (async () => {
    try {
      const cache = await store.open(CACHE)
      const known = new Set((await cache.keys()).map((r) => r.url))
      const todo = [...new Set(urls.values())].filter((u) => !known.has(u))
      const worker = async () => {
        while (todo.length && online()) {
          const url = todo.shift()
          try {
            const res = await fetch(url)
            if (res.ok) await cache.put(url, res)
          } catch {
            // naechstes Mal
          }
        }
      }
      await Promise.all([worker(), worker(), worker()])
    } catch {
      // Cache nicht verfuegbar (z. B. privates Fenster)
    } finally {
      precaching = null
    }
  })()
  return precaching
}

/** blob:-URL aus dem Cache (offline-faehig) oder null. */
async function cachedSource(url) {
  if (objectUrls.has(url)) return objectUrls.get(url)
  const store = cacheApi()
  if (!store) return null
  try {
    const cache = await store.open(CACHE)
    let res = await cache.match(url)
    if (!res && online()) {
      const fresh = await fetch(url)
      if (fresh.ok) {
        await cache.put(url, fresh.clone())
        res = fresh
      }
    }
    if (!res) return null
    const objectUrl = URL.createObjectURL(await res.blob())
    objectUrls.set(url, objectUrl)
    return objectUrl
  } catch {
    return null
  }
}

const inFlight = new Map() // Text -> laufende Anfrage, damit jeder Text nur einmal erzeugt wird

/** URL der Datei zum Text: bekannt, sonst vom Server erzeugen lassen. */
export function audioUrl(text) {
  const content = speechText(text)
  if (!content) return Promise.resolve(null)
  if (urls.has(content)) return Promise.resolve(urls.get(content))
  if (!enabled || !online()) return Promise.resolve(null)
  if (!inFlight.has(content)) {
    inFlight.set(content, requestUrl(content).finally(() => inFlight.delete(content)))
  }
  return inFlight.get(content)
}

async function requestUrl(content) {
  try {
    const { url } = await api('tts', { method: 'POST', body: { text: content }, timeout: 15000 })
    if (!url) return null
    urls.set(content, url)
    writeMap()
    return url
  } catch (err) {
    if (err?.status === 503) enabled = false // Server hat keine Sprachausgabe
    return null
  }
}

/** Laedt die Dateien fuer die naechste Karte vor, damit das Antippen sofort klingt. */
export function prefetchAudio(...texts) {
  for (const text of texts) {
    if (!text) continue
    audioUrl(text).then((url) => url && cachedSource(url))
  }
}

function getPlayer() {
  if (!player) {
    player = new Audio()
    player.playsInline = true
    player.preload = 'auto'
  }
  return player
}

/** 0,1 s Stille als WAV (8 kHz, 8 Bit, mono) - zum Freischalten im Tipp-Ereignis. */
export function silentWav() {
  const samples = 800
  const buffer = new ArrayBuffer(44 + samples)
  const view = new DataView(buffer)
  const ascii = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)))
  ascii(0, 'RIFF')
  view.setUint32(4, 36 + samples, true)
  ascii(8, 'WAVE')
  ascii(12, 'fmt ')
  view.setUint32(16, 16, true) // Laenge des fmt-Blocks
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, 8000, true) // Abtastrate
  view.setUint32(28, 8000, true) // Bytes pro Sekunde
  view.setUint16(32, 1, true) // Bytes pro Abtastwert
  view.setUint16(34, 8, true) // Bit pro Abtastwert
  ascii(36, 'data')
  view.setUint32(40, samples, true)
  new Uint8Array(buffer, 44).fill(128) // bei 8 Bit ist 128 die Nulllinie
  return new Blob([buffer], { type: 'audio/wav' })
}

let silence = null

/**
 * iOS spielt Ton erst nach einer Beruehrung. Wird das Element einmal im
 * Tipp-Ereignis gestartet, darf es danach auch ohne Tipp (automatisch
 * vorlesen, nach dem Laden der Datei) spielen. Direkt im Tipp aufrufen.
 */
export function unlockAudio() {
  if (unlocked || !audioSupported()) return
  try {
    const p = getPlayer()
    silence ??= URL.createObjectURL(silentWav())
    p.src = silence
    const started = p.play()
    unlocked = true
    started?.catch?.((err) => {
      // AbortError: gleich danach kam die eigentliche Datei - freigeschaltet ist es trotzdem.
      if (err?.name !== 'AbortError') unlocked = false
    })
  } catch {
    // ohne Freischaltung bleibt nur die Geraetestimme
  }
}

export function stopAudio() {
  try {
    player?.pause()
  } catch {
    // nichts zu stoppen
  }
}

let run = 0

/**
 * Spielt die Aussprache als Datei. Ergebnis: true, wenn es geklappt hat;
 * false, wenn der Aufrufer auf die Geraetestimme ausweichen soll - oder
 * null, wenn inzwischen schon etwas anderes vorgelesen wird.
 */
export async function playAudio(text, { rate = 'normal' } = {}) {
  if (!audioSupported()) return false
  const mine = ++run
  const url = await audioUrl(text)
  if (mine !== run) return null
  if (!url) return false
  const source = (await cachedSource(url)) ?? (online() ? url : null)
  if (mine !== run) return null
  if (!source) return false
  const attempt = async (src) => {
    const p = getPlayer()
    p.pause()
    p.src = src
    p.defaultPlaybackRate = p.playbackRate = PLAYBACK[rate] ?? 1
    if ('preservesPitch' in p) p.preservesPitch = true
    await p.play()
  }
  try {
    await attempt(source)
    return true
  } catch (err) {
    if (mine !== run) return null
    // Spielt die Kopie aus dem Cache nicht (blob:-URL), direkt aus dem Netz versuchen.
    if (source !== url && online()) {
      try {
        await attempt(url)
        return true
      } catch {
        // dann die Geraetestimme
      }
    }
    console.warn('Audio-Wiedergabe fehlgeschlagen:', err)
    return mine === run ? false : null
  }
}

/** Nur fuer Tests: Zustand zuruecksetzen. */
export function resetAudio() {
  enabled = true
  urls = new Map()
  objectUrls.clear()
  inFlight.clear()
  player = null
  unlocked = false
  run = 0
}
