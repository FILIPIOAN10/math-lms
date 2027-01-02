# Testare manuală, per feature

Conturile și setul de date: `setup.md` (§A, §B, §B2). Trimiterile „§N” de mai jos sunt la capitolele din acest fișier.

## D. Testare manuală, per feature

### 1. Login email/parolă (`/login`, tab „Email și parolă")
- parolă greșită → „Email sau parolă greșite" (401)
- cont pending/respins → mesaj specific (403, ales după `body`)
- admin corect → dashboard

### 1a. Sesiunea se închide după o oră fără activitate
(Automat: `IdleSessionE2eTest` și `SessionLifecycleIntegrationTest`.)
- Ca să nu aștepți o oră: pornește backendul cu `IDLE_TIMEOUT_MINUTES=6` și `JWT_EXPIRATION_MINUTES=6` (variabile de mediu;
  backendul refuză să pornească dacă JWT_EXPIRATION_MINUTES e mai mare decât IDLE_TIMEOUT_MINUTES).
- conectează-te și nu atinge nimic → după 1 minut (5 minute înainte de final) apare „Mai ești aici?” cu numărătoare inversă
- „Rămân conectat” (sau orice clic/tastă/scroll) → fereastra se închide, timpul pornește din nou
- lași numărătoarea să ajungă la 0 → ești dus la `/login`, cu mesajul „Te-am deconectat pentru că nu ai folosit aplicația o oră”
  (o singură dată: la reîncărcare mesajul dispare); „Ieși acum” deconectează fără mesaj
- două taburi deschise: lucrul într-unul ține conectat și pe celălalt
- browserul închis: după limita fără activitate sesiunea nu mai merge (`/api/auth/refresh` → 401), chiar dacă tabul n-a apucat
  să se deconecteze singur

### 2. Guard-uri / rutare (merge și fără backend)
- `/` neautentificat → `/login`
- `/admin/students` (și vechile `/admin/pending`, `/admin/links`, care duc acolo) ca non-admin → redirect acasă; neautentificat → `/login`
- cont autentificat dar non-ACTIVE → `/pending`

### 3. Admin — aprobare / respingere (`/admin/students`, cardul „Conturi de aprobat”, ca admin)
Cardul apare doar cât timp așteaptă cineva (rolul e scris în română: Elev / Părinte / Profesor).
- schimbă rolul din select → **Aprobă** → rândul dispare; în DB `status=ACTIVE` + `role` = ce-ai ales; omul primește emailul „Contul tău MathLMS a fost aprobat”
- **Respinge** → `status=REJECTED`

### 4. Admin — legare părinte (`/admin/students`, ca admin)
- un elev fără părinte are pe rând un singur buton: **Adaugă părinte** (cu lista și **Invită părintele** în spatele lui);
  fără niciun cont de părinte, sau ca profesor, butonul e direct **Invită părintele**
- **Adaugă părinte** → alege un părinte → **Leagă** → sub rând „✓ Legat de …”, lista dispare și rămân numele părintelui și
  **Schimbă**; în DB `parent_id` setat. **Schimbă** → lista revine, **Leagă** e oprit pe părintele de acum, **Anulează** o
  închide; același părinte ales din nou nu mai scrie rând în Jurnal
- endpointul: `GET /api/admin/users?role=STUDENT|PARENT`, apoi `POST /api/admin/users/{id}/link-parent`

### 4a. Admin — link general cu aprobare (`/admin/students`, cardul „Link general (cu aprobare)”, jos, ca admin)
Din bara de sus: **Elevi**. Înregistrarea e doar pe bază de invitație — pe `/login` nu există (intenționat) un buton „Creează cont”.
Calea simplă (fără aprobare) e la §18; linkul general rămâne pentru cazurile în care nu știi încă clasa.
- alege **Rol** (Elev / Părinte — nu se pot genera invitații de admin din UI) → **Generează link** → apare „Link de invitație” + „Pentru rolul: …”
- **Copiază** → „Copiat ✓”; dacă browserul refuză clipboard-ul, linkul rămâne selectat și apare „apasă Ctrl+C”
- linkul e valabil **7 zile** și poate fi folosit de mai multe persoane (token semnat, nu se stochează); un link nou nu le invalidează pe cele vechi
- endpointul: `POST /api/admin/invites {"role":"STUDENT"}` → `{role, url}`

### 5. Register + verify email (`/register?token=…`)
- fără token → „Invitație necesară"
- token-ul: din cardul de invitații (§4a) → link `/register?token=…`; deschide-l într-o fereastră privată (altfel ești încă logat ca admin)
- după submit → „Verifică-ți emailul"; linkul de confirmare ajunge pe SMTP-ul real din `.env` — folosește o adresă reală pe care o citești, nu `@mathlms.local`
- după confirmare contul e `PENDING_APPROVAL` cu rolul din invitație → apare la **Elevi** → „Conturi de aprobat” → **Aprobă**

### 6. Forgot / reset parolă (`/forgot-password`, `/reset-password?token=…`)
- mereu „dacă există un cont…" (anti-enumerare); linkul de reset vine pe email

### 7. Google login (tab Google)
- OAuth real; merge doar cu emailuri din `ADMIN_EMAILS` / `ALLOWED_EMAILS`, sau via invite link
- Un cont Google fără cont în aplicație și fără invitație: te întoarce la pagina de login, pe tab-ul Google, cu „Nu există un cont pentru acest email Google.”
- Link de invitație expirat, revocat sau folosit, deschis cu Google: „Linkul de invitație nu mai e valabil. Cere-i profesorului unul nou.”
- Un cont Google cu adresa neconfirmată de Google: „Google nu a confirmat încă acest email…”, fără să se atingă vreun cont și fără să se consume invitația. Nu se poate provoca ușor de mână, o acoperă `CustomOidcUserServiceTest`
- **Cancel** pe pagina Google: „Ai anulat conectarea cu Google. Poți încerca din nou.”
- Orice altă problemă cu Google: „Conectarea cu Google nu a reușit. Încearcă din nou.”; codul exact e în logul backendului, pe rândul `Google sign-in failed`

### 8. Admin — gestionare conținut (`/admin/content`, ca admin)
Din bara de sus: **Clase**. Navigare arborescentă cu breadcrumb.
- **Adaugă clasă** → dialog (nume + descriere) → apare în listă
- **Deschide** o clasă → **Adaugă carte**; deschide cartea → **Adaugă capitol**; deschide capitolul → **Adaugă exercițiu**
- capitolele unei cărți stau în ordinea cărții, nu alfabetic (V51; cele vechi în ordinea în care au fost adăugate); un capitol
  nou merge ultimul; ⋯ pe capitol → **Mută mai sus / Mută mai jos** (lipsesc la capete). Aceeași ordine în harta pe capitole
  și în lista de capitole din dialogul testului
- La exercițiu: enunț + soluție pot conține LaTeX (`$x^2+1$`, `$$\frac{a}{b}$$`) + dificultate
- **Editează** / **Șterge** pe fiecare rând (ștergerea cere confirmare). Blochează ștergerea (409, mesajul spune ce și cum): clasa cu cărți sau cu quiz-uri destinate ei, cartea cu capitole, capitolul cu exerciții. Elevii înscriși **nu** blochează: se dezînscriu odată cu clasa. Un test cu încercări **predate** nu se poate șterge (pierderea notelor) → „Depublică”; unul doar **început** de elevi (nepredat): publicat → refuzat („Apasă întâi „Depublică”, apoi „Șterge””), după „Depublică” → se șterge cu tot cu încercările neterminate (jurnal: „cu N încercări neterminate”)
- Reset complet al bazei de dev (doar cele 4 conturi seed, toate ACTIVE; zero clase/quiz-uri): `Get-Content -Raw deploy\dev-reset.sql | docker exec -i mathlms-postgres psql -U mathlms -d mathlms`
- **Elevi** pe o clasă → dialog roster: alege un elev activ → **Adaugă**; **Scoate** pentru dezînscriere
- **Optimistic locking**: dacă doi admini editează același exercițiu, al doilea „Salvează" dă 409 („a fost modificat de altcineva")

### 9. Elev / oricine activ — răsfoire conținut (`/content`)
Buton pe Dashboard: **Conținut**. Read-only.
- Drill-down Clase → Cărți → Capitole → Exerciții, cu breadcrumb pentru a urca
- Exercițiile arată enunțul randat cu **KaTeX**; **Vezi soluția** dezvăluie soluția (tot KaTeX) + badge de dificultate
- Un cont PENDING nu ajunge aici (guard `STATUS_ACTIVE`)
- **Elev**: vede DOAR clasele în care e înscris (`GET /api/me/classes`, iar `GET /api/classes` îi întoarce tot doar clasele lui). Cartea/capitolul/exercițiul unei alte clase → **404** (nu 403), pe fiecare nivel: `/api/classes/{id}`, `/api/books/{id}`, `/api/chapters/{id}`, `/api/exercises/{id}` și listele lor (`ContentAccess`); neînscris nicăieri → „Nu ești înscris în nicio clasă”. Adminul/părintele văd toate clasele (Step 2.4a)

### 10. Admin — quiz builder (`/admin/quizzes`, ca admin)
- lista: **titlul** deschide editorul; pe fiecare rând **o singură acțiune principală** — „Dă ca temă” (publicat) sau „Publică” (ciornă);
  **Statistici** ca link pe rând, restul în meniul **⋯** (Editează detaliile, Copiază, Depublică, apoi **Șterge** cu roșu, după un separator; merge și din tastatură)
- editorul are adresă proprie **`/admin/quizzes/:id`**: refresh, Back și bookmark rămân pe același quiz; un id inexistent → eroarea + „Înapoi la quiz-uri”
- **Test nou → Test gol** te duce direct în editor → **Adaugă întrebare**: grilă (pornește cu 4 variante, exact una corectă) sau deschis (punctaj + barem);
  „Salvează și adaugă încă unul” ține dialogul deschis; antetul arată „n subiecte · Total: x p”
- **Importă din text** adaugă un test întreg dintr-o dată (formatul e la §B2)
- **Copiază** (din ⋯) creează o copie editabilă și o deschide; **Publică** e dezactivat pe un quiz fără subiecte
- după ce un elev a dat quiz-ul, punctajele, tipul și varianta corectă sunt **înghețate** (textele se pot corecta); pentru altă variantă → Copiază
- **Publică** (T3) deschide un dialog: „Dă-l și ca temă” e bifat implicit → **Clasa** (fixată, dacă quiz-ul e pentru o clasă) + **Termen**
  (precompletat: peste 7 zile, ora 20:00) → **Publică și dă tema**. Totul sau nimic: dacă tema e refuzată (termen trecut, altă clasă, deja dată)
  quiz-ul rămâne ciornă și dialogul arată motivul. Debifat → doar **Publică**. Fără nicio clasă, bifa e dezactivată. API:
  `POST /api/admin/quizzes/{id}/publish-and-assign {"schoolClassId":…,"dueAt":"…"}` → 201 (rezumatul temei); teste: `PublishAndAssignIntegrationTest`,
  `PublishDialog.test.tsx`
- **Publică** — doar quiz-urile publicate apar la elevi
- **Pentru clasa** (în dialogul quiz-ului): „Toți elevii” (implicit) sau o clasă — un quiz de clasă apare DOAR elevilor înscriși în ea; lista adminului arată „Clasa: …” / „Toți elevii”. Un elev care ghicește id-ul unui quiz al altei clase primește 404 (Step 2.4b, migrare V13)

### 11. Elev — dă un test (`/quizzes`, ca `student.activ@mathlms.local`)
Din bara de sus: **Testele mele**.
- temele nepredate apar DOAR la „Teme”, nu și a doua oară la „Testele mele”
- un test deja dat arată „✓ Dat · 8 / 11 p · nota 7,55” (sau „Predat — în corectare”), cu **Vezi rezultatul** (principal) și **Dă din nou** doar dacă mai are voie
- **Editorul de test**: ⋯ pe o întrebare are **Mută mai sus / jos** (doar în secțiunea ei) și **Duplică** (copia apare chiar sub original, cu variante, indicii, cerințe și figură); ⋯ din capul paginii are **Vezi ca elev** (testul fără răspunsuri și barem, nu se salvează nimic). Un test dat deja de elevi arată un banner cu **Copiază și editează**, iar adăugarea, importul și mutarea sunt oprite; textele rămân de corectat
- **Încercări**: profesorul alege în dialogul testului câte încercări are elevul (un test nou pornește de la una, testele vechi au rămas nelimitate). Serverul refuză o încercare în plus („Ai folosit toate încercările…”, 400) și una nouă cât timp lucrarea se corectează („Lucrarea ta se corectează…”, 400); o încercare începută se reia mereu, iar practica nu se numără
- **Tema** pornește numărătoarea din nou: ce a predat elevul înainte să primească testul ca temă nu se numără, deci o temă nu rămâne niciodată imposibil de început
- **Statistici** (de pe rândul testului): media ca notă, cu punctele și procentul dedesubt, zecimale cu virgulă; distribuția pe grupe de note (sub 5, 5 – 6,99, 7 – 8,99, 9 – 10)
- **Contează cea mai mare notă**: pe cardul elevului („cea mai mare din 2”), în media testului, în media clasei, în Statistici (fiecare elev o dată; „Elevi cu notă”) și pe temă (tot prima predare spune dacă a fost la timp)
- pagina de start (nu creează nimic): numele testului, descrierea, „3 subiecte · 10 puncte · ⏱ 10 minute” (sau „Fără limită de timp”),
  la teme „Temă — termen: … (peste 2 ore)”. Textul de sub ele e aliniat la stânga, cu cronometrul primul; la un test cu subiecte
  rezolvate pe hârtie: „📷 Pregătește foi și telefonul: la 3 probleme scrii rezolvarea pe hârtie și o fotografiezi.” (fără ele nu apare)
- în timpul testului: bara de sus arată ceasul, „Salvat” și câte răspunsuri ai dat; bara de jos numerotează subiectele
  (umplute = cu răspuns), click = sari la subiect; pe telefon testul pornește cu o întrebare pe ecran (**O întrebare pe ecran**, apăsat din nou, le arată pe toate);
  „Trimite lucrarea” deschide dialogul: cu subiecte goale → „Ai 2 întrebări fără răspuns — Întrebările 2, 3…” + **Mergi la întrebarea 2**
  (butonul plin, cel sigur) / **Trimite oricum** (doar conturat); la ultima încercare dialogul adaugă „Ai o singură încercare: după ce
  trimiți, nu mai poți da testul din nou.” (sau „E ultima ta încercare…”)
- subiect deschis: butonul „📷 Încarcă poza rezolvării” → miniatura pozei + „✓ Poză încărcată”; altă poză → „Înlocuiește poza”, miniatura se schimbă
- „Testele mele” → **Începe** (sau **Continuă** dacă ai unul în lucru) → **Începe testul**; la unul în lucru pagina de start scrie
  „Ai început deja testul: ai răspuns la 2 din 4 întrebări.” și butonul e **Continuă testul** (la exersare: **Continuă exersarea**)
- bifează o variantă → „x / n răspunsuri salvate” crește; **reîncarcă pagina** → Continuă → variantele și poza revin
- subiect deschis → alege o poză (una mare de pe telefon e micșorată automat la ≤2000 px înainte de upload)
- **Trimite lucrarea** (avertizează dacă ai subiecte fără răspuns) → pagina de rezultat: grile ✓/✗ cu răspunsul
  corect, subiectul deschis „în corectare”, **Rezolvare** sub întrebare
- ca admin sau părinte, `/quizzes` te trimite acasă (RoleRoute)

### 11a. Quiz cronometrat — timer pe server (`/admin/quizzes`, apoi `/quizzes`)
**Ca admin:** la „Test nou → Test gol” / „Editează” deschide **Setări** și completează **Limită de timp (minute)** (1–600; gol = fără limită). Lista arată „⏱ 45 min”.
**Ca elev:** în „Testele mele” apare „⏱ 45 de minute” (de la 20 în sus cu „de”); pe pagina testului scrie că cronometrul pornește la „Începe testul”.
Revino la el după câteva minute: pagina de start scrie „Cronometrul a pornit când ai început testul … mai ai 12 minute” („1 h 35 min” peste o oră), nu că pornește la apăsare.
- **Testul lăsat cu ceasul pornit nu se pierde din vedere**: pleacă cu **Salvează și ieși** → **Ieși** → pe „Testele mele” mesajul e
  **chihlimbar**: „Cronometrul merge în continuare: mai ai 1 h 17 min. Revino cu „Continuă” înainte să expire timpul…” (nu „oricând”);
  cardul testului arată „⏱ Mai ai …” în locul termenului temei și al „⏱ 45 de minute”, roșu în ultimele 10 minute
- pe **Acasă** testul început e cardul mare („Test început”, „⏱ Mai ai …”, „Cronometrul merge și cu pagina închisă…”), chiar dacă altă
  temă are termenul mai aproape; un test început care nu e temă stă tot primul
- când timpul a trecut și serverul încă n-a predat lucrarea: „⏱ Timpul a expirat: lucrarea se predă singură”, fără **Continuă**
- bară sus „⏱ Timp rămas: mm:ss” — **chihlimbar** în ultimele 5 minute, **roșie** în ultimul minut (cititorul de ecran anunță o dată la fiecare prag);
  la **0:00** lucrarea se trimite singură cu ce era salvat → pagina de rezultat
- serverul e sursa adevărului: după termen + 30 s grație, orice răspuns/poză e respins cu **409** („Timpul pentru acest test a expirat”);
  `submit` rămâne permis (se notează ce s-a salvat la timp)
- ai închis tab-ul? jobul `AttemptExpiryJob` (la 30 s) trimite încercarea expirată singur — fără browser
- revii pe un test expirat → încercarea veche e trimisă/notată, apoi începe una nouă cu timp întreg
- modificarea limitei unui quiz nu schimbă încercările deja pornite (termenul e copiat la start)

Verificare rapidă fără să aștepți: pornește o încercare, apoi
`docker exec -i mathlms-postgres psql -U mathlms -d mathlms -c "update quiz_attempts set deadline_at = now() - interval '2 minutes' where id = <id>"`
→ un `PUT …/responses/…` dă 409, iar în ≤ ~30–45 s încercarea devine GRADED/SUBMITTED fără nicio acțiune.
Config (opțional): `app.quiz.expiry-job.enabled` (true), `.interval-ms` (30000), `.initial-delay-ms` (20000).

### 11b. Mod practică (E2) — `/admin/quizzes`, apoi `/quizzes`
**Ca admin:** în dialogul testului, la **Setări**, bifează **Permite exersarea** (implicit nebifat). Lista arată „· exersare permisă”. Practica *dezvăluie* răspunsurile,
de aceea e opt-in per quiz: bifeaz-o doar pentru materiale de exersare, nu pentru un test care trebuie să rămână corect.
**Ca elev:** pe quiz-urile bifate apare lângă **Începe** butonul **Exersează** (sau **Continuă exersarea**).
- pagina de start: „Mod practică … nu se acordă notă, nu există cronometru”; bandă violet „Mod practică” sus; **niciun cronometru**, chiar dacă quiz-ul are limită
- bifezi o variantă → imediat „✓ Corect!” / „✗ Greșit”, varianta corectă conturată verde **și marcată ✓**, greșeala roșie **și marcată ✗** (nu doar prin culoare), plus **Rezolvarea** (baremul) randată cu KaTeX; poți schimba răspunsul și feedback-ul se actualizează
- subiect deschis → după poză apare baremul „compară-l cu rezolvarea ta” (nu există verdict automat)
- **Termină exersarea** → pagina de rezultat: insigna „Practică”, „fără notă”, „Grile corecte: n din m” — fără scor
- reîncarci pagina → „Continuă exersarea” → răspunsurile și feedback-ul revin
- un test cronometrat și o practică pot fi deschise simultan pe același quiz; fiecare mod își reia propria încercare
- practica **nu apare** în graficul de progres (elev/părinte), în statisticile profesorului, în coada de corectură și nu trimite emailuri
- în **testul** notat nimic nu s-a schimbat: răspunsul se salvează (204, fără corp), niciun feedback până la trimitere
- pe un quiz fără opt-in: `POST /api/quiz/quizzes/{id}/attempts?mode=PRACTICE` → 400 „Acest quiz nu permite modul practică”

Verificare rapidă prin API (ca elev, cu cookie): practică → `PUT …/responses/…` răspunde `200 {"correct":false,"correctOptionId":…,"solution":"…"}`;
test → `204` fără corp.

### 11c. Indicii progresive + rezolvare explicată (E3) — `/admin/quizzes`, apoi practică
**Ca admin:** în dialogul unui subiect (grilă sau deschis): **Indicii progresive** — până la 5 casete, „Adaugă indiciu”, × ca să ștergi; ordinea e cea afișată
(de la vag la concret, LaTeX între `$…$`). Casetele goale se ignoră. Câmpul **Rezolvare explicată / Barem** există acum și pe grile (înainte doar pe cele deschise).
**Ca elev, în practică** (`/quizzes/:id/take?mode=practice`, quiz cu „Permite exersarea”):
- sub subiect: butonul **Vrei un indiciu? (0/3)** → apare „Indiciul 1 din 3”; apoi **Încă un indiciu (1/3)**…; la ultimul butonul dispare.
  Deschis rămâne doar ultimul indiciu; cele dinainte se deschid la un click pe titlul lor
- indiciile vin **pe rând** (serverul refuză sărirea peste: `PUT …/items/{item}/hints/{n}` cu n > folosite+1 → 400 „Indiciile se dezvăluie pe rând”), nu costă puncte
- reîncarci pagina → indiciile deja dezvăluite revin; **nu** apare niciun „răspuns” sau rezolvare doar pentru că ai cerut un indiciu
- după ce răspunzi, apare rezolvarea explicată (ca la 11b); în rezultat: „Indicii folosite: 2 din 3” pe subiect și în total
- **în testul notat** nu există indicii: ecranul nu primește nici numărul lor (`hintCount` = 0) și `PUT …/hints/1` pe o încercare de test → 400 „doar în modul practică”
- ștergerea unui subiect/quiz șterge și indiciile lui; modificarea subiectului înlocuiește lista de indicii

### 11d. Teme cu termen limită (E7) — `/admin/assignments`, apoi `/quizzes`
**Ca admin:** **Teste** → fila **Teme** → **Dă o temă**: alegi un quiz **publicat**, o clasă și un termen (data+ora ta locală). Lista arată, per temă, „Predate 3/12 · cu întârziere 1 · în lucru 2 · neîncepute 6”.
**Stare** deschide tabelul pe elevi (neînceput / în lucru / predat în corectare / predat și notat, când a predat, nota); **Termen** mută termenul; **Șterge** scoate tema.
- reguli: quiz-ul trebuie publicat; un quiz destinat altei clase nu poate fi dat acestei clase; termenul trebuie să fie în viitor (altfel 400); același quiz nu se dă de două ori aceleiași clase (409 — modifică termenul)
- **Termenul e „moale”**: după el elevul poate preda în continuare, dar predarea apare „cu întârziere”; nu se blochează nimic
- progresul **nu se stochează**, e dedus din încercările elevului: contează doar un **test** (nu o practică) pornit după crearea temei; prima predare e cea care contează (o reluare ulterioară nu face o predare la timp „întârziată”)
- **Ca elev** (înscris în clasa respectivă): pe `/quizzes`, secțiunea **Teme** deasupra „Testele mele”, cele nepredate întâi, după termen: insigna „De făcut / În lucru / Termen depășit / Predată / Predată cu întârziere”, „Termen: … (peste 3 zile)”, butonul **Începe / Continuă / Vezi rezultatul**
- ștergerea quiz-ului sau a clasei șterge și temele lui (CASCADE)
- **Reamintire pe email** (implicit OPRITĂ: `NOTIFY_ASSIGNMENT_REMINDER=true`, cere SMTP real): cu ≤ 24 h înainte de termen, **o singură dată per temă**, fiecare elev care n-a predat primește un email cu linkul testului; mutarea termenului reîarmează reamintirea.
  **Părintele legat de elev primește și el o copie** („Ana are de predat tema …”, cu linkul spre pagina copilului), doar dacă copilul n-a predat
  nici la momentul trimiterii; `NOTIFY_ASSIGNMENT_REMINDER_PARENTS=false` = doar elevii. Un părinte dezlegat/șters între timp nu primește nimic. Verificare: `select event_type, status from outbox_event where event_type='ASSIGNMENT_REMINDER_EMAIL'`.
  Config (opțional): `app.assignments.reminder-lead-hours` (24), `.reminder-interval-ms` (900000 = 15 min).

Verificare rapidă prin API (ca admin): `POST /api/admin/assignments {"quizId":…,"schoolClassId":…,"dueAt":"2026-10-12T15:00:00Z"}` → 201 cu rezumatul; ca elev: `GET /api/quiz/assignments`.

