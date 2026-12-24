// Datenbank: Einrichten beim ersten Start, Uebernahme aus dem Google Sheet und
// gleichzeitige Zuege. Laeuft gegen ein echtes Postgres im Speicher.
import { generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { playMove } from '../api/game.js'
import { getStore } from '../api/_lib/store.js'
import { JUGENDWOERTER } from '../api/_lib/jugendwoerter.js'
import { DB_START_MS, all, freshStore, openTestDb } from './db.js'

const reset = async () => {
  await globalThis.__checkstduDb!.query('drop schema public cascade')
  await globalThis.__checkstduDb!.query('drop schema if exists vorschau cascade')
  await globalThis.__checkstduDb!.query('create schema public')
}

/** Ein kleines Sheet, wie es die App bis Dezember 2026 gefuehrt hat. */
const SHEET = {
  Jugendwoerter: [
    ['ID', 'Wort', 'Bedeutung', 'Erklaerung', 'Beispielsatz', 'Beispielsatz_Standarddeutsch', 'Thema', 'Jahr', 'Hinweis', 'Aehnlich'],
    [1, 'cringe', 'peinlich', '', '', '', 'Bewertung', 2021, '', 'Ohio; Bro / Brudi'],
    [1, 'doppelt', 'gilt nicht'],
    [],
    [200, 'Eigenes', 'selbst eingetragen'],
  ],
  Nutzer: [['Name', 'Zugangscode'], ['Anna', 'anna-code-1'], ['Tom', 'APP-PASSWORT'], ['Ben', 'kurz']],
  Lernstand: [
    ['Karten_ID', 'Richtung', 'Intervall', 'Easiness_Faktor', 'Wiederholungen', 'Naechste_Faelligkeit', 'Letzte_Antwort', 'Fehlerzaehler', 'Modus', 'Abfragen_gesamt', 'Richtig_gesamt', 'Aktualisiert', 'Wort', 'Nutzer'],
    [1, 'W-B', '6', '2,36', 2, '21.11.2026', 'richtig', '', 'MC', 3, 2, '2026-11-15T10:00:00.123Z', 'cringe'],
    ['1', 'W-B', 1, 2.5, 1, 46347, 'richtig', 0, 'MC', 1, 1, '2026-11-15T10:00:00.000Z', 'cringe', 'Anna'],
    ['1', 'W-B', 9, 2.5, 4, '2026-12-01', 'richtig', 0, 'MC', 5, 5, '2026-11-20T10:00:00.000Z', 'cringe', 'Anna'],
  ],
  Verlauf: [['Datum', 'Abfragen', 'Richtig', 'Neue_Karten', 'Nutzer'], ['2026-11-15', 2, 2, 1], ['2026-11-15', 5, 4, 3, 'Anna'], ['kein Datum', 1, 1, 1, 'Anna']],
  Einstellungen: [['Schluessel', 'Wert'], ['meeting_termin', '{"weekday":4,"hour":14,"minute":0}'], ['push_abo_abc', '{"endpoint":"https://web.push.apple.com/x"}']],
  Challenges: [
    ['ID', 'Runde', 'Nutzer', 'Wort_ID', 'Wort', 'Status', 'Gestartet', 'Erledigt', 'Optionen', 'Neu_gezogen'],
    ['a', '2026-11-27 neu gestartet', 'Tom', '1', 'cringe', 'offen', '2026-11-23T10:00:00+01:00', '', '1,200', 1],
    ['b', '2026-11-27', 'Tom', 200, 'Eigenes', 'gesagt', '2026-11-23T11:00:00+01:00', '2026-11-27T09:12:00+01:00', '1,200', '', '2026-11-23T11:01:00+01:00'],
  ],
  Tipps: [
    ['Challenge_ID', 'Runde', 'Nutzer', 'Wort_ID', 'Wort', 'Zeit'],
    ['b', '2026-11-27', 'Anna', '1', 'cringe', '2026-11-27T09:13:00+01:00'],
    ['b', '2026-11-27', 'Anna', '200', 'Eigenes', '2026-11-27T09:14:00+01:00'],
  ],
  Feedback: [
    ['ID', 'Zeit', 'Nutzer', 'Art', 'Text', 'Geraet', 'App_Stand', 'Status', 'Antwort', 'Antwort_Zeit', 'Ich_auch', 'Geaendert'],
    ['fb-1', '2026-12-01T10:00:00+01:00', 'Anna', 'Fehler', 'geht nicht', 'iPhone', '1', '', '', '', 'Tom, Ben'],
  ],
  Vorschlaege: [
    ['ID', 'Zeit', 'Nutzer', 'Wort', 'Bedeutung', 'Erklaerung', 'Beispielsatz', 'Beispielsatz_Standarddeutsch', 'Thema', 'Hinweis', 'Mit_Claude', 'Status', 'Begruendung', 'Entschieden', 'Wort_ID'],
    ['wv-1', '2026-12-01T10:00:00+01:00', 'Anna', 'Rizz', 'Charme', '', '', '', '', '', 'ja', 'angenommen', '', '2026-12-02T10:00:00+01:00', 200],
  ],
}

/** Antwortet anstelle von Google. */
function fakeGoogle(sheet: Record<string, unknown[][]>, status = 200) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
  vi.stubEnv('GOOGLE_SHEET_ID', 'sheet')
  vi.stubEnv('GOOGLE_SERVICE_ACCOUNT_JSON', JSON.stringify({ client_email: 'a@b', private_key: privateKey }))
  const calls: string[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    calls.push(init.method ?? 'GET')
    if (String(url).includes('oauth2')) return Response.json({ access_token: 't', expires_in: 0 })
    const tabs = new URL(url).searchParams.getAll('ranges').map((r) => /^'(.+)'!/.exec(r)![1])
    return Response.json(status === 200 ? { valueRanges: tabs.map((tab) => ({ values: sheet[tab] })) } : { error: { message: 'kaputt' } }, { status })
  })
  return calls
}

