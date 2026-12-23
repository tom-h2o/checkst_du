import { describe, expect, it, vi } from 'vitest'
import { preventZoom } from '../src/lib/zoom.js'

function fakeDoc() {
  const handlers: Record<string, { fn: (event: unknown) => void; opts: unknown }> = {}
  return {
    handlers,
    addEventListener: (type: string, fn: (event: unknown) => void, opts: unknown) => { handlers[type] = { fn, opts } },
  }
}

describe('Zoomen sperren', () => {
  it('blockt Pinch-Gesten, laesst Scrollen mit einem Finger durch', () => {
    const doc = fakeDoc()
    preventZoom(doc as unknown as Document)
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
