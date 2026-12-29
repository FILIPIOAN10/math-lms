# Math LMS

A learning platform for middle-school maths in Romania, built around the national exam for grade 8
(*Evaluarea Națională*, "EN"). Teachers build and import tests, grade photographed handwritten work and see each
student's weak chapters. Students take timed tests, practise with hints, and follow a weekly plan toward their target
grade. Parents follow homework, grades and progress, and principals see their school's classes in numbers.

**Stack:** Spring Boot 4.1 · Java 21 · PostgreSQL 16 + pgvector · Redis 7 · React 19 · TypeScript · Vite 8 ·
Tailwind CSS 4 · KaTeX + MathLive · Python 3.13 (FastAPI, LangChain) · Gemini / OpenAI · Docker · GitHub Actions

> The interface is in Romanian, because its users are Romanian teachers, students and parents. The code, commits and
> this README are in English. Every name in the screenshots is made-up demo data.

**Contents:** [Screenshots](#screenshots) · [Features](#features) · [Architecture](#architecture) ·
[Running locally](#running-locally) · [Tests](#tests) · [CI/CD and deployment](#cicd-and-deployment) ·
[Project layout](#project-layout) · [Documentation](#documentation)

---

## Screenshots

> These were taken before the December 2026 visual refresh (side menu, new cards and tables). The screens work the
> same way, but they look different today.

### Teacher

| | |
|---|---|
| ![Teacher dashboard](docs/screenshots/01-teacher-dashboard.png) | ![EN mock exam in the test builder](docs/screenshots/02-quiz-builder-en.png) |
| **Home.** What needs attention today: work to grade, accounts to approve, deadlines and who has handed in. | **Test builder.** An EN-format paper: *Subiectul I* multiple choice and *Subiectul al III-lea* with requirements a)/b), each with its own points and marking scheme, linked to its EN chapter. |
| ![Grading a photographed answer](docs/screenshots/03-grading-photo.png) | ![Class mastery heatmap](docs/screenshots/04-class-mastery.png) |
| **Grading.** The student's photo next to the marking scheme, points per requirement, a comment bank, and "finish and go to the next one". | **Mastery per chapter.** Each student × each EN chapter, from their latest answers in tests and practice. |

<p align="center">
  <img src="docs/screenshots/05-quiz-stats.png" alt="Per-question test statistics" width="70%"><br>
  <sub><b>Test statistics.</b> Score distribution and the success rate per question, with the hardest one flagged.</sub>
</p>

### Student

| | |
|---|---|
| ![Student dashboard](docs/screenshots/06-student-dashboard.png) | ![Taking the timed mock exam](docs/screenshots/07-take-exam.png) |
| **Home.** New grades, homework, today's review and the latest result. | **Taking a test.** The server owns the deadline, answers save as you go and are queued offline. |
| ![Practice mode with hints](docs/screenshots/08-practice-hints.png) | ![Result with teacher feedback](docs/screenshots/09-result-feedback.png) |
| **Practice.** Answers are checked on the spot with no grade, and hints appear one at a time. | **Result.** Points per question, the teacher's comment, and "practise what you got wrong". |
| ![Progress over time](docs/screenshots/10-progress.png) | ![EN chapter page](docs/screenshots/11-en-chapter.png) |
| **Progress.** Mastery per chapter and a chart of every graded test. | **EN chapters.** Theory and worked examples for each of the 25 chapters; a wrong answer links to its chapter. |

### Parent and phone

| | | |
|---|---|---|
| ![Parent view of a child](docs/screenshots/12-parent-child.png) | ![Mobile dashboard](docs/screenshots/13-mobile-dashboard.png) | ![Mobile daily review](docs/screenshots/14-mobile-review.png) |
| **Parent.** Homework, mastery, progress and every graded test. | **Phone (PWA).** Installable, works offline for the test in progress. | **Daily review.** Spaced repetition of wrong answers. |

---

## Features

### Content and tests
- Every text field accepts LaTeX (`$\frac{3}{4}$`), rendered with KaTeX; students type maths with a MathLive keyboard.
- Multiple-choice, numeric and open questions with points, marking schemes, up to 5 progressive hints,
  figures and tables. Shuffled questions and options, retakes, extra time for individual students.
- EN exam format: *SUBIECTUL I / II / III*, requirements a)/b) with their own points, and each question linked to one
  of the [25 EN chapters](docs/EN-capitole.md).
- **Simulare EN:** one button gives the student a 120-minute mock paper drawn from the question bank, like the real
  exam. It stays out of the class's tests and homework, and the teacher reads it on the student's page under
  „Simulări EN”.
- **Import with AI** (off by default): photograph textbook pages or upload an EN paper as a PDF. The pages are read in
  batches in the background, figures are cropped out as images, and the result is a **draft** the teacher reviews
  before anything is saved. The marking scheme can be read from a photo too.
