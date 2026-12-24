import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'framer-motion'

/**
 * Zahl, die zu ihrem Wert hochzaehlt: ab `from`, spaeter vom vorigen Wert aus.
 * Vorgelesen wird immer der richtige Wert. Mit "Bewegung reduzieren" steht er sofort da.
 */
export default function CountUp({ value, from = value, delay = 0 }: { value: number; from?: number; delay?: number }) {
  const still = useReducedMotion()
  const [shown, setShown] = useState(still ? value : from)
  const current = useRef(shown)

  useEffect(() => {
    const set = (n: number) => {
      current.current = n
      setShown(n)
    }
    if (still || current.current === value) return set(value)
    const run = animate(current.current, value, { delay, duration: 0.6, ease: 'easeOut', onUpdate: (n) => set(Math.round(n)) })
    return () => run.stop()
  }, [value, delay, still])

  return (
    <>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{value}</span>
    </>
  )
}
