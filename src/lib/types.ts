// Gemeinsame Typen von App und Server: Was /api liefert, hat genau diese Form.
// Nur Typen, kein Code - beim Bauen bleibt davon nichts uebrig.

// --- Woerter und Lernstand ---

/** Ein Wort im Woerterbuch, wie es in der Tabelle "words" steht. */
export interface WordRow {
  id: string
  term: string
  meaning: string
  note: string
  ex: string
  exGloss: string
  topic: string
  year: string
  flag: string
  similar: string[]
}

/** Ein Wort in der App. Woerter aus sehr alten App-Versionen haben zwei Felder mehr. */
export interface Word extends WordRow {
  hint?: string
  pos?: string
}

/** Abfragerichtung, z. B. "W-B" (Wort -> Bedeutung). */
export type Direction = string
export type Directions = [recognize: Direction, produce: Direction]

export type Verdict = 'correct' | 'almost' | 'wrong'
export type Mode = 'MC' | 'Tippen' | 'Umdrehen'
export type Side = 'term' | 'meaning'

/** Lernstand einer Karte (Wort + Richtung). */
export interface ProgressEntry {
  id: string
  dir: Direction
  interval: number
  ef: number
  reps: number
  due: string
  last: string
  errors: number
  /** Abfrageart ("MC", "Tippen"); aeltere Eintraege koennen leer sein. */
  mode: string
  total: number
  correct: number
  ts: string
  word: string
}
export type Progress = Record<string, ProgressEntry>

export interface DayCounts {
  reviews: number
  correct: number
  newCards: number
}
export interface DayEntry extends DayCounts {
  date: string
}
/** Tageswerte nach Datum; vom Server kommen sie samt `date`. */
export type DayLog = Record<string, DayCounts>

export type Selection = 'all' | 'year' | 'winner'

export interface Deck {
  id: string
  name: string
  storage: string
  dirs: Directions
  dirLabel: Record<Direction, string>
  termLang: string
  meaningLang: string
  placeholder: Record<Side, string>
  answerLabel: Record<Side, string>
  claudeGrades: Record<Side, boolean>
  selfGradeOffline: boolean
  distractors: 'samePos' | 'sameTopic'
  cloze: boolean
  autoSpeak: boolean
  topicStats: boolean
  randomMode: boolean
  filters: boolean
  meetingMode: boolean
  winners?: Record<string, number>
  voice: 'de'
  sample: string
  empty: string
}

/** Was eine Lernsitzung (oder ein Modus) beim Start mitbekommt. */
export interface StartOptions {
  kind: 'vocab' | 'problems' | 'random' | 'meeting'
  extraNew?: boolean
  view?: MeetingView
  /** Neuer Wert startet die Sitzung von vorn. */
  run?: number
}
/** Ansichten, mit denen sich das Meeting-Spiel oeffnen laesst. */
export type MeetingView = 'hub' | 'guide' | 'rules' | 'admin'

export type TabName = 'home' | 'words' | 'stats' | 'settings'
/** Ziel innerhalb eines Tabs, zu dem gleich gesprungen wird. */
export type TabTarget = 'feedback' | 'proposals'

// --- Nutzer ---

export interface SessionUser {
  name: string
  owner: boolean
}
export interface User extends SessionUser {
  code: string
}
export interface NewCode {
  name: string
  code: string
}
export interface UsersResponse {
  users: User[]
  changed?: NewCode | null
}

// --- Meeting-Spiel ---

export interface MeetingTime {
  weekday: number
  hour: number
  minute: number
}
export interface MeetingFilter {
  selection: Selection
  topics: string[]
}
export interface Points {
  placed: number
  spotted: number
}
export interface Rules {
  redraws: number
  tipMinutes: number
  weekEnd: { weekday: number; hour: number }
  trialHours: number
}

export type Phase = 'pick' | 'countdown' | 'closed'
export type ChallengeStatus = 'gezogen' | 'offen' | 'gesagt' | 'nicht geschafft' | 'abgebrochen'

export interface BoardEntry {
  name: string
  month: number
  total: number
  placed: number
  spotted: number
}
export type BoardScope = 'month' | 'total'

export interface FeedTip {
  player: string
  word: string
  correct: boolean
}
export interface FeedEntry {
  player: string
  word: string
  said: boolean
  tips: FeedTip[]
}
/** Eine aufgeloeste Runde. */
export interface FeedRound {
  id: string
  trial: boolean
  date: string
  closedAt: string
  entries: FeedEntry[]
}

export interface GameTarget {
  id: string
  player: string
  since: string
  ticked: boolean
  myTip: { wordId: string; word: string } | null
  closing: boolean
}

export interface GameRound {
  id: string
  trial: boolean
  phase: Phase
  start: string
  end: string
  meetingAt: string
  tipUntil: string | null
  firstSaid: { name: string | null; at: string } | null
  chooseUntil: string | null
  canSay: boolean
  players: { name: string; ticked: boolean }[]
}

export type MyWordStatus = 'open' | 'said' | 'missed'

export interface MeetingHistoryEntry {
  id: string
  term: string
  date: string
  done: boolean
}

