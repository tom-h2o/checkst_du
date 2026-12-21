# Checkst du?

Karteikarten-App mit Spaced Repetition für deutsche Jugendwörter: Bedeutung, Erklärung, Herkunft und Beispielsätze. Dazu ein Meeting-Spiel für Kollegen: Wer bringt sein Jugendwort unauffällig im Meeting unter, und wer erkennt es?

Progressive Web App für das iPhone (React, Vite, Tailwind, Framer Motion), gehostet auf Vercel. Die Wörter und der Lernstand stehen in einem Google Sheet.

## Was die App kann

Deutsche Jugendsprache der letzten Jahre zum Verstehen. Statt einer Übersetzung lernst du die Bedeutung:

| Richtung | Neue Karte | Danach |
| --- | --- | --- |
| **Wort → Bedeutung** | Multiple Choice aus vier Erklärungen | Bedeutung in eigenen Worten tippen; Claude wertet richtig, teilweise oder falsch |
| **Bedeutung → Wort** | Multiple Choice aus vier Wörtern | Wort eintippen; die App prüft selbst, auch offline |

Beim Eintippen des Worts wechselt die Karte zwischen der Bedeutung und einem **Lückensatz**: der Beispielsatz mit Lücke, darunter die Fassung in Standarddeutsch.

In den Einstellungen lässt sich die **Abfrageart** auf „Karte umdrehen“ stellen: Du drehst die Karte um und bewertest dich selbst; das zählt für Lernstand und Fälligkeiten.

