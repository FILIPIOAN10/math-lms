# Security audit: math-lms (2026-12-28)

**Scope:** what was added since the first audit (2026-09-03, further down) and holds personal data: schools, principals
and co-teachers, the parent's agreement, export and erasure, files in external storage, messages, reports, live sessions
and the AI assistant. The question asked everywhere: *who can see whose data?* Commit `b67ae11e`.

**Tools:** gitleaks 8.24.3 over the whole history, Trivy 0.70.0 on the dependency files and Dockerfiles, `npm audit`,
then a manual review. Every suspicion was tried with real requests on a throwaway PostgreSQL; what could not be shown is
not in the list.

## Summary

**0 critical, 0 high, 3 medium (all fixed), 1 low (fixed).** The checks on classes, students, papers, homework, reports,
messages and live sessions hold: a foreign id gives the same 404 as a missing one. The three mediums share one cause: a
rule was right when it was written, and a later change (a school, a role, a bell) went around it. Open points and limits
accepted on purpose are not listed here, because this repository is public.

## Findings

### [MEDIUM, fixed] M1. A co-teacher kept a class after leaving its school (A01)
- **Where:** `school/SchoolService.java` (`setMember`, `removeMember`), `content/SchoolClassService.java` (`assignTeacher`).
- **Issue:** a co-teacher had to be of the class's school only when added. Nothing looked again when the teacher was
  taken out of the school, moved to another one, or when the class was handed to a teacher of another school. A class
  handed over also stayed in the numbers of the old principal.
- **Impact:** a teacher who had left went on reading the students, the papers and the grades (with the full right, also
  changing them).
- **Evidence:** after `DELETE /api/admin/schools/{id}/members/{userId}` the class, the student's page, the paper and the
  gradebook still answered 200 to that teacher.
- **Fix:** `content/CoTeachersOfOtherSchools` takes them out in the same transaction and writes it in the journal; a class
  handed over moves to its new teacher's school. Tests: `SchoolAccessIntegrationTest`.

### [MEDIUM, fixed] M2. A principal read the classes and books of every school (A01)
- **Where:** `content/ContentAccess.java`, `GET /api/classes`.
- **Issue:** only students and parents were limited, and teachers through `TeacherScope`. The PRINCIPAL role came later
  and fell through as if it were an admin.
- **Impact:** class names, books, chapters and exercises of other schools. No student names and no grades.
- **Evidence:** `GET /api/classes/{id}/books` of another school answered 200, while `/api/principal/classes/{id}` gave 404.
- **Fix:** the rule is turned around: whoever is not staff, a student of the class or the parent of one reads nothing, so
  a role added later starts with nothing. Tests: `ContentAccessTest`, `SchoolAccessIntegrationTest`.

### [MEDIUM, fixed] M3. An erased account stayed in other people's bells (GDPR Art. 17)
- **Where:** `messaging/MessagingPersonalData.java`, `notification/NotificationPersonalData.java`.
- **Issue:** the erasure deleted the conversations and the person's own notifications, not the ones about them.
- **Impact:** the teacher's bell kept the name and the start of the message (up to 60 days once read, 180 if not).
- **Evidence:** after the erasure the bell still read "Mesaj nou de la …" with the text of the message under it.
- **Fix:** the entries of the deleted conversations go too; in the others the name becomes "Utilizator șters". Test:
  `GdprErasureServiceTest`.

### [LOW, fixed] L1. `opentelemetry-api` 1.45.1 in the assistant (A06)
- CVE-2026-126360, slow regular expression. Updated to 1.46.2 in `tutor/uv.lock`.

## Checked and ruled out

- **Teacher and class ids:** every `/api/admin/**` address a teacher reaches checks `TeacherScope`, in the controller or
  in the service (AI imports and barem reads by their own `teacher_id`). A student id sent beside a class id is checked
  against the class (reports, homework for some students, exceptions, scanned papers).
- **A test without a class** would reach the students of every school: only an admin may make one.
- **Parents:** every `/api/parent/children/{id}/**` checks the link; a paper must also be that child's.
- **The parent's agreement:** the link code is 160 random bits, sent in the body of a POST, limited per address, and stops
  working when the address changes. Without the agreement an account opens only its own agreement page, and its calendar
  link stops. The AI calls that carry a student's own words or photos check the separate agreement.
- **Export and erasure:** single-use links; the erasure steps were compared with every table that points to an account.
- **External storage:** the bucket is private and every file goes through the application's checks; a stored name can
  only be one the application made; only pictures are served as pictures.
- **The assistant service:** no public port, a token compared in constant time, no answer without one, parameterised SQL,
  sizes limited, formulas read without running code. It receives the question, never who asked. Since 2026-12-29 it also
  has its own database account, with rights on the lessons only (`backend/src/main/resources/db/tutor-account.sql`).
