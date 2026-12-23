import { describe, expect, it } from 'vitest'
import { addDays, diffDays, lastDays } from '../src/lib/dates.js'
import { QUALITY, schedule } from '../src/lib/sm2.js'
import { alternatives, gradeLocal, gradeOffline, normalize } from '../src/lib/grade.js'
import {
  MODE, applyAnswer, buildProblemQueue, buildVocabQueue, cardKey, isProblem, distractors, drawOrder, makeCloze, modeFor,
} from '../src/lib/session.js'
import { streak, summarize } from '../src/lib/stats.js'
import { mergeRemote, migrateData } from '../src/lib/store.js'
import { rankVoices, speechText } from '../src/lib/speech.js'
import { boardBefore, sortBoard } from '../src/lib/meeting.js'
import type { Schedule } from '../src/lib/sm2.js'
import type { Answer, Card } from '../src/lib/session.js'
import type { BoardEntry, BoardScope, Directions, FeedRound, GameRound, GameView, ProgressEntry, Word } from '../src/lib/types.js'

const TODAY = '2026-11-15'
const DIRS: Directions = ['ES-EN', 'EN-ES']
const word = (id: number, term: string, meaning: string, pos = 'Substantiv', topic = '') => ({ id: String(id), term, meaning, hint: '', pos, topic }) as Word
const VOCAB = [
  word(1, 'hola', 'hello', 'Interjektion'),
  word(2, 'la casa', 'house'),
  word(3, 'hablar', 'to speak', 'Verb'),
  word(4, 'el agua', 'water'),
  word(5, 'comer', 'to eat', 'Verb'),
]
const entry = (id: number, dir: string, patch: Partial<ProgressEntry> = {}) => ({
  id: String(id), dir, interval: 1, ef: 2.5, reps: 1, due: TODAY, errors: 0, total: 1, correct: 1, mode: MODE.mc, ts: '2026-11-14T10:00:00.000Z', ...patch,
}) as ProgressEntry
const asProgress = (...entries: ProgressEntry[]) => Object.fromEntries(entries.map((e) => [cardKey(e.id, e.dir), e]))

describe('dates', () => {
  it('rechnet ueber Monats- und Jahresgrenzen', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(diffDays('2026-11-15', '2026-11-21')).toBe(6)
    expect(lastDays(TODAY, 3)).toEqual(['2026-11-13', '2026-11-14', '2026-11-15'])
  })
})

describe('SM-2', () => {
  it('folgt den Intervallen 1, 6, dann Intervall x EF', () => {
    let s = schedule({ interval: 0, ef: 2.5, reps: 0 }, QUALITY.good, TODAY)
    expect(s).toMatchObject({ interval: 1, reps: 1, ef: 2.5, due: '2026-11-16' })
    s = schedule(s, QUALITY.good, TODAY)
    expect(s).toMatchObject({ interval: 6, reps: 2, due: '2026-11-21' })
    s = schedule(s, QUALITY.good, TODAY)
    expect(s).toMatchObject({ interval: 15, reps: 3 })
  })

  it('setzt bei falscher Antwort zurueck und senkt den Easiness-Faktor', () => {
    const s = schedule({ interval: 15, ef: 2.5, reps: 3 }, QUALITY.again, TODAY)
    expect(s).toMatchObject({ interval: 1, reps: 0, due: '2026-11-16' })
    expect(s.ef).toBeCloseTo(1.96)
  })

  it('unterscheidet die Knoepfe wie Anki schon ab der ersten Antwort', () => {
    const at = (state: Schedule) => [QUALITY.hard, QUALITY.good, QUALITY.easy].map((q) => schedule(state, q, TODAY).interval)
    expect(at({ interval: 0, ef: 2.5, reps: 0 })).toEqual([1, 1, 4])
    expect(at({ interval: 1, ef: 2.5, reps: 1 })).toEqual([3, 6, 10])
    // Ab der dritten: 10 x 1,2 / 10 x EF / 10 x EF x 1,3 (EF nach der Antwort)
    expect(at({ interval: 10, ef: 2.5, reps: 2 })).toEqual([12, 25, 34])
    // Jede Stufe liegt mindestens einen Tag ueber der vorigen, auch bei kleinem EF.
    const [hard, good, easy] = at({ interval: 2, ef: 1.3, reps: 4 })
    expect(hard).toBeGreaterThan(2)
    expect(good).toBeGreaterThan(hard)
    expect(easy).toBeGreaterThan(good)
  })

  it('haelt den Easiness-Faktor ueber 1.3 und belohnt "leicht"', () => {
    let s = { interval: 1, ef: 1.35, reps: 0 }
    for (let i = 0; i < 5; i++) s = schedule(s, QUALITY.again, TODAY)
    expect(s.ef).toBe(1.3)
    expect(schedule({ interval: 6, ef: 2.5, reps: 2 }, QUALITY.easy, TODAY).ef).toBeCloseTo(2.6)
    expect(schedule({ interval: 6, ef: 2.5, reps: 2 }, QUALITY.hard, TODAY).ef).toBeCloseTo(2.36)
  })
})

