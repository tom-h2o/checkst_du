import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

const FIRST = 0.25 // kurz liegen alle Karten verdeckt da
const NEXT = 0.3

/**
 * Eine frisch gezogene Karte: liegt erst verdeckt da und dreht sich dann um,
 * eine nach der anderen. Ohne `deal` (Auswahl nur noch einmal angesehen)
 * liegt sie gleich offen.
 */
export default function DealtCard({ index, deal, children }: { index: number; deal: boolean; children: ReactNode }) {
  const still = useReducedMotion()
  if (!deal) return children
  const delay = FIRST + index * NEXT
  if (still) {
    return <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: index * 0.1, duration: 0.25 }}>{children}</motion.div>
  }
  return (
    // Eingeblendet wird der Rahmen, nicht die Karte selbst: Durchsichtigkeit
    // hebt die 3D-Drehung auf, dann schiene das Wort spiegelverkehrt durch.
    <motion.div
      style={{ perspective: 1200 }}
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ delay: index * 0.06, duration: 0.25, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <motion.div
        className="flip grid"
        initial={{ rotateY: 180 }}
        animate={{ rotateY: 0 }}
        transition={{ delay, duration: 0.6, ease: [0.45, 0, 0.2, 1] }}
      >
        <div className="flip-face grid">{children}</div>
        <div className="flip-face flip-back flex items-center justify-center rounded-3xl bg-accent font-serif text-5xl font-semibold text-accent-ink shadow-card" aria-hidden="true">
          ?
        </div>
      </motion.div>
    </motion.div>
  )
}
