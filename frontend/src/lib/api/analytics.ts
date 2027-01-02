import { type AccountStatus, apiFetch, postJson, putJson } from './client'
import type { AttemptMode, OfferedQuiz, QuizDetail, QuizItemType, QuizSummary, RetakeBlock } from './quizzes'
import type { AnswerFeedback, AttemptResultViewDto, HintDto, MyAttemptDto, ProgressPointDto, StartedAttemptDto, SubmitResultDto } from './attempts'
import type { Confidence, ReviewStatus } from './review'
import type { ChapterMastery } from './mastery'
import type { StudentAssignment } from './homework'
import type { TutorLessonLink } from './tutor'

// ----- Teacher analytics (Phase 5.4) -----

export interface QuizStatsBucket {
  label: string
  count: number
}

/** How many students chose one option of a grilă. */
export interface OptionStat {
  id: number
  letter: string
  text: string
  correct: boolean
  chosen: number
  /** The mistake behind a wrong option, in the teacher's words; null = not written. */
  mistake: string | null
  /** The EN lesson that explanation comes from; null/absent = none. */
  mistakeLesson?: TutorLessonLink | null
  /** Students waiting for „De ce am greșit?" on this option; absent = 0. */
  requests?: number
  /** Of those who chose it, how many said how sure they were (V117, tests with no timer); absent = 0. */
  rated?: number
  /** ...and of those, how many said „Știu sigur” and how many „Am ghicit”. */
  sure?: number
  guessed?: number
}

/** The marked answer looks wrong: `chosen` of the `strong` strongest students agree on `letter`. */
export interface SuspectAnswer {
  letter: string
  chosen: number
  strong: number
}

/** Most of the right answers were guesses: `guessed` of the `rated` who chose it and said how sure they were. */
export interface GuessedRight {
  guessed: number
  rated: number
}

/** How one requirement a), b)... of a problem went over every graded paper, a blank one being 0 points. */
export interface PartStat {
  /** Null, like the label and the statement, for a problem without requirements: the row is the whole problem. */
  partId: number | null
  label: string | null
  statement: string | null
  points: number
  averagePoints: number
  /** Students with all its points... */
  full: number
  /** ...and students with none of them. */
  none: number
}

export interface QuizItemStat {
  itemId: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  /** 0..1, only for single-choice items; null until something is graded. */
  correctRate: number | null
  averagePoints: number | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The options of a grilă with how many chose each; empty for an open question. */
  options: OptionStat[]
  suspect: SuspectAnswer | null
  /** Null/absent unless the right answers were mostly guesses (the correct rate then says too much). */
  guessedRight?: GuessedRight | null
  /** A numeric question: the right answer, and the numbers typed, the same value counted once. */
  numericAnswer: string | null
  numbers: NumberStat[]
  /** Where a problem lost its points; empty for the other types and until something is graded. */
  parts: PartStat[]
}

/** One number students typed, however they wrote it. */
export interface NumberStat {
  value: string
  chosen: number
  correct: boolean
}

export interface QuizStatsDto {
  quizId: number
  title: string
  gradedAttempts: number
  maxScore: number
  averageScore: number | null
  averagePercent: number | null
  distribution: QuizStatsBucket[]
  items: QuizItemStat[]
}

