// Zustand der App: Daten vom Server, Lernstand, Einstellungen. Alles wird
// sofort im Geraet gespeichert (offline nutzbar) und im Hintergrund mit dem
// Server abgeglichen.
import { useSyncExternalStore } from 'react'
import { ApiError, api, errorText, setPassword } from './api.js'
import { loadAudio } from './audio.js'
import { today } from './dates.js'
import { DECKS, DECK_LIST, PRIMARY_DECK } from './decks.js'
import { applyAnswer, cardKey } from './session.js'
import { forgetDevice } from './push.js'
import type { Filter } from './filters.js'
import type { Answer, Card } from './session.js'
import type { Rate } from './speech.js'
import type {
  DataResponse, DayCounts, DayEntry, DayLog, FeedbackItem, FeedbackMove, GameMove, GameView, Mode, Progress, ProgressEntry, Proposal,
  ProposalMove, ProposalsResponse, SessionUser, Word,
} from './types.js'

export type Theme = 'system' | 'light' | 'dark'

export interface Settings {
  newPerDay: number
  sessionSize: number
  theme: Theme
  autoSpeak: boolean
  speechRate: Rate
  flipDecks: string[]
  newPerDayByDeck: Record<string, number>
  filters: Record<string, Partial<Filter>>
}
/** Was noch zum Server muss: Schluessel der Karten und Tage. */
interface Dirty {
  cards: string[]
  days: string[]
}
/** Gespeicherte Daten eines Stapels. */
interface DeckData {
  data: { vocab: Word[]; claude: boolean; fetchedAt: number | null }
  progress: Progress
  days: DayLog
  dirty: Dirty
  /** Eselsbruecken von Claude je Wort */
  tips: Record<string, string>
  game: GameView | null
}
interface Sync {
  status: 'idle' | 'syncing' | 'offline' | 'error'
  message: string
  lastSync: number | null
}
interface GlobalData {
  password: string
  settings: Settings
  deck: string
  me: SessionUser
  players: string[]
  feedback: FeedbackItem[] | null
  feedbackSeen: Record<string, string>
  proposals: Proposal[] | null
  proposalsSeen: Record<string, string>
}
export interface AppState extends GlobalData, DeckData {
  auth: 'unknown' | 'ok' | 'needed'
  authError: string
  sync: Sync
}
/** Woerter, wie sie sehr alte App-Versionen gespeichert haben. */
interface OldWord {
  id: string
  es: string
  en: string
  de?: string
  exEs: string
  exEn: string
}

const PREFIX = 'checkstdu.'
// Bis zur Trennung lief die App unter Repaso: Gespeichertes einmalig uebernehmen,
// damit niemand nach dem Umzug abgemeldet ist oder Antworten verliert.
const OLD_PREFIX = 'repaso.'

function adoptOldStorage() {
  try {
    if (localStorage.getItem(`${PREFIX}migrated`)) return
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key?.startsWith(OLD_PREFIX) && localStorage.getItem(PREFIX + key.slice(OLD_PREFIX.length)) === null) {
        localStorage.setItem(PREFIX + key.slice(OLD_PREFIX.length), localStorage.getItem(key)!)
      }
    }
    localStorage.setItem(`${PREFIX}migrated`, '1')
  } catch {
    // Speicher nicht erreichbar - dann gibt es auch nichts zu uebernehmen.
  }
}
adoptOldStorage()

// Gespeichert hat das die App selbst; die Form passt also zu `T`.
const load = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(PREFIX + key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

const save = (key: string, value: unknown) => {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value))
  } catch {
    // Speicher voll oder gesperrt (privater Modus) - die App laeuft weiter.
  }
}

export const DEFAULT_SETTINGS: Settings = {
  newPerDay: 10,
  sessionSize: 20,
  theme: 'system',
  autoSpeak: true,
  speechRate: 'normal', // normal | slow
  flipDecks: [], // Stapel, in denen Karten nur umgedreht und selbst bewertet werden
  newPerDayByDeck: {}, // je Stapel; ohne Eintrag gilt newPerDay
  filters: {}, // je Stapel, siehe lib/filters.ts
}

