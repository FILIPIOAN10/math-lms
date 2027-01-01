# Features

Everything the app does, with more screenshots. The short version is in the [README](../README.md). "EN" is
*Evaluarea Națională*, the national exam for grade 8. Every name in the screenshots is made-up demo data.

## Content and tests
- Every text field accepts LaTeX (`$\frac{3}{4}$`), rendered with KaTeX; students type maths with a MathLive keyboard.
- Multiple-choice, numeric and open questions with points, marking schemes, up to 5 progressive hints,
  figures and tables. Shuffled questions and options, retakes, extra time for individual students.
- EN exam format: *SUBIECTUL I / II / III*, requirements a)/b) with their own points, and each question linked to one
  of the [25 EN chapters](EN-capitole.md).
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
- **In the EN lessons:** figures that move in four chapters (drag a corner, the angles change), up to ten short check
  questions under a lesson, and a dictionary whose terms can be pressed in the text.
- **Video:** a YouTube clip on a question or a chapter. On a question, the student sees it only after answering.

## Teaching and assessment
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
  (Server-Sent Events). A student can press "Nu am înțeles"; the projector shows how many did, and names only if the
  teacher asks.
- **Exit ticket:** three live questions on today's chapter in the last minutes of a lesson, picked from the teacher's own
  tests. At the end the teacher sees who understood and who needs more work. Search, not AI.
- Statistics per test, per requirement and per student, option analysis that flags a suspect answer key, a class gradebook exported
  to Excel, CSV or PDF, and printable progress reports.
- **Typical mistakes:** a catalogue of the misconceptions behind wrong options. The teacher tags a wrong answer with
  one while grading, and sees a class map of who makes which mistake, with catch-up homework for them. Only test
  papers count, never practice.
- **„Cât de bine o știi?”:** on untimed tests the student taps how sure they are of each answer, and the teacher's
  statistics show it per option (a confident wrong answer is the one to talk about).
- **Many tests at once:** ticked drafts are published together, for a class and with a limit on attempts, or kept as
  templates: "Simulare EN" may use their questions, while no student sees them as tests.
- **"Test asemănător":** from a graded paper, a follow-up test for that one student with a similar unseen question for
  each one they lost points on, then a question-by-question comparison of the two papers. Search, not AI.
- **Feedback on a paper:** the teacher writes on the student's photo in red or green and can record a spoken comment of up
  to a minute. The student gets both with the final grade.
- **Corrections for points:** where the teacher allows it, the student gets one more try at each wrong question, for half
  of the points lost. The grade itself does not change; the teacher sees both values.
- **"Întrebarea asta e greșită":** students can report a wrong key, statement or figure, and the teacher sees it on the
  home page.
- **Work groups:** a class split into mixed groups or by level, drawn again on request and ready to print.
- **Monday summary for teachers:** what waits for a grade, who has handed in nothing and each class's weakest chapter.
- **Demo class:** a new teacher can look around with made-up students and papers, then delete it all at once.

## For students
- Practice mode, "practise only what you got wrong", a mistakes notebook, and a spaced-repetition daily review
  (Leitner boxes 1–5) with a streak. The review ends with one problem solved on paper, from the student's weak chapters,
  which they check against its barem themselves; it enters no grade.
- **EN target and study plan:** the student picks a target grade, and a weekly plan is worked out from their own
  answers (chapters that raise the estimate most, then lesson → practice → mini test, then mock papers near the exam).
  The estimate is tracked day by day against the target. A plan step is ticked only on answers the server checked.
  No AI involved.
- "Ce merită exersat": the three weakest chapters from their data. Badges, a daily goal and a class leaderboard.
- An optional AI tutor ("Nu înțeleg…", "De ce am greșit?", "Dă-mi una asemănătoare") that answers from the
  teacher's lessons and textbooks, with daily limits. Explanations of wrong options are shown only once the teacher
  approves them. The last two are off for now (`frontend/src/lib/inWork.ts`).