- "Import from text": a pasted block (`*` = correct answer, `(2p)`, `R:` solution, `I:` hint) becomes questions.
- A question bank, test templates, a collection of solved review exercises (*Culegere*), formula sheets, and lessons
  per chapter that are only shown to students once the teacher has checked them. The lessons' figures, drawn again by
  the app, are approved one by one next to the book page (two keys, no AI); until then students are sent to the book.
- Paper tests: printable variants with a QR code per student, for classes that write on paper.

### Teaching and assessment
- Classes, homework with deadlines (also scheduled for later), differentiated homework by level, catch-up homework
  for weak students, reminders, and an iCalendar feed.
- **Old chapters in new homework:** a homework for a class comes with three questions it had weeks ago, from other
  chapters, the most overdue first. The teacher keeps, swaps or removes them. Search, not AI.
- **New school year:** "An școlar nou" moves every class up at once (5A → 6A) with its students and co-teachers and an
  empty gradebook. Last year's classes go in the archive: out of the students' sight, their gradebooks still readable
  and downloadable for the teacher, and each class can be taken out again.
- Timed tests with a server-side deadline, autosave and an offline answer queue that syncs when the connection returns.
- Open answers with up to 5 photos per question, straight from the phone camera. A blurred or dark photo is pointed out
  at once, so it can be taken again before the hand-in.
- Grading per attempt or per question across a class, with autosave, keyboard shortcuts, a comment bank, undo, and
  optional AI grade proposals that the teacher accepts or changes.
- **Live mode:** the teacher projects a question, students answer from their phones, results appear as they come in
  (Server-Sent Events).
- Statistics per test, per requirement and per student, option analysis that flags a suspect answer key, a class gradebook exported
  to Excel, CSV or PDF, and printable progress reports.
- **Typical mistakes:** a catalogue of the misconceptions behind wrong options. The teacher tags a wrong answer with
  one while grading, and sees a class map of who makes which mistake, with catch-up homework for them. Only test
  papers count, never practice.
- **„Cât de bine o știi?”:** on untimed tests the student taps how sure they are of each answer, and the teacher's
  statistics show it per option (a confident wrong answer is the one to talk about).
- **"Test asemănător":** from a graded paper, a follow-up test for that one student with a similar unseen question for
  each one they lost points on, then a question-by-question comparison of the two papers. Search, not AI.

### For students
- Practice mode, "practise only what you got wrong", a mistakes notebook, and a spaced-repetition daily review
  (Leitner boxes 1–5) with a streak. The review ends with one problem solved on paper, from the student's weak chapters,
  which they check against its barem themselves; it enters no grade.
- **EN target and study plan:** the student picks a target grade, and a weekly plan is worked out from their own
  answers (chapters that raise the estimate most, then lesson → practice → mini test, then mock papers near the exam).
  The estimate is tracked day by day against the target. A plan step is ticked only on answers the server checked.
  No AI involved.
- "La ce stau prost?": the three weakest chapters from their data. Badges, a daily goal and a class leaderboard.
- An optional AI tutor ("Nu înțeleg…", "De ce am greșit?", "Dă-mi una asemănătoare") that answers from the
  teacher's lessons and textbooks, with daily limits. Explanations of wrong options are shown only once the teacher
  approves them.

### Communication
- Messages between teacher, student and parent, with pictures; class announcements.
- An in-app notification bell, web push notifications, and a weekly email digest for parents.

### Accounts, security and privacy
- Roles: admin, teacher, student, parent (linked to one or more children); a school can have a principal who sees
  its classes in numbers.
- Email + password or Google sign-in, two-factor authentication (TOTP), invite links for classes and parents, and
  teacher approval for new accounts.
- GDPR: data export and two-step account erasure from "Contul meu", including stored files; a public privacy page.
- A student's account opens only with an agreement: a parent's under 16 (by email with no account needed, from their own
  account, or on paper noted by the teacher), the student's own from 16. It can be taken back at any time.
- An audit journal of the teacher's changes, written in the same transaction as the change.

---

## Architecture

```mermaid
flowchart LR
  B["Browser / PWA<br/>React 19 + Vite"] -->|"HTTPS"| C["TLS proxy<br/>(Caddy)"]
  C --> N["nginx<br/>SPA + /api proxy"]
  N --> S["Spring Boot 4.1<br/>REST API + SSE"]
  S --> P[("PostgreSQL 16 + pgvector<br/>Flyway V1–V128")]
  S --> R[("Redis 7<br/>refresh sessions · cache · rate limits")]
  S --> F[("Files<br/>local disk or S3")]
  S -->|"outbox"| M["Email (SMTP) · Web push"]
  S -.->|"optional, daily limits"| G["Gemini / OpenAI<br/>import · grading proposals"]
  S -.->|"optional"| T["tutor (Python)<br/>FastAPI + LangChain"]
  T --> P
```

