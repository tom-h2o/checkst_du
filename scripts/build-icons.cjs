// Erzeugt die App-Icons in public/ aus scripts/icon.svg.
// Aufruf: node scripts/build-icons.cjs   (braucht Playwright mit Chromium)
const { chromium } = require('playwright')
const fs = require('fs')
const path = require('path')

const root = path.join(__dirname, '..')
const svg = fs.readFileSync(path.join(__dirname, 'icon.svg'), 'utf8')
// Fuer "maskable": Android schneidet bis zu 20 % am Rand weg - Motiv kleiner.
const maskable = svg.replace('<g id="motif">', '<g id="motif" transform="translate(512 512) scale(0.8) translate(-512 -512)">')

const TARGETS = [
  // Dateinamen mit Version: iOS und der Service Worker halten alte Icons sonst fest.
  ['apple-touch-icon-v2.png', svg, 180],
  ['icon-v2-192.png', svg, 192],
  ['icon-v2-512.png', svg, 512],
  ['icon-v2-maskable-512.png', maskable, 512],
]

;(async () => {
  fs.copyFileSync(path.join(__dirname, 'icon.svg'), path.join(root, 'public', 'favicon.svg'))
  const browser = await chromium.launch()
  for (const [name, source, size] of TARGETS) {
    const page = await browser.newPage({ viewport: { width: size, height: size } })
    await page.setContent(`<html><body style="margin:0">${source.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`)
    await page.screenshot({ path: path.join(root, 'public', name) })
    await page.close()
    console.log(name, size)
  }
  await browser.close()
})()
