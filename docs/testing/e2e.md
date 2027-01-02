# Teste E2E (Selenium)

Cel mai simplu: `.\test.ps1 -Browser` din `math-lms/` ([TESTING.md](../TESTING.md)) pornește singur tot ce urmează, pe o bază separată.

Rulate de mână, cer stack-ul pornit și datele de test din `setup.md`.

### Teste E2E (Selenium, Chrome) — `@Tag("e2e")`

Rulează într-un browser real împotriva stack-ului **deja pornit** (secțiunea A: Postgres + Redis,
backend `:8080`, Vite `:5173`) și a conturilor seed din secțiunea B. Sunt excluse din `./mvnw test`
și din CI-ul de la fiecare push (au workflow-ul lor, vezi mai jos); local se rulează explicit, din `backend/`:

```bash
./mvnw test "-Dgroups=e2e" "-DexcludedGroups="                    # toate
./mvnw test "-Dgroups=e2e" "-DexcludedGroups=" "-Dtest=QuizFlowE2eTest"   # doar fluxul complet
./mvnw test "-Dgroups=e2e" "-DexcludedGroups=" "-De2e.headless=false"     # Chrome vizibil, ca să urmărești
```

**Testele cu email (Mailpit).** Înregistrarea, confirmarea, parola uitată, exportul și ștergerea contului citesc linkurile
din emailuri dintr-un inbox fals, Mailpit. Fără el, aceste teste sunt sărite (nu picate). Ca să ruleze:

```powershell
docker compose --profile e2e up -d mailpit        # inboxul: http://localhost:8025
cd backend
$env:SMTP_HOST='localhost'; $env:SMTP_PORT='1025'; $env:SMTP_USER='e2e@mathlms.test'; $env:SMTP_PASS='e2e'; .\mvnw.cmd spring-boot:run
```

`PageCrawlE2eTest` cere și `$env:PRIVACY_OPERATOR='Test E2E'; $env:PRIVACY_CONTACT='e2e@mathlms.test'`: fără ele, formularul de
acord avertizează că nu e completat numele celui care răspunde de date, iar testul vede avertismentul ca pe o eroare.

**Testele cu baza de date.** O lucrare predată acum o lună și desenele unei lecții nu se pot face din aplicație, iar
întrebările asemănătoare le calculează tutorul noaptea, așa că patru teste (`EarlierQuestionsE2eTest`, `LessonDrawingsE2eTest`,
`SimilarPracticeE2eTest` și „Am ghicit” din `DailyReviewE2eTest`) le scriu direct în bază (`TestDatabase`). Fără `-De2e.dbUrl` sunt sărite. Pe GitHub rulează mereu; `docker-compose.e2e.yml` deschide baza pe
`localhost:54329`, doar pe calculatorul respectiv. Local, cu parola bazei de test în `E2E_DB_PASSWORD`:

```bash
./mvnw test "-Dgroups=e2e" "-DexcludedGroups=" "-De2e.dbUrl=jdbc:postgresql://localhost:54329/mathlms"
```

Variabilele din fereastră bat `backend/.env`, deci backend-ul pornit așa trimite tot spre Mailpit, nu spre Gmail. Pentru
testarea de mână cu Gmail, pornește-l din nou fără ele. Fiecare test își face conturile lui, `e2e.<ce>.<număr>@mathlms.test`
(`newStudent` în `E2eBase`: o clasă „E2E invitatie …”, linkul ei, înscrierea, linkul de confirmare și acordul pe hârtie), iar
`deploy/dev-cleanup-e2e.sql` le șterge.

- Capitolul 1 din ghidul de testare: `LoginPageE2eTest` (tabul ales, metoda ținută minte, același refuz pentru parolă greșită
  și email inexistent, Înapoi după logout, rolul greșit trimis Acasă, 404, meniul fiecărui rol și bara de jos pe telefon),
  `PasswordChangeE2eTest` (Contul meu → Parola).
- Capitolul 2: `SignUpWithApprovalE2eTest` (linkul general → confirmare → „Cont în așteptare” → Aprobă, cu emailul care o spune / Respinge),
  `ClassSignUpE2eTest` (formularul refuză ce e greșit; cu linkul clasei intri direct în clasă, iar la prima conectare elevul
  de 16 ani își dă singur acordul, confirmat de profesor), `ConsentE2eTest` (sub 16 ani: cererea către părinte, răspunsul lui din email,
  confirmarea profesorului, acordul retras de părinte sau de elev, fiecare pas cu emailul lui; acordul pe hârtie, notat de profesor), `TeacherInviteE2eTest`
  (invitație de profesor, aprobare, link folosit și revocat), `ParentInviteE2eTest` (Invită părintele; Leagă, „✓ Legat de …”,
  Schimbă), `PasswordResetE2eTest`, `ExportAndErasureE2eTest` (ZIP-ul cu `manifest.json`, ștergerea elevului și a părintelui).
