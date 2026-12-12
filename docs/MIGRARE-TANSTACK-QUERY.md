# Migrarea pe TanStack Query: ce s-a făcut și ce rămâne

Stare la 11 decembrie 2026. Commit-uri: `c1a0021` (lotul 1), `1acc44e` (lotul 2), `67c8f1a` (lotul 3: Cont, Jurnal,
Rapoarte, Școli, Culegere, Calendar), `b4c2751` (lotul 4: Lecțiile EN, Exersarea pe capitol, Conținut, Directorul:
clasa), `8b11b51` (lotul 5: Recapitularea zilnică, Simulările, Foile de formule), `bf74dc3` (lotul 6: Scanarea
foilor, „Din poze (AI)”, paginile de tipărit, editorul de clase, Planul EN), `f95c987` (lotul 7: meniul: contoarele
de lângă linkuri, clopoțelul, căutarea Ctrl+K), `2a55098` (lotul 8: cardurile de pe Elevi, clasamentul clasei,
caietul de greșeli văzut de profesor și de părinte) `8bf7db8` (lotul 9: secțiunile de pe Acasă profesor, pagina elevului și
pagina clasei, consumul AI, data EN) `d8a0194` (lotul 10: comutatoarele de pe test și patru dialoguri) `0e23b18` (lotul 11: ultimele componente) `1a8d4f9` (lotul 12: rezultatele și rapoartele, primele 6 fișiere de pe
`useCached`) `6da38a3` (lotul 13: partea elevului: Progresul, Capitole EN, Caietul de greșeli, Raportul săptămânal,
„La ce stau prost?”, estimarea EN) `8e50a63` (lotul 14: profesorul: Pe capitole, Statistici test, Vezi ca elev,
Fișa elevului, Greșeli tipice) `cbe48a7` (lotul 15: părintele, directorul, anunțurile, calendarul săptămânii, rapoartele
trimise) și lotul 16 (Corectura și Mesaje pe chei pe domenii; `lib/useCached.ts` șters). Migrarea e încheiată.

## Ce ai tu de făcut

Nimic de scris în cod. Lista de mai jos e munca rămasă pentru Claude, în loturi de câte 5–6 pagini; fiecare lot
iese ca un commit separat, cu testele lui. Tu decizi doar:

- nu mai e niciun lot de făcut; ce rămâne scris de mână are motivul la „Nu le mutăm”;
- după fiecare deploy, te uiți în aplicație la paginile din lotul acela (se încarcă, iar la întoarcere apar imediat).

## Ce e gata

- Un singur cache pentru tot tab-ul (`frontend/src/lib/queryClient.ts`): datele sunt „proaspete” 30 de secunde,
  o reîncercare doar după o eroare de server sau de rețea (un refuz 401/403/404 nu se mai cere încă o dată: o funcție
  oprită răspunde la fel și a doua oară), reîmprospătare când revii în tab. Se golește la autentificare și la ieșirea din cont.
- După orice salvare reușită (POST, PUT, PATCH, DELETE), tot ce e în cache se marchează „vechi” fără nicio cerere;
  pagina deschisă după aceea arată imediat ce avea, apoi cere din nou de la server.