### 12. Profesor — corectură (`/admin/grading`, ca admin)
Din bara de sus: **Corectură** (numărul roșu = lucrări de corectat).
- „De corectat” → **Corectează** → grilele (corectate automat), poza elevului (click = mărime completă), baremul
- per subiect deschis: punctaj + **Comentariu pentru elev (opțional)** → **Salvează nota și comentariul** → „✓ notat cu X p”;
  punctaj peste valoarea subiectului → eroare
- un comentariu cu formulă (`Revezi $x^2-4=(x-2)(x+2)$.`) arată sub căsuță „Așa îl vede elevul:” cu formula scrisă frumos; fără `$`
  nu apare nimic. Elevul și părintele văd formula la fel în rezultat (ambele comentarii, cu rândurile păstrate)
- **Comentariu pentru toată lucrarea (opțional)** → **Salvează comentariul** → „✓ Comentariu salvat”; merge și pe o lucrare deja
  notată (inclusiv una doar cu grile, notată automat la predare); gol = șterge comentariul; max 2000 de caractere
- **Finalizează nota** se deblochează când toate subiectele deschise au punctaj → nota se dă pe loc, fără dialog; sus rămâne „✓ Elev: nota e finalizată” cu **Anulează** → lucrarea trece la „Notate”
- la „Notate”, o lucrare cu subiecte deschise are **Redeschide lucrarea** (cere confirmare): nota și punctele date de profesor dispar pentru elev (grilele rămân), lucrarea revine la „De corectat” cu punctajele ei, iar finalizarea din nou dă nota corectată (ca „Nou” la elev). În **Jurnal** apare „Lucrare redeschisă” cu nota retrasă. Un test numai cu grile nu are ce să redeschidă
- **Finalizează și treci la următoarea (n rămase)** (T4): aceeași confirmare, apoi se deschide direct următoarea lucrare din coadă (fără
  întoarcere la listă); pe ultima lucrare butonul lipsește, iar după ea apare „Gata — nu mai e nicio lucrare de corectat. 🎉”
- **Corectează pe întrebare** (T4): în „De corectat”, câte un card per test („Simulare EN · 5 lucrări”) → filele „Întrebarea 3 (2/5)” (numărul
  e cel văzut de elevi) → enunțul + baremul o singură dată, apoi poza fiecărui elev pe rând, punctaj + comentariu → **Salvează și următoarea**
  (← / → pentru a sări). Pornește pe primul subiect și prima lucrare fără punctaj. Jos: **Finalizează lucrările complete (k)** — doar
  lucrările cu toate subiectele deschise notate; restul rămân „De corectat”
- lista „Notate” arată „9 / 10 p · nota 9,10”
- ca elev: rezultatul arată „9 / 10 puncte”, „Nota 9,10 · 90%”, **ambele comentarii** (chenar albastru) și propria poză
- **nota** = 1 + 9 × procent (un punct „din oficiu”), cu 2 zecimale: 0% → 1, 50% → 5,50, 100% → 10; quiz fără puncte → fără notă

### 12h. Stack-ul de producție (Docker) — `docs/DEPLOY.md`
`docker-compose.prod.yml`: nginx (singurul port publicat) + backend + Postgres + Redis (+ profil `monitoring`). Imaginile: `backend/Dockerfile` (Maven → JRE alpine, utilizator non-root, healthcheck pe `/actuator/health`) și `frontend/Dockerfile` (Vite → nginx, proxy `/api` + `/oauth2` + `/login/oauth2`, `/actuator` → 404, aceleași headere de securitate ca API-ul).
- **Pornire de test pe calculatorul tău** (fără să atingi dev-ul; folosește volume separate `mathlms-prod_*`): scrie un `.env.prod.test` cu valori de probă (vezi `.env.prod.example`; `HTTP_PORT=8088`, `COOKIE_SECURE=false`, `RATE_LIMIT_ENABLED=false`) și rulează `docker compose -f docker-compose.prod.yml --env-file .env.prod.test --profile monitoring up -d --build`; la final `... down -v`
- **Seed conturi de test** (doar pentru acest test, niciodată în producție reală): `docker compose -f docker-compose.prod.yml --env-file .env.prod.test exec -T postgres psql -U mathlms -d mathlms < deploy/e2e-seed.sql`
- **E2E în Chrome împotriva stack-ului de producție** (verifică și CSP-ul real): `cd backend && ./mvnw test -Dgroups=e2e -DexcludedGroups= -De2e.baseUrl=http://localhost:8088 -De2e.apiUrl=http://localhost:8088` — suita are 9 teste: cele 5 vechi (login, flux quiz cu poză, părinte, vizibilitate pe clasă) au trecut aici; cele 4 din 2026-10-12 (link de clasă, publică + temă, notă nouă + exersează ce ai greșit, corectură pe subiect + jurnal) au fost rulate doar pe stack-ul de dev
- **Backup + restore** (testat): `ENV_FILE=.env.prod.test ./deploy/backup.sh ./bk` (pg_dump + poze, verifică ambele fișiere) → strici datele → `ENV_FILE=.env.prod.test ./deploy/restore.sh bk/db-….dump bk/uploads-….tar.gz --yes` → numele, răspunsurile, nota și poza revin; aplicația repornește singură
- **Rate limiting prin nginx**: cu `RATE_LIMIT_ENABLED=true`, 11 login-uri greșite pe același email cu `X-Forwarded-For: 203.0.113.5` → `401×10` apoi `429`; alt client (`203.0.113.9`) cu alt email are găleata lui. `/actuator/*` prin nginx → 404
- **Verificări rapide**: `curl -i http://localhost:8088/` (SPA + headere), `.../quizzes` (fallback SPA), `.../api/auth/me` → 401, `.../healthz` → `ok`; Prometheus http://localhost:9090/targets → `math-lms` **UP**
- **Descoperit la testare**: `/actuator/health` devenea `DOWN` când SMTP nu era configurat/disponibil (indicatorul de mail) și containerul era marcat nesănătos — dezactivat (`management.health.mail.enabled=false`; emailurile oricum merg prin outbox cu reîncercări). Testat de `HealthIndicatorsTest`

### 12i. Loguri structurate + correlation ID
Fiecare cerere primește un id (`CorrelationIdFilter`, primul filtru): nginx generează `$request_id` și îl trimite ca `X-Request-Id`; backend-ul îl pune în MDC (`requestId`), îl scrie pe **fiecare linie de log** (`INFO [<id>] ...`) și îl întoarce în header-ul răspunsului. Un id nesigur (spații, newline, prea lung/scurt) e înlocuit, nu crezut; după cerere se șterge din MDC (thread-urile se reutilizează).
- Dev: format text; în producție compose-ul setează `LOG_FORMAT=logstash` → un obiect JSON pe linie (`@timestamp`, `level`, `logger_name`, `message`, `requestId`, …) bun pentru Loki/ELK
- Verificare: `curl -si http://localhost:8088/api/auth/me | grep -i x-request-id` apoi `docker logs <backend> | grep <id>` (pornește backend-ul cu `SECURITY_LOG_LEVEL=DEBUG` ca să vezi linii per cerere) și `docker logs <frontend> | grep rid=<id>` — același id în răspuns, în logul backend-ului și în access-log-ul nginx
- Teste: `CorrelationIdFilterTest` (id păstrat / generat / înlocuit / curățat și la eroare)

### 12g. Observabilitate (Prometheus + Grafana + Alertmanager) — `monitoring/README.md`
`/actuator/prometheus` (Micrometer) cere header-ul `Authorization: Bearer <METRICS_TOKEN>`; fără token → 401, utilizator logat oarecare → 403, token nesetat → blocat pentru toți. `/actuator/health` și `/info` rămân publice. Metrici proprii: `security_failed_logins_total`, `rate_limit_blocked_total{rule}`, `outbox_events{status="pending|dead"}` (dead = un email de rezultat care nu va mai pleca fără om).
- **Backend-ul de dezvoltare trebuie repornit complet o dată** (`Ctrl+C`, `.\mvnw.cmd spring-boot:run`) pentru că am adăugat dependența `micrometer-registry-prometheus`; restartul automat devtools nu încarcă jar-uri noi (până atunci `/actuator/prometheus` dă 404 pe dev). Pe stack-ul Docker de producție e deja verificat: ținta Prometheus `math-lms` = UP
- Pornire stack (local): token în `backend/.env` (`METRICS_TOKEN=`) ȘI în `monitoring/secrets/metrics-token` (același șir, gitignorat) → `docker compose -f monitoring/docker-compose.monitoring.yml up -d`. Prometheus http://localhost:9090 → **Status → Targets: `math-lms` = UP**; Grafana http://localhost:3000 (admin/admin) → „Math LMS — Service Overview"; Alertmanager http://localhost:9093
- 9 alerte: BackendDown, HighErrorRate, HighLatencyP95, DatabaseConnectionPoolHigh, JVMHeapUsageHigh (doar heap: celelalte pool-uri au max=-1), FailedLoginBruteForce, RateLimitSpike, OutboxDeadLetters, OutboxBacklog. Validate cu `promtool check rules` / `check config` și `amtool check-config`
- Test: `PrometheusEndpointIntegrationTest` (token, serii: `jvm_memory_used_bytes`, `hikaricp_connections_active`, `http_server_requests_seconds_bucket`, `security_failed_logins_total`, `outbox_events`)

### 12f. Headere de securitate
Fiecare răspuns al API-ului poartă: `Content-Security-Policy` (`default-src 'self'`; `style-src 'self' 'unsafe-inline'` pentru KaTeX; `img-src 'self' data: blob:` pentru previzualizarea pozei; `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (fără geolocation/microfon/plăți; camera rămâne permisă pentru poza rezolvării) și `Strict-Transport-Security` (1 an) **doar pe HTTPS**.
- Verificare: `curl -s -D - -o /dev/null http://localhost:8080/actuator/health` (HSTS apare doar în spatele TLS)
- HTML-ul SPA-ului îl servește nginx în producție, care trimite același set (`deploy/nginx.conf`, Pasul 6.4); serverul Vite de dezvoltare nu pune CSP

### 12e. Rate limiting (429 + Retry-After)
Filtru Redis cu fereastră fixă, regulile în `RateLimitConfig` (prima care se potrivește câștigă): `POST /api/auth/login` **60/min/IP** (o clasă întreagă de la școală), iar parolele greșite 10/15 min pe cont și 30/5 min pe IP (`LoginAccountRateLimiter`), `forgot-password` 3/15 min, `reset-password` 5/15 min, `register` 5/oră, `refresh` 120/min (SPA-ul îl apelează la fiecare 401), upload poză **20/min/utilizator**. Peste limită → `429` + `Retry-After` + `X-RateLimit-Limit/Remaining`, corp text românesc; cererea nici nu ajunge la logica de login.
- INCR+EXPIRE într-un singur script Lua (atomic). **Fail-open**: Redis căzut = nicio limitare, nu 500
- `RATE_LIMIT_ENABLED` (implicit `true`). **În `backend/.env`-ul de dezvoltare e `false`** — suita E2E se loghează de zeci de ori/minut de la același IP. Pentru a vedea limitarea live: scoate linia / pune `true`, repornește backend-ul și rulează de 11 ori `curl -s -o /dev/null -w "%{http_code}
" -H "Content-Type: application/json" -d '{"email":"x@y.ro","password":"z"}' http://localhost:8080/api/auth/login` → 401×10 apoi **429**. Cheile: `docker exec mathlms-redis redis-cli --scan --pattern "rate_limit:*"`
- `RATE_LIMIT_TRUST_XFF`: `true` DOAR în spatele nginx-ului tău (care setează `X-Forwarded-For`); altfel oricine își poate falsifica găleata, iar în spatele unui proxy cu `false` toți utilizatorii împart aceeași găleată
- Pagina de login arată „Prea multe încercări…” la 429. Testele rulează cu limitele oprite (`src/test/resources/application.properties`); `RateLimitIntegrationTest` le pornește: o clasă de 35 intră de la o adresă; a 31-a parolă greșită de la aceeași adresă → 429, altă adresă neafectată

### 12d. Email „rezultatul e gata” (outbox tranzacțional)
Când o lucrare devine `GRADED` (finalizare de profesor SAU auto-corectare la submit) se pun în tabela `outbox_event` — **în aceeași tranzacție cu nota** — câte un eveniment `RESULT_READY_EMAIL` pe destinatar: unul pentru elev și, dacă adminul a legat un părinte, unul pentru părinte. Un dispatcher (`@Scheduled`, la 5 s) le trimite cu `FOR UPDATE SKIP LOCKED`; eșec SMTP → reîncercare cu backoff exponențial (30 s, 60 s, 120 s … max 1 h), după 8 încercări `DEAD` (necesită om). Payload = doar ids (fără date personale → GDPR curat); un eveniment per destinatar ca o reîncercare să nu retrimită cuiva care a primit deja.
- **IMPLICIT OPRIT**: `NOTIFY_RESULT_READY=true` în `.env` îl pornește (altfel, cu SMTP-ul real din `.env`, testele/E2E ar încerca să scrie la `@mathlms.local`). Oprit → niciun rând în outbox, niciun email
- Verificare manuală (cu SMTP real): pornește cu `NOTIFY_RESULT_READY=true`, notează o lucrare → `select event_type, status, attempts, last_error from outbox_event order by id desc;` (`PENDING` → `DONE` în ~5 s); emailul elevului trimite la `/quizzes/attempts/{id}/result`, al părintelui la `/parent/children/{id}/attempts/{id}`
- `DEAD` = `select * from outbox_event where status='DEAD'`; după ce repari cauza: `update outbox_event set status='PENDING', attempts=0, next_attempt_at=now() where id=…`
- Rândurile `DONE` mai vechi de 14 zile se șterg zilnic (03:30); cele `DEAD` rămân
- Teste: `OutboxIntegrationTest` (publish fără tranzacție → eroare; rollback → niciun rând; retry → dead-letter; purge), `ResultReadyNotificationIntegrationTest` (notare → 2 evenimente → processor → 2 emailuri; SMTP căzut → rămâne PENDING). Testele rulează cu `app.outbox.enabled=false` (`src/test/resources/application.properties`) și apelează `OutboxProcessor` direct

### 12c. Cache Redis pe agregate (statistici + progres)
`QuizStatsService.getStats` (cache `quizStats`, cheie = id quiz) și `QuizAttemptService.getProgress` (cache `progress`, cheie = email elev) sunt cache-uite în Redis, prefix `mathlms:`, TTL 10 min ca plasă de siguranță. Valorile sunt JSON simplu, fără nume de clase.
- Evict **după commit** (`AfterCommitCacheEvictor`): când o lucrare devine `GRADED` (finalizare de către profesor SAU auto-corectare la submit, dacă quiz-ul n-are subiecte deschise) → se șterg `progress[email]` și `quizStats[quizId]`; orice modificare de subiecte/quiz șterge ambele cache-uri integral (se schimbă punctajul maxim). La rollback nu se șterge nimic
- Redis căzut = cache dezactivat, nu 500 (erorile se loghează și valoarea se recalculează)
- Verificare manuală: după ce deschizi `/admin/quizzes/{id}/stats` apare cheia: `docker exec mathlms-redis redis-cli --scan --pattern "mathlms*"` (`mathlms:quizStats::<id>`); `redis-cli ttl <cheie>` ≈ 600
- Testat pe Redis+Postgres reale: `QuizCachingIntegrationTest` (citit → în cache → notare → evict → citire nouă vede nota)

### 12b. Profesor — statistici pe quiz (`/admin/quizzes/:id/stats`, ca admin)
Buton **Statistici** pe fiecare quiz din `/admin/quizzes`. Doar lucrările **notate** (`GRADED`) contează.
- **Lucrări notate**, **Media** (`13.0 / 15 p (87%)`), **Distribuția notelor** pe 5 intervale de câte 20% (bare), apoi **Pe întrebări**
- Sus, când sunt cel puțin 2 întrebări de comparat: „Întrebarea N a fost cea mai grea.”, cu **Vezi întrebarea**, care duce la ea
- La grile: % de elevi care au răspuns corect (o grilă lăsată necompletată contează greșit); la subiectele deschise: punctajul mediu și cum a mers fiecare cerință a), b) (secțiunea 84). Grila sau cerința la care clasa a luat cea mai mică parte din puncte e marcată „cel mai greu” (când sunt cel puțin 2 de comparat și s-au pierdut puncte)
- Fără nicio lucrare notată → „Niciun elev nu a fost notat încă…”; elev/părinte pe `GET /api/admin/quizzes/{id}/stats` → 403; quiz inexistent → 404
- Calcul: două query-uri agregate pe tot quiz-ul (`findGradedScoresByQuizId`, `findItemStatsByQuizId`), nu câte unul per lucrare

### 13a. Progres în timp (`/progress` pentru elev; pe pagina copilului pentru părinte)
Buton pe Dashboard (elev): **Progresul meu**. Graficul arată doar testele **notate** (`GRADED`), cele mai vechi primele, pe scara notelor (liniile 1, 5, 7, 9, 10, nota scrisă la fiecare punct); pe telefon textul rămâne lizibil (graficul se desenează la lățimea lui). Sub grafic, același lucru ca tabel (Test · Data · Nota `13 / 15 (87%)`) — dar nu și la părinte și la profesor, unde lista de teste de dedesubt are deja notele.
- la părinte: testele sunt o singură listă, **Testele date**, iar exersările stau strânse în **Exersări (n)**
- API: elev `GET /api/quiz/progress`; părinte `GET /api/parent/children/{id}/progress` (copil străin → 403, ca restul API-ului de părinte)
- Fără teste notate → „Nu există încă teste notate…”. Punctajul maxim vine dintr-un singur query agregat pe toate quiz-urile implicate

### 13. Părinte — copiii mei (`/parent`, ca `parinte@mathlms.local`)
Prerechizit: adminul a legat elevul de părinte la **Elevi** (`/admin/students`). Din bara de sus: **Copiii mei**.
- Lista conține DOAR elevii legați de acest cont; fără nimeni legat → „Niciun elev nu este legat încă…”
- pe **Acasă**, cardul fiecărui copil arată „2 teme de predat · 1 cu termenul depășit” (sau „Nicio temă de predat.”)
- **Vezi testele** (pagina copilului, titlul = numele copilului) → secțiunea **Teme**: temele clasei cu insigna (De făcut / În lucru / Termen depășit /
  Predată / Predată cu întârziere) și termenul — **fără** butoane Începe/Continuă (părintele nu dă testul); la cele predate **Vezi rezultatul**.
  API: `GET /api/parent/children/{id}/assignments` (copil străin → 403)
- apoi încercările copilului (status, dată, „x / max p · nota n”) → **Vezi rezultatul** (aceeași vedere ca elevului, formulată pentru părinte: „Răspunsul elevului”), **cu comentariile profesorului, dar fără poza** (nu există endpoint de părinte pentru poze)
- Părintele nu vede copilul altui părinte: `/api/parent/children/{id}/attempts` pe un id străin → **403**; la fel pentru un attempt străin pus sub id-ul propriului copil și pentru id-uri inexistente (nu se poate „ghici” ce există). Elev/admin pe `/api/parent/**` → 403; părinte neaprobat → 403
- Un părinte vede în `/content` DOAR clasele în care e înscris vreunul dintre copiii lui (`GET /api/classes` îi întoarce doar acelea; cartea/capitolul/exercițiul altei clase → 404). Fără copii legați → „niciun elev legat”; elevul/părintele nu pot ghici id-uri din alte clase

### 14. Navigare + pagini de start pe rol (toate rolurile)
- bara de sus (sticky) pe orice pagină după login, **în afară de pagina în care dai un test** (acolo cronometrul e sus)
- linkurile fiecărui rol: **Elev** Acasă · Testele mele · Progresul meu · Conținut; **Părinte** Acasă · Copiii mei · Conținut;
  **Profesor** Acasă · Clase · Teste · Corectură · Elevi (T6) — pagina curentă e evidențiată; **Teste** rămâne evidențiat și pe Teme
  (filele „Teste | Teme” sus), **Elevi** și pe pagina unui elev, **Clase** și pe harta pe capitole
- la profesor: număr roșu pe **Corectură** (lucrări de corectat) și **Elevi** (conturi de aprobat), recitit la fiecare schimbare de pagină
- dreapta: numele, rolul în română (Profesor/Elev/Părinte — niciodată `ADMIN`), butonul **Ieșire**; pe telefon **Ieșire** e în **Contul meu**
- pe telefon linkurile trec pe un rând separat și se derulează orizontal
- titlul tab-ului se schimbă pe fiecare pagină („Corectură · Math LMS”, „Rezultat · Simulare EN · Math LMS”)
- **Acasă — elev:** cardul mare (un singur pas următor), „De făcut” (celelalte teme și teste începute, recapitularea de azi),
  „Pe scurt” (ultima notă, obiectivul zilnic, calendarul) și câte lucrări sunt în corectare
- **Acasă — profesor, primii pași (T7):** cât timp lipsește ceva, sus apare „Primii pași (n din 4)”: ① Creează o clasă → ② Invită elevii →
  ③ Creează un test → ④ Dă-l ca temă. Fiecare pas se bifează singur din date (există o clasă / un elev activ / un quiz / o temă), doar
  următorul pas are butonul **Începe**; când toți 4 sunt făcuți, cardul dispare. Probă: după `deploy/dev-reset.sql` cardul arată
  „1 din 4” (conturile seed au deja elevi activi, deci pasul ② e bifat, iar **Începe** e pe ①)
- **Acasă — profesor:** 3 plăci cu numere (lucrări de corectat, conturi de aprobat, teme deschise) care duc la pagina respectivă;
  „Termene” (temele deschise + cele depășite în ultimele 7 zile la care lipsesc elevi, cu „x / y predate”; clasă fără elevi →
  „Niciun elev în clasă”); „De corectat” (cine așteaptă nota)
- **Acasă — părinte:** un card per copil cu ultima notă și câte teste sunt în corectare; fără copii legați → explicația
- toate confirmările (ștergeri, predarea lucrării, finalizarea notei) sunt dialogul aplicației, nu fereastra browserului;
  Escape / click în afară = Anulează

### 15. Contul meu + GDPR (`/account`, orice rol)
Din bara de sus: click pe numele tău („Contul meu” pe telefon).
- **Profil**: nume, email, rolul în română, metoda de conectare („Email și parolă”, „Google” sau ambele)
- **Parola** (cont cu parolă): parola actuală + nouă (min. 8, max. 72) + repetare → „✓ Parola a fost schimbată”; **celelalte dispozitive
  sunt deconectate**, acesta rămâne conectat. Parolă actuală greșită → „Parola actuală nu e corectă.” (400); aceeași parolă → „trebuie să fie
  diferită”; parolele noi diferite → mesaj fără cerere la server. Limită: 5 încercări / 15 min / utilizator (429)
- cont doar-Google: fără formular, doar **Setează o parolă** → `/forgot-password`
- **Dispozitive conectate**: fiecare sesiune (browser, IP, ultima folosire), „Acest dispozitiv” marcat; **Deconectează** pe altele;
  **Deconectează-te de peste tot** (cu confirmare) → te scoate și de aici
- **Autentificare în doi pași** (profesor, administrator și director; pentru director e la alegere): **Activează** → cod QR + cheia de scris manual → codul de 6 cifre din
  aplicație → **10 coduri de recuperare** (arătate o singură dată). La conectare (parolă sau Google) urmează pasul „Codul din aplicație”;
  același cod a doua oară → „nu se potrivește”; un cod de recuperare merge o singură dată; 5 coduri greșite → conectarea se reia.
  **Administratorul e obligat**: până o activează, paginile de profesor arată „Activează autentificarea în doi pași” (serverul dă 403
  `TWO_FACTOR_SETUP_REQUIRED`). Profesorul o poate opri cu un cod curent; administratorul nu. Dev/E2E: `TWO_FACTOR_REQUIRED_FOR_ADMIN=false`.
- **Datele tale** → **Cere datele mele** → „Pregătim arhiva…” (`POST /api/users/gdpr/export`, 202). Arhiva se face în fundal (outbox)
  și vine pe email un link (o singură folosire, 7 zile) → `datele-mele-mathlms.zip` (profil, clase, încercări cu răspunsuri, note,
  comentariile profesorului, pozele). A doua cerere cât se pregătește → „se pregătește deja”; după ce e gata → link nou pe email.
  Linkul a doua oară → 410 „Linkul a expirat sau a fost deja folosit”. Limită: 5 cereri / oră
- **Șterge contul** (oricine; un profesor/administrator doar dacă nu mai are clase sau teste și nu e ultimul administrator): parola (lipsește la doar-Google) → confirmare → „Ți-am trimis un email” (cere **SMTP real** și o adresă
  pe care o citești); parolă greșită → „Parola nu e corectă.”. Limită: 3 cereri / oră
