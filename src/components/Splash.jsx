import { motion } from 'framer-motion'

/**
 * Startbildschirm, solange die App den Zugang prueft: das App-Logo mit einem
 * dezenten Pulsieren statt eines Ladekringels. Sieht genauso aus wie der
 * statische Platzhalter in index.html, damit beim Start nichts springt.
 */
export default function Splash() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5" role="status" aria-label="Checkst du? wird geladen">
      <motion.img
        src="/favicon.svg"
        alt=""
        width={96}
        height={96}
        className="size-24 rounded-[22%] shadow-card"
        animate={{ scale: [1, 1.06, 1], opacity: [1, 0.85, 1] }}
        transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
      />
      <p className="font-serif text-2xl font-semibold tracking-tight">Checkst du?</p>
    </div>
  )
}
