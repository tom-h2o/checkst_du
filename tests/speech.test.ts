import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Server-Antworten fuer /api/tts
const server = { enabled: true, audio: {}, post: vi.fn<(text: string) => Promise<unknown>>() }
vi.mock('../src/lib/api.js', () => ({
  api: vi.fn(async (_path: string, { method = 'GET', body }: { method?: string; body?: { text: string } } = {}) => {
    if (method === 'GET') return { enabled: server.enabled, audio: server.audio }
    return server.post(body!.text)
  }),
}))

const { speak, speechText } = await import('../src/lib/speech.js')
const { loadAudio, prefetchAudio, resetAudio, silentWav, unlockAudio, PLAYBACK } = await import('../src/lib/audio.js')

// Nachbau der Browser-Schnittstellen, soweit die Aussprache sie benutzt.
function fakeBrowser({ playFails = false } = {}) {
  const spoken: { text: string }[] = []
  const played: { src: string; rate: number }[] = []
  vi.stubGlobal('window', {
    speechSynthesis: { getVoices: () => [], cancel: () => {}, speak: (u: { text: string }) => spoken.push(u) },
  })
  vi.stubGlobal('SpeechSynthesisUtterance', function (this: { text: string }, text: string) {
    this.text = text
  })
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('Audio', function (this: Pick<HTMLAudioElement, 'pause' | 'play' | 'src' | 'playbackRate'>) {
    this.pause = () => {}
    this.play = () => {
      played.push({ src: this.src, rate: this.playbackRate })
      return playFails ? Promise.reject(new Error('NotAllowedError')) : Promise.resolve()
    }
  })
  return { spoken, played }
}

describe('Aussprache', () => {
  beforeEach(() => {
    resetAudio()
    server.enabled = true
    server.audio = {}
    server.post = vi.fn(async (text) => ({ url: `https://blob.test/${encodeURIComponent(text)}.mp3` }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('bereitet Varianten mit Pause auf und laesst Klammern weg', () => {
    expect(speechText('lost / loste (Adj.)')).toBe('lost, loste')
  })

  it('spielt die Audio-Datei statt der Geraetestimme (klingt auch bei stummem iPhone)', async () => {
    const browser = fakeBrowser()
    server.audio = { Digga: 'https://blob.test/digga.mp3' }
    await loadAudio({ precache: false })
    expect(await speak('Digga')).toBe('audio')
    expect(browser.played).toEqual([{ src: 'https://blob.test/digga.mp3', rate: 1 }])
    expect(browser.spoken).toHaveLength(0)
    expect(server.post).not.toHaveBeenCalled()
  })

  it('laesst unbekannte Texte (z. B. neue Beispielsaetze) live erzeugen', async () => {
    const browser = fakeBrowser()
    expect(await speak('Das ist voll lost.', { rate: 'slow' })).toBe('audio')
    expect(server.post).toHaveBeenCalledWith('Das ist voll lost.')
    expect(browser.played[0].rate).toBe(PLAYBACK.slow)
    // beim zweiten Mal nicht erneut erzeugen
    await speak('Das ist voll lost.')
    expect(server.post).toHaveBeenCalledTimes(1)
  })

  it('nimmt die Geraetestimme, wenn der Server keine Sprachausgabe hat', async () => {
    const browser = fakeBrowser()
    server.enabled = false
    await loadAudio({ precache: false })
    expect(await speak('Digga')).toBe('device')
    expect(browser.spoken.map((u) => u.text)).toEqual(['Digga'])
    expect(server.post).not.toHaveBeenCalled()
  })

  it('nimmt die Geraetestimme, wenn Google nicht antwortet', async () => {
    const browser = fakeBrowser()
    server.post = vi.fn(async () => {
      throw Object.assign(new Error('nicht verfuegbar'), { status: 503 })
    })
    expect(await speak('Digga')).toBe('device')
    expect(browser.spoken).toHaveLength(1)
    // danach fragt die App nicht bei jedem Wort erneut
    await speak('Bruder')
    expect(server.post).toHaveBeenCalledTimes(1)
  })

  it('nimmt offline ohne gespeicherte Datei die Geraetestimme', async () => {
    const browser = fakeBrowser()
    vi.stubGlobal('navigator', { onLine: false })
    expect(await speak('Digga')).toBe('device')
    expect(browser.spoken).toHaveLength(1)
    expect(server.post).not.toHaveBeenCalled()
  })

  it('nimmt die Geraetestimme, wenn das Abspielen scheitert', async () => {
    const browser = fakeBrowser({ playFails: true })
    server.audio = { Digga: 'https://blob.test/digga.mp3' }
    await loadAudio({ precache: false })
    expect(await speak('Digga')).toBe('device')
    expect(browser.spoken).toHaveLength(1)
  })

  it('liest nur das zuletzt Angetippte vor', async () => {
    const browser = fakeBrowser()
    const pending: ((answer: unknown) => void)[] = []
    server.post = vi.fn(() => new Promise((resolve) => pending.push(resolve)))
    const first = speak('Erstes')
    const second = speak('Zweites')
    await new Promise((r) => setTimeout(r, 0))
    pending[1]({ url: 'https://blob.test/b.mp3' })
    pending[0]({ url: 'https://blob.test/a.mp3' }) // kommt zu spaet
    expect(await first).toBe(null)
    expect(await second).toBe('audio')
    expect(browser.played.map((p) => p.src)).toEqual(['https://blob.test/b.mp3'])
    expect(browser.spoken).toHaveLength(0)
  })

  it('schaltet das Audio-Element im Tipp-Ereignis einmal frei', () => {
    const browser = fakeBrowser()
    vi.stubGlobal('URL', { createObjectURL: () => 'blob:stille' })
    unlockAudio()
    unlockAudio()
    expect(browser.played).toEqual([{ src: 'blob:stille', rate: undefined }])
  })

  it('laedt vor, ohne etwas abzuspielen', async () => {
    const browser = fakeBrowser()
    prefetchAudio('Digga', '')
    await new Promise((r) => setTimeout(r, 0))
    expect(server.post).toHaveBeenCalledWith('Digga')
    expect(browser.played).toHaveLength(0)
  })

  it('erzeugt eine gueltige stille WAV-Datei', async () => {
    const bytes = new Uint8Array(await silentWav().arrayBuffer())
    expect(String.fromCharCode(...bytes.slice(0, 4))).toBe('RIFF')
    expect(String.fromCharCode(...bytes.slice(8, 12))).toBe('WAVE')
    expect(bytes).toHaveLength(844)
    expect(bytes.slice(44).every((b) => b === 128)).toBe(true)
  })
})

describe('Aussprache vorladen', () => {
  beforeEach(() => {
    resetAudio()
    server.enabled = true
    server.post = vi.fn(async (text) => ({ url: `https://blob.test/${encodeURIComponent(text)}.mp3` }))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('fragt jeden Text nur einmal an, auch wenn er doppelt vorgeladen wird', async () => {
    fakeBrowser()
    prefetchAudio('no cap')
    prefetchAudio('no cap')
    await speak('no cap')
    expect(server.post).toHaveBeenCalledTimes(1)
  })
})
