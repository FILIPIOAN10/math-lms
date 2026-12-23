# Teste automate noi (2026-12-21)

Ce s-a adăugat după planul „Teste automate pentru math-lms, gata de pus în repository”: 11 loturi, doar teste
(niciun fișier de aplicație schimbat). Singurele schimbări în afara testelor: `axe-core` ca devDependency în
`frontend/package.json` (lotul 6) și un workflow nou de CI (lotul 11).

Numărul de teste de mai jos = cazurile scrise în cod (`it`/`test`/`@Test`); un `it.each` se numără o dată, deși rulează
de mai multe ori.

## Commituri (pe `main`, push-uite pe 2026-12-21)

| Commit | Lot | Ce conține |
|---|---|---|
| `06dbea0` | 1 | frontend: hook-urile și piesele ecranului de test (83 cazuri, 98 rulări) |
| `60d96bd` | 2 | frontend: corectura (29) |
| `084ffcf` | 3 | frontend: logica pură din `src/lib` (43) |
| `f0628d0` | 4 | frontend: editor, dialoguri, Acasă părinte/director, InkCanvas (42) |
| `aa69ab8` | 5 | frontend: cazuri-limită pe AdminReportsPage, DifferentiatedLevelsPage (18) |
| `831d446` | 6 | frontend: accesibilitate cu axe-core (6) |
| `4f22cde` | 7 | backend unit (+1 integrare): 14 clase (81) |
| `4ce626f` | 8 | backend integrare: 5 clase (23) |
| `812cd12` | 9 | Selenium: 5 scenarii |
| `0fb303a` | 10 + 11 | tutor pytest (34) + workflow `e2e-smoke.yml` |
| (runda 2) | review | E2E de noapte reparat, rapoarte la eșec, rezumat fără grabă, La clasă: 2 scenarii noi (vezi mai jos) |

## Ce verifică fiecare fișier și dacă a rulat

Toate fișierele de mai jos au fost rulate local și trec, dacă nu scrie altfel.

### Lotul 1 – ecranul de test (frontend, `src/lib` și `src/components`)
- `useQuizClock.test.ts` – ceasul testului: avertismentele de 5 min / 1 min (toast o singură dată), predarea la zero.
- `useAttemptTimer.test.ts` – timpul petrecut pe fiecare întrebare, pauza când tab-ul e ascuns.
- `useFocusMode.test.ts` – ieșirile din pagină numărate, modul concentrat.
- `useQuizPhotos.test.ts` – poze: încărcare, ștergere, limita de 5, eroarea serverului.
- `useQuizAnswers.test.ts` – salvarea răspunsurilor, coada offline, reîncercarea.
- `useQuestionNavigation.test.tsx` – următoarea/anterioara, săritul la o întrebare, tastele.
- `take/QuestionNav`, `take/TakeHeader`, `take/ResponsePhotos`, `take/QuestionCard`, `NumberAnswer`, `TestClock` –
  ce arată fiecare piesă și ce trimite la click.

### Lotul 2 – corectura
- `useAiProposals.test.ts` – propunerile AI: cerere, interogare până la DONE/FAILED, eroarea.
- `useMisconceptionTagging.test.tsx` – greșelile tipice puse pe un răspuns.
- `grading/AiProposalPanel`, `grading/OpenItemGrader`, `grading/GradingMistake` – panoul AI (în lucru/eșuat/gata,
  „Acceptă propunerea AI”), punctajul pe cerințe, editorul greșelii (pornește strâns).

### Lotul 3 – logica pură
`live`, `liveEvents`, `reportPeriod`, `paperPrint`, `loginMethod`, `pageRetry`, `quizCards`, `deleteQuizzes`, `tts`,
`pwa` – fiecare cu cazurile normale și cele-limită (perioade de semestru, variante pe hârtie, SSE reconectat, TTS
fără voce română, instalarea PWA).

### Lotul 4 – editor și componente
- `quiz/NewTestDialog`, `StartLiveDialog`, `DifferentiatedHomeworkDialog`, `ink/InkCanvas`, `home/PrincipalHome` –
  teste complete.
- `quiz/ItemDialog`, `home/ParentHome`, `aiImport/ImportReview` – **doar golurile**: comportamentul principal era deja
  testat în `pages/ItemDialog.test.tsx` (35 de teste), `pages/DashboardPage.test.tsx` și
  `pages/AdminAiImportPage.test.tsx`.

