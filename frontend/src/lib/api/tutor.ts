import { apiFetch, del, postJson, putJson } from './client'
import type { QuizItemType } from './quizzes'
import type { ChapterPracticeResult, ReviewQuestion } from './review'

// ---------- Tutor: hints written from the EN chapter pages ----------

export interface TutorSettings {
  enabled: boolean
}

export async function getTutorSettings(): Promise<TutorSettings> {
  const response = await apiFetch('/admin/tutor/settings')
  return response.json()
}

/** A textbook page a level relied on. */
export interface TutorSource {
  code: string
  title: string
  bookPage: number
}

/** Level 1 = a hint, 2 = a bigger hint, 3 = the full solution. */
export interface TutorLevel {
  level: number
  text: string
  sources: TutorSource[]
}

/** `refusal` ("Nu am asta în manual.") when the levels stopped before 3; `answered` = at least one level. */
export interface TutorHints {
  answered: boolean
  levels: TutorLevel[]
  refusal: string | null
  refusalReason: string | null
  inputTokens: number
  outputTokens: number
  costUsd: number
}

/** "Sugerează indicii (AI)": proposals only; nothing changes in the question until the teacher saves it. */
export async function suggestTutorHints(itemId: number): Promise<TutorHints> {
  const response = await postJson(`/admin/quiz-items/${itemId}/tutor-hints`, {})
  return response.json()
}

/** For each question listed: its EN chapter afterwards (null = automatic); of its requirements, only those listed change. */
export interface EnChapterAssignment {
  itemId: number
  enChapterId: number | null
  parts?: { partId: number; enChapterId: number | null }[]
}

export async function assignEnChapters(quizId: number, items: EnChapterAssignment[]): Promise<void> {
  await putJson(`/admin/quizzes/${quizId}/en-chapters`, { items })
}

// ---------- The student's "Nu înțeleg…" box: an AI that explains from the EN lessons and links to them ----------

/** `openTest` = the title of the graded test that closes the box until it is handed in (null = none open). */
export interface StudentTutorStatus {
  enabled: boolean
  dailyLimit: number
  remainingToday: number
  openTest: string | null
}

export async function getStudentTutor(): Promise<StudentTutorStatus> {
  const response = await apiFetch('/quiz/tutor')
  return response.json()
}

/** Where an explanation comes from: open chapter `chapterId` at section `sectionId` (null = the chapter itself). */
export interface TutorLessonLink {
  chapterId: number
  chapterCode: string
  chapterTitle: string
  sectionId: number | null
  title: string
  bookPage: number
}

/** `text` is null when the lessons had nothing; `sentToTeacher` = the question went to the teacher's list. */
export interface TutorExplanation {
  answered: boolean
  text: string | null
  lessons: TutorLessonLink[]
  sentToTeacher: boolean
  remainingToday: number
}

/** One earlier message of the box, oldest first: only so a short follow-up ("și dacă x < 0?") can be understood. */
export interface TutorTurn {
  role: 'user' | 'bot'
  text: string
}

export async function askStudentTutor(question: string, history: TutorTurn[]): Promise<TutorExplanation> {
  const response = await postJson('/quiz/tutor/explain', { question, history })
  return response.json()
}

/** A question the box could not answer from the lessons: the text and when, never who asked. */
export interface TutorUnansweredQuestion {
  id: number
  question: string
  askedAt: string
}

export async function getClassTutorQuestions(classId: number): Promise<TutorUnansweredQuestion[]> {
  const response = await apiFetch(`/admin/classes/${classId}/tutor-questions`)
  return response.json()
}

// ---------- „De ce am greșit?": a student asks, the teacher explains (drafted from the lessons, then approved) ----------

/** The student asks why the option they chose is wrong; the request waits for the teacher. */
export async function askWhyWrong(attemptId: number, itemId: number): Promise<void> {
  await postJson(`/quiz/attempts/${attemptId}/items/${itemId}/why-wrong`, {})
}

/** A draft from the EN lessons: `lesson` is the page it cites; `refusal` ("Nu am asta în manual.") when there is none. */
export interface MistakeDraft {
  answered: boolean
  text: string | null
  lesson: TutorLessonLink | null
  refusal: string | null
}

export async function draftMistakeFromLessons(optionId: number): Promise<MistakeDraft> {
  const response = await postJson(`/admin/quiz-options/${optionId}/mistake-from-lessons`, {})
  return response.json()
}

/** A test with students waiting for an explanation: how many options, how many students, since when. */
export interface ExplanationRequestsRow {
  quizId: number
  quizTitle: string
  options: number
  students: number
  oldest: string
}

export async function listExplanationRequests(): Promise<ExplanationRequestsRow[]> {
  const response = await apiFetch('/admin/explanation-requests')
  return response.json()
}

// ---------- „Întrebarea asta e greșită" ----------

export type FlagReason = 'WRONG_KEY' | 'UNCLEAR' | 'TYPO' | 'FIGURE'

/** A question students say is wrong: how many, for which reasons (the most named first), their notes. */
export interface FlaggedItem {
  itemId: number
  quizId: number
  quizTitle: string
  statement: string
  type: QuizItemType
  students: number
  reasons: { reason: FlagReason; students: number }[]
  notes: string[]
  oldest: string
}

/** Only for a question of a test the student handed in; a second time changes nothing. */
export async function flagItem(itemId: number, reason: FlagReason, note: string | null): Promise<void> {
  await postJson(`/quiz/items/${itemId}/flag`, { reason, note })
}

export async function listItemFlags(): Promise<FlaggedItem[]> {
  const response = await apiFetch('/admin/item-flags')
  return response.json()
}

/** The teacher looked at the question: all its flags go. */
export async function dismissItemFlags(itemId: number): Promise<void> {
  await del(`/admin/item-flags/${itemId}`)
}

// ---------- „Dă-mi una asemănătoare": the nearest grile and worked examples by meaning (search only) ----------

/** A worked example of an EN chapter page: `chapterId` owns its picture, `lesson` is where to read it. */
export interface SimilarExample {
  id: number
  chapterId: number
  statement: string
  solution: string
  image: string | null
  lesson: TutorLessonLink | null
}

/** QUESTION: a grilă to answer (`question`); EXAMPLE: a worked example (`example`). */
export interface SimilarEntry {
  kind: 'QUESTION' | 'EXAMPLE'
  question: ReviewQuestion | null
  example: SimilarExample | null
}

/** `indexed` false = the question has no embedding yet (the nightly indexing has not seen it). */
export interface SimilarPractice {
  indexed: boolean
  entries: SimilarEntry[]
}

export async function getSimilar(itemId: number): Promise<SimilarPractice> {
  const response = await apiFetch(`/quiz/items/${itemId}/similar`)
  return response.json()
}

/** Checks one answer to a similar grilă at once; nothing is stored. */
export async function answerSimilar(itemId: number, optionId: number): Promise<ChapterPracticeResult> {
  const response = await postJson(`/quiz/practice/items/${itemId}/answer`, { optionId })
  return response.json()
}
