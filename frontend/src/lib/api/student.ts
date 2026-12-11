import { apiFetch, postJson, putJson } from './client'
import type { AttemptMode, GradedPart, QuizItemType, QuizSummary } from './quizzes'
import type { EnChapterLink } from './enChapters'
import type { TutorLessonLink } from './tutor'

// ---------- Chapters + mastery map (E6) ----------

/** A chapter as the teacher picks it when tagging a quiz or a question. Ordered class → book → chapter. */
export interface ChapterOption {
  id: number
  title: string
  bookId: number
  bookTitle: string
  schoolClassId: number
  schoolClassName: string
}

export async function listChapterOptions(): Promise<ChapterOption[]> {
  const response = await apiFetch('/admin/chapters')
  return response.json()
}

/** One chapter for one student. `percent` is null while nothing in it has been scored. */
export interface ChapterMastery {
  chapterId: number
  chapterTitle: string
  bookTitle: string
  schoolClassName: string
  earned: number
  possible: number
  percent: number | null
  questions: number
}

export interface ClassMastery {
  chapters: { id: number; title: string; bookTitle: string }[]
  /** Each student's cells are in the order of `chapters`. */
  students: { studentId: number; fullName: string; cells: { chapterId: number; percent: number | null; questions: number }[] }[]
}

export async function getMyMastery(): Promise<ChapterMastery[]> {
  const response = await apiFetch('/quiz/mastery')
  return response.json()
}

export async function getChildMastery(childId: number): Promise<ChapterMastery[]> {
  const response = await apiFetch(`/parent/children/${childId}/mastery`)
  return response.json()
}

export async function getClassMastery(classId: number): Promise<ClassMastery> {
  const response = await apiFetch(`/admin/classes/${classId}/mastery`)
  return response.json()
}

// ---------- Daily review / spaced repetition (E4) ----------

export interface ReviewQuestion {
  itemId: number
  quizTitle: string
  statement: string
  /** Without which one is right: that comes back with the result. */
  options: { id: number; position: number; text: string }[]
  /** Leitner box 1–5. */
  box: number
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** The teacher's hints, in order (revealed one at a time before the answer). */
  hints?: string[]
}

export interface ReviewToday {
  limit: number
  doneToday: number
  remainingToday: number
  streak: number
  totalCards: number
  /** Questions in the last box. */
  mastered: number
  questions: ReviewQuestion[]
  /** Of the answers tapped "Știu sigur", how many were right; absent from an older server. */
  calibration?: { sure: number; sureCorrect: number } | null
}

/** How sure the student says they are of a review answer; never graded. */
export type Confidence = 'GUESS' | 'THINK' | 'SURE'

/** A class chapter, with what a link to its exercises needs. */
export interface ChapterLink {
  id: number
  title: string
  bookId: number
  classId: number
}

export interface ReviewResult {
  correct: boolean
  correctOptionId: number | null
  solution: string | null
  /** The teacher's words about the wrong option chosen; null/absent = none. */
  mistake?: string | null
  /** The lesson to revise; only after a wrong answer. */
  enChapter?: EnChapterLink | null
  boxBefore: number
  boxAfter: number
  /** A calendar day, "2026-10-14". */
  nextDueOn: string
}

export interface ReviewStatus {
  doneToday: number
  remainingToday: number
  streak: number
  totalCards: number
  mastered: number
  lastReviewOn: string | null
}

export interface StudentReviewStatus extends ReviewStatus {
  studentId: number
  fullName: string
}

export async function getReviewToday(): Promise<ReviewToday> {
  const response = await apiFetch('/quiz/review/today')
  return response.json()
}

/** A question not due today (another tab, a new day) answers 409 with the reason. */
export async function answerReview(
  itemId: number,
  optionId: number,
  confidence: Confidence | null = null,
): Promise<ReviewResult> {
  const response = await postJson(`/quiz/review/items/${itemId}/answer`, { optionId, confidence })
  return response.json()
}

/**
 * "Încă 5" once today's review is done: up to five more of the student's questions, the weakest first, skipping
 * {@code seen}. Empty = none left (or today's queue is not done yet).
 */
