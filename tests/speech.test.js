import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { silentWav, speak } from '../src/lib/speech.js'

// Die App erzeugt den stillen Clip einmal und spielt ihn danach erneut ab.
// Der Nachbau protokolliert deshalb in eine gemeinsame Liste und liest die
// Audio-Session erst beim Abspielen.
const clips = []

// Nachbau der Browser-Schnittstellen, soweit speak() sie benutzt.
function fakeBrowser() {
  const spoken = []
  clips.length = 0
  const session = { type: 'auto' }
  vi.stubGlobal('window', {
    speechSynthesis: { getVoices: () => [], cancel: () => {}, speak: (u) => spoken.push(u) },
  })
  vi.stubGlobal('SpeechSynthesisUtterance', function (text) {
    this.text = text
  })
  vi.stubGlobal('navigator', { audioSession: session })
  vi.stubGlobal('Audio', function () {
    this.play = () => {
      clips.push(globalThis.navigator.audioSession?.type)
      return Promise.resolve()
    }
  })
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:stille' })
  return { spoken, clips, session }
}

describe('Aussprache bei stummgeschaltetem iPhone', () => {
  let browser
  beforeEach(() => {
    browser = fakeBrowser()
  })
  afterEach(() => vi.unstubAllGlobals())

  // Muss der erste Test sein: Danach hat ein Test die Session schon einmal umgestellt.
  it('fasst die Audio-Session nie an, solange nicht umgangen werden soll', () => {
    const writes = []
    vi.stubGlobal('navigator', { audioSession: { get type() { return 'auto' }, set type(v) { writes.push(v) } } })
    speak('hola')
    speak('adiós')
    expect(writes).toEqual([])
    expect(clips).toEqual([])
    expect(browser.spoken).toHaveLength(2)
  })

  it('klingt beim Antippen trotz Stummschalter und stellt danach zurueck', () => {
    speak('hola', { tapped: true })
    expect(browser.session.type).toBe('playback')
    expect(browser.clips).toEqual(['playback']) // stiller Clip im Tipp-Ereignis
    browser.spoken[0].onend()
    expect(browser.session.type).toBe('auto')
  })

  it('laesst das automatische Vorlesen dem Stummschalter folgen', () => {
    speak('hola', { tapped: true })
    speak('adiós')
    expect(browser.session.type).toBe('auto')
    expect(browser.clips).toHaveLength(1)
    expect(browser.spoken[1].onend).toBeUndefined()
  })

  it('setzt nicht zurueck, wenn schon die naechste angetippte Ausgabe laeuft', () => {
    speak('hola', { tapped: true })
    speak('adiós', { tapped: true })
    browser.spoken[0].onerror() // die erste wurde abgebrochen
    expect(browser.session.type).toBe('playback')
    browser.spoken[1].onend()
    expect(browser.session.type).toBe('auto')
  })

  it('funktioniert auch ohne Audio Session API (aeltere iPhones)', () => {
    vi.stubGlobal('navigator', {})
    expect(() => speak('hola', { tapped: true })).not.toThrow()
    expect(browser.spoken).toHaveLength(1)
  })

  it('erzeugt eine gueltige stille WAV-Datei', async () => {
    const bytes = new Uint8Array(await silentWav().arrayBuffer())
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF')
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE')
    expect(bytes).toHaveLength(844)
    expect(bytes.slice(44).every((b) => b === 128)).toBe(true)
  })
})