describe('Antwortpruefung', () => {
  it('normalisiert Gross-/Kleinschreibung, Satzzeichen und Klammern', () => {
    expect(normalize('  ¡Hola!  ')).toBe('hola')
    expect(normalize('house (building)')).toBe('house')
    expect(alternatives('time; weather')).toEqual(['time', 'weather'])
    expect(alternatives('el gato / la gata')).toEqual(['el gato', 'la gata'])
  })

  it('erkennt exakte Treffer und Varianten', () => {
    expect(gradeLocal('Hola', 'hola', { spanish: true }).verdict).toBe('correct')
    expect(gradeLocal('weather', 'time; weather', { spanish: false }).verdict).toBe('correct')
    expect(gradeLocal('speak', 'to speak', { spanish: false }).verdict).toBe('correct')
    expect(gradeLocal('the house', 'house', { spanish: false }).verdict).toBe('correct')
  })

  it('wertet Akzent- und Artikelfehler im Spanischen als fast richtig', () => {
    expect(gradeLocal('el dia', 'el día', { spanish: true })).toEqual({ verdict: 'almost', reason: 'accent' })
    expect(gradeLocal('pequeno', 'pequeño', { spanish: true }).verdict).toBe('almost')
    expect(gradeLocal('casa', 'la casa', { spanish: true })).toEqual({ verdict: 'almost', reason: 'article' })
    expect(gradeLocal('el casa', 'la casa', { spanish: true }).verdict).toBe('almost')
  })

  it('ueberlaesst Unklares Claude und leere Eingaben sind falsch', () => {
    expect(gradeLocal('hi', 'hello', { spanish: false }).verdict).toBeNull()
    expect(gradeLocal('perro', 'la casa', { spanish: true }).verdict).toBeNull()
    expect(gradeLocal('   ', 'hola', { spanish: true }).verdict).toBe('wrong')
  })

  it('bewertet offline Tippfehler nachsichtig, andere Woerter als falsch', () => {
    expect(gradeOffline('siempr', 'siempre', { spanish: true }).verdict).toBe('almost')
    expect(gradeOffline('perro', 'la casa', { spanish: true }).verdict).toBe('wrong')
    expect(gradeOffline('si', 'no', { spanish: true }).verdict).toBe('wrong')
  })
})

