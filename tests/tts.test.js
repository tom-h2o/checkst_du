import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { ensureSchema } from '../api/_lib/schema.js'
import { slangFromRow } from '../api/_lib/rows.js'
import { TABS, dataRange } from '../api/_lib/schema.js'
import {
  DEFAULT_VOICE, MAX_CHARS, audioForWord, audioMap, audioPath, cleanText, ensureAudio, forgetListing, synthesize, syncAudio, wordTexts,
} from '../api/_lib/tts.js'

// Nachbau von Vercel Blob
function fakeFiles() {
  let manifest = new Map()
  return {
    get manifest() {
      return manifest
    },
    readManifest: vi.fn(async () => new Map(manifest)),
    writeManifest: vi.fn(async (m) => {
      manifest = new Map(m)
    }),
    put: vi.fn(async (path) => `https://blob.test/${path}`),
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

  it('meldet eine nicht freigeschaltete Google-API als 503, andere Fehler nur fuer den Text', async () => {
    const reply = (status) => async () => ({ ok: false, status, json: async () => ({ error: { message: 'kaputt' } }) })
    const token = async () => 'tok'
    await expect(synthesize('Digga', { fetchImpl: reply(403), token })).rejects.toMatchObject({ status: 503, code: 'tts_unavailable' })
    await expect(synthesize('Digga', { fetchImpl: reply(400), token })).rejects.toMatchObject({ status: 502, code: 'tts_failed' })
    await expect(synthesize('Digga', { fetchImpl: reply(429), token })).rejects.toMatchObject({ status: 502, code: 'tts_failed' })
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

    // Index nur einmal geschrieben, keine Liste noetig
    expect(files.writeManifest).toHaveBeenCalledTimes(1)
    expect(files.manifest.size).toBe(expected.length)

    // zweiter Lauf (auch auf einer frischen Server-Instanz): nichts mehr zu tun
    forgetListing()
    expect(await syncAudio(store, { files, synth })).toMatchObject({ created: 0, remaining: 0 })
    expect(synth).toHaveBeenCalledTimes(expected.length)
    expect(files.writeManifest).toHaveBeenCalledTimes(1)
  })

  it('macht nach einem abgelehnten Text mit den uebrigen weiter', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    const files = fakeFiles()
    let calls = 0
    const synth = async () => {
      if (calls++ === 0) throw Object.assign(new Error('abgelehnt'), { code: 'tts_failed' })
      return Buffer.from('mp3')
    }
    const result = await syncAudio(store, { files, synth, parallel: 1 })
    expect(result.failed).toBe(1)
    expect(result.remaining).toBe(1)
    expect(result.created).toBeGreaterThan(50)
  })

  it('erzeugt nach dem Annehmen genau die Dateien des neuen Worts', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    const [word] = await wordsOf(store)
    const files = fakeFiles()
    const synth = vi.fn(async () => Buffer.from('mp3'))
    expect(await audioForWord(store, word.id, { files, synth })).toBe(wordTexts([word]).length)
    expect(synth.mock.calls.map((c) => c[0])).toEqual(wordTexts([word]))
    expect(await audioForWord(store, 'gibt-es-nicht', { files, synth })).toBe(0)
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
