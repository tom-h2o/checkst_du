import { useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { loginFromLink, refresh, useStore } from './lib/store.js'
import { unlockSpeech } from './lib/speech.js'
import type { StartOptions, TabName, TabTarget } from './lib/types.js'
import { Icon, type IconName } from './components/ui.jsx'
import Splash from './components/Splash.jsx'
import Login from './screens/Login.jsx'
import Home from './screens/Home.jsx'
import Session from './screens/Session.jsx'
import Random from './screens/Random.jsx'
import Meeting from './screens/Meeting.jsx'
import Stats from './screens/Stats.jsx'
import Words from './screens/Words.jsx'
import Proposals, { ProposalShortcut } from './components/Proposals.jsx'
import WhatsNew from './components/WhatsNew.jsx'
import { markNewsSeen, unseenNews } from './lib/news.js'
import Settings from './screens/Settings.jsx'

const TABS: { name: TabName; label: string; icon: IconName }[] = [
  { name: 'home', label: 'Start', icon: 'home' },
  { name: 'words', label: 'Wörter', icon: 'book' },
  { name: 'stats', label: 'Statistik', icon: 'chart' },
  { name: 'settings', label: 'Einstellungen', icon: 'settings' },
]

function useTheme() {
  const theme = useStore((s) => s.settings.theme)
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      const color = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [theme])
}

export default function App() {
  useTheme()
  const auth = useStore((s) => s.auth)
  const [tab, setTab] = useState<TabName>('home')
  // Ziel innerhalb eines Tabs, z. B. der Feedback-Abschnitt in den Einstellungen
  const [focus, setFocus] = useState<TabTarget | null>(null)
  const navigate = (name: TabName, target: TabTarget | null = null) => {
    setTab(name)
    setFocus(target)
  }
  // Neuigkeiten seit dem letzten Update - einmal zeigen, wenn die App bereit ist.
  const [news, setNews] = useState(() => unseenNews())
  const closeNews = () => {
    markNewsSeen()
    setNews([])
  }
  const [session, setSession] = useState<StartOptions | null>(null)

  // Push-Nachricht zum Spiel angetippt: laeuft die App schon, meldet es der
  // Service Worker, sonst steht es in der Adresse (public/push-sw.js).
  useEffect(() => {
    const openMeeting = () => setSession((s) => (s?.kind === 'meeting' ? s : { kind: 'meeting' }))
    const url = new URL(window.location.href)
    if (url.searchParams.get('open') === 'meeting') {
      url.searchParams.delete('open')
      window.history.replaceState(null, '', url.pathname + url.search + url.hash)
      openMeeting()
    }
    const onMessage = (event: MessageEvent) => event.data?.type === 'open' && event.data.target === 'meeting' && openMeeting()
    navigator.serviceWorker?.addEventListener('message', onMessage)
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    // Einladungslink (?code=...) meldet direkt an; sonst wie gewohnt abgleichen.
    if (!loginFromLink()) refresh()
  }, [])

  // Im Tipp-Ereignis freischalten, sonst bleibt das automatische Vorlesen auf iOS stumm.
  const start = (options: StartOptions) => {
    unlockSpeech()
    setSession(options)
  }

  let content: ReactNode
  if (auth === 'unknown') {
    content = (
      <Splash />
    )
  } else if (auth === 'needed') {
    content = <Login />
  } else if (session?.kind === 'meeting') {
    content = <Meeting initialView={session.view} onClose={() => setSession(null)} />
  } else if (session?.kind === 'random') {
    content = <Random onClose={() => setSession(null)} />
  } else if (session) {
    content = (
      <Session
        key={session.run ?? 0}
        options={session}
        onClose={() => setSession(null)}
        onRestart={(options) => setSession({ ...options, run: Date.now() })}
      />
    )
  } else {
    content = (
      <div className="relative mx-auto h-full max-w-xl">
        <main className="pt-safe pb-tabbar h-full overflow-y-auto px-5">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={tab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
            >
              {tab === 'home' && <Home onStart={start} onNavigate={navigate} />}
              {tab === 'words' && <Words header={<ProposalShortcut />} footer={(ctx) => <Proposals {...ctx} focus={focus === 'proposals'} />} />}
              {tab === 'stats' && <Stats onStart={start} />}
              {tab === 'settings' && <Settings focus={focus} />}
            </motion.div>
          </AnimatePresence>
        </main>
        {/* Schwebende Leiste aus Milchglas; der Inhalt scrollt darunter durch. */}
        <div className="pb-safe pointer-events-none absolute inset-x-0 bottom-0 flex justify-center px-5">
          <nav className="glass pointer-events-auto grid w-full max-w-md grid-cols-4 rounded-full p-1.5" aria-label="Hauptnavigation">
            {TABS.map((t) => (
              <button
                key={t.name}
                type="button"
                onClick={() => navigate(t.name)}
                aria-current={tab === t.name ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 rounded-full py-1.5 text-xs font-medium transition-colors ${tab === t.name ? 'bg-accent-soft text-accent' : 'text-ink-2'}`}
              >
                <Icon name={t.icon} size={22} />
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </div>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      {content}
      {/* Erst wenn angemeldet und keine Sitzung laeuft - nicht mitten ins Lernen oder Spiel. */}
      <WhatsNew entries={auth === 'ok' && !session ? news : []} onClose={closeNews} />
    </MotionConfig>
  )
}
