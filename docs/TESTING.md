# Testing guide

Cum rulezi și testezi math-lms. Ghidul e împărțit pe zone, în `docs/testing/`:

| Fișier | Ce găsești |
|---|---|
| [setup.md](testing/setup.md) | §A pornirea stack-ului local, §B conturile de test și setul de date (§B2) |
| [automated.md](testing/automated.md) | §C teste automate: backend (`./mvnw test`), frontend (`npm test`, `npm run build`) |
| [e2e.md](testing/e2e.md) | Testele E2E cu Selenium + Mailpit (`@Tag("e2e")`) |
| [load.md](testing/load.md) | Testul de încărcare: o clasă întreagă deodată (`@Tag("load")`) și limitele măsurate |
| [manual.md](testing/manual.md) | §D testare manuală, câte un capitol pe feature (lista mai jos) |
| [debugging.md](testing/debugging.md) | §E unde te uiți când pică ceva, plus note (CSRF, poze, cookie) |

Tutorul (Python): `cd tutor && uv run pytest` (un singur fișier: `uv run pytest tests/<fișier>.py`).

**Totul dintr-o comandă (Windows):** `.\test.ps1` din `math-lms/` pornește Docker, o bază de date de test, serverul și pagina web, rulează
toate testele și oprește ce a pornit. Datele de dev nu sunt atinse, AI-ul și emailurile sunt false.

| Comandă | Ce face |
|---|---|
| `.\test.ps1` | backend, frontend, tutor, apoi testele din browser |
| `.\test.ps1 -Fast` | fără testele din browser |
| `.\test.ps1 -Browser` | doar testele din browser |
| `.\test.ps1 LoginE2eTest,QuizFlowE2eTest` | doar aceste teste din browser |
| `.\test.ps1 -Manual` | pornește aplicația ca s-o încerci tu, până apeși Enter |

Ce scriu testele: `backend/target/test-logs/`. Pozele paginilor la care a picat un test: `backend/target/surefire-reports/screenshots/`.

## Capitolele testării manuale (`testing/manual.md`)