const EMPTY_DATA: DeckData['data'] = { vocab: [], claude: false, fetchedAt: null }
const EMPTY_DIRTY: Dirty = { cards: [], days: [] }

// Je Stapel getrennt gespeichert; alles andere gilt fuer die ganze App.
const DECK_KEYS = ['data', 'progress', 'days', 'dirty', 'tips', 'game'] as const satisfies (keyof DeckData)[]
const GLOBAL_KEYS = ['password', 'settings', 'deck', 'me', 'players', 'feedback', 'feedbackSeen', 'proposals', 'proposalsSeen'] as const satisfies (keyof GlobalData)[]

/** Solange der Server nichts anderes sagt: ein Nutzer, dem die App gehoert. */
const OWNER: SessionUser = { name: '', owner: true }

const deckKey = (deck: string, key: string) => DECKS[deck].storage + key

/** Aeltere App-Versionen speicherten Vokabeln mit den Feldern es/en/de. */
export function migrateData<D extends { vocab?: (Word | OldWord)[] }>(data: D) {
  const first = data.vocab?.[0]
  if (!first || 'term' in first) return data as Omit<D, 'vocab'> & { vocab?: Word[] }
  return {
    ...data,
    vocab: (data.vocab as OldWord[]).map(({ es, en, de, exEs, exEn, ...rest }) => ({
      ...rest, term: es, meaning: en, hint: de, ex: exEs, exGloss: exEn,
    })),
  }
}

/** Die gespeicherten Daten eines Stapels. */
function loadDeck(deck: string): DeckData & Pick<AppState, 'sync'> {
  return {
    // EMPTY_DATA zuerst: aeltere gespeicherte Daten kennen neuere Felder noch nicht.
    data: { ...EMPTY_DATA, ...migrateData(load(deckKey(deck, 'data'), EMPTY_DATA)) },
    progress: load(deckKey(deck, 'progress'), {}),
    days: load(deckKey(deck, 'days'), {}),
    dirty: load(deckKey(deck, 'dirty'), EMPTY_DIRTY),
    tips: load(deckKey(deck, 'tips'), {}),
    // Stand des Meeting-Spiels vom Server (siehe api/_lib/game.ts), auch die gezogenen Woerter
    game: load(deckKey(deck, 'game'), null),
    sync: { status: 'idle', message: '', lastSync: load(deckKey(deck, 'lastSync'), null) },
  }
}

// Ein gespeicherter Stapel, den diese App nicht (mehr) hat, zaehlt nicht.
const storedDeck = load('deck', PRIMARY_DECK)
const initialDeck = DECK_LIST.some((d) => d.id === storedDeck) ? storedDeck : PRIMARY_DECK

let state: AppState = {
  auth: 'unknown', // unknown | ok | needed
  authError: '',
  password: load('password', ''),
  settings: { ...DEFAULT_SETTINGS, ...load('settings', {}) },
  deck: initialDeck, // aktiver Stapel; data, progress, days, dirty, tips, sync gehoeren zu ihm
  me: load('me', OWNER), // angemeldeter Nutzer: { name, owner }
  players: load('players', []), // Namen aller Nutzer (Meeting-Spiel)
  feedback: load('feedback', null), // Meldungen aller Nutzer (siehe api/feedback.ts)
  feedbackSeen: load('feedbackSeen', {}), // je Name: wann der Feedback-Abschnitt zuletzt offen war
  proposals: load('proposals', null), // Wortvorschlaege (siehe api/proposals.ts)
  proposalsSeen: load('proposalsSeen', {}), // je Name: wann die Vorschlaege zuletzt auf dem Bildschirm waren
  ...loadDeck(initialDeck),
}
setPassword(state.password)

const listeners = new Set<() => void>()

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch }
  for (const key of GLOBAL_KEYS) if (key in patch) save(key, state[key])
  for (const key of DECK_KEYS) if (key in patch) save(deckKey(state.deck, key), state[key])
  listeners.forEach((fn) => fn())
}