- **Calcul rapid:** one minute of sums on five levels, with a record only the student sees.
- On a timed test the clock can be hidden; it comes back for the last ten minutes.
- A daily reminder to review, at the hour the student picks.
- **Reading offline:** the formula sheet and the EN chapters opened before stay readable without internet.
- **"Anul tău în cifre":** the school year in numbers, for the student and the parent, with a diploma to print.

## Communication
- Messages between teacher, student and parent, with pictures; class announcements.
- An in-app notification bell, web push notifications, and a weekly email digest for parents.
- **For parents:** "Ce poți face acasă" suggests a few things to do together, from the child's weakest chapters, and with
  "Am văzut" a parent lets the teacher know they have read a grade or a report.
- "Spune-ne ce nu merge": anyone can report a problem and read the admin's answer; a new message rings the admins. "Ce e nou" shows what has changed.

## Accounts, security and privacy
- Roles: admin, teacher, student, parent (linked to one or more children); a school can have a principal who sees
  its classes in numbers, with no average when fewer than five students have papers.
- Email + password or Google sign-in, two-factor authentication (TOTP), invite links for classes and parents, and
  teacher approval for new accounts.
- GDPR: data export and two-step account erasure from "Contul meu", including stored files; a public privacy page.
- A student's account opens only with an agreement: a parent's under 16 (by email with no account needed, from their own
  account, or on paper noted by the teacher), the student's own from 16. When it rests only on the
  student's word, a teacher confirms it first. It can be taken back at any time.
- An audit journal of the teacher's changes, written in the same transaction as the change.
- Usage counts by role (pages opened, tests handed in), never by person.

## Screenshots

### Teacher

| | |
|---|---|
| ![Teacher dashboard](screenshots/01-teacher-dashboard.png) | ![EN mock exam in the test builder](screenshots/02-quiz-builder-en.png) |
| **Home.** What needs attention today: work to grade, accounts to approve, deadlines and who has handed in. | **Test builder.** An EN-format paper: *Subiectul I* and *al II-lea* are multiple choice, *Subiectul al III-lea* has requirements a)/b), each with its own points and marking scheme. Every question is linked to its EN chapter. |
| ![Grading a photographed answer](screenshots/03-grading-photo.png) | ![Class mastery heatmap](screenshots/04-class-mastery.png) |
| **Grading.** The student's photo next to the marking scheme, points per requirement, a comment bank, and "finish and go to the next one". | **Mastery per chapter.** Each student × each EN chapter, from their latest answers in tests and practice. |

<p align="center">
  <img src="screenshots/05-quiz-stats.png" alt="Per-question test statistics" width="70%"><br>
  <sub><b>Test statistics.</b> Score distribution and the success rate per question, with the hardest one flagged.</sub>
</p>

### Student

| | |
|---|---|
| ![Student dashboard](screenshots/06-student-dashboard.png) | ![Taking the timed mock exam](screenshots/07-take-exam.png) |
| **Home.** The next thing to do, homework, today's review, the latest grade and the daily goal. | **Taking a test.** The server owns the deadline, answers save as you go and are queued offline. |
| ![Practice mode with hints](screenshots/08-practice-hints.png) | ![Result with teacher feedback](screenshots/09-result-feedback.png) |
| **Practice.** Answers are checked on the spot with no grade, and hints appear one at a time. | **Result.** The grade, then the mistakes first, the teacher's comment, and "practise what you got wrong". |
| ![Progress over time](screenshots/10-progress.png) | ![EN chapter page](screenshots/11-en-chapter.png) |
| **Progress.** The target grade and the days left, the weak chapters to practise, a map of all the chapters, and a chart of every graded test. | **EN chapters.** Theory and worked examples for each of the 25 chapters; a wrong answer links to its chapter. |

### Parent and phone

| | | |
|---|---|---|
| ![Parent view of a child](screenshots/12-parent-child.png) | ![Mobile dashboard](screenshots/13-mobile-dashboard.png) | ![Mobile daily review](screenshots/14-mobile-review.png) |
| **Parent.** What is left to do, progress over time, homework, the mistakes notebook and every graded test. | **Phone (PWA).** Installable, works offline for the test in progress. | **Daily review.** Spaced repetition of wrong answers. |