export async function getQuizStats(quizId: number): Promise<QuizStatsDto> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/stats`)
  return response.json()
}

/** What a wrong option gives away; blank takes it away. Allowed on a test already taken. */
/** `lesson`: the EN lesson page the explanation comes from and the page in the book („De ce am greșit?”). */
export async function saveOptionMistake(
  optionId: number,
  mistake: string,
  lesson?: { lessonId: number; lessonPage: number | null },
): Promise<void> {
  await putJson(`/admin/quiz-options/${optionId}/mistake`, { mistake, ...lesson })
}

/** The AI's proposal for the teacher's box; nothing is saved. */
export async function suggestOptionMistake(optionId: number): Promise<string> {
  const response = await postJson(`/admin/quiz-options/${optionId}/mistake-suggestion`, {})
  return ((await response.json()) as { text: string }).text
}

/** The right answer of a numeric question was wrong: changes it and marks every paper again. */
export async function correctAnswerNumber(itemId: number, value: string): Promise<{ changedGrades: number }> {
  const response = await putJson(`/admin/quiz-items/${itemId}/correct-number`, { value })
  return response.json()
}

/** The marked answer of a grilă was wrong: changes it and marks every paper again. */
export async function correctAnswerKey(itemId: number, optionId: number): Promise<{ changedGrades: number }> {
  const response = await putJson(`/admin/quiz-items/${itemId}/correct-option`, { optionId })
  return response.json()
}

export async function getQuiz(id: number): Promise<QuizDetail> {
  const response = await apiFetch(`/admin/quizzes/${id}`)
  return response.json()
}

/** The editable fields of a quiz (items are managed separately). */
export interface QuizInput {
  title: string
  description: string | null
  schoolClassId: number | null
  timeLimitMinutes: number | null
  practiceAllowed: boolean
  /** The chapter its questions practise; null = untagged. */
  chapterId?: number | null
  /** How many times a student may hand it in; null = no limit. */
  maxAttempts: number | null
}

/** T2: a draft quiz of OPEN questions made from the chapter's ticked exercises, for the chapter's class. */
export interface ChapterQuizInput {
  title: string
  exerciseIds: number[]
  /** Points per question (1–100); single questions can be changed in the editor. */
  points: number
}

export async function createQuizFromChapter(chapterId: number, input: ChapterQuizInput): Promise<QuizSummary> {
  const response = await postJson(`/admin/chapters/${chapterId}/quiz`, input)
  return response.json()
}

// ----- Parent (Phase 5): read-only view of one's own children -----

export interface ChildDto {
  id: number
  fullName: string
  email: string
}

export async function listMyChildren(): Promise<ChildDto[]> {
  const response = await apiFetch('/parent/children')
  return response.json()
}

export async function getChildProgress(childId: number): Promise<ProgressPointDto[]> {
  const response = await apiFetch(`/parent/children/${childId}/progress`)
  return response.json()
}

export async function getChildAttempts(childId: number): Promise<MyAttemptDto[]> {
  const response = await apiFetch(`/parent/children/${childId}/attempts`)
  return response.json()
}

/** The child's homework, exactly as the child sees it (a child that is not yours answers 403). */
export async function getChildAssignments(childId: number): Promise<StudentAssignment[]> {
  const response = await apiFetch(`/parent/children/${childId}/assignments`)
  return response.json()
}

// ---------- T5: the teacher's page for one student ----------

export interface StudentProfile {
  id: number
  fullName: string
  email: string
  status: AccountStatus
  classes: { id: number; name: string }[]
  parentId: number | null
  parentName: string | null
  parentEmail: string | null
  /** Extra time on timed tests, a share of each test's limit: 0 (none), 25, 50 or 100. */
  extraTimePercent: number
}

/** The steps a teacher may give; the server refuses any other. */
export const EXTRA_TIME_STEPS = [0, 25, 50, 100] as const

/** Sets a student's extra time; it applies to the timed tests they start from now on. */
export async function setStudentExtraTime(studentId: number, percent: number): Promise<void> {
  await putJson(`/admin/users/${studentId}/extra-time`, { percent })
}

export async function getStudentProfile(studentId: number): Promise<StudentProfile> {
  const response = await apiFetch(`/admin/students/${studentId}`)
  return response.json()
}

export async function getStudentAttempts(studentId: number): Promise<MyAttemptDto[]> {
  const response = await apiFetch(`/admin/students/${studentId}/attempts`)
  return response.json()
}

export async function getStudentAssignments(studentId: number): Promise<StudentAssignment[]> {
  const response = await apiFetch(`/admin/students/${studentId}/assignments`)
  return response.json()
}

export async function getStudentProgress(studentId: number): Promise<ProgressPointDto[]> {
  const response = await apiFetch(`/admin/students/${studentId}/progress`)
  return response.json()
}

export async function getStudentMastery(studentId: number): Promise<ChapterMastery[]> {
  const response = await apiFetch(`/admin/students/${studentId}/mastery`)
  return response.json()
}

export async function getStudentReview(studentId: number): Promise<ReviewStatus> {
  const response = await apiFetch(`/admin/students/${studentId}/review`)
  return response.json()
}

export async function getChildAttemptResult(childId: number, attemptId: number): Promise<AttemptResultViewDto> {
  const response = await apiFetch(`/parent/children/${childId}/attempts/${attemptId}/result`)
  return response.json()
}

/** „Am văzut” on a child's final grade; pressing it again changes nothing. */
export async function confirmChildAttemptSeen(childId: number, attemptId: number): Promise<void> {
  await apiFetch(`/parent/children/${childId}/attempts/${attemptId}/seen`, { method: 'POST' })
}

/** What a student sees before starting a quiz - starts nothing and reveals no statement. */
export interface QuizPreview {
  id: number
  title: string
  description: string | null
  /** null = untimed */
  timeLimitMinutes: number | null
  practiceAllowed: boolean
  itemCount: number
  maxScore: number
  /** null = no limit */
  maxAttempts: number | null
  attemptsUsed: number
  /** null = the student may start it. */
  blockedBy: RetakeBlock | null
  /** The test the student started and did not hand in; null = nothing to resume. */
  openTest: OpenAttempt | null
  /** The same for a practice, resumed apart from the test. */
  openPractice: OpenAttempt | null
  /** Questions solved on paper and photographed: the student needs paper and a phone ready. */
  photoItemCount?: number
  /** The student's extra time, already counted in `timeLimitMinutes` (0 = none), so the screen can say so. */
  extraTimePercent?: number
}

/** How far the student got in an attempt they left, and when a timed one closes. */
export interface OpenAttempt {
  answered: number
  /** null = untimed */
  deadlineAt: string | null
  serverNow: string
  /** The test was started on a printed sheet: the page where it goes on, null or absent for one in the app. */
  paperPath?: string | null
}

export async function getQuizPreview(quizId: number): Promise<QuizPreview> {
  const response = await apiFetch(`/quiz/quizzes/${quizId}`)
  return response.json()
}

/** One page of the student's own answer to an OPEN item (served only to them, never cached). */
export function ownPhotoUrl(attemptId: number, itemId: number, photoId: number): string {
  return `/api/quiz/attempts/${attemptId}/responses/${itemId}/photos/${photoId}`
}

/** The teacher's spoken comment on one of the student's own answers, once the grade is final. */
export function ownVoiceNoteUrl(attemptId: number, itemId: number): string {
  return `/api/quiz/attempts/${attemptId}/responses/${itemId}/audio`
}

export async function getStudentQuizzes(): Promise<OfferedQuiz[]> {
  const response = await apiFetch('/quiz/quizzes')
  return response.json()
}

export async function getMyProgress(): Promise<ProgressPointDto[]> {
  const response = await apiFetch('/quiz/progress')
  return response.json()
}

export async function getMyAttempts(): Promise<MyAttemptDto[]> {
  const response = await apiFetch('/quiz/attempts')
  return response.json()
}

/** Starts a new attempt, or resumes the one already in progress for this quiz in the given mode. */
export async function startQuizAttempt(quizId: number, mode: AttemptMode = 'TEST'): Promise<StartedAttemptDto> {
  const response = await postJson(`/quiz/quizzes/${quizId}/attempts?mode=${mode}`, {})
  return response.json()
}

/** 200 + feedback in a practice, 204 (null) in a graded test. */
async function feedbackOrNull(response: Response): Promise<AnswerFeedback | null> {
  return response.status === 204 ? null : response.json()
}

/**
 * Saves a grilă choice. `client` (this browser's id + its counter) lets the server ignore an older retry that arrives
 * after a newer answer (Feature 2); answered 204/200 either way, so the browser stops retrying. `confidence` goes with
 * an option only: how sure the student said they were (V117; the server keeps it only on a test with no timer).
 */
export async function saveQuizAnswer(
  attemptId: number,
  itemId: number,
  // The option picked, the number typed, or an open problem's typed results by part id (always the whole set).
  answer: number | string | Record<number, string>,
  client?: { clientId: string; clientSeq: number },
  confidence?: Confidence | null,
): Promise<AnswerFeedback | null> {
  const body = typeof answer === 'string' ? { value: answer }
    : typeof answer === 'number' ? { optionId: answer, ...(confidence ? { confidence } : {}) } : { partValues: answer }
  return feedbackOrNull(await putJson(`/quiz/attempts/${attemptId}/responses/${itemId}`, { ...body, ...client }))
}

/** S2: an open answer's pages after one was added or taken off, with the barem in a practice (null in a test). */
export interface AnswerPhotos {
  photoIds: number[]
  feedback: AnswerFeedback | null
}

/** S2: the most pages one open answer may have (the server enforces it too). */
export const MAX_PHOTOS = 5

/** Adds one page (up to MAX_PHOTOS) to an open answer, or puts it in the place of page `replaces` (a photo taken again). */
export async function uploadQuizPhoto(attemptId: number, itemId: number, file: File, replaces?: number): Promise<AnswerPhotos> {
  const formData = new FormData()
  formData.append('file', file)
  const query = replaces === undefined ? '' : `?replaces=${replaces}`
  // No Content-Type header: the browser sets multipart/form-data with the boundary itself.
  const response = await apiFetch(`/quiz/attempts/${attemptId}/responses/${itemId}/photo${query}`, {
    method: 'POST',
    body: formData,
  })
  return response.json()
}

/** Takes one page off an open answer while the attempt is still open. */
export async function deleteQuizPhoto(attemptId: number, itemId: number, photoId: number): Promise<AnswerPhotos> {
  const response = await apiFetch(`/quiz/attempts/${attemptId}/responses/${itemId}/photos/${photoId}`, { method: 'DELETE' })
  return response.json()
}

/** Reveals hint `number` (1-based) of an item - practice only, in order; asking again for one already shown is harmless. */
export async function revealQuizHint(attemptId: number, itemId: number, number: number): Promise<HintDto> {
  const response = await putJson(`/quiz/attempts/${attemptId}/items/${itemId}/hints/${number}`, {})
  return response.json()
}

/**
 * One Idempotency-Key per hand-in of an attempt, kept for the tab's life: a retry (after a lost answer, even after a
 * reload) sends the same key, and the server replays the first result instead of "already handed in".
 */
export function submitKey(attemptId: number): string {
  const name = `mathlms:submit-key:${attemptId}`
  try {
    const stored = sessionStorage.getItem(name)
    if (stored) return stored
    const fresh = crypto.randomUUID()
    sessionStorage.setItem(name, fresh)
    return fresh
  } catch {
    return crypto.randomUUID() // no storage: still safe within this one call
  }
}

/** 3.4: the student left the running test (another tab or app); counted only where the teacher asked for it. */
export async function reportFocusLost(attemptId: number): Promise<void> {
  await postJson(`/quiz/attempts/${attemptId}/focus-lost`, {})
}

export async function submitQuizAttempt(attemptId: number): Promise<SubmitResultDto> {
  const response = await apiFetch(`/quiz/attempts/${attemptId}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': submitKey(attemptId) },
    body: '{}',
  })
  return response.json()
}

