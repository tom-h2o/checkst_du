# Checkst du?

[![Tests](https://github.com/tom-h2o/checkst_du/actions/workflows/tests.yml/badge.svg)](https://github.com/tom-h2o/checkst_du/actions/workflows/tests.yml)

Karteikarten-App für deutsche Jugendwörter mit einem Meeting-Spiel für Kollegen: Wer bringt sein Jugendwort unauffällig im Meeting unter, und wer erkennt es?

| Start | Lernen | Meeting-Spiel | Auflösung |
| --- | --- | --- | --- |
| ![Startseite mit fälligen Karten und dem Meeting-Spiel](docs/bilder/start.png) | ![Karte mit vier Bedeutungen zur Auswahl](docs/bilder/lernen.png) | ![Meeting-Übersicht mit verdecktem geheimem Wort](docs/bilder/spiel.png) | ![Siegerpodest am Ende der Auflösung](docs/bilder/aufloesung.png) |

## Was sie kann

- **Lernen mit Abständen:** SM-2 wie in Anki, in beide Richtungen (Wort → Bedeutung und Bedeutung → Wort), mit Lückensätzen, Statistik und Problemwörtern.
- **Freie Antworten:** Erklärungen in eigenen Worten bewertet Claude. Ohne Netz bewertet man sich selbst.
- **Meeting-Spiel:** Wochenrunden mit geheimem Wort, Tipps, Countdown, Auflösung als Show und Rangliste.
- **Wörterbuch:** Suche, Filter und Wortvorschläge der Mitspieler.
- **Wie eine richtige App:** installierbar, offline nutzbar, Push-Nachrichten, Aussprache als Audio, Dark Mode.

Alle Einzelheiten stehen unter [Funktionen](docs/funktionen.md) und [Mit Kollegen spielen](docs/meeting-spiel.md).

## Technik

| Bereich | Eingesetzt |
| --- | --- |
| Oberfläche | React, Vite, Tailwind CSS, Framer Motion, PWA mit Workbox |
| Server | Vercel Functions, Vercel Schedules, Vercel Blob |
| Daten | Neon Postgres |
| Dienste | Claude API, Google Text-to-Speech, Web Push |
| Tests | Vitest, Playwright, GitHub Actions |

Einige Lösungen, die man in der App nicht sieht:

- **Lernen ohne Netz:** Antworten werden auf dem Gerät gespeichert und später mit dem Stand anderer Geräte zusammengeführt (`src/lib/store.js`).
- **Schneller Start:** Der App-Start holt alle Inhalte mit einer einzigen Datenbank-Abfrage (`api/data.js`).
- **Keine doppelten Wörter:** Spielzüge laufen in Transaktionen nacheinander, auch wenn alle gleichzeitig tippen (`api/_lib/store.js`).
- **Faire Regeln:** Gezogen, gezählt und aufgelöst wird auf dem Server. Fremde Wörter schickt er erst, wenn die Runde vorbei ist (`api/_lib/game.js`).

## Einrichten

Die Anleitung für Vercel, Datenbank, Push und Aussprache steht unter [Einrichtung](docs/einrichtung.md), der Aufbau der Tabellen unter [Die Datenbank](docs/datenbank.md).

## Lokal entwickeln

```bash
npm install
```

```bash
npm run dev
```

Ohne Zugangsdaten startet der Dev-Server mit einem Postgres im Arbeitsspeicher (PGlite; Startliste, kein Passwort, Claude aus). Mit Mitspielern zum Ausprobieren:

```bash
APP_PASSWORD=geheim MOCK_USERS="Tom:APP-PASSWORT,Anna:anna-code-1" npm run dev
```

Für die echte Datenbank `.env.example` nach `.env.local` kopieren und ausfüllen. Die Funktionen unter `api/` laufen im Dev-Server mit, `vercel dev` ist nicht nötig.

## Tests

Unit-Tests für Spielregeln, Lernlogik und Server:

```bash
npm test
```

Durchlauf im Browser mit Anmelden, Lernen, Suchen und einer ganzen Spielrunde:

```bash
npm run test:e2e
```

Beim ersten Mal braucht Playwright dafür einen Browser:

```bash
npx playwright install chromium
```

Beides läuft auch auf GitHub bei jedem Pull Request (`.github/workflows/tests.yml`). Die Browser-Tests benutzen immer die Test-Datenbank im Speicher, auch wenn `.env.local` ausgefüllt ist.

Die Bilder oben erzeugt die App selbst:

```bash
npm run bilder
```

## Aufbau

```
api/                 Vercel-Functions
  data.js            GET   alles für den App-Start mit einer Abfrage
  progress.js        POST  Lernstand und Tageswerte speichern
  claude.js          POST  Erklärung bewerten, Beispielsatz, Eselsbrücke, Satz fürs Meeting,
                           Wortvorschlag ausfüllen
  proposals.js       GET/POST Wortvorschläge (vorschlagen, zurückziehen, annehmen, ablehnen)
  feedback.js        GET/POST Feedback (melden, Ich auch, löschen, erledigt, antworten)
  game.js            GET/POST Meeting-Spiel (Wochenrunde, Ziehen, Abhaken, Tipps, Rangliste)
  push.js                  Push-Abos der Geräte, Schalter für Spiel-Nachrichten und Lern-Erinnerung
  tick.js, cron.js         regelmäßige Arbeit: Erinnerung, Auflösung melden, fehlende Aussprache-Dateien
  tts.js             GET/POST Aussprache als MP3 (Google Text-to-Speech, gespeichert in Vercel Blob)
  _lib/                    Datenbank, Tabellen, Nutzer, Spiellogik, Wochenrechnung,
                           Umzug aus dem Sheet, Startliste Jugendwörter
src/
  lib/               Stapel, SM-2, Kartenauswahl, Antwortprüfung, Filter, Statistik, Sync
  screens/           Start, Sitzung, Meeting, Zufallswort, Statistik, Einstellungen, Anmeldung
docs/                Anleitungen und Bilder
scripts/             Erzeugung der App-Icons (icon.svg) und der Bilder für die README
tests/               Unit-Tests (Vitest), in e2e/ die Browser-Tests (Playwright)
```
