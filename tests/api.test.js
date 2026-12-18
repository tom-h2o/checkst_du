import { describe, expect, it } from 'vitest'
import { createMockStore } from '../api/_lib/mock.js'
import { OWNER_CODE, TABS, ensureSchema } from '../api/_lib/schema.js'
import { addUser, cleanName, isOwnerCode, listUsers, newCode, readUsers, removeUser, resetCode, usersFromRows } from '../api/_lib/users.js'
import { checkThrottle, noteFailure, resetThrottle } from '../api/_lib/http.js'
import { JUGENDWOERTER } from '../api/_lib/jugendwoerter.js'
import { dedupeProgress, isoDate, progressFromRow, slangFromRow } from '../api/_lib/rows.js'
import { saveProgress } from '../api/progress.js'
import { runReminder } from '../api/cron.js'
import { localNow, readSettings, workload, writeSettings } from '../api/_lib/push.js'

const rows = (store, title) => store.state.tabs.find((t) => t.title === title).rows

const owner = { name: 'Ich', owner: true }

const card = (patch = {}) => ({
  id: '1', dir: 'W-B', interval: 1, ef: 2.5, reps: 1, due: '2026-11-16', last: 'richtig', errors: 0,
  mode: 'MC', total: 1, correct: 1, ts: '2026-11-15T10:00:00.000Z', word: 'cringe', ...patch,
})

