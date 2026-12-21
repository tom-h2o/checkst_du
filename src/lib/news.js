// "Was ist neu": kurze Hinweise auf Aenderungen, die man in der App bemerkt.
// Neue Eintraege kommen oben dazu - hoechstens ein paar im Monat, in
// einfacher Sprache, ohne kleine Fehlerbehebungen. Die `id` muss eindeutig
// sein und darf sich nicht mehr aendern (danach richtet sich "gelesen").
export const NEWS = [
  {
    id: '2026-12-21-aufloesung',
    date: '2026-12-21',
    title: 'Auflösung, Nachrichten, verdecktes Wort',
    items: [
      'Ist eine Runde vorbei, deckt ihr im Meeting-Spiel ein Wort nach dem anderen auf – mit Punkten und Siegerpodest.',
      'Neu für alle: Push-Nachrichten zum Spiel. Du erfährst, wenn das erste Wort untergebracht ist und wenn die Runde aufgelöst ist. Einschalten unter Einstellungen → Benachrichtigungen.',
      'Dein geheimes Wort ist jetzt verdeckt. Halte es gedrückt, um es zu lesen – so liest im Meeting niemand mit.',
      'Die App startet zuverlässiger, wenn alle sie gleichzeitig öffnen.',
    ],
  },
  {
    id: '2026-12-18-aussprache',
    date: '2026-12-18',
    title: 'Neue Stimme, auch bei stummem iPhone',
    items: [
      'Die Aussprache kommt jetzt als Audio-Datei mit einer natürlicheren Google-Stimme – und ist auch zu hören, wenn das iPhone stumm geschaltet ist.',
      'Die App lädt die Aussprache aller Wörter einmal herunter. Danach klappt es auch ohne Internet.',
      'Neue Beispielsätze von Claude bekommen beim ersten Antippen ihre Aufnahme.',
      'Der Test-Schalter „Auch bei stummem iPhone“ ist weg – er wird nicht mehr gebraucht.',
    ],
  },
  {
    id: '2026-12-18-karte',
    date: '2026-12-18',
    title: 'Karten drehen sich um, klarere Bewertung',
    items: [
      'Nach der Antwort hebt sich die Karte kurz an und dreht sich um wie eine echte Karteikarte.',
      'Die nächste Karte kommt wie von einem Stapel nach.',
      'Ist auf dem Handy „Bewegung reduzieren“ an, wird statt zu drehen sanft überblendet.',
      '„Schwer“, „Gut“ und „Leicht“ machen jetzt schon beim ersten Mal einen Unterschied: Mit „Leicht“ kommt ein Wort erst in 4 Tagen wieder. Was die Tage bedeuten, steht direkt über den Knöpfen.',
    ],
  },
  {
    id: '2026-12-18-vorschlaege',
    date: '2026-12-18',
    title: 'Wörter vorschlagen',
    items: [
      'Ein Wort fehlt? Im Tab „Wörter“ kannst du es vorschlagen – findet die Suche nichts, geht es mit einem Tipp.',
      'Nur Wort und Bedeutung sind Pflicht. „Mit Claude ausfüllen“ ergänzt Beispielsatz, Erklärung und Thema; kennt Claude ein Wort nicht, sagt Claude das.',
      'Alle sehen die offenen Vorschläge. Wird deiner angenommen, kommt er als neue Karte für alle – ob angenommen oder nicht, siehst du auf der Startseite.',
    ],
  },
  {
    id: '2026-12-18-woerter',
    date: '2026-12-18',
    title: 'Wörterbuch',
    items: [
      'Neuer Tab „Wörter“: alle Wörter zum Nachschlagen, mit Suche, Themen und deinem Lernstand.',
      'Antippen zeigt die ganze Karte mit Beispielsatz, Vorlesen und ähnlichen Wörtern.',
      'Im Browser auf dem Handy erklärt die App einmal, wie du sie auf den Homescreen legst. Die Anleitung steht auch in den Einstellungen.',
    ],
  },
  {
    id: '2026-12-18-feedback',
    date: '2026-12-18',
    title: 'Feedback',
    items: [
      'In den Einstellungen gibt es jetzt „Feedback“: Verbesserungsvorschläge und Fehler direkt in der App melden.',
      'Alle sehen alle Meldungen. Mit „Ich auch“ zeigst du, dass dich etwas auch betrifft.',
      'Bekommt deine Meldung eine Antwort oder wird sie abgehakt, steht ein Hinweis auf der Startseite.',
    ],
  },
  {
    id: '2026-12-18-design',
    date: '2026-12-18',
    title: 'Aufgeräumter Start, Milchglas',
    items: [
      'Auf der Startseite steht Lernen jetzt ganz oben, das Meeting-Spiel und das Zufallswort darunter.',
      'Die Leiste unten schwebt jetzt als Milchglas über dem Inhalt.',
      'Leere Diagramme in der Statistik sagen jetzt, was dort erscheinen wird.',
      'Der Vorlese-Knopf ist größer und leichter zu treffen.',
    ],
  },
  {
    id: '2026-12-18',
    date: '2026-12-18',
    title: 'Mischen, Problemwörter, fairer Festlegen',
    items: [
      'Neue Wörter kommen jetzt gemischt und über die Themen verteilt – nicht mehr der Reihe nach.',
      'In der Statistik kannst du deine Problemwörter gezielt üben.',
      'Meeting-Spiel: Ein Tipp auf ein Wort legt es fest (mit einer Rückfrage) – kein „ausgewählt, aber nicht festgelegt“ mehr.',
      'Wer schon gezogen hat, kann sich noch festlegen, auch wenn jemand anderes sein Wort schon untergebracht hat. Nur neu ziehen geht dann nicht mehr.',
    ],
  },
]

const KEY = 'checkstdu.newsSeen'

function read() {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

/**
 * Wer die App schon benutzt hat (beim Start angemeldet), bekommt Neues einmal
 * gezeigt; wer sie zum ersten Mal oeffnet, nicht - fuer ihn ist nichts neu.
 */
const knownUser = (() => {
  try {
    return Boolean(JSON.parse(localStorage.getItem('checkstdu.password') || '""'))
  } catch {
    return false
  }
})()

/** Eintraege, die noch nicht gesehen wurden (neueste zuerst). */
export function unseenNews() {
  const seen = read()
  if (seen == null) {
    if (!knownUser) markNewsSeen()
    return knownUser ? NEWS : []
  }
  const i = NEWS.findIndex((n) => n.id === seen)
  return i === -1 ? NEWS : NEWS.slice(0, i)
}

export function markNewsSeen() {
  try {
    if (NEWS[0]) localStorage.setItem(KEY, NEWS[0].id)
  } catch {
    // Speicher gesperrt - dann erscheint der Hinweis eben noch einmal.
  }
}
