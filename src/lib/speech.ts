// Aussprache: zuerst als Audio-Datei (Google-Stimme, siehe lib/audio.ts),
// sonst ueber die Sprachausgabe des Geraets (Web Speech API) - die geht auch
// offline, bleibt aber bei stummem iPhone still.
import { audioSupported, playAudio, stopAudio, unlockAudio } from './audio.js'
import { speechText } from './speechText.js'

export { speechText }

export type Region = 'de'
export type Rate = 'normal' | 'slow'
/** Was die Auswahl von einer Stimme wissen muss. */
type Voice = Pick<SpeechSynthesisVoice, 'lang' | 'name' | 'localService'>

export const REGIONS: Record<Region, string[]> = {
  de: ['de-DE', 'de-AT', 'de-CH'],
}
export const RATES: Record<Rate, number> = { normal: 0.95, slow: 0.7 }

const synth = () => (typeof window !== 'undefined' ? window.speechSynthesis : undefined)

export const speechSupported = () => Boolean(synth()) && typeof SpeechSynthesisUtterance !== 'undefined'

const langOf = (voice: Voice) => voice.lang.replace('_', '-')

/**
 * Sortiert die Stimmen der Sprache: gewuenschte Region zuerst, dann hoehere
 * Qualitaet (auf Apple-Geraeten am Namen erkennbar), dann lokal installierte.
 */
export function rankVoices<V extends Voice>(voices: V[], region: Region = 'de') {
  const wanted = REGIONS[region] ?? REGIONS.de
  const language = new RegExp(`^${wanted[0].slice(0, 2)}([-_]|$)`, 'i')
  const score = (voice: Voice) => {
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

/** Manche Browser liefern die Stimmenliste erst nach einem Ereignis. */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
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
export const hasVoice = async (region: Region = 'de') => rankVoices(await loadVoices(), region).length > 0

let speechRun = 0

/** Sprachausgabe des Geraets (Ersatz, wenn es keine Audio-Datei gibt). */
function speakWithDevice(content: string, { region, rate }: { region: Region; rate: Rate }) {
  const s = synth()
  if (!s || !speechSupported()) return
  // Die Sprachausgabe ist Beiwerk: Ein Fehler hier darf das Lernen nie stoeren.
  try {
    const utterance = new SpeechSynthesisUtterance(content)
    const voice = rankVoices(s.getVoices(), region)[0]
    utterance.lang = voice ? langOf(voice) : (REGIONS[region] ?? REGIONS.de)[0]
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
 * Liest Text vor: als Audio-Datei (klingt besser und spielt auch bei stummem
 * iPhone), sonst mit der Stimme des Geraets. Laeuft noch eine Ausgabe, wird
 * sie ersetzt. Ergebnis: womit vorgelesen wurde.
 * `tapped`: direkt im Tipp-Ereignis aufgerufen - schaltet die Wiedergabe auf iOS frei.
 */
export async function speak(
  text: string, { region = 'de', rate = 'normal', tapped = false }: { region?: Region; rate?: Rate; tapped?: boolean } = {},
): Promise<'audio' | 'device' | null> {
  const content = speechText(text)
  if (!content) return null
  const run = ++speechRun
  try {
    synth()?.cancel()
  } catch {
    // nichts zu stoppen
  }
  stopAudio()
  if (tapped) {
    unlockAudio()
    // Falls es doch die Geraetestimme wird: die startet erst nach dem Laden,
    // also ausserhalb des Tipps - iOS braucht dafuer vorher eine Freischaltung.
    if (!speechUnlocked) unlockSpeech()
  }
  const played = await playAudio(content, { rate }).catch(() => false)
  if (played) return 'audio'
  if (played === null || run !== speechRun) return null // inzwischen etwas anderes angetippt
  speakWithDevice(content, { region, rate })
  return speechSupported() ? 'device' : null
}

/** Ob die App ueberhaupt vorlesen kann (Audio-Datei oder Geraetestimme). */
export const canSpeak = () => audioSupported() || speechSupported()

/**
 * iOS erlaubt Sprachausgabe erst nach einer Beruehrung. Dieser lautlose
 * Aufruf im Tipp-Ereignis schaltet sie fuer das automatische Vorlesen frei.
 */
let speechUnlocked = false

export function unlockSpeech() {
  unlockAudio()
  if (!speechSupported()) return
  speechUnlocked = true
  try {
    const utterance = new SpeechSynthesisUtterance(' ')
    utterance.volume = 0
    synth()?.speak(utterance)
  } catch {
    // ohne Freischaltung bleibt nur das automatische Vorlesen stumm
  }
}