**Backend** (`backend/`, package `ro.mathlms`) is a modular monolith with one package per domain: `quiz`, `grading`,
`assignment`, `mastery`, `review`, `studyplan`, `simulation`, `misconception`, `ingest`, `live`, `paper`, `messaging`,
`gdpr`, `audit` and more (46 packages in all). Controllers return DTOs, services own the transactions, and Spring Data
repositories sit underneath. Flyway owns the schema (128 migrations); JPA only validates it. Domain events (a paper
handed in, a paper graded) reach their listeners inside the same transaction, so a failing side effect rolls the
change back with it.

**Authentication:** a JWT access token in an HttpOnly cookie, refresh tokens rotated and stored in Redis (one session
per device), double-submit CSRF, BCrypt, Google OAuth2, TOTP two-factor, separate keys per token type, and
Redis-backed rate limiting on sensitive endpoints. A session left unused for an hour closes on the server
(`IDLE_TIMEOUT_MINUTES`), and the app warns five minutes before.

**Reliability:** emails and push notifications go through a transactional outbox, so an SMTP outage never loses a
message or fails a request. Redis caches statistics and progress aggregates and evicts them after commit.
State-changing requests that may be retried use idempotency keys. Scheduled jobs (AI import batches, the weekly
digest, daily EN estimates, notification clean-up) share one thread pool.

**AI, kept on a leash:** every model call goes through one client and a usage ledger, each feature has its own on/off
switch and a daily per-teacher limit, and nothing an AI produces reaches a student before a teacher has reviewed it.
The import has a fake reader, so development needs no API key.

**Frontend** (`frontend/`): React 19 + TypeScript (strict), react-router 7, TanStack Query for every server read (one
cache with domain keys, invalidated after each change), Tailwind CSS 4 with Base UI components and one theme file
(`src/index.css`), KaTeX, MathLive, pdf.js for PDF uploads, and a hand-written service worker that never caches
`/api`. Server calls live in `src/lib/api/<domain>.ts`.

**Tutor** (`tutor/`): a Python service (FastAPI, LangChain, Gemini) that indexes lessons and grades 5–8 textbooks into
pgvector and answers `/help`, `/explain`, `/mistake`, `/solve`, `/similar-exercises` and `/recap` from them. SymPy
checks the arithmetic. It has its own evaluation set (`tutor/eval`).

**Observability:** Actuator + Micrometer → Prometheus, Grafana dashboards and Alertmanager rules (`monitoring/`),
and structured logs with a correlation ID.

---

## Running locally