const subscribe = (fn: () => void) => (listeners.add(fn), () => listeners.delete(fn))

export const useStore = <T,>(selector: (s: AppState) => T) => useSyncExternalStore(subscribe, () => selector(state))
export const getState = () => state

const setSync = (patch: Partial<Sync>) => set({ sync: { ...state.sync, ...patch } })

// Lesen und Schreiben fuer einen bestimmten Stapel, auch wenn er gerade
// nicht der aktive ist (z. B. wenn eine Uebertragung noch laeuft).
const readDeck = <K extends keyof DeckData>(deck: string, key: K, fallback: DeckData[K]): DeckData[K] => (deck === state.deck ? state[key] : load(deckKey(deck, key), fallback))
const writeDeck = <K extends keyof DeckData>(deck: string, key: K, value: DeckData[K]) => (deck === state.deck ? set({ [key]: value }) : save(deckKey(deck, key), value))

/**
 * Serverstand uebernehmen. Lokale Eintraege bleiben, wenn sie noch nicht
 * gesendet wurden oder neuer sind als der Serverstand (eine Antwort kann
 * waehrend des Abrufs dazugekommen sein).
 */
export function mergeRemote<L, R extends L>(
  local: Record<string, L>, remote: R[], dirtyKeys: string[], keyOf: (item: R) => string, localIsNewer: (mine: L, theirs: R) => boolean = () => false,
) {
  const merged: Record<string, L> = {}
  for (const item of remote) {
    const key = keyOf(item)
    merged[key] = local[key] && localIsNewer(local[key], item) ? local[key] : item
  }
  for (const key of dirtyKeys) {
    if (local[key]) merged[key] = local[key]
  }
  return merged
}

export async function refresh() {
  const deck = state.deck
  setSync({ status: 'syncing', message: '' })
  try {
    const remote = await api<DataResponse>('data')
    set({ auth: 'ok', authError: '', me: remote.me ?? OWNER, players: remote.players ?? [] })
    // Wurde inzwischen der Stapel gewechselt, laedt dieser seine Daten selbst.
    if (deck !== state.deck) return true
    set({
      data: {
        vocab: remote.vocab,
        claude: remote.claude,
        fetchedAt: Date.now(),
      },
      progress: mergeRemote(state.progress, remote.progress, state.dirty.cards, (p) => cardKey(p.id, p.dir), (mine, theirs) => mine.ts > theirs.ts),
      days: mergeRemote<DayCounts, DayEntry>(state.days, remote.days, state.dirty.days, (d) => d.date, (mine, theirs) => mine.reviews > theirs.reviews),
    })
    save(deckKey(deck, 'lastSync'), Date.now())
    setSync({ status: 'idle', lastSync: Date.now() })
    flushAll()
    // Spielstand, Feedback und Vorschlaege kommen seit Dezember 2026 gleich mit.
    if (remote.game) set({ game: remote.game, feedback: remote.feedback, proposals: remote.proposals })
    loadAudio({ words: remote.vocab.length })
    return true
  } catch (err) {
    handleError(err, deck)
    return false
  }
}

function handleError(err: unknown, deck = state.deck) {
  const known = Boolean(state.data.fetchedAt)
  if (err instanceof ApiError && err.status === 401) {
    set({ auth: 'needed', authError: state.password ? 'Der Zugangscode ist falsch.' : '' })
    setSync({ status: 'idle' })
  } else if (err instanceof ApiError && err.code === 'offline') {
    // Mit gespeicherten Daten kann offline weitergelernt werden.
    if (state.auth === 'unknown') set({ auth: known ? 'ok' : 'needed' })
    setSync({ status: 'offline', message: 'Offline – Änderungen werden später übertragen.' })
  } else {
    if (state.auth === 'unknown') set({ auth: known ? 'ok' : 'needed', authError: errorText(err) })
    setSync({ status: 'error', message: errorText(err) })
  }
}

