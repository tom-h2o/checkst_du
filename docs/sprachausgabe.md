# Sprachausgabe (TTS): technische Spec

So erzeugt, speichert und spielt „Checkst du?“ die Aussprache ab. Die Spec ist so geschrieben, dass sich die Lösung auf ein anderes TTS-Modell oder in eine andere App übertragen lässt. Die Einrichtung (Konto, Schlüssel, Speicher) steht unter [Einrichtung, Schritt 5](einrichtung.md).

## Prinzip

**Einmal erzeugen, dauerhaft speichern, als Datei abspielen.** Das TTS-Modell läuft nur auf dem Server und nur einmal je Text. Die App spielt fertige MP3-Dateien über ein `<audio>`-Element ab. Klappt das nicht, liest die Stimme des Geräts vor.

```
Text → speechText() → Hash(Stimme + Text) → im Index? ── ja ──→ URL
                                               │ nein
                                               ▼
                               synthesize() → MP3 → Vercel Blob → Index → URL

App: URL → Cache Storage → blob:-URL → <audio>     Fehler → Web Speech API
```

Gründe dafür:

- Ein `<audio>`-Element klingt auch bei stummem iPhone, die Gerätestimme nicht.
- Jeder Text kostet nur einmal Geld und Wartezeit.
- Gespeicherte Dateien funktionieren offline und klingen überall gleich.

## Bausteine

| Datei | Aufgabe | Hängt am Modell? |
| --- | --- | --- |
| `api/_lib/tts.ts` | Erzeugen, Speichern, Index | nur `synthesize()`, `voice()`, `audioPath()` und das Dateiformat |
| `api/_lib/google.ts` | Zugriffstoken für Google | ja |
| `api/tts.ts` | Schnittstelle für die App | nein |
| `api/tick.ts`, `api/cron.ts` | fehlende Dateien stündlich ergänzen | nein |
| `src/lib/speechText.ts` | Text fürs Vorlesen aufbereiten (Server **und** App) | nein |
| `src/lib/audio.ts` | laden, zwischenspeichern, abspielen | nein |
| `src/lib/speech.ts` | `speak()` für die Oberfläche, Ersatz durch die Gerätestimme | nein |

## Die Modell-Schnittstelle

Alles, was das Modell können muss, steckt in einer Funktion:

```ts
type Synth = (text: string) => Promise<Buffer> // fertig aufbereiteter Text → MP3
```

Heute ist das `synthesize()` mit Google Cloud Text-to-Speech, Modell Chirp 3 HD:

```http
POST https://texttospeech.googleapis.com/v1/text:synthesize
Authorization: Bearer <Token des Service-Accounts, Scope cloud-platform>
Content-Type: application/json

{
  "input": { "text": "Das ist ja cringe." },
  "voice": { "languageCode": "de-DE", "name": "de-DE-Chirp3-HD-Kore" },
  "audioConfig": { "audioEncoding": "MP3" }
}
```

- **Antwort:** `{ "audioContent": "<MP3 als Base64>" }`
- **Sprache:** Pflichtangabe. Der Server leitet sie aus den ersten zwei Teilen des Stimmennamens ab (`de-DE`).
- **Anmeldung:** Der Server signiert ein JWT (RS256) mit dem Schlüssel des Service-Accounts, tauscht es gegen ein Token und merkt es sich, bis es abläuft.

**Fehler**, die `Synth` unterscheiden muss:

| Fall | Fehler | Folge |
| --- | --- | --- |
| Anbieter gar nicht nutzbar (401, 403) | `HttpError(503, 'tts_unavailable')` | Vorab-Erzeugen bricht ab; die App fragt nicht weiter an und nimmt die Gerätestimme |
| nur dieser Text oder Versuch (alles andere) | `HttpError(502, 'tts_failed')` | die übrigen Texte laufen weiter; der nächste Lauf versucht es erneut |

## Daten

- **Aufbereitung:** `speechText()` entfernt Klammern und macht aus `/` und `;` eine Pause: `Digga / Diggah (Anrede)` → `Digga, Diggah`. Server und App müssen dieselbe Funktion benutzen, denn das Ergebnis ist der Schlüssel für die Zuordnung.
- **Länge:** höchstens 300 Zeichen (`MAX_CHARS`).
- **Dateiname:** `aussprache/<hash>.mp3`. Der Hash sind die ersten 32 Hex-Zeichen von `SHA-256(Stimme + "\n" + Text)`.
- **Speicher:** Vercel Blob, öffentlich lesbar, ein Jahr zwischenspeicherbar. Gleicher Name heißt gleicher Inhalt.
- **Index:** `aussprache/index.json` mit `{ "files": { "<Pfad>": "<URL>" } }`. Er erspart teure Listen-Abfragen. Der Server merkt ihn sich 60 Sekunden und liest ihn vor jedem Schreiben neu.

## Wann Dateien entstehen

| Auslöser | Umfang |
| --- | --- |
| Zeitplan, einmal je Stunde | alle fehlenden Wörter und Beispielsätze; 4 gleichzeitig, höchstens 40 s |
| Besitzer lädt die Audio-Liste | dasselbe, höchstens 25 s |
| Wortvorschlag angenommen | dieses Wort und sein Beispielsatz |
| Abspielen oder Vorladen eines unbekannten Texts | nur dieser Text |

Die Zeitgrenzen gelten für den Start neuer Texte; bereits laufende werden noch fertig. Was übrig bleibt, holt der nächste Lauf nach.

