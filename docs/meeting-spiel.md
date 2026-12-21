# Mit Kollegen spielen

[Zurück zur Übersicht](../README.md)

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
