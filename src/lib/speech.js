// Aussprache ueber die Sprachausgabe des Geraets (Web Speech API): kostenlos,
// offline und ohne Server. Welche Stimmen es gibt, bestimmt das Geraet.

export const REGIONS = {
  de: ['de-DE', 'de-AT', 'de-CH'],
}
export const RATES = { normal: 0.95, slow: 0.7 }

const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : undefined)

export const speechSupported = () => Boolean(synth()) && typeof SpeechSynthesisUtterance !== 'undefined'

const langOf = (voice) => voice.lang.replace('_', '-')

/**
 * Sortiert die Stimmen der Sprache: gewuenschte Region zuerst, dann hoehere
 * Qualitaet (auf Apple-Geraeten am Namen erkennbar), dann lokal installierte.
 * @param {'de'} region
 */
export function rankVoices(voices, region = 'de') {
  const wanted = REGIONS[region] ?? REGIONS.de
  const language = new RegExp(`^${wanted[0].slice(0, 2)}([-_]|$)`, 'i')
  const score = (voice) => {
    const lang = langOf(voice)
    const regionRank = wanted.indexOf(lang)
    return (
      (regionRank === -1 ? 0 : 100 - regionRank) +
      (/premium|enhanced|siri/i.test(voice.name) ? 10 : 0) +
      (voice.localService ? 1 : 0)
    )
  }
  return voices
    .filter((v) => language.test(v.lang))
    .map((voice, index) => ({ voice, index, score: score(voice) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((x) => x.voice)
}

/** "el gato / la gata (Tier)" -> "el gato, la gata": Varianten mit Pause. */
export function speechText(text) {
  return String(text ?? '')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[\/;]/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join(', ')
}

/** Manche Browser liefern die Stimmenliste erst nach einem Ereignis. */
export function loadVoices() {
  const s = synth()
  if (!s) return Promise.resolve([])
  const now = s.getVoices()
  if (now.length) return Promise.resolve(now)
  return new Promise((resolve) => {
    const done = () => resolve(s.getVoices())
    s.addEventListener?.('voiceschanged', done, { once: true })
    setTimeout(done, 1000)
  })
}

/** Ob das Geraet eine deutsche Stimme hat. */
export const hasVoice = async (region = 'de') => rankVoices(await loadVoices(), region).length > 0

// --- Stummschalter (iPhone) ---------------------------------------------
// Safari gibt Ton standardmaessig als "ambient" aus: Ist das iPhone stumm
// geschaltet, bleibt es still. Auf Wunsch (Einstellung, standardmaessig aus)
// versucht die App beim Antippen, den Schalter zu umgehen:
//  - navigator.audioSession.type = 'playback' (Safari ab iOS 17)
//  - ein kurzer stiller <audio>-Clip im Tipp-Ereignis
// Achtung: Auf mindestens einem iPhone blieb die Sprachausgabe damit ganz
// stumm. Ist die Einstellung aus, fasst die App die Audio-Session nie an.

let silentClip
let speechRun = 0
let sessionTouched = false // ob die App die Audio-Session schon umgestellt hat

/** 0,1 s Stille als WAV (8 kHz, 8 Bit, mono). */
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

function setAudioSession(type) {
  try {
    if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type
  } catch {
    // aeltere Browser kennen die Audio Session API nicht
  }
}

function overrideSilentSwitch() {
  sessionTouched = true
  setAudioSession('playback')
  try {
    silentClip ??= Object.assign(new Audio(URL.createObjectURL(silentWav())), { playsInline: true })
    silentClip.currentTime = 0
    silentClip.play()?.catch?.(() => {})
  } catch {
    // ohne Audio-Element bleibt es beim Verhalten des Geraets
  }
}

/**
 * Liest Text vor. Laeuft noch eine Ausgabe, wird sie ersetzt.
 * @param {string} text
 * @param {{ region?: 'de', rate?: 'normal' | 'slow', tapped?: boolean }} [options]
 *   tapped: Stummschalter umgehen (nur wenn in den Einstellungen gewuenscht).
 *   Muss direkt im Tipp-Ereignis aufgerufen werden.
 */
export function speak(text, { region = 'de', rate = 'normal', tapped = false } = {}) {
  const s = synth()
  const content = speechText(text)
  if (!speechSupported() || !content) return
  // Die Sprachausgabe ist Beiwerk: Ein Fehler hier darf das Lernen nie stoeren.
  try {
    const run = ++speechRun
    if (tapped) overrideSilentSwitch()
    // Nur zuruecksetzen, was die App selbst umgestellt hat.
    else if (sessionTouched) setAudioSession('auto')

    const utterance = new SpeechSynthesisUtterance(content)
    if (tapped) {
      // Danach wieder normal; nicht, wenn inzwischen schon die naechste Ausgabe laeuft.
      utterance.onend = utterance.onerror = () => {
        if (run === speechRun) setAudioSession('auto')
      }
    }
    const voice = rankVoices(s.getVoices(), region)[0]
    utterance.lang = voice ? langOf(voice) : (REGIONS[region] ?? REGIONS.es)[0]
    utterance.rate = RATES[rate] ?? RATES.normal
    try {
      if (voice) utterance.voice = voice
    } catch {
      // Stimme nicht setzbar - der Browser waehlt selbst eine passend zur Sprache.
    }
    s.cancel()
    s.speak(utterance)
  } catch (err) {
    console.warn('Sprachausgabe fehlgeschlagen:', err)
  }
}

/**
 * iOS erlaubt Sprachausgabe erst nach einer Beruehrung. Dieser lautlose
 * Aufruf im Tipp-Ereignis schaltet sie fuer das automatische Vorlesen frei.
 */
export function unlockSpeech() {
  if (!speechSupported()) return
  try {
    const utterance = new SpeechSynthesisUtterance(' ')
    utterance.volume = 0
    synth().speak(utterance)
  } catch {
    // ohne Freischaltung bleibt nur das automatische Vorlesen stumm
  }
}
