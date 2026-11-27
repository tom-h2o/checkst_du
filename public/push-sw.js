// Wird vom Service Worker geladen: zeigt Lern-Erinnerungen an und oeffnet
// die App, wenn man die Benachrichtigung antippt.
self.addEventListener('push', (event) => {
  let message = { title: 'Zeit zum Wiederholen', body: 'Zeit für eine kurze Wiederholung.' }
  try {
    message = { ...message, ...event.data.json() }
  } catch {
    // Nachricht ohne oder mit unlesbarem Inhalt - Standardtext verwenden.
  }
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      icon: '/icon-v2-192.png',
      badge: '/icon-v2-192.png',
      tag: 'repaso-erinnerung',
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const open = clients.find((c) => 'focus' in c)
      return open ? open.focus() : self.clients.openWindow('/')
    }),
  )
})