## Schnittstelle `/api/tts`

Beide Aufrufe brauchen einen Zugangscode.

| Aufruf | Antwort |
| --- | --- |
| `GET` | `{ enabled, audio: { "<Text>": "<URL>" }, sync? }`; `sync` nur beim Besitzer: `{ created, failed, remaining, error? }` |
| `POST { text }` | `{ url }`; erzeugt die Datei bei Bedarf |

Ohne Blob-Speicher oder mit der Test-Datenbank liefert `GET` `enabled: false` und `POST` den Status 503.

## Abspielen in der App

1. **Liste laden:** höchstens alle 12 Stunden oder wenn sich die Zahl der Wörter ändert. Sie liegt in `localStorage`.
2. **Dateien vorladen:** alle bekannten im Hintergrund, 3 gleichzeitig, in den Cache `checkstdu-audio-v1`. Die Texte der aktuellen Lernkarte lädt `prefetchAudio()` zusätzlich vor.
3. **Abspielen:** `speak(text, { rate, tapped })`. Es gibt nur ein `<audio>`-Element; ein neuer Aufruf ersetzt den alten.
4. **Tempo:** „langsam“ spielt dieselbe Datei mit `playbackRate` 0,75 und gleicher Tonhöhe.
5. **iOS:** Ton geht erst nach einer Berührung. Beim ersten Tipp spielt die App deshalb 0,1 s Stille ab. Danach klappt auch das automatische Vorlesen.
6. **Ersatz:** Gibt es keine Datei oder scheitert das Abspielen, liest die Web Speech API mit der besten deutschen Stimme des Geräts.

## Einstellungen

| Variable | Zweck |
| --- | --- |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Schlüssel des Service-Accounts (roh oder Base64) |
| `TTS_VOICE` | Stimme, Standard `de-DE-Chirp3-HD-Kore` |
| `BLOB_READ_WRITE_TOKEN` oder `BLOB_STORE_ID` | Dateispeicher, setzt Vercel |

## Auf ein anderes Modell wechseln

**Nur eine andere Google-Stimme derselben Art:** `TTS_VOICE` ändern und neu deployen. Mehr ist nicht nötig.

**Anderes Modell oder anderer Anbieter:**

1. **`synthesize()` ersetzen.** Rein kommt der Text, raus ein `Buffer` mit MP3. Schlüssel bleiben auf dem Server.
2. **Fehler übersetzen** wie in der Tabelle oben. Dabei prüfen, wie der Anbieter ein aufgebrauchtes Guthaben meldet: Das gehört zu `tts_unavailable`.
3. **Hash erweitern.** Heute stecken nur Stimme und Text darin. Alles, was den Klang ändert, muss mit hinein: Anbieter, Modell, Stimme, Stil-Anweisung, Tempo. Sonst liefert die App weiter die alten Dateien.
4. **Sprache klären:** eigenes Feld, Teil der Stimme, Anweisung im Text oder automatisch erkannt? `voice()` und die Ableitung von `languageCode` entsprechend anpassen.
5. **Format prüfen.** Liefert das Modell kein MP3, sondern z. B. rohes PCM: auf dem Server umwandeln oder Dateiendung und `contentType` ändern. Das neue Format muss auf dem iPhone laufen.
6. **Grenzen prüfen:** Textlänge, Anfragen pro Minute (`parallel` steht auf 4) und Dauer je Anfrage. Die App wartet beim Abspielen höchstens 15 s auf eine neue Datei.
7. **Tests anpassen:** in `tests/tts.test.ts` die Anfrage an den Anbieter und die Fehlerfälle. Speichern und Abspielen testen eigene Attrappen und bleiben gleich.
8. **Anhören:** ein paar Wörter und Sätze, vor allem englische Jugendwörter in deutschen Sätzen.

Nach dem Wechsel entstehen alle Dateien von selbst neu. Geräte, die ihre Liste schon geladen haben, spielen bis zu 12 Stunden die alten ab. Alte Dateien bleiben im Speicher liegen; aufgeräumt wird nicht.

## In eine andere App übernehmen

- **Mitnehmen:** `api/_lib/tts.ts`, `api/_lib/google.ts`, `api/tts.ts`, `src/lib/speechText.ts`, `src/lib/audio.ts` und `src/lib/speech.ts`.
- **Anpassen:** `wordTexts()` (welche Texte vorab entstehen), die Zugriffe auf `store`, Anmeldung und Fehlerklasse (`endpoint`, `HttpError`), Cache- und `localStorage`-Namen sowie `REGIONS` für andere Sprachen.
- **Braucht:** einen öffentlich lesbaren Dateispeicher und einen Zeitplan. Ohne Zeitplan entstehen Dateien trotzdem beim ersten Abspielen.

## Bekannte Grenzen

- Der Index wird gelesen, ergänzt und neu geschrieben, ohne Sperre. Schreiben zwei Server gleichzeitig, kann ein Eintrag verloren gehen. Die Datei wird dann beim nächsten Bedarf noch einmal erzeugt.
- Die Dateien sind für jeden abrufbar, der die URL kennt. Für vertrauliche Texte ist der Aufbau nicht gedacht.
- Es gibt keine Liste für Sonderaussprachen. Die passende Stelle wäre `synthesize()`: Dort lässt sich der Text ersetzen, ohne dass sich die Zuordnung in der App ändert. Die Ersetzung muss dann mit in den Hash.
