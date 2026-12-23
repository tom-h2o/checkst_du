// Der Stapel der App. Die Lernlogik ist allgemein gehalten: Jede Karte hat ein
// "term" (das Jugendwort) und ein "meaning" (die Bedeutung); ueber diese
// Beschreibung steuert der Stapel Abfrage, Pruefung und Darstellung.
// dirs[0] fragt term -> meaning ab (erkennen), dirs[1] meaning -> term (selbst bilden).

import type { Deck } from './types.js'

export const DECKS: Record<string, Deck> = {
  jw: {
    id: 'jw',
    name: 'Jugendwörter',
    storage: 'jw.',
    dirs: ['W-B', 'B-W'],
    dirLabel: { 'W-B': 'Wort → Bedeutung', 'B-W': 'Bedeutung → Wort' },
    termLang: 'de',
    meaningLang: 'de',
    placeholder: { term: 'Das Jugendwort …', meaning: 'Was bedeutet das?' },
    answerLabel: { term: 'Das gesuchte Jugendwort', meaning: 'Bedeutung in eigenen Worten' },
    claudeGrades: { term: false, meaning: true },
    selfGradeOffline: true,
    // Antworten aus demselben Thema liegen nah beieinander; echte Synonyme
    // schliesst das Feld `similar` aus.
    distractors: 'sameTopic',
    // Beim Eintippen des Worts abwechselnd die Bedeutung oder einen Lueckensatz zeigen.
    cloze: true,
    autoSpeak: false,
    topicStats: true,
    // Zufallsmodus zum Stoebern, ohne Einfluss auf den Lernstand.
    randomMode: true,
    // Filter nach Auswahl, Thema und derben Woertern in den Einstellungen.
    filters: true,
    // Meeting-Challenge: drei Woerter ziehen, eins im Meeting unterbringen.
    meetingMode: true,
    // Gewinner der Wahl zum Jugendwort des Jahres (Langenscheidt). Das Woerterbuch
    // kennt nur das Jahr der Auswahl, nicht den Platz.
    winners: {
      YOLO: 2012, 'fly sein': 2016, 'I bims': 2017, 'Ehrenmann / Ehrenfrau': 2018, lost: 2020, cringe: 2021,
      smash: 2022, goofy: 2023, Aura: 2024, 'das crazy': 2025, Ragebait: 2026,
    },
    voice: 'de',
    sample: 'Na, alles fit? Dann lass uns ein paar Wörter wiederholen.',
    empty: 'Das Wörterbuch ist leer. Füge unter „Wörter“ welche hinzu, dann erscheinen sie hier.',
  },
}

export const DECK_LIST = Object.values(DECKS)
export const PRIMARY_DECK = 'jw'
export const deckOf = (id: string) => DECKS[id] ?? DECKS[PRIMARY_DECK]