- linkul din email duce la **`/erase-account?token=…`**: deschiderea NU șterge nimic (scannerele de email deschid linkuri), abia
  **Șterge definitiv contul** o face → „Contul a fost șters” + delogare. Token expirat/folosit → „Linkul a expirat…”; fără token → „Link invalid”
- **profesorul** nu-și poate șterge contul din aplicație (explicat pe pagină; serverul răspunde 409) — fără el nimeni nu mai corectează/aprobă
- ce face ștergerea: anonimizează contul (email `erased-…@erased.invalid`, fără parolă), șterge înscrierile, pozele și **comentariile
  profesorului**, revocă toate sesiunile; notele rămân în statistici, fără nume

### 16. Harta pe capitole (E6) — profesor, elev, părinte
**Etichetare (profesor):** în dialogul quiz-ului **Capitol (pentru harta pe capitole)** — opțional; la un quiz de clasă apar doar capitolele
clasei (serverul refuză altul: „Quiz-ul e pentru …, dar capitolul … e din …”). În dialogul unui subiect **Capitol**: „Ca la quiz (Fracții)”
(moștenește) sau alt capitol (teste mixte). Editorul arată „Capitol: …” sus și o etichetă albastră pe subiectele cu capitol propriu.
Eticheta se poate schimba **și după ce elevii au dat quiz-ul** (nu schimbă note, doar harta). Ștergerea unui capitol doar scoate eticheta.
**Calcul** (deciziile tale): teste notate **și** practică; pentru fiecare întrebare contează **doar ultimul răspuns** al elevului;
nivel = puncte obținute / puncte posibile pe întrebările capitolului. Un test predat numără și întrebările lăsate goale (0);
un răspuns deschis încă necorectat nu contează până la notare; un test început și nepredat nu contează; practica contează pe loc.
Culori: **Stăpânit** ≥ 80%, **În lucru** 50–79%, **De recapitulat** < 50%, **Fără date** (gri) — mereu cu procentul și cuvântul, nu doar culoarea.
- **Profesor:** Clase → clasa → **Rezultate** → `/admin/classes/:id/mastery`: tabel elevi × capitole (grupate pe cărți), fiecare
  celulă „73%” colorată, ultimul rând **Media clasei** (media elevilor care au date). Pe telefon tabelul se derulează lateral, numele rămân fixe.
  Fără capitole → explicație; fără date → „Leagă quiz-urile de capitole…”
- **Elev:** **Progresul meu** → secțiunea **Pe capitole** (toate capitolele claselor lui, grupate pe carte; bară + „85% · Stăpânit” + „4 întrebări”)
- **Părinte:** pagina copilului → **Pe capitole** (aceeași vedere)
- Test rapid: Ana greșește 1. la Simulare EN (test) → Fracții scade; apoi exersează Fracții — exersare și răspunde corect → Fracții urcă imediat
- API: elev `GET /api/quiz/mastery`; părinte `GET /api/parent/children/{id}/mastery` (copil străin → 403); profesor
  `GET /api/admin/classes/{id}/mastery` și `GET /api/admin/chapters` (lista pentru etichetare); elev pe `/api/admin/...` → 403

### 17. Recapitulare zilnică — repetiție spațiată (E4)
**Reguli (deciziile tale):** intră în recapitulare **orice grilă** la care elevul a răspuns într-o **practică** sau într-un **test predat**
(niciodată dintr-un test început și nepredat, niciodată un subiect deschis). **Cutii Leitner**: răspuns corect = cutia următoare
(1 → 3 → 7 → 14 → 30 de zile), greșit = înapoi în cutia 1 (revine mâine); un răspuns corect *înainte* de termen nu urcă cutia (repetarea
unei practici nu sare cutii). **Maxim 10 pe zi**, cele mai vechi primele; un quiz depublicat iese din recapitulare. Zilele sunt ale școlii
(Europe/Bucharest). Nimic despre coadă nu se stochează: cutia și termenul fiecărei întrebări se recalculează din răspunsuri (V22 = doar
răspunsurile din recapitulare). Răspunsurile din recapitulare contează și pe **harta pe capitole** (ca practica) și apar în **exportul GDPR**.
- **Elev:** meniul **Recapitulare** (`/review`): „Azi: 2 / 6 · Seria: 3 zile 🔥 · Stăpânite: 1 din 8”; o întrebare odată („cutia 2 din 5”),
  **Verifică** → ✓/✗ pe variante + rezolvarea + „Urcă în cutia 3 · revine pe 18 oct.” → **Următoarea** / **Termină** → „Gata pe azi! 🎉”.
  Fără nimic încă: „apar aici după ce exersezi sau predai un test”; la zi: „Nimic de recapitulat azi”. Pe **Acasă**: „6 întrebări de
  recapitulat azi · seria 2 zile” + **Începe recapitularea**; cardul lipsește când nu mai e nimic de recapitulat azi
- **Părinte:** pe cardul copilului: „Recapitulare: făcută azi ✓ · seria 4 zile” / „mai are 6 azi”
- **Profesor:** Clase → clasa → tabul **Elevi**: Elev · Ultima notă · Recapitulare azi (făcute / de făcut) · Seria
- Test rapid (cu B2): Ana exersează Fracții — exersare (greșește 1., nimerește 2.) → mâine 1. e în recapitulare, 2. peste 3 zile.
  Ca să nu aștepți o zi, mută practica în trecut (ziua vine din ceasul serverului):
  `docker exec -i mathlms-postgres psql -U mathlms -d mathlms -c "update quiz_attempts set started_at = started_at - interval '1 day' where mode='PRACTICE'"`
- API: elev `GET /api/quiz/review/today`, `POST /api/quiz/review/items/{itemId}/answer {"optionId":…}` (întrebare nescadentă azi → 409);
  părinte `GET /api/parent/children/{id}/review`; profesor `GET /api/admin/classes/{id}/review`

### 18. Invitație pe clasă și pentru părinte — fără aprobare (T1)
**De ce:** înainte, un elev nou cerea 6 pași pe 3 pagini (link → cont → email → **aprobi** → **înscrii** → **legi părintele**).
Acum linkul știe unde intră omul: după confirmarea emailului contul e **activ**, **înscris în clasă** / **legat de elev** — profesorul nu mai face nimic.
**Reguli (decizia ta: „plafonat + revocabil”):** link stocat în baza de date (V23 `invite_links`), valabil **7 zile**, cu un număr maxim
de folosiri (clasă: implicit **30**, 1–200; părinte: **1**), oprit oricând cu **Oprește linkul**. Folosirea se ia atomic la înregistrare
(două persoane simultan nu pot depăși plafonul); dacă emailul e deja folosit, folosirea se dă înapoi. Cine s-a înregistrat **înainte**
de oprire/expirare își termină intrarea. Linkurile vechi „pe rol” (§4a) merg ca înainte — contul așteaptă aprobarea.
- **Profesor — elevi:** Conținut → pe rândul clasei **Invită elevi** → „Câți elevi îl pot folosi” (30) → **Generează link nou** → **Copiază**.
  Lista arată fiecare link activ: „Folosit 2 / 30 · expiră …”, „plin — generează altul” când s-a umplut, **Oprește linkul**
- **Profesor — părinte:** Elevi → tabelul „Elevii” → **Invită părintele** pe un elev fără părinte → link de o singură folosință
  sub rând. Un link nou îl anulează pe cel nefolosit. Elev cu părinte deja legat → butonul lipsește (serverul: 409 „are deja un părinte legat”)
- **Elevul / părintele** deschide linkul (fereastră privată): sus „**Te alături clasei Clasa a 8-a**” (sau „Cont de părinte”) → completează →
  „Deschide-l și contul tău e gata” → linkul din email → „Email confirmat și contul e activ” → login direct pe pagina de start (nu `/pending`),
  clasa apare la Conținut / copilul la „Copiii mei”
- **Link mort** (oprit, expirat, plin, inexistent): pagina spune motivul **înainte** de formular („Link indisponibil — … a fost oprit de profesor”)
- **Clasa ștearsă** între înregistrare și confirmare → contul ajunge la „Conturi de aprobat” (ca înainte), nu se pierde
- **Google** printr-un link de clasă/părinte: contul e activ și înscris/legat imediat (Google a verificat deja emailul)
- Confirmarea emailului cere SMTP-ul real din `.env` și o adresă pe care o citești (ca la §5); fluxul complet fără email e acoperit
  de `InviteLinkIntegrationTest` (link → înregistrare → confirmare → activ + înscris / legat; plafon, oprire, expirare)
- API: profesor `GET|POST /api/admin/classes/{id}/invites` (`{"maxUses":25}` opțional), `POST /api/admin/users/{elevId}/parent-invite`,
  `DELETE /api/admin/invite-links/{id}`; public `GET /api/public/invites/preview?token=…` → `{role, className, direct}` sau **410** cu motivul
- Verificare în DB: `select id, kind, uses, max_uses, expires_at, revoked_at from invite_links order by id desc;`

### 19. Quiz din capitol (T2)
**De ce:** exercițiile din Conținut și subiectele din quiz-uri erau două bănci separate — scriai totul de două ori.
- Conținut → clasă → carte → capitol cu exerciții → **Creează test din capitol** (dezactivat când capitolul n-are exerciții)
- dialogul: titlu („Fracții — test”), toate exercițiile bifate (Selectează / Deselectează tot), **Puncte pe întrebare** (1–100) → **Creează testul (n)**
- se deschide editorul `/admin/quizzes/:id` pe o **ciornă**: pentru clasa capitolului, cu **Capitol** = capitolul (harta E6), fiecare exercițiu =
  **subiect deschis** (poză) cu soluția exercițiului ca **barem**, în ordinea din capitol (nu în ordinea bifelor)
- e o **copie**: modificările din quiz nu ating exercițiile și invers; o grilă se face din editor (alt tip de subiect → adaugă-l nou)
- API: `POST /api/admin/chapters/{id}/quiz {"title":…,"exerciseIds":[…],"points":2}` → 201 + rezumatul quiz-ului; exercițiu din alt capitol → 400
- Teste: `QuizFromChapterIntegrationTest`, `QuizAdminServiceTest`, `ChapterQuizDialog.test.tsx`

### 21. Imagine sub enunț (figuri EN, V25)
**De ce:** la EN, Subiectul II are grile cu figuri (forme geometrice); grila rămâne cu variante text, figura stă în enunț.
- **Profesor:** în editor → **Editează** (sau **Adaugă întrebare**) → secțiunea **Imagine sub enunț (opțional)**: fă o captură a figurii
  din PDF (**Win+Shift+S**), apoi **Ctrl+V oriunde în dialog** — sau **Alege imaginea** (PNG/JPG/WEBP) → previzualizare →
  **Salvează**. **Înlocuiește imaginea** / **Scoate imaginea**. Pozele mari se micșorează în browser (≤1600 px); serverul primește max. 4 MB
- **Import:** un rând `[imagine]` (sau `[figură]`) în subiect îl marchează; previzualizarea arată „· necesită imagine”, iar în editor
  subiectul are „⚠ Lipsește imaginea — apasă „Editează” și lipește figura (Ctrl+V).” până pui poza
- **Unde apare:** sub enunț în editor, testul/practica elevului, rezultat (elev și părinte), corectură (lucrare și pe subiect),
  recapitularea zilnică; click = mărime completă
- **Cine o vede:** profesorul; elevul care poate da quiz-ul (publicat, clasa lui) sau care are deja o încercare la el; părintele al
  cărui copil are o încercare. Altcineva → 404 (`GET /api/quiz/items/{id}/image`). Ciorna: elevii nu o văd
- **Copiază** quiz-ul → copia are propria ei poză; ștergerea subiectului/quiz-ului șterge și fișierul. Fișierele stau în volumul `uploads`
  (`uploads/question-images`), deci intră în backup
- API profesor: `PUT /api/admin/quiz-items/{id}/image` (multipart `file`) → 204, `DELETE …/image` → 204; text/fișier non-imagine → 400
- Teste: `QuestionImageIntegrationTest`, `ItemDialog.test.tsx`, `importItems.test.ts`, `TakeQuizPage.test.tsx`

### 22. Jurnal (F1, V26) — `/admin/journal`, ca admin
**De ce:** la o contestație („cine i-a schimbat nota copilului meu?”, „cine a șters exercițiul?”) ai un răspuns scris, nu din memorie.
- Ajungi aici din: **Acasă** (linkul „Jurnal: cine a schimbat ce și când”, sub secțiuni) și din pagina unui elev (**Istoric modificări**
  → jurnalul filtrat pe elevul acela)
- fiecare rând: **ce** s-a întâmplat · **despre ce** (clasa, testul + „subiectul I.2” numerotat ca pe ecran, tema), **detaliile**
  („3 → 5 p din 5, comentariu adăugat”, „termen 08.10.2026 13:00 → 15.10.2026 13:00”, „fost „Clasa a 9-a””), data, **de** cine,
  **elev:** (link spre pagina lui), **părinte:** la legări; la corectură **Vezi lucrarea**
- filtre (rămân în adresă): **Ce** (Corectură, Teste, Teme, Conținut, Elevi și părinți), **Elev**, **De la / Până la** (zile, ora României);
  **Mai vechi** aduce următoarele 50
- **Ce intră:** clase/cărți/capitole/exerciții (creare, modificare cu ce s-a schimbat, ștergere); teste (creat, din capitol, copiat,
  modificat, publicat/depublicat, șters); **subiectele doar după ce elevii văd testul** (publicat sau deja dat): ciorna și importul nu
  umplu jurnalul; corectură (punctaj vechi → nou, comentariu, lucrare notată cu totalul); teme (dată, termen mutat, ștearsă); conturi
  (aprobat cu rolul, respins), părinte legat, înscris/scos din clasă, linkuri de invitație create/oprite și **intrarea prin link**
  (fără pasul profesorului, deci jurnalul e singurul loc care o arată). O salvare identică (aceeași notă, același comentariu) nu scrie rând
- **Garanții:** rândul se scrie în **aceeași tranzacție** cu modificarea (o modificare refuzată nu lasă rând; una reușită are mereu
  rând); nu se poate edita/șterge din aplicație; **fără nume în text**: oamenii sunt id-uri citite la afișare, deci un cont șters (GDPR)
  apare „Utilizator șters” și în jurnal
- Verificare rapidă: creează o clasă, redenumește-o, șterge-o → 3 rânduri, cel mai nou sus, „fost „…”” la redenumire;
  corectează un subiect de 2 ori cu note diferite → „X → Y p din Z”
- API: `GET /api/admin/audit-log?category=&studentId=&from=2026-10-01&to=2026-10-11&before=&limit=50` →
  `{entries:[…], nextBefore}`; elev/părinte → 403; categorie necunoscută → 400
- Teste: `AuditLogIntegrationTest`, `QuestionNumbersTest`, testele de serviciu (`*ServiceTest`), `AdminAuditPage.test.tsx`, `audit.test.ts`

### 23. „Ai o notă nouă” (S3, V27) și „Exersează greșelile” (S4) — ca elev
**De ce:** elevul află singur că i-ai pus nota și trece direct la ce a greșit, fără să caute.
- **S3:** un test notat pe care elevul nu i-a deschis încă rezultatul e **„Nou”**: secțiunea **Ai o notă nouă** sus pe Acasă (cu nota și
  **Vezi rezultatul**), insigna **Nou** în **Testele mele → Încercările mele** (butonul rezultatului devine plin) și un număr lângă linkul
  **Testele mele** din bară (citit „1 notă nouă”). Deschiderea rezultatului îl marchează văzut, iar numărul dispare imediat
- un **comentariu nou** al profesorului pe toată lucrarea, după notare, o face din nou „Nou”; ștergerea comentariului nu
- nu contează: un rezultat deschis cât încă aștepta corectura (rămâne „Nou” când e notat), practica, notele date înainte de V27
  (migrarea le consideră văzute)
- pe rezultat elevul vede întâi greșelile și răspunsurile comentate de profesor; **Arată și răspunsurile corecte (n)** le aduce pe toate.
  Părintele le vede pe toate de la început
- **S4:** pe rezultatul unui test notat, cardul cu greșelile: câte întrebări n-au ieșit complet (grilă greșită sau goală,
  subiect deschis sub punctajul maxim), cele 3 capitole care au costat cele mai multe puncte („Vezi toate capitolele” le arată pe
  toate; fiecare deschide exersarea capitolului); câte grile greșite **revin în recapitularea zilnică** de mâine
  (cele goale nu, n-au răspuns de reluat); dacă testul e publicat și are **practica permisă**, butonul **Exersează greșelile** →
  practica arată doar acele subiecte, cu numerele din test, plus „Exersează tot testul”; altfel butonul duce în Caietul de greșeli. Lucrare perfectă / părinte / test în corectare →
  fără card
- Verificare rapidă: ca profesor, un test cu 2 grile, exersare permisă, publicat; ca elev îl dai cu una greșită → pe Acasă „Ai o notă
  nouă” + numărul de lângă Testele mele → deschizi rezultatul → numărul dispare, cardul arată „Subiectul 2…” și butonul de practică
- API: `GET /api/quiz/attempts` are `newResult`; `PUT /api/quiz/attempts/{id}/result-seen` → 204 (altcineva / inexistent → 404);
  rezultatul are `quizId` + `practiceAllowed`
- Teste: `ResultSeenIntegrationTest`, `QuizAttemptTest`, `AttemptResultView.test.tsx`, `AttemptResultPage.test.tsx`, `mistakes.test.ts`,
  `TakeQuizPage.test.tsx`, `DashboardPage.test.tsx`, `StudentQuizListPage.test.tsx`, `AppShell.test.tsx`

### 24. Mai multe poze per subiect + „Fă o poză” (S2, V28) — ca elev, apoi profesor
**De ce:** o rezolvare are des 2–3 pagini; de pe telefon, elevul fotografiază direct, fără să treacă prin galerie.
- **Elev**, la un subiect cu rezolvare: **📷 Fă o poză** (pe telefon deschide direct camera din spate; pe calculator e alegerea
  unui fișier) și **🖼️ Alege o poză din galerie** / **Adaugă încă o pagină**. Fiecare pagină apare ca miniatură „Pagina 1, 2…” cu
  **Șterge**; mesajul „✓ Poză încărcată · 2 pagini trimise”. Cel mult **5 pagini**: la 5, butoanele dispar („Șterge una ca să pui
  alta în locul ei”); o a 6-a prin API → 400. Pozele se micșorează în browser înainte de trimitere (ca până acum)
- se pot adăuga/șterge doar cât lucrarea e deschisă și în timp (după termen + 30 s → 409); după predare nu se mai schimbă nimic
- **Rezultatul elevului** arată toate paginile, în ordine; **părintele** vede doar „Elevul a trimis 2 pagini cu rezolvarea.”
- **Profesorul**, la corectură (pe lucrare și pe subiect): paginile una sub alta, mari, fiecare se deschide în tab nou
- Pozele vechi (o singură poză) au fost mutate de V28 ca „pagina 1”; coloana veche `item_responses.image_key` a rămas neatinsă
  pentru un eventual rollback la v0.3.0 (se șterge într-o migrare după v0.4.0)
- **GDPR:** exportul pune toate paginile în ZIP (`photos/`), ștergerea contului șterge toate fișierele și rândurile lor
- API: `POST /api/quiz/attempts/{a}/responses/{i}/photo` (adaugă o pagină) → `{photoIds, feedback}`;
  `DELETE …/responses/{i}/photos/{photoId}` → paginile rămase; `GET …/photos/{photoId}` (elevul lui, altcineva → 404);
  profesor `GET /api/admin/quiz/attempts/{a}/responses/{i}/photos/{photoId}`; rezultatul și detaliul au `photoIds`
- Teste: `ResponsePhotosIntegrationTest`, `ItemResponseTest`, `QuizAttemptServiceTest`, `TakeQuizPage.test.tsx`,
  `AttemptResultView.test.tsx`, `GradeByItem.test.tsx`, `api.test.ts`

### 25. Aplicația pe telefon (PWA, E11)
**De ce:** elevii deschid Math LMS de pe telefon; instalată, apare ca o aplicație (iconiță „x²”, fără bara browserului).
- **Doar pe build-ul de producție** (nginx sau `npm run build && npm run preview` → http://localhost:4173): în `npm run dev`
  service worker-ul nu se înregistrează intenționat (s-ar bate cu hot reload). Pentru telefon e nevoie de **HTTPS** (sau localhost)
- **Android / Chrome / Edge:** pe Acasă apare bannerul „Pune Math LMS pe ecranul telefonului · **Instalează** · Nu acum” („Nu acum”
  e ținut minte pe dispozitiv); în **Contul meu → Aplicația pe telefon** e butonul **Instalează aplicația** (dialogul browserului).
  După instalare: „✓ Math LMS e instalată pe acest dispozitiv.”
- **iPhone / iPad:** Contul meu explică pașii (Safari → Partajează → Adaugă pe ecranul principal); iconița vine din
  `apple-touch-icon.png`
- **Service worker-ul (`public/sw.js`):** NU atinge niciodată `/api`, `/oauth2`, `/login/oauth2`, `/actuator` (răspunsurile,
  notele, pozele elevilor nu ajung în niciun cache); paginile vin mereu din rețea (un deploy se vede imediat); fișierele
  `/assets/*` (cu hash) vin din cache după prima încărcare (max. 160); fără rețea se deschide ultima pagină păstrată a aplicației
  (aceeași pentru orice adresă, fără date), iar dacă nu s-a păstrat niciuna, „Ești offline”
- **Citit fără internet (elev, părinte):** fișa de formule, lista capitolelor EN și capitolele deschise cel puțin o dată rămân pe
  dispozitiv (IndexedDB `mathlms-offline`), cu banda „Ești offline, vezi varianta din …”; butoanele care salvează sunt oprite.
  Notele, răspunsurile și pozele nu se păstrează. Copiile se șterg la ieșirea din cont, la o oră nefolosită și la o nouă conectare
- Verificare (Chrome, build de producție): DevTools → Application → Manifest (fără erori, 3 iconițe) și Service workers
  („activated”); Cache storage: doar `math-lms-shell-v3` (offline, iconițe, `/index.html`) și `math-lms-assets-v3` (fișiere din `/assets`);
  oprește serverul și deschide `/` → „Nu ne putem conecta la server”, cu legături spre fișa de formule și capitole. Pentru a scăpa de el: Application → Service workers → Unregister
- Iconițele se regenerează cu `python scripts/make-pwa-icons.py` (din `frontend/`); la orice schimbare în `sw.js` crește
  `VERSION`, ca să se șteargă cache-urile vechi
- Teste: `sw.test.ts` (regulile service worker-ului, rulate cu `caches`/`fetch` simulate), `InstallApp.test.tsx`

### 20. Pagina unui elev (T5) — `/admin/students/:id`, ca admin
**De ce:** ca să vorbești despre Ana nu mai treci prin 4 pagini (Teme, Corectură, Pe capitole, Recapitulare).
- Ajungi aici din: **Elevi** (numele din tabel), tabelul **Pe capitole** al clasei, starea unei teme (**Teste → Teme → Stare**), lista
  **Elevi** a unei clase (Clase → clasa)
- sus: **Clase** (link spre pagina clasei), **Părinte** (nume + email, sau „niciunul legat · Invită părintele”), rândul de **Recapitulare**
  („făcută azi ✓ · seria 3 zile”, apare după prima întrebare în recapitulare)
- apoi **Teme** (aceleași insigne ca la elev, fără Începe/Continuă), **Pe capitole**, **Progres în timp**, **Lucrări**
- fiecare lucrare predată are **Corectează** (dacă așteaptă nota) sau **Vezi lucrarea** → `/admin/grading?attempt=<id>`: ecranul de corectură
  se deschide direct pe ea; „Corectură” din breadcrumb te întoarce la coadă
- un id care nu e de elev (părinte, profesor, inexistent) → 404 „Nu există elevul …”
- API: `GET /api/admin/students/{id}` (+ `/attempts`, `/assignments`, `/progress`, `/mastery`, `/review`); părinte/elev → 403
- Teste: `AdminStudentIntegrationTest`, `AdminStudentPage.test.tsx`

### Verificare rapidă prin API (ca admin, cu cookie)
Scrierile (POST/PUT/DELETE) cer header-ul `X-XSRF-TOKEN` egal cu cookie-ul `XSRF-TOKEN` (CSRF double-submit), altfel 403;
excepție fac doar pașii de dinaintea autentificării (login, înregistrare, resetare) și `/api/auth/refresh`.
```bash
# login și salvează cookie-urile (inclusiv XSRF-TOKEN)
curl -s -c /tmp/c.txt -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@mathlms.local","password":"Admin123!"}' -o /dev/null
XSRF=$(grep XSRF-TOKEN /tmp/c.txt | awk '{print $7}')
# creează o clasă
curl -s -b /tmp/c.txt -X POST http://localhost:8080/api/admin/classes \
  -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $XSRF" \
  -d '{"name":"Clasa test","description":null}'
# coada de corectură
curl -s -b /tmp/c.txt "http://localhost:8080/api/admin/quiz/attempts?status=SUBMITTED"
# listează clasele
curl -s -b /tmp/c.txt http://localhost:8080/api/classes
```

### 26. Cap-coadă cu emailuri reale (elev + părinte)
**Pregătire:** în `backend/.env` (pe lângă SMTP-ul real) `NOTIFY_RESULT_READY=true`, `NOTIFY_ASSIGNMENT_REMINDER=true`,
`NOTIFY_ASSIGNMENT_REMINDER_PARENTS=true`, apoi **repornește backend-ul**. Oprește-le din nou înainte de suita E2E — ea notează lucrări ale
conturilor `@mathlms.local`, iar emailurile lor ar rămâne în outbox până la `DEAD`.
- **Adrese:** Gmail livrează `adresa+elev@gmail.com` / `adresa+parinte@gmail.com` în inboxul `adresa@gmail.com`, dar aplicația le vede ca
  conturi diferite. Merg doar pe tab-ul **Email și parolă** (Google login cere conturi Google reale, diferite).
- **Câte un browser pe rol:** ferestrele private din Chrome împart sesiunea între ele — profesor în Chrome, elev în Edge (sau alt profil),
  părinte în Firefox (sau al treilea profil).
- **Conturi:** Clase → **Invită elevi** → linkul în browserul elevului → înregistrare cu `+elev` → linkul din email → cont activ și înscris.
  Elevi → **Invită părintele** pe elevul nou → linkul în browserul părintelui → `+parinte` → confirmare → legat de elev.

| Pas | Cine | Ce verifici |
|---|---|---|
| 1 | Profesor | **Teste → Test nou → Test gol** (2–3 grile + o întrebare cu rezolvare) → **Dă ca temă** clasei, termen **mâine** (sub 24 h) |
| 2 | — | în ≤ 15 min (`AssignmentReminderJob`): „Temă de făcut: „X”” la elev și „… are de predat tema „X”” la părinte |
| 3 | Elev | grilele au literele **a) b) c) d)**; răspunde la una → **Salvează și ieși** → mesajul verde pe „Testele mele” → **Continuă** păstrează răspunsul |
| 4 | Elev | termină cu poză la întrebarea cu rezolvare → **Trimite lucrarea** |
| 5 | Profesor | **Corectură** → notează → **Finalizează** |
| 6 | — | „Rezultatul testului „X” este gata” la elev, „Rezultatul lui … la „X” este gata” la părinte; linkurile duc direct la rezultat |
| 7 | Părinte | rezultatul arată „Răspunsul elevului: **a)** …” și „Răspuns corect: **c)** …” |
| 8 | Elev / Părinte | **Ai uitat parola?** → email de resetare; **Contul meu → Șterge contul** → email de confirmare |