- Capitolul 3: `ClassesAndContentE2eTest` (clasă adăugată și editată, elevi adăugați din „Adaugă sau scoate elevi”, „Selectează tot”,
  Scoate; elevul vede doar clasele lui; carte → capitol → exerciții cu LaTeX randat, editare și ștergere, „Vezi soluția” la elev;
  ștergerea refuzată, cu motiv, pentru clasa cu elevi, cartea cu capitole și capitolul cu exerciții; pe telefon fără scroll
  lateral), `ClassTeacherE2eTest` (Mailpit: profesor nou cu „Primii pași (0 din 4)”, clasa dată cu „Schimbă profesorul” devine
  a lui, „(1 din 4)”, iar alt profesor n-o vede). Cărțile lor se numesc „E2E carte …” și le șterge tot `dev-cleanup-e2e.sql`.
- Capitolul 4: `QuizEditorE2eTest` (11 teste: „Adaugă test” cu clasa, capitolul, „1 încercare” implicit și exersarea → ciornă;
  grilă cu b) corectă, rezolvare, 2 indicii și capitol EN; grila fără răspuns corect blochează „Publică” cu „Grila 1 nu are
  răspunsul corect”, iar o variantă goală nu se salvează; răspuns numeric `3/4` (textul refuzat); întrebare cu rezolvare cu
  a) 2 p + b) 4 p = 6 p și figura sub enunț; „Ce greșeală ascunde” pe varianta greșită; Mută mai sus / jos, Duplică, Șterge
  întrebarea; „Vezi ca elev” fără încercare; Depublică spune „1 elev lucrează acum la el”, Copiază → „(copie)” ciornă; testul
  dat e blocat și oferă „Copiază și editează”; „Creează test din capitol”). Testele lor se numesc „E2E editor …” (și copiile
  „… (copie)”), le șterge `dev-cleanup-e2e.sql`.
- Capitolul 5: `StudentTakesTestE2eTest` (7 teste, fiecare cu un elev nou prin Mailpit: ecranul de reluare „Ai început deja
  testul: ai răspuns la 1 din 2 întrebări” + „Continuă testul”; „Încercarea 1/2 din 3”, „Lucrarea ta se corectează.”, „Ai
  folosit toate încercările…”, „nota 10 cea mai mare din 3”; `0,75` și `3/4` notate corect; 5 poze maxim, a 6-a refuzată de
  server, fișierul text refuzat; exersarea cu „Greșit — răspunsul corect e a)”, „De ce e greșit”, indiciile pe rând, lecția EN
  în tab nou și sub barem după poză; cronometrul de 1 minut: „mai ai 1 minut” la reluare și predare automată; „Urmează” pe
  Acasă). Testul cu cronometrul durează ~1,5 min și are tagul `slow` (îl sari cu `-DexcludedGroups=slow`). Testele se numesc
  „E2E elev …”, lecția EN „E2E<cifre>”; le șterge `dev-cleanup-e2e.sql`.
- Capitolul 6: `AssignmentsE2eTest` (9 teste, elevi și profesori noi prin Mailpit: tema pornește încercările de la zero chiar cu
  o lucrare veche în corectare; Acasă la profesor „1 / 2 predate” și „Lipsește: …”, click → lista temei deschisă; predată după
  termen → „cu întârziere 1” la profesor și „Predată cu întârziere” la părinte; filtrele „Deschise” / „Cu termen depășit” și
  „Șterge tema” din ⋯; „Scutește de temă” → „Scutit”, „scutiți 1”, elevul scutit nu mai are tema, colegul o are; „+1 încercare”
  și „+50 %” doar pentru elevul ales: el vede „Încercarea 2 din 2” și 15 minute, colegul „Ai folosit toate încercările…” și
  10 minute; „Trimite reminder” de pe Acasă → „Reminder trimis: 1 elev și 1 părinte.”, email + clopoțel „Termen aproape: …”
  doar celui care n-a predat (nu celui care a predat, nici celui scutit) și email părintelui lui; tema programată din
  „Dă o temă” → „Programată · apare …”, elevul n-o are înainte, o are după, iar clopoțelul sună „Temă nouă: …”; din ⋯
  „Schimbă termenul”, „Mută data apariției” (după termen e refuzată: „Tema trebuie să apară înainte de termen.”) și
  „Dă-o acum”). Serverul nu primește un termen în trecut (nici la mutare: „Termenul trebuie să fie în viitor”), așa
  că tema întârziată primește un termen peste câteva secunde și testul așteaptă să treacă. Tema programată apare la minut
  fix și jobul care o anunță rulează o dată pe minut, deci testul ei durează ~2 min și are tagul `slow`. Testele se numesc
  „E2E teme …”.
