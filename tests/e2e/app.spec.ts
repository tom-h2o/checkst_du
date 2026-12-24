import { expect, test, type Page } from '@playwright/test'
import type { GameMove, GameView } from '../../src/lib/types.js'

const [TOM, ANNA, BEN] = ['geheim', 'anna-code-1', 'ben-code-1']

// Kein Test darf nebenbei einen Fehler auf der Seite ausloesen.
let pageErrors: string[]
test.beforeEach(({ page }) => {
  pageErrors = []
  page.on('pageerror', (err) => pageErrors.push(err.message))
})
test.afterEach(() => expect(pageErrors).toEqual([]))

const tab = (page: Page, name: string) => page.getByRole('navigation').getByRole('button', { name })

test('Anmelden: falscher Code wird abgewiesen, richtiger bleibt nach dem Neuladen', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Zugangscode').fill('falsch-falsch-1')
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('alert')).toBeVisible()

  await page.getByLabel('Zugangscode').fill(ANNA)
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(tab(page, 'Start')).toBeVisible()
  await page.reload()
  await expect(tab(page, 'Start')).toBeVisible()
})

test('Lernen: eine Antwort landet im Lernstand', async ({ page }) => {
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/progress') && r.request().method() === 'POST')
  await page.goto(`/?code=${ANNA}`)
  await page.getByRole('button', { name: /^Lernen/ }).click()
  await page.locator('footer .grid button').first().click()
  await page.getByRole('button', { name: 'Weiter' }).click()
  expect((await saved).status()).toBe(200)
})

test('Wörterbuch: die Suche findet ein Wort', async ({ page }) => {
  await page.goto(`/?code=${ANNA}`)
  await tab(page, 'Wörter').click()
  await page.getByRole('searchbox').fill('smash')
  await expect(page.getByRole('button', { name: /^smash /i })).toBeVisible()
})

test('Meeting-Spiel: Wort verdeckt, Runde spielen, Auflösung erscheint genau einmal', async ({ page, request }) => {
  const game = async (code: string, data?: GameMove): Promise<GameView> => {
    const headers = { authorization: `Bearer ${code}` }
    const res = data ? await request.post('/api/game', { headers, data }) : await request.get('/api/game', { headers })
    expect(res.ok(), await res.text()).toBe(true)
    return res.json()
  }
  const all = [TOM, ANNA, BEN]

  // Proberunde: laeuft unabhaengig von Wochentag und Uhrzeit.
  await game(TOM, { action: 'trial_start' })
  for (const code of all) {
    const { draw } = await game(code, { action: 'draw' })
    await game(code, { action: 'choose', wordId: draw!.options[0] })
  }
  const { word } = (await game(ANNA)).mine!

  await page.goto(`/?code=${ANNA}`)
  await page.getByRole('button', { name: 'Zum Spiel' }).click()
  await page.getByRole('button', { name: 'Überspringen' }).click()

  const secret = page.getByText(word, { exact: true })
  await expect(page.getByRole('button', { name: 'Geheimes Wort anzeigen' })).toBeVisible()
  await expect(secret).toHaveCount(0)
  await page.getByText('Zum Lesen gedrückt halten').hover()
  await page.mouse.down()
  await expect(secret.first()).toBeVisible()
  await page.mouse.up()
  await expect(secret).toHaveCount(0)

  // Waehrend der Runde verraet der Server die Woerter der anderen nicht.
  for (const target of (await game(ANNA)).targets) expect(target).not.toHaveProperty('word')

  for (const code of all) await game(code, { action: 'resolve', said: code !== BEN })
  for (const code of all) {
    for (const t of (await game(code)).targets) await game(code, { action: 'tip', challengeId: t.id, wordId: '9' })
  }

  await page.reload()
  await page.getByRole('button', { name: 'Zum Spiel' }).click()
  const show = page.getByRole('dialog', { name: 'Auflösung der Runde' })
  await expect(show).toBeVisible()
  await show.getByRole('button', { name: 'Los geht’s' }).click()
  for (let i = 0; i < all.length; i++) {
    await show.getByRole('button', { name: 'Aufdecken' }).click()
    await show.getByRole('button', { name: 'Weiter' }).click()
  }
  await show.getByRole('button', { name: 'Zur Übersicht' }).click()
  await expect(show).toBeHidden()

  await page.reload()
  await page.getByRole('button', { name: 'Zum Spiel' }).click()
  await expect(page.getByRole('button', { name: /So geht’s/ })).toBeVisible()
  await expect(show).toBeHidden()
})

test('Meeting-Spiel: gezogene Karten drehen sich um und lassen sich festlegen', async ({ page, request }) => {
  const owner = { headers: { authorization: `Bearer ${TOM}` } }
  expect((await request.post('/api/game', { ...owner, data: { action: 'trial_start' } })).ok()).toBe(true)

  // Die Auflösung einer früheren Runde soll hier nicht dazwischenkommen.
  const [last] = (await (await request.get('/api/game', owner)).json()).feed
  if (last) await page.addInitScript((key) => localStorage.setItem('checkstdu.revealSeen', key), `${last.id}|${last.closedAt}`)
  await page.goto(`/?code=${BEN}`)
  await page.getByRole('button', { name: 'Zum Spiel' }).click()
  await page.getByRole('button', { name: 'Überspringen' }).click()
  await page.getByRole('button', { name: /Drei Wörter ziehen/ }).click()
  const cards = page.getByRole('button', { name: /Nehmen/ })
  await expect(cards).toHaveCount(3)
  await page.getByRole('button', { name: /Neu ziehen/ }).click()
  await expect(page.getByRole('button', { name: 'Neu ziehen schon genutzt' })).toBeVisible()
  await expect(cards).toHaveCount(3)
  await cards.last().click()
  await page.getByRole('button', { name: 'Festlegen', exact: true }).click()
  await expect(page.getByText('Deine Challenge')).toBeVisible()

  expect((await request.post('/api/game', { ...owner, data: { action: 'trial_end' } })).ok()).toBe(true)
})

test('Rundenprotokoll: der Besitzer löscht eine beendete Runde nach Rückfrage', async ({ page, request }) => {
  const owner = { headers: { authorization: `Bearer ${TOM}` } }
  const act = async (data: GameMove, code = TOM): Promise<GameView> => {
    const res = await request.post('/api/game', { headers: { authorization: `Bearer ${code}` }, data })
    expect(res.ok(), await res.text()).toBe(true)
    return res.json()
  }
  await act({ action: 'trial_start' })
  const { draw } = await act({ action: 'draw' }, ANNA)
  await act({ action: 'choose', wordId: draw!.options[0] }, ANNA)
  const { feed } = await act({ action: 'trial_end' })
  await page.addInitScript((key) => localStorage.setItem('checkstdu.revealSeen', key), `${feed[0].id}|${feed[0].closedAt}`)

  await page.goto(`/?code=${TOM}`)
  await page.getByRole('button', { name: 'Spiel verwalten' }).first().click()
  const log = page.locator('section', { has: page.getByRole('heading', { name: 'Rundenprotokoll' }) })
  const rounds = log.getByRole('listitem').filter({ has: page.locator('[aria-expanded]') })
  await expect(rounds.first()).toBeVisible()
  const count = await rounds.count()
  await rounds.first().locator('[aria-expanded]').click()
  await log.getByRole('button', { name: 'Runde löschen' }).click()
  await log.getByRole('button', { name: 'Löschen', exact: true }).click()
  await expect(rounds).toHaveCount(count - 1)

  const left: GameView = await (await request.get('/api/game', owner)).json()
  expect(left.feed.map((r) => r.id)).not.toContain(feed[0].id)
})
