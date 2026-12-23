// Erzeugt die Bilder fuer die README (docs/bilder) aus der laufenden App.
// Benutzt die Test-Datenbank im Speicher und erfundene Mitspieler.
import { chromium, devices } from '@playwright/test'
import { createServer } from 'vite'
import type { GameMove, GameView } from '../src/lib/types.ts'

const PORT = 5197
const URL = `http://localhost:${PORT}`
const [TOM, ANNA, BEN] = ['geheim', 'anna-code-1', 'ben-code-1']

// Leere Werte uebersteuern .env.local: nie die echte Datenbank benutzen.
Object.assign(process.env, {
  DATABASE_URL: '',
  MOCK_USERS: 'Tom:APP-PASSWORT,Anna:anna-code-1,Ben:ben-code-1',
  APP_PASSWORD: TOM,
  GOOGLE_SERVICE_ACCOUNT_JSON: '',
  ANTHROPIC_API_KEY: '',
  BLOB_READ_WRITE_TOKEN: '',
  BLOB_STORE_ID: '',
  VAPID_PUBLIC_KEY: '',
  VAPID_PRIVATE_KEY: '',
})

const server = await createServer({ server: { port: PORT, strictPort: true } })
await server.listen()
const browser = await chromium.launch()

async function game(code: string, body?: GameMove): Promise<GameView> {
  const res = await fetch(`${URL}/api/game`, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${code}`, 'content-type': 'application/json' },
    body: body && JSON.stringify(body),
  })
  const json = await res.json()
  if (!res.ok) throw new Error(`Spiel: ${json.message ?? json.error}`)
  return json
}

try {
  const all = [TOM, ANNA, BEN]
  // Meeting heute um 0 Uhr, damit "Untergebracht" schon geht. Freitags ab 16 Uhr
  // liegt der Termin erst in der naechsten Woche, dann meldet der Server das.
  await game(TOM, { action: 'config', meeting: { weekday: new Date().getDay(), hour: 0, minute: 0 } })
  for (const code of all) {
    const { draw } = await game(code, { action: 'draw' })
    await game(code, { action: 'choose', wordId: draw!.options[0] })
  }

  const context = await browser.newContext({ ...devices['iPhone 13'], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'de-DE', serviceWorkers: 'block' })
  await context.addInitScript(() => localStorage.setItem('checkstdu.installHint', 'zu'))
  const page = await context.newPage()
  const click = (name: string | RegExp) => page.getByRole('button', { name }).click()
  const shot = async (name: string) => {
    await page.waitForTimeout(1200) // Uebergaenge abwarten
    await page.screenshot({ path: `docs/bilder/${name}.png` })
  }

  await page.goto(`${URL}/?code=${ANNA}`)
  await page.getByRole('button', { name: 'Zum Spiel' }).waitFor()
  await shot('start')
  await click(/^Lernen/)
  await shot('lernen')
  await click('Sitzung beenden')
  await click('Zum Spiel')
  await click('Überspringen')
  await shot('spiel')

  const word = (await game(TOM)).mine!.wordId
  for (const code of all) await game(code, { action: 'resolve', said: code !== BEN })
  for (const code of all) {
    for (const t of (await game(code)).targets) {
      await game(code, { action: 'tip', challengeId: t.id, wordId: t.player === 'Tom' && code === ANNA ? word : '9' })
    }
  }
  await page.reload()
  await click('Zum Spiel')
  await click('Los geht’s')
  for (const next of ['Weiter', 'Weiter', 'Zum Ergebnis']) {
    await click('Aufdecken')
    await click(next)
  }
  await page.getByRole('button', { name: 'Zur Übersicht' }).waitFor()
  await shot('aufloesung')
} finally {
  await browser.close()
  await server.close()
}
