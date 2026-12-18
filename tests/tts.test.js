import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { ensureSchema } from '../api/_lib/schema.js'
import { slangFromRow } from '../api/_lib/rows.js'
import { TABS, dataRange } from '../api/_lib/schema.js'
import {
  DEFAULT_VOICE, MAX_CHARS, audioMap, audioPath, cleanText, ensureAudio, forgetListing, synthesize, syncAudio, wordTexts,
} from '../api/_lib/tts.js'

// Nachbau von Vercel Blob
function fakeFiles() {
  const files = new Map()
  return {
    files,
    list: vi.fn(async () => new Map(files)),
    put: vi.fn(async (path, data) => {
      const url = `https://blob.test/${path}`
      files.set(path, url)
      return url
    }),
  }
}

async function wordsOf(store) {
  const [rows] = await store.read([{ tab: TABS.woerter.title, range: dataRange(TABS.woerter) }])
  return rows.map(slangFromRow).filter((w) => w.id && w.term)
}

describe('Aussprache-Dateien (Server)', () => {
  beforeEach(() => forgetListing())

  it('benennt Dateien nach Stimme und Text', () => {
    expect(audioPath('Digga')).toBe(audioPath('Digga'))
    expect(audioPath('Digga')).not.toBe(audioPath('Bruder'))
    expect(audioPath('Digga')).not.toBe(audioPath('Digga', 'de-DE-Neural2-G'))
    expect(audioPath('Digga')).toMatch(/^aussprache\/[0-9a-f]{32}\.mp3$/)
  })

  it('nimmt Wort und Beispielsatz, ohne Doppelte und leere', () => {
    expect(wordTexts([
      { term: 'lost (Adj.)', ex: 'Ich bin lost.' },
      { term: 'lost', ex: '' },
    ])).toEqual(['lost', 'Ich bin lost.'])
  })

  it('weist leere und zu lange Texte ab', () => {
    expect(() => cleanText('  ')).toThrow()
    expect(() => cleanText('a'.repeat(MAX_CHARS + 1))).toThrow()
    expect(cleanText('Digga / Diggi')).toBe('Digga, Diggi')
  })

  it('fragt Google mit deutscher Stimme nach MP3', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, json: async () => ({ audioContent: Buffer.from('mp3').toString('base64') }) }))
    const data = await synthesize('Digga', { fetchImpl, token: async () => 'tok' })
    expect(data.toString()).toBe('mp3')
    const [url, init] = fetchImpl.mock.calls[0]
    expect(url).toBe('https://texttospeech.googleapis.com/v1/text:synthesize')
    expect(init.headers.authorization).toBe('Bearer tok')
    expect(JSON.parse(init.body)).toEqual({
      input: { text: 'Digga' },
      voice: { languageCode: 'de-DE', name: DEFAULT_VOICE },
      audioConfig: { audioEncoding: 'MP3' },
    })
  })

  it('meldet eine nicht freigeschaltete Google-API als 503', async () => {
    const fetchImpl = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'API has not been used' } }) })
    await expect(synthesize('Digga', { fetchImpl, token: async () => 'tok' })).rejects.toMatchObject({ status: 503, code: 'tts_unavailable' })
  })

  it('erzeugt eine Datei nur einmal', async () => {
    const files = fakeFiles()
    const synth = vi.fn(async () => Buffer.from('mp3'))
    const a = await ensureAudio('Digga', { files, synth })
    const b = await ensureAudio('Digga', { files, synth })
    expect(a).toBe(b)
    expect(synth).toHaveBeenCalledTimes(1)
  })

  it('erzeugt fehlende Dateien fuer alle Woerter und liefert die Zuordnung', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    const expected = wordTexts(await wordsOf(store))
    expect(expected.length).toBeGreaterThan(50)

    const files = fakeFiles()
    const synth = vi.fn(async () => Buffer.from('mp3'))
    const result = await syncAudio(store, { files, synth })
    expect(result).toEqual({ created: expected.length, failed: 0, remaining: 0 })

    const map = await audioMap(store, { files })
    expect(Object.keys(map).sort()).toEqual([...expected].sort())

    // zweiter Lauf: nichts mehr zu tun
    expect(await syncAudio(store, { files, synth })).toMatchObject({ created: 0, remaining: 0 })
    expect(synth).toHaveBeenCalledTimes(expected.length)
  })

  it('hoert auf, wenn die Zeit um ist, und macht beim naechsten Mal weiter', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    const files = fakeFiles()
    let t = 0
    const synth = async () => {
      t += 10
      return Buffer.from('mp3')
    }
    const first = await syncAudio(store, { files, synth, budgetMs: 50, parallel: 1, now: () => t })
    expect(first.created).toBe(5)
    expect(first.remaining).toBeGreaterThan(0)
    const second = await syncAudio(store, { files, synth, budgetMs: 1e9 })
    expect(second.remaining).toBe(0)
  })

  it('bricht ab, wenn die Google-API nicht freigeschaltet ist', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    const files = fakeFiles()
    const synth = vi.fn(async () => {
      throw Object.assign(new Error('nicht verfuegbar'), { code: 'tts_unavailable' })
    })
    const result = await syncAudio(store, { files, synth, parallel: 1 })
    expect(synth).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ created: 0, failed: 1, error: 'nicht verfuegbar' })
  })
})