- Lotul 2, Comunicare: `CommunicationE2eTest` (6 teste, conturi noi prin Mailpit). Un anunț cu „Trimite și pe email” ajunge în
  inboxul elevului și al părintelui, cel nebifat rămâne doar în aplicație. Profesorul scrie din „Mesaj nou” elevului
  și părintelui, fiecare mesaj cu o poză, iar elevul și părintele o văd încărcată. „Primește mesaje de la părinți” e pornit
  la un profesor nou, deci părintele îi scrie; debifat, „Mesaj nou” nu-i mai arată profesorului părintele, nici părintelui
  profesorul („Nu ai încă persoane disponibile pentru mesaje.”), iar în conversația veche părintele citește „Profesorul nu
  primește acum mesaje de la părinți.”; bifat la loc, mesajul pleacă. Anunț cu „Data evenimentului” azi la 12:00: la
  profesor „în calendar: …” și „citit de 0 din 2”; elevul și părintele îl văd pe Acasă cu data, „Am citit” îl scoate de pe
  Acasă și în Anunțuri e „Citit ✓”, iar în Calendar apare „Anunț: …” (la părinte „<copil> · Anunț: …”); apoi profesorul
  vede „citit de 2 din 2”. „De ce am greșit?” e scos deocamdată din rezultat (cererea trece prin API) → la profesor pe Acasă „Elevii întreabă „De ce am greșit?””
  → Statistici, tabul „Pe întrebări” → „1 elev a întrebat …” → „Ce greșeală ascunde?” → elevul vede explicația sub „De ce
  e greșit”. Un părinte cu doi copii îi vede pe amândoi pe Acasă, iar `/parent/children/<id-ul altui copil>` arată eroarea,
  nu datele lui. Testul se numește „E2E comunicare …”. Rămân de mână termenele temelor și pașii planului în Calendar.
- Lotul 3, Urmărire: `TrackingE2eTest` (7 teste, conturi noi prin Mailpit, ~1,5 min). Statistici pe trei lucrări cu note
  știute dinainte (10, 5,50 și 1): media „nota 5,50”, „5 / 10 p · 50%”, distribuția, „Pe elevi” de la cel mai slab cu
  „Greșite: …”, „Pe întrebări” cu 67% / 33% și „cel mai greu”; „Schimbă răspunsul corect” → b) → „S-au schimbat 3 note.” și
  media devine „nota 7”. Clase → clasa → „Rezultate”: 100% / 50% / 0%, „Temă (1)” bifează doar elevul sub 50% (50% nu e sub),
  tema ajunge doar la el; „Descarcă notele” → Toate notele → CSV: BOM UTF-8, `;`, „5,50”, „Ștefan Țurcanu” întreg.
  Tabul „Rapoarte”: comentariul se salvează singur („Salvat”), previzualizarea arată nota și comentariul,
  „Trimite părinților” → rândul spune „Trimis …”, părintele îl deschide din clopoțel („Raport pentru ședința cu
  părinții”). „Test asemănător” din lucrarea corectată: întrebarea pierdută primește una din alt test al profesorului pe
  același capitol EN, testul ajunge doar la acel elev, iar după ce îl rezolvă lucrarea veche arată „s-a prins la 1 din 1
  întrebare” și comparația „2 → 1”. „Temă diferențiată”: 5 răspunsuri pe capitol dau nivelul (toate corecte = Nivel 3,
  toate greșite = Nivel 1), „Mută la nivelul 2” arată „(mutat)”, fiecare elev primește propriul test. După ce tema a fost
  dată, elevul mutat își rezolvă testul de nivel 2 corect: rândul temei arată „Predate 1/2”, iar „Rezultate pe niveluri”
  (`/admin/teme-diferentiate/<id>`) îl arată pe Nivel 2 cu „(mutat de tine)”, 100%, „media 100%” și „Data viitoare:
  nivelul 3”; celălalt e pe Nivel 3, „nepredată”, iar Nivel 1, rămas gol, nu mai apare. Aplicația nu are mutare după ce
  tema a fost dată (fiecare elev are deja testul nivelului lui), deci asta e tot ce se poate verifica. Testele se numesc
  „E2E urmarire …” (cele diferențiate „E2E urmarire … · <elev>”).
- Lotul 4, Examen EN: `EnExamE2eTest` (3 teste, conturi noi prin Mailpit, ~1 min). Adminul pune „Data EN” (azi + 70 de
  zile) pe pagina capitolelor EN („Salvat.”); profesorul pune un capitol EN de test în planul elevului, din pagina
  elevului („Pune în plan”); elevul intră din meniu („Progresul meu” → „Planul EN”), alege ținta „8,00”, iar planul arată
  „Ținta 8,00 · mai ai 70 de zile” și capitolul primul, „pus de profesor”. Lecția e pasul de mâine în Calendar („Plan EN:
  Lecție · …”); „Citește lecția” → „← Am citit, înapoi la plan” o bifează, iar din Calendar dispare. Părintele deschide
  planul din cardul copilului („Vezi planul”): același plan, fără niciun link. Simulare EN: banca profesorului (6 grile,
  6 cu număr, 6 probleme, câte 5 p), „Încep simularea”, predată goală → „Grilele sunt corectate; problemele așteaptă
  corectura.”, autoevaluare 5 p la prima problemă → „Nota 1,50”, „5 din 90 puncte”, „Îți mai rămân 1.”. „Data EN” e pusă
  la loc la final, oricum se termină testul. Testele se numesc „E2E examen …”; lucrarea simulării („Simulare EN · …”) e
  în clasa E2E și o șterge tot scriptul de curățenie. Rămâne de mână „Am verificat pagina”: paginile lecției complete le
  scrie doar serviciul tutor (AI), aplicația n-are cum să le creeze pentru un test.
