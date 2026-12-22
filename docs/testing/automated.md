# Teste automate

Backend (JUnit + Testcontainers) și frontend (Vitest). E2E: `e2e.md`.

## C. Testare automată

Rulează asta înainte de orice commit.

```bash
# Backend — 938 de teste (necesită Docker pentru Testcontainers)
cd math-lms/backend && ./mvnw test

# Doar suita de conținut (Faza 2)
./mvnw -Dtest='ro.mathlms.content.*' test

# Frontend — `npm run build` include `tsc -b`, deci prinde și erorile de tipuri
cd math-lms/frontend && npm test && npm run build
```

Frontend: **Vitest + Testing Library** (`npm test`, 356 de teste în 49 de fișiere): clientul API (header CSRF doar pe scrieri, refresh silențios la 401 cu o singură rotație pentru cereri paralele, fără refresh la login greșit), `AppShell` + paginile de start pe rol, `TakeQuizPage` (practică, indicii, navigator, dialogul de predare, cronometru, poze), `AttemptResultView` (nota, comentariile profesorului, poza proprie), `AdminGradingPage`, `AdminQuizzesPage` (meniul ⋯, editorul pe URL), `StudentQuizListPage`, `AccountPage` + `EraseAccountPage`, `RegisterPage` (previzualizarea linkului), `AdminLinksPage` (Invită părintele), `ClassInviteDialog`, `ChapterQuizDialog`, `PageHeader`, `RowMenu`, nota 1–10 (`grades.ts`), `RoleRoute`, `LoginPage`. Rulează și în CI. Fluxurile cap-coadă rămân în suita E2E (Selenium).

**Cine are voie la ce** (rulează la fiecare push):
- `EndpointPermissionsTest`: fiecare adresă a API-ului, pentru fiecare rol, comparată cu
  `backend/src/test/resources/endpoint-permissions.txt`. **O adresă nouă cere un rând acolo**; testul scrie rândul de adăugat.
- `OwnershipTest`: un profesor, un elev și un părinte din altă clasă cheamă prin HTTP toate adresele cu id permise
  rolului lor, cu id-urile unei clase străine: 403 sau 404 peste tot (și când id-ul străin e în corpul cererii). Proprietarii
  deschid aceleași adrese, ca un refuz să nu vină dintr-un id greșit. O adresă nouă cu un fel nou de id pică până e adăugată.
- `SessionLifecycleIntegrationTest`: sesiunea prin HTTP: reînnoirea, tokenul vechi refuzat, deconectarea de peste tot,
  linkul de parolă folosit o singură dată, ora fără activitate pe server.

O rulare izolată poate pica rar în `VerificationTokenServiceTest.rejectsTamperedToken` (test instabil, cunoscut: modifică
ultimele 2 caractere ale semnăturii, care uneori nu schimbă semnătura decodată) — rerulează; fixul e în așteptare.

La finalul suitei backend poate apărea `Surefire is going to kill self fork JVM` — e inofensiv
(build-ul rămâne SUCCESS): testele de repository își pornesc fiecare propriul container Postgres,
iar la oprire Hikari închide lent conexiunile spre containerele deja oprite.