describe('Kartenauswahl', () => {
  const base = { vocab: VOCAB, dirs: DIRS, today: TODAY, newPerDay: 10, newToday: 0, sessionSize: 20, rng: () => 0.5 }

  it('fuehrt neue Woerter zuerst nur in der Richtung ES-EN ein', () => {
    const q = buildVocabQueue({ ...base, progress: {} })
    expect(q.items).toHaveLength(5)
    expect(q.items.every((i) => i.dir === 'ES-EN' && i.isNew && i.recognize)).toBe(true)
  })

  it('schaltet EN-ES frei, sobald ES-EN einmal gewusst wurde', () => {
    const progress = asProgress(entry(1, 'ES-EN', { due: '2026-11-20' }), entry(2, 'ES-EN', { reps: 0, due: '2026-11-20' }))
    const q = buildVocabQueue({ ...base, progress })
    const fresh = q.items.map((i) => cardKey(i.id, i.dir))
    expect(fresh).toContain('1|EN-ES')
    expect(fresh).not.toContain('2|EN-ES')
  })

  it('zeigt faellige Karten vor neuen und beachtet Tages- und Sitzungslimit', () => {
    const progress = asProgress(entry(1, 'ES-EN', { due: '2026-11-10' }), entry(2, 'ES-EN', { due: '2026-11-16' }))
    const q = buildVocabQueue({ ...base, progress, newPerDay: 3, newToday: 1 })
    expect(q.items[0]).toMatchObject({ id: '1', dir: 'ES-EN', isNew: false })
    expect(q.items.filter((i) => i.isNew)).toHaveLength(2)
    expect(q.dueTotal).toBe(1)

    expect(buildVocabQueue({ ...base, progress, sessionSize: 2 }).items).toHaveLength(2)
    expect(buildVocabQueue({ ...base, progress, newPerDay: 0 }).items).toHaveLength(1)
    expect(buildVocabQueue({ ...base, progress, newPerDay: 0, ignoreNewLimit: true }).items.length).toBeGreaterThan(1)
  })

  describe('Reihenfolge neuer Karten', () => {
    const topics = ['Anrede', 'Bewertung', 'Gefühl', 'Alltag']
    const many = Array.from({ length: 40 }, (_, i) => word(i + 1, `w${String(i + 1).padStart(2, '0')}`, `m${i + 1}`, '', topics[i % 4]))
    const order = (opts: { seed: string; today?: string }) =>
      buildVocabQueue({ ...base, vocab: many, progress: {}, newPerDay: 40, sessionSize: 40, ...opts }).items.map((i) => i.id)
    const sheetOrder = many.map((w) => w.id)

    it('folgt nicht der Reihenfolge des Sheets', () => {
      expect(order({ seed: 'Anna' })).not.toEqual(sheetOrder)
      expect([...order({ seed: 'Anna' })].sort()).toEqual([...sheetOrder].sort())
    })

    it('bleibt am selben Tag gleich und unterscheidet sich je Person und Tag', () => {
      expect(order({ seed: 'Anna' })).toEqual(order({ seed: 'Anna' }))
      expect(order({ seed: 'Anna' })).not.toEqual(order({ seed: 'Olli' }))
      expect(order({ seed: 'Anna' })).not.toEqual(order({ seed: 'Anna', today: '2026-11-16' }))
    })

    it('bringt kein Thema zweimal direkt hintereinander', () => {
      for (const seed of ['Anna', 'Olli', 'Tom']) {
        const ids = order({ seed })
        const topic = (id: string) => many.find((w) => w.id === id)!.topic
        for (let i = 1; i < ids.length; i++) expect(topic(ids[i])).not.toBe(topic(ids[i - 1]))
      }
    })

    it('zeigt Gegenrichtungen schon erkannter Woerter vor ganz neuen Woertern', () => {
      const progress = asProgress(entry(30, 'ES-EN', { due: '2026-11-20' }), entry(7, 'ES-EN', { due: '2026-11-20' }))
      const q = buildVocabQueue({ ...base, vocab: many, progress, newPerDay: 3, sessionSize: 3, seed: 'Anna' })
      expect(q.items.slice(0, 2).map((i) => cardKey(i.id, i.dir)).sort()).toEqual(['30|EN-ES', '7|EN-ES'])
      expect(q.items[2]).toMatchObject({ dir: 'ES-EN', isNew: true })
    })
  })

  describe('Problemwoerter', () => {
    it('gilt ab drei Fehlern, bis die Karte dreimal in Folge gewusst wurde', () => {
      expect(isProblem(entry(1, 'ES-EN', { errors: 2, reps: 0 }))).toBe(false)
      expect(isProblem(entry(1, 'ES-EN', { errors: 3, reps: 0 }))).toBe(true)
      expect(isProblem(entry(1, 'ES-EN', { errors: 5, reps: 2 }))).toBe(true)
      expect(isProblem(entry(1, 'ES-EN', { errors: 5, reps: 3 }))).toBe(false)
      expect(isProblem(null)).toBe(false)
    })

    it('ueben: nur Problemkarten, auch nicht faellige, meiste Fehler zuerst', () => {
      const progress = asProgress(
        entry(1, 'ES-EN', { errors: 3, reps: 1, due: '2026-12-01' }),
        entry(2, 'EN-ES', { errors: 6, reps: 0, due: '2026-12-01' }),
        entry(3, 'ES-EN', { errors: 4, reps: 3 }),
        entry(4, 'ES-EN', { errors: 1, reps: 0 }),
      )
      const q = buildProblemQueue({ vocab: VOCAB, progress, dirs: DIRS, sessionSize: 20, rng: () => 0.5 })
      expect(q.items.map((i) => cardKey(i.id, i.dir))).toEqual(['2|EN-ES', '1|ES-EN'])
      expect(q.total).toBe(2)
      expect(q.items[0]).toMatchObject({ recognize: false, isNew: false })
      expect(buildProblemQueue({ vocab: VOCAB, progress, dirs: DIRS, sessionSize: 1 }).items).toHaveLength(1)
    })

    it('zaehlt Problemkarten in der Statistik und laesst geklaerte weg', () => {
      const progress = asProgress(entry(1, 'ES-EN', { errors: 3, reps: 0 }), entry(2, 'ES-EN', { errors: 4, reps: 3 }))
      const s = summarize({ vocab: VOCAB, progress, days: {}, today: TODAY, dirs: DIRS })
      expect(s.problemCards).toBe(1)
      expect(s.problems.map((p) => p.entry.id)).toEqual(['1'])
    })
  })

  it('stellt die beiden Richtungen eines Worts nicht direkt hintereinander', () => {
    const progress = asProgress(entry(1, 'ES-EN'), entry(1, 'EN-ES'), entry(2, 'ES-EN'), entry(2, 'EN-ES'))
    const { items } = buildVocabQueue({ ...base, progress, newPerDay: 0 })
    for (let i = 1; i < items.length; i++) expect(items[i].id).not.toBe(items[i - 1].id)
  })

  it('waehlt drei Distraktoren, bevorzugt gleiche Wortart', () => {
    const item = { dir: 'EN-ES', recognize: false, word: VOCAB[2] }
    const options = distractors(item, VOCAB, () => 0.3)
    expect(options).toHaveLength(3)
    expect(options).not.toContain('hablar')
    expect(options![0]).toBe('comer')
    expect(distractors(item, VOCAB.slice(0, 3))).toBeNull()
    // In der Richtung Wort -> Bedeutung stehen Bedeutungen zur Auswahl.
    expect(distractors({ ...item, recognize: true }, VOCAB, () => 0.3)).toContain('to eat')
  })

  it('nimmt bei Jugendwoertern Antworten aus demselben Thema, aber keine Synonyme', () => {
    const slang = [
      { ...word(1, 'cringe', 'peinlich', '', 'Bewertung'), similar: ['Ohio'] },
      word(2, 'Ohio', 'peinlich-seltsam', '', 'Bewertung'),
      word(3, 'lost', 'ahnungslos', '', 'Bewertung'),
      word(4, 'wack', 'lahm', '', 'Bewertung'),
      word(5, 'tuff', 'beeindruckend', '', 'Bewertung'),
      word(6, 'Crush', 'Schwarm', '', 'Liebe'),
      word(7, 'Digga', 'Kumpel', '', 'Anrede'),
    ]
    const item = { dir: 'W-B', recognize: true, word: slang[0] }
    for (const seed of [0.1, 0.5, 0.9]) {
      const options = distractors(item, slang, () => seed, 'sameTopic')
      expect([...options!].sort()).toEqual(['ahnungslos', 'beeindruckend', 'lahm'])
    }
    // Die Sperre gilt in beide Richtungen, auch wenn nur ein Wort sie eintraegt.
    expect(distractors({ ...item, word: slang[1] }, slang, () => 0.5, 'sameTopic')).not.toContain('peinlich')
    // Fehlen andere Woerter, sind Synonyme besser als gar keine Auswahl.
    expect(distractors(item, slang.slice(0, 4), () => 0.5, 'sameTopic')).toContain('peinlich-seltsam')
  })

  it('baut Lueckensaetze aus dem Beispielsatz', () => {
    expect(makeCloze('cringe', 'Sein Tanzvideo ist so cringe.')).toEqual({ text: 'Sein Tanzvideo ist so _____.', match: 'cringe' })
    expect(makeCloze('Talahon', 'Da stehen die Talahons.')).toEqual({ text: 'Da stehen die _____.', match: 'Talahons' })
    expect(makeCloze('Digga / Digger', 'Digga, hast du das gesehen?')!.match).toBe('Digga')
    // Kein Treffer in laengeren Woertern oder bei stark gebeugten Formen.
    expect(makeCloze('Fit', 'Zeig mal dein Fitnessstudio.')).toBeNull()
    expect(makeCloze('ghosten', 'Sie hat mich geghostet.')).toBeNull()
    expect(makeCloze('', 'Satz.')).toBeNull()
  })

  it('arbeitet mit den Richtungen jedes Stapels', () => {
    const q = buildVocabQueue({ ...base, dirs: ['W-B', 'B-W'], progress: asProgress(entry(1, 'W-B', { due: '2026-11-20' })) })
    const keys = q.items.map((i) => cardKey(i.id, i.dir))
    expect(keys).toContain('1|B-W')
    expect(keys).toContain('2|W-B')
    expect(q.items.find((i) => i.dir === 'B-W')!.recognize).toBe(false)
  })

  it('nutzt Multiple Choice nur fuer nicht hochgestufte Karten', () => {
    expect(modeFor({ entry: null }, true)).toBe(MODE.mc)
    expect(modeFor({ entry: null }, false)).toBe(MODE.type)
    expect(modeFor({ entry: { mode: MODE.type } }, true)).toBe(MODE.type)
  })
})