- Lotul 5, Exersez: `PracticeE2eTest` (3 teste, conturi noi prin Mailpit, ~35 s). Caietul de greșeli (din meniu,
  „Exersez”): doar întrebarea greșită, cu „răspunsul tău” și „corect” (testul are o singură încercare, deci rezolvarea
  se vede), „De lucrat (1)”; nota elevului („Nota mea: …”); filtrul „Sursa” (Recapitulare → gol, Teste → greșeala);
  „Reîncearcă” corect o dată → „Corect! 1 din 2 — mai rezolv-o o dată, altă zi.”. Recapitulare: în ziua testului nu e
  nimic de recapitulat, dar „Încă 5 întrebări” dă cele două întrebări ale testului → „Ai mai exersat 2 întrebări în
  plus. Bravo!”. Fișa de formule: două formule scrise de elev („· a mea”), o notă salvată la ieșirea din câmp, ordinea
  („Mută mai sus”) păstrată după reîncărcare, „Scoate din fișă” + „Anulează” din mesaj, „Repetă (2)” → „Știu” de două
  ori → „Gata pe azi!”. Testele mele: 5 teste date (4 cu notă, unul care așteaptă nota la o problemă), căutarea după
  nume („1 din 5”), „Stare” (Așteaptă nota / Cu notă / Doar exersate → „Șterge filtrele”); Progresul meu arată doar
  cele 4 notate. Testele se numesc „E2E exersez …”; răspunsurile din recapitulare ale conturilor E2E le șterge tot
  scriptul de curățenie.
- Lotul 6, La clasă: `ClassroomE2eTest` (2 teste, conturi noi prin Mailpit, ~42 s). Live: proiectorul profesorului
  într-un browser, telefonul unui elev în al doilea browser, al doilea elev prin API. „Pornește la clasă” → codul →
  „Au intrat: 2”; o grilă (unul corect, unul greșit): când au răspuns toți, rezultatele apar singure („1 corecte”,
  câte 1 pe fiecare variantă), telefonul arată „Corect!”, iar după 5 s vine singură întrebarea următoare; o întrebare
  cu număr: „Răspunsul corect: 9 (1 din 2)”, „1 au scris 8”; „Încheie” → raportul („1/2 corecte”, 2/2 și 0/2 pe elevi)
  și „Sesiunea s-a încheiat. Mulțumim!” pe telefon. Pe hârtie: „Tipărește” în 2 variante cu cod QR → foile A și B,
  baremul cu literele corecte (variantele își amestecă opțiunile); un elev intră pe linkul codului QR al variantei A
  și bifează literele („Trimite lucrarea”), profesorul scanează lucrarea celuilalt („Scanez · B”, prima literă
  greșită) → „2 din 2 lucrări trimise”, iar notele ies 100% și 50%. Testul înlocuiește dialogul de tipărire al
  browserului cu o funcție goală. Testele se numesc „E2E la clasa …”.
- Lotul 7, lucruri mărunte: `SmallThingsE2eTest` (5 teste, conturi noi prin Mailpit, ~1 min).
  - „Salvează ca șablon” → „Test nou” → „Din șablon” (un șablon al profesorului își păstrează clasa; doar cele gata
    făcute din aplicație cer clasa); „Importă din text” cu previzualizarea („2 întrebări: 1 grilă, 1 cu rezolvare ·
    Total: 7 p”); „Din bancă” după cuvinte; „Șterge” din listă, cu întrebarea de confirmare.
  - „Amestecă întrebările” + „Numără ieșirile din test” la publicare: doi elevi primesc fiecare o reordonare a
    întrebărilor (nu amândoi ordinea profesorului); elevul iese de două ori din tab și vede „Ai ieșit din test de 2
    ori…”, iar profesorul vede la corectare „A ieșit din test de 2 ori cât a lucrat.” (ieșirea e simulată prin
    `visibilitychange`).
  - Corectura: 7 puncte și un comentariu, salvate singure; tabul închis și lucrarea deschisă din nou într-un tab nou:
    ambele sunt acolo, lucrarea nefinalizată.
  - Elevi (ca admin): căutarea după nume și filtrul „Clasa”, pagina elevului, Ctrl+K → numele unui elev → Enter →
    pagina lui, „Șterge elevul” (cu „Nu se poate anula.”) → dispare din listă și nu se mai poate conecta. Contul șters
    rămâne în bază ca tombstone anonim, cum îl lasă aplicația.
  - Elevul: „Aspect” → Întunecat + Text Mare, păstrate după reîncărcare; „Scrie pe ecran” → o linie trasă cu mouse-ul →
    „Gata” → o pagină a răspunsului.
  Testele se numesc „E2E unelte …” (șablonul păstrează titlul testului).
