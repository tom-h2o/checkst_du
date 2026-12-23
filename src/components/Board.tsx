import { useEffect, useRef, useState } from 'react'
import { motion, useInView } from 'framer-motion'
import { rankOf, sortBoard } from '../lib/meeting.js'
import type { BoardEntry, BoardScope } from '../lib/types.js'
import CountUp from './CountUp.jsx'

const SETTLE_MS = 700 // so lange bleibt der alte Stand sichtbar

/**
 * Rangliste. Aendert sich die Reihenfolge, rutschen die Zeilen an ihren neuen
 * Platz. `before` ist der Stand vor einer gerade gezeigten Aufloesung: Er
 * bleibt stehen, bis die Rangliste im Bild ist, dann kommen die Punkte dazu.
 */
export default function Board({ board, before = null, scope, me }: { board: BoardEntry[]; before?: BoardEntry[] | null; scope: BoardScope; me: string }) {
  const ref = useRef<HTMLOListElement>(null)
  const seen = useInView(ref, { once: true, amount: 0.6 })
  const [settled, setSettled] = useState(!before)

  useEffect(() => {
    if (settled || !seen) return
    const timer = setTimeout(() => setSettled(true), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [seen, settled])

  const rows = sortBoard(settled || !before ? board : before, scope)
  return (
    <ol ref={ref} className="mt-3 divide-y divide-line">
      {rows.map((p) => (
        <motion.li
          key={p.name}
          layout="position"
          transition={{ duration: 0.5, ease: [0.2, 0.8, 0.2, 1] }}
          className="flex items-center gap-3 py-2.5"
        >
          <span className="w-5 text-center text-sm font-semibold text-ink-3 tabular-nums">{rankOf(rows, p, scope)}</span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate ${p.name === me ? 'font-semibold' : 'font-medium'}`}>
              {p.name}{p.name === me && <span className="font-normal text-ink-3"> · du</span>}
            </span>
            <span className="block text-xs text-ink-3">{p.placed}× untergebracht · {p.spotted}× erkannt</span>
          </span>
          <span className="shrink-0 text-lg font-semibold tabular-nums"><CountUp value={p[scope]} /></span>
        </motion.li>
      ))}
    </ol>
  )
}