describe('Zufallsmodus', () => {
  const ids = ['1', '2', '3', '4', '5']

  it('zeigt jedes Wort genau einmal pro Durchgang', () => {
    const order = drawOrder(ids)
    expect([...order].sort()).toEqual(ids)
    expect(drawOrder([])).toEqual([])
  })

  it('beginnt einen neuen Durchgang nicht mit dem zuletzt gezeigten Wort', () => {
    for (const seed of [0, 0.2, 0.4, 0.6, 0.8, 0.99]) {
      for (const last of ids) expect(drawOrder(ids, last, () => seed)[0]).not.toBe(last)
    }
    // Bei nur einem Wort geht es nicht anders.
    expect(drawOrder(['1'], '1')).toEqual(['1'])
  })
})

describe('Lernstand fortschreiben', () => {
  const answer = (patch: Partial<Answer> = {}): Answer => ({ id: '1', dir: 'ES-EN', quality: QUALITY.good, verdict: 'correct', mode: MODE.mc, word: 'hola', today: TODAY, now: 'T1', ...patch })

  it('legt neue Karten an und stuft nach zwei gewussten Abfragen zum Tippen hoch', () => {
    const first = applyAnswer(null, answer())
    expect(first).toMatchObject({ reps: 1, interval: 1, mode: MODE.mc, total: 1, correct: 1, errors: 0, last: 'richtig', due: '2026-11-16' })
    const second = applyAnswer(first, answer())
    expect(second).toMatchObject({ reps: 2, interval: 6, mode: MODE.type })
  })

  it('zaehlt Fehler und merkt sich "fast richtig"', () => {
    const wrong = applyAnswer(entry(1, 'ES-EN', { reps: 3, interval: 15 }), answer({ quality: QUALITY.again, verdict: 'wrong', mode: MODE.type }))
    expect(wrong).toMatchObject({ reps: 0, interval: 1, errors: 1, total: 2, correct: 1, last: 'falsch', mode: MODE.type })
    expect(applyAnswer(null, answer({ quality: QUALITY.hard, verdict: 'almost' })).last).toBe('fast richtig')
  })
})