- **SQL and HTML:** no query is built from what a user types; no `dangerouslySetInnerHTML`, no token in `localStorage`.
- **The visitor's address** used by the limits cannot be chosen by the visitor: nginx sets it, and believes only a proxy
  on a private network.
- **gitleaks:** one match in 779 commits, an invented code in a test ("this invite does not exist").
- **CVE-2026-142242 (`jjwt-impl` 0.13.0, high, no fix yet):** a compressed token that expands in memory. Tried on this
  version: a forged one is refused on its signature first (3 MB used); only a token signed with our key is expanded.
- **`orjson` 3.13.0 (1 critical, 2 high, 1 medium, no fix yet):** comes with `langsmith` and `langgraph-sdk`; the assistant's code never
  calls it and tracing is off. **`pillow`** (CVE-2026-137940): in `ImageMath`, not used.

These libraries have no fixed version, so CI does not stop on them; look again when one appears.

## Changed since

- **2026-12-31, frames:** the page's policy gained `frame-src https://www.youtube-nocookie.com` for the teacher's clips; no
  other site can be framed. The server keeps only the clip's 11-character id (`common/VideoLink`, everything that is not a
  YouTube link is refused) and the page builds the address. The frame loads only after the student presses the button, and
  a question's clip is sent only where its solution is.
- **2026-12-31, microphone:** `Permissions-Policy` went from `microphone=()` to `microphone=(self)` and the page's policy
  gained `media-src 'self' blob:`, for the teacher's spoken comment on an answer. Only the app's own pages can ask, and the
  browser still asks the person. An upload is at most 1 MB and must start like a WebM or an MP4 (`storage/AudioUpload`); it
  is stored under a name of ours and always sent back as `audio/…`, never as a page. The student gets a 404 until the
  grade is final, everybody else always.

---

# First audit (2026-09-03)

**Scope:** whole repo at commit `acc6661` — Spring Boot backend (`ro.mathlms.*`) + React/Vite
frontend. Defensive review.
**Tools run:** `npm audit` (frontend), `mvn clean test` (311 tests green), manual review per the
OWASP-mapped checklist. `gitleaks`, `trivy`, `dependency-check`, `semgrep` were **not installed** on
this machine, so secret-scan of git history and Java-CVE scanning were done by manual inspection
instead — recommend wiring these into CI (see end).

## Summary

**0 critical · 1 high (fixed) · 3 medium (all fixed) · 1 low.** _Update 2026-09-03: the high and all
three mediums have since been remediated — see the FIXED tags per finding._ The app's security posture is solid: parameterised
data access (no SQL/JPQL injection surface), role from a signed invite (no privilege escalation via
request body), quiz ownership enforced server-side (no IDOR), XSS-safe LaTeX rendering, no tokens in
`localStorage`, non-enumerating login, and `.env` secrets correctly kept out of git. The one HIGH — an
auth cookie that was never marked `Secure` — is fixed in this pass. The mediums are hardening
(single-use email tokens, CSRF depth, prod log verbosity) rather than active holes.

## Findings (ranked)

### [HIGH — FIXED ✅] Auth cookie sent over plain HTTP — A02/A05
- **Where:** `auth/JwtCookieFactory.java` (was `cookie.setSecure(false)` hardcoded).
- **Issue:** the JWT session cookie had `Secure=false` with a `// TODO prod` note. In production over
  HTTPS the token would still ride along on any plain-HTTP request to the domain and be interceptable.
- **Fix (commit `acc6661`):** flag driven by `app.auth.cookie-secure`, **default `true`**; local
  plain-HTTP dev opts out with `COOKIE_SECURE=false` in `.env`. `HttpOnly` + `SameSite=Lax` unchanged.

### [MEDIUM — FIXED ✅ `20e505e`] Email verification / password-reset tokens are not single-use — A04/A07
_Fix: each token now carries a `jti` recorded in Redis at issue and atomically spent (GETDEL) on the first successful verify, so a replay fails like an expired token._

- **Where:** `auth/VerificationTokenService.java`.
- **Issue:** tokens are stateless signed JWS (24h verify / 1h reset TTL, `purpose` claim checked) but
  nothing binds them to one use. A reset token can be **replayed** any number of times within its hour,
  and stays valid **after** the password was already changed or the account already verified.
- **Impact:** a leaked reset link (email forward, browser history, referer) is reusable for up to an
  hour, and a used link is not burned.
- **Fix:** make them single-use without adding state by binding the signature to something that changes
  on use — e.g. include the current password hash (or a `passwordUpdatedAt`) in the token and re-check
  it on verify, so the first successful reset invalidates the token. (Or store a `jti` of consumed tokens.)

