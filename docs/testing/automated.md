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

O rulare izolată poate pica rar în `VerificationTokenServiceTest.rejectsTamperedToken` (test instabil, cunoscut: modifică
ultimele 2 caractere ale semnăturii, care uneori nu schimbă semnătura decodată) — rerulează; fixul e în așteptare.

La finalul suitei backend poate apărea `Surefire is going to kill self fork JVM` — e inofensiv
(build-ul rămâne SUCCESS): testele de repository își pornesc fiecare propriul container Postgres,
iar la oprire Hikari închide lent conexiunile spre containerele deja oprite.