describe('Statistik', () => {
  it('zaehlt den Streak auch, wenn heute noch nicht gelernt wurde', () => {
    const days = { '2026-11-13': { reviews: 4 }, '2026-11-14': { reviews: 2 } }
    expect(streak(days, TODAY)).toBe(2)
    expect(streak({ ...days, [TODAY]: { reviews: 1 } }, TODAY)).toBe(3)
    expect(streak({ '2026-11-12': { reviews: 4 } }, TODAY)).toBe(0)
  })

  it('fasst Lernstand und Problemwoerter zusammen', () => {
    const progress = asProgress(
      entry(1, 'ES-EN', { reps: 4, interval: 30, due: '2026-12-01', total: 6, correct: 6 }),
      entry(2, 'ES-EN', { errors: 4, total: 5, correct: 1 }),
      entry(9, 'ES-EN'), // Wort wurde im Sheet geloescht
    )
    const days = { [TODAY]: { reviews: 4, correct: 3, newCards: 1 } }
    const s = summarize({ vocab: VOCAB, progress, days, today: TODAY, dirs: DIRS })
    expect(s).toMatchObject({ words: 5, wordsLearned: 2, wordsNew: 3, dueVocab: 1, streak: 1 })
    expect(s.stages).toEqual({ new: 8, learning: 1, young: 0, mature: 1 })
    expect(s.accuracyWeek).toBe(0.75)
    expect(s.problems.map((p) => p.word.term)).toEqual(['la casa'])
    expect(s.byDirection['ES-EN']).toMatchObject({ total: 11, correct: 7 })
  })

  it('zaehlt gelernte Woerter je Thema', () => {
    const vocab = [word(1, 'cringe', 'peinlich', '', 'Bewertung'), word(2, 'lost', 'ahnungslos', '', 'Bewertung'), word(3, 'Crush', 'Schwarm', '', 'Liebe')]
    const s = summarize({ vocab, progress: asProgress(entry(1, 'W-B')), days: {}, today: TODAY, dirs: ['W-B', 'B-W'] })
    expect(s.byTopic).toEqual([
      { topic: 'Bewertung', total: 2, learned: 1 },
      { topic: 'Liebe', total: 1, learned: 0 },
    ])
    expect(s.byDirection['W-B']).toMatchObject({ total: 1, correct: 1 })
  })
})

describe('Aussprache', () => {
  const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService })
  const voices = [
    voice('Samantha', 'en-US'),
    voice('Paulina', 'es-MX'),
    voice('Mónica', 'es-ES'),
    voice('Mónica (Enhanced)', 'es-ES'),
    voice('Google español', 'es_US', false),
  ]

  it('findet deutsche Stimmen fuer den Stapel Jugendwoerter', () => {
    const german = [...voices, voice('Anna', 'de-DE'), voice('Petra (Premium)', 'de-DE'), voice('Lena', 'de-AT')]
    expect(rankVoices(german, 'de').map((v) => v.name)).toEqual(['Petra (Premium)', 'Anna', 'Lena'])
  })

  it('bereitet Text zum Vorlesen auf', () => {
    expect(speechText('el gato / la gata (Tier)')).toBe('el gato, la gata')
    expect(speechText('  ¿Cómo   estás? ')).toBe('¿Cómo estás?')
    expect(speechText('')).toBe('')
  })
})