beforeAll(openTestDb, DB_START_MS)
beforeEach(async () => {
  await reset()
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('Einrichten', () => {
  it('legt die Tabellen beim ersten Zugriff an und fuellt die Startliste einmal', async () => {
    vi.stubEnv('OWNER_NAME', 'Tom')
    const store = getStore()
    expect(await all(store, 'words')).toHaveLength(JUGENDWOERTER.length)
    expect(await all(store, 'users')).toEqual([{ name: 'Tom', code: '', owner: true }])
    expect((await all(store, 'words'))[0].similar).toBeInstanceOf(Array)
  })

  it('ergaenzt eine fehlende Spalte, ohne Daten zu verlieren', async () => {
    const store = getStore()
    await store.save('days', [{ user: 'Ich', date: '2026-11-15', reviews: 4 }])
    await store.remove('words', { id: '1' })
    await globalThis.__checkstduDb!.query('alter table days drop column new_cards')
    await store.save('days', [{ user: 'Ich', date: '2026-11-16', newCards: 2 }])
    expect((await all(store, 'days')).map((d) => [d.reviews, d.newCards])).toEqual([[4, 0], [0, 2]])
    // Geloeschtes kommt nicht zurueck.
    expect(await all(store, 'words')).toHaveLength(JUGENDWOERTER.length - 1)
  })

  it('richtet auch bei gleichzeitigen Zugriffen nur einmal ein', async () => {
    const lists = await Promise.all([1, 2, 3].map(() => all(getStore(), 'words')))
    expect(lists.map((l) => l.length)).toEqual([1, 2, 3].map(() => JUGENDWOERTER.length))
  })
})

describe('Uebernahme aus dem Google Sheet', () => {
  it('holt alle Daten und schreibt nichts ins Sheet', async () => {
    const calls = fakeGoogle(SHEET)
    const store = getStore()
    const d = await store.load('users', 'words', 'progress', 'days', 'settings', 'challenges', 'tips', 'feedback', 'proposals')
    expect(calls).toEqual(['POST', 'GET']) // Anmeldung und eine Leseanfrage
    expect(d.users).toEqual([{ name: 'Tom', code: '', owner: true }, { name: 'Anna', code: 'anna-code-1', owner: false }])
    expect(d.words.map((w) => [w.id, w.term, w.year, w.similar])).toEqual([['1', 'cringe', '2021', ['Ohio', 'Bro / Brudi']], ['200', 'Eigenes', '', []]])
    expect(d.progress).toEqual([
      { user: 'Tom', id: '1', dir: 'W-B', interval: 6, ef: 2.36, reps: 2, due: '2026-11-21', last: 'richtig', errors: 0, mode: 'MC', total: 3, correct: 2, ts: '2026-11-15T10:00:00.123Z', word: 'cringe' },
      expect.objectContaining({ user: 'Anna', reps: 4, due: '2026-12-01' }),
    ])
    expect(d.days.map((x) => [x.user, x.date, x.reviews])).toEqual([['Tom', '2026-11-15', 2], ['Anna', '2026-11-15', 5]])
    expect(d.settings.map((s) => s.key)).toEqual(['meeting_termin', 'push_abo_abc'])
    expect(d.challenges).toMatchObject([
      { id: 'a', round: '2026-11-27', voided: true, options: ['1', '200'], redraws: 1, done: '' },
      { id: 'b', round: '2026-11-27', voided: false, wordId: '200', done: '2026-11-27T09:12:00+01:00', chosen: '2026-11-23T11:01:00+01:00' },
    ])
    expect(d.tips).toMatchObject([{ challengeId: 'b', player: 'Anna', wordId: '200' }])
    expect(d.feedback).toMatchObject([{ kind: 'bug', status: 'offen', votes: ['Tom', 'Ben'], replyAt: '' }])
    expect(d.proposals).toMatchObject([{ claude: true, status: 'angenommen', wordId: '200' }])
  })

  it('beginnt nicht von vorn, wenn das Sheet nicht lesbar ist, und holt es beim naechsten Mal nach', async () => {
    fakeGoogle(SHEET, 403)
    await expect(getStore().load('users')).rejects.toThrow('nicht lesbar')
    fakeGoogle({ ...SHEET, Lernstand: [['Karten_ID']] })
    await expect(getStore().load('users')).rejects.toThrow('aelteren Aufbau')
    fakeGoogle(SHEET)
    expect((await all(getStore(), 'users')).map((u) => u.name)).toEqual(['Tom', 'Anna'])
  })

  it('gibt Vorschau-Versionen eine eigene Kopie ohne Push-Abos', async () => {
    fakeGoogle(SHEET)
    vi.stubEnv('VERCEL_ENV', 'preview')
    const preview = getStore()
    expect((await all(preview, 'settings')).map((s) => s.key)).toEqual(['meeting_termin'])
    await preview.save('words', [{ id: '1', term: 'nur Vorschau' }])
    vi.stubEnv('VERCEL_ENV', 'production')
    const live = await getStore().load('words', 'settings')
    expect(live.words[0].term).toBe('cringe')
    expect(live.settings).toHaveLength(2)
  })
})

describe('Gleichzeitige Zuege', () => {
  it('gibt jedes Wort nur einmal aus, auch wenn alle auf einmal ziehen', async () => {
    const names = ['Tom', 'Anna', 'Ben', 'Cem', 'Dana']
    const store = await freshStore(names)
    const [tom] = names
    await playMove(store, { name: tom, owner: true }, { action: 'trial_start' })
    // Jeder tippt doppelt auf "Ziehen".
    await Promise.all([...names, ...names].map((name) => playMove(store, { name, owner: name === tom }, { action: 'draw' })))
    const drawn = await all(store, 'challenges')
    expect(drawn.map((c) => c.player).sort()).toEqual([...names].sort())
    const options = drawn.flatMap((c) => c.options)
    expect(new Set(options).size).toBe(options.length)
  })

  it('speichert nichts, wenn ein Zug scheitert', async () => {
    const store = await freshStore()
    await expect(store.locked('game', async (tx) => {
      await tx.save('settings', [{ key: 'x', value: '1' }])
      throw new Error('abgebrochen')
    })).rejects.toThrow('abgebrochen')
    expect(await all(store, 'settings')).toEqual([])
  })
})
