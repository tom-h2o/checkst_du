# Die Datenbank

[Zurück zur Übersicht](../README.md)

Alle Daten liegen in einer Postgres-Datenbank bei Neon. Die Tabellen legt die App beim ersten Aufruf selbst an, fehlende Spalten ergänzt sie später ebenso (`api/_lib/tables.ts`, `api/_lib/setup.ts`).

| Tabelle | Inhalt | Eindeutig je |
| --- | --- | --- |
| `words` | Wörterbuch | `id` |
| `users` | Name, Zugangscode, wer der Besitzer ist | `name` und `code` |
| `progress` | Lernstand | Person, Wort und Richtung |
| `days` | Tageswerte für Serie und Statistik | Person und Tag |
| `settings` | Erinnerung, Push-Abos, Wortpool, Meeting-Termin | `key` |
| `challenges` | gezogene und festgelegte Wörter im Meeting-Spiel | `id` |
| `tips` | Tipps | Challenge und Person |
| `feedback` | Meldungen aller Nutzer | `id` |
| `proposals` | Wortvorschläge | `id` |

- `dir` im Lernstand ist `W-B` (Wort → Bedeutung) oder `B-W`.
- `round` ist der Kalendertag, an dem die Runde spätestens endet (ein Freitag, z. B. `2026-12-04`); Proberunden heißen `probe-…`. Den Stand einer Runde rechnet die App bei jedem Abruf aus `challenges` und `tips`.
- `voided` markiert Züge einer neu gestarteten Runde. Sie zählen nicht, stehen aber im Rundenprotokoll. Löscht der Besitzer eine Runde dort, verschwinden ihre Zeilen aus `challenges` und `tips` ganz.
- `similar` nennt Wörter mit fast gleicher Bedeutung. Sie werden füreinander nicht als falsche Antwort angeboten.
- `year` ist nur bei Wörtern aus der Auswahl zum „Jugendwort des Jahres“ gefüllt, `flag` kennzeichnet z. B. „derb“, „abwertend“ oder „veraltet“.
- Spielzüge laufen in Transaktionen nacheinander ab (`store.locked` in `api/_lib/store.ts`). So ziehen zwei Leute nie dasselbe Wort, auch wenn sie gleichzeitig tippen.

Von Hand ansehen und ändern lassen sich die Daten in der [Neon-Konsole](https://console.neon.tech/) unter **Tables**. Dort sind auch Zugangscodes und die geheimen Wörter der laufenden Runde lesbar.

## Vorschau-Versionen

Vorschau-Versionen auf Vercel arbeiten im eigenen Bereich `vorschau` derselben Datenbank und lassen die echten Daten in Ruhe. Beim ersten Aufruf füllen sie ihn mit einer Kopie des früheren Sheets (ohne Push-Abos) oder mit der Startliste.

## Umzug aus dem Google Sheet

Bis Dezember 2026 speicherte die App in einem Google Sheet. Den Umzug erledigt sie beim ersten Aufruf mit leerer Datenbank selbst:

1. Sind `GOOGLE_SHEET_ID` und `GOOGLE_SERVICE_ACCOUNT_JSON` gesetzt, liest sie alle Blätter und füllt damit die Tabellen – ganz oder gar nicht.
2. Ist das Sheet nicht lesbar, zeigt sie eine Fehlermeldung und versucht es beim nächsten Aufruf wieder. Sie beginnt nie von sich aus mit leeren Daten.
3. Das Sheet wird nur gelesen und bleibt als Sicherung stehen. Änderungen dort wirken danach nicht mehr auf die App.

Hat der Umzug geklappt, kann `GOOGLE_SHEET_ID` in Vercel gelöscht werden. `GOOGLE_SERVICE_ACCOUNT_JSON` braucht weiterhin die Aussprache.

## Umzug aus Repaso

Die App lief anfangs als zweite Variante im Repository `tom-h2o/repaso`. Was im Gerät gespeichert ist (Anmeldung, Einstellungen, ausstehende Antworten), übernimmt die App beim ersten Start von der alten Version, solange die Adresse gleich bleibt.