describe('Gespeicherte Daten aelterer Versionen', () => {
  it('benennt die alten Vokabelfelder um', () => {
    const old = { vocab: [{ id: '1', es: 'hola', en: 'hello', de: 'hallo', pos: 'Interjektion', exEs: '¡Hola!', exEn: 'Hello!', topic: 'x' }], claude: true }
    expect(migrateData(old)).toEqual({
      vocab: [{ id: '1', term: 'hola', meaning: 'hello', hint: 'hallo', pos: 'Interjektion', ex: '¡Hola!', exGloss: 'Hello!', topic: 'x' }],
      claude: true,
    })
    const current = { vocab: [{ id: '1', term: 'hola', meaning: 'hello' } as Word] }
    expect(migrateData(current)).toBe(current)
    expect(migrateData({ vocab: [] })).toEqual({ vocab: [] })
  })
})

describe('Abgleich mit dem Sheet', () => {
  it('uebernimmt den Serverstand, behaelt aber ungesendete Aenderungen', () => {
    const local = { a: { v: 'lokal-a' }, b: { v: 'lokal-b' }, c: { v: 'lokal-c' } }
    const remote = [{ k: 'a', v: 'server-a' }, { k: 'b', v: 'server-b' }]
    const merged = mergeRemote(local, remote, ['b', 'c'], (x) => x.k)
    expect(merged.a.v).toBe('server-a')
    expect(merged.b.v).toBe('lokal-b')
    expect(merged.c.v).toBe('lokal-c')
  })

  it('behaelt lokale Eintraege, die neuer sind als der Serverstand', () => {
    const local = { a: { ts: '2' }, b: { ts: '1' }, weg: { ts: '1' } }
    const remote = [{ k: 'a', ts: '1' }, { k: 'b', ts: '3' }]
    const merged = mergeRemote(local, remote, [], (x) => x.k, (mine, theirs) => mine.ts > theirs.ts)
    expect(merged.a).toBe(local.a)
    expect(merged.b.ts).toBe('3')
    // Im Sheet geloeschte Zeilen verschwinden auch lokal.
    expect(merged.weg).toBeUndefined()
  })
})

describe('Filter fuer Jugendwoerter', async () => {
  const { DECKS } = await import('../src/lib/decks.js')
  const { DEFAULT_FILTER, describeFilter, filterActive, filterVocab, isWinner, newPerDayOf, topicsOf } = await import('../src/lib/filters.js')
  const deck = DECKS.jw
  const w = (id: number, term: string, topic: string, year = '', flag = '') => ({ id: String(id), term, meaning: term, topic, year, flag }) as Word
  const vocab = [
    w(1, 'cringe', 'Bewertung', '2021'),
    w(2, 'sus', 'Bewertung', '2021'),
    w(3, 'Aura', 'Stil', '2024'),
    w(4, 'Lauch', 'Personen', '2018', 'abwertend'),
    w(5, 'goonen', 'Liebe', '2025', 'derb, sexuell'),
    w(6, 'Digga', 'Anrede'),
    w(7, 'Crush', 'Liebe'),
  ]
  const ids = (list: Word[]) => list.map((x) => x.id)

  it('laesst ohne Filter alles durch', () => {
    expect(filterVocab(vocab, DEFAULT_FILTER, deck)).toHaveLength(7)
    expect(filterActive(DEFAULT_FILTER, vocab)).toBe(false)
  })

  it('filtert nach Auswahl und Gewinnern', () => {
    expect(ids(filterVocab(vocab, { ...DEFAULT_FILTER, selection: 'year' }, deck))).toEqual(['1', '2', '3', '4', '5'])
    expect(ids(filterVocab(vocab, { ...DEFAULT_FILTER, selection: 'winner' }, deck))).toEqual(['1', '3'])
    expect(isWinner(w(9, 'Das Crazy', ''), deck)).toBe(true)
    expect(isWinner(w(9, 'cringe', ''), { ...deck, winners: undefined })).toBe(false)
  })

  it('filtert nach Themen und blendet derbe Woerter aus', () => {
    const filter = { ...DEFAULT_FILTER, topics: ['Liebe', 'Gibt es nicht mehr'], hideCrude: true }
    expect(ids(filterVocab(vocab, filter, deck))).toEqual(['7'])
    expect(describeFilter(filter, vocab)).toBe('Liebe · ohne derbe Wörter')
    expect(ids(filterVocab(vocab, { ...DEFAULT_FILTER, hideCrude: true }, deck))).toEqual(['1', '2', '3', '6', '7'])
    // Ein Thema, das es im Sheet nicht mehr gibt, filtert nichts weg.
    expect(filterVocab(vocab, { ...DEFAULT_FILTER, topics: ['Weg'] }, deck)).toHaveLength(7)
    expect(filterActive({ ...DEFAULT_FILTER, topics: ['Weg'] }, vocab)).toBe(false)
  })

  it('sortiert Themen nach Haeufigkeit', () => {
    expect(topicsOf(vocab)).toEqual(['Bewertung', 'Liebe', 'Anrede', 'Personen', 'Stil'])
  })

  it('fuehrt neue Karten pro Tag je Stapel', () => {
    expect(newPerDayOf({ newPerDay: 10 }, 'jw')).toBe(10)
    expect(newPerDayOf({ newPerDay: 10, newPerDayByDeck: { jw: 5 } }, 'jw')).toBe(5)
    expect(newPerDayOf({ newPerDay: 10, newPerDayByDeck: { jw: 0 } }, 'jw')).toBe(0)
  })
})

