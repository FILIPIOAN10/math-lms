# Architecture

How the parts fit together and why. The short version is in the [README](../README.md).

**Stack:** Spring Boot 4.1 · Java 21 · PostgreSQL 16 + pgvector · Redis 7 · React 19 · TypeScript · Vite 8 ·
Tailwind CSS 4 · KaTeX + MathLive · Python 3.13 (FastAPI, LangChain) · Gemini / OpenAI · Docker · GitHub Actions

```mermaid
flowchart LR
  B["Browser / PWA<br/>React 19 + Vite"] -->|"HTTPS"| C["TLS proxy<br/>(Caddy)"]
  C --> N["nginx<br/>SPA + /api proxy"]
  N --> S["Spring Boot 4.1<br/>REST API + SSE"]
  S --> P[("PostgreSQL 16 + pgvector<br/>Flyway")]
  S --> R[("Redis 7<br/>refresh sessions · cache · rate limits")]
  S --> F[("Files<br/>local disk or S3")]
  S -->|"outbox"| M["Email (SMTP) · Web push"]
  S -.->|"optional, daily limits"| G["Gemini / OpenAI<br/>import · grading proposals"]
  S -.->|"optional"| T["tutor (Python)<br/>FastAPI + LangChain"]
  T --> P
```

**Backend** (`backend/`, package `ro.mathlms`) is a modular monolith with one package per domain: `quiz`, `grading`,
`assignment`, `mastery`, `review`, `studyplan`, `simulation`, `misconception`, `ingest`, `live`, `paper`, `messaging`,
`gdpr`, `audit` and more. Controllers return DTOs, services own the transactions, and Spring Data
repositories sit underneath. Flyway owns the schema; JPA only validates it. Domain events (a paper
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
switch and a daily limit. Imported questions, marking schemes, grade proposals and explanations of wrong options reach a
student only after a teacher has reviewed them. The one exception is the tutor box („Nu înțeleg…”), which answers the
student directly; it is off by default.
The import has a fake reader, so development needs no API key.

**Frontend** (`frontend/`): React 19 + TypeScript (strict), react-router 7, TanStack Query for every server read (one
cache with domain keys, invalidated after each change), Tailwind CSS 4 with Base UI components and one theme file
(`src/index.css`), KaTeX, MathLive, pdf.js for PDF uploads, and a hand-written service worker that never caches
`/api`. Server calls live in `src/lib/api/<domain>.ts`.

**Tutor** (`tutor/`): a Python service (FastAPI, LangChain, Gemini) that indexes lessons and grades 5–8 textbooks into
pgvector and answers `/help`, `/explain`, `/mistake`, `/solve`, `/similar-exercises` and `/recap` from them. The first
three are written by the backend itself unless `TUTOR_ANSWER_ENGINE=python`. SymPy
checks the arithmetic. It has its own evaluation set (`tutor/eval`).

**Observability:** Actuator + Micrometer → Prometheus, Grafana dashboards and Alertmanager rules (`monitoring/`),
and structured logs with a correlation ID.
