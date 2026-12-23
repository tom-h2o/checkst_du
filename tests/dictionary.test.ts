import { describe, expect, it } from 'vitest'
import { cardStage, findExact, fold, searchWords, stageOf } from '../src/lib/dictionary.js'
import { platformOf } from '../src/lib/install.js'
import type { ProgressEntry, Word } from '../src/lib/types.js'

const dirs = ['W-B', 'B-W']
const w = (id: string, term: string, meaning: string, extra: Partial<Word> = {}) => ({ id, term, meaning, note: '', topic: 'Bewertung', ...extra }) as Word
const vocab = [
  w('1', 'lost', 'ahnungslos, planlos'),
  w('2', 'Ehrenmann', 'jemand, der etwas Gutes tut', { topic: 'Personen & Typen' }),
  w('3', 'cringe', 'peinlich', { note: 'Englisch für Zusammenzucken' }),
  w('4', 'überkrass', 'sehr beeindruckend'),
  w('5', 'Lowkey', 'eher leise, unauffällig'),
]
const entry = (patch: Partial<ProgressEntry>) => ({ reps: 1, interval: 1, ...patch }) as ProgressEntry

describe('Woerterbuch', () => {
  it('sucht ohne Gross-/Kleinschreibung und Akzente, Treffer im Wort zuerst', () => {
    expect(fold('Überkrass')).toBe('uberkrass')
    expect(searchWords(vocab, { query: 'uber' }).map((x) => x.id)).toEqual(['4'])
    expect(searchWords(vocab, { query: 'LO' }).map((x) => x.term)).toEqual(['lost', 'Lowkey'])
    // "eh": Wortanfang (Ehrenmann) vor Treffern nur in der Bedeutung ("eher leise", "sehr beeindruckend")
    expect(searchWords(vocab, { query: 'eh' }).map((x) => x.term)).toEqual(['Ehrenmann', 'Lowkey', 'überkrass'])
    // Wortinneres vor Bedeutung
    expect(searchWords(vocab, { query: 'krass' }).map((x) => x.term)).toEqual(['überkrass'])
    expect(searchWords(vocab, { query: 'zusammenzucken' }).map((x) => x.id)).toEqual(['3'])
    expect(searchWords(vocab, { query: 'peinlich' }).map((x) => x.id)).toEqual(['3'])
  })

  it('sortiert ohne Suche alphabetisch und filtert nach Thema', () => {
    expect(searchWords(vocab).map((x) => x.term)).toEqual(['cringe', 'Ehrenmann', 'lost', 'Lowkey', 'überkrass'])
    expect(searchWords(vocab, { topic: 'Personen & Typen' }).map((x) => x.id)).toEqual(['2'])
  })

  it('bestimmt den Stand eines Worts ueber beide Richtungen', () => {
    const progress = {
      '1|W-B': entry({ reps: 3, interval: 30 }), '1|B-W': entry({ reps: 4, interval: 25 }),
      '2|W-B': entry({ reps: 3, interval: 30 }),
    }
    expect(stageOf(vocab[0], progress, dirs)).toBe('mature')
    expect(stageOf(vocab[1], progress, dirs)).toBe('learning')
    expect(stageOf(vocab[2], progress, dirs)).toBe('new')
    expect(searchWords(vocab, { stage: 'new', progress, dirs }).map((x) => x.id)).toEqual(['3', '5', '4'])
    expect(cardStage(undefined)).toBe('neu')
    expect(cardStage(entry({ reps: 1 }))).toBe('lernend')
    expect(cardStage(entry({ reps: 2, interval: 5 }))).toBe('jung')
  })

  it('findet ein schon vorhandenes Wort', () => {
    expect(findExact(vocab, '  LOST ')?.id).toBe('1')
    expect(findExact(vocab, 'neu')).toBeNull()
    expect(findExact(vocab, '')).toBeNull()
  })
})

describe('Homescreen-Hinweis', () => {
  it('erkennt iPhone, iPad, Android und Computer', () => {
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari', 5)).toBe('ios')
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', 5)).toBe('ios')
    expect(platformOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari', 0)).toBe('desktop')
    expect(platformOf('Mozilla/5.0 (Linux; Android 15; Pixel 9) Chrome/140 Mobile', 5)).toBe('android')
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140', 0)).toBe('desktop')
  })
})
