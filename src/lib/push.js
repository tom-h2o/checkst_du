// Web-Push im Browser: Erlaubnis einholen, Geraet beim Server an- und abmelden.
import { api } from './api.js'

export const pushSupported = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** iPhone und iPad erlauben Push nur fuer Apps auf dem Home-Bildschirm. */
export const needsInstall = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) &&
  !(navigator.standalone || matchMedia('(display-mode: standalone)').matches)

function keyToBytes(base64url) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=')
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

export const reminderStatus = () => api('push')

export async function enableReminder(hour) {
  const info = await reminderStatus()
  if (!info.available) throw new Error('Auf dem Server fehlen die VAPID-Schlüssel (siehe README).')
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
  return api('push', {
    method: 'POST',
    body: {
      enabled: true,
      hour,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
      subscription: subscription.toJSON(),
    },
  })
}

export async function disableReminder() {
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  await subscription?.unsubscribe()
  return api('push', { method: 'POST', body: { enabled: false, unsubscribe: subscription?.endpoint } })
}

export const setReminderHour = (hour) => api('push', { method: 'POST', body: { hour } })

export const sendTestReminder = () => api('push', { method: 'POST', body: { test: true } })