- Email care nu vine: `select id, event_type, status, attempts, last_error from outbox_event order by id desc limit 10;` —
  `DONE` = trimis, `PENDING` cu `last_error` = SMTP (vezi §12d)
- Linkurile din emailuri duc la `FRONTEND_BASE_URL` (implicit `http://localhost:5173`): se deschid doar pe calculatorul de dev
- După test: `deploy/dev-clear-tests.sql` șterge testele și păstrează conturile; conturile de test se șterg din **Contul meu → Șterge contul**

### 27. Capitole EN: materia și modelele rezolvate (V33) — ca profesor, apoi ca elev

Lista celor 25 de capitole și de unde vine e în `docs/EN-capitole.md`. De la V35 și V49 fiecare capitol pornește cu teorie (textul de sus) și modele rezolvate, scrise după acel document; le editezi sau le ștergi ca pe ale tale.

Ca elev: textul nu mai repetă titlul capitolului; rândul scurt de deasupra bulinelor („Radicali”) e subtitlu, bulinele sunt
listă. Jos, **Mai departe**: **← Înapoi** (dacă ai venit din aplicație), **Capitolul următor: …**, **Toate capitolele EN**.
Pe `/capitole`, un elev cu răspunsuri vede sus „De recapitulat acum: A6 · …” (capitolele sub 50%) și pe fiecare rând nivelul
lui („Stăpânit · 85%”); părintele și profesorul nu.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor: **Clase → Capitole EN** (sau linkul de pe Acasă) | 25 de capitole, A1–A15 sub **Algebră**, G1–G10 sub **Geometrie**, fiecare cu „0 poze” și între 4 și 9 modele |
| 2 | Deschide **A1**, **Adaugă poze**, alege 2 poze deodată | „Se încarcă poza 1 din 2…”, apoi „Materia (2)” cu paginile în ordinea aleasă; click pe una → vizualizatorul mare (←/→, rotire) |
| 3 | **Adaugă model**: enunț cu `$36 : 4 - 4 \cdot 2$`, rezolvarea pas cu pas | Sub fiecare câmp apare previzualizarea cu formulele; după Salvează, modelul apare ultimul în „Modele rezolvate” |
| 4 | La model: **Adaugă figură**, apoi **Șterge figura** | Figura apare sub enunț, apoi dispare |
| 5 | **Editează capitolul**: schimbă ceva în teoria de sus (câmpul mare „Text pe pagină”) | Previzualizarea arată formulele; după Salvează textul nou apare deasupra pozelor |
| 6 | Înapoi în listă: **Șterge** la A1 | Refuzat: „are 2 poze și 9 modele. Șterge-le întâi, apoi capitolul.” |
| 7 | **Adaugă capitol** cu codul `a1` | Refuzat: „Codul A1 e deja folosit…” (codul se scrie automat cu majuscule) |
| 8 | Adaugă un capitol de test, mută-l cu ↑/↓, apoi șterge-l | Se mută doar printre capitolele din aceeași parte; fiind gol, se șterge |
| 9 | Elev: **Capitole EN** în meniu | Toate cele 25 sunt linkuri (au modele); A1 arată „2 poze · 9 modele”. Pe pagină: teoria sus, apoi materia, apoi „Modele rezolvate” cu formulele randate |
| 10 | Elev: deschide A1, apasă **Arată rezolvarea** | Întâi vede doar enunțul; rezolvarea apare la apăsare și se ascunde la „Ascunde rezolvarea” |
| 11 | Profesor: **Jurnal**, filtrul Conținut | Rânduri „Capitol EN modificat”, „Poză cu materia adăugată”, „Model rezolvat adăugat”… |

Pozele stau în `backend/uploads/en-chapters/` (intră în backup împreună cu restul `uploads`).

### 28. Întrebările EN trimit la capitol (V34) — ca profesor, apoi ca elev

Legătura implicită urmează locul din test (tabelul din `docs/EN-capitole.md` §1): sub „SUBIECTUL I”, întrebarea 1 → A1 etc.;
la Subiectul III, cerințele a)/b) ale problemelor 5 și 6 au capitolul lor.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor: deschide un test EN (cu secțiunile SUBIECTUL I/II/III) | Lângă fiecare întrebare o etichetă **→ A1**, **→ A2**…; mouse-ul pe ea: „(automat, după locul din test)” |
| 2 | **Editează** o grilă → câmpul **Capitol EN** | „Automat: A1 Ordinea efectuării operațiilor”; alege alt capitol, Salvează → eticheta se schimbă, fără „automat” |
| 3 | **Editează** problema III.6 | Sub fiecare cerință câte un **Capitol EN cerința a)/b)**: „Automat: G8…” și „Automat: G9…” |
| 4 | Pune materie (o poză sau un model) în capitolul primei întrebări (§27) | — |
| 5 | Elev: dă testul, greșește întrebarea 1, predă | Pe rezultat, la întrebarea 1: **Dacă vrei să recapitulezi noțiunile despre ordinea operațiilor, paranteze și puteri:** și linkul **Vezi lecția: A1 Ordinea efectuării operațiilor →**, care deschide pagina capitolului |
| 6 | Același rezultat: întrebările corecte și cele al căror capitol e gol | Fără frază și fără link |
| 7 | La o problemă cu a)/b) notată parțial | Fraza apare doar pentru cerința care a pierdut puncte, „La b), dacă vrei să recapitulezi…” — și doar după ce TOATE cerințele problemei au puncte (cât timp profesorul a notat doar a), nu apare) |
| 8 | Părinte: rezultatul copilului | Aceleași fraze și linkuri |
| 9 | Elev: la exersare, alege o variantă greșită la o întrebare legată de un capitol cu materie | Sub rezolvare: fraza și **Vezi lecția: … ↗**, care se deschide în altă filă; exersarea rămâne unde era. După un răspuns corect, nimic |
| 10 | Elev: la recapitulare, greșește o întrebare legată de un capitol | Aceeași frază și același link, în altă filă |
| 11 | Profesor: **Editează capitolul** → **Ce recapitulează elevul** | Dedesubt, propoziția așa cum o citește elevul; după Salvează, fraza nouă apare la toate întrebările legate de capitol, inclusiv la lucrările vechi. Goală: „noțiunile din acest capitol” |
| 12 | Elev: deschide **G8** | Teoria veche, apoi „Vârfuri, muchii și fețe”, cu formulele desenate |
| 13 | Elev: la exersare, la o problemă de la Subiectul III, încarcă o poză | Sub barem, câte o frază pe cerință („La a), dacă vrei să recapitulezi…”) cu linkul lecției, în altă filă; o problemă fără cerințe are o singură frază |

### 29. AI-ul propune capitolul EN — ca profesor (cere `AI_IMPORT_ENABLED=true`)

Cu `AI_PROVIDER=openai` fiecare propunere e o cerere OpenAI doar cu TEXTUL întrebărilor (fără poze, fără date despre elevi);
cu `AI_PROVIDER=fake` capitolul se alege după cuvinte-cheie, fără rețea.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Teste → Test nou → Din poze (AI)**: încarcă o variantă EN, așteaptă citirea | Sub fiecare exercițiu: „… · Capitol EN A1 …”; la **Editează**, câmpul **Capitol EN** (și la fiecare cerință a)/b)) e deja completat, cu „Propus de AI: …” sub el |
| 2 | La **Editează**, schimbă capitolul la o întrebare | Motivul AI-ului dispare (nu mai e propunerea lui) |
| 3 | **Creează testul**, deschide-l în editor | Etichetele **→ …** sunt cele alese la verificare; unde alegerea era chiar legătura automată a locului (ex. A1 la I.1), întrebarea rămâne pe **automat** — urmează „Legături automate” dacă le schimbi |
| 4 | Pe un test existent (ex. creat înainte de etapa 3): **Instrumente AI ▾ → Sugerează capitolele (AI)** | „AI-ul citește întrebările…”, apoi lista: „Acum: A2 … (automat) → A3 …” cu motivul; bifate doar cele care schimbă ceva |
| 5 | Debifează una, **Aplică (N)** | Doar cele bifate se schimbă; jurnalul: „Test modificat · capitol EN la N întrebări sau cerințe” |
| 6 | Fără cheie OpenAI / OpenAI căzut | Mesaj clar în dialog („Cheia OpenAI lipsește…”, „OpenAI nu răspunde acum…”); la import, întrebările vin fără propunere, importul nu pică |
| 7 | A 31-a cerere de propuneri în aceeași zi (limita: 30 / profesor / zi) | „Prea multe cereri. Încearcă din nou peste N ore.”; în logul backend fiecare cerere apare cu tokenii ei (`OpenAI (chapters): … tokens`) |

### 29b. Verificarea importului din poze: citire, apoi temă — ca profesor (cere `AI_IMPORT_ENABLED=true`)

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Teste → Test nou → Din poze (AI)**: încarcă o variantă EN, așteaptă citirea | Exercițiile grupate sub titluri „SUBIECTUL I · 6 exerciții”…; fiecare card: „Exercițiul N”, enunțul randat (cu formule), variantele ca butoane. Niciun câmp de completat |
| 2 | Apasă pe varianta b) la o grilă | Butonul devine verde cu ✓; apăsat din nou, se debifează |
| 3 | **Editează** pe un exercițiu | Apar Tipul, Puncte, Secțiunea, Capitol EN, Enunțul, variantele, Barem; schimbă enunțul, apasă **Gata** → cardul arată textul nou |
| 4 | O grilă citită cu o singură variantă | Cardul are formularul deschis singur; **Gata** e blocat până are 2 variante |
| 5 | Cu o grilă încă fără răspuns | „Dă-l și ca temă clasei …” e gri, cu „1 grilă fără răspuns: …” |
| 6 | Marchează toate grilele, bifează **Dă-l și ca temă**, lasă termenul propus (peste o săptămână, 20:00) | Butonul devine **Creează și dă ca temă (N întrebări)**; apăsat: editorul testului, publicat, cu mesajul verde „… dat ca temă clasei …, termen …” și **Vezi tema** |
| 7 | La fel, cu „Toți elevii” la clasă | Bifa nu se poate pune: „Alege clasa testului (sus)…” |

### 30. Harta pe capitolele EN — elev, părinte, profesor

Aceleași reguli ca harta pe capitolele clasei: contează ultimul răspuns notat la fiecare întrebare (teste, practică,
recapitulare zilnică); la Subiectul III fiecare cerință a)/b) intră la capitolul ei, cu punctele ei.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev care n-a dat niciun test EN: **Progresul meu** | Fără secțiunea „Pe capitolele EN” |
| 2 | Elevul dă un test EN, profesorul îl corectează (o cerință b) cu punctaj parțial) | — |
| 3 | Elev: **Progresul meu → Pe capitolele EN** | Doar capitolele întâlnite, pe Algebră/Geometrie, cu bară, „x / y p · N întrebări”; sus **De recapitulat întâi** (sub 50%, cele mai slabe 3), cu link spre pagina capitolului dacă are materie |
| 4 | Părinte: pagina copilului | Aceeași secțiune |
| 5 | Profesor: pagina elevului (**Elevi → nume**) | Aceeași secțiune |
| 6 | Profesor: **Clase → clasa → Rezultate** | Sub grila capitolelor clasei, **Pe capitolele EN**: elevii × doar capitolele întâlnite de clasă (codul sus, titlul la mouse), „—” unde elevul n-are date, rândul **Media clasei** |
| 7 | Profesorul începe corectarea unei probleme a)/b): pune puncte doar la a) și iese | Harta EN a elevului nu se schimbă încă; după ce pune puncte și la b), ambele cerințe intră la capitolele lor |

### 31. Legături automate — ca profesor (`/admin/en-chapters/legaturi`)

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Capitole EN → Legături automate** | Subiectele I, II (6 exerciții) și III (6 probleme, fiecare cu a) și b)), completate ca în `docs/EN-capitole.md` §1; locurile fără legătură: „— fără legătură —”, cerințele fără legătură proprie: „Ca problema” |
| 2 | Schimbă Exercițiul 2 de la Subiectul I pe A3 | Butonul devine **Salvează (1)**; **Anulează modificările** readuce valoarea veche |
| 3 | **Salvează** | „Salvat. Întrebările fără capitol ales de tine urmează de acum aceste legături.” |
| 4 | Deschide un test EN în editor | La întrebarea I.2 eticheta e acum **→ A3** (automat), fără să fi editat testul |
| 5 | **Jurnal**, filtrul Conținut | „Legături automate EN modificate · Legături automate EN · 1 schimbare” cu „I.2: A2 → A3” |
| 6 | Pune I.2 înapoi pe A2 și salvează | Totul revine |
| 7 | Creează un capitol nou, pune-l la I.1 și salvează; apoi **Capitole EN → Șterge** pe el | Refuzat: „… e legătura automată pentru I.1. Alege alt capitol pentru aceste locuri în „Legături automate”, apoi șterge-l.” |
| 8 | Pune I.1 înapoi pe A1, apoi șterge capitolul | Șters; întrebările la care îl aleseseși revin la automat, iar jurnalul spune câte („1 întrebare sau cerință revine la legătura automată”) |

### 32. Barem din poze + propuneri AI la Subiectul III (V44) — ca profesor, apoi ca elev

Cere `AI_GRADING_ENABLED=true` în `backend/.env`. Cu `AI_GRADING_PROVIDER=fake` baremul și punctajele sunt inventate
(fără rețea, fără cost): fiecare grilă primește „b”, fiecare cerință un barem în doi pași, iar propunerea dă punctajul
maxim minus 1 la ultima cerință. Cu `gemini`, citește modelul `GEMINI_STRONG_MODEL` (implicit `gemini-4-argon`), cu
același proiect și aceeași cheie JSON ca importul din poze.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Deschide un test EN cu întrebări (editorul) | În meniul **Instrumente AI ▾**, lângă „Importă din text”: **Barem din poze (AI)** |
| 2 | Alege 1–2 poze cu baremul oficial → **Citește baremul** | „AI-ul citește baremul… poate dura un minut sau două”, apoi lista întrebărilor (I.1, II.3, III.2…) |
| 3 | La o grilă | „Acum: a) → b)” cu varianta propusă aleasă în listă; o poți schimba |
| 4 | La o problemă din Subiectul III | Câte o casetă cu baremul fiecărei cerințe a), b), editabilă; avertismentele AI-ului apar cu ⚠ |
| 5 | Debifează o întrebare, apoi **Aplică baremul (n)** | Se salvează doar cele bifate; în editor grila are varianta nouă, cerințele au baremul |
| 6 | Același lucru pe un test dat deja de elevi | Lista de variante e blocată („Testul a fost dat deja: varianta corectă nu se mai schimbă”); baremul scris se salvează |
| 7 | Ca elev: dă testul, fă poze la o problemă din Subiectul III care are barem, predă | — |
| 8 | Ca profesor: **Corectură → Corectează** lucrarea | Deasupra punctelor: „AI-ul citește rezolvarea…”, apoi **Propunere AI: x / y p · încredere …** cu motivul; sub fiecare cerință „AI: n p — motiv”; butonul propus are contur punctat |
| 9 | Apasă **Enter** pe cerința a) | Se salvează punctajul propus și trece la b); o cifră pune alt punctaj |
| 10 | **Acceptă propunerea AI** | Toate cerințele primesc punctajele propuse, „Salvat ✓”; lucrarea rămâne „În corectare” până la **Finalizează** |
| 11 | O lucrare predată înainte de pornirea funcției | Butonul **Cere propunere AI** (doar la răspunsurile cu poze și barem) |
| 12 | **Corectează pe întrebare** | Aceeași propunere, pe fiecare lucrare |
| 13 | Cu `AI_GRADING_ENABLED=false` | Nici butonul de barem, nici propunerile nu apar; corectura merge ca înainte |

### 33. Diagnostic pe greșeli (V47) — ca profesor, apoi ca elev

„Propune cu AI” apare doar cu `AI_IMPORT_ENABLED=true`. Cu `AI_PROVIDER=fake` textul e inventat, fără cost. Cu `gemini`
trimite doar textul întrebării și al variantelor, niciodată ceva despre elevi.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Teste → ⋯ → Statistici** pe un test cu grile notate | La fiecare grilă: câți elevi au ales fiecare variantă, ✓ la cea corectă, „Fără răspuns: n elevi” dacă e cazul |
| 2 | La o variantă greșită: **Ce greșeală ascunde?** → scrie textul → **Salvează** | Textul apare sub variantă; merge și pe un test dat deja |
| 3 | **Propune cu AI** în aceeași casetă | Caseta se umple, dar nu se salvează nimic până apeși **Salvează** |
| 4 | O variantă greșită aleasă de cel puțin 2 elevi și o cincime din clasă | Sus, „Greșeli frecvente”, cu cele mai alese trei și explicația lor |
| 5 | În editor: **Editează** întrebarea → **Mai multe opțiuni** | „Ce greșeală ascunde fiecare variantă greșită”, cu ce ai scris deja; se poate completa înainte să dea cineva testul |
| 6 | Ca elev: dă testul (cu o singură încercare, vezi §48), alege varianta explicată, predă | La rezultat, „De ce e greșit” cu textul tău; la o variantă fără text, doar răspunsul corect |
| 7 | Capitolul testului are exerciții | Pe întrebarea greșită, butonul **Exerciții: <capitol> →**, care deschide direct capitolul în Conținut; pe o întrebare corectă nu apare |
| 8 | **Exersează** același test și alege varianta explicată | Textul apare imediat, în caseta cu verdictul |
| 9 | **Recapitulare**, la aceeași grilă, a doua zi | Textul apare după **Verifică** |
| 10 | Ca părinte: rezultatul copilului | Aceeași casetă „De ce e greșit” |

### 34. Întrebări suspecte și răspuns corect schimbat — ca profesor

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Un test cu cel puțin 6 elevi notați, la care cei mai buni au ales aceeași variantă, alta decât cea marcată | Sus „De verificat întrebarea …”, iar pe întrebare „x din y elevi buni au ales varianta …”. „Buni” se calculează pe restul testului, fără întrebarea asta |
| 2 | Sub 6 elevi notați | Nicio alarmă: prea puține răspunsuri |
| 2a | Același test de la 1, pe **Acasă** și pe **Teste** | Acasă începe cu „De verificat”: „Titlu — 1 întrebare cu răspunsul marcat de verificat…”; rândul testului are „1 răspuns de verificat”; ambele duc la Statistici |
| 2b | Pe Statistici: click pe „întrebarea 1” din caseta de sus | Pagina coboară la întrebare, cu titlul vizibil sub antet; la varianta aleasă de cei buni **Asta e varianta corectă** e butonul plin; „Greșeli frecvente” nu o mai listează |
| 3 | La o întrebare fără alarmă: **Schimbă răspunsul corect ▾** (jos pe card), apoi la varianta care chiar e corectă: **Asta e varianta corectă** → **Schimbă și recalculează**. „Ce greșeală ascunde?” apare doar la variantele greșite alese de cineva | „Răspunsul corect e acum b). S-au schimbat n note.”; media și procentele se schimbă |
| 4 | Ca elev cu nota schimbată | Pe Acasă, nota apare iar ca „Nou”, cu punctajul nou |
| 5 | **Jurnal**, filtrul Teste | „Răspuns corect schimbat · … · răspuns corect a) → b), n note schimbate” |

### 35. Răspuns numeric (V48) — ca profesor, apoi ca elev

Se acceptă: `12`, `0,5`, `0.5`, `1/2`, `1:2`, `1 1/2`, `-3/4` și periodicele `0,(3)`, `1,2(3)`. Se compară valoarea, deci
la răspunsul `3/4` primesc puncte și `0,75`, și `6/8`. Radicalii și unitățile nu sunt numere aici: `2√3` sau `20 cm` rămân
întrebări cu rezolvare. `0,33` nu e `1/3`.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Adaugă întrebare → Tip: Răspuns numeric**, răspuns corect `20 cm` | „Scrie răspunsul corect ca număr…”; nu se salvează |
| 2 | Răspuns corect `3/4` | În editor: „Răspuns numeric”, „✓ Răspuns corect: 3/4” |
| 3 | **Importă din text** cu un rând `N: 3/4` sub enunț | Previzualizarea arată „răspuns numeric 3/4” |
| 4 | **⋯ → Vezi ca elev** | Caseta de răspuns, dezactivată, fără răspunsul corect |
| 5 | Ca elev: scrie `0,75` și iești din casetă | Punctul din bara de jos se umple; după reîncărcare numărul e tot acolo |
| 6 | Scrie `20 cm` | „Nu pare un număr…”, cât mai poți corecta |
| 7 | Pune DevTools → Network pe Offline și scrie un număr | Se comportă ca o grilă: răspunsul așteaptă și pleacă singur când revine conexiunea |
| 8 | Predă un test doar cu grile și întrebări numerice | Se notează imediat, nu așteaptă profesorul |
| 9 | Rezultatul | „Răspunsul tău: 0,75”, iar la unul greșit „Răspuns corect: 3/4” |
| 10 | **Exersează**: scrie un număr, ieși din casetă | Nu se trimite nimic până la **Verifică**; apoi verdictul și rezolvarea |
| 11 | **Corectură** pe lucrare | „Scris: 0,75 (5 p, corectat automat)”, fără formular de punctaj |
| 12 | **Statistici** | „Răspuns corect: 3/4”; `3/4` și `0,75` numărate împreună; **Asta e varianta corectă** pe alt număr recalculează notele |
| 13 | În editor, pe un test dat deja, schimbă răspunsul cu altă valoare | Refuzat, cu trimitere la Statistici; aceeași valoare scrisă altfel se salvează |

### 36. Capitolele din programa 2026 (V49) — ca profesor, apoi ca elev

