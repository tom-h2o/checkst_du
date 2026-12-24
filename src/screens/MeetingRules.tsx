import type { ReactNode } from 'react'
import { DEFAULT_FILTER, describeFilter } from '../lib/filters.js'
import type { GameView, Word } from '../lib/types.js'
import { DEFAULT_MEETING_TIME, RULES, WEEKDAYS, describeMeetingTime } from '../lib/meeting.js'

const points = (n: number) => `${n} ${n === 1 ? 'Punkt' : 'Punkte'}`

/** Ein Abschnitt der Regelseite: Nummer, Ueberschrift, kurze Saetze. */
function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl bg-surface p-5 shadow-card">
      <h2 className="flex items-center gap-3 font-semibold">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm text-accent-ink">{n}</span>
        {title}
      </h2>
      <div className="mt-3 space-y-2 text-ink-2">{children}</div>
    </section>
  )
}

/**
 * Alle Regeln des Meeting-Spiels auf einer Seite, in einfachen Worten. Die
 * Zahlen (Punkte, Fristen, Termin) kommen vom Server; ohne Spielstand gelten
 * die Standardwerte.
 */
export default function MeetingRules({ game, vocab = [] }: { game: GameView | null; vocab?: Word[] }) {
  const rules = { ...RULES, ...game?.rules }
  const score = { placed: 3, spotted: 1, ...game?.points }
  const meeting = { ...DEFAULT_MEETING_TIME, ...game?.meeting }
  const weekEnd = `${WEEKDAYS[rules.weekEnd.weekday]} ${rules.weekEnd.hour} Uhr`
  const pool = describeFilter({ ...DEFAULT_FILTER, ...game?.filter }, vocab) || 'alle aus der Liste'

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">So wird gespielt</h1>
        <p className="mt-2 text-ink-2">
          Jede Woche bekommst du ein Jugendwort. Bring es im Meeting unter, ohne dass es auffällt – und rate, welches Wort die anderen hatten.
        </p>
      </div>

      <section className="rounded-3xl bg-accent-soft p-5">
        <h2 className="text-sm font-semibold">Die Woche auf einen Blick</h2>
        <ul className="mt-3 space-y-2 text-sm">
          <li><strong>Ab {weekEnd}:</strong> Eine neue Runde beginnt. Du kannst dein Wort ziehen.</li>
          <li><strong>{describeMeetingTime(meeting)}:</strong> Das Meeting. Sag dein Wort!</li>
          <li><strong>Danach:</strong> Abhaken und Tipps abgeben. {rules.tipMinutes} Minuten nach dem ersten „Untergebracht“ wird aufgelöst.</li>
          <li><strong>Spätestens {weekEnd}:</strong> Die Runde endet, die nächste beginnt.</li>
        </ul>
      </section>

      <Step n={1} title="Wort ziehen">
        <p>Tippe auf „Drei Wörter ziehen“ und such dir eins der drei aus.</p>
        <p>Gefällt dir keins? Du darfst <strong>einmal neu ziehen</strong>. Die ersten drei sind dann weg.</p>
        <p>Lass dir Zeit: Deine drei Wörter bleiben für dich reserviert, auch wenn du die App zwischendurch schließt. Festlegen kannst du dich, bis die Runde aufgelöst wird.</p>
        <p><strong>Ein Wort pro Runde.</strong> Einmal festgelegt, lässt es sich nicht mehr tauschen.</p>
        <p>Niemand sonst bekommt dein Wort. Die anderen sehen nur, dass du eins hast – nicht, welches.</p>
      </Step>

      <Step n={2} title="Im Meeting sagen">
        <p>Bring dein Wort im Meeting unter – so beiläufig wie möglich.</p>
        <p>Unter „Erklärung und Satzideen“ findest du die Bedeutung, ein Beispiel und auf Wunsch einen Satzvorschlag.</p>
      </Step>

      <Step n={3} title="Abhaken">
        <p>Nach dem Meeting sagst du ehrlich, wie es lief: <strong>„Untergebracht“</strong> oder <strong>„Nicht geschafft“</strong>.</p>
        <p>„Untergebracht“ geht erst ab Meeting-Beginn. Abhaken lässt sich nicht zurücknehmen.</p>
        <p>
          <strong>Wichtig:</strong> Sobald die erste Person „Untergebracht“ meldet, kann niemand mehr ziehen oder neu ziehen. Wer schon gezogen hat, darf sich noch auf eins seiner drei Wörter festlegen. Wer noch gar nicht gezogen hat, spielt in dieser Runde nicht mit – darf aber tippen.
        </p>
      </Step>

      <Step n={4} title="Tipp abgeben">
        <p>Rate bei jeder Person, welches Wort sie hatte. Du kannst tippen, sobald jemand ein Wort festgelegt hat.</p>
        <p>Du kannst deinen Tipp <strong>ändern, bis die Runde schließt</strong>. Ein falscher Tipp kostet nichts.</p>
        <p>Einen Tipp abgeben dürfen alle – auch wer selbst kein Wort hat.</p>
      </Step>

      <Step n={5} title="Auflösung">
        <p>Die Runde schließt, sobald eins davon eintritt:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>{rules.tipMinutes} Minuten nach dem ersten „Untergebracht“,</li>
          <li>alle mit Wort haben abgehakt und bei allen anderen einen Tipp abgegeben, und niemand hat noch eine offene Auswahl (die App warnt vor dem letzten Tipp),</li>
          <li>spätestens {weekEnd}.</li>
        </ul>
        <p>Wer bis dahin nicht abgehakt hat, hat „nicht geschafft“.</p>
        <p>Erst jetzt sehen alle die Wörter, die Tipps und die Punkte.</p>
      </Step>

      <Step n={6} title="Punkte">
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>{points(score.placed)}</strong>, wenn du dein Wort untergebracht hast.</li>
          <li><strong>{points(score.spotted)}</strong> für jeden richtigen Tipp auf ein untergebrachtes Wort.</li>
          <li>Kein Punkt für „nicht geschafft“ – auch nicht für Tipps darauf.</li>
        </ul>
        <p>Die Rangliste zeigt den laufenden Monat und die Gesamtwertung.</p>
      </Step>

      <section className="rounded-3xl bg-surface p-5 shadow-card">
        <h2 className="font-semibold">Gut zu wissen</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-ink-2">
          <li><strong>Ehrensache:</strong> Ob dein Wort gefallen ist, entscheidest du selbst. Schummeln macht das Spiel kaputt.</li>
          <li>Wörter im Spiel: {pool}. Derbe, abwertende und sexuelle Wörter werden nie gezogen.</li>
          <li>Die Übersicht aktualisiert sich von selbst. Kleine Hinweise zeigen, wer ein Wort hat, wer abgehakt hat und wie lange noch Tipps abgegeben werden können.</li>
          <li><strong>Proberunde:</strong> Zum Ausprobieren kann der Besitzer der App jederzeit eine Proberunde starten. Sie läuft wie eine echte Runde, nur ohne Warten aufs Meeting und ohne Punkte.</li>
          <li>Fällt das Meeting aus oder endet es früh, kann der Besitzer die Runde vorzeitig schließen. Er kann sie auch neu starten: Dann wird alles aus dieser Runde verworfen, und alle ziehen neu.</li>
          <li>Das alles – dazu Wortpool und Meeting-Termin – findet der Besitzer im Spiel unter <strong>Spiel verwalten</strong> (Zahnrad oben rechts).</li>
          <li>Das Spiel ändert nichts an deinem Lernstand.</li>
        </ul>
      </section>
    </div>
  )
}
