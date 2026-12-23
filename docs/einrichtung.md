# Einrichtung

[Zurück zur Übersicht](../README.md)

Einmalig, etwa 10 Minuten. Du brauchst ein Vercel-Konto und einen Anthropic-API-Key.

## 1. Auf Vercel deployen

1. Auf [vercel.com/new](https://vercel.com/new) dieses Repository importieren. Vercel erkennt Vite von selbst.
2. Unter **Environment Variables** eintragen:

   | Variable | Wert |
   | --- | --- |
   | `APP_PASSWORD` | frei gewähltes, langes Passwort – damit meldest du dich als Besitzer an |
   | `OWNER_NAME` | dein Name im Spiel (gilt nur beim ersten Start) |
   | `ANTHROPIC_API_KEY` | API-Key aus der [Claude Console](https://platform.claude.com/) |

3. Deployen. Vercel veröffentlicht den Branch `main`.

Claude läuft standardmäßig mit `claude-sonnet-5-6`; mit `ANTHROPIC_MODEL=claude-opus-5-6` wird es gründlicher, aber langsamer und teurer, mit `claude-haiku-5-5` noch schneller und günstiger. Ist `ANTHROPIC_MODEL` in Vercel gesetzt, gilt dieser Wert. Ohne `ANTHROPIC_API_KEY` funktioniert die App weiter, frei formulierte Erklärungen bewertest du dann selbst.

## 2. Datenbank verbinden

1. In Vercel im Projekt unter **Storage → Create Database** die Datenbank **Neon** anlegen, Region Frankfurt, und mit dem Projekt verbinden. Vercel trägt `DATABASE_URL` selbst ein. Die Server-Funktionen laufen ebenfalls in Frankfurt (`regions` in `vercel.json`), damit Abfragen kurz bleiben; liegt die Datenbank woanders, dort anpassen.
2. Neu deployen und die App öffnen. Sie legt die Tabellen an und füllt das Wörterbuch mit einer Startliste von rund 155 Wörtern (siehe [Die Datenbank](datenbank.md)).

## 3. Auf dem iPhone installieren

Die Vercel-Adresse in Safari öffnen, **Teilen → Zum Home-Bildschirm**. Danach die App vom Home-Bildschirm starten und anmelden.

## 4. Push-Nachrichten (optional)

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
   - **Meeting-Spiel** (alle, je Gerät): wenn das erste Wort untergebracht ist und wenn die Runde aufgelöst ist. Die Nachrichten nennen nie ein Wort (`api/_lib/announce.ts`).
   - **Tägliche Lern-Erinnerung** (nur der Besitzer): zur gewählten Stunde, höchstens einmal am Tag, und nur wenn etwas fällig ist oder neue Wörter warten.

Den Takt gibt [Vercel Schedules](https://vercel.com/docs/schedules) vor: Der Zeitplan `takt` in `vercel.json` ruft alle 15 Minuten die nicht öffentliche Funktion `api/tick.ts` auf (Hobby: Start bis zu 15 Minuten versetzt, rund 3 000 von 5 000 Läufen im Monat). Läuft der Countdown einer Runde ab, meldet die App das schon vorher, sobald jemand sie offen hat.

**Ersatzweg:** Vercel Schedules ist noch eine Beta. `.github/workflows/erinnerung.yml` stößt dieselbe Arbeit über `/api/cron` an; GitHub startet den Workflow aber oft nur wenige Male am Tag. Dafür in Vercel `CRON_SECRET` setzen (siehe Tabelle) und im GitHub-Repository unter **Settings → Secrets and variables → Actions** anlegen: Variable `APP_URL` (die Vercel-Adresse ohne Schrägstrich am Ende) und Secret `CRON_SECRET` (derselbe Wert wie in Vercel).

## 5. Aussprache mit Google-Stimme (optional)

Ohne diesen Schritt liest die App mit der Stimme des Geräts vor – die bleibt bei stummem iPhone still. Mit ihm kommt die Aussprache als MP3 von Google Cloud Text-to-Speech (Stimme `de-DE-Chirp3-HD-Kore`, änderbar mit `TTS_VOICE`) und klingt auch bei stummem iPhone.

1. **Service-Account:** In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt und unter **IAM & Verwaltung → Dienstkonten** ein Dienstkonto anlegen (Rollen braucht es keine). Dort unter **Schlüssel → Schlüssel hinzufügen → JSON** die Schlüsseldatei herunterladen und ihren ganzen Inhalt in Vercel als `GOOGLE_SERVICE_ACCOUNT_JSON` eintragen.
2. **Google Cloud:** Im selben Projekt die [Cloud Text-to-Speech API](https://console.cloud.google.com/apis/library/texttospeech.googleapis.com) aktivieren. Google verlangt dafür ein Rechnungskonto (Kreditkarte). Bis 1 Mio. Zeichen im Monat ist Chirp 3 HD kostenlos ([Preise](https://cloud.google.com/text-to-speech/pricing)); alle Wörter samt Beispielsätzen sind rund 7 000 Zeichen und werden nur einmal erzeugt. Zur Sicherheit unter **Abrechnung → Budgets und Benachrichtigungen** ein Budget von 1 € mit Warnung anlegen.
3. **Vercel:** Im Projekt unter **Storage → Create → Blob** einen Speicher mit Zugriff **Public** anlegen und mit dem Projekt verbinden. Vercel setzt dabei `BLOB_READ_WRITE_TOKEN` (oder bei neueren Speichern `BLOB_STORE_ID`). Danach neu deployen.

Die Dateien entstehen von selbst: für alle Wörter, die noch keine haben, sobald der Besitzer die App öffnet (je Mal bis 25 Sekunden) und stündlich über `/api/cron`, falls Schritt 4 eingerichtet ist; sofort nach einem angenommenen Wortvorschlag und sonst beim ersten Antippen (z. B. neue Beispielsätze von Claude). Jede Datei liegt danach dauerhaft in Vercel Blob; welche es gibt, steht in einer Index-Datei (`aussprache/index.json`), damit die App ohne teure Listen-Abfragen auskommt (Hobby: 2 000 „Advanced Operations“ im Monat). Ob alles klappt, zeigt die Antwort von `/api/tts` (beim Besitzer unter `sync`) bzw. `/api/cron` unter `audio`, z. B. `created`, `remaining`, `error`. Die App lädt alle einmal herunter und hat sie dann auch offline. Klappt etwas nicht, nimmt sie die Stimme des Geräts.