V49 adaugă A12–A15 și G10 și completează 17 capitole cu temele cerute de programa din Monitorul Oficial nr. 860 bis/14.X.2026 (`docs/EN-capitole.md` §4). Pe o bază cu date, o pagină golită de profesor rămâne goală, iar un text rescris rămâne și primește completarea la sfârșit.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor: **Clase → Capitole EN** | A12–A15 la sfârșitul Algebrei, G10 la sfârșitul Geometriei, fiecare cu 5–7 modele |
| 2 | Elev: deschide **A14** | Formula cu $\Delta$ desenată corect; 6 modele; **Arată rezolvarea** |
| 3 | Elev: deschide **G4** | Teoria veche, apoi tabelul cu sin, cos, tg și ctg, cu fracțiile desenate; 7 modele |
| 4 | Elev: deschide **A1** | Teoria veche, apoi „Împărțirea cu rest”…; 8 modele, cele vechi primele |
| 5 | Profesor: **Capitole EN → Legături automate** | Capitolele noi se pot alege, dar niciun exercițiu nu e legat de ele |
| 6 | La o întrebare alege manual **A14**, apoi elevul o greșește | Pe rezultat apare „Vezi lecția: A14…” |
| 7 | **Sugerează capitolele (AI)** cu furnizorul `fake`, pe un enunț cu „probabilitatea” | Propune A15 |

### 37. Conectarea te duce unde voiai (orice rol)
Deconectat, deschide un link din aplicație, de ex. `/capitole/1?x=1` sau linkul „rezultatul e gata” din email → ajungi la **Autentificare**.
Conectează-te (parolă, cod 2FA sau Google) → ajungi **pe pagina cerută**, cu tot cu `?…`, nu pe Acasă.
- fără link cerut → Acasă, ca înainte
- **Ieșire** de pe o pagină, apoi altcineva se conectează pe același calculator → ajunge pe **Acasă**, nu pe pagina celui dinainte
- un link spre alt site (`//exemplu.ro`) sau spre `/login` nu e păstrat; o pagină pe care rolul tău n-o vede te trimite tot pe Acasă
- păstrat doar în tab-ul curent (`sessionStorage`, cheia `mathlms-return-to`), șters după ce ajungi

### 38. Timp suplimentar la testele cu cronometru (V56) — ca profesor, apoi ca elev
**Ca profesor:** **Elevi** → un elev → în cardul de sus „Timp suplimentar la testele cu cronometru”: **fără / +25 % / +50 % / +100 %**.
Se salvează la alegere: „Salvat. Contează de la următorul test început.”; **Istoric modificări** arată „Timp suplimentar schimbat · fără → +50 %”
(aceeași valoare aleasă din nou nu scrie alt rând). Un profesor vede doar elevii lui (altfel 404).
**Ca elev (cu +50 %):** pe un test de 120 de minute, „Testele mele”, Acasă și pagina de start arată **180 de minute**, iar nota de pe pagina de start
spune „…: 180 de minute, cu timpul tău suplimentar.”; cronometrul din test pornește de la 3:00:00.
- un test **deja început** își păstrează termenul (schimbarea contează de la următorul start); exersarea nu are cronometru, deci nici timp în plus
- serverul primește doar 0, 25, 50, 100 (altceva sau un cont care nu e de elev → 400; un elev care încearcă singur → 403); baza de date are același CHECK
- ștergerea contului (GDPR) pune timpul suplimentar înapoi la 0

### 39. Exersează capitolul EN — ca elev (`/capitole/:id` → `/capitole/:id/exersare`)
Pe pagina unui capitol EN, jos la „Mai departe”, primul buton e **Exersează capitolul** (doar pentru elev; profesorul și părintele nu-l văd).
Deschide până la **5 grile** legate de capitol (sau de un subcapitol al lui), **întâi cele greșite** ultima dată, apoi cele nerezolvate, apoi restul.
**Verifică** → imediat ✓/✗, varianta corectă marcată, „Ce a greșit” al profesorului și **Rezolvarea**; la final „Ai răspuns corect la 1 din 2.” cu **Încă o dată** și **Înapoi la capitol**.
- vin **doar** grile din teste pe care elevul **le-a predat** (răspunsurile sunt oricum pe pagina de rezultat) sau din teste cu **Permite exersarea**;
  niciodată dintr-un test încă nescris sau dintr-unul **început și nepredat**
- fără nimic de exersat: „Încă nu sunt grile din capitolul acesta pe care să le poți exersa. Apar aici după ce predai un test…”
- nu se salvează nimic: nu se dă notă, nu mută cutiile din **Recapitulare**, nu schimbă harta de capitole
- o întrebare din afara exersării (alt capitol, test nepredat) trimisă direct la API → **409**

### 40. Excepții la temă pentru un elev: termen propriu sau scutit (V57) — ca profesor, apoi ca elev
**Ca profesor:** **Teme** → o temă → **Cine a predat** → la un elev, butonul **⋯** („Excepții pentru …”):
- **Termen doar pentru el/ea** → dialogul „Termen pentru Ana Pop” cu termenul clasei precompletat → alege altă dată → **Salvează**.
  Sub nume apare „termen propriu: …”; restul clasei păstrează termenul temei.
- **Scutește de temă** → coloana Stare arată **Scutit**; pe card, „Predate x/y” nu-l mai numără și apare „· scutiți 1”.
- **Anulează scutirea** / **Înapoi la termenul clasei** → elevul revine la regula clasei (rândul din baza de date dispare).
- **Jurnal** (filtru Teme): „Excepție la temă pentru un elev · termenul clasei → scutit” (aceeași alegere din nou nu scrie alt rând).

**Ca elev (cu termen propriu):** Acasă și **Testele mele** arată termenul lui; „Termen depășit” abia după el; predat după termenul clasei,
dar înainte de al lui → **Predată**, nu „cu întârziere”. **Ca elev scutit:** tema nu mai apare deloc (nici la părinte), decât dacă a predat-o deja.
Pe pagina profesorului pentru acel elev tema apare cu insigna **Scutită**.
- termen propriu în trecut → „Termenul trebuie să fie în viitor”; un elev din altă clasă → 400 „Elevul nu este în clasa acestei teme”
- emailul de reamintire al clasei nu pleacă la un elev cu excepție (scutit sau cu termen propriu)
- (V63) elevul cu termen propriu primește propriul email cu ≤24 h înainte de **termenul lui**, o dată, cu data lui în text (și
  părintele, ca la clasă); o dată nouă a lui îl trimite din nou; scutitul sau cine a predat deja nu primește nimic.
  Cu Mailpit (`NOTIFY_ASSIGNMENT_REMINDER=true`): termen propriu peste ~12 h → în ≤15 min apare emailul cu acea dată.

### 41. +1 încercare pentru un singur elev (V58) — ca profesor, apoi ca elev
Pe un test cu **Încercări: 1** (din Setări), un elev l-a predat o dată și nu-l mai poate începe („Ai folosit toate încercările”).
- **Corectură** → lucrarea lui: sub „Trimis” apare **Încercări: 1 din 1** și butonul **+1 încercare** → „Ana mai poate da testul o dată.”, rândul devine „1 din 2”.
- sau **Teme** → **Cine a predat** → **⋯** la elev → **+1 încercare** (doar pe un test cu limită și doar la cine a predat).
- **Ca elev:** testul se poate începe din nou; pe pagina de start „Încercarea 2 din 2. Contează cea mai mare notă.” Colegii rămân la limita de 1.
- pe un test **fără limită** nu apare nimic (prin API → 400 „Testul nu are limită de încercări”); cel mult **10** încercări în plus per elev și test
- **Jurnal** (filtru Corectură): „O încercare în plus pentru un elev · încercări 1 → 2”, cu **Vezi lucrarea** spre lucrarea din care ai dat-o

### 42. O temă pentru mai multe clase deodată — ca profesor
**Teme → Dă o temă**: alegi testul, apoi **bifezi** clasele (cu o singură clasă, e deja bifată) și termenul → butonul spune **Dă tema (2 clase)**.
Apare câte o temă pe fiecare clasă, cu același termen; anunțul: „Tema „…” a fost dată claselor A, B, termen …”.
- un test rezervat unei clase arată doar clasa lui, bifată („Testul ales e doar pentru această clasă.”)
- totul sau nimic: dacă una dintre clase are deja tema (409), nu se creează nici la celelalte
- API: `POST /api/admin/assignments/batch` {quizId, schoolClassIds, dueAt}; o clasă trimisă de două ori contează o dată

### 43. Schimbă tipul unei întrebări dintr-o ciornă — ca profesor
Pe un test **Ciornă** pe care nu l-a dat niciun elev, **Editează** la o întrebare arată și **Tip** (grilă / cu rezolvare / numeric),
cu nota „Se poate schimba cât testul e ciornă. Enunțul rămâne…”. Schimbi tipul, completezi variantele / barem-ul / răspunsul → **Salvează**.
- enunțul, punctajul și indiciile rămân; un răspuns numeric dispare când întrebarea nu mai e numerică
- pe un test publicat sau deja dat, **Tip** nu apare; prin API → 400 „…doar cât testul e ciornă și nu l-a dat încă niciun elev.”

### 44. Caută și filtrează „Teste date” — ca elev
Pe **Testele mele**, de la 5 teste date în sus, deasupra listei „Teste date” apar căutarea **Caută test** și filtrul **Stare**:
Toate / Cu notă / Așteaptă nota / Doar exersate, cu „x din y”. Fără rezultate: „Niciun rezultat pentru filtrele alese. Șterge filtrele”.
- căutarea nu ține cont de diacritice („fractii” găsește „Fracții”); „De făcut” nu e filtrat

### 45. Temă de recuperare din harta pe capitole — ca profesor
**Clase → clasa → Rezultate**: sub „Media clasei” e rândul **Recuperare**, cu un buton pe fiecare capitol: **Temă (n)** = n elevi sub 50%
acolo (doar „Temă” dacă nu e niciunul). Dialogul „Temă de recuperare — <capitol>”: elevii sub 50% deja bifați (cei „fără date” nu),
testele publicate legate de capitol primele, termen implicit peste o săptămână la 20:00 → **Dă tema (n elevi)**.
- sub tabel: „Tema „…” a fost dată la n elevi, termen …” + **Vezi tema** (deschide tema în Teme)
- la **Teme**, rândul are eticheta „Recuperare · doar n elevi”; „Predate x/y” numără doar elevii aleși
- elevii nealeși nu văd tema (nici părinții lor) și nu primesc reamintirea; excepția „Excepții pentru X” merge doar pe elevii aleși
- un test deja dat ca temă clasei apare „(deja temă clasei — o refac)” și se poate alege: elevii aleși îl refac — tema nouă
  numără doar ce predau de acum („Neînceput” chiar dacă aveau notă), iar limita de încercări le pornește din nou (doar lor,
  nu și colegilor nealeși); tema veche a clasei rămâne neschimbată. O a doua temă pentru toată clasa cu același test: tot 409

### 46. Consumul AI al lunii — ca administrator
**Jurnal**: deasupra filtrelor, cardul **Consum AI luna aceasta** (doar dacă luna are apeluri AI): pe fiecare rând ce s-a cerut
(Propuneri de notă, Barem din poze, Import din poze, Sugestii de capitole, Explicații de greșeli), modelul, apelurile și tokenii
de intrare / ieșire. Contează **fiecare apel plătit**, și cele respinse după („AI-ul nu a găsit în poze o rezolvare”, răspuns tăiat)
sau cerute din nou — de aceea pot fi mai multe decât propunerile vizibile. Un profesor (rol TEACHER) nu îl vede (403).

### 47. Propuneri AI automate, pe test — ca profesor (cu AI_GRADING_ENABLED=true)
În **Corectură**, pe o lucrare care așteaptă nota, sub antet: **Propuneri AI automate la acest test**, **oprit** implicit (și pe
testele vechi). Oprit: predarea nu mai cere nimic singură; „Cere propunere AI” pe un răspuns merge ca înainte. Bifat: se cer
imediat pentru lucrările acelui test care așteaptă nota („Cerute acum pentru n răspunsuri…”), apoi pentru fiecare lucrare
predată. Propunerile se gândesc acum pe nivel LOW (`GEMINI_GRADING_THINKING`, înainte MEDIUM): compară câteva cu notele tale.

### 48. Răspunsurile corecte și rezolvarea vin cu nota — ca elev, apoi ca părinte
După nota finală elevul vede răspunsul corect, rezolvarea în pași (și la cerințe) și „De ce e greșit”, chiar dacă mai are
încercări. Până atunci rezultatul spune doar ✓/✗. La ultima încercare le vede imediat ce predă. Un test deschis pentru
exersare le arată oricum (exersarea le dă la fiecare răspuns).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor: test cu o problemă cu rezolvare și **Încercări: Oricâte**, fără exersare. Elev: dă testul, greșește o grilă, predă | ✓/✗ la fiecare grilă; nici „Răspuns corect”, nici **Rezolvare**, nici „De ce e greșit”; sus: „Răspunsurile corecte și rezolvarea apar după ce termini testul și primești nota.” |
| 2 | Profesor: notează problema, **Finalizează** | La elev: răspunsul corect, **Rezolvare** în pași la grilele greșite și la a), b), „De ce e greșit”; la grilele corecte nici rezolvare, nici „Întreabă profesorul” |
| 3 | Elevul începe testul din nou și deschide rezultatul vechi | Cheia dispare până predă |
| 4 | Profesor: o temă de recuperare cu același test | Cheia dispare până când e notată și lucrarea nouă |
| 5 | Test cu o singură încercare și o problemă | Cheia apare imediat ce predă, înainte de notă |
| 6 | Test deschis pentru exersare, 2 încercări | Cheia apare de la prima predare |
| 7 | **Recapitulare** a doua zi și **Exersează capitolul** EN | Grilele unui test fără notă finală nu apar |
| 8 | Ca părinte: rezultatul copilului de la pasul 1 | Aceeași regulă: „…după ce elevul termină testul și primește nota.” |
| 9 | Elev, la o greșeală: **Întreabă profesorul despre această întrebare**. Profesor: **Mesaje** | Deasupra mesajelor: enunțul, figura, cerințele și rezolvarea; **Pune rezolvarea în mesaj** o scrie în casetă. Elevul vede acolo rezolvarea doar dacă o vede și pe rezultat |

### 49. Temă programată („Programează”) — ca profesor, apoi ca elev
La **Dă o temă** (și la **Publică → Dă-l și ca temă**) bifează **Programează: apare elevilor mai târziu** → **Apare elevilor la**
(implicit mâine la 08:00). Până atunci elevii și părinții nu văd tema și nu pleacă nicio reamintire. **Testul** se ascunde doar
dacă e publicat odată cu tema (**Publică → Dă-l și ca temă**) — și atunci de la toți elevii, din orice clasă, până la data
apariției. Un test deja publicat rămâne vizibil celor care îl văd (V66, audit 2026-11-12).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor: test nou pentru **Toți elevii**, **Publică → Dă-l și ca temă** clasei A, termen peste 3 zile, programată peste o zi | La **Teme**: eticheta „Programată · apare …” |
| 2 | Elev din clasa A, apoi elev din clasa B: **Testele mele** și **Teme** | Testul nu apare la niciunul; `/quizzes/<id>` direct → „nu există” (404) |
| 2b | Profesor: test **deja publicat** clasei A, pe care un elev l-a început; **Dă o temă** cu el, programată peste o zi | Dialogul spune „Testul, deja publicat, rămâne…”; elevul vede testul și își reia încercarea; tema apare abia la data aleasă |
| 3 | Dialogul cu data apariției după termen, sau în trecut | „Tema trebuie să apară înainte de termen.” / „…trebuie să fie în viitor.”; nimic creat |
| 4 | Profesor: ⋯ pe temă → **Mută data apariției** | Data nouă în etichetă |
| 5 | ⋯ → **Dă-o acum** | „Tema … e acum vizibilă pentru …”; eticheta dispare; elevul vede tema și testul |
| 6 | După pasul 5, PUT `/api/admin/assignments/<id>/release` cu o dată | 400 „Tema e deja vizibilă elevilor” (o temă văzută nu se mai ascunde) |
| 7 | Pagina elevului (Elevi → elev) înainte de pasul 5 | Tema apare cu eticheta „Programată” (doar profesorul o vede) |

### 50. Ordine diferită la fiecare elev — ca profesor, apoi ca 2 elevi
Pe pagina testului (de la 2 întrebări): **Ordine diferită la fiecare elev** → **Amestecă întrebările (fiecare rămâne în subiectul
ei)** și **Amestecă variantele de la grile**. Se aplică doar încercărilor începute de acum.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Bifează ambele; doi elevi încep testul | Fiecare are altă ordine a întrebărilor și a variantelor; numerotarea e tot 1, 2, 3… |
| 2 | Un elev iese și reintră în test | Aceeași ordine ca la început |
| 3 | Test EN cu SUBIECTUL I/II/III | Întrebările se amestecă doar în subiectul lor; subiectele rămân în ordine |
| 4 | Profesorul debifează în timp ce un elev lucrează | Lucrarea deschisă își păstrează ordinea; următoarea încercare vine în ordinea profesorului |
| 5 | Corectura / statistici / rezultatul elevului | Corectura și statisticile rămân în ordinea profesorului; rezultatul elevului urmează ordinea propriei încercări, inclusiv literele variantelor; notele nu depind de ordine |
| 6 | **Copiază și editează** pe test | Copia păstrează bifele |

### 51. A doua încercare și indicii la exersare — ca elev (Recapitulare și Exersează capitolul)
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Alege o variantă greșită → **Verifică** | „✗ Nu e corect. Mai încearcă o dată — prima încercare s-a socotit deja.”; varianta greșită tăiată și blocată; răspunsul corect NU e marcat; „Ce arată greșeala” (dacă profesorul a scris-o) |
| 2 | Alege varianta bună → **Verifică din nou** | „✓ Corect, din a doua încercare! Data viitoare o știi din prima.” + rezolvarea; ✓ pe varianta bună |
| 3 | Sau **Arată răspunsul** | Feedbackul obișnuit („✗ Greșit — răspunsul corect e marcat cu ✓.”) |
| 4 | La final la Exersează capitolul | „Ai răspuns corect la x din y” numără doar prima încercare; la Recapitulare cutia Leitner se mută tot după prima |
| 5 | O întrebare cu indicii (scrise de profesor) | **Arată indiciul 1 din n** → apar pe rând; după verificare nu mai apar |

### 52. „Încă 5” după recapitularea zilei — ca elev
Când recapitularea de azi e gata (sau nu era nimic de azi), sub „Gata pe azi!” apare **Încă 5 întrebări**: alte întrebări
de-ale elevului — întâi cele scadente rămase peste limita de 10, apoi cele din cutia cea mai mică. Răspunsurile **nu se
salvează**: nu mută cutia, nu schimbă data la care revine întrebarea, nu intră în „Azi x / y” și nici în serie.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev cu recapitularea de azi terminată | „Gata pe azi!” + **Încă 5 întrebări** și „Exersare în plus: nu schimbă când revin în recapitulare.” |
| 2 | Apasă; răspunde | Același card (a doua încercare, indicii); sub feedback „Exersare în plus: întrebarea revine în recapitulare tot când era programată.”; „Azi” nu crește |
| 3 | **Termină** → **Încă 5** | Alte întrebări, niciuna din cele deja văzute în sesiune |
| 4 | Când nu mai e nimic | „Ai trecut prin toate întrebările tale. Revino mâine!”; butonul dispare |
| 5 | Elev fără nicio întrebare de recapitulat | Fără buton (doar „Încă nu ai nimic de recapitulat…”) |
| 6 | Cât mai are întrebări de azi | GET `/api/quiz/review/extra` → listă goală (întâi cele de azi) |

### 53. „Revin la ea” în timpul testului — ca elev
Lângă titlul fiecărei întrebări: **Revin la ea** (steag). Marcajul e o notiță a elevului: nu se notează, nu ajunge la
profesor și stă pe acest dispozitiv (pe încercare), până la predare.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Apasă **Revin la ea** la întrebarea 2 | Butonul devine „Marcată” (galben, apăsat); în bara de jos, la „2”, un steag mic |
| 2 | Încă o apăsare | Marcajul dispare |
| 3 | Marchează, **Salvează și ieși**, apoi **Continuă testul** (același dispozitiv) / reîncarcă pagina | Marcajul e tot acolo |
| 4 | **Trimite lucrarea** cu întrebări necompletate | Mesajul obișnuit + „Ai marcat să revii la întrebarea 2.” |
| 5 | **Trimite lucrarea** cu toate completate, dar una marcată | „Trimiți lucrarea?” + „Ai marcat să revii la…” + **Mergi la întrebarea X** (închide dialogul, duce la ea) |
| 6 | Predă, apoi dă testul din nou (altă încercare) | Nimic marcat: fiecare încercare are marcajele ei |
| 7 | Cititor de ecran pe bara de jos | „Întrebarea 2, fără răspuns, marcată să revii” |

### 54. Recapitulare amestecată — ca elev
Întrebările de azi vin **amestecate**: două din același test (sau de la același capitol EN ales de profesor) nu vin una
după alta, cât timp se poate evita. Se schimbă doar **ordinea** — care întrebări vin azi, cutiile și datele rămân la fel.
Titlul testului din care vine întrebarea apare abia **după „Verifică”**, ca să nu spună dinainte ce metodă se folosește.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev cu întrebări scadente azi din **două teste** (de ex. a greșit ieri câte 3 la fiecare) → **Recapitulare** | Întrebările alternează între cele două teste, nu vin 3 și 3 |
| 2 | Înainte de „Verifică” | Deasupra enunțului scrie doar „Întrebarea 1 din N”, fără titlul testului |
| 3 | Alege o variantă → **Verifică** (la un răspuns greșit: **Arată răspunsul**) | Titlul testului apare acum, lângă feedback |
| 4 | Reîncarcă pagina | Aceeași ordine (nu se amestecă la întâmplare) |
| 5 | Elev cu întrebări dintr-un singur test | Ordinea de dinainte (cele mai vechi întâi) |
| 6 | **Exersează capitolul** (pagina unui capitol EN) | Titlul testului se vede de la început, ca până acum |
| 7 | „Încă 5” după ce termini ziua | Ordinea de dinainte: cele mai slabe întâi |

### 55. „Cât de bine o știi?” în recapitulare — ca elev
Înainte de „Verifică”, elevul poate apăsa **Am ghicit / Cred că da / Știu sigur** (opțional). Nu intră niciodată în
notă. Un răspuns corect cu „Am ghicit” **rămâne în aceeași cutie** (revine după același interval), iar după cel puțin
5 răspunsuri „Știu sigur” apare sub statistici: „Când ai zis «Știu sigur», ai avut dreptate la X din Y.” (V68)

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Recapitulare** → alege o variantă | Sub enunț: „Cât de bine o știi?” cu cele trei butoane |
| 2 | Apasă **Am ghicit**, apoi din nou **Am ghicit** | Primul click îl marchează, al doilea îl scoate |
| 3 | Răspuns **corect** cu **Am ghicit** → **Verifică** | Mesajul „Ai zis că ai ghicit, așa că întrebarea rămâne în aceeași cutie...”; butoanele dispar |
| 4 | **Următoarea** | Butoanele apar din nou, niciunul apăsat |
| 5 | În DB: `SELECT correct, confidence FROM review_answers ORDER BY id DESC LIMIT 3;` | `GUESS` la răspunsul de la pasul 3; `NULL` la unul dat fără să apeși |
| 6 | Răspuns corect cu **Știu sigur** | „Revine pe ...” mai târziu decât la „Am ghicit” (urcă o cutie) |
| 7 | După 5+ răspunsuri „Știu sigur” | Linia „Când ai zis „Știu sigur”, ai avut dreptate la X din Y.” sub statistici |
| 8 | „Încă 5” după ce termini ziua | Butoanele nu apar (acolo nu se salvează nimic) |
| 9 | **Contul meu → Cere datele mele** (GDPR), deschide ZIP-ul din email | La recapitulări apare câmpul `confidence` |

### 56. Notele clasei în CSV — ca profesor
Pe tabul **Rezultate** al unei clase, butonul **Descarcă notele (CSV)** descarcă un fișier: elevii pe rânduri, testele
clasei pe coloane (făcute pentru ea sau date ca temă), în fiecare celulă nota care contează (cea mai mare). Un test la
care nu are nimeni notă nu apare. Fișierul se deschide corect în Excel în română (`;`, diacritice, virgulă zecimală).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → **Clase** → o clasă → **Rezultate** → **Descarcă notele (CSV)** | Se descarcă `note-<clasa>.csv` |
| 2 | Deschide fișierul în Excel | Un rând pe elev, diacriticele corecte, note ca numere (`8,20`, `10`) |
| 3 | Un elev care a refăcut un test | Apare nota mai mare |
| 4 | Un test dat clasei ca temă (deschis pentru toți) | Are coloana lui |
| 5 | Un elev fără notă la un test | Celula e goală |
| 6 | Ca alt profesor, deschide direct `/api/admin/classes/<id>/grades.csv` | 404 |
| 7 | Un elev cu numele care începe cu `=` (de ex. `=1+1`) | În Excel se vede ca text `=1+1`, nu se calculează |