- 1. Login email/parolă (`/login`, tab „Email și parolă")
- 1a. Sesiunea se închide după o oră fără activitate
- 2. Guard-uri / rutare (merge și fără backend)
- 3. Admin — aprobare / respingere (`/admin/students`, cardul „Conturi de aprobat”, ca admin)
- 4. Admin — legare părinte (`/admin/students`, ca admin)
- 4a. Admin — link general cu aprobare (`/admin/students`, cardul „Link general (cu aprobare)”, jos, ca admin)
- 5. Register + verify email (`/register?token=…`)
- 6. Forgot / reset parolă (`/forgot-password`, `/reset-password?token=…`)
- 7. Google login (tab Google)
- 8. Admin — gestionare conținut (`/admin/content`, ca admin)
- 9. Elev / oricine activ — răsfoire conținut (`/content`)
- 10. Admin — quiz builder (`/admin/quizzes`, ca admin)
- 11. Elev — dă un test (`/quizzes`, ca `student.activ@mathlms.local`)
- 11a. Quiz cronometrat — timer pe server (`/admin/quizzes`, apoi `/quizzes`)
- 11b. Mod practică (E2) — `/admin/quizzes`, apoi `/quizzes`
- 11c. Indicii progresive + rezolvare explicată (E3) — `/admin/quizzes`, apoi practică
- 11d. Teme cu termen limită (E7) — `/admin/assignments`, apoi `/quizzes`
- 12. Profesor — corectură (`/admin/grading`, ca admin)
- 12h. Stack-ul de producție (Docker) — `docs/DEPLOY.md`
- 12i. Loguri structurate + correlation ID
- 12g. Observabilitate (Prometheus + Grafana + Alertmanager) — `monitoring/README.md`
- 12f. Headere de securitate
- 12e. Rate limiting (429 + Retry-After)
- 12d. Email „rezultatul e gata” (outbox tranzacțional)
- 12c. Cache Redis pe agregate (statistici + progres)
- 12b. Profesor — statistici pe quiz (`/admin/quizzes/:id/stats`, ca admin)
- 13a. Progres în timp (`/progress` pentru elev; pe pagina copilului pentru părinte)
- 13. Părinte — copiii mei (`/parent`, ca `parinte@mathlms.local`)
- 14. Navigare + pagini de start pe rol (toate rolurile)
- 15. Contul meu + GDPR (`/account`, orice rol)
- 16. Harta pe capitole (E6) — profesor, elev, părinte
- 17. Recapitulare zilnică — repetiție spațiată (E4)
- 18. Invitație pe clasă și pentru părinte — fără aprobare (T1)
- 19. Quiz din capitol (T2)
- 21. Imagine sub enunț (figuri EN, V25)
- 22. Jurnal (F1, V26) — `/admin/journal`, ca admin
- 23. „Ai o notă nouă” (S3, V27) și „Exersează greșelile” (S4) — ca elev
- 24. Mai multe poze per subiect + „Fă o poză” (S2, V28) — ca elev, apoi profesor
- 25. Aplicația pe telefon (PWA, E11)
- 20. Pagina unui elev (T5) — `/admin/students/:id`, ca admin
- Verificare rapidă prin API (ca admin, cu cookie)
- 26. Cap-coadă cu emailuri reale (elev + părinte)
- 27. Capitole EN: materia și modelele rezolvate (V33) — ca profesor, apoi ca elev
- 28. Întrebările EN trimit la capitol (V34) — ca profesor, apoi ca elev
- 29. AI-ul propune capitolul EN — ca profesor (cere `AI_IMPORT_ENABLED=true`)
- 29b. Verificarea importului din poze: citire, apoi temă — ca profesor (cere `AI_IMPORT_ENABLED=true`)
- 30. Harta pe capitolele EN — elev, părinte, profesor
- 31. Legături automate — ca profesor (`/admin/en-chapters/legaturi`)
- 32. Barem din poze + propuneri AI la Subiectul III (V44) — ca profesor, apoi ca elev
- 33. Diagnostic pe greșeli (V47) — ca profesor, apoi ca elev
- 34. Întrebări suspecte și răspuns corect schimbat — ca profesor
- 35. Răspuns numeric (V48) — ca profesor, apoi ca elev
- 36. Capitolele din programa 2026 (V49) — ca profesor, apoi ca elev
- 37. Conectarea te duce unde voiai (orice rol)
- 38. Timp suplimentar la testele cu cronometru (V56) — ca profesor, apoi ca elev
- 39. Exersează capitolul EN — ca elev (`/capitole/:id` → `/capitole/:id/exersare`)
- 40. Excepții la temă pentru un elev: termen propriu sau scutit (V57) — ca profesor, apoi ca elev
- 41. +1 încercare pentru un singur elev (V58) — ca profesor, apoi ca elev
- 42. O temă pentru mai multe clase deodată — ca profesor
- 43. Schimbă tipul unei întrebări dintr-o ciornă — ca profesor
- 44. Caută și filtrează „Teste date” — ca elev
- 45. Temă de recuperare din harta pe capitole — ca profesor
- 46. Consumul AI al lunii — ca administrator
- 47. Propuneri AI automate, pe test — ca profesor (cu AI_GRADING_ENABLED=true)
- 48. Răspunsurile corecte doar după ultima încercare — ca elev, apoi ca părinte
- 49. Temă programată („Programează”) — ca profesor, apoi ca elev
- 50. Ordine diferită la fiecare elev — ca profesor, apoi ca 2 elevi
- 51. A doua încercare și indicii la exersare — ca elev (Recapitulare și Exersează capitolul)
- 52. „Încă 5” după recapitularea zilei — ca elev
- 53. „Revin la ea” în timpul testului — ca elev
- 54. Recapitulare amestecată — ca elev
- 55. „Cât de bine o știi?” în recapitulare — ca elev
- 56. Notele clasei în CSV — ca profesor
- 57. „Nu înțeleg…” — asistentul AI al elevului (V69) — ca elev, apoi ca profesor
- 58. „De ce am greșit?” pe pagina de rezultat (V70) — ca elev, apoi ca profesor, apoi din nou ca elev
- 59. „Dă-mi una asemănătoare” pe pagina de rezultat (V71) — ca elev
- 60. „Ce merită exersat” pe pagina principală a elevului — ca elev
- 61. Rezultatul final la Subiectul III, verificat fără AI (V72) — ca profesor, ca elev, apoi din nou ca profesor
- 62. Lecții din poze pe capitolele EN, pentru „Propune din lecții” — ca profesor, apoi din terminal
- 63. Ținta la EN și planul pe săptămâni (V84) — ca administrator, ca elev, ca profesor, apoi ca părinte
- 64. „Test asemănător” pentru un elev, din lucrarea lui notată (V85) — ca profesor, apoi ca elev