- `useCached` nu mai există (lotul 16): `clearCached` (la autentificare și ieșire) e în `lib/queryClient.ts`.
- Cheile pe domenii: `frontend/src/lib/queryKeys.ts`. Hook-urile: `frontend/src/lib/queries.ts`.
- Pagini mutate pe hook-uri: Acasă (profesor și elev), Teste (cu editorul de test), Teme, Testele elevului, Elevi,
  Banca de întrebări, Capitole EN, Clase; din lotul 3: Cont, Jurnal (cu „Mai vechi” prin `useInfiniteQuery`: toate
  paginile deschise rămân în cache), Rapoarte, Școli, Culegere, Calendar; din lotul 4: lecția EN (elev) și editorul
  ei (profesor), Legături automate (cu ciornă până la „Salvează”), Exersarea pe capitol, Conținut (clasă → carte →
  capitol, fiecare nivel în cache), Directorul: clasa; din lotul 5: Recapitularea zilnică (coada e o sesiune),
  Simulare EN și autocorectarea (punctajele pornesc de la zero pe altă lucrare), Fișa de formule (nota salvată intră și
  în cache) și „Repetă” (sesiune); din lotul 6: Scanarea foilor, „Din poze (AI)” (citirea se urmărește cu
  `refetchInterval` până e gata, și după o verificare eșuată), cele 4 pagini de tipărit (citite o dată), editorul de
  clase (cărți, capitole, exerciții: aceleași chei ca la Conținut) și Planul EN (același cache cu Acasă); din lotul 7:
  meniul. Contoarele de lângă linkuri (corectură, conturi de aprobat, note noi, mesaje) și numărul de pe clopoțel nu
  se mai cer la fiecare schimbare de pagină, ci doar când sunt mai vechi de 30 s sau după o salvare; o pagină care
  schimbă un număr (Corectură, rezultatul deschis, o conversație citită) trimite `NAV_COUNTS_CHANGED` și numărul se
  cere imediat. Contorul de corectură și conturile de aprobat au aceleași chei ca pe Acasă (o singură cerere).
  Căutarea Ctrl+K ia testele, elevii și capitolele din cache-ul paginilor și le cere din nou cât e deschisă, dacă
  sunt vechi (un test făcut între timp se găsește); din lotul 8: conturile de aprobat de pe Elevi (aceeași listă ca
  meniul și Acasă: un cont aprobat dispare din toate trei deodată; rolul ales pe rând e o ciornă peste listă),
  invitațiile pentru profesori, comutatorul de clasament al clasei (valoarea salvată intră în cache), caietul de
  greșeli al elevului văzut de profesor și rezumatul lui pentru părinte; din lotul 9: „Elevii întreabă «De ce am
  greșit?»” și întrebările fără răspuns din lecții (tăcute când funcția e oprită), anunțurile profesorului pentru
  clasă (unul trimis, modificat sau șters intră în cache), „Ce are de îmbunătățit” și planul elevului pe pagina lui
  (un capitol pus în plan intră în cache; lista de capitole e cea de la Capitole EN), consumul AI din Jurnal și data
  EN (ciornă peste data salvată, regula 6); din lotul 10: comutatoarele de pe test („Ordine diferită la fiecare
  elev”, „Propuneri AI automate”: valoarea salvată intră în cache), „Din șablon” și „Invită elevi” (un șablon șters,
  un link generat sau oprit intră în cache), „Temă diferențiată” (capitolele EN din cache-ul paginilor) și „Test
  asemănător” (propunerea se citește o dată cât e deschis dialogul, regula 7; alegerile profesorului sunt o ciornă
  peste ea, regula 6); din lotul 11: „Pe elevi” din statisticile testului, lecția scrisă a capitolului (o modificare
  sau o aprobare intră în cache), ☆ de la formulele din lecție (aceeași fișă ca „Fișa mea de formule”), 2FA din Cont,
  caseta „Nu înțeleg…” a elevului (cerută o dată, nu la fiecare pagină; din nou când se deschide) și capitolele din
  filtrul băncii de întrebări; din lotul 12: rezultatul lucrării (al elevului și al copilului, văzut de părinte),
  raportul simulării, rezultatul temei diferențiate pe niveluri, raportul trimis părintelui și Planul EN al copilului
  (numele copilului vine din lista părintelui deja încărcată pe Acasă); din lotul 13: Progresul (insignele și
  obiectivul zilnic sunt aceeași intrare ca pe Acasă), Capitole EN (aceeași listă de capitole ca la profesor),
  „La ce stau prost?” (o singură intrare pentru Progres și Capitole EN), estimarea EN și ținta (ținta elevului e
  aceeași intrare ca pe Acasă), Caietul de greșeli (taburile pe cheia lor; „Nerezolvate” e numărul de pe Acasă) și
  Raportul săptămânal (al elevului e aceeași intrare ca cardul de pe Acasă); din lotul 14: Pe capitole (fiecare parte
  pe cheia ei; numele clasei din lista claselor), Statistici test, Vezi ca elev (aceeași intrare ca editorul de test:
  deschisă din editor apare imediat), Fișa elevului, catalogul „Greșeli tipice” și listele de greșeli tipice ale
  clasei, ale elevului, ale copilului și ale profesorului despre un elev. Etichetarea din statistici își citește încă
  singură catalogul, împreună cu etichetele testului; din lotul 15: Acasă părinte, Fișa copilului (numele din lista
  părintelui deja încărcată; hărțile, insignele și „De lucrat acum” pe cheile lor), Acasă director, anunțurile văzute
  de elev și părinte (un anunț citit intră în cache înainte de răspunsul serverului), „Săptămâna asta” (aceeași
  intrare ca pagina Calendar pentru aceleași zile) și rapoartele trimise.

