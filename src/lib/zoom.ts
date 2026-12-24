// Die App soll sich wie eine echte App anfuehlen: kein Hineinzoomen, bei dem
// die Bedienelemente aus dem Bild rutschen. Android haelt sich an das
// Viewport-Tag (index.html); Safari auf dem iPhone ignoriert dort
// "user-scalable=no" und braucht diese Ereignisse. Doppeltippen verhindert
// touch-action in index.css. Wer schlecht sieht, nutzt die Zoom-Funktion des
// iPhones (Bedienungshilfen), die davon unberuehrt bleibt.

const block = (event: Event) => event.preventDefault()

export function preventZoom(doc: Document | null = typeof document !== 'undefined' ? document : null) {
  if (!doc) return
  // Pinch in Safari (eigene Gesten-Ereignisse)
  for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
    doc.addEventListener(type, block, { passive: false })
  }
  // Pinch mit zwei Fingern in neueren Safari-Versionen
  doc.addEventListener('touchmove', (event) => {
    if (event.touches?.length > 1) event.preventDefault()
  }, { passive: false })
}