### 57. „Nu înțeleg…” — asistentul AI al elevului (V69) — ca elev, apoi ca profesor
Elevul scrie ce nu înțelege, iar un model AI răspunde în 2–3 propoziții **doar din lecțiile EN**, cu link la lecție
(„Deschide lecția A7, pagina 34”) și la „Exersează capitolul”. Nu rezolvă exerciții. Când lecțiile nu au nimic apropiat
scrie „Nu am asta în manual.”, iar întrebarea ajunge în lista profesorului (fără nume, 30 de zile). Oprit cât timp
elevul are un test cu notă deschis; un număr de întrebări pe zi.

**Pregătire:** e oprit implicit. Pornește backend-ul cu `GEMINI_*` completate,
`TUTOR_ENABLED=true` și **`TUTOR_STUDENT_ENABLED=true`**
(opțional `TUTOR_STUDENT_DAILY_LIMIT=3` ca să testezi limita). Cât timp lecțiile nu sunt încărcate în `tutor_chunks` (local sunt
doar câteva bucăți din capitolul I), aproape orice întrebare primește „Nu am asta în manual.”: e comportamentul corect.
Textul scris de elev pleacă la furnizorul modelului (Gemini).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev → orice pagină | Butonul **Nu înțeleg…** jos în dreapta (pe telefon, deasupra barei de jos) |
| 2 | Pornește backend-ul fără `TUTOR_STUDENT_ENABLED` | Butonul nu apare deloc; `POST /api/quiz/tutor/explain` → 404 |
| 3 | Deschide caseta | Sus: „Asistent AI. Răspunsurile sunt scrise automat de un model de inteligență artificială, doar din lecțiile EN... Poate greși” |
| 4 | Scrie o întrebare despre un capitol care are text în lecții (de ex. „ce sunt numerele naturale?”) → **Întreabă** | 2–3 propoziții marcate „Răspuns AI”, butoanele **Deschide lecția …, pagina …** și **Exersează capitolul**; „Îți mai rămân N întrebări azi” scade cu 1 |
| 5 | Click pe **Deschide lecția** | Se deschide capitolul, derulat la secțiune |
| 6 | Scrie o continuare scurtă („și dacă e 0?”) | Răspunsul ține cont de întrebarea de dinainte |
| 7 | Scrie un exercițiu („rezolvă 2x + 4 = 10”) | Numește regula și trimite la lecție, fără calcul și fără rezultat |
| 8 | Întreabă ceva ce nu e în lecții („ce este un logaritm?”) | „Nu am asta în manual. Am trimis întrebarea profesorului tău…”, fără link |
| 9 | Profesor → **Clase** → clasa elevului → **Rezultate** | La final: „Întrebări fără răspuns în lecții”, cu întrebarea de la pasul 8 și data, fără numele elevului |
| 10 | Ca alt profesor: `/api/admin/classes/<id>/tutor-questions` | 404 |
| 11 | Elev: începe un test cu notă (nu exersare) și, din altă filă, deschide caseta | „Asistentul e oprit cât timp ai un test deschis: „…”. Termină-l, apoi întreabă.”, fără câmp de scris |
| 12 | Predă testul, redeschide caseta | Poți întreba din nou |
| 13 | Cu `TUTOR_STUDENT_DAILY_LIMIT=3`, pune 4 întrebări | La a 4-a: „Ai folosit toate cele 3 întrebări de azi...”; butonul **Întreabă** e dezactivat |
| 14 | Oprește internetul serverului și întreabă | „Asistentul nu e disponibil acum. Încearcă mai târziu.”; întrebarea rămâne în casetă și **nu** se consumă din limita zilei |
| 15 | În DB: `SELECT * FROM tutor_unanswered_questions ORDER BY id DESC LIMIT 3;` și `SELECT * FROM tutor_daily_usage;` | Doar întrebările fără răspuns (nu și cele cu răspuns); un rând pe elev și zi. În fiecare noapte (04:25) se șterg întrebările mai vechi de 30 de zile, și cu căsuța oprită |
| 16 | **Admin → Consumul AI** | Linia `tutor-explain` |
| 17 | Elev → **Contul meu → Cere datele mele** (GDPR), deschide ZIP-ul | În `manifest.json`: `tutorQuestions` cu întrebările lui fără răspuns |
| 18 | Elev → **Contul meu → Șterge contul** (confirmă din email) | Rândurile lui din cele două tabele dispar |

**Teste automate:** `StudentTutorIntegrationTest` (Testcontainers: linkuri, lista profesorului, test deschis → 409,
limita → 429, eroare tutor → nu se consumă, GDPR), `StudentTutorServiceTest` (oprit implicit), `TutorWritersTest`
(doar din pasaje, refuz, continuări), `StudentTutorBox.test.tsx` și `TutorQuestionsSection.test.tsx` (Vitest), `StudentTutorE2eTest` (în browser, cu un Gemini de probă).

### 58. „De ce am greșit?” pe pagina de rezultat (V70) — ca elev, apoi ca profesor, apoi din nou ca elev
**Deocamdată scos:** elevul nu vede butonul „De ce am greșit?” (`frontend/src/lib/inWork.ts`). Pașii de mai jos sunt pentru când e
pornit la loc.

Sub o grilă greșită, elevul apasă **De ce am greșit?** dacă profesorul n-a scris încă explicația variantei alese. Cererea
ajunge la profesor: pe **Statistici**, lângă variantă, apare câți elevi au întrebat. Profesorul scrie explicația sau apasă
**Propune din lecții** (tutorul o scrie doar din lecțiile EN și arată lecția citată), o corectează și o salvează. De
atunci, **toți** elevii care au ales acea variantă văd explicația pe rezultat, cu **Deschide lecția …, pagina …**. Nimic
generat de AI nu ajunge la elev nevăzut de profesor; un apel AI pe variantă, nu pe elev.

**Pregătire:** butonul elevului și lista profesorului merg mereu. **Propune din lecții** apare doar cu `TUTOR_ENABLED=true`
(și `GEMINI_*`); cât timp lecțiile nu sunt încărcate în `tutor_chunks`, răspunsul e de
obicei „Nu am asta în manual.”, iar profesorul scrie explicația de mână.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev: un test cu o singură încercare, o grilă greșită fără explicație → pagina de rezultat | Sub întrebare: butonul **De ce am greșit?** |
| 2 | Apasă-l | „Ai întrebat „De ce am greșit?”. Profesorul scrie explicația, iar ea apare aici.”; reîncarcă pagina: mesajul rămâne |
| 3 | Un test cu încercări rămase | Butonul nu apare (nici răspunsul corect nu se vede încă) |
| 4 | O grilă la care ai răspuns corect, sau una a cărei variantă are deja explicație | Fără buton (la a doua se vede explicația) |
| 5 | Profesor → pagina principală | Secțiunea „Elevii întreabă „De ce am greșit?”” cu testul, „1 elev, 1 variantă”; click → Statistici |
| 6 | Pe Statistici, la varianta aleasă | „1 elev a întrebat „De ce am greșit?”” deasupra butonului **Ce greșeală ascunde?** |
| 7 | **Ce greșeală ascunde?** → **Propune din lecții** (cu tutorul pornit) | Textul în casetă + „Din lecția A…, pagina …”; nimic salvat încă |
| 8 | (Opțional) **Fără lecție**, apoi **Salvează** | Explicația se salvează fără link |
| 9 | Salvează cu lecția | Lângă variantă: explicația și „Lecția A…, pagina …”; numărul de cereri dispare, testul dispare de pe pagina principală |
| 10 | Elevul reîncarcă rezultatul | „De ce e greșit” cu explicația profesorului și **Deschide lecția A…, pagina …** (deschide capitolul la secțiune) |
| 11 | Alt elev care a ales aceeași variantă | Vede aceeași explicație, fără să fi întrebat |
| 12 | Profesor: golește explicația și salvează | Dispar și explicația, și linkul |
| 13 | Ca alt profesor: `POST /api/admin/quiz-options/<id>/mistake-from-lessons` | 404 |
| 14 | În DB: `SELECT * FROM mistake_explanation_requests;` | Un rând pe (variantă, elev) cât timp așteaptă; zero după salvare |
| 15 | Elev → **Contul meu → Cere datele mele** | În `manifest.json`: `explanationRequests` cu cererile încă fără răspuns |

**Teste automate:** `WhyWrongIntegrationTest` (Testcontainers: cerere, numărul pe Statistici, salvare cu lecție, toți
elevii o văd, reguli 409/404, propunerea din lecții, GDPR), `MistakeDraftServiceTest`, `tutor/tests/test_mistake.py` +
`test_api.py` (pytest), `WhyWrong.test.tsx`, `MistakeEditor.test.tsx`, `ExplanationRequestsSection.test.tsx` (Vitest).

### 59. „Dă-mi una asemănătoare” pe pagina de rezultat (V71) — ca elev
**Deocamdată scos:** elevul nu vede butonul „Dă-mi una asemănătoare” (`frontend/src/lib/inWork.ts`). Pașii de mai jos sunt pentru când e
pornit la loc.

Sub o întrebare greșită, butonul **Dă-mi una asemănătoare** aduce până la 3 grile și exemple rezolvate apropiate ca sens,
cele mai apropiate primele: grilele doar din testele pe care elevul are voie să le exerseze (predate fără încercări
rămase sau deschise pentru exersare, niciodată unul nescris încă), exemplele din lecțiile EN. E doar căutare prin
embedding-uri calculate dinainte, fără text generat. Răspunsurile se verifică pe loc și nu se salvează nicăieri.

**Pregătire:** embedding-urile se calculează de tutor: `cd tutor && uv run python -X utf8 -m tutor.similar_index --dry-run`
(arată câte ar face), apoi fără `--dry-run` (plătit, câțiva cenți pentru toată banca). Cu `TUTOR_ENABLED=true` backend-ul
o face singur în fiecare noapte la 03:30. Ai nevoie de cel puțin o întrebare apropiată într-un test exersabil.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev → rezultatul unui test → o întrebare greșită | Butonul **Dă-mi una asemănătoare** (nu și la cele corecte) |
| 2 | Înainte de indexare, apasă-l | „Încă nu am căutat exerciții asemănătoare pentru această întrebare. Revino mâine.” |
| 3 | Rulează indexarea, reîncarcă, apasă din nou | „Întrebarea 1 din N”: o grilă apropiată ca sens, cu variantele, fără răspuns marcat |
| 4 | Alege o variantă → **Verifică** | Corect/greșit pe loc, cu rezolvarea (la greșit, încă o încercare, ca la exersare) |
| 5 | **Următoarea** până la un exemplu rezolvat | „Exemplul … din …”, enunțul; **Arată rezolvarea** o afișează; **Deschide lecția …** duce la capitol |
| 6 | Un test pe care elevul nu l-a scris încă (fără exersare permisă) are o întrebare foarte apropiată | Nu apare niciodată |
| 7 | Aceeași întrebare copiată în alt test | Nu apare (nu e nimic nou de exersat) |
| 8 | Ca alt elev, `GET /api/quiz/items/<id>/similar` pentru o întrebare dintr-un test pe care nu l-a dat | 404 |
| 9 | Schimbă enunțul unei întrebări, rulează indexarea din nou | „Noi: 1, neschimbate: …”: doar enunțul schimbat se trimite din nou |
| 10 | În DB: `SELECT count(*) FROM similar_index;` | Câte un rând pe întrebare și pe exemplu |

**Teste automate:** `SimilarPracticeIntegrationTest` (Testcontainers + pgvector: ordinea după distanță, doar ce poate
vedea elevul, fără copii, neindexat, verificarea răspunsului), `SimilarIndexJobTest`, `tutor/tests/test_similar_index.py`
(pytest: un embedding pe enunț, a doua rulare doar ce s-a schimbat, alt model → reindexare, simulare, ruta HTTP),
`SimilarPractice.test.tsx` (Vitest).

### 60. „Ce merită exersat” pe Progresul meu — ca elev
Un card cu cel mult 3 capitole EN la care elevul stă cel mai prost, calculate doar din răspunsurile lui (fără AI, nimic
trimis la Google). Un capitol intră sub 70% din puncte (ultimul răspuns la fiecare întrebare, ca pe hartă) și doar dacă
are cel puțin 2 întrebări. Cel mai slab primul; la egalitate, cel cu mai multe greșeli date cu „Știu sigur”. Pentru
fiecare: de ce, în cifre, plus **Deschide lecția** (doar dacă pagina are conținut) și **Exersează capitolul**.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev nou, fără niciun răspuns → **Progresul meu** | „Ce merită exersat” cu „Nu ai niciun capitol sub 70%…” |
| 2 | Predă un test cu grile legate de capitole EN, greșind 2 din 3 la un capitol | Capitolul apare: „Ai 33% din puncte, din 3 întrebări. În ultimele 2 săptămâni ai greșit 2 din 3.” |
| 3 | Greșește o singură întrebare la alt capitol | Nu apare (o singură întrebare nu spune nimic) |
| 4 | La recapitulare, răspunde greșit cu **Știu sigur** la o întrebare din capitol | Apare „O dată ai zis „Știu sigur” și era greșit.” |
| 5 | Patru capitole slabe | Doar cele mai slabe 3, cel mai slab primul |
| 6 | **Deschide lecția** la o secțiune | Se deschide capitolul ei, derulat la secțiune |
| 7 | **Exersează capitolul** | Exersarea pe capitol (`/capitole/<id>/exersare`) |
| 8 | Refă întrebările greșite corect (exersare sau recapitulare) | Procentul crește; peste 70% capitolul dispare |
| 9 | Ca profesor: `GET /api/quiz/weak-spots` | 403 |

**Teste automate:** `WeakSpotsTest` (ordinea, pragurile, ultimul răspuns, „Știu sigur”), `WeakSpotsIntegrationTest`
(Testcontainers: date reale, secțiune → capitol, fără răspunsuri, doar elevul), `weakSpots.test.ts` și
`WeakSpotsSection.test.tsx` (Vitest).

### 61. Rezultatul final la Subiectul III, verificat fără AI (V72) — ca profesor, ca elev, apoi din nou ca profesor
La o cerință a unei probleme cu rezolvare, profesorul poate scrie **rezultatul final** lângă barem. Elevul îl tastează
lângă poză (nu vede niciodată rezultatul din barem), iar la corectură serverul compară cele două valori — fără AI, fără
tokeni, fără să citească poza. Rezultat corect = se **propune** punctajul întreg al cerinței (contur punctat, Enter îl
ia); profesorul confirmă după ce se uită la rezolvare. Rezultat greșit sau lipsă = nicio propunere. Doar numere:
`12`, `0,5`, `1/2`, `1 1/2`, `0,(3)` — cu radicali sau unități cerința rămâne fără rezultat de tastat. Merge cu
`AI_GRADING_ENABLED=false`.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → Teste → un test → **Adaugă întrebare**, tip „Cu rezolvare”, **Adaugă cerința a)** „Arată că…”, **b)** „Calculează aria.” cu **Rezultat final b)** = `24` | Câmpul „Rezultat final” sub baremul fiecărei cerințe; a) rămâne gol |
| 2 | Scrie `24 cm` la rezultatul final | Avertisment galben „Scrie doar numărul…”; la **Salvează** serverul refuză (400) |
| 3 | **Previzualizare** | La problemă: „Tastează și rezultatul final la b), fără să vadă rezultatul din barem.” — `24` nu apare nicăieri |
| 4 | Publică; ca elev, deschide testul | Sub cerințe: „Rezultatul la b)” cu o casetă; pentru a) nu e casetă |
| 5 | Tastează `24,0`, ieși din casetă; **Salvează și ieși**, apoi redeschide testul | `24,0` e la loc (și fără nicio poză încărcată) |
| 6 | Tastează `24 cm` | „Nu pare un număr. Scrie doar numărul, fără litere sau unități.” |
| 7 | Încarcă o poză, predă | Lucrarea ajunge la corectat; nota nu există încă (nimic nu se punctează singur) |
| 8 | Profesor → **De corectat** → lucrarea | La b): „Rezultat scris de elev: 24,0 ✓ corect · verifică rezolvarea din poză”, iar butonul **3** are contur punctat |
| 9 | Focus pe punctele cerinței b), **Enter** | Se iau 3 p și se salvează; poți da și mai puțin cu un clic |
| 10 | Alt elev tastează `25` | „✗ greșit · în barem: 24”, niciun buton conturat |
| 11 | Alt elev nu tastează nimic | „Elevul nu a scris rezultatul final · în barem: 24” |
| 12 | Profesor: corectează rezultatul din barem la `25` pe testul deja dat | Se salvează (nu e blocat ca punctajul); lucrarea de la pasul 10 arată acum „✓ corect” |
| 13 | Finalizează; ca elev, pagina de rezultat (test cu o singură încercare) | La b): „Rezultatul tău: 24,0 ✓ corect” (sau „✗ greșit · în barem: …”) |
| 14 | Test cu 2 încercări, după prima predare | „Rezultatul tău: 24,0” — fără ✓/✗ și fără rezultatul din barem cât timp mai poate da testul |
| 15 | Contul meu → **Descarcă datele mele** | În `manifest.json`, la răspuns: `"typedResults": ["b) 24,0"]` |
| 16 | Copiază testul | Copia păstrează rezultatul final al cerințelor |

**Teste automate:** `ResultCheckTest` (aceeași valoare scrisă altfel, lipsă ≠ greșit), `ItemResponseTest` (setul
întreg, cerință străină, retrimitere întârziată), `PartResultIntegrationTest` (Testcontainers: elevul nu primește
rezultatul așteptat, verificarea pentru profesor, cheia ascunsă la reluare, corectarea rezultatului pe un test dat,
copie), `GdprExportServiceTest`; în frontend `ResultCheckLine.test.tsx`, `ItemGradeForm.test.tsx`,
`TakeQuizPage.test.tsx` (salvare la pauză, setul întreg, exersare), `ItemDialog.test.tsx`, `answerQueue.test.ts`,
`AttemptResultView.test.tsx`, `AdminQuizPreviewPage.test.tsx`.

### 62. Lecții din poze pe capitolele EN, pentru „Propune din lecții” — ca profesor, apoi din terminal
Pozele (sau PDF-ul) puse pe pagina unui capitol EN devin pasajele în care caută „Propune din lecții”, „Sugerează indicii
(AI)” și caseta „Nu înțeleg…”. Pasajele rămân pe capitolul pe care ai pus pozele, oricare ar fi cartea sau caietul din
poze. Citirea pozelor e plătită o dată pe poză (plafon `--max-usd`); pasul 3 nu costă nimic.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → Clase → **Capitole EN** → A1 → **Materia** → **Adaugă poze** (2 poze cu teorie, din orice sursă) | Pozele apar pe pagină ca „Pagina 1 din 2”, „Pagina 2 din 2” |
| 2 | Din `tutor/`: `uv run python -X utf8 -m tutor.build_chapter A1 --dry-run` | „2 poze, 0 deja transcrise, 2 de transcris” și linia „Pasajele rămân pe pagina A1…”; nimic trimis |
| 3 | Aceeași comandă pe un capitol fără poze (`A2`) | „nicio poză încărcată pe pagina capitolului” |
| 4 | `uv run python -X utf8 -m tutor.build_chapter A1 --max-usd 0.10` (apel plătit) | Costul pe fiecare poză, apoi „Chunk-uri pentru bot: N noi…”; nicio linie `ATENȚIE: … NU au fost salvate` |
| 5 | Textul paginii A1 (scris de tine) | Neschimbat: „0 subcapitole scrise, 1 păstrate (au text de la profesor)” |
| 6 | Statistici la un test → o variantă greșită de la o întrebare din S I.1 → **Propune din lecții** | O explicație propusă + „Din lecția A1, pagina 1 sau 2” (nu „Nu am asta în manual.”) |
| 7 | Șterge prima poză de pe A1, rulează din nou comanda de la pasul 4 | „0 de transcris”, 0 chunk-uri noi; citările spun acum „pagina 1” pentru fosta a doua poză |
| 8 | `uv run python -X utf8 -m tutor.build_chapter AI --dry-run` (capitol al manualului) | Linia „Capitol din manual: pasajele se împart după cuprinsul manualului…” |

**Teste automate** (`tutor/`, `uv run pytest -q`): `test_chunking.py` (cu `home` nimic nu pleacă pe alt capitol; pagină
din afara cuprinsului păstrată), `test_store.py` (`whole_source`: renumerotare după o poză ștearsă, fără embedding nou),
`test_build_chapter.py` (poze pe A1 → pasaje pe A1 cu pagina și poza lor; textul profesorului păstrat; capitolele
manualului neschimbate; pasajele fără pagină sunt raportate; poziția din examen le găsește).

### 63. Ținta la EN și planul pe săptămâni (V84) — ca administrator, ca elev, ca profesor, apoi ca părinte
Elevul își alege nota pe care o vrea la EN; administratorul pune o singură dată data examenului. Planul **nu se
salvează**: e calculat la fiecare deschidere din răspunsurile elevului (capitolele care i-ar urca cel mai mult nota
estimată, × 1,5 unde a greșit cu „Știu sigur”; capitolele puse de profesor primele), până când câștigurile acoperă
diferența până la țintă. 2–4 capitole pe săptămână; ultimele 3 săptămâni sunt simulări + recapitulare. Fără AI.
„În urmă” = estimarea e cu peste 0,3 sub linia dreaptă de la nota din ziua în care și-a pus ținta până la țintă în
ziua examenului, niciodată în primele 14 zile.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Ca administrator: **Capitole EN** → câmpul **Data EN** gol | „Fără dată, elevii nu au plan…” |
| 2 | Alege o zi din trecut → **Salvează data** | „Data EN nu poate fi în trecut.” |
| 3 | Alege ziua examenului (peste ~3 luni) → **Salvează data**; apoi **Jurnal** | „Salvat.”; în jurnal „Data EN stabilită” cu „— → zz.ll.aaaa” |
| 4 | Ca elev cu sub 20 de răspunsuri: **Progresul meu** → cardul „Nota estimată la EN” → **Alege-ți ținta** | Pagina **Planul EN** (`/plan`); „Alege nota pe care o vrei la EN…” |
| 5 | Apasă **9,00** | Doar săptămâna aceasta: recapitularea + 2 capitole; „Mai rezolvă N răspunsuri…” |
| 6 | Rezolvă teste până la 20+ răspunsuri, apoi redeschide `/plan` | „Acum ~X → ținta 9,00 · mai ai N de zile”, blocul **Azi** (recapitulare + exersarea primului capitol), săptămânile |
| 7 | Un capitol neatins sau sub 40% | Începe cu **Citește lecția**; peste 40% începe cu **Exersează 10 întrebări** |
| 8 | Scrie „10,5” la **Altă notă** → **Salvează ținta**; apoi „8,75” | Mesaj „…de la 1 la 10…”; apoi ținta 8,75 |
| 9 | Acasă | Cardul: linia cu ținta, un semn la 8,75 pe bară, **Vezi planul** |
| 10 | Ca profesor: clasa → **Rezultate** | Tabelul „Nota estimată la EN și ținta”: Prognoză, Țintă, „în urmă” cu roșu unde e cazul |
| 11 | Pagina elevului → **Planul până la EN** → alege un capitol → **Pune în plan** | Capitolul apare primul în plan, cu „pus de profesor”; în jurnal „Capitol pus în planul elevului” |
| 12 | **Scoate** | Capitolul iese din plan; în jurnal „Capitol scos din planul elevului” |
| 13 | Ca părinte: Acasă → cardul copilului → **Vezi planul** | Planul copilului, fără butoane și fără linkuri |
| 14 | Ca părinte, schimbă id-ul din `/parent/children/<id>/plan` cu al altui copil | „Acesta nu e copilul tău.” |
| 15 | Cu `EN_SNAPSHOTS_ENABLED=true` (și pentru probă `EN_SNAPSHOTS_CRON=0 * * * * *`): așteaptă un minut | În log „Kept today's EN estimate for N of M active students” (N = cei cu estimare); pe `/plan` graficul are punctul de azi |
| 16 | Data EN la 21 de zile sau mai puțin | Doar „Rezolvă un test complet de EN” + recapitularea, în fiecare săptămână |
| 17 | Ca elev: Contul meu → **Cere datele mele** → linkul din email (local: Mailpit) | În arhivă, `manifest.json` are `enGoal` și `enEstimateHistory` |

**Teste automate:** `StudyPlanGeneratorTest` (o regulă pe test), `GoalPaceTest`, `EnPredictionCalculatorTest`
(`gainPerChapter`), `StudyPlanSchemaTest`, `StudyPlanIntegrationTest` și `StudyPlanSecurityTest` (Testcontainers),
`EnPredictionSnapshotJobTest`, GDPR (`GdprExportServiceTest`, `GdprErasureServiceTest`); Vitest: `studyPlan.test.ts`,
`EnPredictionCard.test.tsx`, `StudyPlanPage.test.tsx`, `ParentStudyPlanPage.test.tsx`,
`StudentStudyPlanSection.test.tsx`, `EnExamDateCard.test.tsx`, `AdminMasteryPage.test.tsx`.