- Școli: `SchoolsE2eTest` (2 teste, conturi noi prin Mailpit, ~30 s). Adminul face pe `/admin/scoli` școala „E2E scoala
  <număr> · Cluj”, apoi la „Oamenii școlii” pune profesorul unei clase („Profesor”) și un al doilea cont de profesor ca
  „Director” → „1 profesori · 1 directori · 1 clase” (clasa profesorului intră în școală). Directorul vede pe Acasă doar
  clasa școlii lui (cu numele profesorului, fără numele elevilor, fără clasa altei școli), o deschide
  (`/director/clase/<id>`): „Elevi 1”, 100% la testul „E2E scoala …”, niciun nume de elev și niciun buton în pagină.
  Clasa altei școli arată „Clasa nu există.”, iar `/admin/content` și `/admin/scoli` îl trimit pe Acasă.
- Culegere: `RecapE2eTest` (1 test, conturile din seed, ~10 s). Adminul încarcă pe `/admin/culegere` o arhivă
  `teme-culegere.zip` făcută de test (`culegere.json` cu 2 exerciții, unul cu cerințele a) și b)) → „Am adăugat 2
  exerciții noi.”; aprobă unul (lista implicită arată doar „De verificat”, deci testul trece filtrul „Stare” pe Toate);
  aceeași arhivă încărcată din nou → „Am adăugat 0 exerciții noi. … existau deja” și aprobarea rămâne. Cu un exercițiu
  neaprobat bifat nu se poate face test („În test intră doar exerciții aprobate, cu desen.”); cel aprobat → „Creează
  test” → „Creează ciorna” deschide editorul testului „E2E culegere <număr>”, iar în culegere exercițiul arată „în 1
  test”. La final „Selectează toate” → „Șterge” (cu confirmare) → „Am șters 2 exerciții din culegere.”. Cheile
  exercițiilor sunt „E2E<număr>-1/2”.
- Legături automate: `EnChapterLinksE2eTest` (1 test, adminul din seed, ~7 s). Pe `/admin/en-chapters/legaturi`, I.6 și
  problema III.5 b) sunt legate de un capitol EN nou („E2E<număr>”): butonul spune „Salvează (2)”, „Anulează
  modificările” pune la loc valorile vechi, „Salvează (2)” → „Salvat. …”, iar după reîncărcare legăturile au rămas
  (III.5 a) neatinsă). Legăturile se aplică tuturor testelor, așa că testul pune lista originală la loc la final,
  oricum se termină, și șterge capitolul. Dacă rularea e oprită cu forța, ștergerea capitolului (scriptul de curățenie)
  ia cu ea și cele două legături (ON DELETE CASCADE): pune-le la loc de mână.
- O a doua rulare nu are nevoie de curățenie: `TwoFactorE2eTest` pornește 2FA pe un cont de profesor făcut atunci (nu
  pe `admin2fa@mathlms.local`, care rămânea cu 2FA pornit după orice rulare), iar testele care aleg un om după nume
  (`ClassTeacherE2eTest`, `ParentInviteE2eTest`) îi dau un nume unic, ca să nu prindă unul rămas de la rularea trecută.
- Toate paginile: `PageCrawlE2eTest` (6 teste, câte unul pe fel de utilizator, Mailpit). Deschide fiecare pagină din
  `App.tsx`, pe calculator (1280 px) și pe telefon (375 px), fără să apese nimic. Pică dacă pagina duce în altă parte, nu
  termină de încărcat, arată o eroare, scrie o eroare în consola browserului (crash, cerere refuzată sau eșuată, ceva blocat
  de CSP) sau, pe telefon, se derulează lateral (foile de tipărit sunt scutite). Toate problemele apar într-o singură listă.
  **O pagină nouă** se adaugă în `CrawledRoutes.java` (iar dacă are `:id`, adresa ei în `makeOneOfEverything`): până atunci
  pică `CrawledRoutesTest`, care rulează la fiecare push, fără browser. Rulează și în `e2e-smoke.yml`.
- Test din poze: `AiImportE2eTest` (1 test, **cere** `-De2e.aiImport=true` și un backend cu `AI_IMPORT_ENABLED=true
  AI_PROVIDER=fake`; `.claude/run-backend-e2e.cmd` și CI le au). Două pagini → „Am găsit 4 exerciții.”, răspunsul corect
  marcat, un enunț corectat, o grilă lăsată afară, modificările păstrate după reîncărcare, „Creează testul (3 întrebări)” →
  ciornă cu răspunsul și desenele ei, iar citirea duce la „Testul creat”. **Nu-l porni pe un backend cu Gemini**: costă.
