import { beforeAll, describe, expect, it } from 'vitest'
import { DB_START_MS, all, freshStore } from './db.js'
import { addUser, cleanName, isOwnerCode, listUsers, newCode, readUsers, removeUser, resetCode, usersFromRows } from '../api/_lib/users.js'
import { checkThrottle, noteFailure, resetThrottle } from '../api/_lib/http.js'
import { JUGENDWOERTER } from '../api/_lib/jugendwoerter.js'
import { dedupeProgress, isoDate, progressFromRow, slangFromRow } from '../api/_lib/rows.js'
import { saveProgress } from '../api/progress.js'
import { runReminder } from '../api/cron.js'
import { localNow, workload, writeSettings } from '../api/_lib/push.js'
import type { ProgressEntry } from '../src/lib/types.js'

beforeAll(() => freshStore(), DB_START_MS)

const owner = { name: 'Ich', owner: true }

const card = (patch = {}) => ({
  id: '1', dir: 'W-B', interval: 1, ef: 2.5, reps: 1, due: '2026-11-16', last: 'richtig', errors: 0,
  mode: 'MC', total: 1, correct: 1, ts: '2026-11-15T10:00:00.000Z', word: 'cringe', ...patch,
})

describe('Startliste', () => {
  it('hat eine vollstaendige Startliste ohne Dubletten', () => {
    expect(JUGENDWOERTER.length).toBeGreaterThan(120)
    for (const row of JUGENDWOERTER) {
      expect(row).toHaveLength(10)
      // Wort, Bedeutung, Erklaerung, Beispiel, Standarddeutsch, Thema sind Pflicht.
      for (const cell of row.slice(1, 7)) expect(String(cell).trim()).not.toBe('')
    }
    expect(new Set(JUGENDWOERTER.map((r) => r[1])).size).toBe(JUGENDWOERTER.length)
    expect(new Set(JUGENDWOERTER.map((r) => r[2])).size).toBe(JUGENDWOERTER.length)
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
    ] as ProgressEntry[])
    expect(list).toEqual([{ id: '1', dir: 'W-B', ts: '2026-11-15', reps: 2 }])
  })
})

describe('Lernstand speichern', () => {
  const anna = { name: 'Anna', owner: false }

  it('legt neue Karten an und ersetzt vorhandene', async () => {
    const store = await freshStore()
    await saveProgress(store, { cards: [card(), card({ dir: 'B-W' })], days: [{ date: '2026-11-15', reviews: 2, correct: 2, newCards: 2 }] }, owner)
    expect((await all(store, 'progress'))[0]).toEqual({ ...card(), user: 'Ich' })

    await saveProgress(store, {
      cards: [card({ reps: 2, interval: 6, due: '2026-11-21', ef: 2.3649 }), card({ id: '2', word: 'lost' })],
      days: [{ date: '2026-11-15', reviews: 4, correct: 3, newCards: 3 }],
    }, owner)
    const cards = await all(store, 'progress')
    expect(cards).toHaveLength(3)
    expect(cards[0]).toMatchObject({ id: '1', dir: 'W-B', interval: 6, ef: 2.36, reps: 2, due: '2026-11-21' })
    expect(cards.slice(1).map((c) => [c.id, c.dir])).toEqual([['1', 'B-W'], ['2', 'W-B']])
    expect(await all(store, 'days')).toEqual([{ user: 'Ich', date: '2026-11-15', reviews: 4, correct: 3, newCards: 3 }])
  })

  it('haelt den Lernstand der Nutzer auseinander', async () => {
    const store = await freshStore()
    await saveProgress(store, { cards: [card()] }, owner)
    await saveProgress(store, { cards: [card({ reps: 5 })] }, anna)
    await saveProgress(store, { cards: [card({ reps: 6 })] }, anna)
    expect((await all(store, 'progress')).map((c) => [c.user, c.reps])).toEqual([['Ich', 1], ['Anna', 6]])
  })

  it('weist ungueltige Eingaben ab und ignoriert unvollstaendige Karten', async () => {
    const store = await freshStore()
    await expect(saveProgress(store, { cards: 'x' }, owner)).rejects.toMatchObject({ status: 400 })
    expect(await saveProgress(store, { cards: [{ id: '1' }], days: [{ date: 'heute' }, { date: '2026-13-45' }] }, owner)).toEqual({ cards: 0, days: 0 })
    // Unsinnige Werte duerfen das Speichern der uebrigen nicht verhindern.
    await saveProgress(store, { cards: [card({ due: 'bald', reps: 'x', ts: '', word: 'a\0b' }), card({ id: '2' })] }, owner)
    expect((await all(store, 'progress'))[0]).toMatchObject({ due: '', reps: 0, ts: '', word: 'ab' })
    expect(await all(store, 'progress')).toHaveLength(2)
  })
})