### 64. „Test asemănător” pentru un elev, din lucrarea lui notată (V85) — ca profesor, apoi ca elev
Din lucrarea notată a unui elev, profesorul face un test **doar pentru elevul acela**, cu câte o întrebare asemănătoare
pentru fiecare întrebare la care a pierdut puncte (necompletat = pierdut), ca să vadă dacă s-a prins de explicații.
Înlocuitorii vin din **celelalte teste ale profesorului** (administratorul: toate) și din **exercițiile aprobate din
Culegere**, de pe același capitol EN (la o problemă cu cerințe: capitolele cerințelor greșite); când întrebările sunt
indexate (`similar_index`, V71), cele mai apropiate ca sens întâi. Niciodată o întrebare pe care elevul a văzut-o (în
orice test început de el, sau o copie a ei), nici o grilă fără răspunsul corect. **Fără AI**: căutare și copiere.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Ca profesor: **Corectare** → o lucrare încă necorectată | Fără buton „Test asemănător” (nota nu e finală) |
| 2 | Notează tot → **Finalizează nota** → filtrul „Corectate” → deschide lucrarea | În capul lucrării: butonul **Test asemănător** (doar dacă elevul a pierdut puncte undeva) |
| 3 | Apasă **Test asemănător** | Fereastra „Test asemănător pentru <elev>”: fiecare întrebare pierdută („Întrebarea N · x / y p · capitolul”), sub ea un înlocuitor bifat, cu „din testul „…”” sau „din culegere, T3-1”, variantele grilei / cerințele a), b)… |
| 4 | **Altă variantă** la o întrebare | Alt înlocuitor („Varianta 2 din 3”); niciodată unul pe care îl are deja altă întrebare bifată |
| 5 | O întrebare fără nimic asemănător | „Nimic nevăzut de elev la <cod>…” (sau „…nu are capitol EN…”), fără bifă |
| 6 | Debifează o întrebare → **Creează testul și dă-i-l (N întrebări)** | „Am dat testul „…” (N întrebări) doar lui <elev>…” + **Vezi testul** |
| 7 | **Vezi testul** | Testul publicat, întrebările în ordinea lucrării, fără titlurile SUBIECTUL…, descrierea „Asemănător cu „…”: întrebările 2, 5.” |
| 8 | **Teme** | Tema „Recuperare · doar 1 elev”, cu termenul ales |
| 9 | **Jurnal** | „Test asemănător pentru un elev” cu „asemănător cu „…”: N întrebări (x din teste, y din culegere)”, plus „Test creat”, „Test publicat”, „Temă dată” |
| 10 | Ca elevul acela: **Teme** / lista de teste | Testul nou apare doar la el, nu și la colegi |
| 11 | Redeschide **Test asemănător** pe aceeași lucrare | Întrebările și exercițiile din testul dat nu mai sunt propuse: elevul le are deja ca temă; sub capul lucrării, cardul „Teste asemănătoare făcute din această lucrare”: „…: nu l-a rezolvat încă (N întrebări)” |
| 12 | Ca elevul: rezolvă testul nou (unele bine, altele greșit, o problemă) și trimite-l | Rezultatul; la o grilă greșită, linkul lecției capitolului EN păstrat de la copiere |
| 13 | Ca profesor: **Corectare** → lucrarea nouă (încă necorectată) | Cardul „Comparat cu „…””: „S-a prins la x din N întrebări (1 încă de corectat).”, rând cu rând „I.2 → 1 · 0 / 5 p · 5 / 5 p ✓ s-a prins”, „✗ încă nu”, „de corectat” |
| 14 | Notează problema → **Finalizează nota** → redeschide lucrarea | „S-a prins la x din N întrebări.” fără „de corectat” |
| 15 | **Deschide lucrarea veche** | Lucrarea veche; cardul ei: „„…”: s-a prins la x din N întrebări” + **Deschide lucrarea** (înapoi la cea nouă) |

**Teste automate:** `FollowUpTestIntegrationTest` (Testcontainers: propunerea, ordinea, ce nu se propune niciodată,
testul creat, tema pentru un singur elev, refuzurile, comparația), `FollowUpRankingTest`; Vitest:
`FollowUpTestDialog.test.tsx`, `FollowUpComparison.test.tsx`, `AdminGradingPage.test.tsx` („Test asemănător”),
`catchUp.test.ts`.

### 65. Mesaje (`/mesaje`) — ca elev, ca profesor, apoi ca alt elev și alt părinte
Conversații private elev/părinte ↔ profesor, cu poze atașate. Pozele stau în `uploads/messages` (în volumul `uploads`;
până la 0.20.1 stăteau într-un folder în afara lui și trimiterea dădea „Operația a eșuat”).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev A → **Mesaje** → **Mesaj nou** → alegi profesorul → scrii → **Trimite** | Mesajul apare în conversație |
| 2 | La profesor, pe **Mesaje**, fără reîncărcare | Mesajul apare în cel mult 5 secunde, cu bulina de necitit |
| 3 | Profesorul → agrafa **Atașează imagini** → o poză JPG/PNG (cel mult 3) → scrie ceva → **Trimite** | La elev apar textul și poza; pe server fișierul apare în `uploads/messages` |
| 4 | Elevul apasă pe poză | Se deschide mare (potrivit pe ecran / mărime reală, rotire, ← → între pozele mesajului) |
| 5 | Elevul scrie ceva fără să trimită → **Acasă** → revine în conversație | Ciorna e tot acolo |
| 6 | Copiezi adresa conversației (`/mesaje/123`) și o deschizi ca elev B, apoi ca un părinte care nu e al elevului A | „Nu există” / eroare, niciodată mesajele |
| 7 | Ștergi contul elevului A (Contul meu → ștergere, confirmată din email) | Pozele trimise în conversațiile lui dispar din `uploads/messages`; exportul datelor dinainte le conține sub `messages/` |

**Teste automate:** `MessagingIntegrationTest`, `MessagingAccessTest`, `GdprErasureRulesTest`, `GdprExportServiceTest`,
`StorageDirsTest`; Vitest: `MessagesPage.test.tsx`.

### 66. Anunțuri pentru clasă — ca profesor, ca elev, apoi ca părinte
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → **Clase** → **Deschide** pe clasă → „Anunțuri pentru clasă” → **Anunț nou** | Formularul anunțului |
| 2 | Anunțul 1: text, debifezi „Îl văd și părinții” → **Salvează** | Anunțul apare în listă |
| 3 | Anunțul 2: alt text, lași bifat „Îl văd și părinții” → **Salvează** | Al doilea anunț |
| 4 | Anunțul 3: „Dispare după” = peste 2–3 minute (o dată în trecut e refuzată: „Data de expirare trebuie să fie în viitor.”) → **Salvează** → aștepți | După oră, anunțul 3 nu mai apare nicăieri |
| 5 | Părintele → **Acasă** și `/anunturi` | Doar anunțul 2 |
| 6 | Elevul → **Acasă** → **Am citit** → altă pagină → înapoi pe Acasă | Anunțul citit nu reapare |
| 7 | Profesorul → **Modifică** pe anunțul 2 → text nou | La elev, după reîncărcare, textul nou |

### 67. Test live — ca profesor (proiector) și 2 elevi (telefoane)
Din 0.21.0 rezultatele apar **singure** când au răspuns toți elevii intrați sau a expirat timpul (+1 s), iar
următoarea întrebare vine **singură după 5 s** (niciodată după ultima). Space doar grăbește. Pe server, Caddy trimite
evenimentele live fără gzip și fără buffer (`flush_interval -1`, `docs/DEPLOY.md`).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → **Teste** → „⋯” pe un test cu grile → **Pornește la clasă** → clasa, timp 90 s → **Pornește** | Codul de 6 cifre și QR-ul pe ecran |
| 2 | Elevii A și B → `/live` → „Codul de pe tablă” → **Intră** | „Ai intrat. Așteaptă prima întrebare…”; la profesor „Au intrat: 2” |
| 3 | Profesorul → **Prima întrebare (Space)** | Întrebarea apare la ambii elevi deodată, cu numărătoarea |
| 4 | Răspund amândoi | Rezultatele apar singure pe proiector și pe telefoane („Corect!” / „Răspunsul corect era B.”), apoi „Următoarea întrebare în 5… 4…” și întrebarea următoare vine singură |
| 5 | La o întrebare răspunde doar elevul A | Rezultatele apar abia când expiră cele 90 s |
| 6 | În timpul rezultatelor: **R** („Mai discutăm”) | Întrebarea se redeschide, cu timp nou; răspunsurile date rămân |
| 7 | Elevul B apasă F5 în timpul unei întrebări | Revine la întrebarea curentă (cu răspunsul lui, dacă l-a dat), nu la ecranul cu codul |
| 8 | Telefoanele nu ating nimic | Se schimbă singure, fără F5 (dacă se schimbă doar la F5: evenimentele sunt ținute de proxy) |
| 9 | În timpul unei întrebări, profesorul închide tabul cu proiectorul și deschide **Acasă** | Sus, cardul „Test live pornit” cu testul și clasa → **Continuă** → proiectorul revine la întrebarea curentă |
| 10 | După ultima întrebare | Nu mai trece singur; profesorul apasă **Esc** → „Închei testul live?” → o dată **Anulează**, apoi **Încheie** → la elevi „Sesiunea s-a încheiat”; cardul de pe Acasă dispare |

O sesiune pe care n-o încheie nimeni se încheie singură la 4 ore de la pornire, iar răspunsurile intră în istoricul
elevilor cu data lecției.

**Teste automate:** `LiveSessionIntegrationTest` (inclusiv rezultatele, trecerea și închiderea automată); Vitest:
`LivePlayerPage.test.tsx`, `LivePresenterPage.test.tsx`, `LivePages.test.tsx`, `TeacherHome.test.tsx`.

### 68. Simulare EN (`/simulare`) — ca elev, ca părinte, ca profesor, apoi ca alt profesor
Subiectul se trage din testele publicate și șabloanele profesorului clasei, niciodată din ciorne (6 întrebări pe
subiect; fiecare rămâne la subiectul ei, iar ce lipsește la I sau II se completează cu grilele rămase de la celălalt). Nota = 1 + 9 × puncte ÷ punctajul lucrării (62 din 90 → 7,20).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev → **Simulare EN** → **Încep simularea** | Testul de 120 de minute, cu SUBIECTUL I–III; „Îți mai rămân” scade cu 1 |
| 2 | Pleci de pe pagină și revii → **Continuă simularea** | Aceeași simulare, nu una nouă |
| 3 | Răspunzi la câteva întrebări → **Predă** | Raportul simulării |
| 4 | Corectarea elevului (setarea „Elevul își corectează singur”): **Corectează-te** → puncte la fiecare problemă (nu peste punctajul ei) → **Salvează corectura** | Nota în raport, după formula de mai sus; „Unde ai pierdut puncte”, „Timpul pe subiecte” |
| 5 | Părintele → pagina copilului | Secțiunea **Simulări EN**: data, nota, punctele, minutele, „autoevaluată” |
| 6 | Profesorul → **Elevi** → numele elevului | Aceeași secțiune, cu **Vezi lucrarea** (sau **Corectează** cât timp așteaptă corectura profesorului) |
| 7 | Alt profesor (rol Profesor, altă clasă) deschide pagina elevului sau lucrarea | Eroare / „nu există” |

**Teste automate:** `EnSimulationIntegrationTest`, `EnSimulationGeneratorTest`; Vitest: `SimulationIntroPage.test.tsx`,
`SimulationPages.test.tsx`, `SimulationReportPage.test.tsx`, `SimulationSelfGradePage.test.tsx`,
`SimulationsSection.test.tsx`.

### 69. Fișa de formule (`/fisa-formule`) — ca elev
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev → **Fișa de formule** → **Repetă** | Prima formulă de repetat |
| 2 | La fiecare: **Arată formula** → **Știu** / **Nu știu** | Până la „Gata pe azi!” |
| 3 | A doua zi → **Repetă** | Revin doar cele „Nu știu”; cele știute revin peste câteva zile |
| 4 | Pe fișă → **Tipărește** → A4 | Totul încape, nimic tăiat |

### 70. Caietul de greșeli (`/caiet-greseli`) — ca 2 elevi
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev A dă un test și greșește 2 întrebări → **Caiet de greșeli** → „De lucrat” | Cele 2 greșeli |
| 2 | Reîncearcă una și răspunde corect | Trece la „Învățate”; cealaltă rămâne la „De lucrat” |
| 3 | Elev B → caietul lui | Nu vede greșelile elevului A |
| 4 | **Tipărește** | Pagina de tipar, pe A4 |

### 71. Calendar (`/calendar`) — ca profesor, ca elev, apoi ca părinte
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → **Teste** → „Teme” → temă pentru clasă cu termen mâine la 23:30 | Tema în listă |
| 2 | `/calendar` la elev, la părinte și la profesor | Tema e în ziua de **mâine**, nu poimâine; la profesor și numărul de predări |
| 3 | Elevul predă tema | La profesor numărul de predări crește |

### 72. Școli și director (`/admin/scoli`, `/director/clase/…`) — ca administrator, apoi ca director
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Admin → **Mai mult** → **Școli** → **Școală nouă** → nume + „Localitatea” → **Creează** | Școala în listă |
| 2 | La școală, „Email (cont de profesor sau director)”: emailul unui profesor → **Pune în școală**; apoi al unui cont Director | Amândoi în școală; clasele profesorului intră odată cu el |
| 3 | Ca director → **Clasele școlii** | Elevi, medie și simulări pe clase; o clasă deschisă arată doar cifre, fără butoane de modificare. La un test cu lucrări notate de la mai puțin de 5 elevi scrie „prea puține lucrări” în loc de medie, iar testul nu intră nici în media clasei |
| 4 | Adresa unei clase din altă școală (`/director/clase/ID`) | Eroare |

### 73. Culegere (`/admin/quizzes`, fila „Culegere”) — ca administrator
Culegerea nu cheamă AI și nu are stări „în lucru”/„gata”: exercițiile vin rezolvate în arhivă.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Încarcă culegerea (.zip)** → `teme-culegere.zip` | „Am adăugat N exerciții noi” |
| 2 | Aceeași arhivă încă o dată | Că existau deja, nimic dublat |
| 3 | Un exercițiu → corectezi → **Aprobă** | Exercițiul aprobat |
| 4 | **Jurnal** → consumul AI | Nu crește de la culegere |

### 74. Lucrare pe hârtie (`/admin/tipar/…`, scanare, `/p/…`) — ca profesor, apoi ca elev
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → **Teste** → „⋯” → **Tipărește** → clasa, „Variante” = 2, data, școala → **Pregătește foile** → **Tipărește testul** | Fiecare variantă cu QR-ul ei |
| 2 | **Scanează după test** → **Scanez** la un elev → răspunsurile la grile | Formularul elevului |
| 3 | Bifezi ultimul răspuns și apeși imediat **Trimite lucrarea** | Butonul așteaptă „Se salvează…”, apoi „Lucrarea a intrat la corectare.” |
| 4 | **Corectează** → notezi | Nota apare la elev în „Testele mele” |
| 5 | Telefonul elevului scanează QR-ul (`/p/…`) → fotografiază paginile → **Trimite lucrarea** | Lucrarea trimisă; un QR al altei clase: „Codul nu se potrivește cu un test al clasei tale.” |
| 6 | Elevul scanează QR-ul, nu trimite, apoi deschide testul din „Testele mele” | „Ai început acest test pe foaie.” și butonul **Continuă pe foaie**, care duce la lucrarea lui; fără „Continuă testul” |
| 7 | Invers: elevul începe testul în aplicație, apoi scanează QR-ul | „La acest test e deja o lucrare începută și netrimisă…” |

### 75. Teme diferențiate — ca profesor, apoi ca elevi
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Teste** → „Teme” → **Temă diferențiată** → clasa, termen, capitolele EN, „Întrebări pentru fiecare elev”, titlul → **Vezi nivelurile** | Elevii împărțiți pe niveluri |
| 2 | **Mută pe …** la un elev | „(mutat)” lângă el |
| 3 | **Dă tema** | Fiecare elev are în „Testele mele” testul nivelului lui (cel mutat, al nivelului nou) |
| 4 | Pagina temei (`/admin/teme-diferentiate/…`) | Nivelurile și „(mutat de tine)” |

### 76. Rezumatul săptămânal (`/saptamana`) — ca elev, apoi ca părinte
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev → `/saptamana` înainte de primul rezumat | „Rezumatul vine lunea dimineața.” |
| 2 | Luni după 08:00 | La elev „Săptămâna ta”; la părinte „Săptămâna copilului” (`/parent/children/ID/saptamana`) |
| 3 | Emailul cu rezumatul (doar cu `NOTIFY_WEEKLY_DIGEST=true`) → linkul de dezabonare (`/dezabonare`) | Dezabonat; rezumatul din aplicație rămâne |

### 77. Notificări pe telefon — ca elev (telefon), apoi ca profesor
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Pe iPhone, întâi Safari → Partajează → Adaugă pe ecranul principal | Aplicația instalată |
| 2 | **Acasă** → „Primește notificări pe telefon” → **Activează** (sau Contul meu → **Activează pe acest dispozitiv**) → accepți | Telefonul în lista de dispozitive din Contul meu |
| 3 | Profesorul notează o lucrare a elevului | Notificarea pe telefon |
| 4 | Scoți dispozitivul din listă → profesorul notează alta | Nicio notificare |

### 78. Banca de întrebări — ca profesor, apoi ca alt profesor
Banca e făcută automat din întrebările testelor tale (nu există „salvează în bancă”).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Teste** → **Test nou** → **Test gol** → îl deschizi → **Din bancă** → bifezi o întrebare → **Adaugă** | Întrebarea în testul nou |
| 2 | O modifici în testul nou, apoi deschizi testul original | Originalul e neschimbat |
| 3 | Alt profesor (rol Profesor) → **Mai mult** → **Banca de întrebări** | Nu vede întrebările tale (administratorul le vede pe toate) |

### 79. Rapoarte pentru ședință — ca profesor, apoi ca părinte
| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Clase** → clasa → **Rapoarte** → „De la” / „Până la” | Raportul fiecărui elev |
| 2 | „Comentariul profesorului” la un elev | „Salvat” |
| 3 | **Trimite părinților** → confirmi „Trimiți rapoartele părinților?” | Starea trece din „Netrimis” în trimis |
| 4 | Părintele → pagina copilului → rapoarte → raportul | Comentariul tău |
| 5 | **Tipărește** (la profesor și **Descarcă toate**) → A4 | Raportul încape pe o pagină |

### 80. Setările simulărilor pe clasă — ca profesor, apoi ca elev
Cine corectează SUBIECTUL al III-lea la simulări și câte simulări poate porni un elev pe săptămână (implicit: elevul,
2 pe săptămână).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → **Clase** → „⋯” pe clasă → **Simulări EN** | „Elevul își corectează singur” bifat, 2 pe săptămână |
| 2 | Alegi **Le corectez eu**, 1 pe săptămână → **Salvează** | Fereastra se închide; redeschisă, arată ce ai salvat |
| 3 | Elev → **Simulare EN** | „La final, profesorul îți corectează problemele”; „Poți face 1 pe săptămână” |
| 4 | Elevul predă o simulare | Fără „Corectează-te”; lucrarea apare la profesor în **Corectare** și pe pagina elevului cu **Corectează** |
| 5 | Profesorul o corectează | Nota apare în raportul elevului și în „Simulări EN” la părinte |
| 6 | Pune 0 pe săptămână | Elevul: „Profesorul nu a pornit simulările pentru clasa ta.” |
| 7 | Peste 14, sau un profesor al altei clase care deschide setările prin API | Refuzat („…între 0 și 14…” / 404) |

**Teste automate:** `SimulationSettingsDialog.test.tsx`; backend: `EnSimulationIntegrationTest`.

### 81. Meniul și pagina de start a elevului, simplificate — ca elev (laptop, tabletă, telefon)
Meniul are cinci legături, aceleași pe laptop și pe telefon: Acasă, Testele mele, Exersez, Progresul meu, Mesaje.
Celelalte pagini sunt în ele: **Exersez** (Recapitulare, Caiet de greșeli, Capitole EN, Fișa de formule, Conținut),
**Testele mele** (tabul Simulare EN), **Progresul meu** (tabul Planul EN), iar calendarul se deschide de pe Acasă.
Pagina de start are un card mare cu pasul următor, lista „De făcut” și cardul „Pe scurt”; caietul de greșeli, planul EN și
rezumatul săptămânii se găsesc în Exersez și Progresul meu.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Laptop, elev | Meniul: cele 5 legături, fără grupe |
| 2 | Clic pe **Exersez** | Cinci rânduri; la Recapitulare scrie câte întrebări sunt azi, la Caiet câte sunt de lucrat |
| 3 | Deschide `/capitole`, apoi `/plan` | În meniu e marcat **Exersez**, apoi **Progresul meu** |
| 4 | Tabletă (~800 px) | Doar 5 iconițe |
| 5 | Telefon: bara de jos | Acasă, Teste, Exersez, Progres, Mesaje; fără „Mai mult” |
| 6 | `Ctrl+K` → „plan”, „formule”, „calendar” | Găsește paginile, chiar dacă nu sunt în meniu |
| 7 | Turul ghidat (elev nou) | Testele mele → Exersez → Progresul meu → Notificări, la fel pe telefon |
| 8 | Acasă, elev nou | Cardul mare; „Primii pași · 1 din 4 · <pasul următor>” pe un rând, cu **Vezi toți** (lista întreagă + Ascunde) și **Începe** |
| 9 | Acasă, elev cu multe teme | Un singur buton mare; sub el cel mult 3 rânduri, recapitularea de azi și **Încă N de făcut**, care le arată pe toate |
| 9a | Acasă, lângă cardul mare | „Evaluarea Națională”: ținta și zilele rămase, sau „Alege-ți ținta”; duce la planul EN |
| 10 | Acasă, „Pe scurt” | Ultima notă (sau notele noi, cu **Nou**), obiectivul zilnic dacă e ales, **Calendar** cu numărul de evenimente din 7 zile |
| 11 | Elev fără notă și fără lucrări în corectare | „Pe scurt” are doar calendarul (și obiectivul, dacă e ales) |
| 12 | Elev cu o lucrare predată, necorectată | Sub „Pe scurt”: „1 lucrare e la profesor, în corectare.” |
| 13 | Fără teme și teste începute | Cardul mare: recapitularea de azi → nota nouă → „Totul e la zi”, cu pasul următor din planul EN dacă are plan |
| 14 | **Progresul meu** | Butonul **Săptămâna trecută** (rezumatul săptămânii); apoi „Nota estimată la EN”, „Ce merită exersat”, „Harta materiei” (o căsuță pe capitol EN, după primele răspunsuri), „Testele notate”, „Obiectivul zilnic” (cu **Schimbă**) |
| 15 | Tot acolo, jos: **Capitolele în detaliu** și **Insigne și clasament** | Închise la început; un click le deschide. Fără clasament pornit de profesor, al doilea se cheamă **Insigne** |
| 16 | Profesor: **Clase** → **Deschide** pe o clasă | Pagina clasei, cu patru taburi: **Elevi**, **Rezultate**, **Cărți**, **Rapoarte** |
| 17 | Tabul **Elevi** | Cel mult 3 teme în curs ale clasei, tabelul elevilor (ultima notă, recapitularea de azi, seria), anunțurile și clasamentul; sus **Adaugă sau scoate elevi** și **Invită elevi** |
| 18 | Tabul **Rezultate** | Fosta pagină „Pe capitole”: capitolele EN, nota estimată și ținta, greșelile tipice, capitolele clasei, **Descarcă notele** |
| 19 | Tabul **Cărți** → o carte → un capitol | Ca înainte; taburile se văd doar la lista de cărți |
| 20 | „⋯” pe clasă | Doar profesorii clasei, simulările EN, editarea și ștergerea (la admin și „Schimbă profesorul”) |

### 82. Problema zilei — ca profesor, apoi ca elev
Recapitularea zilnică are doar grile, așa că după ele vine o problemă de rezolvat pe foaie, dintr-un capitol la care elevul
a mai lucrat (întâi cele la care stă slab, pe rând). Elevul o compară cu baremul și bifează pașii pe care îi are. Bifele nu
intră în nicio notă, în nivelul pe capitole sau în pagina clasei. Nu folosește AI.

