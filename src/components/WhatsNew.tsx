// "Was ist neu" - als Fenster nach einem Update und als Liste in den Einstellungen.
import { AnimatePresence, motion } from 'framer-motion'
import { NEWS, type NewsEntry } from '../lib/news.js'
import { Button } from './ui.jsx'

const date = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })

export function NewsList({ entries = NEWS }: { entries?: NewsEntry[] }) {
  return (
    <ul className="space-y-5">
      {entries.map((n) => (
        <li key={n.id}>
          <p className="text-xs font-medium text-ink-3">{date(n.date)}</p>
          <p className="mt-0.5 font-semibold">{n.title}</p>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-ink-2">
            {n.items.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </li>
      ))}
    </ul>
  )
}

/** Fenster mit den angegebenen Eintraegen; `onClose` merkt sie als gelesen. */
export default function WhatsNew({ entries, title = 'Neu in Checkst du?', onClose }: { entries: NewsEntry[]; title?: string; onClose: () => void }) {
  return (
    <AnimatePresence>
      {entries.length > 0 && (
        <motion.div
          className="fixed inset-0 z-30 flex items-end justify-center bg-black/25 px-3 sm:items-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="news-title"
            className="glass glass-strong pb-safe mb-3 flex max-h-[85vh] w-full max-w-xl flex-col rounded-3xl"
            initial={{ y: 40 }}
            animate={{ y: 0 }}
            exit={{ y: 40 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="news-title" className="px-6 pt-6 font-serif text-2xl font-semibold tracking-tight">{title}</h2>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <NewsList entries={entries} />
            </div>
            <div className="px-6 pb-6">
              <Button className="w-full" onClick={onClose}>Alles klar</Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
