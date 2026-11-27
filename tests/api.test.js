import { describe, expect, it } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { OWNER_CODE, TABS, ensureSchema, userTabs } from '../api/_lib/schema.js'
import { cleanName, isOwnerCode, usersFromRows } from '../api/_lib/users.js'
import { JUGENDWOERTER } from '../api/_lib/jugendwoerter.js'
import { dedupeProgress, isoDate, progressFromRow, slangFromRow } from '../api/_lib/rows.js'
import { saveProgress } from '../api/progress.js'
import { runReminder } from '../api/cron.js'
import { localNow, readSettings, workload, writeSettings } from '../api/_lib/push.js'

const rows = (store, title) => store.state.tabs.find((t) => t.title === title).rows

const card = (patch = {}) => ({
  id: '1', dir: 'W-B', interval: 1, ef: 2.5, reps: 1, due: '2026-11-16', last: 'richtig', errors: 0,
  mode: 'MC', total: 1, correct: 1, ts: '2026-11-15T10:00:00.000Z', word: 'cringe', ...patch,
})

describe('Sheet-Aufbau', () => {
  it('legt in einem leeren Sheet die Blaetter an und fuellt die Startliste', async () => {
    const store = createMockStore({ tabs: [{ id: 0, title: 'Tabelle1', rows: [] }] })
    const changed = await ensureSchema(store)
    expect(changed).toEqual(['Jugendwoerter', 'Lernstand', 'Verlauf', 'Einstellungen', 'Nutzer', 'Challenges', 'Tipps'])
    // Das vorhandene Standardblatt bleibt.
    expect((await store.tabs()).map((t) => t.title)).toEqual(['Tabelle1', 'Jugendwoerter', 'Lernstand', 'Verlauf', 'Einstellungen', 'Nutzer', 'Challenges', 'Tipps'])
    expect(rows(store, 'Jugendwoerter')[0]).toEqual(TABS.woerter.header)
    expect(rows(store, 'Jugendwoerter')).toHaveLength(JUGENDWOERTER.length + 1)
    expect(await ensureSchema(store)).toEqual([])
  })

  it('fuellt die Startliste nicht erneut, wenn das Blatt schon existiert', async () => {
    const store = createMockStore({ tabs: [{ id: 0, title: 'Jugendwoerter', rows: [TABS.woerter.header, [1, 'eigen', 'mein Wort']] }] })
    await ensureSchema(store)
    expect(rows(store, 'Jugendwoerter')).toHaveLength(2)
  })

  it('hat eine vollstaendige Startliste ohne Dubletten', () => {
    expect(JUGENDWOERTER.length).toBeGreaterThan(120)
    for (const row of JUGENDWOERTER) {
      expect(row).toHaveLength(TABS.woerter.header.length)
      // Wort, Bedeutung, Erklaerung, Beispiel, Standarddeutsch, Thema sind Pflicht.
      for (const cell of row.slice(1, 7)) expect(String(cell).trim()).not.toBe('')
    }
    expect(new Set(JUGENDWOERTER.map((r) => r[1])).size).toBe(JUGENDWOERTER.length)
    expect(new Set(JUGENDWOERTER.map((r) => r[2])).size).toBe(JUGENDWOERTER.length)
  })

  it('bringt ein Sheet der ersten Version auf den neuen Stand, ohne Eigenes zu verlieren', async () => {
    const old = TABS.woerter.header.slice(0, 9)
    const store = createMockStore({
      tabs: [
        {
          id: 0,
          title: 'Jugendwoerter',
          rows: [
            old,
            [1, 'cringe', 'meine eigene Bedeutung', 'E', 'B', 'S', 'Bewertung', 2021, ''],
            [7, 'eigenes Wort', 'selbst eingetragen', 'E', 'B', 'S', 'Thema', '', ''],
            [8, 'YOLO', 'schon vorhanden', 'E', 'B', 'S', 'Thema', '', ''],
          ],
        },
        { id: 1, title: 'Lernstand', rows: [TABS.lernstand.header] },
        { id: 2, title: 'Verlauf', rows: [TABS.verlauf.header] },
      ],
    })
    const changed = await ensureSchema(store)
    expect(changed).toEqual(['Jugendwoerter: Spalte Aehnlich, 9 neue Wörter', 'Einstellungen', 'Nutzer', 'Challenges', 'Tipps'])
    const sheet = rows(store, 'Jugendwoerter')
    expect(sheet[0]).toEqual(TABS.woerter.header)
    expect(sheet[1]).toEqual([1, 'cringe', 'meine eigene Bedeutung', 'E', 'B', 'S', 'Bewertung', 2021, '', 'Ohio'])
    expect(sheet[2]).toHaveLength(9) // eigenes Wort bleibt unangetastet
    expect(sheet).toHaveLength(4 + 9)
    expect(sheet[4][0]).toBe(9) // IDs gehen nach der hoechsten vorhandenen weiter
    expect(sheet.filter((r) => r[1] === 'YOLO')).toHaveLength(1)
    // Ein zweiter Lauf aendert nichts mehr.
    expect(await ensureSchema(store)).toEqual([])
    expect(rows(store, 'Jugendwoerter')).toHaveLength(13)
  })

  it('liest die Spalten in die gemeinsamen Kartenfelder', () => {
    expect(slangFromRow([7, 'cringe', 'peinlich', 'Erklärung', 'Satz.', 'Standard.', 'Bewertung', 2021, 'abwertend', 'Ohio; Bro / Brudi'])).toEqual({
      id: '7', term: 'cringe', meaning: 'peinlich', note: 'Erklärung', ex: 'Satz.', exGloss: 'Standard.', topic: 'Bewertung', year: '2021', flag: 'abwertend', similar: ['Ohio', 'Bro / Brudi'],
    })
    expect(slangFromRow([7, 'cringe', 'peinlich']).similar).toEqual([])
  })
})