### Lotul 5 – cele 11 pagini „fără test”
Toate 11 aveau deja teste, grupate în alte fișiere (`AdminEnChapterPages.test`, `ReportPages.test`,
`DifferentiatedHomework.test`, `EnChapterPages.test`, `PrintPages.test`, `SchoolPages.test`, `PaperPages.test`),
cu acoperire de 82–100 % pe linii. Planul le-a găsit după numele fișierului. Am adăugat doar unde lipseau ramuri:
`pages/AdminReportsPage.test.tsx` (9) și `pages/DifferentiatedLevelsPage.test.tsx` (2).

### Lotul 6 – accesibilitate
- `src/test/axe.ts` – helper peste `axe-core` (fără regulile `color-contrast` și `region`, care nu se pot verifica
  în jsdom).
- `src/test/a11y.test.tsx` – LoginPage, piesele ecranului de test, corectura, NewTestDialog, ItemDialog,
  PrincipalHome: **zero încălcări**. Am verificat că helper-ul chiar prinde ceva (un input fără etichetă e raportat).

### Lotul 7 – backend unit
- `gradebook/GradebookPdfWriterTest`, `GradebookXlsxWriterTest` – antet, rânduri, medii, diacritice, antetul repetat
  pe pagini noi, textul tăiat cu „…”; XLSX valid, celule, rândul înghețat, coloane după Z, caractere XML scăpate.
- `gamification/LeaderboardServiceTest` – egalități pe același loc, clasă goală, elev șters lăsat afară, săptămâna
  începe luni (ora României).
- `gamification/ActivityCounterIntegrationTest` (Testcontainers) – întrebările numărate în săptămână, minutele cu
  limita de 120 și minimul de 1.
- `audit/AuditTextTest`, `auth/TotpRecoveryCodeTest`, `auth/CsrfCookieFilterTest`.
- `enchapter/EnChapterTreeTest` (ordinea A1, A2, A11, A11a; părinte lipsă; ciclu fără buclă infinită),
  `EnChapterImagesTest` (fișier gol, ce nu e imagine, ștergere la rollback, eroare de stocare).
- `followup/FollowUpComparisonServiceTest` – perechi în ordinea nouă, gol = 0 pe lucrare corectată și „nemarcat”
  pe una în corectare, test asemănător nescris încă, lucrarea veche ștearsă.
- `ingest/OpenAiMistakeSuggesterTest`, `GeminiMistakeSuggesterTest`, `OpenAiResponsesTest` – promptul trimis,
  textul tăiat la 400 de caractere, **răspuns gol sau fără mesaj = eroare** (dar tot se contorizează), refuz,
  401/403/429/5xx/400, timeout vs. fără conexiune.
- `ingest/FigureRecutServiceTest` – planul cerea „răspuns gol/stricat al modelului”, dar **serviciul nu cheamă niciun
  model**. Am testat ce poate strica: chenar invalid (refuzat înainte de orice citire), pagina păstrată nu se poate
  citi, octeți care nu sunt imagine; în niciun caz desenul nu e înlocuit.

### Lotul 8 – backend integrare (Testcontainers)
- `quiz/GradingListenersIntegrationTest` – `SubmissionListener` și `GradedListener` cu bean-urile reale: testul
  corectat automat sună clopoțelul elevului și pune greșeala în caiet; cel cu problemă îl anunță pe profesor; un test
  fără profesor îi anunță pe admini; exersarea nu lasă nimic; **un listener care aruncă excepție anulează predarea cu
  tot ce scriseseră ceilalți** (aceeași tranzacție).
- `quiz/QuestionBankServiceIntegrationTest` – pragurile dificultății (10 răspunsuri, 75 %, 40 %), `maxSuccess`
  inclusiv, întrebările șterse lipsesc, pagini de 20, pagină negativă = prima, override-ul și ștergerea lui.
- `gdpr/GdprExportBuildHandlerIntegrationTest` – handler-ul din outbox construiește o dată și trimite un singur email
  chiar dacă evenimentul vine de două ori; un export care nu mai există e sărit.
- `messaging/MessagingSettingsServiceTest` (unit) – nota de exact 120 de caractere trece, 121 nu; admin da,
  elev/părinte 403.
- `messaging/AttemptConversationsIntegrationTest` – cazurile neacoperite de `DeleteQuizWithResultsIntegrationTest`:
  fără conversație generală, data celui mai nou mesaj păstrată, conversațiile unui părinte despre doi copii rămân
  separate, altă lucrare neatinsă.
- `MistakeGradedListener` se verifică prin `GradingListenersIntegrationTest` (caiet completat / exersare ignorată).

### Lotul 9 – Selenium (rulate local, toate verzi)
- `GamificationAndGradebookE2eTest` (2) – profesorul pornește clasamentul din „Pe capitole”; fiecare elev își vede
  locul, colegul apare ca „Elev 2”; insigna „Test perfect” pe Acasă (o singură dată) și în „Progresul meu”;
  „Descarcă notele” ca PDF (citit cu PDFBox) și Excel (dezarhivat).