describe('Meeting-Challenge', async () => {
  const { DECKS } = await import('../src/lib/decks.js')
  const { DEFAULT_FILTER } = await import('../src/lib/filters.js')
  const { drawMeeting, meetingPool, meetingStats } = await import('../src/lib/meeting.js')
  const w = (id: number, flag = '', year = '') => ({ id: String(id), term: `w${id}`, meaning: `m${id}`, topic: 'T', flag, year }) as Word
  const vocab = [w(1), w(2), w(3), w(4), w(5), w(6, 'derb'), w(7, 'abwertend'), w(8, 'sexuell')]

  it('laesst derbe Woerter immer weg, auch ohne Filter', () => {
    const pool = meetingPool(vocab, DEFAULT_FILTER, DECKS.jw)
    expect(pool.map((x) => x.id)).toEqual(['1', '2', '3', '4', '5'])
  })

  it('zieht drei verschiedene Woerter, bevorzugt noch nicht untergebrachte', () => {
    const pool = meetingPool(vocab, DEFAULT_FILTER, DECKS.jw)
    const history = [{ id: '1', done: true }, { id: '2', done: true }, { id: '3', done: false }]
    for (const seed of [0, 0.3, 0.7, 0.99]) {
      const ids = drawMeeting(pool, history, [], () => seed)
      expect(new Set(ids).size).toBe(3)
      expect(ids).not.toContain('1')
      expect(ids).not.toContain('2')
    }
  })

  it('zieht beim Neuziehen moeglichst andere Woerter', () => {
    const pool = meetingPool(vocab, DEFAULT_FILTER, DECKS.jw)
    const ids = drawMeeting(pool, [], ['1', '2', '3'], () => 0.5)
    expect(ids.slice(0, 2).sort()).toEqual(['4', '5'])
    expect(ids).toHaveLength(3)
  })

  it('kommt mit weniger als drei Woertern aus', () => {
    expect(drawMeeting([w(1), w(2)], [], [])).toHaveLength(2)
    expect(drawMeeting([], [], [])).toEqual([])
  })

  it('zaehlt geschaffte Challenges und die Serie', () => {
    expect(meetingStats([])).toEqual({ tried: 0, done: 0, streak: 0 })
    const h = [{ done: true }, { done: false }, { done: true }, { done: true }]
    expect(meetingStats(h)).toEqual({ tried: 4, done: 3, streak: 2 })
  })
})