describe('Zeilen lesen', () => {
  it('versteht deutsche Datums- und Zahlenformate', () => {
    expect(isoDate('15.11.2026')).toBe('2026-11-15')
    expect(isoDate('2026-11-15')).toBe('2026-11-15')
    const p = progressFromRow([1, 'W-B', '6', '2,36', 2, '21.11.2026', 'richtig', '', 'MC'])
    expect(p).toMatchObject({ id: '1', interval: 6, ef: 2.36, reps: 2, due: '2026-11-21', errors: 0 })
  })

  it('behaelt bei doppelten Zeilen die neuere', () => {
    const list = dedupeProgress([
      { id: '1', dir: 'W-B', ts: '2026-11-14', reps: 1 },
      { id: '1', dir: 'W-B', ts: '2026-11-15', reps: 2 },
      { id: '', dir: 'W-B', ts: '' },
    ])
    expect(list).toEqual([{ id: '1', dir: 'W-B', ts: '2026-11-15', reps: 2 }])
  })
})

describe('Lernstand speichern', () => {
  it('haengt neue Karten an und ueberschreibt vorhandene', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)

    await saveProgress(store, { cards: [card(), card({ dir: 'B-W' })], days: [{ date: '2026-11-15', reviews: 2, correct: 2, newCards: 2 }] })
    expect(rows(store, 'Lernstand')).toHaveLength(3)
    expect(rows(store, 'Lernstand')[1]).toEqual(['1', 'W-B', 1, 2.5, 1, '2026-11-16', 'richtig', 0, 'MC', 1, 1, '2026-11-15T10:00:00.000Z', 'cringe'])

    await saveProgress(store, {
      cards: [card({ reps: 2, interval: 6, due: '2026-11-21', ef: 2.3649 }), card({ id: '2', word: 'lost' })],
      days: [{ date: '2026-11-15', reviews: 4, correct: 3, newCards: 3 }],
    })
    const lernstand = rows(store, 'Lernstand')
    expect(lernstand).toHaveLength(4)
    expect(lernstand[1].slice(0, 6)).toEqual(['1', 'W-B', 6, 2.36, 2, '2026-11-21'])
    expect(lernstand[2][1]).toBe('B-W')
    expect(lernstand[3][0]).toBe('2')
    expect(rows(store, 'Verlauf')).toEqual([TABS.verlauf.header, ['2026-11-15', 4, 3, 3]])
  })

  it('schreibt den Verlauf mit vier Spalten', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    await saveProgress(store, { days: [{ date: '2026-11-19', reviews: 3, correct: 2, newCards: 1 }] })
    expect(rows(store, 'Verlauf')).toEqual([['Datum', 'Abfragen', 'Richtig', 'Neue_Karten'], ['2026-11-19', 3, 2, 1]])
  })

  it('weist ungueltige Eingaben ab und ignoriert unvollstaendige Karten', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    await expect(saveProgress(store, { cards: 'x' })).rejects.toMatchObject({ status: 400 })
    expect(await saveProgress(store, { cards: [{ id: '1' }], days: [{ date: 'heute' }] })).toEqual({ cards: 0, days: 0 })
    expect(rows(store, 'Lernstand')).toHaveLength(1)
  })
})