- Baremul din poze: `AiBaremE2eTest` (2 teste, **cer** `-De2e.aiGrading=true` și `AI_GRADING_ENABLED=true
  AI_GRADING_PROVIDER=fake`; al doilea și `-De2e.aiImport=true`; `.claude/run-backend-e2e.cmd` și CI le au). Baremul unui
  test întreg: grila fără răspuns primește b), o cerință e corectată, o întrebare debifată rămâne neatinsă, iar până la
  „Aplică baremul” testul nu se schimbă. Baremul unei singure probleme, încadrat în timpul unui import, ajunge în testul
  creat. **Nu-l porni pe un backend cu Gemini**: costă.
- Ora fără activitate: `IdleSessionE2eTest` (2 teste, pe stack-ul normal). Nu așteaptă: mută înainte ceasul paginii.
  „Rămân conectat” într-un tab îl ține conectat și pe celălalt; după o oră apare pagina de conectare cu motivul, iar
  sesiunea e închisă și pe server.
- Ce se verifica de mână până pe 2026-12-29 (conturi noi prin Mailpit):
  - Anul școlar: `SchoolYearE2eTest` (2 teste): „An școlar nou” mută elevii din 5A în 6A, fără note, iar clasa veche rămâne în
    „Arhivă” cu catalogul ei; „Arhivează” ascunde clasa de elevi, „Scoate din arhivă” o aduce înapoi cu testul și tema ei.
  - Întrebări din capitole mai vechi: `EarlierQuestionsE2eTest` (cu baza de date): propuse la „Publică” dintr-un test de acum o
    lună, nu din unul de azi; „Scoate” una; elevul le primește la final, sub titlul lor.
  - `SchoolsE2eTest`: „Partajează cu școala” → colegul copiază testul din „Ale școlii”; cine e la altă școală nu îl vede.
  - `TrackingE2eTest`: „De verificat” apare de la 6 lucrări, când cei mai buni elevi aleg altă variantă decât cea marcată; la o
    problemă cu a) și b), câte un rând pentru fiecare cerință în „Pe întrebări”.
  - `EnExamE2eTest`: „Simulări EN” → „Le corectez eu”, 1 pe săptămână: elevul vede limita, lucrarea ajunge la „De corectat”.
  - Desene de aprobat: `LessonDrawingsE2eTest` (cu baza de date): „E bun” și „Nu”; elevul vede doar desenul aprobat.
  - `DailyReviewE2eTest` (3 teste): „Problema zilei” dintr-un exercițiu al Culegerii („Ai 2 din 4 pași…”, apoi gata pe azi);
    „Am ghicit” ține întrebarea în aceeași cutie; a doua încercare la „Exersează capitolul”.
  - Rezultatul final: `FinalResultE2eTest`: `24,0` față de `24` → „✓ corect”, dar punctele sunt doar propuse.
  - „Ascultă enunțul”: `ReadAloudE2eTest`: ce text primește vocea (formulele în cuvinte), cu o voce prefăcută. Cum sună
    rămâne de ascultat de un om.
- „Redeschide lucrarea”: `ReopenGradeE2eTest`: nota dată din greșeală dispare la elev după redeschidere, lucrarea revine la „De
  corectat” cu punctele ei, iar după noua finalizare elevul vede nota nouă.
- „Dă-mi una asemănătoare” (scos deocamdată, testul e oprit): `SimilarPracticeE2eTest` (cere `-De2e.dbUrl`): o grilă verificată pe loc, apoi un exemplu rezolvat cu
  linkul lecției; o întrebare dintr-un test încă nedat nu apare, oricât de apropiată ar fi.
- „Nu înțeleg…”: `StudentTutorE2eTest` (4 teste, **cere** `-De2e.tutor=true` și un backend cu `TUTOR_ENABLED=true`,
  `TUTOR_STUDENT_ENABLED=true` și `TUTOR_BASE_URL` spre portul 54331; `test.ps1` și `docker-compose.e2e.yml` le pun singure). Răspunsul vine
  de la un tutor de probă făcut de test, `FakeTutor`, deci fără AI și fără cost: linkul lecției, întrebarea fără răspuns ajunsă la
  profesor fără nume, caseta închisă cât ai un test deschis, tutorul oprit, fără casetă dacă nu există acordul pentru AI.
