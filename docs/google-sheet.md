# Das Google Sheet

[Zurück zur Übersicht](../README.md)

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