## Reguli pentru paginile care urmează

1. Hook-ul nou intră în `lib/queries.ts` (nu în `lib/api/<domeniu>.ts`): testele fac mock pe `@/lib/api`, iar un
   hook pus în fișierul domeniului ar chema funcția reală, nu mock-ul.
2. Cheia intră în `lib/queryKeys.ts`, în grupul domeniului (`quizzes`, `classes`, `student`...).
3. În pagină: dispar `useState` + `useEffect` de încărcare; „se încarcă” = `isPending` → `<LoadingCards />`.
4. După o salvare: `useRefresh()(cheile schimbate)`, sau `client.setQueryData(...)` pentru o schimbare pe loc.
   `useSave` (useMutation) doar unde se potrivește; altfel rămân handler-ele cu mesajele lor de eroare.
5. Testul paginii randează cu `renderWithQuery` (`frontend/src/test/query.tsx`): un client nou la fiecare randare.
   Un test care randează de două ori și așteaptă date noi de la server pică altfel.
6. Un formular care pornește din datele încărcate (`useState(data.x)`) nu se actualizează când vin date noi: după
   salvare, scrie valoarea salvată și în cache (`setQueryData`), altfel la întoarcere apare valoarea veche. Pentru
   câmpuri editate înainte de salvare: o ciornă locală (`draft ?? data`), golită după salvare.
7. O sesiune în desfășurare (o rundă de exersare, o recapitulare pornită) nu se cere din nou sub elev:
   `staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: false`.
   O rundă nouă = o cheie nouă (de ex. `practice.round(capitol, runda)`), nu o reîmprospătare. Opțiunile stau o
   singură dată în `lib/queries.ts` (`SESSION`); când pagina însăși cere din nou (capătul cozii), `refetch()`.
   Sesiunea are cheia ei, separată de numărul afișat pe Acasă (`student.reviewSession` față de `student.review`).
   O pagină de tipărit e tot o citire o singură dată (`usePrintData`): deschide dialogul de tipărire când sosesc
   datele, așa că o reîmprospătare la întoarcerea din dialog ar tipări din nou.
8. Ceva ce se urmărește până se termină (o citire AI): `refetchInterval` care întoarce `false` când e gata, nu un
   `setTimeout` scris de mână. Un număr care se urmărește cât timp tab-ul e vizibil (clopoțelul): `refetchInterval`
   fix; TanStack nu cere nimic într-un tab ascuns. Excepție: o citire AI pornită dintr-un dialog, al cărei răspuns
   doar umple o dată formularul (baremul), rămâne o buclă scrisă de mână (vezi „Nu le mutăm”).
9. Ceva afișat pe toate paginile (meniul): `useCountsFollowPages(pathname, chei)` din `lib/queries.ts` cere din nou la
   schimbarea paginii doar ce e vechi și reacționează la `NAV_COUNTS_CHANGED`. Cheile se țin într-o constantă din
   afara componentei, ca efectul să nu ruleze la fiecare randare.
10. O secțiune care tace când funcția e oprită (403/404) și spune doar o eroare de server sau de rețea:
   `kind = query.isError ? errorKind(query.error) : null`, `failed = !query.isFetching && (kind === 'server' ||
   kind === 'offline')`, iar lista e `[]` la orice eroare. Clientul nu reîncearcă refuzurile, deci o funcție oprită
   costă o singură cerere.

## Ce rămâne

### Pagini care încă încarcă manual (0)

Toate paginile au trecut. Lotul 7 propus: meniul (`AppShell`, `NotificationBell`, `CommandPalette`), cerut pe fiecare
pagină.