- Partea C a ghidului de mână (telefon, Google, hârtie, server oprit), automatizată pe 2026-12-30, cât se poate fără
  dispozitive reale:
  - Google: `GoogleSignInE2eTest` (3 teste, **cere** `-De2e.google=true` și un backend pornit cu `docker-compose.e2e.yml`, care îl
    trimite la un Google de probă făcut de test, `FakeGoogle`, port 54330): emailul cunoscut intră și contul arată „Email și
    parolă, Google”; un necunoscut, cine apasă „Cancel” și un email neconfirmat de Google primesc motivul pe pagina de conectare;
    cu 2FA pornit se cere și codul.
  - Server oprit: `ServerDownE2eTest` (2 teste, tag `slow`, **cere** `-De2e.backendContainer=<containerul>`): oprește de-adevăratelea
    backendul și îl repornește. Răspunsul dat între timp e „Încă netrimis” și pleacă singur; aplicația deschisă atunci spune „Nu ne
    putem conecta la server”; „Reîncearcă” încarcă pagina. Mesajul vine repede chiar imediat după oprire (nginx renunță în 5 s). În CI rulează ultimul, singur. **Nu-l porni odată cu alte teste.**
  - Poze: `PhotoCheckE2eTest`: o pagină scrisă, la mărimea unei camere: cea clară trece, cea mișcată și cea întunecată sunt semnalate,
    „Refă poza” și „Las-o așa”.
  - Tastatura de formule: `MathKeyboardE2eTest`: pe ecran de telefon, cu atingeri: o fracție și un radical scrise doar din taste; „fx” la
    a doua întrebare răspunde din prima atingere, cu tastatura încă deschisă.
  - Un test întreg pe telefon: `PhoneJourneyE2eTest`: cu degetul, din lista de teste până la notă (grilă, poză, predare), fără nimic
    mai lat decât ecranul și fără nimic peste butoanele apăsate.
  - Rapoartele pentru ședință: `PrintAndCalendarLinkE2eTest`: câte o pagină A4 de elev, și cu 8 teste. Codul QR de pe foaie îl
    citește `ClassroomE2eTest`.
  - Aplicația instalată: `InstalledAppE2eTest` (2 teste, doar pe aplicația construită, nu cu `npm run dev`): Chrome o poate instala, fără
    internet se deschide fișa de formule păstrată, notele nu rămân pe telefon, iar un mesaj push devine notificare.
  - Rămân de mână: contul Google adevărat, camera și degetul pe un telefon real, imprimanta, calendarul abonat în Google sau Apple,
    notificările prin serviciul Google/Apple (cer serverul public) și AI-ul real (costă).
- Emailul cu nota: `ResultEmailE2eTest` (1 test, Mailpit și un backend cu `NOTIFY_RESULT_READY=true`). Abia după „Finalizează
  nota” elevul și părintele primesc „Rezultatul … este gata”, cu punctajul; linkul, deschis fără conectare, trece prin login și
  ajunge la lucrare.
- Rezumatul săptămânal: `WeeklyDigestE2eTest` (1 test, **cere** `-De2e.digest=true`, Mailpit și un backend cu
  `NOTIFY_WEEKLY_DIGEST=true WEEKLY_DIGEST_CRON="0 * * * * *"`). Emailul ajunge la părinte; cel care l-a oprit din cont nu
  primește. În CI rulează ultimul, singur, după ce `e2e.yml` repornește backendul cu jobul la fiecare minut. Tot el
  urmează linkul de dezabonare din email (`/dezabonare`), fără conectare.
- Banca și greșelile tipice: `BankAndTypicalMistakesE2eTest` (2 teste, Mailpit). Din pagina **Banca de întrebări**: o
  întrebare copiată într-o ciornă, ștearsă și adusă înapoi. **Greșeli tipice** cap-coadă: catalogul, eticheta pe varianta
  greșită, cine o face în clasă, tema pe ea, ce citește elevul.
- Pe hârtie și în calendar: `PrintAndCalendarLinkE2eTest` (2 teste, Mailpit). Citește PDF-ul tipărit chiar de Chrome din
  caietul de greșeli și din fișa de formule; linkul de calendar (`.ics`) dă tema până e înlocuit sau revocat.
- Fără E2E: „Dă-mi una asemănătoare”, care are nevoie de indexul făcut de serviciul tutor (nu e în stack-ul E2E). O
  acoperă `SimilarPracticeIntegrationTest`.
- Un test picat lasă o poză a paginii în `backend/target/surefire-reports/screenshots/` (în CI, în `e2e-surefire-reports`).

- `QuizFlowE2eTest`: quiz creat prin REST (`ApiSeeder`) → elevul îl dă (grilă + poză) → profesorul
  corectează → elevul vede 13 / 15. Fiecare rulare creează un quiz nou „E2E flow <timp>" (nu se șterg;
  un quiz cu încercări nu poate fi șters).
- `TeacherStudentParentJourneyE2eTest`: traseul cap-coadă al ghidului, cu conturi noi (Mailpit): clasă + link → elevul se
  înscrie (turul de început) → Invită părintele → profesorul face testul (grilă, numeric, cu rezolvare) și îl dă ca temă →
  elevul îl dă cu poză → corectură cu comentariu → clopoțelul și rezultatul elevului → clopoțelul, „Ultima notă” și lucrarea
  la părinte → „Întreabă profesorul” → răspuns în Mesaje → „Văzut” de ambele părți. Testele se numesc „E2E traseu …”.
