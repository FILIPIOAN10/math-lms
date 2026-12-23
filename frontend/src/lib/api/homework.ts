import { apiFetch, del, postJson, putJson } from './client'

// ---------- Homework (E7) ----------

export type AssignmentState = 'NOT_STARTED' | 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED'

/** One assignment as the teacher's list shows it, with how the class is doing. */
export interface AssignmentSummary {
  id: number
  quizId: number
  quizTitle: string
  schoolClassId: number
  schoolClassName: string
  dueAt: string
  overdue: boolean
  enrolled: number
  /** Handed in, on time or late. */
  done: number
  /** Of those, handed in after the deadline. */
  late: number
  inProgress: number
  notStarted: number
  /** Students excused from it: left out of every count above. */
  excused: number
  /** Catch-up homework: how many students it was given to; 0 = the whole class. */
  forStudents: number
  /** Scheduled: hidden from its students until then. Null = they can see it. */
  availableFrom: string | null
  /** The teacher's last "Trimite reminder"; null = never. Absent from an older server. */
  manualReminderAt?: string | null
}

/** One student's row in the teacher's per-assignment status. */
export interface AssignmentStudentStatus {
  studentId: number
  fullName: string
  state: AssignmentState
  submittedAt: string | null
  late: boolean
  score: number | null
  attemptId: number | null
  /** The student's own deadline; null = the class one. */
  ownDueAt: string | null
  /** The homework does not count for this student. */
  excused: boolean
}

/** One assignment as a student sees it. */
export interface StudentAssignment {
  assignmentId: number
  quizId: number
  quizTitle: string
  schoolClassName: string
  dueAt: string
  state: AssignmentState
  /** Handed in after the deadline. */
  late: boolean
  /** Deadline passed and not handed in yet. */
  overdue: boolean
  /** The open attempt to continue, or the handed-in one whose result to read. */
  attemptId: number | null
  timeLimitMinutes: number | null
  /** Excused: only the teacher's page for one student lists it unless handed in. `dueAt` is already the student's own. */
  excused: boolean
  /** Not released yet: only the teacher's page for one student lists it. Null = the student can see it. */
  availableFrom?: string | null
}

export interface AssignmentInput {
  quizId: number
  /** One homework per class, all with the same deadline. */
  schoolClassIds: number[]
  /** ISO instant. */
  dueAt: string
  /** Scheduled release (ISO instant): hidden from the students until then. Absent/null = now. */
  availableFrom?: string | null
}

/** A question of an older test that a homework can ask again, and how the class did when it had it. */
export interface EarlierQuestion {
  itemId: number
  statement: string
  image: string | null
  /** "A5 · Numere prime", else the class's own chapter, else the older test's title. */
  chapter: string
  metAt: string
  /** How many of the `students` who handed that test in knew it. */
  knew: number
  students: number
}

export interface EarlierQuestions {
  /** The test has a time limit: more questions leave less time for each. */
  timed: boolean
  /** Best first; empty = nothing old enough, or a test that takes no more questions. */
  questions: EarlierQuestion[]
}

/** The homework they are for: one class, and a test or (`quizId` null) one still being made, by its chapters. */
export interface EarlierQuestionsTarget {
  classId: number
  quizId: number | null
  enChapterIds?: number[]
  /** The chapter of the class's own book. */
  chapterId?: number | null
}

export async function getEarlierQuestions(target: EarlierQuestionsTarget): Promise<EarlierQuestions> {
  const params = new URLSearchParams()
  if (target.quizId !== null) params.set('quizId', String(target.quizId))
  if (target.enChapterIds?.length) params.set('enChapterIds', target.enChapterIds.join(','))
  if (target.chapterId) params.set('chapterId', String(target.chapterId))
  const response = await apiFetch(`/admin/classes/${target.classId}/earlier-questions?${params}`)
  return response.json()
}

export async function listAssignments(): Promise<AssignmentSummary[]> {
  const response = await apiFetch('/admin/assignments')
  return response.json()
}

/**
 * T3: publishes a draft quiz and gives it as homework in one step. All or nothing: if the homework is refused (past
 * deadline, another class's quiz) the quiz stays a draft. `earlierItemIds`: questions of older tests to ask again at
 * its end ({@link getEarlierQuestions}).
 */
export async function publishAndAssign(
  quizId: number,
  input: { schoolClassId: number; dueAt: string; availableFrom?: string | null; earlierItemIds?: number[] },
): Promise<AssignmentSummary> {
  const response = await postJson(`/admin/quizzes/${quizId}/publish-and-assign`, input)
  return response.json()
}