- `NotificationSettingsE2eTest` (1) – preferințele push și orele de liniște rămân după reîncărcare și în API, chiar
  fără push activat; „Rezumatul săptămânii pe email” rămâne oprit.
- `AiGradingE2eTest` (1, **opt-in**) – propunerea AI falsă („4 / 5 p”) nu dă nota singură; „Acceptă propunerea AI”
  → 4; profesorul care dă 2 o anulează → 2.
- `WeeklyDigestE2eTest` (1, **opt-in**, `slow`) – emailul „Săptămâna lui …” ajunge la părinte în Mailpit cu linkul
  spre săptămâna copilului; părintele care l-a oprit nu primește email, dar primește clopoțelul.
- `ApiSeeder`: am adăugat `submit(attemptId)` și `notificationPush()`.

**De ce două sunt opt-in:** corectura AI are nevoie de `AI_GRADING_ENABLED=true AI_GRADING_PROVIDER=fake`, iar
rezumatul de `NOTIFY_WEEKLY_DIGEST=true WEEKLY_DIGEST_CRON="0 * * * * *"`. Jobul de rezumat pornit la fiecare minut
ar pune un clopoțel nou la elevii tuturor celorlalte teste E2E, așa că nu l-am pus în stack-ul de CI. Se rulează cu
`-De2e.aiGrading=true -De2e.digest=true`, pe un backend pornit cu `.claude/run-backend-e2e-extra.cmd` (intrarea
`math-lms-backend-e2e-extra` din `.claude/launch.json`). Atenție: acest backend creează rezumatul săptămânii trecute
pentru toți elevii activi din baza de dev. Fără proprietăți, cele două teste sunt sărite.

Datele E2E au fost șterse după rulare cu `deploy/dev-cleanup-e2e.sql` (titlurile folosite, „E2E urmarire …” și
„E2E invitatie …”, erau deja în script).

### Lotul 10 – tutor (pytest)
- `tests/test_check_db.py` (3) – conexiune falsă: bază gata, fără pgvector (ieșire cu cod 1, nu mai încearcă nimic),
  fără tabelul `tutor_chunks`.
- `tests/test_page_map.py` (31 rulări) – prima și ultima pagină din fiecare interval, golurile, intervalele care nu se
  suprapun, granița algebră/geometrie, titlurile de capitol (XI, IIII, fără punct), codurile de secțiune.

### Lotul 11 – CI
- `.github/workflows/e2e-smoke.yml` – la fiecare push pe `main`: același stack de producție ca `e2e.yml`, dar rulează
  doar `LoginE2eTest` + `QuizFlowE2eTest` (login; elevul dă testul cu poză, profesorul corectează, elevul vede nota).
  A trecut la primul push (`8048554`, 3 min 37 s). Tot construiește imaginile; suita completă rămâne în `e2e.yml`
  (noaptea și la tag-uri).
- Ambele workflow-uri E2E încarcă acum `backend/target/surefire-reports/` ca artefact (`e2e-surefire-reports`, 14
  zile) când pică, ca să se vadă testul și mesajul fără drepturi de admin pe loguri.

## Runda 2 (după review, 2026-12-21)

**E2E-ul de noapte pica de 4 nopți, din două motive diferite:**
- 18–20 dec: `LoginPageE2eTest` (meniul elevului). Era deja reparat de `6c958b7` (20 dec, după rularea din noaptea
  aceea).
- 21 dec: `SmallThingsE2eTest.theStudentListIsFiltered…:253`. Era o cursă: după click pe numele elevului din listă,
  `waitForText(nume)` trecea imediat (numele era încă pe ecran din listă), iar pagina elevului nu se încărcase, deci
  clasa lipsea. Testul așteaptă acum caseta „Clase” a paginii elevului (`student-about`). Nu e bug în aplicație.

**`WeeklyDigestE2eTest`:** dacă pregătirea datelor trece de următoarea rulare a jobului (secunda 0), testul o ia de la
capăt cu conturi noi (de cel mult 3 ori), în loc să pice la întâmplare.

**`ClassroomE2eTest`, 2 scenarii noi (pașii lipsă din ghid):**
- Live: QR-ul proiectorului, citit cu ZXing, e `/live?cod=<cod>`, iar pe telefon codul e deja completat. Telefonul
  răspunde, dă F5 și rămâne în sesiune, cu răspunsul păstrat și butoanele blocate. Răspunde doar un elev din doi,
  deci nimic nu se mișcă până expiră cele 30 s; apoi rezultatele apar singure și telefonul vede „Corect!”. R („Mai
  discutăm”) redeschide aceeași întrebare și răspunsurile rămân. Esc → „Anulează” lasă sesiunea pornită și tastele
  merg din nou. Esc → „Încheie” duce la raport.
