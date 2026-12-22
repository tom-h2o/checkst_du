// Wird vom Service Worker geladen: zeigt Push-Nachrichten an und oeffnet beim
// Antippen die App, bei Spiel-Nachrichten (open: 'meeting') direkt das Spiel.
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
      // Gleiche Art ersetzt sich (neuer Spielstand statt altem), verschiedene stehen nebeneinander.
      tag: `checkstdu-${message.tag || 'hinweis'}`,
      data: { open: message.open === 'meeting' ? 'meeting' : null },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const target = event.notification.data?.open
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      const open = clients.find((c) => 'focus' in c)
      if (!open) return self.clients.openWindow(target ? `/?open=${target}` : '/')
      if (target) open.postMessage({ type: 'open', target })
      return open.focus()
    }),
  )
})