### [MEDIUM — FIXED ✅ `71446fd`] CSRF disabled globally, relying only on SameSite=Lax — A05
_Fix: cookie double-submit CSRF (`CookieCsrfTokenRepository.withHttpOnlyFalse` + `CsrfCookieFilter`); the protected surface now requires the `X-XSRF-TOKEN` header, auth/OAuth2/public endpoints exempt, and the React client echoes the cookie centrally._

- **Where:** `auth/SecurityConfig.java` (`.csrf(csrf -> csrf.disable())`).
- **Issue:** all state-changing endpoints use the cookie for auth with CSRF fully off. `SameSite=Lax`
  blocks cross-site POST/PUT/DELETE, so there's no concrete exploit today, but it's the *only* layer —
  no defense in depth. This matters more once refresh-token cookies are added.
- **Fix:** enable Spring's cookie CSRF (`CookieCsrfTokenRepository.withHttpOnlyFalse()`) with the auth
  endpoints as deliberate `ignoringRequestMatchers`, and have the SPA echo the `XSRF-TOKEN`. Revisit
  together with the refresh-token work.

### [MEDIUM — FIXED ✅ `20e505e`] Verbose Spring Security logging in every profile — A09
_Fix: `org.springframework.security` log level defaults to INFO via `SECURITY_LOG_LEVEL`; DEBUG only in local `.env`._

- **Where:** `application.yml` → `logging.level.org.springframework.security: DEBUG`.
- **Issue:** DEBUG security logging is global (no prod override); in production it is noisy and can log
  authentication-flow detail. Combined with `format_sql: true`, prod logs get chatty.
- **Fix:** keep DEBUG only in a dev profile; default `INFO`/`WARN` for security in prod.

### [LOW] Frontend dependencies with moderate advisories — A06
- **Where:** `frontend` — `katex` (htmlData attribute validation) and `qs` (array-limit / isBuffer DoS).
- **Issue:** both **moderate**; `katex` output is admin-authored LaTeX (low reachability), `qs` is
  transitive.
- **Fix:** `npm audit fix` (verify the KaTeX bump doesn't change rendering). Not urgent.

## Not findings (checked, ruled out)

- **SQL/JPQL injection** (true then; native queries came later, checked again above) — no `nativeQuery`, no string-built queries; all Spring Data derived or
  `:param` `@Query`. No `Runtime.exec`/`ProcessBuilder`.
- **IDOR (quiz)** — student attempt endpoints enforce `attempt.student.email == caller`
  (`requireOwnedInProgress`); item∈quiz and option∈item validated. Teacher/admin endpoints are ADMIN-only.
- **IDOR (content)** (true then; since the classes have owners, reads are limited per class) — Book/Chapter/Exercise/Class/Enrollment reads are shared curriculum (STATUS_ACTIVE),
  writes are ADMIN under `/api/admin/**`; nothing is per-user owned.
- **Privilege escalation / mass assignment** — registration role comes from a signed invite token, never
  the request body; user role changes are ADMIN-only.
- **Path traversal** — upload filenames are server-generated UUIDs; `FileService.loadImage` now guards
  `filePath.startsWith(base)`.
- **XSS** — `MathContent` sets `el.textContent` (text node) then KaTeX auto-render; no
  `dangerouslySetInnerHTML` anywhere.
- **Token theft via JS** — auth is an `HttpOnly` cookie; no JWT in `localStorage`/`sessionStorage`.
- **Login user-enumeration** — unknown email and wrong password both throw the same
  `BadCredentials("Invalid credentials")`; forgot-password always returns 200.
- **Secret leakage** — `backend/.env` (real Google/JWT/SMTP secrets) is gitignored and untracked; no
  `.env` committed anywhere. JWT secret comes from env; jjwt enforces ≥256-bit HS256 at boot and rejects
  `alg:none`.
- **CORS** — none configured (safe default; pin origins if added).
- **Actuator** — only `health,info` exposed; health details `when-authorized`.

## Known gaps (by roadmap, not defects)

- ~~No refresh-token rotation / server-side revocation~~ — **DONE (`cab1083`)**: Redis refresh-token
  rotation + device sessions; logout and GDPR erasure revoke sessions. (Access JWT itself is still
  valid until its ≤60min expiry — inherent to stateless JWT.)
- ~~No login lockout / rate limiting on auth endpoints~~: **done**. Limits per address on every sign-in address
  (`ratelimit/RateLimitConfig`), and wrong passwords counted per account and per address
  (`auth/LoginAccountRateLimiter`).

## Scanners in CI

Done: every push runs gitleaks, Trivy and CodeQL; a pull request also gets a dependency review.