export async function getAttemptResult(attemptId: number): Promise<AttemptResultViewDto> {
  const response = await apiFetch(`/quiz/attempts/${attemptId}/result`)
  return response.json()
}

/** S3: the student opened this result, so it is no longer "Nou" (idempotent; a result still waiting stays new). */
export async function markResultSeen(attemptId: number): Promise<void> {
  await apiFetch(`/quiz/attempts/${attemptId}/result-seen`, { method: 'PUT' })
}

// --- F1: the teachers' journal ---

export type AuditCategory = 'CONTENT' | 'QUIZ' | 'GRADING' | 'HOMEWORK' | 'PEOPLE' | 'SECURITY'

export type AuditAction =
  | 'CLASS_CREATED' | 'CLASS_UPDATED' | 'CLASS_DELETED' | 'CLASS_ARCHIVED' | 'CLASS_RESTORED'
  | 'BOOK_CREATED' | 'BOOK_UPDATED' | 'BOOK_DELETED'
  | 'CHAPTER_CREATED' | 'CHAPTER_UPDATED' | 'CHAPTER_DELETED'
  | 'EXERCISE_CREATED' | 'EXERCISE_UPDATED' | 'EXERCISE_DELETED'
  | 'EN_CHAPTER_CREATED' | 'EN_CHAPTER_UPDATED' | 'EN_CHAPTER_DELETED' | 'EN_CHAPTER_PHOTO_ADDED' | 'EN_CHAPTER_PHOTO_REMOVED'
  | 'EN_CHAPTER_LESSON_SHOWN' | 'EN_CHAPTER_LESSON_HIDDEN' | 'EN_CHAPTER_LESSON_PAGE_REVIEWED' | 'EN_LESSON_REQUESTED' | 'EN_LESSON_EDITED' | 'EN_LESSON_APPROVED'
  | 'EN_DRAWING_APPROVED' | 'EN_DRAWING_REJECTED'
  | 'EN_EXAMPLE_ADDED' | 'EN_EXAMPLE_UPDATED' | 'EN_EXAMPLE_DELETED' | 'EN_CHECKS_UPDATED' | 'GLOSSARY_CHANGED' | 'EN_CHAPTER_SLOTS_UPDATED' | 'EN_EXAM_DATE_SET'
  | 'QUIZ_CREATED' | 'QUIZ_UPDATED' | 'QUIZ_COPIED' | 'QUIZ_SHARED' | 'QUIZ_PUBLISHED' | 'QUIZ_UNPUBLISHED' | 'QUIZ_DELETED'
  | 'QUESTION_ADDED' | 'QUESTION_UPDATED' | 'QUESTION_DELETED' | 'QUESTION_RESTORED' | 'QUESTION_IMAGE_SET' | 'QUESTION_IMAGE_REMOVED' | 'QUIZ_FROM_PHOTOS' | 'QUIZ_FROM_RECAP' | 'QUIZ_FOLLOW_UP' | 'QUIZ_FROM_MISCONCEPTION' | 'QUIZ_TEMPLATE_SAVED' | 'PAPER_PRINTED' | 'PAPER_SCANNED' | 'RECAP_REVIEWED' | 'RECAP_EDITED' | 'RECAP_DELETED'
  | 'ANSWER_GRADED' | 'PAPER_COMMENTED' | 'PAPER_GRADED' | 'PAPER_REOPENED' | 'ATTEMPT_GRANTED' | 'GRADEBOOK_EXPORTED' | 'REPORTS_SHARED' | 'ANSWER_KEY_CORRECTED'
  | 'HOMEWORK_ASSIGNED' | 'HOMEWORK_DIFFERENTIATED' | 'HOMEWORK_RESCHEDULED' | 'HOMEWORK_DELETED' | 'HOMEWORK_OVERRIDE_SET' | 'HOMEWORK_OVERRIDE_REMOVED'
  | 'HOMEWORK_REMINDER_SENT' | 'STUDY_PLAN_PINNED' | 'STUDY_PLAN_UNPINNED'
  | 'ANNOUNCEMENT_POSTED' | 'ANNOUNCEMENT_UPDATED' | 'ANNOUNCEMENT_DELETED'
  | 'ACCOUNT_APPROVED' | 'ACCOUNT_REJECTED' | 'PARENT_LINKED' | 'EXTRA_TIME_CHANGED' | 'CLASS_TEACHER_ADDED' | 'CLASS_TEACHER_REMOVED' | 'SCHOOL_CREATED' | 'SCHOOL_MEMBER_SET' | 'STUDENT_ENROLLED' | 'STUDENT_UNENROLLED'
  | 'INVITE_LINK_CREATED' | 'INVITE_LINK_REVOKED' | 'JOINED_BY_INVITE' | 'STUDENT_REMOVED'
  | 'CONSENT_REQUESTED' | 'CONSENT_GIVEN' | 'CONSENT_REFUSED' | 'CONSENT_CONFIRMED' | 'CONSENT_WITHDRAWN' | 'CONSENT_AI_CHANGED'
  | 'LOGIN_FAILED' | 'LOGIN_CHALLENGE_STARTED' | 'LOGIN_SUCCEEDED'
  | 'TWO_FACTOR_FAILED' | 'TWO_FACTOR_SUCCEEDED' | 'TWO_FACTOR_ENABLED' | 'TWO_FACTOR_DISABLED'
  | 'TWO_FACTOR_RECOVERY_CODES_REGENERATED' | 'PASSWORD_RESET' | 'GDPR_EXPORT_REQUESTED' | 'TEACHER_SCOPE_DENIED'

