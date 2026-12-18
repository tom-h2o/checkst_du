import { describe, expect, it, vi } from 'vitest'
import { preventZoom } from '../src/lib/zoom.js'

function fakeDoc() {
  const handlers = {}
  return {
    handlers,
    addEventListener: (type, fn, opts) => { handlers[type] = { fn, opts } },
  }
}

describe('Zoomen sperren', () => {
  it('blockt Pinch-Gesten, laesst Scrollen mit einem Finger durch', () => {
    const doc = fakeDoc()
    preventZoom(doc)
    for (const type of ['gesturestart', 'gesturechange', 'gestureend', 'touchmove']) {
      expect(doc.handlers[type].opts).toEqual({ passive: false })
    }
    const gesture = { preventDefault: vi.fn() }
    doc.handlers.gesturestart.fn(gesture)
    expect(gesture.preventDefault).toHaveBeenCalled()

    const scroll = { touches: [{}], preventDefault: vi.fn() }
    doc.handlers.touchmove.fn(scroll)
    expect(scroll.preventDefault).not.toHaveBeenCalled()

    const pinch = { touches: [{}, {}], preventDefault: vi.fn() }
    doc.handlers.touchmove.fn(pinch)
    expect(pinch.preventDefault).toHaveBeenCalled()
  })
})
