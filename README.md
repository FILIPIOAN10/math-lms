# Math LMS

A maths platform for Romanian middle schools, built around the grade 8 national exam (*Evaluarea Națională*).
Teachers create tests and grade handwritten work from photos, students practise and see their weak chapters, and
parents follow along.

**Java 21 · Spring Boot 4 · PostgreSQL · Redis · React 19 · TypeScript · Python · Docker**

<p>
  <img src="docs/screenshots/01-teacher-dashboard.png" alt="The teacher's home page" width="76%">
  <img src="docs/screenshots/13-mobile-dashboard.png" alt="The student's home page on a phone" width="22%">
</p>
<p>
  <img src="docs/screenshots/03-grading-photo.png" alt="Grading a photographed answer next to its marking scheme" width="45%">
  <img src="docs/screenshots/07-take-exam.png" alt="Taking a timed mock exam" width="53%">
</p>

<sub>The interface is in Romanian, like its users. All names are made-up demo data.
[More screenshots](docs/FEATURES.md#screenshots)</sub>

## What it does

- **Tests:** multiple-choice, numeric and open questions, with formulas, in the national exam format
- **Grading:** the student's photo next to the marking scheme, points per requirement
- **Practice:** hints, a mistakes notebook, spaced repetition and a weekly study plan
- **Live mode:** a question on the projector, answers from the students' phones
- **Classes and parents:** homework, messages, statistics and progress reports
- **AI, optional:** questions read from photos and grading proposals, both checked by the teacher

[All features](docs/FEATURES.md)

## How it is built

```mermaid
flowchart LR
  B["Browser / phone<br/>React"] --> S["Spring Boot<br/>REST API"]
  S --> P[("PostgreSQL<br/>Redis")]
  S -->|"outbox"| M["Email · push"]
  S -.->|"optional"| G["AI: Gemini / OpenAI<br/>Python tutor"]
```

- **No lost answers:** they save as the student types and wait offline until the connection returns; the server owns the
  deadline.
- **No lost emails:** they go through a transactional outbox, so a mail outage never fails a request.
- **Secure sign-in:** HttpOnly cookies, rotating refresh tokens, CSRF protection, two-factor codes and rate limits.
- **Tested at every level:** real PostgreSQL and Redis in integration tests, Selenium in the browser, all run by GitHub
  Actions.

[Architecture in detail](docs/ARCHITECTURE.md)

## Run it

You need Docker, JDK 21 and Node.js 20+. Copy `backend/.env.example` to `backend/.env` and set `JWT_SECRET`,
`ADMIN_EMAILS` and `COOKIE_SECURE=false`. Then, each in its own terminal:

```bash
docker compose up -d                            # PostgreSQL and Redis
cd backend && ./mvnw spring-boot:run            # API on :8080
cd frontend && npm install && npm run dev       # app on http://localhost:5173
```

[Test accounts, emails, the tutor and the test suites](docs/DEVELOPMENT.md)

## Documentation

- [Features](docs/FEATURES.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Development: running, tests, CI/CD](docs/DEVELOPMENT.md)
- [Deployment](docs/DEPLOY.md) and [security audit](docs/SECURITY-AUDIT.md) (in Romanian)