- [x] Lecțiile EN — `EnChapterPage`, `AdminEnChapterPage`, `AdminEnChapterSlotsPage` (lotul 4)
- [x] Exersarea pe capitol — `ChapterPracticePage` (lotul 4)
- [x] Conținut — `ContentBrowserPage` (lotul 4)
- [x] Directorul: clasa — `PrincipalClassPage` (lotul 4)
- [x] Recapitularea zilnică — `ReviewPage` (lotul 5)
- [x] Simulările — `SimulationIntroPage`, `SimulationSelfGradePage` (lotul 5)
- [x] Foile de formule — `FormulaSheetPage`, `FormulaDrillPage` (lotul 5)
- [x] Scanarea foilor — `AdminPaperScanPage` (lotul 6)
- [x] „Din poze (AI)” — `AdminAiImportPage` (lotul 6)
- [x] Paginile de tipărit — `PrintTestPage`, `PrintReportsPage`, `FormulaSheetPrintPage`, `MistakeNotebookPrintPage` (lotul 6)
- [x] Clase, editorul profesorului — `AdminContentPage`: cărțile, capitolele, exercițiile (lotul 6; lista claselor din lotul 2)
- [x] Planul EN — `StudyPlanPage` (lotul 6)

### Componente care încă încarcă manual (0)

Gata: meniul (lotul 7), cardurile lotului 8, secțiunile lotului 9, comutatoarele și dialogurile lotului 10 și, din
lotul 11, `QuizStudentsPanel`, `WrittenLessonSection`, `FormulaStarProvider` (în `FormulaCard`), `TwoFactorSection`,
`StudentTutorBox` și lista de capitole din `QuestionBankBrowser`. Anunțurile văzute de elev și părinte
(`AnnouncementsStrip`, `AnnouncementsList`) au trecut în lotul 15. Rămân scrise de mână,
cu motivul la „Nu le mutăm”: `IdleSessionGuard`, `GradeByItem`, `BaremDialog`, `QuestionBaremReader`, căutarea din
`QuestionBankBrowser` și `PushOptInCard`.

### Corectura și Mesaje (lotul 16)

Corectura (`AdminGradingPage`) și Mesaje (`MessagesPage`) își țin singure lista (pagini „Mai vechi” adăugate la coadă,
rânduri schimbate pe loc după o corectare, Mesaje cerute din nou la 30 de secunde). Le-am lăsat starea proprie și am
mutat doar locul unde lista se păstrează între vizite: `readStored`/`writeStored` din `lib/queryClient.ts`, pe cheile
`grading.queue(status)` și `messages.conversations(filter)`. Coada „De corectat” e aceeași intrare pe care o citesc
Acasă profesorului și cifra din meniu (`useGradingQueue`), deci o lucrare corectată dispare și de acolo imediat.
`writeStored` nu scrie nimic dacă între timp s-a ieșit din cont (`cacheGeneration`). Nu le-am trecut pe
`useInfiniteQuery`: ar însemna rescrierea paginilor cu cele mai multe stări (corectură cu salvări pe loc, anulare,
treci la următoarea), pentru niciun câștig vizibil.

## Nu le mutăm

- Login, înregistrare, confirmarea emailului, încărcarea foii din link: sunt fluxuri cu un singur token, nu au ce
  ține în cache.
- Live (`LivePlayerPage`, `LivePresenterPage`): datele vin pe SSE, în timp real.
- `TakeQuizPage` rămâne la final: are coada lui offline pentru răspunsuri, iar un test în desfășurare se citește
  mereu de la server.
- `IdleSessionGuard`: nu încarcă date, urmărește sesiunea.
- `GradeByItem` (corectarea pe întrebări): e o sesiune de corectare. Lucrările se citesc o dată, apoi se schimbă pe
  loc la fiecare punctaj salvat; o copie mai veche din cache, arătată întâi, ar putea afișa punctaje deja schimbate.
  Propunerile AI ale lucrării deschise au regulile lor (cel mult trei încercări, niciuna după un refuz).
- `BaremDialog` și `QuestionBaremReader`: urmăresc o citire AI pe care profesorul tocmai a pornit-o. Răspunsul umple
  o singură dată formularul (sau îl dă paginii), apoi dialogul se închide: nu rămâne nimic de ținut în cache, iar
  bucla lor se oprește după câteva verificări eșuate la rând.
- Căutarea din `QuestionBankBrowser`: pornește la 300 ms după ce profesorul se oprește din scris și dă rezultatele
  paginii care a deschis-o (de exemplu dialogul „Adaugă din bancă”). Doar lista de capitole a filtrului e în cache.
- `PushOptInCard`: întrebarea vine din browser (permisiunea pentru notificări, abonamentul push al dispozitivului);
  ce cere de la server e doar un semn că are rost să apară.