describe('Erinnerung', () => {
  const at = (iso) => new Date(iso)

  it('rechnet die Ortszeit in der eingestellten Zeitzone', () => {
    expect(localNow('Europe/Berlin', at('2026-11-15T18:30:00Z'))).toEqual({ date: '2026-11-15', hour: 19 })
    expect(localNow('Europe/Berlin', at('2026-07-15T22:30:00Z'))).toEqual({ date: '2026-07-16', hour: 0 })
    expect(localNow('Unsinn/Zone', at('2026-11-15T18:30:00Z')).hour).toBe(19)
  })

  it('sendet nur, wenn aktiv, die Stunde erreicht ist und heute noch nichts ging', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    expect(await runReminder(store, at('2026-11-15T19:00:00Z'))).toMatchObject({ reason: 'disabled' })

    await writeSettings(store, await readSettings(store), { erinnerung_aktiv: 'ja', erinnerung_stunde: 19, zeitzone: 'Europe/Berlin' })
    expect(await runReminder(store, at('2026-11-15T12:00:00Z'))).toMatchObject({ reason: 'too_early' })
    // Stunde erreicht, aber kein VAPID-Schluessel konfiguriert.
    expect(await runReminder(store, at('2026-11-15T18:05:00Z'))).toMatchObject({ sent: 0, reason: 'vapid_missing' })

    await writeSettings(store, await readSettings(store), { erinnerung_zuletzt: '2026-11-15' })
    expect(await runReminder(store, at('2026-11-15T20:00:00Z'))).toMatchObject({ reason: 'already_sent' })
  })

  it('zaehlt faellige und neue Karten fuer die Erinnerung', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    await saveProgress(store, { cards: [card({ id: '1', due: '2026-11-18' }), card({ id: '2', due: '2026-12-01' })] })
    expect(await workload(store, '2026-11-20')).toEqual({ due: 1, fresh: JUGENDWOERTER.length * 2 - 2 })
  })

  it('schweigt, wenn nichts zu lernen ist', async () => {
    const store = createMockStore({ tabs: [{ id: 0, title: 'Jugendwoerter', rows: [TABS.woerter.header] }] })
    await ensureSchema(store)
    await writeSettings(store, await readSettings(store), { erinnerung_aktiv: 'ja', erinnerung_stunde: 8 })
    expect(await runReminder(store, at('2026-11-15T18:00:00Z'))).toMatchObject({ reason: 'nothing_to_learn' })
  })
})

describe('Mehrere Nutzer', () => {
  it('liest das Blatt "Nutzer": Besitzer zuerst, unbrauchbare Zeilen fallen weg', () => {
    const users = usersFromRows([
      ['Anna', 'anna-code-1'],
      ['Tom', OWNER_CODE],
      ['Ben', 'kurz'], // Code zu kurz
      ['anna', 'anderer-code'], // Name doppelt
      ['Cem', 'anna-code-1'], // Code doppelt
      ['Dana [x]/y', 123456], // Zahl als Code, Sonderzeichen im Namen
      ['', 'ohne-namen'],
    ])
    expect(users).toEqual([
      { name: 'Tom', code: '', owner: true },
      { name: 'Anna', code: 'anna-code-1', owner: false },
      { name: 'Dana xy', code: '123456', owner: false },
    ])
    // Ohne Zeile fuer den Besitzer gibt es ihn trotzdem.
    expect(usersFromRows([])).toEqual([{ name: 'Ich', code: '', owner: true }])
    expect(usersFromRows([['Ich', 'ein-code-99']])[0]).toEqual({ name: 'Besitzer', code: '', owner: true })
    expect(cleanName("  O'Neil:   der *Zweite*  ")).toBe('ONeil der Zweite')
    // Der Name der Vercel-Variable gilt ebenfalls als Platzhalter - nie als Zugangscode.
    for (const code of ['APP-PASSWORT', 'APP_PASSWORD', 'app-password', ' App_Passwort ', 'APP PASSWORT']) expect(isOwnerCode(code)).toBe(true)
    for (const code of ['APP-PASSWORTX', 'MEIN_PASSWORD', '']) expect(isOwnerCode(code)).toBe(false)
    expect(usersFromRows([['Thomas', 'APP_PASSWORD'], ['Olli', 'olli-code-1']])).toEqual([
      { name: 'Thomas', code: '', owner: true },
      { name: 'Olli', code: 'olli-code-1', owner: false },
    ])
  })

  it('gibt jedem Nutzer eigene Blaetter fuer Lernstand und Verlauf', async () => {
    const anna = { name: 'Anna', owner: false }
    expect(userTabs(TABS, { name: 'Tom', owner: true })).toBe(TABS)
    expect(userTabs(TABS, anna).lernstand.title).toBe('Lernstand Anna')
    expect(userTabs(TABS, anna).woerter).toBe(TABS.woerter)

    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    expect(rows(store, 'Nutzer')).toEqual([TABS.nutzer.header, ['Ich', OWNER_CODE]])
    expect(await ensureSchema(store, anna)).toEqual(['Lernstand Anna', 'Verlauf Anna'])
    expect(await ensureSchema(store, anna)).toEqual([])

    // Annas Antworten landen in ihren Blaettern, die des Besitzers bleiben leer.
    await saveProgress(store, { cards: [card({ dir: 'W-B' })], days: [{ date: '2026-11-20', reviews: 1, correct: 1, newCards: 1 }] }, userTabs(TABS, anna))
    expect(rows(store, 'Lernstand Anna')).toHaveLength(2)
    expect(rows(store, 'Verlauf Anna')[1]).toEqual(['2026-11-20', 1, 1, 1])
    expect(rows(store, 'Lernstand')).toHaveLength(1)
  })
})