/** Alles, was eine Person vom Meeting-Spiel sehen darf (GET /api/game). */
export interface GameView {
  me: string
  players: string[]
  points: Points
  rules: Rules
  filter: MeetingFilter
  meeting: MeetingTime
  month: string
  round: GameRound
  draw: { options: string[]; redrawsLeft: number; locked: boolean } | null
  canDraw: boolean
  mine: { id: string; wordId: string; word: string; since: string; status: MyWordStatus } | null
  history: MeetingHistoryEntry[]
  targets: GameTarget[]
  board: BoardEntry[]
  feed: FeedRound[]
}

export type CloseReason = 'all_done' | 'countdown' | 'week_end' | 'owner' | 'trial_ended' | 'trial_timeout'

/** Ein Ereignis im Rundenprotokoll. */
export interface ProtocolEvent {
  at: string
  kind:
    | 'drawn' | 'redrawn' | 'chosen' | 'said' | 'missed' | 'missed_auto' | 'returned' | 'lapsed'
    | 'tip' | 'meeting' | 'first_said' | 'closed'
  player?: string | null
  voided?: boolean
  drawUnknown?: boolean
  timeUnknown?: boolean
  redraws?: number
  target?: string
  correct?: boolean
  countdown?: boolean
  reason?: CloseReason
}
export interface ProtocolRound {
  id: string
  trial: boolean
  start: string
  end: string
  phase: Phase
  restarted: boolean
  players: { name: string; status: string }[]
  events: ProtocolEvent[]
}

export type OwnerAction = 'trial_start' | 'trial_end' | 'close_round' | 'restart_round'
/** Zuege des Spiels (POST /api/game). */
export type GameMove =
  | { action: 'draw' | 'redraw' | 'pass' | OwnerAction }
  | { action: 'delete_round'; id: string }
  | { action: 'choose'; wordId: string }
  | { action: 'resolve'; said: boolean }
  | { action: 'tip'; challengeId: string; wordId: string }
  | { action: 'config'; filter?: MeetingFilter; meeting?: MeetingTime }

// --- Feedback und Wortvorschlaege ---

export type FeedbackKind = 'idea' | 'bug'
export type FeedbackStatus = 'offen' | 'erledigt' | 'gelöscht'

export interface FeedbackItem {
  id: string
  at: string
  user: string
  mine: boolean
  kind: FeedbackKind
  text: string
  /** Geraet und Version sieht nur der Besitzer. */
  device?: string
  version?: string
  status: FeedbackStatus
  reply: string
  replyAt: string
  votes: number
  voted: boolean
  changedAt: string
  canDelete: boolean
}
export type FeedbackMove =
  | { action: 'create'; kind: FeedbackKind; text: string; device: string; version: string }
  | { action: 'vote' | 'delete'; id: string }
  | { action: 'done'; id: string; done: boolean }
  | { action: 'reply'; id: string; text: string }

export type ProposalStatus = 'offen' | 'angenommen' | 'abgelehnt' | 'zurückgezogen'

/** Was sich beim Vorschlagen eines Worts ausfuellen laesst. */
export type ProposalFields = Pick<WordRow, 'term' | 'meaning' | 'note' | 'ex' | 'exGloss' | 'topic' | 'flag'>

export interface ProposalRow extends ProposalFields {
  id: string
  at: string
  user: string
  claude: boolean
  status: ProposalStatus
  reason: string
  decidedAt: string
  wordId: string
}
export interface Proposal extends ProposalRow {
  mine: boolean
}
export type ProposalMove =
  | ({ action: 'create'; claude: boolean } & ProposalFields)
  | ({ action: 'accept'; id: string; claude: boolean } & ProposalFields)
  | { action: 'withdraw'; id: string }
  | { action: 'reject'; id: string; reason: string }
export interface ProposalsResponse {
  items: Proposal[]
  wordId?: string | null
}

// --- Antworten der uebrigen Endpunkte ---

/** GET /api/data */
export interface DataResponse {
  vocab: Word[]
  progress: ProgressEntry[]
  days: DayEntry[]
  claude: boolean
  me: SessionUser
  players: string[]
  game: GameView
  feedback: FeedbackItem[]
  proposals: Proposal[]
}

export interface PushResult {
  sent: number
  failed?: number
  reason?: string
}
/** GET und POST /api/push */
export interface PushStatus {
  available: boolean
  publicKey: string | null
  game: boolean
  enabled?: boolean
  hour?: number
  tz?: string
  test?: PushResult
}

export interface AudioSync {
  created?: number
  failed?: number
  remaining?: number
  error?: string
}
/** GET /api/tts */
export interface AudioList {
  enabled: boolean
  audio: Record<string, string>
  sync?: AudioSync
}

/** Antworten von POST /api/claude je Aufgabe. */
export interface ClaudeResults {
  evaluate: { verdict: Verdict; feedback: string }
  sentence: { text: string; gloss: string }
  mnemonic: { tip: string }
  meeting: { sentence: string; situation: string }
  word: Omit<ProposalFields, 'term'> & { known: boolean }
}
export type ClaudeAction = keyof ClaudeResults
