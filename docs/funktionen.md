# Funktionen

[Zurück zur Übersicht](../README.md)

Deutsche Jugendsprache der letzten Jahre zum Verstehen. Statt einer Übersetzung lernst du die Bedeutung:

| Richtung | Neue Karte | Danach |
| --- | --- | --- |
| **Wort → Bedeutung** | Multiple Choice aus vier Erklärungen | Bedeutung in eigenen Worten tippen; Claude wertet richtig, teilweise oder falsch |
| **Bedeutung → Wort** | Multiple Choice aus vier Wörtern | Wort eintippen; die App prüft selbst, auch offline |

Beim Eintippen des Worts wechselt die Karte zwischen der Bedeutung und einem **Lückensatz**: der Beispielsatz mit Lücke, darunter die Fassung in Standarddeutsch.

In den Einstellungen lässt sich die **Abfrageart** auf „Karte umdrehen“ stellen: Du drehst die Karte um und bewertest dich selbst; das zählt für Lernstand und Fälligkeiten.

Unter **Einstellungen → Filter** lässt sich eingrenzen, was abgefragt wird: alle Wörter, nur die Auswahl zum Jugendwort des Jahres oder nur die Gewinner; dazu einzelne Themen und das Ausblenden derber, abwertender und sexueller Wörter. Der Filter gilt für Lernen und Zufallswort, die Statistik zeigt immer den ganzen Stapel. Das Meeting-Spiel hat einen eigenen, gemeinsamen Wortpool (siehe [Mit Kollegen spielen](meeting-spiel.md)). Welche Wörter Gewinner sind, steht in `src/lib/decks.js` (das Sheet kennt nur das Jahr der Auswahl).

Die **Meeting-Challenge** auf der Startseite ist ein Spiel für das wöchentliche Team-Meeting: Jede Woche zieht jede:r drei Wörter, sucht sich eins aus (einmal neu ziehen ist erlaubt) und bringt es im Meeting unauffällig unter; die anderen tippen, welches Wort es war. Auf Wunsch schlägt Claude einen passenden Satz vor. Derbe, abwertende und sexuelle Wörter werden nie gezogen, schon untergebrachte seltener. Der Lernstand bleibt unberührt. Die Regeln stehen unter [Mit Kollegen spielen](meeting-spiel.md).

Dazu kommt ein **Zufallsmodus** („Zufälliges Wort zeigen“ auf der Startseite): ein zufälliges Wort zum Stöbern, Antippen deckt Bedeutung, Erklärung und Beispielsatz auf. Jedes Wort erscheint einmal pro Durchgang, der Lernstand bleibt unberührt.

Der Tab **Wörter** ist ein Wörterbuch zum Nachschlagen: alle Wörter alphabetisch, mit Suche in Wort, Bedeutung und Erklärung (ohne Groß-/Kleinschreibung und Akzente), Filtern nach Thema und eigenem Stand (neu, lernend, gefestigt). Antippen zeigt die ganze Karte samt ähnlichen Wörtern und dem Lernstand je Richtung. Hier stehen immer alle Wörter, auch die im Lernfilter ausgeblendeten; derbe, abwertende und sexuelle sind markiert (`src/screens/Words.jsx`, `src/lib/dictionary.js`).

Fehlt ein Wort, schlägt man es dort vor (**Wort vorschlagen**; findet die Suche nichts, bietet die App das gesuchte Wort direkt an). Pflicht sind nur Wort und Bedeutung, dazu optional Beispielsatz, Thema, Erklärung, Standarddeutsch und Hinweis. **Mit Claude ausfüllen** füllt leere Felder; kennt Claude das Wort nicht sicher, bleibt die Bedeutung leer, statt dass Claude etwas erfindet. Solche Vorschläge sind als „mit Claude ergänzt“ markiert. Steht das Wort schon im Wörterbuch oder ist es schon vorgeschlagen, warnt das Formular (sperrt aber nicht). Alle sehen die offenen Vorschläge; wer vorgeschlagen hat, kann zurückziehen. Der Besitzer bekommt einen Hinweis auf der Startseite und eine Push-Nachricht, prüft und bearbeitet alle Felder und nimmt an oder lehnt mit Begründung ab. Angenommene Wörter landen mit der nächsten freien ID im Blatt „Jugendwoerter“ und kommen als neue Karte für alle; ins Meeting-Spiel nur, wenn sie zum Wortpool passen. Wer vorgeschlagen hat, sieht die Entscheidung samt Begründung und bekommt einen Hinweis auf der Startseite. Der Besitzer fügt eigene Wörter mit demselben Formular direkt hinzu. Die Zeilen bleiben im Blatt „Vorschlaege“ stehen, auch zurückgezogene (`src/components/Proposals.jsx`, `api/_lib/proposals.js`).

Wer die App auf dem Handy im Browser öffnet, sieht auf der Startseite **einmal** den Hinweis, sie auf den Homescreen zu legen; „×“ blendet ihn auf diesem Gerät dauerhaft aus. Die Anleitung steht danach weiter unter **Einstellungen → App auf den Homescreen**, solange die App nicht installiert ist. Auf dem iPhone ist es eine Anleitung über „Teilen“, auf Android startet „App installieren“ den Dialog des Systems (Chrome); ohne diesen Dialog zeigt die App den Weg über das Menü (`src/lib/install.js`).

Unter **Einstellungen → Feedback** melden alle Nutzer Verbesserungsvorschläge und Fehler (höchstens 2000 Zeichen). Alle sehen alle Meldungen und können „Ich auch“ antippen; Gerät und Browser sieht nur der Besitzer. Der Besitzer hakt Meldungen ab, antwortet darauf und bekommt bei neuen Meldungen eine Push-Nachricht, wenn die Erinnerung eingeschaltet ist. Löschen darf die meldende Person und der Besitzer; im Blatt „Feedback“ steht die Zeile dann mit Status `gelöscht`. Auf der Startseite weist ein Hinweis auf Neues hin: beim Besitzer auf neue Meldungen, bei allen anderen auf Antworten oder Statusänderungen an ihren eigenen Meldungen. Was schon gesehen wurde, merkt sich jedes Gerät selbst.

Ohne Netz oder ohne Claude lässt sich eine frei formulierte Erklärung nicht beurteilen. Dann zeigt die App die Lösung („Vergleiche selbst“) und du bewertest dich mit Nochmal, Schwer, Gut oder Leicht.

Außerdem: **SM-2** mit Abständen wie in Anki (fällige Karten zuerst, Tageslimit für neue Karten; die Knöpfe unterscheiden sich schon ab der ersten Antwort: Schwer/Gut/Leicht geben beim ersten Mal 1/1/4 Tage, beim zweiten 3/6/10, danach bisheriger Abstand × 1,2 / × Leichtigkeit / × Leichtigkeit × 1,3; neue Wörter kommen gemischt statt in der Reihenfolge des Sheets, über die Themen verteilt, je Person und Tag fest, die Gegenrichtung schon erkannter Wörter zuerst), **Statistik** mit Serie, Trefferquote, Aktivität, Ausblick, Themen und Problemwörtern (drei oder mehr Fehler, bis zu drei richtigen Antworten in Folge; „Problemwörter üben“ fragt genau diese Karten ab, auch wenn sie noch nicht fällig sind), **Eselsbrücken** von Claude, **Vorlesen** mit einer Google-Stimme als Audio-Datei (auch bei stummem iPhone, offline zwischengespeichert; ohne Einrichtung die Sprachausgabe des Geräts), **offline nutzbar**, **Erinnerung** per Push und Dark Mode.