export async function getReviewExtra(seen: number[]): Promise<ReviewQuestion[]> {
  const query = seen.length > 0 ? `?${seen.map((id) => `seen=${id}`).join('&')}` : ''
  const response = await apiFetch(`/quiz/review/extra${query}`)
  return response.json()
}

/** Checks an "Încă 5" answer: nothing is stored, the box and the next date stay as they were. */
export async function answerReviewExtra(itemId: number, optionId: number): Promise<ReviewResult> {
  const response = await postJson(`/quiz/review/extra/items/${itemId}/answer`, { optionId })
  return response.json()
}

/** Practising one EN chapter: up to five grile linked to it, the ones answered wrong last time first. */
export interface ChapterPractice {
  chapterId: number
  code: string
  title: string
  /** How many grile the chapter has for this student in all; 0 = nothing to practise yet. */
  available: number
  questions: ReviewQuestion[]
}

/** One checked answer; nothing is stored, so no box moves. */
export interface ChapterPracticeResult {
  correct: boolean
  correctOptionId: number | null
  solution: string | null
  mistake?: string | null
}

/** One round of a chapter's practice; `round` (0 = the first of a visit) goes on to the next five grile. */
export async function getChapterPractice(chapterId: number, round = 0): Promise<ChapterPractice> {
  const response = await apiFetch(`/quiz/en-chapters/${chapterId}/practice${round > 0 ? `?round=${round}` : ''}`)
  return response.json()
}

export async function answerChapterPractice(chapterId: number, itemId: number, optionId: number): Promise<ChapterPracticeResult> {
  const response = await postJson(`/quiz/en-chapters/${chapterId}/practice/items/${itemId}/answer`, { optionId })
  return response.json()
}

export async function getChildReview(childId: number): Promise<ReviewStatus> {
  const response = await apiFetch(`/parent/children/${childId}/review`)
  return response.json()
}

export async function getClassReview(classId: number): Promise<StudentReviewStatus[]> {
  const response = await apiFetch(`/admin/classes/${classId}/review`)
  return response.json()
}

export type GradebookFormat = 'xlsx' | 'pdf' | 'csv'

/**
 * The class gradebook as a file (students down, graded tests across; Excel and PDF add each test's date and the
 * averages), as bytes: fetched through apiFetch so an expired session is renewed first, then handed to the browser's
 * download by saveBlob(). `from`/`to` (YYYY-MM-DD, both included) keep only the papers handed in on those days.
 */
export async function downloadClassGrades(
  classId: number,
  format: GradebookFormat = 'csv',
  period: { from?: string; to?: string } = {},
): Promise<Blob> {
  const query = new URLSearchParams()
  if (period.from) query.set('from', period.from)
  if (period.to) query.set('to', period.to)
  const qs = query.toString()
  const response = await apiFetch(`/admin/classes/${classId}/grades.${format}${qs ? `?${qs}` : ''}`)
  return response.blob()
}

/** The numbers on a row of the teacher's test list; `average` and `dueAt` are null until there is one. */
export interface QuizListSummary {
  quizId: number
  questions: number
  papers: number
  average: number | null
  dueAt: string | null
  /** Questions whose marked answer the strongest students disagree with (0 = nothing to check). */
  toCheck: number
}

export async function listQuizSummaries(): Promise<QuizListSummary[]> {
  const response = await apiFetch('/admin/quizzes/summary')
  return response.json()
}

export async function listQuizzes(): Promise<QuizSummary[]> {
  const response = await apiFetch('/admin/quizzes')
  return response.json()
}

/** One place up or down, inside the question's section. */
export async function moveQuizItem(itemId: number, up: boolean): Promise<void> {
  await postJson(`/admin/quiz-items/${itemId}/move?up=${up}`, {})
}

/** A copy of the question, right under it. */
export async function duplicateQuizItem(itemId: number): Promise<void> {
  await postJson(`/admin/quiz-items/${itemId}/copy`, {})
}

/** What unpublishing a quiz would interrupt, counted now. */
export interface QuizActivity {
  studentsWriting: number
  homeworkClasses: number
}