- `LoginE2eTest`: login admin/elev + logout real prin UI.
- `QuizVisibilityE2eTest`: quiz asignat unei clase → invizibil elevului neînscris, apare după înscriere.
- `QuizFlowE2eTest` verifică și statisticile profesorului (media `13.0 / 15 p (87%)`) și `/progress` al elevului (`13 / 15 (87%)`).
- `ParentE2eTest`: adminul leagă elevul de părinte, elevul predă un test → părintele (`parinte@mathlms.local`) îl vede la „Copiii mei” → elev → rezultat.
- `ClassInviteLinkE2eTest` (T1): profesorul generează din **Clase → Invită elevi** un link pentru 2 elevi → deschis fără cont, pagina
  de înregistrare spune „Te alături clasei …” → **Oprește linkul** → aceeași adresă arată „Link indisponibil”. Nu creează conturi
  (s-ar trimite emailuri reale de confirmare prin SMTP-ul de dev).
- `PublishAndAssignE2eTest` (T3): pe o ciornă, **Publică** → dialogul cu „Dă-l și ca temă” → **Publică și dă tema** → elevul înscris o
  vede la „De făcut” pe Acasă.
- `NewGradeAndMistakesE2eTest` (secțiuni EN, imagine, S3, S4): test cu „SUBIECTUL I” și o figură, predat prin REST cu o grilă greșită →
  elevul vede „Ai o notă nouă” + numărul de lângă Testele mele → rezultatul → butonul „Exersează greșelile” → practica doar cu
  subiectul I.1, sub titlul secțiunii, cu figura încărcată → înapoi pe Acasă nota nu mai e „Nou”.
- `GradeByItemAndJournalE2eTest` (T4 + F1): doi elevi predau același test → **Corectează pe întrebare** (7 și 9 puncte, „Salvează și
  următoarea”) → **Finalizează lucrările complete (2)** → **Jurnal** filtrat pe Corectură arată ambele punctaje și ambele lucrări, cu
  numele elevilor. Folosește și `student.nou@mathlms.local`; dacă așteaptă aprobare (seed-ul de CI), testul îl aprobă ca elev.
- Parametri opționali: `-De2e.baseUrl=…` (implicit `http://localhost:5173`), `-De2e.apiUrl=…` (`http://localhost:8080`).
- Selectorii sunt atributele `data-testid` din frontend; Page Objects în `backend/src/test/java/ro/mathlms/e2e/`.
- Confirmările sunt dialogul aplicației (`ConfirmDialog`), nu `window.confirm`: `Page.acceptConfirm()` apasă `[data-testid=confirm-yes]`.
  Fluxul așteaptă și textul „Poză încărcată” după upload — nu-l scoate din UI fără să schimbi `TakeQuizPage.java`.
- În CI suita are workflow-ul ei, `.github/workflows/e2e.yml` („E2E (Selenium)”), pe stack-ul de producție
  (`docker-compose.prod.yml`) cu Mailpit: **în fiecare noapte** pe `main` (02:00 UTC), la fiecare release (chemat de `deploy.yml`, care nu publică
  imaginile până nu trece) și de mână. Noaptea și la release e sărită dacă a trecut deja pe același commit în ultimele 7 zile;
  de mână rulează mereu
  (Actions → „E2E (Selenium)” → Run workflow). Rulează toate testele, și pe cele `slow`.
  Imaginile se fac din cache-ul lăsat de CI pe `main` (`.github/e2e-images.hcl`), deci se reconstruiește doar ce s-a schimbat.
  Suita e împărțită pe 3 mașini, fiecare cu stack-ul ei: `.github/scripts/e2e-shard.sh 1 3` arată ce rulează pe prima. Un test nou
  intră singur în listă; nu te baza pe date lăsate de altă clasă, poate rula pe altă mașină. Un test picat mai primește o
  încercare. Dacă trece abia a doua oară, rularea rămâne verde, dar testul apare pe pagina ei („Passed only on the second
  try”), cu prima eroare, iar rapoartele și capturile se păstrează 14 zile: e instabil sau ascunde un bug.
- Logout-ul se face prin butonul din UI, nu `deleteAllCookies()`: cookie-ul de refresh e limitat la
  o cale sub `/api/auth`, iar SPA-ul ar reloga silențios utilizatorul.
- **Datele lăsate de E2E** (quiz-uri „E2E flow/clasa/parinte/publica si tema/nota noua/pe subiect <număr>”, clase „E2E
  clasa/invitatie/tema <număr>” în care e înscrisă Ana, rândurile lor din Jurnal)
  încurcă testarea manuală — ex. Ana pare să vadă „toate” quiz-urile de clasă. Curățare (doar baza de **dev**, într-o
  singură tranzacție, păstrează conturile și restul datelor), din `math-lms/`:
  PowerShell `cmd /c "docker exec -i mathlms-postgres psql -U mathlms -d mathlms < deploy\dev-cleanup-e2e.sql"`
  (Git Bash: `docker exec -i mathlms-postgres psql -U mathlms -d mathlms < deploy/dev-cleanup-e2e.sql`). Nu folosi
  `Get-Content … | docker …`: pipe-ul din PowerShell strică ț/ș din fișier, iar rândurile cu ele (comentariile „E2E atenție
  la pașii …” din banca de comentarii) nu se mai șterg.
  Pozele încercărilor șterse rămân în `backend/uploads/quiz-photos/` (orfane, inofensive).
