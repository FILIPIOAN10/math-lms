# Math LMS

backend/   Spring Boot 4.1, Java 21. One package per domain: ro/mathlms/<domain>.
           Flyway migrations: backend/src/main/resources/db/migration (V<n>__*.sql).
frontend/  React 19, Vite, Tailwind 4. Pages: src/pages. Pieces: src/components.
           Server calls: src/lib/api.ts (re-exports src/lib/api/<domain>.ts).
           Pure logic: src/lib/<name>.ts.
tutor/     Python (uv). Lesson tools run by hand (photos to passages, checks); the answers are written in ro.mathlms.tutor.
           Lessons can also be written in the app (ro.mathlms.lessonflow): a prompt changed in one place changes in both.

## Tests: run only what you touched
backend:   cd backend && ./mvnw -q test -Dtest=<Class>Test
frontend:  cd frontend && npx vitest run src/<path>.test.tsx
tutor:     cd tutor && uv run ruff check && uv run mypy && uv run pytest tests/<file>.py
After changing a DTO or an endpoint: cd backend && ./mvnw -q test -Dtest=ApiContractTest -Dcontract.update=true,
then cd frontend && npx vitest run src/test/apiContract.test.ts. The first also rewrites docs/api/openapi.json
(generated, big: don't read it whole).
A new page: its test file calls axeAfterEach() (src/test/axe.ts); pagesA11y.test.ts asks for it.
Run the whole suite only when asked.

## How to work
- Search with grep before opening a file; read only the range you need.
- Server calls live in frontend/src/lib/api/<domain>.ts: find the function by name.
- Targeted edits, never rewriting a whole file.
- Do not read: package-lock.json, uv.lock, frontend/public/mathlive, docs/screenshots.

## Project rules
- UI text in Romanian; code, comments and commits in English.
- UI wording: "Test" (never "Quiz"), "Întrebare" for an item.
- Colours only from the theme in frontend/src/index.css (primary, accent, destructive, success,
  warning, info, warm, muted, chart-*). No classes like text-red-600. Deliberate exceptions:
  paper pages (Print*, ProgressReportView), the live projector and answer colours (lib/live.ts),
  Confetti, the textbook-green chapter heading (EnChapterPage), dark text on bg-warm.
- A tinted panel: `bg-warning-soft` (also primary, success, info, destructive), solid over the page's squares; not `bg-warning/10`.
- Icons: lucide (`InlineIcon` inside a line of text), never an emoji as an icon.
- The notebook look: `paper-grid` only behind cards, `marker` at most once per screen, `hero-surface` for the next task.
- Finger sizes: `touch:` (phone, or a tablet of any width), e.g. `h-8 touch:h-11`; `max-sm:` only for layout.
- Loading state: the LoadingCards component, not plain text.
- Row menu: RowMenu. Dialog: components/ui/dialog.
- AI: every call goes through GeminiClient and AiUsageRecorder; the daily limits stay.
- Commit straight to main; push only when asked.