/**
 * Anmeldung ueber einen Einladungslink (?code=...). Der Code verschwindet
 * sofort aus der Adresszeile. War auf dem Geraet schon jemand anderes
 * angemeldet, wird erst nachgefragt und dann sauber abgemeldet, damit kein
 * Lernstand bei der falschen Person landet.
 * Ergebnis: ob ein Code in der Adresse stand.
 */
export function loginFromLink() {
  let code = ''
  try {
    const url = new URL(window.location.href)
    code = (url.searchParams.get('code') || '').trim()
    if (!code) return false
    url.searchParams.delete('code')
    window.history.replaceState(null, '', url.pathname + url.search + url.hash)
  } catch {
    return false
  }
  if (state.password && state.password !== code) {
    const who = state.me?.name ? ` als ${state.me.name}` : ''
    if (!window.confirm(`Du bist auf diesem Gerät schon${who} angemeldet. Mit dem neuen Zugang anmelden? Noch nicht übertragene Antworten gehen dabei verloren.`)) {
      refresh()
      return true
    }
    logout()
  }
  login(code)
  return true
}

export async function login(password: string) {
  setPassword(password)
  set({ password, authError: '' })
  return refresh()
}

export function logout() {
  forgetDevice()
  setPassword('')
  for (const deck of Object.keys(DECKS)) {
    for (const key of [...DECK_KEYS, 'lastSync']) {
      try {
        localStorage.removeItem(PREFIX + deckKey(deck, key))
      } catch {
        // Speicher nicht erreichbar - nichts zu loeschen
      }
    }
  }
  set({ password: '', auth: 'needed', me: OWNER, players: [], feedback: null, feedbackSeen: {}, proposals: null, proposalsSeen: {}, ...loadDeck(state.deck) })
}

/** Wechselt den aktiven Stapel und laedt dessen gespeicherte Daten. */
export function switchDeck(deck: string) {
  if (!DECK_LIST.some((d) => d.id === deck) || deck === state.deck) return
  save('deck', deck)
  state = { ...state, deck, ...loadDeck(deck) }
  listeners.forEach((fn) => fn())
  refresh()
}

let flushing = false
let again = false

/** Sendet die noch nicht uebertragenen Karten und Tageswerte eines Stapels. */
async function flushDeck(deck: string) {
  const { cards, days } = readDeck(deck, 'dirty', EMPTY_DIRTY)
  if (cards.length === 0 && days.length === 0) return

  const progress = readDeck(deck, 'progress', {})
  const dayLog = readDeck(deck, 'days', {})
  const sentCards = cards.map((key) => progress[key]).filter(Boolean)
  const sentDays = days.map((date) => ({ date, ...dayLog[date] }))
  await api('progress', { method: 'POST', body: { deck, cards: sentCards, days: sentDays } })

  // Nur abhaken, was seit dem Absenden nicht erneut geaendert wurde.
  const nowDirty = readDeck(deck, 'dirty', EMPTY_DIRTY)
  const nowProgress = readDeck(deck, 'progress', {})
  const nowDays = readDeck(deck, 'days', {})
  writeDeck(deck, 'dirty', {
    cards: nowDirty.cards.filter((key) => {
      const sent = sentCards.find((c) => cardKey(c.id, c.dir) === key)
      return !sent || nowProgress[key]?.ts !== sent.ts
    }),
    days: nowDirty.days.filter((date) => {
      const sent = sentDays.find((d) => d.date === date)
      return !sent || nowDays[date]?.reviews !== sent.reviews
    }),
  })
  save(deckKey(deck, 'lastSync'), Date.now())
  if (deck === state.deck) setSync({ status: 'idle', message: '', lastSync: Date.now() })
}

/**
 * Uebertraegt Ausstehendes an den Server - zuerst den aktiven Stapel, dann die
 * uebrigen (dort kann etwas liegen, wenn offline gewechselt wurde).
 */
export async function flushAll() {
  if (flushing) {
    again = true
    return
  }
  flushing = true
  try {
    // Nur die Stapel dieser App: Reste eines frueheren Stapels im Speicher bleiben liegen.
    const order = [state.deck, ...DECK_LIST.map((d) => d.id).filter((d) => d !== state.deck)]
    for (const deck of order) await flushDeck(deck)
  } catch (err) {
    handleError(err)
  } finally {
    flushing = false
    if (again) {
      again = false
      flushAll()
    }
  }
}