You need Docker Desktop, JDK 21 and Node.js 20+ (CI uses 24). The tutor also needs [uv](https://docs.astral.sh/uv/).

```bash
# 1. PostgreSQL (port 5433) and Redis (port 6379)
docker compose up -d

# 2. Backend on :8080. It reads backend/.env (copy backend/.env.example and fill it in).
cd backend && ./mvnw spring-boot:run

# 3. Frontend on :5173, proxying /api to :8080
cd frontend && npm install && npm run dev
```

Open http://localhost:5173. Flyway creates the schema on first start.

The minimum `backend/.env` is `JWT_SECRET` (`openssl rand -base64 48`), `ADMIN_EMAILS` (the teacher's address) and
`COOKIE_SECURE=false` for plain http. Google sign-in, SMTP, web push, S3 and the AI features are all optional and off
by default; `backend/.env.example` explains each one.

- **Test accounts and data:** [`docs/testing/setup.md`](docs/testing/setup.md) §B has a one-command seed for dev
  accounts and a short walkthrough that builds a full dataset through the UI.
- **Emails without a real inbox:** `docker compose --profile e2e up -d mailpit`, then start the backend with
  `SMTP_HOST=localhost SMTP_PORT=1025`. The inbox is at http://localhost:8025.
- **Tutor (optional):** copy `tutor/.env.example` to `tutor/.env`, then
  `cd tutor && uv sync && uv run uvicorn tutor.api:app --port 8001`, and set `TUTOR_ENABLED=true` in the backend.

---

## Tests

| Layer | Tools | Size |
|---|---|---|
| Backend unit + integration | JUnit 5, Mockito, AssertJ, Spring Boot Test, **Testcontainers** (real Postgres + Redis) | ~2,250 tests |
| Frontend | Vitest, Testing Library, axe-core for accessibility (every student and parent page) | ~2,400 tests |
| End to end | Selenium in Chrome against the production stack, Mailpit for emails (`@Tag("e2e")`) | ~100 tests in 48 classes |
| Tutor | pytest, plus an answer-quality evaluation set | ~530 tests |

Coverage gates: JaCoCo on the backend, and Vitest thresholds on the frontend (currently about 81 % of statements and
83 % of branches).

```bash
cd backend  && ./mvnw verify              # unit + integration, needs Docker; JaCoCo report
cd frontend && npm run lint && npm test
cd tutor    && uv run ruff check && uv run mypy && uv run pytest
```

How to run the E2E suite: [`docs/testing/e2e.md`](docs/testing/e2e.md). Some E2E classes need extra server
switches, all set in CI: the import from photos (`-De2e.aiImport=true`) and the barem from photos + AI grading
proposals (`-De2e.aiGrading=true`), both with the fake AI, and the weekly digest email (`-De2e.digest=true`), which runs
last because it needs the digest job every minute. Who may call each endpoint is written down in
[`endpoint-permissions.txt`](backend/src/test/resources/endpoint-permissions.txt); a new endpoint needs a line there. The whole API is described in OpenAPI format in
[`docs/api/openapi.json`](docs/api/README.md), generated by `ApiContractTest`. A manual test script per feature: [`docs/testing/manual.md`](docs/testing/manual.md)
(index: [`docs/TESTING.md`](docs/TESTING.md)). The tests added in December 2026 are listed in
[`docs/testing/TESTE-NOI.md`](docs/testing/TESTE-NOI.md).

---

## CI/CD and deployment

GitHub Actions (`.github/workflows/`):

| Workflow | When | What |
|---|---|---|
| `ci.yml` | every push and PR | backend `mvn verify` with Testcontainers + JaCoCo; frontend lint, Vitest, build; tutor ruff, mypy, pytest; the tests of the alert rules (promtool); gitleaks; Trivy + dependency review; Docker builds |
| `codeql.yml` | push, PR, weekly | CodeQL static analysis |
| `e2e-smoke.yml` | every push to `main` | the same stack as `e2e.yml`, running only sign-in, the core loop (take a test, grade it, see the grade) and the page crawl (every page, every role, computer and phone) |
| `e2e.yml` | nightly, called by `deploy.yml`, manual | builds the images and runs the whole Selenium suite against `docker-compose.prod.yml` + Mailpit |
| `build-push.yml` | called by `deploy.yml`, manual | builds the images, scans them with Trivy and pushes them to GHCR |
| `deploy.yml` | a `v*` tag | waits for a green CI on the commit and the whole E2E suite, then builds the backend, frontend and tutor images, scans them with Trivy, pushes them to GHCR, deploys over SSH |
| `trivy-production-weekly.yml` | weekly | scans the images running in production |
| `restore-test.yml` | monthly | restores the latest encrypted off-server backup to prove it works |

Production is one server running `docker-compose.prod.yml` (PostgreSQL, Redis, backend, tutor, nginx, Prometheus,
Alertmanager, Grafana) behind a TLS proxy. Secrets live in `.env.prod` on the server and in GitHub environment
secrets, uploads can live in S3, and backups are encrypted with age and copied to S3-compatible storage off the
server. [`docs/DEPLOY.md`](docs/DEPLOY.md) covers server setup, secrets, backups and rollback (`deploy/`).

The app ran on AWS EC2 until December 2026 (last release `v0.30.11`). It is moving to a cheaper VPS (Contabo); the
step-by-step guide has the server's own details, so it is kept out of this repository.

---

## Project layout

```
backend/      Spring Boot API — src/main/java/ro/mathlms/<domain>, Flyway migrations in src/main/resources/db/migration
frontend/     React SPA + PWA — src/pages, src/components, src/lib/api/<domain>.ts
tutor/        Python AI tutor (FastAPI + LangChain + pgvector), its tests and evaluation set
deploy/       server setup and hardening, backup/restore, dev reset and seed scripts
monitoring/   Prometheus, Alertmanager and Grafana config
docs/         deployment, testing, security audit, EN chapters, screenshots
AGENTS.md     short project map and rules for coding agents
ROADMAP.md    backlog and history
```

## Documentation

Most documents are in Romanian.

- [docs/TESTING.md](docs/TESTING.md): running the stack, test accounts, automated tests, and a manual test per feature
- [docs/testing/TESTE-NOI.md](docs/testing/TESTE-NOI.md): the automated tests added in December 2026, what each one checks
- [docs/GHID-MODIFICARI.md](docs/GHID-MODIFICARI.md): from a change on your computer to the live site
- [docs/MIGRARE-TANSTACK-QUERY.md](docs/MIGRARE-TANSTACK-QUERY.md): how the frontend moved to TanStack Query, and its rules
- [docs/DEPLOY.md](docs/DEPLOY.md): production deployment, backups, S3, AI providers, the tutor
- [docs/SECRETS.md](docs/SECRETS.md): which secrets exist and where they live
- [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md): the security audit and its fixes
- [docs/EN-capitole.md](docs/EN-capitole.md): the 25 EN chapters and how exam questions map to them
- [monitoring/README.md](monitoring/README.md): metrics, dashboards and alerts
