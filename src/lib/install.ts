// "Auf den Homescreen legen": Geraet erkennen, Android-Dialog merken, den
// einmaligen Hinweis auf der Startseite verwalten.

const KEY = 'checkstdu.installHint'

/** 'ios' | 'android' | 'desktop' */
export function platformOf(ua = navigator.userAgent, touchPoints = navigator.maxTouchPoints ?? 0) {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ios'
  if (/Android/.test(ua)) return 'android'
  return 'desktop'
}

export function isInstalled() {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  } catch {
    return false
  }
}

/** Soll die App das Installieren ueberhaupt anbieten? Nur auf dem Handy und nur im Browser. */
export const canInstall = () => platformOf() !== 'desktop' && !isInstalled()

// Chrome auf Android meldet einmal, dass die App installierbar ist. Das
// Ereignis kommt frueh - deshalb wird es gleich beim Laden gemerkt.
let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

export function listenForInstallPrompt() {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event
    listeners.forEach((fn) => fn())
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    listeners.forEach((fn) => fn())
  })
}

export const hasInstallPrompt = () => Boolean(deferred)

export function onInstallPromptChange(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

/** Zeigt den Installieren-Dialog von Android. true, wenn installiert wurde. */
export async function promptInstall() {
  if (!deferred) return false
  const event = deferred
  deferred = null
  listeners.forEach((fn) => fn())
  await event.prompt()
  const { outcome } = await event.userChoice
  return outcome === 'accepted'
}

/** Der Hinweis auf der Startseite erscheint nur einmal je Geraet. */
export function hintDismissed() {
  try {
    return localStorage.getItem(KEY) === 'zu'
  } catch {
    return false
  }
}

export function dismissHint() {
  try {
    localStorage.setItem(KEY, 'zu')
  } catch {
    // Speicher gesperrt - dann kommt der Hinweis eben noch einmal.
  }
}