/**
 * Verbucht eine Antwort: Lernstand fortschreiben, Tageswerte erhoehen,
 * lokal speichern und Uebertragung anstossen.
 */
export function recordAnswer(
  { item, quality, verdict, mode, word }: { item: Pick<Card, 'id' | 'dir' | 'type'>; quality: number; verdict: Answer['verdict']; mode: Mode; word: string },
): ProgressEntry {
  const date = today()
  const key = cardKey(item.id, item.dir)
  const previous = state.progress[key] ?? null
  const entry = applyAnswer(previous, {
    id: item.id,
    dir: item.dir,
    quality,
    verdict,
    mode,
    word,
    today: date,
    now: new Date().toISOString(),
  })
  const day = state.days[date] ?? { reviews: 0, correct: 0, newCards: 0 }
  const nextDay = {
    reviews: day.reviews + 1,
    correct: day.correct + (quality >= 3 ? 1 : 0),
    newCards: day.newCards + (previous || item.type !== 'vocab' ? 0 : 1),
  }
  set({
    progress: { ...state.progress, [key]: entry },
    days: { ...state.days, [date]: nextDay },
    dirty: {
      cards: state.dirty.cards.includes(key) ? state.dirty.cards : [...state.dirty.cards, key],
      days: state.dirty.days.includes(date) ? state.dirty.days : [...state.dirty.days, date],
    },
  })
  flushAll()
  return entry
}

export const updateSettings = (patch: Partial<Settings>) => set({ settings: { ...state.settings, ...patch } })

export const saveTip = (id: string, tip: string) => set({ tips: { ...state.tips, [id]: tip } })

/** Laedt den Stand des Meeting-Spiels; ohne Netz bleibt der zuletzt bekannte stehen. */
export async function loadGame() {
  const deck = state.deck
  try {
    const game = await api<GameView>('game')
    if (deck === state.deck) set({ game })
    return true
  } catch {
    return false
  }
}

/** Laedt alle Meldungen; ohne Netz bleibt der zuletzt bekannte Stand. */
export async function loadFeedback() {
  try {
    const { items } = await api<{ items: FeedbackItem[] }>('feedback')
    set({ feedback: items })
    return true
  } catch {
    return false
  }
}

/** Meldung senden, "Ich auch", loeschen, erledigt, antworten. Der Server antwortet mit der neuen Liste. */
export async function feedbackAction(body: FeedbackMove) {
  try {
    const { items } = await api<{ items: FeedbackItem[] }>('feedback', { method: 'POST', body })
    set({ feedback: items })
    return items
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) loadFeedback()
    throw err
  }
}

/**
 * Die Meldungen standen auf dem Bildschirm: Hinweise auf der Startseite
 * verschwinden. Gemerkt wird die juengste Zeit aus den Meldungen selbst (nicht
 * die Uhr des Geraets), damit eine falsch gehende Uhr keine Antwort verschluckt.
 */
export function markFeedbackSeen(items = state.feedback ?? []) {
  const name = state.me.name || ''
  const latest = Math.max(0, ...items.flatMap((f) => [Date.parse(f.at) || 0, Date.parse(f.changedAt) || 0]))
  const before = Date.parse(state.feedbackSeen?.[name] ?? '') || 0
  if (latest <= before) return
  set({ feedbackSeen: { ...state.feedbackSeen, [name]: new Date(latest).toISOString() } })
}

/**
 * Was es seit dem letzten Blick in den Feedback-Abschnitt Neues gibt: fuer den
 * Besitzer neue Meldungen der anderen, fuer alle Aenderungen des Besitzers an
 * ihren eigenen Meldungen (Status, Antwort). Der Stand gilt je Geraet.
 */
