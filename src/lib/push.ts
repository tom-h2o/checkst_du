// Web-Push im Browser: Erlaubnis einholen, Geraet beim Server an- und abmelden.
import { api } from './api.js'
import type { PushStatus } from './types.js'

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** iPhone und iPad erlauben Push nur fuer Apps auf dem Home-Bildschirm. */
export const needsInstall = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !(navigator.standalone || matchMedia('(display-mode: standalone)').matches)

function keyToBytes(base64url: string) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=')
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

const post = (body: Record<string, unknown>) => api<PushStatus>('push', { method: 'POST', body })

async function currentSubscription() {
  const registration = await navigator.serviceWorker?.getRegistration()
  return (await registration?.pushManager?.getSubscription()) ?? null
}

/** Stand auf dem Server: Lern-Erinnerung (Besitzer) und ob dieses Geraet Spiel-Nachrichten bekommt. */
export async function pushStatus() {
  const subscription = await currentSubscription().catch(() => null)
  return subscription ? post({ device: subscription.endpoint }) : api<PushStatus>('push')
}

/** Holt die Erlaubnis ein und meldet das Geraet beim Push-Dienst an. */
async function subscribe() {
  const info = await api<PushStatus>('push')
  if (!info.available || !info.publicKey) throw new Error('Auf dem Server fehlen die VAPID-Schlüssel (siehe README).')
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Benachrichtigungen sind für diese App nicht erlaubt.')
  }
  const registration = await navigator.serviceWorker.ready
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyToBytes(info.publicKey),
    }))
  return subscription.toJSON()
}

export const enableReminder = async (hour: number) =>
  post({ enabled: true, hour, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, subscription: await subscribe() })

/** Das Geraet bleibt angemeldet - es kann weiter Spiel-Nachrichten bekommen. */
export const disableReminder = async () => post({ enabled: false, device: (await currentSubscription())?.endpoint })

export const setGamePush = async (on: boolean) => {
  if (on) return post({ subscription: await subscribe(), game: true })
  const subscription = await currentSubscription()
  return subscription ? post({ subscription: subscription.toJSON(), game: false }) : api<PushStatus>('push')
}

export const setReminderHour = async (hour: number) => post({ hour, device: (await currentSubscription())?.endpoint })

export const sendTestPush = async () => post({ test: true, device: (await currentSubscription())?.endpoint })

/**
 * Beim Abmelden: Dieses Geraet soll keine Nachrichten fuer die bisherige
 * Person mehr bekommen. Der Server raeumt das ungueltige Abo beim naechsten Senden weg.
 */
export const forgetDevice = () => currentSubscription().then((s) => s?.unsubscribe()).catch(() => {})