export async function getQuizActivity(quizId: number): Promise<QuizActivity> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/activity`)
  return response.json()
}

// ---------- Student quiz (Q5–Q9) ----------

export type QuizAttemptStatus = 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED'

/** An answer choice as the student sees it — no `correct` flag (anti-cheat, see StudentQuizDtos). */
export interface StudentOptionDto {
  id: number
  position: number
  text: string
}

export interface StudentItemDto {
  id: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  options: StudentOptionDto[]
  /** Hints this item has - only ever above 0 in a practice; a graded test hides even their existence. */
  hintCount: number
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** An open problem's requirements a), b)... (no barem); empty/absent = none. `asksResult`: type its final result. */
  parts?: { id: number; label: string; statement: string; points: number; asksResult?: boolean }[]
}

export interface StudentQuizDetailDto {
  id: number
  title: string
  description: string | null
  /** null = untimed */
  timeLimitMinutes: number | null
  items: StudentItemDto[]
}

/**
 * What a PRACTICE answer reveals at once. `correct` is null for an open item (a teacher would mark it); the barem is
 * `solution`. The server sends this only in practice - a graded test reveals nothing until it is submitted.
 */
export interface AnswerFeedback {
  correct: boolean | null
  correctOptionId: number | null
  solution: string | null
  /** The teacher's words about the wrong option chosen; null/absent = none. */
  mistake?: string | null
  /** A numeric question: the right answer as the teacher wrote it. */
  correctNumber?: string | null
  /** The lesson to revise: after a wrong answer, or beside the barem of an open problem. */
  enChapter?: EnChapterLink | null
  /** An open problem with requirements: the lesson of each a), b)... */
  partLessons?: { label: string; enChapter: EnChapterLink | null }[]
}

/** What the student already saved on a resumed attempt. */
export interface SavedAnswerDto {
  itemId: number
  selectedOptionId: number | null
  photoUploaded: boolean
  /** Practice only; null in a graded test. */
  feedback: AnswerFeedback | null
  /** S2: the pages sent for an open question, oldest first. */
  photoIds: number[]
  /** The number typed for a numeric question; null/absent = none. */
  numericAnswer?: string | null
  /** The final results typed for an open problem's requirements, by part id; empty/absent = none. */
  partAnswers?: Record<number, string>
  /** How sure the student said they were of the option chosen (V117); null/absent = not said. */
  confidence?: Confidence | null
}

/** One revealed hint: its 1-based number, its text and how many hints the item has in all. */
export interface HintDto {
  number: number
  text: string
  total: number
}

/** The hints a resumed practice has already revealed for one item, in order. */
export interface RevealedHintsDto {
  itemId: number
  hints: string[]
}

export interface StartedAttemptDto {
  attemptId: number
  status: QuizAttemptStatus
  quiz: StudentQuizDetailDto
  answers: SavedAnswerDto[]
  /** When time runs out (server's decision); null = untimed. */
  deadlineAt: string | null
  /** The server's clock at the moment it answered — the countdown is measured from this, not from the browser's clock. */
  serverNow: string
  mode: AttemptMode
  /** Practice only; empty in a graded test. */
  revealedHints: RevealedHintsDto[]
  /** 3.4: the teacher sees how often this test was left (an EN mock). */
  focusTracked?: boolean
}

export interface SubmitResultDto {
  attemptId: number
  status: QuizAttemptStatus
  autoScore: number
  autoMaxScore: number
  finalScore: number | null
}

export interface MyAttemptDto {
  attemptId: number
  quizId: number
  quizTitle: string
  status: QuizAttemptStatus
  startedAt: string
  submittedAt: string | null
  score: number | null
  mode: AttemptMode
  /** The quiz's total points, so a score reads "8 / 11". */
  maxScore: number
  /** S3: a graded test (or a new teacher comment on it) the student has not opened yet. */
  newResult: boolean
  /**
   * When this open timed test closes: its clock runs while the student is away, and the server hands the paper in
   * then. null = untimed or already handed in.
   */
  deadlineAt?: string | null
  /** The server's clock when the list was made, so the countdown ignores a wrong device clock (see runningClock). */
  serverNow?: string
}

/** One point of the progress chart: a graded attempt as points and as a percent of the quiz's max. */
export interface ProgressPointDto {
  attemptId: number
  quizId: number
  quizTitle: string
  submittedAt: string
  score: number
  maxScore: number
  percent: number
}

export interface ItemResultDto {
  /** Lets the student's own page fetch their photo of an OPEN item. */
  itemId: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  awardedPoints: number | null
  correct: boolean | null
  selectedOptionText: string | null
  correctOptionText: string | null
  /** "a", "b"... as on the paper test; null = no answer / not a grilă (absent in older fixtures). */
  selectedOptionLetter?: string | null
  correctOptionLetter?: string | null
  barem: string | null
  photoUploaded: boolean
  /** S2: the pages of the open answer, oldest first. */
  photoIds: number[]
  /** Practice only (0 in a graded test). */
  hintsUsed: number
  hintsAvailable: number
  /** The teacher's comment on this answer (graded open items), or null. */
  teacherComment: string | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** Requirements a), b)... with their barem and points; empty/absent = none. */
  parts?: GradedPart[]
  /** The teacher's words about the wrong option chosen; null/absent = right, or none written. */
  mistake?: string | null
  /** The EN lesson that explanation comes from (V70); null/absent = none. */
  mistakeLesson?: TutorLessonLink | null
  /** „De ce am greșit?" asked about this question and waiting for the teacher. */
  explanationRequested?: boolean
  /** The class chapter with exercises to practise; null/absent = none. */
  chapter?: ChapterLink | null
  /** The EN chapter page to open when points were lost; null/absent = none. */
  enChapter?: EnChapterLink | null
}

export interface AttemptResultViewDto {
  attemptId: number
  quizTitle: string
  status: QuizAttemptStatus
  finalScore: number | null
  maxScore: number
  items: ItemResultDto[]
  mode: AttemptMode
  /** The teacher's comment on the whole paper, or null. */
  teacherComment: string | null
  quizId: number
  /** S4: the quiz is published and open for practice, so "Exersează doar ce ai greșit" can start one. */
  practiceAllowed: boolean
  /**
   * A retake is still left: the items say only right or wrong - no right option, numeric answer, barem nor note on a
   * wrong option - until the last attempt. Absent = false.
   */
  answerKeyHidden?: boolean
}

// ---------- „La ce stau prost?": the student's weakest EN chapters, from their own answers (no AI) ----------

/** `lessonChapterId` is the page to open (a section opens its chapter at `lessonSectionId`); `ready` = it has content. */
export interface WeakSpot {
  chapterId: number
  code: string
  title: string
  percent: number
  questions: number
  recentWrong: number
  recentAnswered: number
  sureWrong: number
  lastAnsweredAt: string | null
  lessonChapterId: number
  lessonSectionId: number | null
  ready: boolean
  /** How much the estimated EN grade would rise with this chapter mastered; null when it is not on the paper. */
  gradeGain: number | null
}

export async function getWeakSpots(): Promise<WeakSpot[]> {
  const response = await apiFetch('/quiz/weak-spots')
  return response.json()
}

/** The same list for a parent's child (their home and the child's page). */
export async function getChildWeakSpots(childId: number): Promise<WeakSpot[]> {
  const response = await apiFetch(`/parent/children/${childId}/weak-spots`)
  return response.json()
}

/** The same list for one student, on the teacher's page of that student. */
export async function getStudentWeakSpots(studentId: number): Promise<WeakSpot[]> {
  const response = await apiFetch(`/admin/students/${studentId}/weak-spots`)
  return response.json()
}

// ---------------------------------------------------------------- 6.1 Caiet de greșeli

export interface MistakeOption {
  id: number
  position: number
  text: string
  /** null while the test's key is still hidden (a retake is left). */
  correct: boolean | null
}

export interface MistakePart {
  id: number
  label: string
  statement: string | null
  points: number
  solution: string | null
}

export type MistakeSourceName = 'TEST' | 'REVIEW' | 'PRACTICE'

export interface MistakeEntry {
  id: number
  itemId: number
  source: MistakeSourceName
  quizTitle: string
  type: QuizItemType
  statement: string
  image: string | null
  points: number
  options: MistakeOption[]
  selectedOptionId: number | null
  numericAnswer: string | null
  attemptId: number | null
  photoIds: number[]
  awardedPoints: number | null
  keyHidden: boolean
  solution: string | null
  correctNumeric: string | null
  parts: MistakePart[]
  teacherComment: string | null
  mistakeNote: string | null
  studentNote: string | null
  chapter: ChapterLinkEn | null
  learned: boolean
  correctStreak: number
  firstWrongAt: string
  lastWrongAt: string
}

/** The EN chapter a mistake belongs to (same shape as the result page's lesson link). */
export interface ChapterLinkEn {
  id: number
  code: string
  title: string
  ready: boolean
  revisionTopic: string | null
}

export interface MistakeChapterGroup {
  chapterId: number | null
  code: string | null
  title: string
  open: number
  learned: number
  entries: MistakeEntry[]
}

export interface MistakeNotebook {
  open: number
  learned: number
  chapters: MistakeChapterGroup[]
}

export type MistakeStatus = 'open' | 'learned' | 'all'

export interface MistakeSummary {
  open: number
  learned: number
  chapters: { code: string | null; title: string; open: number; learned: number }[]
}

export interface MistakeRetry {
  id: number
  itemId: number
  type: QuizItemType
  statement: string
  image: string | null
  options: MistakeOption[]
  /** The barem, for a problem only: the student grades themself against it. */
  solution: string | null
  parts: MistakePart[]
}

export type SelfGrade = 'CORRECT' | 'PARTIAL' | 'WRONG'

export interface MistakeRetryResult {
  correct: boolean
  correctOptionId: number | null
  correctNumeric: string | null
  solution: string | null
  learned: boolean
  correctStreak: number
}

export async function getMistakeNotebook(status: MistakeStatus = 'open', chapter?: string): Promise<MistakeNotebook> {
  const params = new URLSearchParams({ status })
  if (chapter) params.set('chapter', chapter)
  const response = await apiFetch(`/student/mistakes?${params}`)
  return response.json()
}

export async function retryMistake(id: number): Promise<MistakeRetry> {
  const response = await postJson(`/student/mistakes/${id}/retry`, {})
  return response.json()
}

export async function answerMistake(
  id: number,
  answer: { optionId?: number; numeric?: string; selfGrade?: SelfGrade },
): Promise<MistakeRetryResult> {
  const response = await postJson(`/student/mistakes/${id}/answer`, answer)
  return response.json()
}

export async function saveMistakeNote(id: number, note: string): Promise<void> {
  await putJson(`/student/mistakes/${id}/note`, { note })
}

export async function getChildMistakeSummary(childId: number): Promise<MistakeSummary> {
  const response = await apiFetch(`/parent/children/${childId}/mistakes/summary`)
  return response.json()
}

export async function getStudentMistakes(studentId: number): Promise<MistakeNotebook> {
  const response = await apiFetch(`/admin/students/${studentId}/mistakes`)
  return response.json()
}

// ---- 6.3 Simulare EN ----

export interface StartedSimulation {
  attemptId: number
  quizId: number
  resumed: boolean
}

export interface SimulationSummary {
  attemptId: number
  quizId: number
  status: string
  startedAt: string
  score: number | null
  maxScore: number
  grade: number | null
  selfGraded: boolean
  minutes: number
}

export type SimulationGrading = 'SELF' | 'TEACHER'

export interface SimulationHistory {
  perWeek: number
  leftThisWeek: number
  grading: SimulationGrading
  simulations: SimulationSummary[]
}

export interface SimulationSectionTime {
  section: string
  seconds: number
  recommendedMinutes: number
  points: number
  maxPoints: number
}

export interface SimulationItemTime {
  itemId: number
  number: string
  section: string | null
  seconds: number
  awarded: number | null
  points: number
}

export interface SimulationLostChapter {
  chapterId: number
  code: string
  title: string
  lost: number
}

export interface SimulationReport {
  attemptId: number
  quizId: number
  status: string
  score: number | null
  maxScore: number | null
  grade: number | null
  selfGraded: boolean
  target: number | null
  previous: SimulationSummary[]
  sections: SimulationSectionTime[]
  items: SimulationItemTime[]
  lostChapters: SimulationLostChapter[]
  selfGradingOpen: boolean
}

export interface SelfGradePart {
  partId: number
  label: string
  statement: string | null
  points: number
  solution: string | null
}

export interface SelfGradeItem {
  itemId: number
  number: string
  statement: string
  points: number
  solution: string | null
  parts: SelfGradePart[]
  photoIds: number[]
}

export interface SelfGradeSheet {
  attemptId: number
  items: SelfGradeItem[]
}

export interface SimulationSettings {
  grading: SimulationGrading
  perWeek: number
}

export async function startSimulation(): Promise<StartedSimulation> {
  const response = await postJson('/student/simulations', {})
  return response.json()
}

export async function getSimulationHistory(): Promise<SimulationHistory> {
  const response = await apiFetch('/student/simulations')
  return response.json()
}

export async function getSimulationReport(attemptId: number): Promise<SimulationReport> {
  const response = await apiFetch(`/student/simulations/${attemptId}/report`)
  return response.json()
}

export async function getSelfGradeSheet(attemptId: number): Promise<SelfGradeSheet> {
  const response = await apiFetch(`/student/simulations/${attemptId}/self-grade`)
  return response.json()
}

export async function submitSelfGrade(
  attemptId: number,
  request: { itemPoints: Record<number, number>; partPoints: Record<number, number> },
): Promise<SimulationReport> {
  const response = await postJson(`/student/simulations/${attemptId}/self-grade`, request)
  return response.json()
}

/** Seconds per question since the last call; the server caps them at the real time. */
export async function addAttemptTime(attemptId: number, seconds: Record<number, number>): Promise<void> {
  await putJson(`/quiz/attempts/${attemptId}/time`, seconds)
}

export async function getChildSimulations(childId: number): Promise<SimulationSummary[]> {
  const response = await apiFetch(`/parent/children/${childId}/simulations`)
  return response.json()
}

export async function getStudentSimulations(studentId: number): Promise<SimulationSummary[]> {
  const response = await apiFetch(`/admin/students/${studentId}/simulations`)
  return response.json()
}

export async function getSimulationSettings(classId: number): Promise<SimulationSettings> {
  const response = await apiFetch(`/admin/classes/${classId}/simulation-settings`)
  return response.json()
}

export async function saveSimulationSettings(classId: number, settings: SimulationSettings): Promise<SimulationSettings> {
  const response = await putJson(`/admin/classes/${classId}/simulation-settings`, settings)
  return response.json()
}

// ---- 6.5 Fișa mea de formule ----

export interface FormulaEntry {
  id: number
  formulaId: number | null
  slug: string | null
  chapterId: number | null
  chapterCode: string | null
  chapterTitle: string | null
  name: string
  latex: string
  note: string | null
  position: number
  box: number
  dueOn: string | null
  own: boolean
}

export interface FormulaSheet {
  entries: FormulaEntry[]
  dueToday: number
  classSheet: number
}

export interface EnFormula {
  id: number
  chapterId: number
  chapterCode: string
  chapterTitle: string
  slug: string
  name: string
  latex: string
}

export type AddFormulaRequest =
  | { formulaId: number }
  | { chapterId: number; slug: string }
  | { name: string; latex: string; chapterId?: number | null; note?: string | null }

export async function getFormulaSheet(): Promise<FormulaSheet> {
  const response = await apiFetch('/student/formula-sheet')
  return response.json()
}

export async function addFormula(request: AddFormulaRequest): Promise<FormulaEntry> {
  const response = await postJson('/student/formula-sheet', request)
  return response.json()
}

export async function saveFormulaNote(id: number, note: string): Promise<FormulaEntry> {
  const response = await apiFetch(`/student/formula-sheet/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ note }),
  })
  return response.json()
}

export async function orderFormulas(ids: number[]): Promise<void> {
  await putJson('/student/formula-sheet/order', ids)
}

export async function removeFormula(id: number): Promise<void> {
  await apiFetch(`/student/formula-sheet/${id}`, { method: 'DELETE' })
}

export async function getFormulaDrill(): Promise<FormulaEntry[]> {
  const response = await apiFetch('/student/formula-sheet/drill')
  return response.json()
}

export async function answerFormulaDrill(id: number, known: boolean): Promise<FormulaEntry> {
  const response = await postJson(`/student/formula-sheet/drill/${id}`, { known })
  return response.json()
}

export async function copyClassFormulas(): Promise<{ added: number }> {
  const response = await postJson('/student/formula-sheet/copy-class', {})
  return response.json()
}
