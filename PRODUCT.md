# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Kollegen des Besitzers** (Hauptnutzer): spielen neben der Arbeit das wöchentliche Meeting-Spiel. Sie öffnen die App kurz: Wort ziehen, vor oder im Meeting nachsehen, danach abhaken und tippen, später die Auflösung ansehen. Zugang nur mit persönlichem Code.
- **Der Besitzer**: spielt mit, verwaltet Mitspieler, Wortpool, Termin und Runden und zeigt mit der App, was er oder sie in der App-Entwicklung kann.

## Product Purpose

Ein Spiel fürs Team-Meeting: Jede Person bringt ein geheimes Jugendwort unauffällig unter, die anderen erraten es. Karteikarten und Wörterbuch helfen, die Wörter zu verstehen; sie unterstützen das Spiel.

Erfolg heißt (vom Besitzer bestätigt):

1. Die Kollegen staunen über die App und sprechen den Besitzer auf die Entwicklung an.
2. Jede Woche ziehen die meisten ein Wort und geben Tipps ab.

## Positioning

Das Spiel findet im echten Meeting statt, nicht auf dem Bildschirm. Die App verteilt geheime Wörter, hält die Regeln ein und löst am Ende für alle zugleich auf.

## Operating Context

- Wochenrunde von Freitag 16 Uhr bis Freitag 16 Uhr, Meeting standardmäßig Freitag 9 Uhr (einstellbar).
- Ablauf: drei Wörter ziehen, eins festlegen, im Meeting sagen, abhaken, tippen, Auflösung. Das erste „Untergebracht“ startet 90 Minuten Countdown.
- Während des Meetings kann jemand mit auf den Bildschirm schauen. Das geheime Wort bleibt deshalb verdeckt.
- Der Besitzer führt das Spiel mit einer Proberunde vor.

## Capabilities and Constraints

- React-Web-App, auf dem Home-Bildschirm installierbar, Lernen auch ohne Netz, helles und dunkles Farbschema, Push-Nachrichten.
- Das Spiel braucht eine Verbindung; der Server verteilt die Wörter und wacht über die Regeln.
- Derbe, abwertende und sexuelle Wörter werden im Spiel nie gezogen.
- Fremde geheime Wörter und Zwischenstände der Tipps dürfen vor der Auflösung nirgends erscheinen, auch nicht in Push-Nachrichten.
- Feste Begriffe: Runde, Proberunde, Wort ziehen, festlegen, „Untergebracht“, Tipp, Auflösung, Rangliste, Spielregeln.
- Offen: ob der Schwerpunkt der Gestaltung auf dem iPhone liegen soll. Der Besitzer hat das nicht als feste Vorgabe genannt.

## Brand Commitments

- **Verbindlich:** einfache, kurze Texte, die alle mit Du ansprechen. Deutsch.
- Name „Checkst du?“ und App-Icon bestehen, sind aber nicht als unveränderlich festgelegt. Vor einer Änderung nachfragen.

## Evidence on Hand

- Rund 155 Jugendwörter mit Bedeutung und Beispielsätzen (`api/_lib/jugendwoerter.ts`), darunter die Auswahl zum „Jugendwort des Jahres“.
- Bilder der App mit erfundenen Mitspielern: `docs/bilder/` (neu erzeugen mit `npm run bilder`).
- Spielregeln und Abläufe: `docs/meeting-spiel.md`, `docs/funktionen.md`.
- Es gibt keine Nutzungszahlen, Kundenstimmen oder Presse. Nicht erfinden.

## Product Principles

1. **Das Spiel zuerst.** Wer die App öffnet, sieht sofort, was in der Runde gerade zu tun ist.
2. **Mitmachen kostet Sekunden.** Ziehen, abhaken und tippen gehen ohne Erklärung und ohne Umwege.
3. **Geheim bleibt geheim.** Im Zweifel zeigt die App weniger.
4. **Staunen durch Sorgfalt.** Eindruck machen soll, wie gut alles funktioniert, besonders in der Auflösung.
5. **Verständlich für alle.** Kein Vorwissen über Jugendsprache oder Technik voraussetzen.

## Accessibility & Inclusion

Kein Standard vom Besitzer festgelegt. Im Code bereits angelegt: Textkontrast nach WCAG AA und Rücksicht auf „Bewegung reduzieren“. Beides nicht verschlechtern.
