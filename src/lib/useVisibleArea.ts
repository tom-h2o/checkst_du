import { useEffect, useState } from 'react'

/** Sichtbarer Bereich ohne Bildschirmtastatur (iOS verkleinert 100dvh nicht). */
export function useVisibleArea() {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const update = () => setArea({ top: vv.offsetTop, height: vv.height })
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
  return area ? { top: area.top, height: area.height } : { top: 0, height: '100%' }
}