describe('Sheet-Aufbau', () => {
  it('legt in einem leeren Sheet die Blaetter an und fuellt die Startliste', async () => {
    const store = createMockStore({ tabs: [{ id: 0, title: 'Tabelle1', rows: [] }] })
    const changed = await ensureSchema(store)
    const titles = ['Jugendwoerter', 'Lernstand', 'Verlauf', 'Einstellungen', 'Nutzer', 'Runden', 'Challenges', 'Tipps', 'Feedback', 'Vorschlaege']
    expect(changed).toEqual(titles)
    // Das leere Standardblatt eines neuen Sheets raeumt die App weg.
    expect((await store.tabs()).map((t) => t.title)).toEqual(titles)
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
    expect(changed).toEqual(['Einstellungen', 'Nutzer', 'Runden', 'Challenges', 'Tipps', 'Feedback', 'Vorschlaege', 'Jugendwoerter: Spalte Aehnlich, 9 neue Wörter'])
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

    await saveProgress(store, { cards: [card(), card({ dir: 'B-W' })], days: [{ date: '2026-11-15', reviews: 2, correct: 2, newCards: 2 }] }, owner)
    expect(rows(store, 'Lernstand')).toHaveLength(3)
    expect(rows(store, 'Lernstand')[1]).toEqual(['1', 'W-B', 1, 2.5, 1, '2026-11-16', 'richtig', 0, 'MC', 1, 1, '2026-11-15T10:00:00.000Z', 'cringe', 'Ich'])

    await saveProgress(store, {
      cards: [card({ reps: 2, interval: 6, due: '2026-11-21', ef: 2.3649 }), card({ id: '2', word: 'lost' })],
      days: [{ date: '2026-11-15', reviews: 4, correct: 3, newCards: 3 }],
    }, owner)
    const lernstand = rows(store, 'Lernstand')
    expect(lernstand).toHaveLength(4)
    expect(lernstand[1].slice(0, 6)).toEqual(['1', 'W-B', 6, 2.36, 2, '2026-11-21'])
    expect(lernstand[2][1]).toBe('B-W')
    expect(lernstand[3][0]).toBe('2')
    expect(rows(store, 'Verlauf')).toEqual([TABS.verlauf.header, ['2026-11-15', 4, 3, 3, 'Ich']])
  })

  it('schreibt den Verlauf mit dem Namen des Nutzers', async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    await saveProgress(store, { days: [{ date: '2026-11-19', reviews: 3, correct: 2, newCards: 1 }] }, owner)
    expect(rows(store, 'Verlauf')).toEqual([['Datum', 'Abfragen', 'Richtig', 'Neue_Karten', 'Nutzer'], ['2026-11-19', 3, 2, 1, 'Ich']])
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
    await saveProgress(store, { cards: [card({ id: '1', due: '2026-11-18' }), card({ id: '2', due: '2026-12-01' })] }, owner)
    // Karten der Mitspieler zaehlen fuer die Erinnerung des Besitzers nicht.
    await saveProgress(store, { cards: [card({ id: '3', due: '2026-11-18' })] }, { name: 'Anna', owner: false })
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

  it('fuehrt Lernstand und Verlauf aller Nutzer in gemeinsamen Blaettern', async () => {
    const anna = { name: 'Anna', owner: false }
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    expect(rows(store, 'Nutzer')).toEqual([TABS.nutzer.header, ['Ich', OWNER_CODE]])

    // Dieselbe Karte bei zwei Nutzern: jede Person hat ihre eigene Zeile.
    const day = { date: '2026-11-20', reviews: 1, correct: 1, newCards: 1 }
    await saveProgress(store, { cards: [card()], days: [day] }, owner)
    await saveProgress(store, { cards: [card({ reps: 5 })], days: [{ ...day, reviews: 7 }] }, anna)
    await saveProgress(store, { cards: [card({ reps: 6 })] }, anna)
    expect(rows(store, 'Lernstand').slice(1).map((r) => [r[4], r[13]])).toEqual([[1, 'Ich'], [6, 'Anna']])
    expect(rows(store, 'Verlauf').slice(1)).toEqual([['2026-11-20', 1, 1, 1, 'Ich'], ['2026-11-20', 7, 1, 1, 'Anna']])
    expect((await store.tabs()).some((t) => t.title.startsWith('Lernstand '))).toBe(false)
  })

  it('holt die frueheren Blaetter je Person in die gemeinsamen Blaetter', async () => {
    const old = (title, header, data) => ({ title, rows: [header, ...data] })
    const lern = TABS.lernstand.header.slice(0, 13)
    const verl = TABS.verlauf.header.slice(0, 4)
    const line = (id, word) => [id, 'W-B', 1, 2.5, 1, '2026-11-16', 'richtig', 0, 'MC', 1, 1, '2026-11-15T10:00:00.000Z', word]
    const store = createMockStore({
      tabs: [
        old('Sheet1', [], []),
        old('Jugendwoerter', TABS.woerter.header, [[1, 'cringe', 'peinlich']]),
        old('Nutzer', TABS.nutzer.header, [['Tom', OWNER_CODE], ['Anna', 'anna-code-1']]),
        old('Lernstand', lern, [line(1, 'cringe')]),
        old('Verlauf', verl, [['2026-11-15', 2, 2, 2]]),
        old('Lernstand Anna', lern, [line(1, 'cringe'), line(2, 'lost')]),
        old('Verlauf Anna', verl, [['2026-11-16', 5, 4, 2]]),
        // Spielstand aus der Zeit vor den Wochenrunden
        old('Challenges', ['ID', 'Nutzer', 'Wort_ID', 'Wort', 'Status', 'Gestartet', 'Erledigt'], [['abc', 'Tom', '1', 'cringe', 'gesagt', '2026-11-21T20:58:50.430Z', '2026-11-21T21:00:19.877Z']]),
        old('Tipps', ['Challenge_ID', 'Nutzer', 'Wort_ID', 'Wort', 'Zeit'], [['abc', 'Anna', '1', 'cringe', '2026-11-22T14:54:16.649Z']]),
      ].map((t, id) => ({ id, ...t })),
    })
    await ensureSchema(store)

    expect((await store.tabs()).map((t) => t.title)).toEqual(['Jugendwoerter', 'Nutzer', 'Lernstand', 'Verlauf', 'Challenges', 'Tipps', 'Einstellungen', 'Runden', 'Feedback', 'Vorschlaege'])
    expect(rows(store, 'Lernstand')[0]).toEqual(TABS.lernstand.header)
    expect(rows(store, 'Lernstand').slice(1).map((r) => [r[0], r[12], r[13]])).toEqual([[1, 'cringe', 'Tom'], [1, 'cringe', 'Anna'], [2, 'lost', 'Anna']])
    expect(rows(store, 'Verlauf').slice(1)).toEqual([['2026-11-15', 2, 2, 2, 'Tom'], ['2026-11-16', 5, 4, 2, 'Anna']])
    // Der alte Spielstand passt nicht zu den Wochenrunden: Die Rangliste beginnt neu.
    const [challenges, tipps] = await store.read([{ tab: 'Challenges', range: 'A1:L' }, { tab: 'Tipps', range: 'A1:F' }])
    expect(challenges).toEqual([TABS.challenges.header])
    expect(tipps).toEqual([TABS.tipps.header])
    expect(await ensureSchema(store)).toEqual([])
  })
})

describe('Mitspieler verwalten', () => {
  const setup = async () => {
    const store = createMockStore({ tabs: [] })
    await ensureSchema(store)
    await store.write([{ tab: 'Nutzer', row: 2, values: [['Thomas', OWNER_CODE], ['Olli', 'citynord2']] }])
    return store
  }

  it('erzeugt lesbare, zufaellige Codes ohne Doppelte', () => {
    const seen = new Set()
    for (let i = 0; i < 200; i++) {
      const code = newCode(seen)
      expect(code).toMatch(/^[a-z]+-[a-z]+-[1-9]\d\d$/)
      expect(seen.has(code)).toBe(false)
      seen.add(code)
    }
    // Auch wenn der Zufall einen vergebenen Code trifft, kommt ein anderer.
    const sequence = [0, 1, 0, 0, 1, 2, 5]
    let n = 0
    const scripted = () => sequence[n++ % sequence.length]
    const first = newCode(new Set(), scripted)
    n = 0
    expect(newCode(new Set([first]), scripted)).not.toBe(first)
  })

  it('legt Personen an, erzeugt neue Codes und entfernt sie', async () => {
    const store = await setup()
    const anna = await addUser(store, '  Anna  ')
    expect(anna.name).toBe('Anna')
    await expect(addUser(store, 'anna')).rejects.toMatchObject({ code: 'name_taken' })
    await expect(addUser(store, '  ')).rejects.toMatchObject({ code: 'bad_request' })

    let users = await listUsers(store)
    expect(users).toEqual([
      { name: 'Thomas', owner: true, code: '' },
      { name: 'Olli', owner: false, code: 'citynord2' },
      { name: 'Anna', owner: false, code: anna.code },
    ])
    expect((await readUsers(store)).find((u) => u.name === 'Anna').code).toBe(anna.code)

    // Neuer Code: der alte gilt nicht mehr
    const olli = await resetCode(store, 'olli')
    expect(olli.code).not.toBe('citynord2')
    users = await readUsers(store)
    expect(users.find((u) => u.code === 'citynord2')).toBeUndefined()
    expect(users.find((u) => u.name === 'Olli').code).toBe(olli.code)

    // Entfernen: Zeile geleert, Person weg; der Besitzer laesst sich nicht entfernen
    await removeUser(store, 'Anna')
    expect((await listUsers(store)).map((u) => u.name)).toEqual(['Thomas', 'Olli'])
    await expect(removeUser(store, 'Thomas')).rejects.toMatchObject({ code: 'owner' })
    await expect(resetCode(store, 'Thomas')).rejects.toMatchObject({ code: 'owner' })
    await expect(removeUser(store, 'Niemand')).rejects.toMatchObject({ code: 'not_found' })
    // Eine neue Person landet wieder sauber im Blatt.
    await addUser(store, 'Colin')
    expect((await listUsers(store)).map((u) => u.name)).toEqual(['Thomas', 'Olli', 'Colin'])
  })

  it('bremst nach zu vielen falschen Codes', () => {
    resetThrottle()
    const req = { headers: { 'x-forwarded-for': '1.2.3.4, 10.0.0.1' } }
    const other = { headers: { 'x-forwarded-for': '5.6.7.8' } }
    const t0 = 1_000_000
    for (let i = 0; i < 9; i++) noteFailure(req, t0 + i)
    expect(() => checkThrottle(req, t0 + 10)).not.toThrow()
    noteFailure(req, t0 + 10)
    expect(() => checkThrottle(req, t0 + 11)).toThrow(expect.objectContaining({ status: 429, code: 'too_many_attempts' }))
    expect(() => checkThrottle(other, t0 + 11)).not.toThrow()
    expect(() => checkThrottle(req, t0 + 10 + 60_001)).not.toThrow()
    resetThrottle()
  })
})