Problemele vin, în ordinea asta: cele care nu i-au ieșit, după o săptămână; cele din testele cu **Permite exersarea** pe care
nu le-a început; exercițiile aprobate din **Culegere**. Ce se află într-un test al clasei (chiar ciornă) nu se dă.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → **Culegere** → **Aprobă** un exercițiu dintr-un capitol la care elevul are deja răspunsuri | Descrierea paginii: „Elevii le pot primi și ca „Problema zilei”, cu barem.” |
| 2 | Elev → **Exersez** → **Recapitulare**, până la ultima grilă | Cardul **Problema zilei**, fără numele capitolului; sub el „Grilele de azi sunt gata! 🎉 Mai ai problema de mai sus.” |
| 3 | **Arată baremul** | Numele capitolului și câte o căsuță la fiecare pas, separat la a), b)… |
| 4 | Bifează câțiva pași → **Gata, am 2 din 4 pași** | „Ai 2 din 4 pași. Problema revine peste o săptămână.”, cu lecția în altă filă; jos „Gata pe azi! 🎉” |
| 5 | Reîncarcă pagina | Fără problemă, „Gata pe azi! 🎉”; următoarea vine a doua zi |
| 6 | Altă zi: **Bifează tot** → **Gata, mi-a ieșit toată** | „Bravo, ai toți pașii!”; problema nu mai revine |
| 7 | Reîncarcă pagina fără să apeși „Gata” | Aceeași problemă, și în zilele următoare |
| 8 | Cu baremul deschis, **Încă 5 întrebări**, apoi înapoi | Bifele au rămas |
| 9 | Elev → **Progresul meu**; profesor → clasa → **Rezultate** | Nivelul pe capitole e cel dinainte; obiectivul zilnic a crescut (o întrebare sau 10 minute) |
| 10 | Problemă dintr-un test cu **Permite exersarea** → **Nu mi-a ieșit** | Apare în **Caiet de greșeli** |
| 11 | Profesor: pune exercițiul primit de elev într-un test al clasei | Elevul primește altă problemă, sau niciuna |
| 12 | Profesor → **Culegere** | La exercițiul dat: „Problema zilei la 1 elev” |
| 13 | Elev fără nicio problemă potrivită | Pagina de dinainte: doar „Gata pe azi! 🎉” |

**Teste automate:** `DailyProblem.test.tsx`, `ReviewPage.test.tsx`, `baremSteps.test.ts`; backend: `DailyProblemIntegrationTest`,
`DailyProblemPickerTest`, `OwnershipTest`.

### 83. Întrebări din capitole mai vechi, la finalul temei — ca profesor, apoi ca elev
Când dai o temă unei clase, aplicația propune până la 3 întrebări din testele ei mai vechi, din alte capitole, ca elevii să
nu le uite. Vin din testele predate de cel puțin jumătate din clasă, din capitole la care clasa n-a mai lucrat de cel puțin
două săptămâni; întâi cele de mult timp nelucrate și cele la care a stat slab. Sunt doar grile și întrebări cu răspuns un
număr, deci nu ai nimic în plus de corectat. Nu se propune o întrebare pe care n-a știut-o aproape nimeni sau al cărei
răspuns marcat pare greșit. Alese, ele rămân în test: dacă îl dai apoi și altei clase, le primește și ea. Nu folosește AI.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor, cu o clasă care a predat teste acum peste două săptămâni → **Teste** → o ciornă → **Publică**, alege clasa | Bifat: „Adaugă la final 3 întrebări din capitole mai vechi”; dedesubt, capitolele lor |
| 2 | **Vezi întrebările** | La fiecare: capitolul, data, câți au știut-o („au știut-o 3 din 8”) și enunțul |
| 3 | **Altă întrebare** la una, **Scoate** la alta | Prima se schimbă pe loc; în titlu rămân 2 întrebări |
| 4 | **Publică și dă tema** | Confirmarea se termină cu „La final are și 2 întrebări din capitole mai vechi.” |
| 5 | Deschide testul | Întrebările sunt ultimele, sub titlul **Recapitulare**, cu punctajul obișnuit al grilelor din test |
| 6 | **Teme** → **Dă o temă**: un test publicat, care nu e temă la nicio clasă și pe care nu l-a început nimeni, și o singură clasă | Aceeași propunere |
| 7 | Bifează și a doua clasă | Propunerea dispare: fiecare clasă are alte teste în urmă |
| 8 | Un test cu limită de timp | Propunerea e nebifată: „Testul are limită de timp: bifează doar dacă le ajunge timpul.” |
| 9 | O simulare EN (SUBIECTUL I–III), un test pe care un elev l-a deschis deja sau unul care e deja temă la altă clasă | Fără propunere |
| 10 | **Test nou** → **Din poze (AI)**, apoi **Dă-l și ca temă** | Aceeași propunere, fără capitolele testului citit |
| 11 | O clasă fără teste mai vechi de două săptămâni | Nimic în plus în fereastră |
| 12 | Elev: deschide tema | La final, titlul **Recapitulare** și „Întrebări din capitole mai vechi, ca să nu le uiți.” |
| 13 | Elev: greșește una pe care o greșise și în testul vechi → **Caiet de greșeli** | Un singur rând pentru ea, la „De lucrat” |
| 14 | Elev: **Recapitulare**, în zilele următoare | Întrebarea vine o singură dată, nu și din testul vechi |
| 15 | Profesor: **Banca de întrebări** → caută enunțul | Apare o dată, din testul vechi |

**Teste automate:** `EarlierQuestions.test.tsx`, `PublishDialog.test.tsx`, `AssignmentDialog.test.tsx`, `ImportReview.test.tsx`;
backend: `EarlierQuestionsTest`, `EarlierQuestionsIntegrationTest`, `OwnershipTest`.

### 84. Statistici pe cerințele a) și b) — ca profesor
La o problemă, statisticile testului spun și la care cerință a pierdut clasa puncte, nu doar media întregii probleme. Se
socotesc doar lucrările notate, câte una de elev (cea mai bună); o cerință lăsată goală înseamnă 0 puncte.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Un test cu o problemă cu cerințe, notat la cel puțin 2 elevi → **Statistici** → **Pe întrebări** | La problemă, câte un rând pentru a), b)…: enunțul, o bară, „în medie 1,8 / 2 p · 9 din 12 cu punctaj maxim · 1 cu 0 puncte” |
| 2 | Sus, pe aceeași filă, când clasa a luat sub 70% din puncte la o cerință | „Unde s-au pierdut puncte la probleme”: cel mult 3 rânduri, întâi cele mai slabe |
| 3 | Apasă pe „Întrebarea …, cerința b)” | Pagina coboară la întrebarea aceea |
| 4 | Uită-te după „cel mai greu” | Apare o singură dată, la grila sau la cerința cu cea mai mică parte din puncte; deloc când toți au tot |
| 5 | O problemă fără cerințe | Un singur rând: bara și câți au punctaj maxim |
| 6 | Fila **Pe elevi** | „Greșite: III.1 b), III.2 a) și c)”; doar „III.2” când s-au pierdut puncte la toate cerințele |
| 7 | O problemă cu cerințe din capitole diferite, greșită doar la b) | La „ce are de îmbunătățit” apare capitolul lui b), nu și al lui a) |

**Teste automate:** `ProblemStats.test.tsx`, `quizStats.test.ts`, `AdminQuizStatsPage.test.tsx`; backend:
`QuizStatsServiceTest`, `QuizStatsControllerIntegrationTest`, `StudentFocusTest`, `QuizStudentsServiceTest`.

### 85. Poza cu rezolvarea, neclară sau întunecată — ca elev, de pe telefon
La o problemă rezolvată pe hârtie, aplicația se uită la poză imediat ce a fost trimisă. Dacă pare mișcată, nefocalizată sau
prea întunecată, elevul află pe loc și o poate reface înainte să predea. Poza rămâne trimisă oricum: e doar un avertisment,
care poate greși la o foaie pe care scrie doar „x = 5”. Verificarea se face pe telefon, fără AI; e aceeași ca la foaia cu cod
QR și la importul din poze.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Elev, la o problemă de rezolvat pe hârtie → **Fă o poză**, mișcând telefonul | „✓ Poză încărcată” și, sub poză, „Verifică pagina 1. Pare neclară (mișcată sau nefocalizată)…”, cu **Refă poza** și **Las-o așa** |
| 2 | O poză clară, chiar și cu numai două rânduri scrise în creion | Niciun avertisment |
| 3 | O poză făcută aproape pe întuneric | „Pare prea întunecată. Refă poza la lumină.” |
| 4 | Trei pagini, a doua neclară → **Refă poza** | Poza nouă ia locul paginii 2, și după ce reîncarci pagina |
| 5 | Cinci pagini, una neclară → **Refă poza** | Merge, deși alte pagini nu mai poți adăuga |
| 6 | **Las-o așa** | Avertismentul dispare, poza rămâne |
| 7 | Cu avertismentul pe ecran → **Trimite lucrarea** | „Poza de la întrebarea 3 pare greu de citit.” și, la **Poze de verificat**, un buton care te duce la ea; poți trimite și așa |
| 8 | **Scrie pe ecran** → **Gata** | Enunțul stă lângă foaie (pe telefon, deasupra ei). Niciun avertisment: pagina desenată nu se verifică |
| 9 | Profesor: corectează lucrarea de la 4 | Trei pagini, în ordine, fără poza neclară |

**Teste automate:** `photoCheck.test.ts`, `useQuizPhotos.test.ts`, `ResponsePhotos.test.tsx`, `TakeQuizPage.test.tsx`; backend:
`ResponsePhotosIntegrationTest`, `QuizAttemptServiceTest`.

### 86. An școlar nou și arhiva de clase — ca profesor, apoi ca elev
La sfârșitul anului clasa veche intră în arhivă, cu note cu tot, iar clasa nouă pornește cu aceiași elevi și cu catalogul
gol. În arhivă clasa primește lângă nume anul școlar („8A (2026–2027)”; în septembrie și octombrie, anul care tocmai s-a
încheiat), ca „8A” să poată fi folosit din nou. Elevii și părinții nu mai văd clasa arhivată, dar rezultatele elevilor rămân
ale lor. Cărțile și temele nu trec la clasa nouă, iar testele se copiază din **Teste**.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Profesor → **Clase** → sub listă, **An școlar nou** | Un rând de fiecare clasă: 5A „trec în clasa… 6A”, a 8-a și a 12-a „au terminat”, un nume fără clasă („Olimpici”) „rămân în ea”. Jos scrie câte intră în arhivă și câte se deschid |
| 2 | Șterge numele clasei noi | **Începe anul nou** nu se poate apăsa până nu scrii un nume |
| 3 | Dă clasei noi numele altei clase, care rămâne → **Începe anul nou** | „Există deja o clasă cu numele … Nu s-a schimbat nimic.”, iar lista e la fel ca înainte |
| 4 | **Începe anul nou** cu nume bune | „Anul școlar nou a început: …”. Clasa 6A are aceiași elevi și coprofesori și nicio notă; sub listă apare **Arhivă** |
| 5 | **Arhivă** → **Deschide** la „5A (2026–2027)” | Catalogul clasei vechi, doar de citit. **Descarcă notele** pornește de la „Toate notele” și are semestrele acelui an |
| 6 | Elev din fosta 5A | Vede 6A; clasa veche, temele, testele și anunțurile ei nu mai apar, dar lucrările deja date sunt tot la rezultatele lui |
| 7 | Elev care începuse un test înainte de arhivare | Îl poate termina și preda, iar profesorul îl corectează |
| 8 | Profesor → **Teste** | Testele clasei vechi nu apar; jos, „Testele claselor din arhivă (n) nu apar aici.” cu **Arată-le** |
| 9 | La un test din arhivă → **Copiază** | Copia e a clasei de anul acesta cu același nume. Dacă nu există una, testul copiat cere altă clasă: **Alege clasa** |
| 10 | **Clase** → ⋯ la o clasă → **Arhivează** | O întrebare, apoi „Clasa „…” e în arhivă.” cu **Anulează**, care o aduce înapoi |
| 11 | **Arhivă** → ⋯ → **Scoate din arhivă** | Clasa revine cu teme, teste și numele ei; dacă numele e luat între timp, rămâne cu anul lângă el |
| 12 | Coprofesor cu „Doar corectare” | Clasa nu are **Arhivează** și nu apare în **An școlar nou**; în arhivă o poate deschide și citi |

**Teste automate:** `schoolYear.test.ts`, `AdminContentPage.test.tsx`, `AdminClassPage.test.tsx`, `AdminQuizzesPage.test.tsx`,
`GradebookExportDialog.test.tsx`; backend: `ClassArchiveIntegrationTest`, `SchoolYearTest`, `OwnershipTest`,
`QuizAdminServiceTest`.

### 87. Desene de aprobat — ca administrator, apoi ca elev (`/admin/en-chapters/desene`)
Figurile din „Lecția completă” sunt desenate din nou de aplicație. Cele găsite la fel cu cartea la verificarea automată intră
singure în lecție; celelalte așteaptă aici, lângă pagina lor din carte. Elevul vede doar desenele aprobate; în locul
celorlalte, lecția îi spune la ce pagină din carte e figura. Hotărârea se vede imediat, fără publicat din nou, și rămâne când
lecțiile sunt publicate iar, cât timp desenul e același. Nu se folosește AI. Pregătire: `publish_lessons.py`, rulat o dată
după V126 (până atunci toate desenele așteaptă).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Administrator → **Capitole EN** → **Desene de aprobat** | „Au rămas … de desene”, apoi capitolele, fiecare cu câte i-au rămas (✓ la cele gata). Se deschide primul capitol cu desene rămase |
| 2 | Compară desenul cu figura din pagina de alături → **E bun** sau **Nu** (tastele B și N) | Apare desenul următor, „Aprobat: …” sau „Respins: …” sub butoane, iar numărul rămas scade. Un dublu-clic hotărăște tot un singur desen: butoanele merg din nou la jumătate de secundă după ce apare următorul |
| 3 | **←** | Desenul dinainte, cu hotărârea, cine și când; o poți schimba pe loc |
| 4 | **→** fără să răspunzi | Treci mai departe; desenul sărit revine la sfârșitul capitolului |
| 5 | Apasă pe desen sau pe pagină, apoi B | Imaginea mărită; cât e deschisă, tastele nu hotărăsc nimic |
| 6 | Hotărăște toate desenele unui capitol | „Gata cu A4”, câte ai aprobat și respins, și **Mai departe: …** spre următorul capitol cu desene rămase |
| 7 | **Arată și desenele hotărâte** | Toate desenele capitolului, și cele aprobate la verificarea automată; pe oricare îl poți schimba |
| 8 | De pe telefon | Desenul, pagina din carte sub el, iar butoanele rămân jos pe ecran |
| 9 | **Capitole EN** → capitolul → **Lecția completă** | „… desene așteaptă să le aprobi”, cu legătură spre ecran. Rândul îl vede doar administratorul |
| 10 | Elev, la același capitol (lecția arătată elevilor) | Desenele aprobate; în locul celorlalte, „(…: o vezi pe pagina din carte.)” |
| 11 | Elev, adresa unui desen neaprobat (`/api/en-chapters/<capitol>/drawings/<id>`) | 404 |
| 12 | Publică din nou capitolul: `uv run python -X utf8 scripts/publish_lessons.py --chapters G3` | Hotărârile rămân. Un desen schimbat așteaptă iar, cu „S-a schimbat după hotărârea din …” |
| 13 | **Jurnal** → „Desen din lecție aprobat” / „respins” | Capitolul, pagina din carte și figura, cine și când |

**Teste automate:** `lessonDrawings.test.ts`, `AdminLessonDrawingsPage.test.tsx`, `EnChapterPages.test.tsx`; backend:
`EnChapterDrawingsIntegrationTest`, `LessonDrawingsTest`, `EnChapterLessonIntegrationTest`; tutor: `test_lesson_pages.py`.

### 88. Acordul părintelui și pagina de confidențialitate — ca elev nou, ca părinte, ca profesor
Contul unui elev se deschide doar cu un acord: sub 16 ani al unui părinte, de la 16 ani al elevului. Până atunci elevul vede
o singură pagină și nu primește emailuri sau notificări. Elevii care aveau deja cont sunt întrebați la prima intrare.
Aplicația nu cere data nașterii. Pentru pașii cu email, pornește Mailpit (`setup.md`, secțiunea A).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Fără cont: pagina de conectare → **Confidențialitate** | Ce date se păstrează, de ce, cine le vede și cât timp; sus, numele din `PRIVACY_OPERATOR` (gol = „nu e completat încă”) |
| 2 | Elev nou, prima conectare | În loc de meniu, „Ai împlinit 16 ani?”, fără nimic ales dinainte |
| 3 | **Da, am 16 ani sau mai mult** → **Sunt de acord** | „Așteptăm confirmarea profesorului”. După confirmare (pasul 7a) se deschide aplicația; în **Contul meu** apare „Acordul pentru cont” |
| 4 | Alt elev nou → **Nu, am mai puțin de 16 ani** → emailul unui părinte → **Trimite cererea** | „Așteptăm acordul părintelui”, cu **Trimite din nou** și **Schimbă adresa**. Orice altă adresă din aplicație duce tot aici |
| 5 | Părintele deschide linkul din email, fără cont | Al cui e contul și ce se păstrează. **Sunt de acord** cere numele lui și bifa că e părintele. După răspuns, pagina spune că profesorul mai trebuie să confirme, iar elevul vede „Așteptăm confirmarea profesorului” |
| 6 | Același link, mai târziu → **Retrag acordul** → **Nu sunt de acord** | Elevul ajunge la „Contul tău e oprit” la următoarea pagină, iar profesorul primește o notificare |
| 7 | La refuz, bifează și ștergerea datelor | Administratorul primește o notificare, iar la elev scrie „cere ștergerea datelor”. Nimic nu se șterge singur: o face **Șterge elevul** |
| 7a | Profesor → **Elevi și părinți** → „De confirmat (n)” | Cine a răspuns, de la ce adresă și când. **Confirm** deschide contul; elevul intră singur în cel mult 20 de secunde. **Nu e părintele** / **Nu are 16 ani** deschide fereastra unde scrii adresa corectă sau pui elevul să răspundă din nou; linkul vechi nu mai merge |
| 7b | Fără confirmare | Părintele legat de elev răspunde din contul lui; adresa a scris-o profesorul; acordul e pe hârtie; părintele deja confirmat se răzgândește din același link. Un **refuz** oprește contul imediat, oricine l-ar trimite |
| 8 | Elev legat de un părinte cu cont | Nu mai scrie nicio adresă. Părintele are o notificare și un card pe Acasă: **Citește și răspunde** |
| 9 | Profesor → **Elevi și părinți** → „Acordul părinților (n)” → bifează elevi → **Am acordul pe hârtie** | Elevii dispar din listă și pot intra. Cardul nu mai apare când nu mai lipsește nimeni |
| 10 | **Formular de tipărit** | O pagină A4, bună de copiat pentru toată clasa |
| 11 | ⋯ la un elev → **Acordul pentru cont** | Cine l-a dat și când. De aici trimiți cererea, notezi acordul pe hârtie sau retragerea lui, ori pui elevul să răspundă din nou (**Întreabă din nou elevul**, de exemplu când a împlinit 16 ani) |
| 12 | Elev care și-a dat singur acordul (16 ani) → **Contul meu** → **Retrag acordul** | O întrebare, apoi contul se oprește și elevul e întrebat de la început. Testele și notele rămân |
| 12a | La fel, dar acordul l-a dat un părinte | Întrebarea spune că îl deschide doar părintele. Apoi „Contul tău e oprit”, fără „Ai împlinit 16 ani?” și fără **Trimite cererea**. Profesorul primește o notificare. Părintele primește un email (dacă a răspuns din email) și o notificare, cu un card pe Acasă (dacă are cont) |
| 12b | Părintele deschide linkul din email → **Sunt de acord** | Scrie că elevul a retras acordul; după răspuns, contul se deschide. Profesorul îl poate deschide și el, din **Acordul pentru cont**: pe hârtie sau, dacă elevul a împlinit 16 ani, cu **Întreabă din nou elevul** |
| 13 | Cu `AI_GRADING_ENABLED` sau `TUTOR_STUDENT_ENABLED` pornit | În acord apare o bifă separată, opțională, pentru AI. Fără ea, elevul nu are căsuța „Nu înțeleg…”, iar la corectare scrie că pozele lui nu pleacă din aplicație |
| 14 | Pornește backend-ul cu `CONSENT_REQUIRED=false` | Nimeni nu mai e întrebat, iar cardurile despre acord dispar |

**Teste automate:** `ConsentPage.test.tsx`, `ParentConsentPage.test.tsx`, `PrivacyPage.test.tsx`, `ChildConsents.test.tsx`,
`AdminStudentsPage.test.tsx`, `AccountPage.test.tsx`; backend: `ConsentIntegrationTest`, `PrivacyNoticeTest`,
`OwnershipTest`, `EndpointPermissionsTest`; în browser: `ConsentE2eTest`, `ClassSignUpE2eTest`.

### 89. Erorile din browser ajung la tine — oricare cont
Când o pagină se strică la cineva, aplicația trimite serverului pagina, rolul și eroarea, fără nume. Pe serverul de producție
vine și o alertă pe email (`ALERT_EMAIL_TO`, `docs/DEPLOY.md` §5).

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Conectat ca elev, F12 → **Console** → `setTimeout(() => { throw new Error('proba') })` | În **Network**, o cerere `client-errors` cu răspunsul 204 |
| 2 | Uită-te în consola backend-ului | O linie `Browser error ERROR on /… as STUDENT: Error: proba`, fără numele sau emailul elevului |
| 3 | Repetă pasul 1 fără să reîncarci pagina | Nicio cerere nouă: aceeași eroare se trimite o singură dată |
| 4 | Oprește internetul (Network → **Offline**) și apasă ceva | Mesajul obișnuit de conexiune; lipsa internetului nu se raportează |

**Teste automate:** `clientErrors.test.ts`, `ErrorBoundary.test.tsx`; backend: `ClientErrorControllerTest`; în browser:
`ClientErrorsE2eTest`; alertele: `monitoring/alert-rules.test.yml`.

### 90. Foldere pentru teste — ca profesor (`/admin/quizzes`)
Folderele așază doar lista ta: elevii și ceilalți profesori nu le văd. Un test stă într-un singur folder sau în niciunul.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | **Teste** → bifezi câteva teste → **Mută în folder** → **Folder nou…** → numele → **Mută** | „… teste mutate în „…””, cu **Anulează**; folderul apare deasupra testelor, cu numărul lor |
| 2 | Deschizi folderul → **Folder nou** | Folderul nou stă în cel deschis; sus, drumul „Teste / …”, din care te întorci |
| 3 | Pe pagina **Teste**, cauți un test dintr-un folder | Testul, cu „în …” sub titlu. Căutarea se uită în toate folderele de sub cel deschis |
| 3a | Alegi un filtru, de exemplu **Cu lucrări**, apoi deschizi un folder | Rămân doar folderele cu teste potrivite, cu „4 din 100 de teste”. În folder, filtrul e tot pornit |
| 3b | Schimbi **Ordine** | Se așază și folderele: cele mai noi, apoi după primul termen sau cea mai mică medie dintre testele lor; cele goale, la urmă |
| 4 | ⋯ la un folder → **Mută în alt folder** | Lista nu are folderul însuși și nici ce e în el |
| 5 | ⋯ la un folder cu teste → **Șterge folderul** | Testele rămân și trec unde era folderul |
| 6 | Într-un folder → **Test nou** → **Test gol** | Testul nou e în folderul deschis. Cel importat din poze ajunge pe pagina **Teste** |

**Teste automate:** `AdminQuizzesPage.test.tsx`; backend: `QuizFoldersIntegrationTest`, `OwnershipTest`, `EndpointPermissionsTest`.

### 91. Lecția scrisă cu AI — contul de admin, pe pagina unui capitol
**Pregătire:** `GEMINI_*` completate și `LESSON_FLOW_ENABLED=true`. **Plătit:** o lecție înseamnă 2 apeluri la modelul scump
(încă 2 la o corectură). Alege un capitol a cărui lecție se poate înlocui.

| # | Ce faci | Ce trebuie să vezi |
|---|---|---|
| 1 | Fără `LESSON_FLOW_ENABLED` | Secțiunea **Lecție scrisă cu AI** nu apare |
| 2 | **Scrie lecția cu AI** → **Scrie lecția** | Pasul la care e: scrie, verifică, salvează. Poți pleca din pagină |
| 3 | Aștepți câteva minute | Ciorna apare mai jos, cu afirmațiile roșii și galbene; elevul nu o vede |
| 4 | Scrii ce e de schimbat → **Trimite observațiile** | O ia de la capăt cu pașii, apoi ciorna corectată |
| 5 | Oprești backend-ul cât scrie, îl pornești iar | „Serverul a repornit…”, cu **Continuă**; pașii terminați nu se mai plătesc |
| 6 | Aprobi ciorna | Nu mai cere observații; elevii văd lecția doar după **Arată-o elevilor** |
| 7 | Corectezi textul lecției cu mâna | Secțiunea dispare: o lecție nouă ți-ar înlocui textul |

**Teste automate:** backend: `LessonFlowIntegrationTest`, `GeminiLessonModelTest`, `MathCheckTest`; `LessonRunPanel.test.tsx`.