export function feedbackNews(s: Pick<AppState, 'me' | 'feedback' | 'feedbackSeen'> = state) {
  const items = s.feedback ?? []
  const seenAt = Date.parse(s.feedbackSeen?.[s.me.name || ''] ?? '') || 0
  const after = (time: string) => (Date.parse(time) || 0) > seenAt
  return {
    reports: s.me.owner ? items.filter((f) => !f.mine && after(f.at)).length : 0,
    answers: s.me.owner ? 0 : items.filter((f) => f.mine && f.changedAt && after(f.changedAt)).length,
  }
}

/** Laedt die Wortvorschlaege; ohne Netz bleibt der zuletzt bekannte Stand. */
export async function loadProposals() {
  try {
    const { items } = await api<ProposalsResponse>('proposals')
    set({ proposals: items })
    return true
  } catch {
    return false
  }
}

/**
 * Vorschlagen, zurueckziehen, annehmen, ablehnen. Kommt ein neues Wort ins
 * Woerterbuch, wird die Wortliste neu geladen.
 */
export async function proposalAction(body: ProposalMove) {
  try {
    const { items, wordId } = await api<ProposalsResponse>('proposals', { method: 'POST', body })
    set({ proposals: items })
    if (wordId) await refresh()
    return { items, wordId }
  } catch (err) {
    if (err instanceof ApiError && (err.status === 404 || err.status === 409)) loadProposals()
    throw err
  }
}

const proposalTimes = (p: Proposal) => [Date.parse(p.at) || 0, Date.parse(p.decidedAt) || 0]

/** Die Vorschlaege standen frisch geladen auf dem Bildschirm (wie markFeedbackSeen). */
export function markProposalsSeen(items = state.proposals ?? []) {
  const name = state.me.name || ''
  const latest = Math.max(0, ...items.flatMap(proposalTimes))
  const before = Date.parse(state.proposalsSeen?.[name] ?? '') || 0
  if (latest <= before) return
  set({ proposalsSeen: { ...state.proposalsSeen, [name]: new Date(latest).toISOString() } })
}

/**
 * Neues seit dem letzten Blick: fuer den Besitzer neue Vorschlaege, fuer alle
 * anderen Entscheidungen ueber ihre eigenen Vorschlaege.
 */
export function proposalNews(s: Pick<AppState, 'me' | 'proposals' | 'proposalsSeen'> = state) {
  const items = s.proposals ?? []
  const seenAt = Date.parse(s.proposalsSeen?.[s.me.name || ''] ?? '') || 0
  const after = (time: string) => (Date.parse(time) || 0) > seenAt
  return {
    open: s.me.owner ? items.filter((p) => p.status === 'offen' && !p.mine && after(p.at)).length : 0,
    decided: s.me.owner ? 0 : items.filter((p) => p.mine && p.status !== 'offen' && after(p.decidedAt)).length,
  }
}

/**
 * Zug im Meeting-Spiel (ziehen, Wort festlegen, abhaken, tippen; als Besitzer
 * auch Wortpool und Meeting-Termin setzen). Der Server antwortet mit dem neuen Stand. Bei
 * einem Fehler wird der Stand neu geladen - meist hat ein Kollege gerade
 * etwas geaendert (z. B. selbst gezogen).
 */
export async function gameAction(body: GameMove) {
  try {
    const game = await api<GameView>('game', { method: 'POST', body })
    set({ game })
    return game
  } catch (err) {
    if (err instanceof ApiError && err.status === 409) loadGame()
    throw err
  }
}

export function clearLocalCache() {
  set({ data: EMPTY_DATA, progress: {}, days: {}, dirty: EMPTY_DIRTY, tips: {} })
  return refresh()
}

const STALE_MS = 5 * 60 * 1000

// Wieder online: Ausstehendes uebertragen. App kommt in den Vordergrund:
// neue Vokabeln vom Server holen, wenn der letzte Abruf etwas her ist.
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => flushAll())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushAll()
    else if (state.auth === 'ok' && Date.now() - (state.data.fetchedAt ?? 0) > STALE_MS) refresh()
    // Der Spielstand aendert sich oefter als die Wortliste: bei jeder Rueckkehr neu holen.
    else if (state.auth === 'ok') loadGame()
  })
}