- Hârtie: QR-ul foii e linkul de predare al tipăririi. Un elev din altă clasă care îl scanează primește „Codul nu se
  potrivește cu un test al clasei tale.” Elevul clasei face poza de pe telefon („Trimite lucrarea” e blocat până
  atunci), bifează grila și trimite. Profesorul apasă „Corectează” din pagina de scanare, vede poza lângă problemă,
  dă 3 p și finalizează. Elevul vede în „Testele mele” nota 8,20.
- Dependență nouă, doar pentru teste: `com.google.zxing:javase` 3.5.3 (citește QR-urile).

Rulate local, toate verzi: `ClassroomE2eTest` (4), `SmallThingsE2eTest` (5), `WeeklyDigestE2eTest` (1, opt-in).

**Decizie deschisă, nu bug:** `GradingListenersIntegrationTest.aFailingGradedListenerRollsBack…` fixează
comportamentul de acum. Listener-ii (clopoțelul, caietul de greșeli) rulează în tranzacția predării sau a notei, deci
o eroare într-unul anulează predarea. E consecvent cu regula „în aceeași tranzacție” din proiect, dar dacă vrei ca un
elev să nu-și piardă lucrarea din cauza unei notificări, aplicația trebuie schimbată (listener după commit sau prin
outbox). Abia atunci testul s-ar inversa. N-am schimbat codul aplicației.

## Ce n-a rulat
- Suita completă de backend: am rulat fiecare clasă nouă, nu toată suita (regula din AGENTS.md).
- Suita completă E2E: am rulat doar clasele noi sau schimbate. Următoarea rulare de noapte o verifică.

## Buguri găsite
Niciun bug real în aplicație. Diferențe față de ce presupunea planul (nu sunt buguri):
- `FigureRecutService` nu cheamă un model AI.
- Cele 11 pagini „fără test” și mai multe componente (ItemDialog, ImportReview, ParentHome) aveau deja teste, grupate
  în alte fișiere.
- `quizCards`: un test oferit fără limită de timp o ia pe cea a temei (același test, comportament intenționat).
- `toDrafts` din importul AI lasă mereu răspunsul corect gol, ca profesorul să-l aleagă.

## Acoperirea frontend (pragul NU a fost schimbat)
Suita completă: 270 de fișiere, 2108 teste, toate verzi.

| | Acum | Prag actual (`vite.config.ts`) | Propunere |
|---|---|---|---|
| statements | 80,84 % | 78 | 80 |
| branches | 83,2 % | 81 | 82 |
| functions | 76,11 % | 73 | 75 |
| lines | 82,76 % | 80 | 82 |

Propunerea lasă cam un punct de rezervă sub valorile de acum.

## Componente încă fără test propriu (pentru mai târziu)
69 de componente din `src/components` (fără `ui/`) nu au un `.test.tsx` al lor. 55 dintre ele nici nu sunt importate
direct de vreun test (pot fi acoperite indirect, prin pagini):

AttemptModeBadge, AttemptStatusBadge, AuthLayout, ClassAverageCell, ClassGoalsTable, Confetti, ConfidenceTap,
ConfirmDialog, CopyLinkField, DifferentiatedQuizRow, DifferentiatedSection, DifferentiationPreview, EmptyArt,
EnChapterDialogs, EnGoalChart, FilterBar, HelpTip, HeroCard, LoginRedirect, MasteryLegend, NewResultBadge,
OptionLetter, Page, PartsView, PhotoViewer, PracticeQuestionCard, ReleaseField, ReviewStatusLine, RevisionNote,
SectionHeadingView, SelectSearch, ServerUnreachable, Solution, SpeechSettingsSection, StaleNote, StudyPlanView,
TestsTabs, TwoFactorRequired, VerdictPanel, aiImport/DraftCard, content/ContentDialogs, grading/CommentPreview,
grading/GradingKeysDialog, grading/OverallComment, home/FirstRunChecklist, home/HomeBits, mistakes/MistakeCard,
mistakes/MistakeSummaries, mistakes/RetryPanel, quiz/ItemCard, quiz/PublishedNotice, quiz/QuizRowNumbers,
take/QuizIntro, take/TakeDialogs, useConfirm.

Planul estima ~93. Diferența vine din numărare: aici un component e „testat” dacă are fișierul lui sau e importat
de un test.