Unter **Einstellungen → Filter** lässt sich eingrenzen, was abgefragt wird: alle Wörter, nur die Auswahl zum Jugendwort des Jahres oder nur die Gewinner; dazu einzelne Themen und das Ausblenden derber, abwertender und sexueller Wörter. Der Filter gilt für Lernen und Zufallswort, die Statistik zeigt immer den ganzen Stapel. Das Meeting-Spiel hat einen eigenen, gemeinsamen Wortpool (siehe [Mit Kollegen spielen](#mit-kollegen-spielen)). Welche Wörter Gewinner sind, steht in `src/lib/decks.js` (das Sheet kennt nur das Jahr der Auswahl).

Die **Meeting-Challenge** auf der Startseite ist ein Spiel für das wöchentliche Team-Meeting: Jede Woche zieht jede:r drei Wörter, sucht sich eins aus (einmal neu ziehen ist erlaubt) und bringt es im Meeting unauffällig unter; die anderen tippen, welches Wort es war. Auf Wunsch schlägt Claude einen passenden Satz vor. Derbe, abwertende und sexuelle Wörter werden nie gezogen, schon untergebrachte seltener. Der Lernstand bleibt unberührt. Die Regeln stehen unter [Mit Kollegen spielen](#mit-kollegen-spielen).

Dazu kommt ein **Zufallsmodus** („Zufälliges Wort zeigen“ auf der Startseite): ein zufälliges Wort zum Stöbern, Antippen deckt Bedeutung, Erklärung und Beispielsatz auf. Jedes Wort erscheint einmal pro Durchgang, der Lernstand bleibt unberührt.

Der Tab **Wörter** ist ein Wörterbuch zum Nachschlagen: alle Wörter alphabetisch, mit Suche in Wort, Bedeutung und Erklärung (ohne Groß-/Kleinschreibung und Akzente), Filtern nach Thema und eigenem Stand (neu, lernend, gefestigt). Antippen zeigt die ganze Karte samt ähnlichen Wörtern und dem Lernstand je Richtung. Hier stehen immer alle Wörter, auch die im Lernfilter ausgeblendeten; derbe, abwertende und sexuelle sind markiert (`src/screens/Words.jsx`, `src/lib/dictionary.js`).

Fehlt ein Wort, schlägt man es dort vor (**Wort vorschlagen**; findet die Suche nichts, bietet die App das gesuchte Wort direkt an). Pflicht sind nur Wort und Bedeutung, dazu optional Beispielsatz, Thema, Erklärung, Standarddeutsch und Hinweis. **Mit Claude ausfüllen** füllt leere Felder; kennt Claude das Wort nicht sicher, bleibt die Bedeutung leer, statt dass Claude etwas erfindet. Solche Vorschläge sind als „mit Claude ergänzt“ markiert. Steht das Wort schon im Wörterbuch oder ist es schon vorgeschlagen, warnt das Formular (sperrt aber nicht). Alle sehen die offenen Vorschläge; wer vorgeschlagen hat, kann zurückziehen. Der Besitzer bekommt einen Hinweis auf der Startseite und eine Push-Nachricht, prüft und bearbeitet alle Felder und nimmt an oder lehnt mit Begründung ab. Angenommene Wörter landen mit der nächsten freien ID im Blatt „Jugendwoerter“ und kommen als neue Karte für alle; ins Meeting-Spiel nur, wenn sie zum Wortpool passen. Wer vorgeschlagen hat, sieht die Entscheidung samt Begründung und bekommt einen Hinweis auf der Startseite. Der Besitzer fügt eigene Wörter mit demselben Formular direkt hinzu. Die Zeilen bleiben im Blatt „Vorschlaege“ stehen, auch zurückgezogene (`src/components/Proposals.jsx`, `api/_lib/proposals.js`).

Wer die App auf dem Handy im Browser öffnet, sieht auf der Startseite **einmal** den Hinweis, sie auf den Homescreen zu legen; „×“ blendet ihn auf diesem Gerät dauerhaft aus. Die Anleitung steht danach weiter unter **Einstellungen → App auf den Homescreen**, solange die App nicht installiert ist. Auf dem iPhone ist es eine Anleitung über „Teilen“, auf Android startet „App installieren“ den Dialog des Systems (Chrome); ohne diesen Dialog zeigt die App den Weg über das Menü (`src/lib/install.js`).

Unter **Einstellungen → Feedback** melden alle Nutzer Verbesserungsvorschläge und Fehler (höchstens 2000 Zeichen). Alle sehen alle Meldungen und können „Ich auch“ antippen; Gerät und Browser sieht nur der Besitzer. Der Besitzer hakt Meldungen ab, antwortet darauf und bekommt bei neuen Meldungen eine Push-Nachricht, wenn die Erinnerung eingeschaltet ist. Löschen darf die meldende Person und der Besitzer; im Blatt „Feedback“ steht die Zeile dann mit Status `gelöscht`. Auf der Startseite weist ein Hinweis auf Neues hin: beim Besitzer auf neue Meldungen, bei allen anderen auf Antworten oder Statusänderungen an ihren eigenen Meldungen. Was schon gesehen wurde, merkt sich jedes Gerät selbst.

Ohne Netz oder ohne Claude lässt sich eine frei formulierte Erklärung nicht beurteilen. Dann zeigt die App die Lösung („Vergleiche selbst“) und du bewertest dich mit Nochmal, Schwer, Gut oder Leicht.

Außerdem: **SM-2** mit Abständen wie in Anki (fällige Karten zuerst, Tageslimit für neue Karten; die Knöpfe unterscheiden sich schon ab der ersten Antwort: Schwer/Gut/Leicht geben beim ersten Mal 1/1/4 Tage, beim zweiten 3/6/10, danach bisheriger Abstand × 1,2 / × Leichtigkeit / × Leichtigkeit × 1,3; neue Wörter kommen gemischt statt in der Reihenfolge des Sheets, über die Themen verteilt, je Person und Tag fest, die Gegenrichtung schon erkannter Wörter zuerst), **Statistik** mit Serie, Trefferquote, Aktivität, Ausblick, Themen und Problemwörtern (drei oder mehr Fehler, bis zu drei richtigen Antworten in Folge; „Problemwörter üben“ fragt genau diese Karten ab, auch wenn sie noch nicht fällig sind), **Eselsbrücken** von Claude, **Vorlesen** mit einer Google-Stimme als Audio-Datei (auch bei stummem iPhone, offline zwischengespeichert; ohne Einrichtung die Sprachausgabe des Geräts), **offline nutzbar**, **Erinnerung** per Push und Dark Mode.

## Einrichtung

Einmalig, etwa 20 Minuten. Du brauchst ein Google-Konto, ein Vercel-Konto und einen Anthropic-API-Key.

### 1. Google-Service-Account und Sheet

1. In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt anlegen.
2. Unter **APIs & Dienste → Bibliothek** die **Google Sheets API** aktivieren.
3. Unter **IAM & Verwaltung → Dienstkonten** ein Dienstkonto erstellen. Rollen braucht es keine.
4. Im Dienstkonto unter **Schlüssel → Schlüssel hinzufügen → JSON** eine Schlüsseldatei herunterladen.
5. In Google Drive ein leeres Google Sheet anlegen, **Freigeben** wählen und die E-Mail-Adresse des Dienstkontos (`…@….iam.gserviceaccount.com`) als **Mitbearbeiter** eintragen.

Beim ersten Öffnen legt die App die Blätter an und füllt „Jugendwoerter“ mit einer Startliste von rund 155 Wörtern (siehe [Das Sheet](#das-sheet)).

### 2. Auf Vercel deployen

1. Auf [vercel.com/new](https://vercel.com/new) dieses Repository importieren. Vercel erkennt Vite von selbst.
2. Unter **Environment Variables** eintragen:

   | Variable | Wert |
   | --- | --- |
   | `APP_PASSWORD` | frei gewähltes, langes Passwort – damit meldest du dich als Besitzer an |
   | `GOOGLE_SHEET_ID` | der Teil der Sheet-URL zwischen `/d/` und `/edit` |
   | `GOOGLE_SERVICE_ACCOUNT_JSON` | der gesamte Inhalt der Schlüsseldatei aus Schritt 1 |
   | `ANTHROPIC_API_KEY` | API-Key aus der [Claude Console](https://platform.claude.com/) |

3. Deployen. Vercel veröffentlicht den Branch `main`.

Claude läuft standardmäßig mit `claude-sonnet-5-5`; mit `ANTHROPIC_MODEL=claude-opus-5-5` wird es gründlicher, aber langsamer und teurer, mit `claude-haiku-5-5` noch schneller und günstiger. Ist `ANTHROPIC_MODEL` in Vercel gesetzt, gilt dieser Wert. Ohne `ANTHROPIC_API_KEY` funktioniert die App weiter, frei formulierte Erklärungen bewertest du dann selbst.

### 3. Auf dem iPhone installieren

Die Vercel-Adresse in Safari öffnen, **Teilen → Zum Home-Bildschirm**. Danach die App vom Home-Bildschirm starten und anmelden.

### 4. Push-Nachrichten (optional)

Push funktioniert auf dem iPhone nur in der installierten App (ab iOS 16.4).

1. Schlüsselpaar erzeugen:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. In Vercel ergänzen und neu deployen:

   | Variable | Wert |
   | --- | --- |
   | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | das Schlüsselpaar |
   | `VAPID_SUBJECT` | `mailto:` plus deine E-Mail-Adresse |
   | `CRON_SECRET` | langes, zufälliges Geheimnis (nur für den Ersatzweg unten) |

3. In der App unter **Einstellungen → Benachrichtigungen** einschalten:
   - **Meeting-Spiel** (alle, je Gerät): wenn das erste Wort untergebracht ist und wenn die Runde aufgelöst ist. Die Nachrichten nennen nie ein Wort (`api/_lib/announce.js`).
   - **Tägliche Lern-Erinnerung** (nur der Besitzer): zur gewählten Stunde, höchstens einmal am Tag, und nur wenn etwas fällig ist oder neue Wörter warten.

Den Takt gibt [Vercel Schedules](https://vercel.com/docs/schedules) vor: Der Zeitplan `takt` in `vercel.json` ruft alle 15 Minuten die nicht öffentliche Funktion `api/tick.js` auf (Hobby: Start bis zu 15 Minuten versetzt, rund 3 000 von 5 000 Läufen im Monat). Läuft der Countdown einer Runde ab, meldet die App das schon vorher, sobald jemand sie offen hat.

**Ersatzweg:** Vercel Schedules ist noch eine Beta. `.github/workflows/erinnerung.yml` stößt dieselbe Arbeit über `/api/cron` an; GitHub startet den Workflow aber oft nur wenige Male am Tag. Dafür in Vercel `CRON_SECRET` setzen (siehe Tabelle) und im GitHub-Repository unter **Settings → Secrets and variables → Actions** anlegen: Variable `APP_URL` (die Vercel-Adresse ohne Schrägstrich am Ende) und Secret `CRON_SECRET` (derselbe Wert wie in Vercel).

### 5. Aussprache mit Google-Stimme (optional)

Ohne diesen Schritt liest die App mit der Stimme des Geräts vor – die bleibt bei stummem iPhone still. Mit ihm kommt die Aussprache als MP3 von Google Cloud Text-to-Speech (Stimme `de-DE-Chirp3-HD-Kore`, änderbar mit `TTS_VOICE`) und klingt auch bei stummem iPhone.

1. **Google Cloud:** Im Projekt des Service-Accounts aus Schritt 1 die [Cloud Text-to-Speech API](https://console.cloud.google.com/apis/library/texttospeech.googleapis.com) aktivieren. Google verlangt dafür ein Rechnungskonto (Kreditkarte). Bis 1 Mio. Zeichen im Monat ist Chirp 3 HD kostenlos ([Preise](https://cloud.google.com/text-to-speech/pricing)); alle Wörter samt Beispielsätzen sind rund 7 000 Zeichen und werden nur einmal erzeugt. Zur Sicherheit unter **Abrechnung → Budgets und Benachrichtigungen** ein Budget von 1 € mit Warnung anlegen.
2. **Vercel:** Im Projekt unter **Storage → Create → Blob** einen Speicher mit Zugriff **Public** anlegen und mit dem Projekt verbinden. Vercel setzt dabei `BLOB_READ_WRITE_TOKEN` (oder bei neueren Speichern `BLOB_STORE_ID`). Danach neu deployen.

Die Dateien entstehen von selbst: für alle Wörter, die noch keine haben, sobald der Besitzer die App öffnet (je Mal bis 25 Sekunden) und stündlich über `/api/cron`, falls Schritt 4 eingerichtet ist; sofort nach einem angenommenen Wortvorschlag und sonst beim ersten Antippen (z. B. neue Beispielsätze von Claude). Jede Datei liegt danach dauerhaft in Vercel Blob; welche es gibt, steht in einer Index-Datei (`aussprache/index.json`), damit die App ohne teure Listen-Abfragen auskommt (Hobby: 2 000 „Advanced Operations“ im Monat). Ob alles klappt, zeigt die Antwort von `/api/tts` (beim Besitzer unter `sync`) bzw. `/api/cron` unter `audio`, z. B. `created`, `remaining`, `error`. Die App lädt alle einmal herunter und hat sie dann auch offline. Klappt etwas nicht, nimmt sie die Stimme des Geräts.

## Mit Kollegen spielen

„Checkst du?“ kann mehrere Nutzer haben. Jeder meldet sich mit einem eigenen Zugangscode an, lernt mit eigenem Lernstand und spielt in einer gemeinsamen Rangliste.

**Kollegen einladen:** In der App unter **Einstellungen → Mitspieler** (nur für den Besitzer):

- **Hinzufügen:** Name eingeben – die App erzeugt einen zufälligen, gut lesbaren Code wie `fuchs-melone-427` und trägt beides ins Blatt „Nutzer“ ein.
- **Einladen:** teilt (oder kopiert) eine Nachricht mit Einladungslink und Code. Der Link (`https://checkstdu.040labs.de/?code=…`, änderbar mit der Vercel-Variable `VITE_APP_URL`) meldet direkt an; der Code steht dabei, weil sich auf dem iPhone die App auf dem Home-Bildschirm die Anmeldung aus Safari nicht immer merkt.
- **Neuer Code:** Der alte Code (und Link) gilt sofort nicht mehr, z. B. wenn jemand seinen Code weitergegeben hat.
- **Entfernen:** Die Person kann sich nicht mehr anmelden; Lernstand und Punkte bleiben im Sheet.

Nach zehn falschen Codes innerhalb von zehn Minuten muss man eine Minute warten. Du selbst meldest dich mit dem `APP_PASSWORD` aus Vercel an. Im Blatt „Nutzer“ steht deine Zeile mit `APP-PASSWORT` (auch `APP_PASSWORD` wird erkannt) und dem Namen „Ich“ – **trag dort zuerst deinen Namen ein**, bevor ihr spielt; Punkte hängen am Namen. Von Hand eingetragene Codes funktionieren weiterhin (mindestens sechs Zeichen, eindeutig). Namen nachträglich zu ändern trennt die Person von ihrem Lernstand und ihren Punkten.

- Lernstand und Verlauf aller stehen in den gemeinsamen Blättern „Lernstand“ und „Verlauf“; die Spalte `Nutzer` nennt, wem eine Zeile gehört. Wortliste, Runden, Challenges und Tipps sind ohnehin gemeinsam.
- Die Codes stehen lesbar im Sheet, und du siehst dort den Lernstand aller – und die geheimen Wörter der laufenden Runde. Nimm zufällige Codes, keine Reihe wie `team1`, `team2`: Wer einen fremden Code errät, sieht das Wort dieser Person. Die Lern-Erinnerung gibt es nur für dich, Spiel-Nachrichten für alle.

**Das Meeting-Spiel** läuft in Wochenrunden:

1. **Eine Runde je Woche**, von Freitag 16 Uhr bis zum nächsten Freitag 16 Uhr. Dazwischen liegt das Meeting (Standard: Freitag, 9 Uhr).
2. Wer mitspielt, zieht drei Wörter. **Neu ziehen geht genau einmal**, die ersten drei sind dann weg. Die Auswahl bleibt reserviert, auch wenn man die App schließt. Ein Tipp auf ein Wort fragt einmal nach und legt es fest; festlegen kann man bis zum Schluss der Runde.
3. **Ein Wort je Runde, und festgelegt ist festgelegt.** Jedes Wort gibt es in einer Runde nur einmal: Was jemand hat oder gerade zur Auswahl hat, wird nicht noch einmal gezogen.
4. Nach dem Meeting hakt man selbst ab. **„Untergebracht“ geht erst ab Meeting-Beginn**, ist Ehrensache und bringt **3 Punkte**.
5. **Das erste „Untergebracht“ sperrt Ziehen und Neuziehen** und startet **90 Minuten Countdown**. Wer schon gezogen hat, darf sich bis zum Schluss noch auf eins seiner drei Wörter festlegen; wer noch nicht gezogen hat, spielt in dieser Runde nicht mit. Die App sagt in der Auswahl und in der Übersicht, warum und wie lange noch.
6. Getippt wird, sobald jemand ein Wort festgelegt hat; der Tipp lässt sich bis zum Schluss der Runde ändern. **Jeder richtige Tipp bringt 1 Punkt.** Tippen darf auch, wer selbst kein Wort hat. Zur Auswahl stehen die Wörter des gemeinsamen Wortpools.
7. **Schluss** ist nach dem Countdown, spätestens am Freitag um 16 Uhr – oder sofort, sobald alle Mitspieler (alle mit Wort, mindestens zwei) abgehakt und aufeinander getippt haben und niemand mehr eine offene Auswahl hat; vor dem Tipp, der die Runde schließt, warnt die App. Wer dann nicht abgehakt hat, hat „nicht geschafft“. Erst jetzt erscheinen Wörter, Treffer, Fehltipps und Punkte unter „Aufgelöst“ und in der Rangliste.

Die neueste **Auflösung** zeigt die App beim Öffnen des Spiels einmal je Gerät als kleine Show: Karte für Karte aufdecken, am Ende das Siegerpodest (`src/components/Reveal.jsx`). Das eigene geheime Wort steht auf der Startseite und in der Übersicht **verdeckt**; gedrückt halten zeigt es (`src/components/SecretWord.jsx`).

Auf der Startseite führt **„Zum Spiel“** immer in die Meeting-Übersicht – in jeder Phase der Runde. Gezogen, abgehakt und getippt wird erst dort; ob etwas ansteht, zeigen der Hinweistext und die Hervorhebung des Knopfs (`teaserState` in `src/lib/meeting.js`).

Startseite und Meeting-Übersicht zeigen den Stand der Runde als kleine Hinweise („Noch 42 Min. bis zur Auflösung“, „Ein Tipp fehlt noch“). Die Startseite fasst die Mitspieler zusammen („3 mit Wort · 1 abgehakt“), die Übersicht nennt sie einzeln („Olli hat ein Wort“, „Olli hat abgehakt“). Die offene Meeting-Übersicht holt den Stand alle 20 Sekunden neu. Unter den Tipps steht die zuletzt aufgelöste Runde, darunter die Rangliste; frühere Runden lassen sich aufklappen.

Beim ersten Öffnen des Spiels zeigt die App eine animierte Kurzanleitung in sechs Schritten (Wort ziehen, im Meeting sagen, abhaken, Tipps, Countdown, Auflösung; `src/screens/MeetingGuide.jsx`). Sie lässt sich überspringen und jederzeit über „So geht’s“ wieder aufrufen. Alle Regeln stehen in der App außerdem auf einer eigenen Seite in einfachen Worten: **Spielregeln** in der Meeting-Übersicht bzw. „So wird gespielt“ auf der Startseite (`src/screens/MeetingRules.jsx`); die Zahlen (`RULES`) in `src/lib/meeting.js`, die Punktwerte (`POINTS`) in `api/_lib/game.js`, die Wochenrechnung in `api/_lib/rounds.js` (Zeitzone Europe/Berlin). Gezogen wird auf dem Server, damit die Regeln für alle gelten.

**Spiel verwalten (nur Besitzer):** Alles, was du als Besitzer am Spiel einstellst und steuerst, steht an einer Stelle: in der Meeting-Übersicht über das **Zahnrad oben rechts** (oder „Spiel verwalten“ auf der Startseite). Dort siehst du den Stand der Runde (Phase, Meeting, wer ein Wort hat) und findest Proberunde, Runde schließen, Runde neu starten sowie Wortpool und Termin. Jede Aktion bestätigt die App kurz. Mitspieler verwaltest du weiter unter **Einstellungen → Mitspieler**.

**Wortpool und Termin (nur Besitzer):** Unter **Spiel verwalten** (oder **Einstellungen → Meeting-Spiel · Wortpool und Termin**) legst du fest, aus welchen Wörtern gezogen wird (alle, Auswahl zum Jugendwort des Jahres oder nur Gewinner, dazu Themen) und wann das Meeting ist (Wochentag und Uhrzeit). Beides gilt für alle Mitspieler und steht im Blatt „Einstellungen“ unter `meeting_filter` und `meeting_termin`. Derbe, abwertende und sexuelle Wörter werden nie gezogen; schon untergebrachte (im ganzen Team) seltener.

**Proberunde und vorzeitiger Schluss (nur Besitzer):** unter **Spiel verwalten**.

- **Proberunde starten:** zum Vorführen und Ausprobieren, jederzeit. Sie läuft wie eine echte Runde, aber „Untergebracht“ geht sofort, es gibt keinen Countdown und keine Punkte. Sie endet, wenn du sie beendest, wenn alle Mitspieler abgehakt und getippt haben, spätestens nach zwei Stunden. Solange sie läuft, sehen alle die Proberunde; die Wochenrunde ruht und geht danach unverändert weiter (ihr Countdown läuft allerdings weiter – starte während des echten Countdowns keine Proberunde).
- **Runde jetzt schließen:** löst die laufende Wochenrunde sofort auf, z. B. wenn das Meeting ausfällt oder früh endet. Wer nicht abgehakt hat, hat „nicht geschafft“. Die nächste Runde beginnt wie immer am Freitag um 16 Uhr.
- **Runde neu starten:** öffnet die Runde dieser Woche wieder und beginnt sie von vorn – auch nach „Runde jetzt schließen“. Alle Challenges und Tipps dieser Runde werden verworfen: Sie bleiben im Sheet stehen, in der Spalte `Runde` als „… neu gestartet“ markiert, und zählen nicht. Danach können alle neu ziehen, auch wer heute schon zurückgegeben hat.

Beides steht im Blatt „Einstellungen“ (`proberunde`, `runden_geschlossen`); Proberunden tragen in den Blättern die Runden-ID `probe-…`.

Die **Rangliste** zeigt die Punkte des laufenden Monats und insgesamt; eine Runde zählt für den Monat, in dem sie schließt. Die Zeilen in den Blättern „Challenges“ und „Tipps“ schreibt die App; eine Zeile zu löschen macht den Zug ungeschehen (so lässt sich z. B. ein versehentliches „Untergebracht“ zurücknehmen: Status wieder auf `offen`, Spalte `Erledigt` leeren).

## Das Sheet

| Blatt | Spalten | Gepflegt von |
| --- | --- | --- |
| **Jugendwoerter** | ID, Wort, Bedeutung, Erklaerung, Beispielsatz, Beispielsatz_Standarddeutsch, Thema, Jahr, Hinweis, Aehnlich | Startliste, danach du |
| **Nutzer** | Name, Zugangscode | du |
| **Lernstand** | Karten_ID, Richtung, Intervall, Easiness_Faktor, Wiederholungen, Naechste_Faelligkeit, Letzte_Antwort, Fehlerzaehler, Modus, Abfragen_gesamt, Richtig_gesamt, Aktualisiert, Wort, Nutzer | App, für alle Nutzer |
| **Verlauf** | Datum, Abfragen, Richtig, Neue_Karten, Nutzer | App, für alle Nutzer |
| **Runden** | Runde, Beginn, Meeting, Ende, Status, Erstes_Untergebracht, Geschlossen, Mitspieler | App (nur zum Nachlesen) |
| **Challenges** | ID, Runde, Nutzer, Wort_ID, Wort, Status, Gestartet, Erledigt, Optionen, Neu_gezogen, Festgelegt, Neu_gezogen_um | App |
| **Tipps** | Challenge_ID, Runde, Nutzer, Wort_ID, Wort, Zeit | App |
| **Feedback** | ID, Zeit, Nutzer, Art, Text, Geraet, App_Stand, Status, Antwort, Antwort_Zeit, Ich_auch, Geaendert | App |
| **Vorschlaege** | ID, Zeit, Nutzer, Wort, Bedeutung, Erklaerung, Beispielsatz, Beispielsatz_Standarddeutsch, Thema, Hinweis, Mit_Claude, Status, Begruendung, Entschieden, Wort_ID | App |
| **Einstellungen** | Schluessel, Wert | App (Erinnerung, Push-Abos, Wortpool, Meeting-Termin) |

- `Bedeutung` ist die kurze Fassung für Multiple Choice und sollte je Wort eindeutig sein; `Erklaerung` steht auf der Rückseite der Karte.
- Die falschen Antworten bei Multiple Choice stammen bevorzugt aus demselben `Thema`. `Aehnlich` nennt Wörter mit fast gleicher Bedeutung, getrennt mit Semikolon (z. B. `Bro / Brudi; Bratan`); sie werden füreinander nicht als falsche Antwort angeboten.
- `Richtung` im Lernstand ist `W-B` (Wort → Bedeutung) oder `B-W`.
- `Gestartet` ist der Zeitpunkt des Ziehens, `Festgelegt` der des Festlegens, `Neu_gezogen_um` der des Neuziehens. Die beiden letzten Spalten gibt es seit Dezember 2026; in älteren Zeilen steht in `Gestartet` der Zeitpunkt des Festlegens.
- `Runde` ist der Kalendertag, an dem die Runde spätestens endet (ein Freitag, z. B. `2026-12-04`). `Status` in „Challenges“ ist `gezogen` (Auswahl, noch kein Wort), `offen`, `gesagt`, `nicht geschafft` oder `abgebrochen`. `Optionen` sind die gezogenen Wort-IDs. Zeitstempel des Spiels stehen in Ortszeit (`2026-11-27T09:04:39+01:00`).
- Den Stand einer Runde rechnet die App bei jedem Abruf aus „Challenges“ und „Tipps“; das Blatt „Runden“ fasst ihn nur zusammen und wird nach jedem Zug nachgeführt.
- **Ältere Sheets** bringt die App beim ersten Aufruf selbst auf diesen Stand: Blätter je Person („Lernstand Anna“, „Verlauf Anna“) wandern in die gemeinsamen Blätter und werden entfernt, „Challenges“ und „Tipps“ aus der Zeit vor den Wochenrunden werden geleert (die Rangliste beginnt neu), und das leere Startblatt („Sheet1“) verschwindet.
- `Jahr` ist nur bei Wörtern aus der Auswahl zum „Jugendwort des Jahres“ gefüllt, `Hinweis` kennzeichnet z. B. „derb“, „abwertend“ oder „veraltet“.
- Die Startliste enthält auch derbe und abwertende Wörter, sachlich erklärt und gekennzeichnet. Jugendsprache ändert sich schnell: Stand der Liste ist November 2026.
- Die Spalten werden nach **Position** gelesen, nicht nach Überschrift.

## Umzug aus Repaso

Die App lief anfangs als zweite Variante im Repository `tom-h2o/repaso`. Sheet, Blattaufbau und Lernstand sind unverändert. Was im Gerät gespeichert ist (Anmeldung, Einstellungen, ausstehende Antworten), übernimmt die App beim ersten Start von der alten Version, solange die Adresse gleich bleibt.

## Lokal entwickeln

```bash
npm install
```

```bash
npm run dev
```

Ohne Zugangsdaten startet der Dev-Server mit einem Test-Sheet im Arbeitsspeicher (Startliste, kein Passwort, Claude aus). Mit Mitspielern zum Ausprobieren:

```bash
APP_PASSWORD=geheim MOCK_USERS="Tom:APP-PASSWORT,Anna:anna-code-1" npm run dev
```

Für das echte Sheet `.env.example` nach `.env.local` kopieren und ausfüllen. Die Funktionen unter `api/` laufen im Dev-Server mit, `vercel dev` ist nicht nötig.

```bash
npm test
```

## Aufbau

```
api/                 Vercel-Functions
  data.js            GET   alles für den App-Start mit einer Leseanfrage (Google erlaubt 60 je Minute für alle)
  progress.js        POST  Lernstand und Tageswerte speichern
  claude.js          POST  Erklärung bewerten, Beispielsatz, Eselsbrücke, Satz fürs Meeting,
                           Wortvorschlag ausfüllen
  proposals.js       GET/POST Wortvorschläge (vorschlagen, zurückziehen, annehmen, ablehnen)
  feedback.js        GET/POST Feedback (melden, Ich auch, löschen, erledigt, antworten)
  game.js            GET/POST Meeting-Spiel (Wochenrunde, Ziehen, Abhaken, Tipps, Rangliste)
  push.js                  Push-Abos der Geräte, Schalter für Spiel-Nachrichten und Lern-Erinnerung
  tick.js, cron.js         regelmäßige Arbeit: Erinnerung, Auflösung melden, fehlende Aussprache-Dateien
  tts.js             GET/POST Aussprache als MP3 (Google Text-to-Speech, gespeichert in Vercel Blob)
  _lib/                    Sheets-Zugriff, Sheet-Aufbau, Nutzer, Spiellogik, Wochenrechnung,
                           Test-Sheet, Startliste Jugendwörter
src/
  lib/               Stapel, SM-2, Kartenauswahl, Antwortprüfung, Filter, Statistik, Sync
  screens/           Start, Sitzung, Meeting, Zufallswort, Statistik, Einstellungen, Anmeldung
scripts/             Erzeugung der App-Icons (icon.svg)
tests/               Unit-Tests (Vitest)
```