/**
 * One row of the journal. Names are today's (an erased account shows its pseudonym); `actorName` is null when the
 * account no longer exists. `entityId` is the attempt for GRADING rows, the quiz for question rows.
 */
export interface AuditEntry {
  id: number
  occurredAt: string
  action: AuditAction
  category: AuditCategory
  actorName: string | null
  entityId: number | null
  label: string
  details: string | null
  studentId: number | null
  studentName: string | null
  relatedName: string | null
}

/** `nextBefore`: pass it as `before` for the next (older) page; null when this page was the last. */
export interface AuditPage {
  entries: AuditEntry[]
  nextBefore: number | null
}

export interface AuditQuery {
  category?: AuditCategory
  studentId?: number
  /** Days, "2026-10-11", both inclusive (school days in Romania's time). */
  from?: string
  to?: string
  before?: number
  limit?: number
}

export async function getAuditLog(query: AuditQuery = {}): Promise<AuditPage> {
  const params = new URLSearchParams()
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value))
  })
  const qs = params.toString()
  const response = await apiFetch(`/admin/audit-log${qs ? `?${qs}` : ''}`)
  return response.json()
}

// ---------- „Pe elevi” on a test's statistics: what each student should work on (no AI) ----------

/** A chapter one student is weak at in this test; `enChapterId` null = a textbook chapter (no EN page). */
export interface FocusTopic {
  enChapterId: number | null
  code: string | null
  title: string
  earned: number
  possible: number
}

