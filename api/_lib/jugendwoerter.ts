// Startliste fuer den Stapel "Jugendwoerter". Sie fuellt das Blatt
// "Jugendwoerter" beim ersten Start; danach ist das Sheet die Quelle.
// Erklaerungen und Beispielsaetze sind eigens fuer diese App geschrieben.
//
// Spalten: Wort, Bedeutung, Erklaerung, Beispielsatz, Beispielsatz in
// Standarddeutsch, Thema, Jahr, Hinweis. Die Spalte "Aehnlich" entsteht aus
// den Gruppen weiter unten.
// "Jahr" steht nur bei Woertern aus der Auswahl zum "Jugendwort des Jahres".

const A = 'Anrede'
const B = 'Bewertung'
const P = 'Personen & Typen'
const R = 'Reaktion & Floskel'
const L = 'Liebe & Beziehung'
const S = 'Stil & Auftreten'
const N = 'Netz & Gaming'

type Zeile = [wort: string, bedeutung: string, erklaerung: string, beispiel: string, standarddeutsch: string, thema: string, jahr: number | '', hinweis: string]

const WOERTER: Zeile[] = [
  // --- Anrede ---
  ['Digga / Digger', 'Kumpel, Alter (Anrede, von „Dicker“)', 'Stammt aus dem Hamburger Hip-Hop und ist längst überall verbreitet. Wird auch als reiner Ausruf benutzt, ohne jemanden anzusprechen.', 'Digga, hast du das gerade gesehen?', 'Mensch, hast du das gerade gesehen?', A, '', ''],
  ['Bro / Brudi', 'Kumpel (Anrede, von engl. „brother“)', 'Anrede für Freunde, unabhängig von Verwandtschaft. „Brudi“ ist die eingedeutschte Koseform.', 'Bro, ich schwöre, das war nicht ich.', 'Mein Freund, ich versichere dir, das war ich nicht.', A, '', ''],
  ['Bratan', 'Bruder, enger Kumpel (aus dem Russischen)', 'Von russisch „brat“ (Bruder). Über Deutschrap in die Jugendsprache gekommen.', 'Mein Bratan holt uns später ab.', 'Mein guter Freund holt uns später ab.', A, '', ''],
  ['Akh / Akhi', 'Bruder (Anrede aus dem Arabischen)', 'Arabisch für „Bruder“ bzw. „mein Bruder“. Anrede unter Freunden.', 'Was geht morgen, Akhi?', 'Was machen wir morgen, mein Freund?', A, 2024, ''],
  ['Habibi', 'Liebling, Schatz (aus dem Arabischen)', 'Arabisch für „mein Liebling“. Wird für Partner, aber auch freundschaftlich unter Kumpels gesagt.', 'Danke, Habibi, du hast mich gerettet.', 'Danke, mein Lieber, du hast mich gerettet.', A, '', ''],
  ['Bre', '„Alter“ (Anrede vom Balkan)', 'In mehreren Balkansprachen ein Ausruf zur Verstärkung. Im Deutschen wie „Alter“ oder „Mann“ gebraucht.', 'Bre, was machst du da?', 'Mann, was machst du da?', A, '', ''],
  ['Lan', '„Mann“, „Alter“ (Anrede aus dem Türkischen)', 'Von türkisch „ulan“. Unter Freunden üblich, kann gegenüber Fremden grob wirken.', 'Komm jetzt, Lan, wir sind spät dran.', 'Komm jetzt, Mann, wir sind spät dran.', A, '', 'salopp'],
  ['Dawg', 'Kumpel (Anrede aus dem US-Slang, „Hund“)', 'Lautschreibung von „dog“. Aus dem amerikanischen Hip-Hop übernommen.', 'Alles klar bei dir, Dawg?', 'Alles in Ordnung bei dir, mein Freund?', A, '', ''],
  ['Kerl*in', 'Kumpel, bewusst geschlechtsneutral', 'Scherzhaft gegenderte Form von „Kerl“, als Anrede für alle.', 'Na, Kerl*in, alles fit?', 'Na, mein Freund oder meine Freundin, alles gut?', A, 2023, ''],
  ['Bestie', 'beste Freundin oder bester Freund', 'Koseform von engl. „best friend“. Wird englisch ausgesprochen, nicht wie das deutsche Wort „Bestie“.', 'Ich fahr mit meiner Bestie in den Urlaub.', 'Ich fahre mit meiner besten Freundin in den Urlaub.', A, '', ''],
  ['Chat', 'Anrede an ein gedachtes Publikum', 'Kommt aus Livestreams, in denen Streamer ihren Chat ansprechen. Wird im Alltag scherzhaft so benutzt, als sähe jemand zu.', 'Chat, ist das gerade wirklich passiert?', 'Leute, ist das gerade wirklich passiert?', A, '', ''],
  ['Unc', 'jemand, der (gefühlt) alt ist', 'Kurz für engl. „uncle“. Scherzhaft für Leute, die älter wirken oder Trends nicht mehr mitbekommen.', 'Du kennst den Song nicht? Okay, Unc.', 'Du kennst das Lied nicht? Du bist wohl schon etwas älter.', A, '', 'spöttisch'],

  // --- Bewertung ---
  ['cringe', 'peinlich, zum Fremdschämen', 'Von engl. „to cringe“ (zusammenzucken). Beschreibt das unangenehme Gefühl, wenn etwas peinlich ist.', 'Sein Tanzvideo ist so cringe.', 'Sein Tanzvideo ist furchtbar peinlich.', B, 2021, ''],
  ['lost', 'ahnungslos, planlos', 'Englisch für „verloren“. Meint, dass jemand keinen Durchblick hat oder nicht weiß, was er tun soll.', 'Ich war in Mathe komplett lost.', 'Ich habe in Mathe überhaupt nichts verstanden.', B, 2020, ''],
  ['wild / wyld', 'heftig, kaum zu glauben', 'Bewertet etwas als außergewöhnlich, im Guten wie im Schlechten.', 'Er hat einfach so gekündigt? Wild.', 'Er hat einfach so gekündigt? Das ist kaum zu glauben.', B, 2020, ''],
  ['sus', 'verdächtig, nicht vertrauenswürdig', 'Kurz für „suspekt“ bzw. engl. „suspicious“. Bekannt geworden durch das Spiel „Among Us“.', 'Er löscht ständig seine Chats, voll sus.', 'Er löscht ständig seine Chats, das ist sehr verdächtig.', B, 2021, ''],
  ['bodenlos', 'unterirdisch schlecht, unverschämt', 'So schlecht, dass es keinen Boden mehr gibt. Für Leistungen, Preise oder Verhalten.', 'Sechs Euro für ein Wasser ist bodenlos.', 'Sechs Euro für ein Wasser sind eine Unverschämtheit.', B, 2022, ''],
  ['goofy', 'albern, tollpatschig', 'Nach der Disney-Figur Goofy. Für Menschen oder Aktionen, die komisch und ungeschickt wirken.', 'Du läufst so goofy mit den Schuhen.', 'Du läufst so albern mit diesen Schuhen.', B, 2023, ''],
  ['lit', 'mitreißend, richtig gut (Party, Stimmung)', 'Englisch für „angezündet“. Vor allem für Feiern und Musik.', 'Die Party gestern war lit.', 'Die Feier gestern war großartig.', B, '', ''],
  ['stabil', 'verlässlich, solide gut', 'Lob für Personen oder Dinge, auf die man sich verlassen kann.', 'Danke fürs Abholen, bist stabil.', 'Danke fürs Abholen, auf dich ist Verlass.', B, '', ''],
  ['tuff', 'beeindruckend, cool (von engl. „tough“)', 'Lautschreibung von „tough“. Für etwas, das stark aussieht oder Eindruck macht.', 'Die Jacke sieht tuff aus.', 'Die Jacke sieht richtig gut aus.', B, 2025, ''],
  ['Peak', 'das absolut Beste, der Höhepunkt', 'Englisch für „Gipfel“. Etwas ist nicht mehr zu übertreffen. Ironisch auch für besonders Schlechtes.', 'Das Konzert gestern war einfach Peak.', 'Das Konzert gestern war nicht zu übertreffen.', B, 2026, ''],
  ['Gute Käse', 'scherzhaftes Lob: richtig gut', 'Absichtlich schiefer Ausdruck aus sozialen Netzwerken. Eine feste Bedeutung hat er nicht; meist ist er als Lob gemeint.', 'Der Song ist wirklich gute Käse.', 'Das Lied ist wirklich gut.', B, 2026, 'Bedeutung nicht eindeutig'],
  ['wack', 'lahm, uncool, schlecht', 'Aus dem US-Hip-Hop. Abwertung für Dinge oder Verhalten.', 'Der zweite Teil vom Film war wack.', 'Der zweite Teil des Films war schwach.', B, '', ''],
  ['random', 'zufällig, ohne Zusammenhang', 'Für etwas, das unerwartet kommt oder nicht in die Situation passt.', 'Er hat mir random ein Katzenbild geschickt.', 'Er hat mir ohne jeden Anlass ein Katzenbild geschickt.', B, '', ''],
  ['mies', 'sehr, extrem (Verstärker)', 'Verstärkt Eigenschaften, auch positive. Hat mit der ursprünglichen Bedeutung „schlecht“ dann nichts mehr zu tun.', 'Die Pizza ist mies lecker.', 'Die Pizza ist außerordentlich lecker.', B, '', ''],
  ['wholesome', 'herzerwärmend, rundum schön', 'Für Momente oder Inhalte, die einfach gut tun.', 'Das Video von Opa und Enkel ist so wholesome.', 'Das Video von Großvater und Enkel ist herzerwärmend.', B, '', ''],
  ['toxisch', 'schädlich, vergiftend (Verhalten)', 'Für Menschen, Beziehungen oder Gruppen, die anderen dauerhaft schaden.', 'Die Freundschaft ist toxisch geworden.', 'Die Freundschaft tut mir nicht mehr gut.', B, '', ''],
  ['based', 'steht unbeirrt zur eigenen Meinung', 'Lob für jemanden, dem egal ist, was andere denken. Gegenstück zu „cringe“.', 'Sie hat dem Lehrer einfach widersprochen, based.', 'Sie hat dem Lehrer einfach widersprochen, das war mutig.', B, '', ''],
  ['glucosehaltig', 'süß, niedlich', 'Scherzhaft übertriebene Umschreibung von „süß“.', 'Dein Hund ist so glucosehaltig.', 'Dein Hund ist so niedlich.', B, 2018, 'kaum noch gebräuchlich'],
  ['verbuggt', 'voller Fehler, funktioniert nicht', 'Von engl. „bug“ (Programmfehler). Aus dem Gaming, auch für den Alltag.', 'Die App ist heute total verbuggt.', 'Die App funktioniert heute überhaupt nicht richtig.', B, 2018, ''],
  ['chopped', 'hässlich, unattraktiv', 'Aus dem US-Slang. Abwertendes Urteil über das Aussehen.', 'Der Haarschnitt ist echt chopped.', 'Der Haarschnitt sieht wirklich schlecht aus.', B, '', 'abwertend'],
  ['cooked', 'erledigt, ohne Chance', 'Englisch für „gekocht“. Man steckt in einer Lage, aus der man nicht mehr herauskommt.', 'Ich hab nichts gelernt, ich bin cooked.', 'Ich habe nichts gelernt, ich habe keine Chance.', B, '', ''],
  ['Ohio', 'schräg, peinlich-seltsam (Meme)', 'Nach dem US-Bundesstaat, der im Netz als Ort gilt, an dem absurde Dinge passieren.', 'Das Outfit ist so Ohio.', 'Dieses Outfit ist wirklich seltsam.', B, '', ''],
  ['skibidi', 'Nonsens-Wort, je nach Ton gut oder schlecht', 'Aus der YouTube-Serie „Skibidi Toilet“. Hat keine feste Bedeutung und wird meist ironisch eingestreut.', 'Das war so skibidi von dir.', 'Das war ziemlich verrückt von dir.', B, '', 'Bedeutung nicht eindeutig'],
  ['Brainrot', 'sinnloser Netz-Content, der verblödet', 'Englisch für „Hirnfäule“. Meint die Inhalte selbst und den Zustand nach zu viel davon.', 'Ich hab drei Stunden nur Brainrot geschaut.', 'Ich habe drei Stunden lang nur sinnlose Videos angesehen.', B, '', ''],

  // --- Personen & Typen ---
  ['Ehrenmann / Ehrenfrau', 'jemand, der etwas Besonderes für andere tut', 'Anerkennung für eine großzügige oder loyale Tat.', 'Du hast mir dein Ladekabel geliehen, Ehrenmann.', 'Du hast mir dein Ladekabel geliehen, das war sehr anständig von dir.', P, 2018, ''],
  ['ehrenlos', 'ohne Anstand, hinterhältig', 'Gegenteil von „Ehrenmann“. Für unfaires oder illoyales Verhalten.', 'Er hat mich einfach verpetzt, so ehrenlos.', 'Er hat mich einfach verraten, das war hinterhältig.', P, '', 'abwertend'],
  ['Macher', 'jemand, der Dinge einfach durchzieht', 'Lob für Leute, die nicht lange reden, sondern handeln.', 'Er hat das Turnier allein organisiert, Macher.', 'Er hat das Turnier allein organisiert, er packt Dinge an.', P, 2022, ''],
  ['NPC', 'Mitläufer ohne eigene Meinung', 'Kurz für „Non-Player Character“, die computergesteuerte Nebenfigur in Spielen.', 'Er sagt immer nur, was alle sagen, so ein NPC.', 'Er sagt immer nur, was alle sagen, er hat keine eigene Meinung.', P, 2023, 'abwertend'],
  ['Sigma', 'unabhängiger, cooler Einzelgänger', 'Aus Internet-Memes über Männlichkeit. Meist ironisch gebraucht.', 'Er sitzt allein in der Pause und liest, richtiger Sigma.', 'Er sitzt allein in der Pause und liest, er geht ganz seinen eigenen Weg.', P, '', 'oft ironisch'],
  ['Gigachad', 'übertrieben männlicher, überlegener Typ (Meme)', 'Steigerung von „Chad“. Nach einem Meme mit einem extrem markanten Männergesicht.', 'Er trägt im Winter kurze Hose, Gigachad.', 'Er trägt im Winter kurze Hosen, ihn beeindruckt nichts.', P, '', 'oft ironisch'],
  ['Lauch', 'schmächtiger, schwacher Typ', 'Vergleich mit der dünnen Gemüsestange. Auch allgemein für jemanden, den man nicht ernst nimmt.', 'Der Lauch schafft keinen einzigen Klimmzug.', 'Dieser Schwächling schafft keinen einzigen Klimmzug.', P, 2018, 'abwertend'],
  ['Opfer', 'Schwächling, Verlierer (Beleidigung)', 'Verkehrt die eigentliche Bedeutung ins Verächtliche: Wer Opfer ist, gilt als schwach.', 'Lass ihn, er ist kein Opfer, nur weil er leise ist.', 'Lass ihn, er ist kein Versager, nur weil er still ist.', P, '', 'abwertend'],
  ['Kek', 'Trottel (milde Beleidigung)', 'Herkunft umstritten. Unter Freunden oft nur neckend gemeint.', 'Du Kek hast den Schlüssel stecken lassen.', 'Du Dummkopf hast den Schlüssel stecken lassen.', P, '', 'abwertend'],
  ['Dulli', 'harmloser Tollpatsch', 'Liebevoll-spöttisch für jemanden, der etwas verpeilt ist.', 'Ich Dulli hab die falsche Bahn genommen.', 'Ich Schussel habe die falsche Bahn genommen.', P, '', ''],
  ['Alman', 'klischeehaft deutscher, spießiger Mensch', 'Türkisch für „Deutscher“. Spielt auf Klischees an: pünktlich, regeltreu, sparsam.', 'Er steht um zwei nachts an der roten Ampel, so ein Alman.', 'Er wartet um zwei Uhr nachts an der roten Ampel, typisch deutsch.', P, '', 'spöttisch'],
  ['Talahon', 'junger Mann mit protzigem Macho-Auftreten', 'Abgeleitet von arabisch „taʿāl hunā“ (komm her), bekannt durch einen Rapsong. Bedient ein Klischee über junge Männer mit Migrationsgeschichte.', 'Vor dem Einkaufszentrum stehen wieder die Talahons.', 'Vor dem Einkaufszentrum stehen wieder die jungen Männer, die sich aufspielen.', P, 2024, 'umstritten, oft abwertend'],
  ['Boomer', 'älterer Mensch mit überholten Ansichten', 'Eigentlich die Generation der Babyboomer. „Ok Boomer“ wischt eine belehrende Bemerkung weg.', 'Mein Onkel druckt E-Mails aus, voll der Boomer.', 'Mein Onkel druckt E-Mails aus, er ist sehr altmodisch.', P, '', 'spöttisch'],
  ['Karen', 'fordernde Frau, die sich ständig beschwert', 'Klischee-Figur aus den USA: verlangt sofort den Geschäftsführer.', 'Die Karen an der Kasse wollte den Chef sprechen.', 'Die anspruchsvolle Kundin an der Kasse wollte den Vorgesetzten sprechen.', P, '', 'abwertend'],
  ['Simp', 'jemand, der sich für seinen Schwarm verbiegt', 'Für Leute, die sich übertrieben anbiedern und dabei ausnutzen lassen.', 'Er trägt ihr jeden Tag die Tasche, so ein Simp.', 'Er trägt ihr jeden Tag die Tasche, er macht sich für sie zum Diener.', P, '', 'abwertend'],
  ['Pick Me', 'Person, die sich anbiedert, um ausgewählt zu werden', 'Meist „Pick-Me-Girl“: macht andere schlecht, um beim anderen Geschlecht zu punkten.', 'Sie sagt immer, sie sei nicht wie andere Mädchen, typisch Pick Me.', 'Sie sagt immer, sie sei nicht wie andere Mädchen, sie will damit nur gefallen.', P, '', 'abwertend'],
  ['Tryhard', 'jemand, der sich krampfhaft bemüht', 'Aus dem Gaming. Wer zu sehr gewinnen oder dazugehören will, wirkt verbissen.', 'Chill, es ist nur ein Spaßturnier, du Tryhard.', 'Entspann dich, es ist nur ein Spaßturnier, du bist viel zu verbissen.', P, '', 'abwertend'],
  ['Noob', 'Anfänger, Ahnungsloser', 'Von engl. „newbie“. Aus dem Gaming, auch im Alltag.', 'Ich bin beim Kochen ein totaler Noob.', 'Ich bin beim Kochen ein völliger Anfänger.', P, '', 'abwertend'],
  ['Bot', 'jemand, der sich dumm anstellt', 'Vergleich mit schlecht programmierten Computergegnern in Spielen.', 'Er läuft dreimal gegen dieselbe Tür, was ein Bot.', 'Er läuft dreimal gegen dieselbe Tür, er stellt sich wirklich dumm an.', P, '', 'abwertend'],
  ['Geringverdiener', 'scherzhaft: Verlierer', 'Ironische Beleidigung unter Freunden, hat mit dem Einkommen nichts zu tun.', 'Du hast schon wieder verloren, du Geringverdiener.', 'Du hast schon wieder verloren, du Versager.', P, '', 'spöttisch'],
  ['GOAT', 'der oder die Beste aller Zeiten', 'Abkürzung für „Greatest of All Time“. Wird wie das englische Wort für Ziege ausgesprochen.', 'Meine Oma ist der GOAT beim Kuchenbacken.', 'Meine Großmutter backt den besten Kuchen überhaupt.', P, '', ''],
  ['OG', 'Urgestein, jemand der von Anfang an dabei war', 'Kurz für „Original Gangster“. Heute respektvoll für die Ersten oder das Original.', 'Er spielt das Spiel seit 2012, ein echter OG.', 'Er spielt das Spiel seit 2012, er ist von Anfang an dabei.', P, '', ''],
  ['Baddie', 'selbstbewusste, attraktive Frau', 'Von engl. „bad“. Als Kompliment für Aussehen und Auftreten gemeint.', 'Sie kam rein wie eine Baddie.', 'Sie kam herein und sah selbstbewusst und umwerfend aus.', P, '', ''],

  // --- Reaktion & Floskel ---
  ['Sheesh', 'Ausruf des Erstaunens', 'Drückt Staunen oder Unglauben aus, oft lang gezogen.', 'Sheesh, hast du die Note gesehen?', 'Unglaublich, hast du die Note gesehen?', R, 2021, ''],
  ['das crazy', 'Floskel, wenn man nichts zu sagen weiß', 'Antwort ohne Inhalt: wenn man nicht zugehört hat oder das Thema beenden will. Kann auch echtes Staunen ausdrücken.', '„Ich war drei Stunden beim Zahnarzt.“ – „Das crazy.“', '„Ich war drei Stunden beim Zahnarzt.“ – „Aha, verrückt.“', R, 2025, ''],
  ['tot', '„ich kann nicht mehr“ (vor Lachen oder Scham)', 'Übertreibung: Etwas ist so lustig oder peinlich, dass man „stirbt“.', 'Er ist vor allen ausgerutscht, ich bin tot.', 'Er ist vor allen ausgerutscht, ich kann nicht mehr vor Lachen.', R, 2025, ''],
  ['Rede!', '„Sag es!“, volle Zustimmung', 'Zuruf, wenn jemand etwas ausspricht, das man selbst genauso sieht.', '„Hausaufgaben am Wochenende sind unnötig.“ – „Rede!“', '„Hausaufgaben am Wochenende sind unnötig.“ – „Ganz genau!“', R, 2025, ''],
  ['checkst du', '„verstehst du?“ (Satzanhängsel)', 'Wird ans Satzende gehängt, um Zustimmung einzuholen oder etwas zu betonen.', 'Ich hab einfach keine Zeit dafür, checkst du?', 'Ich habe einfach keine Zeit dafür, verstehst du?', R, 2025, ''],
  ['lowkey', 'ein bisschen, insgeheim', 'Schwächt eine Aussage ab oder gibt etwas zu, das man nicht laut sagen will.', 'Ich find den Film lowkey gut.', 'Ich finde den Film eigentlich ganz gut, auch wenn ich es ungern zugebe.', R, 2025, ''],
  ['highkey', 'ganz offen, eindeutig', 'Gegenstück zu „lowkey“: Man steht voll dazu.', 'Ich hab highkey Hunger.', 'Ich habe wirklich großen Hunger.', R, '', ''],
  ['Hölle nein', 'auf gar keinen Fall', 'Wörtliche Übersetzung von engl. „hell no“.', '„Kommst du mit joggen?“ – „Hölle nein.“', '„Kommst du mit joggen?“ – „Auf gar keinen Fall.“', R, 2024, ''],
  ['Yurr', 'Begrüßung, „hey“', 'Aus dem New Yorker Slang. Dient als Gruß oder leitet eine Frage ein.', 'Yurr, was geht heute Abend?', 'Hallo, was machen wir heute Abend?', R, 2024, ''],
  ['Darf er so?', 'Erstaunen über eine freche Aktion', 'Rhetorische Frage, wenn sich jemand etwas herausnimmt.', 'Er hat dem Lehrer das Wort abgeschnitten. Darf er so?', 'Er hat dem Lehrer das Wort abgeschnitten. Darf er sich das erlauben?', R, 2023, ''],
  ['Mood', '„genau so fühle ich mich“', 'Reaktion auf etwas, das die eigene Stimmung trifft.', 'Eine Katze, die den ganzen Tag schläft. Mood.', 'Eine Katze, die den ganzen Tag schläft. Genau so fühle ich mich.', R, '', ''],
  ['same', '„geht mir genauso“', 'Kurze Zustimmung, wenn man etwas teilt.', '„Ich bin so müde.“ – „Same.“', '„Ich bin so müde.“ – „Ich auch.“', R, '', ''],
  ['real', '„stimmt, das kenne ich“', 'Bestätigt, dass eine Aussage ehrlich und treffend ist.', '„Montage sollte man abschaffen.“ – „Real.“', '„Montage sollte man abschaffen.“ – „Das sehe ich genauso.“', R, '', ''],
  ['fr', 'wirklich, im Ernst (for real)', 'Abkürzung für „for real“. Verstärkt eine Aussage oder fragt nach.', 'Das war der beste Döner meines Lebens, fr.', 'Das war wirklich der beste Döner meines Lebens.', R, '', ''],
  ['no cap', 'ungelogen, ganz ehrlich', '„Cap“ bedeutet Lüge; „no cap“ versichert, dass man nicht übertreibt.', 'Ich hab die Prüfung bestanden, no cap.', 'Ich habe die Prüfung bestanden, das ist nicht gelogen.', R, '', ''],
  ['bet', 'abgemacht, einverstanden', 'Aus dem US-Slang. Kurze Zusage auf einen Vorschlag.', '„Um acht am Bahnhof?“ – „Bet.“', '„Um acht am Bahnhof?“ – „Abgemacht.“', R, '', ''],
  ['safe', 'auf jeden Fall, ganz sicher', 'Bekräftigt eine Zusage oder Einschätzung.', 'Ich komm safe zu deinem Geburtstag.', 'Ich komme auf jeden Fall zu deinem Geburtstag.', R, '', ''],
  ['isso', '„so ist es“', 'Zusammengezogen aus „ist so“. Knappe Zustimmung.', '„Ohne Frühstück geht gar nichts.“ – „Isso.“', '„Ohne Frühstück geht gar nichts.“ – „So ist es.“', R, '', ''],
  ['juckt nicht', 'ist mir egal', 'Was nicht juckt, stört nicht.', 'Was er über mich sagt, juckt mich nicht.', 'Was er über mich sagt, ist mir gleichgültig.', R, '', ''],
  ['no front', 'nicht böse gemeint', 'Wird vor oder nach Kritik gesagt, um sie abzumildern.', 'No front, aber das Lied nervt.', 'Nimm es mir nicht übel, aber das Lied nervt.', R, '', ''],
  ['I bims', '„ich bin es“ (absichtlich falsch)', 'Aus der bewusst fehlerhaften „Vong“-Sprache im Netz.', 'Hallo, I bims, dein Nachbar.', 'Hallo, ich bin es, dein Nachbar.', R, 2017, 'veraltet'],
  ['Wallah', '„ich schwöre“ (aus dem Arabischen)', 'Arabisch für „bei Gott“. Bekräftigt, dass etwas wahr ist.', 'Wallah, ich hab dein Fahrrad nicht angefasst.', 'Ich schwöre, ich habe dein Fahrrad nicht angefasst.', R, '', ''],
  ['Yallah', 'los, beeil dich (aus dem Arabischen)', 'Arabisch für „auf geht’s“.', 'Yallah, der Bus kommt gleich.', 'Los, der Bus kommt gleich.', R, '', ''],
  ['Inshallah', 'hoffentlich (aus dem Arabischen)', 'Arabisch für „so Gott will“. Auch von Nichtmuslimen als „hoffentlich“ benutzt.', 'Inshallah fällt morgen Sport aus.', 'Hoffentlich fällt morgen der Sportunterricht aus.', R, '', ''],
  ['Mashallah', 'Ausdruck der Bewunderung (aus dem Arabischen)', 'Arabisch etwa für „wie Gott es wollte“. Lob für etwas Schönes oder Gelungenes.', 'Mashallah, dein neues Auto ist schön.', 'Alle Achtung, dein neues Auto ist schön.', R, '', ''],
  ['Ich küss dein Auge', 'herzliches Dankeschön', 'Wörtlich aus dem Türkischen und Arabischen übertragen. Drückt große Dankbarkeit oder Zuneigung aus.', 'Du hast mir Essen mitgebracht? Ich küss dein Auge.', 'Du hast mir Essen mitgebracht? Ich danke dir von Herzen.', R, '', ''],
  ['Auf dein Nacken', 'du zahlst', 'Die Rechnung landet auf dem Nacken des anderen.', 'Die nächste Runde geht auf dein Nacken.', 'Die nächste Runde bezahlst du.', R, 2018, ''],
  ['Auf Lock', 'ganz entspannt, ohne Stress', 'Von „locker“. Etwas gelassen angehen.', 'Wir machen das auf Lock, kein Stress.', 'Wir gehen das ganz entspannt an, ohne Eile.', R, 2023, ''],
  ['Gönn dir', 'lass es dir gut gehen', 'Aufforderung, sich etwas zu leisten, ohne schlechtes Gewissen.', 'Du hast bestanden, gönn dir den Nachtisch.', 'Du hast bestanden, du hast dir den Nachtisch verdient.', R, '', ''],
  ['Crashout', 'Ausraster, völliger Kontrollverlust', 'Aus dem US-Slang. „Crashout gehen“ heißt, die Beherrschung zu verlieren.', 'Wenn mein Akku jetzt ausgeht, geh ich Crashout.', 'Wenn mein Akku jetzt leer wird, verliere ich die Beherrschung.', R, 2026, ''],
  ['67', 'Ausruf ohne feste Bedeutung (Meme)', 'Gesprochen „six seven“. Über TikTok und Basketball-Clips verbreitet; der Witz ist, dass es nichts bedeutet.', '„Wie groß bist du?“ – „Sixseven!“', '„Wie groß bist du?“ – (sinnfreier Ausruf)', R, 2026, 'Bedeutung nicht eindeutig'],
  ['Let him cook', '„lass ihn machen, er weiß, was er tut“', 'Bitte, jemanden nicht zu unterbrechen, weil gleich etwas Gutes herauskommt.', 'Unterbrich ihn nicht, let him cook.', 'Unterbrich ihn nicht, lass ihn in Ruhe machen.', R, '', ''],
  ['It’s giving', '„es wirkt wie …“', 'Beschreibt den Eindruck, den etwas vermittelt.', 'Das Outfit, it’s giving Lehrerin im Urlaub.', 'Das Outfit wirkt wie eine Lehrerin im Urlaub.', R, '', ''],
  ['Periodt', '„Punkt, Ende der Diskussion“', 'Verstärkte Schreibweise von „period“. Schließt eine Aussage endgültig ab.', 'Nudeln mit Ketchup sind lecker, periodt.', 'Nudeln mit Ketchup sind lecker, darüber wird nicht diskutiert.', R, '', ''],
  ['ate', 'hat voll abgeliefert', 'Von engl. „to eat“. „She ate“ heißt: Sie hat es hervorragend gemacht.', 'Sie hat das Referat gehalten und einfach ate.', 'Sie hat das Referat gehalten und es hervorragend gemacht.', R, '', ''],
  ['Slay', 'stark gemacht, sieht großartig aus', 'Anerkennung für einen selbstbewussten Auftritt oder ein gelungenes Aussehen.', 'Neue Frisur? Slay!', 'Neue Frisur? Du siehst großartig aus!', R, 2023, ''],
  ['W / L', 'Erfolg / Niederlage', 'Kurz für „Win“ und „Loss“. Bewertet Entscheidungen, Meinungen oder Ereignisse.', 'Hitzefrei ab der dritten Stunde, dickes W.', 'Hitzefrei ab der dritten Stunde, ein großer Erfolg.', R, '', ''],
  ['GG', '„gut gelaufen“ (auch ironisch)', 'Kurz für „good game“. Am Ende eines Spiels oder ironisch nach einer Pleite.', 'Bus verpasst und Handy leer. GG.', 'Bus verpasst und Handy leer. Das ist ja großartig gelaufen.', R, '', ''],
  ['sybau', '„halt die Klappe“ (Abkürzung)', 'Abkürzung eines englischen Satzes mit Schimpfwörtern. Im Netz oft als schneller Konter.', 'Er hat unter meinen Kommentar nur „sybau“ geschrieben.', 'Er hat unter meinen Kommentar nur geschrieben, ich solle den Mund halten.', R, 2025, 'derb'],
  ['Schere', 'einen Fehler zugeben („Schere heben“)', 'Aus der Gaming- und Streaming-Szene: Wer die Schere hebt, bekennt sich schuldig.', 'Okay, ich hab die Zeit vergessen, Schere.', 'Gut, ich habe die Zeit vergessen, das war mein Fehler.', R, 2024, ''],
  ['Tea', 'Klatsch, brisante Neuigkeiten', 'Von „spill the tea“ (den Tee verschütten): Neuigkeiten ausplaudern.', 'Erzähl, was ist der Tea von gestern?', 'Erzähl, welche Neuigkeiten gibt es von gestern?', R, '', ''],

  // --- Liebe & Beziehung ---
  ['Crush', 'Schwarm', 'Die Person, in die man verknallt ist.', 'Mein Crush hat mein Bild geliked.', 'Mein Schwarm hat mein Bild mit „Gefällt mir“ markiert.', L, '', ''],
  ['Rizz', 'Charme beim Flirten', 'Vermutlich aus „Charisma“ gekürzt. Wer Rizz hat, kommt beim Flirten gut an.', 'Er hat null Rizz, aber er versucht es.', 'Er hat keinerlei Charme beim Flirten, aber er versucht es.', L, 2023, ''],
  ['smash', 'würde mit der Person etwas anfangen', 'Aus dem Spiel „Smash or Pass“: Man würde, oder man würde nicht.', 'Der Schauspieler? Ganz klar smash.', 'Der Schauspieler? Den finde ich eindeutig attraktiv.', L, 2022, 'sexuell'],
  ['ghosten', 'den Kontakt wortlos abbrechen', 'Man verschwindet wie ein Geist und antwortet einfach nicht mehr.', 'Nach dem zweiten Date hat sie mich geghostet.', 'Nach der zweiten Verabredung hat sie sich einfach nicht mehr gemeldet.', L, '', ''],
  ['Situationship', 'Beziehung ohne klare Abmachung', 'Mehr als Freundschaft, aber keine feste Beziehung. Keiner weiß genau, woran er ist.', 'Wir sind seit Monaten in einer Situationship.', 'Wir sind seit Monaten irgendwie zusammen, ohne dass es klar wäre.', L, '', ''],
  ['Red Flag', 'Warnsignal bei einer Person', 'Ein Verhalten, bei dem man vorsichtig werden sollte.', 'Er liest heimlich ihre Nachrichten, riesige Red Flag.', 'Er liest heimlich ihre Nachrichten, das ist ein deutliches Warnsignal.', L, '', ''],
  ['Green Flag', 'gutes Zeichen bei einer Person', 'Gegenstück zur Red Flag: ein Verhalten, das für jemanden spricht.', 'Sie hört wirklich zu, das ist eine Green Flag.', 'Sie hört wirklich zu, das spricht für sie.', L, '', ''],
  ['Ick', 'plötzliche Abneigung wegen einer Kleinigkeit', 'Ein Detail genügt, und die Anziehung ist weg.', 'Wie er sein Getränk schlürft, gibt mir den Ick.', 'Wie er sein Getränk schlürft, stößt mich plötzlich ab.', L, '', ''],
  ['shippen', 'sich zwei Personen als Paar wünschen', 'Von engl. „relationship“. Ursprünglich für Figuren aus Serien und Büchern.', 'Ich shippe die beiden seit der fünften Klasse.', 'Ich wünsche mir seit der fünften Klasse, dass die beiden ein Paar werden.', L, '', ''],
  ['sliden', 'jemanden privat anschreiben, um zu flirten', 'Von „slide into the DMs“: in die Direktnachrichten rutschen.', 'Er ist einfach in ihre DMs geslidet.', 'Er hat sie einfach privat angeschrieben, um zu flirten.', L, '', ''],
  ['delulu', 'macht sich etwas vor', 'Verniedlichung von engl. „delusional“. Oft für unrealistische Hoffnungen in der Liebe.', 'Er hat einmal gelächelt, und sie plant die Hochzeit. Delulu.', 'Er hat einmal gelächelt, und sie plant die Hochzeit. Sie macht sich etwas vor.', L, '', ''],
  ['Side Eye', 'skeptischer, abschätziger Seitenblick', 'Ein Blick aus dem Augenwinkel, der Missbilligung zeigt. Wird auch nur gesagt, statt zu schauen.', 'Als er das behauptet hat, gab es von allen Side Eye.', 'Als er das behauptet hat, haben ihn alle skeptisch angesehen.', L, 2023, ''],
  ['Bodycount', 'Zahl der bisherigen Sexualpartner', 'Eigentlich die Zahl der Getöteten in Spielen oder Filmen. Die Frage danach gilt als übergriffig.', 'Er fragt beim ersten Date nach ihrem Bodycount.', 'Er fragt bei der ersten Verabredung, mit wie vielen Menschen sie schon geschlafen hat.', L, '', 'sexuell'],
  ['goonen', 'exzessiv masturbieren; sich in etwas hineinsteigern', 'Aus englischsprachigen Internetforen. Wird auch abgeschwächt für stundenlanges Versinken in etwas benutzt.', 'Er goont seit Stunden an dem Spiel.', 'Er steigert sich seit Stunden völlig in das Spiel hinein.', L, 2025, 'derb, sexuell'],
  ['Gyatt', 'Ausruf beim Anblick eines großen Hinterns', 'Verkürzt aus einem englischen Ausruf des Erstaunens. Über Streamer bekannt geworden.', 'Er hat im Stream nur „Gyatt“ gerufen.', 'Er hat im Stream nur einen anzüglichen Ausruf des Staunens gerufen.', L, '', 'derb'],
  ['Huzz', 'Mädchen, Frauen (herabsetzend)', 'Abgeleitet von einem englischen Schimpfwort für Frauen. Reduziert Frauen auf ihr Aussehen.', 'Er redet nur von der „Huzz“ auf der Party.', 'Er redet auf herabsetzende Weise nur von den Mädchen auf der Feier.', L, '', 'abwertend, sexistisch'],

  // --- Stil & Auftreten ---
  ['Aura', 'Ausstrahlung, Coolness-Faktor', 'Wird wie ein Punktestand behandelt: Coole Aktionen bringen Aura, peinliche kosten sie.', 'Vor allen stolpern: minus tausend Aura.', 'Vor allen zu stolpern lässt einen sehr uncool wirken.', S, 2024, ''],
  ['Aura Farming', 'sich betont cool inszenieren', 'Wie das „Farmen“ von Punkten im Spiel: gezielt Aura sammeln.', 'Er steht mit Sonnenbrille im Regen, reines Aura Farming.', 'Er steht mit Sonnenbrille im Regen, nur um möglichst cool zu wirken.', S, '', ''],
  ['Drip', 'auffallend stylisches Outfit', 'Aus dem US-Hip-Hop. Meint Kleidung, Schmuck und den Gesamteindruck.', 'Neue Schuhe, neue Kette – der Drip stimmt.', 'Neue Schuhe, neue Kette – das Outfit sieht richtig gut aus.', S, '', ''],
  ['Fit', 'Outfit', 'Kurz für „Outfit“. Beim „Fitcheck“ wird das Outfit gezeigt und bewertet.', 'Zeig mal deinen Fit für heute Abend.', 'Zeig mal, was du heute Abend anziehst.', S, '', ''],
  ['Glow-up', 'deutliche Veränderung zum Besseren', 'Meist beim Aussehen: Jemand ist „aufgeblüht“.', 'Seit der achten Klasse hatte er ein krasses Glow-up.', 'Seit der achten Klasse hat er sich äußerlich stark zum Guten verändert.', S, '', ''],
  ['Looksmaxxing', 'das eigene Aussehen gezielt optimieren', 'Aus Internetforen. Reicht von Hautpflege und Training bis zu fragwürdigen Methoden.', 'Er macht jetzt Looksmaxxing: Gym, Hautpflege, neuer Haarschnitt.', 'Er arbeitet jetzt gezielt an seinem Aussehen: Fitnessstudio, Hautpflege, neuer Haarschnitt.', S, '', ''],
  ['Mewing', 'Zunge an den Gaumen pressen für eine markante Kieferlinie', 'Benannt nach einem britischen Kieferorthopäden. Als Geste heißt es auch: „Ich kann gerade nicht reden.“', 'Er antwortet nicht, er ist am Mewing.', 'Er antwortet nicht, er presst gerade die Zunge an den Gaumen, um sein Kinn zu betonen.', S, '', ''],
  ['flexen', 'angeben, protzen', 'Von engl. „to flex“ (die Muskeln anspannen).', 'Er flext schon wieder mit seiner Uhr.', 'Er gibt schon wieder mit seiner Uhr an.', S, '', ''],
  ['Main Character', 'benimmt sich wie die Hauptfigur', 'Jemand tut so, als drehe sich alles um ihn. Kann bewundernd oder spöttisch gemeint sein.', 'Sie läuft mit Kopfhörern durch den Regen, voll Main Character.', 'Sie läuft mit Kopfhörern durch den Regen, als wäre sie die Hauptfigur in einem Film.', S, '', ''],
  ['Era', 'Lebensphase mit einem Motto', 'Nach den Schaffensphasen von Popstars. Man ist „in seiner … Era“.', 'Ich bin gerade in meiner Früh-ins-Bett-Era.', 'Ich bin gerade in einer Phase, in der ich früh schlafen gehe.', S, '', ''],
  ['Vibe', 'Stimmung, Ausstrahlung', 'Das Gefühl, das ein Ort, ein Mensch oder ein Moment vermittelt.', 'Das Café hat einen guten Vibe.', 'Das Café hat eine angenehme Stimmung.', S, '', ''],
  ['Lore', 'Vorgeschichte einer Person', 'Eigentlich die Hintergrundgeschichte einer Spielwelt. Übertragen auf Menschen und Freundeskreise.', 'Dass er mal in Kanada gewohnt hat, ist tiefe Lore.', 'Dass er einmal in Kanada gewohnt hat, gehört zu seiner wenig bekannten Vorgeschichte.', S, '', ''],

  // --- Netz & Gaming ---
  ['Ragebait', 'Inhalt, der absichtlich wütend machen soll', 'Von „rage“ (Wut) und „bait“ (Köder). Empörung bringt Kommentare und damit Reichweite.', 'Reg dich nicht auf, das Video ist reiner Ragebait.', 'Reg dich nicht auf, das Video soll nur absichtlich provozieren.', N, 2026, ''],
  ['Ratio', 'die Antwort bekommt mehr Zuspruch als der Beitrag', 'Wer „geratioed“ wird, hat die Mehrheit gegen sich.', 'Sein Kommentar hat tausend Likes mehr, Ratio.', 'Sein Kommentar hat tausend Zustimmungen mehr, die Mehrheit ist gegen den ursprünglichen Beitrag.', N, '', ''],
  ['canceln', 'jemanden öffentlich fallen lassen', 'Nach einem Fehltritt wird jemand boykottiert und gemieden.', 'Nach dem Video wurde der Streamer gecancelt.', 'Nach dem Video haben sich viele öffentlich von dem Streamer abgewandt.', N, '', ''],
  ['triggern', 'eine heftige negative Reaktion auslösen', 'Aus der Psychologie. Umgangssprachlich für alles, was jemanden aufregt.', 'Mich triggert es, wenn Leute laut kauen.', 'Es regt mich auf, wenn Leute laut kauen.', N, '', ''],
  ['gaslighten', 'jemanden so manipulieren, dass er an sich zweifelt', 'Nach dem Film „Gaslight“. Dem anderen wird eingeredet, seine Wahrnehmung sei falsch.', 'Er gaslightet sie und behauptet, das habe er nie gesagt.', 'Er redet ihr ein, sie bilde sich das ein, und behauptet, das habe er nie gesagt.', N, '', ''],
  ['yappen', 'ununterbrochen reden', 'Von engl. „to yap“ (kläffen). Viel reden, ohne viel zu sagen.', 'Sie yappt seit einer Stunde über ihren Urlaub.', 'Sie redet seit einer Stunde ohne Pause über ihren Urlaub.', N, '', ''],
  ['glazen', 'jemanden übertrieben loben', 'Aus dem US-Slang. Wer glazt, schleimt.', 'Hör auf, den Lehrer so zu glazen.', 'Hör auf, dem Lehrer so zu schmeicheln.', N, '', ''],
  ['dissen', 'beleidigen, schlechtmachen', 'Von engl. „disrespect“. Aus dem Rap.', 'Er hat mich vor allen gedisst.', 'Er hat mich vor allen beleidigt.', N, '', ''],
  ['FOMO', 'Angst, etwas zu verpassen', 'Abkürzung für „Fear of Missing Out“.', 'Ich geh nur wegen FOMO mit auf die Party.', 'Ich gehe nur mit auf die Feier, weil ich Angst habe, etwas zu verpassen.', N, '', ''],
  ['Fanum Tax', 'Freunden etwas vom Essen wegnehmen', 'Nach dem Streamer Fanum, der seinen Freunden „Steuern“ vom Essen abzieht.', 'Zwei Pommes für mich, Fanum Tax.', 'Zwei Pommes für mich, die nehme ich mir einfach von deinem Teller.', N, '', ''],
  ['locked in', 'voll konzentriert', 'Man ist „eingerastet“ und lässt sich nicht ablenken.', 'Morgen ist die Klausur, ich bin locked in.', 'Morgen ist die Klausur, ich bin voll konzentriert.', N, '', ''],
  ['grinden', 'ausdauernd für etwas schuften', 'Aus dem Gaming: dieselben Aufgaben wiederholen, um aufzusteigen.', 'Ich grinde gerade für den Führerschein.', 'Ich arbeite gerade ausdauernd auf den Führerschein hin.', N, '', ''],
  ['carrien', 'eine Gruppe allein zum Erfolg tragen', 'Von engl. „to carry“. Einer leistet die Arbeit für alle.', 'Sie hat die ganze Gruppenarbeit gecarriet.', 'Sie hat die gesamte Gruppenarbeit praktisch allein gemacht.', N, '', ''],
  ['AFK', 'gerade nicht da', 'Abkürzung für „away from keyboard“.', 'Bin kurz AFK, Essen ist fertig.', 'Ich bin kurz weg, das Essen ist fertig.', N, '', ''],
  ['Para', 'Geld (aus dem Türkischen)', 'Türkisch für „Geld“. Über Deutschrap verbreitet.', 'Ich hab diesen Monat kein Para mehr.', 'Ich habe diesen Monat kein Geld mehr.', N, '', ''],
  ['chillen', 'entspannen, abhängen', 'Von engl. „to chill“. „Chill mal“ heißt: Beruhige dich.', 'Wir chillen heute einfach bei mir.', 'Wir entspannen uns heute einfach bei mir.', N, '', ''],
  ['woke', 'wachsam für Diskriminierung', 'Ursprünglich positiv aus der US-Bürgerrechtsbewegung. Heute oft spöttisch für übertrieben empfundene Korrektheit.', 'Er nennt alles „woke“, was ihm nicht passt.', 'Er bezeichnet alles als übertrieben politisch korrekt, was ihm nicht passt.', N, '', 'oft abwertend gebraucht'],

  // --- Ergaenzt nach Abgleich mit den Auswahllisten zum Jugendwort des Jahres ---
  ['Gommemode', 'unbesiegbar, unendlich stark', 'Nach dem Minecraft-YouTuber GommeHD: Im „Gommemode“ ist man unverwundbar.', 'Nach drei Kaffee bin ich im Gommemode.', 'Nach drei Kaffee fühle ich mich unbesiegbar.', N, 2022, ''],
  ['SIU', 'Jubelruf nach einem Erfolg', 'Der Torjubel von Cristiano Ronaldo („Siuuu“). Wird gerufen, wenn etwas gelingt.', 'Eins in Mathe, SIUUU!', 'Eine Eins in Mathe, hurra!', R, 2022, ''],
  ['YOLO', '„man lebt nur einmal“', 'Abkürzung für „You only live once“. Rechtfertigt leichtsinnige Entscheidungen, heute meist ironisch.', 'Ich buch den Flug einfach, YOLO.', 'Ich buche den Flug einfach, man lebt schließlich nur einmal.', R, 2012, 'meist ironisch'],
  ['Bae', 'Schatz, Lieblingsmensch', 'Aus dem US-Slang, vermutlich von „babe“. Für Partner oder den besten Freund.', 'Ich geh heute mit Bae ins Kino.', 'Ich gehe heute mit meinem Schatz ins Kino.', L, 2016, ''],
  ['fly sein', 'besonders abgehen, beeindrucken', 'Aus dem US-Hip-Hop. War Jugendwort des Jahres, im Alltag kaum verbreitet.', 'Der DJ gestern war richtig fly.', 'Der DJ gestern war richtig beeindruckend.', B, 2016, 'veraltet'],
  ['napflixen', 'beim Film ein Nickerchen machen', 'Aus engl. „nap“ (Nickerchen) und Netflix.', 'Ich hab die ganze Serie nur genapflixt.', 'Ich bin bei der ganzen Serie eingeschlafen.', N, 2017, 'veraltet'],
  ['tinderjährig', 'alt genug für die Dating-App Tinder', 'Wortspiel aus „Tinder“ und „minderjährig“.', 'Mit 18 bist du endlich tinderjährig.', 'Mit 18 bist du endlich alt genug für Tinder.', L, 2017, 'veraltet'],
  ['Nein Pascal, ich denke nicht', 'spöttische Absage an einen dummen Vorschlag', 'Zitat aus einer Reality-Sendung, das zum Meme wurde.', '„Schreiben wir den Test einfach ab?“ – „Nein Pascal, ich denke nicht.“', '„Schreiben wir den Test einfach ab?“ – „Ganz sicher nicht.“', R, 2024, ''],
  ['Macker', 'Typ, der sich aufspielt; auch: fester Freund', 'Altes Umgangswort, das in der Auswahl 2026 wieder auftauchte. Je nach Ton abfällig oder neutral.', 'Ihr neuer Macker hält sich für den Größten.', 'Ihr neuer Freund hält sich für den Größten.', P, 2026, 'Bedeutung nicht eindeutig'],
  ['Süper', 'betont lässiges „super“', 'Scherzhafte Aussprache von „super“. Stand in der Auswahl 2026.', 'Alles süper bei dir?', 'Alles in Ordnung bei dir?', B, 2026, 'Bedeutung nicht eindeutig'],
]