/** The same homework for each chosen class, all or nothing; one summary per class, in the order sent. */
export async function createAssignments(input: AssignmentInput): Promise<AssignmentSummary[]> {
  const response = await postJson('/admin/assignments/batch', input)
  return response.json()
}

/** Catch-up homework: one quiz for some students of one class only (e.g. the ones weak on a chapter). */
export async function createCatchUpAssignment(input: {
  quizId: number
  schoolClassId: number
  studentIds: number[]
  /** ISO instant. */
  dueAt: string
}): Promise<AssignmentSummary> {
  const response = await postJson('/admin/assignments/for-students', input)
  return response.json()
}

/** Moves the deadline; the quiz and class of an assignment never change. */
export async function rescheduleAssignment(id: number, dueAt: string): Promise<AssignmentSummary> {
  const response = await putJson(`/admin/assignments/${id}`, { dueAt })
  return response.json()
}

/** Moves a scheduled homework's release, or (null) gives it to the students now. Refused once they can see it. */
export async function setAssignmentRelease(id: number, availableFrom: string | null): Promise<AssignmentSummary> {
  const response = await putJson(`/admin/assignments/${id}/release`, { availableFrom })
  return response.json()
}

export async function deleteAssignment(id: number): Promise<void> {
  await del(`/admin/assignments/${id}`)
}

/** One student's exception: their own deadline and/or excused; neither puts them back on the class deadline. */
export async function setAssignmentOverride(
  id: number,
  studentId: number,
  override: { dueAt: string | null; excused: boolean },
): Promise<AssignmentStudentStatus[]> {
  const response = await putJson(`/admin/assignments/${id}/students/${studentId}/override`, override)
  return response.json()
}

/** What "Trimite reminder" sent: students emailed, linked parents who got their copy, and when. */
export interface ManualReminder {
  students: number
  parents: number
  sentAt: string
}

/** Emails now the students who have not handed in (409 with the reason when it cannot, e.g. one sent < 12 h ago). */
export async function sendAssignmentReminder(id: number): Promise<ManualReminder> {
  const response = await postJson(`/admin/assignments/${id}/remind`, {})
  return response.json()
}

export async function getAssignmentStatus(id: number): Promise<AssignmentStudentStatus[]> {
  const response = await apiFetch(`/admin/assignments/${id}/status`)
  return response.json()
}

export async function getMyAssignments(): Promise<StudentAssignment[]> {
  const response = await apiFetch('/quiz/assignments')
  return response.json()
}

// ---------------------------------------------------------------- 7.2 differentiated homework (V105)

export interface LevelOverride { studentId: number; level: number }

export interface DifferentiationStudent {
  studentId: number
  name: string
  level: number
  overridden: boolean
  percent: number | null
  questions: number
}

export interface DifferentiationLevel {
  level: number
  students: number
  wantEasy: number
  wantMedium: number
  wantHard: number
  haveEasy: number
  haveMedium: number
  haveHard: number
}

export interface DifferentiationPreview {
  students: DifferentiationStudent[]
  levels: DifferentiationLevel[]
  bank: number
  warnings: string[]
}

export interface DifferentiatedHomework {
  id: number
  title: string
  classId: number
  className: string
  dueAt: string
  students: number
  handedIn: number
  /** Its per-student homeworks and tests, folded into this one row on Teme, Teste and the teacher's home. */
  assignmentIds: number[]
  quizIds: number[]
  /** Its class is in the archive: it only folds the tests on Teste. */
  classArchived?: boolean
}

export interface DifferentiatedLevels {
  id: number
  title: string
  className: string
  dueAt: string
  questionCount: number
  chapters: string[]
  levels: {
    level: number
    average: number | null
    students: { studentId: number; name: string; assignmentId: number; quizId: number; overridden: boolean; handedIn: boolean; percent: number | null; suggestUp: boolean }[]
  }[]
}

export async function previewDifferentiation(classId: number, input: { chapterIds: number[]; count: number; overrides: LevelOverride[] }): Promise<DifferentiationPreview> {
  const response = await postJson(`/admin/classes/${classId}/differentiated/preview`, input)
  return response.json()
}

/** One test per student at their level, each given to that student alone. */
export async function createDifferentiated(classId: number, input: { title: string; chapterIds: number[]; count: number; dueAt: string; overrides: LevelOverride[] }): Promise<{ id: number; students: number; questions: number }> {
  const response = await postJson(`/admin/classes/${classId}/differentiated`, input)
  return response.json()
}

export async function listDifferentiated(): Promise<DifferentiatedHomework[]> {
  const response = await apiFetch('/admin/differentiated')
  return response.json()
}

export async function getDifferentiatedLevels(id: number): Promise<DifferentiatedLevels> {
  const response = await apiFetch(`/admin/differentiated/${id}/levels`)
  return response.json()
}