/** A chapter where `students` of the class are under 70%; `percent` of all its points were earned. */
export interface ClassTopic {
  enChapterId: number | null
  code: string | null
  title: string
  students: number
  percent: number
}

/**
 * One student's paper that counts (highest grade): the numbers of the questions where points were lost, with the
 * requirements when only some lost them ("III.1 b)"), and what to work on.
 */
export interface StudentFocusRow {
  studentId: number
  fullName: string
  attemptId: number
  score: number
  missed: string[]
  focus: FocusTopic[]
  /** „Am văzut”: when the parent confirmed it; null = not yet. */
  parentSeenAt?: string | null
}

/** Students weakest first. */
export interface QuizStudentsDto {
  quizId: number
  maxScore: number
  students: StudentFocusRow[]
  classFocus: ClassTopic[]
}

export async function getQuizStudents(quizId: number): Promise<QuizStudentsDto> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/students`)
  return response.json()
}

// --- 7.4 Rapoarte pentru ședința cu părinții ---

export interface ProgressReport {
  studentId: number
  studentName: string
  classId: number
  className: string
  teacherName: string | null
  from: string
  to: string
  grades: { title: string; date: string | null; grade: number; classAverage: number | null }[]
  average: number | null
  classAverage: number | null
  chapters: { code: string; title: string; percent: number; questions: number }[]
  estimate: { grade: number | null; low: number | null; high: number | null; target: number | null; history: { day: string; grade: number }[] }
  lastSimulation: { date: string; grade: number } | null
  homework: { total: number; onTime: number; late: number; missing: number }
  activity: { activeDays: number; longestStreak: number }
  strengths: string[]
  toWork: string[]
  teacherComment: string | null
  sharedAt: string | null
  /** „Am văzut”: when the parent confirmed it; null = not yet. */
  parentSeenAt?: string | null
}

export interface ReportRow {
  studentId: number
  name: string
  reportId: number | null
  comment: string | null
  sharedAt: string | null
  /** „Am văzut”: when the parent confirmed it; null = not yet. */
  parentSeenAt?: string | null
}

export interface SentReport {
  id: number
  className: string
  from: string
  to: string
  sharedAt: string
}

const periodQuery = (from: string, to: string) => `from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`

export async function listClassReports(classId: number, from: string, to: string): Promise<ReportRow[]> {
  const response = await apiFetch(`/admin/classes/${classId}/reports?${periodQuery(from, to)}`)
  return response.json()
}

export async function previewReport(classId: number, studentId: number, from: string, to: string): Promise<ProgressReport> {
  const response = await apiFetch(`/admin/reports/preview?classId=${classId}&studentId=${studentId}&${periodQuery(from, to)}`)
  return response.json()
}

export async function saveReportComment(classId: number, studentId: number, from: string, to: string, comment: string): Promise<void> {
  await putJson('/admin/reports/comment', { classId, studentId, from, to, comment })
}

/** Freezes the class's reports for the period and sends them to the parents (the bell). Cannot be taken back. */
export async function shareReports(classId: number, from: string, to: string): Promise<{ sent: number }> {
  const response = await postJson(`/admin/classes/${classId}/reports/share`, { from, to })
  return response.json()
}

export async function listSentReports(childId: number): Promise<SentReport[]> {
  const response = await apiFetch(`/parent/children/${childId}/reports`)
  return response.json()
}

/** „Am văzut” on a sent report. */
export async function confirmReportSeen(childId: number, reportId: number): Promise<void> {
  await apiFetch(`/parent/children/${childId}/reports/${reportId}/seen`, { method: 'POST' })
}

export async function getSentReport(childId: number, reportId: number): Promise<ProgressReport> {
  const response = await apiFetch(`/parent/children/${childId}/reports/${reportId}`)
  return response.json()
}