/** Diese Woerter kamen erst mit Version 2 der Startliste dazu. */
export const NEU_IN_V2 = new Set([
  'Gommemode', 'SIU', 'YOLO', 'Bae', 'fly sein', 'napflixen', 'tinderjährig',
  'Nein Pascal, ich denke nicht', 'Macker', 'Süper',
])

// Woerter, die (fast) dasselbe bedeuten. Bei Multiple Choice taugen sie nicht
// als falsche Antwort fuereinander - die Frage haette sonst zwei Loesungen.
const AEHNLICH = [
  ['Digga / Digger', 'Bro / Brudi', 'Bratan', 'Akh / Akhi', 'Dawg', 'Kerl*in', 'Bre', 'Lan'],
  ['Habibi', 'Bae', 'Crush'],
  ['lit', 'stabil', 'tuff', 'Peak', 'Gute Käse', 'Süper', 'fly sein'],
  ['wack', 'bodenlos'],
  ['cringe', 'Ohio'],
  ['wild / wyld', 'Sheesh', 'das crazy'],
  ['Lauch', 'Opfer', 'Kek', 'Dulli', 'Noob', 'Bot', 'Geringverdiener'],
  ['same', 'Mood', 'real', 'isso', 'Rede!'],
  ['fr', 'no cap', 'Wallah'],
  ['safe', 'bet'],
  ['Simp', 'Pick Me'],
  ['Drip', 'Fit'],
  ['Aura', 'Vibe'],
  ['Aura Farming', 'flexen', 'Main Character'],
  ['Sigma', 'Gigachad', 'Macker'],
  ['Boomer', 'Unc'],
  ['skibidi', '67'],
  ['Slay', 'ate', 'Mashallah'],
  ['Hölle nein', 'Nein Pascal, ich denke nicht'],
  ['GOAT', 'Gommemode'],
]

/** Wort -> aehnliche Woerter, mit Semikolon getrennt (wie in der Spalte "Aehnlich"). */
export const AEHNLICH_ZU = new Map<string, string>()
for (const group of AEHNLICH) {
  for (const term of group) {
    const others = group.filter((t) => t !== term)
    AEHNLICH_ZU.set(term, [...(AEHNLICH_ZU.get(term)?.split('; ') ?? []), ...others].join('; '))
  }
}

/** Zeilen fuer das Sheet: ID vorangestellt, "Aehnlich" angehaengt. */
export const JUGENDWOERTER = WOERTER.map((row, index) => [index + 1, ...row, AEHNLICH_ZU.get(row[0]) ?? ''])