describe('Meeting-Challenge: Startseite', async () => {
  const { roundBadges, teaserState } = await import('../src/lib/meeting.js')
  // Stand wie aus gameView (api/_lib/game.ts), nur mit den Feldern, die hier zaehlen
  const game = (patch: Record<string, unknown> = {}, round: Partial<GameRound> = {}) => ({
    round: { phase: 'pick', trial: false, tipUntil: null, canSay: false, ...round },
    mine: null,
    draw: null,
    canDraw: false,
    targets: [],
    ...patch,
  }) as unknown as GameView
  const target = (id: string, ticked = false, myTip: object | null = null) => ({ id, player: `P${id}`, ticked, myTip })

  it('nennt, was im Spiel ansteht - die erste passende Zeile gewinnt', () => {
    expect(teaserState(null)).toMatchObject({ urgent: false })
    expect(teaserState(game({ canDraw: true }))).toEqual({ hint: 'Diese Woche ist noch alles offen: Du kannst drei Wörter ziehen.', urgent: true })
    expect(teaserState(game({ draw: { options: ['1'] } }))).toEqual({ hint: 'Deine Auswahl wartet – such dir ein Wort aus.', urgent: true })
    expect(teaserState(game({ targets: [target('a'), target('b')] }))).toEqual({ hint: '2 Tipps fehlen noch.', urgent: true })
    expect(teaserState(game({ targets: [target('a')] }))).toEqual({ hint: 'Ein Tipp fehlt noch.', urgent: true })
    expect(teaserState(game({}, { phase: 'countdown' })).urgent).toBe(false)
    expect(teaserState(game({}, { phase: 'closed' }))).toEqual({ hint: 'Runde aufgelöst – schau dir an, wer was gesagt hat.', urgent: false })
  })

  it('stellt das eigene Wort vor alles andere', () => {
    const mine = { word: 'cringe', status: 'open' }
    expect(teaserState(game({ mine }))).toEqual({ hint: 'Dein Wort für diese Runde:', urgent: false })
    expect(teaserState(game({ mine }, { trial: true })).hint).toBe('Dein Wort für die Proberunde:')
    // Fehlt ein Tipp, bleibt der Text beim Wort - aber der Knopf wird hervorgehoben.
    expect(teaserState(game({ mine, targets: [target('a')] }))).toEqual({ hint: 'Dein Wort für diese Runde:', urgent: true })
    // Ab Meeting-Beginn: abhaken
    expect(teaserState(game({ mine }, { canSay: true }))).toEqual({ hint: 'Dein Wort für diese Runde – nach dem Meeting abhaken:', urgent: true })
    expect(teaserState(game({ mine: { ...mine, status: 'said' } }, { canSay: true })).urgent).toBe(false)
  })

  it('fasst die Mitspieler auf der Startseite in einem Hinweis zusammen', () => {
    const tipped = { wordId: '1', word: 'w1' }
    const texts = (g: GameView) => roundBadges(g, 0, { compact: true }).map((b) => b.text)
    expect(texts(game())).toEqual([])
    expect(texts(game({ targets: [target('a', false, tipped)] }))).toEqual(['1 mit Wort'])
    expect(texts(game({ targets: [target('a', true, tipped), target('b', false, tipped), target('c', false, tipped)] }))).toEqual(['3 mit Wort · 1 abgehakt'])
    expect(texts(game({ targets: [target('a', true, tipped), target('b', true, tipped)] }))).toEqual(['Alle haben abgehakt'])
    // Proberunde, Countdown und fehlende Tipps bleiben eigene Hinweise.
    const busy = game({ targets: [target('a')] }, { trial: true, tipUntil: new Date(30 * 60_000).toISOString() })
    expect(texts(busy)).toEqual(['Proberunde – zählt nicht', 'Noch 30 Min. bis zur Auflösung', 'Ein Tipp fehlt noch', '1 mit Wort'])
  })

  it('zeigt in der Uebersicht weiter jeden Mitspieler einzeln', () => {
    const texts = roundBadges(game({ targets: [target('a', true, {}), target('b', false, {})] })).map((b) => b.text)
    expect(texts).toEqual(['Pa hat abgehakt', 'Pb hat ein Wort'])
    expect(roundBadges(game({}, { phase: 'closed' }), 0, { compact: true })).toEqual([])
  })
})

describe('Rangliste vor und nach einer Runde', () => {
  const points = { placed: 3, spotted: 1 }
  const board = [
    { name: 'Anna', month: 4, total: 9, placed: 2, spotted: 1 },
    { name: 'Ben', month: 3, total: 10, placed: 3, spotted: 1 },
    { name: 'Tom', month: 0, total: 0, placed: 0, spotted: 0 },
  ]
  const round = {
    date: '2026-12-18',
    trial: false,
    entries: [
      { player: 'Anna', said: true, tips: [{ player: 'Tom', correct: false }] },
      { player: 'Tom', said: false, tips: [{ player: 'Anna', correct: true }] },
    ],
  } as FeedRound
  const names = (list: BoardEntry[], scope?: BoardScope) => sortBoard(list, scope).map((p) => p.name)

  it('zieht die Punkte der Runde ab', () => {
    const before = boardBefore(board, round, points, '2026-12')!
    expect(before[0]).toMatchObject({ month: 1, total: 6 })
    expect(before[1]).toEqual(board[1])
    expect(names(before)).toEqual(['Ben', 'Anna', 'Tom'])
    expect(names(board)).toEqual(['Anna', 'Ben', 'Tom'])
    expect(names(board, 'total')).toEqual(['Ben', 'Anna', 'Tom'])
  })

  it('laesst den Monat stehen, wenn die Runde zum Vormonat gehoert', () => {
    expect(boardBefore(board, { ...round, date: '2026-11-27' }, points, '2026-12')![0]).toMatchObject({ month: 4, total: 6 })
  })

  it('hat ohne Punkte nichts zu zeigen', () => {
    expect(boardBefore(board, { ...round, trial: true }, points, '2026-12')).toBe(null)
    expect(boardBefore(board, { ...round, entries: [round.entries[1]] }, points, '2026-12')).toBe(null)
    expect(boardBefore(board, undefined, points, '2026-12')).toBe(null)
  })
})