describe('Erinnerung', () => {
  const at = (iso: string) => new Date(iso)

  it('rechnet die Ortszeit in der eingestellten Zeitzone', () => {
    expect(localNow('Europe/Berlin', at('2026-11-15T18:30:00Z'))).toEqual({ date: '2026-11-15', hour: 19 })
    expect(localNow('Europe/Berlin', at('2026-07-15T22:30:00Z'))).toEqual({ date: '2026-07-16', hour: 0 })
    expect(localNow('Unsinn/Zone', at('2026-11-15T18:30:00Z')).hour).toBe(19)
  })

  it('sendet nur, wenn aktiv, die Stunde erreicht ist und heute noch nichts ging', async () => {
    const store = await freshStore()
    expect(await runReminder(store, at('2026-11-15T19:00:00Z'))).toMatchObject({ reason: 'disabled' })

    await writeSettings(store, { erinnerung_aktiv: 'ja', erinnerung_stunde: 19, zeitzone: 'Europe/Berlin' })
    expect(await runReminder(store, at('2026-11-15T12:00:00Z'))).toMatchObject({ reason: 'too_early' })
    // Stunde erreicht, aber kein VAPID-Schluessel konfiguriert.
    expect(await runReminder(store, at('2026-11-15T18:05:00Z'))).toMatchObject({ sent: 0, reason: 'vapid_missing' })

    await writeSettings(store, { erinnerung_zuletzt: '2026-11-15' })
    expect(await runReminder(store, at('2026-11-15T20:00:00Z'))).toMatchObject({ reason: 'already_sent' })
  })

  it('zaehlt faellige und neue Karten fuer die Erinnerung', async () => {
    const store = await freshStore()
    await saveProgress(store, { cards: [card({ id: '1', due: '2026-11-18' }), card({ id: '2', due: '2026-12-01' })] }, owner)
    // Karten der Mitspieler zaehlen fuer die Erinnerung des Besitzers nicht.
    await saveProgress(store, { cards: [card({ id: '3', due: '2026-11-18' })] }, { name: 'Anna', owner: false })
    expect(await workload(store, '2026-11-20')).toEqual({ due: 1, fresh: JUGENDWOERTER.length * 2 - 2 })
  })

  it('schweigt, wenn nichts zu lernen ist', async () => {
    const store = await freshStore()
    for (const w of await all(store, 'words')) await store.remove('words', { id: w.id })
    await writeSettings(store, { erinnerung_aktiv: 'ja', erinnerung_stunde: 8 })
    expect(await runReminder(store, at('2026-11-15T18:00:00Z'))).toMatchObject({ reason: 'nothing_to_learn' })
  })
})

describe('Mehrere Nutzer', () => {
  it('liest das Blatt "Nutzer": Besitzer zuerst, unbrauchbare Zeilen fallen weg', () => {
    const users = usersFromRows([
      ['Anna', 'anna-code-1'],
      ['Tom', 'APP-PASSWORT'],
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
})

describe('Mitspieler verwalten', () => {
  const setup = async () => {
    const store = await freshStore(['Thomas'])
    await store.save('users', [{ name: 'Olli', code: 'citynord2' }])
    return store
  }

  it('erzeugt lesbare, zufaellige Codes ohne Doppelte', () => {
    const seen = new Set<string>()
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
    expect((await readUsers(store)).find((u) => u.name === 'Anna')!.code).toBe(anna.code)

    // Neuer Code: der alte gilt nicht mehr
    const olli = await resetCode(store, 'olli')
    expect(olli.code).not.toBe('citynord2')
    users = await readUsers(store)
    expect(users.find((u) => u.code === 'citynord2')).toBeUndefined()
    expect(users.find((u) => u.name === 'Olli')!.code).toBe(olli.code)

    // Entfernen: Person weg; der Besitzer laesst sich nicht entfernen
    await removeUser(store, 'Anna')
    expect((await listUsers(store)).map((u) => u.name)).toEqual(['Thomas', 'Olli'])
    await expect(removeUser(store, 'Thomas')).rejects.toMatchObject({ code: 'owner' })
    await expect(resetCode(store, 'Thomas')).rejects.toMatchObject({ code: 'owner' })
    await expect(removeUser(store, 'Niemand')).rejects.toMatchObject({ code: 'not_found' })
    // Eine neue Person steht danach am Ende.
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
