import { apiFetch, del, postJson, putJson } from './client'
import type { QuizAttemptStatus } from './attempts'
import type { EnChapterLink } from './enChapters'
import type { AnswerPhotos } from './analytics'

// --- Quiz builder (Faza Q, admin) ---

export type QuizStatus = 'DRAFT' | 'PUBLISHED'
/** TEST = timed + graded; PRACTICE = immediate feedback, no timer, never graded (the teacher opts a quiz in). */
export type AttemptMode = 'TEST' | 'PRACTICE'
export type QuizItemType = 'SINGLE_CHOICE' | 'OPEN' | 'NUMERIC'

export interface QuizSummary {
  id: number
  title: string
  description: string | null
  status: QuizStatus
  /** The one class this quiz is for; null = every student may take it. */
  schoolClassId: number | null
  schoolClassName: string | null
  /** That class is in the archive: no student sees the test any more, and it can only be copied for another class. */
  classArchived?: boolean
  /** Minutes a student has once an attempt starts; null = untimed. */
  timeLimitMinutes: number | null
  /** Whether students may also practise this quiz (immediate feedback, no grade). */
  practiceAllowed: boolean
  /** The chapter its questions practise (E6 mastery map); null = untagged. */
  chapterId: number | null
  /** How many times a student may hand it in; null = no limit. */
  maxAttempts: number | null
}

/** Why a student may not start another graded attempt. */
export type RetakeBlock = 'NO_ATTEMPTS_LEFT' | 'WAITING_FOR_GRADE'

/** A quiz on the student's list, with what they may still do with it. */
export interface OfferedQuiz extends Omit<QuizSummary, 'classArchived'> {
  attemptsUsed: number
  /** null = the student may start it. */
  blockedBy: RetakeBlock | null
}

export interface QuizOptionDto {
  id: number
  position: number
  text: string
  correct: boolean
  /** What a wrong option gives away, in the teacher's words; null = not written. */
  mistake?: string | null
}

export interface QuizItemDto {
  /** NUMERIC only: the right answer as the teacher wrote it. */
  numericAnswer?: string | null
  id: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  solution: string | null
  options: QuizOptionDto[]
  /** Progressive hints in order (practice mode shows them to students one at a time). */
  hints: string[]
  /** Its own chapter; null = the quiz's. */
  chapterId: number | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** Where the picture was cut in the part of the imported page kept around it (0-1000); null/absent = cannot be cut again. */
  figureBox?: number[] | null
  /** Imported with "[imagine]" and still waiting for its picture. */
  imageRequired?: boolean
  /** An open problem's requirements a), b)... (EN Subiectul III); empty/absent = none. */
  parts?: ItemPart[]
  /** The EN chapter page the teacher chose; null/absent = automatic (by its place on the paper). */
  enChapterId?: number | null
  /** What "automatic" points at here; null/absent = its place has no default. */
  enChapterAuto?: number | null
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
}

/** One requirement of an open problem: "(2p) a) Arată că x = 25.", with its barem. */
export interface ItemPart {
  id: number
  position: number
  /** "a", "b"... */
  label: string
  statement: string
  points: number
  solution: string | null
  /** The EN chapter page chosen for this requirement; null/absent = automatic. */
  enChapterId?: number | null
  /** What "automatic" points at for this requirement. */
  enChapterAuto?: number | null
  /** The final result the student is asked to type for it (a number); null/absent = none. */
  finalAnswer?: string | null
}

/** A requirement when authoring; its letter follows from the order. */
export interface PartInput {
  statement: string
  points: number
  solution: string | null
  /** The EN chapter page for this requirement; null/absent = automatic. */
  enChapterId?: number | null
  /** The final result the student is asked to type (a number); null/blank = none. */
  finalAnswer?: string | null
}

/** What the result typed for a requirement says against the barem's: only a hint for whoever grades the photo. */
export type ResultCheck = 'RIGHT' | 'WRONG' | 'MISSING'

/** A requirement on a paper being graded or graded: its barem and the points given (null = not yet). */
export interface GradedPart {
  id: number
  label: string
  statement: string
  points: number
  barem: string | null
  awardedPoints: number | null
  /** The EN chapter page to open when points were lost here; null/absent = none. */
  enChapter?: EnChapterLink | null
  /** The final result the student typed; null/absent = none (or the requirement asks for none). */
  typedResult?: string | null
  /** The barem's result; null/absent = none asked, or hidden while the test can be handed in again. */
  expectedResult?: string | null
  /** The two compared by value; null/absent = nothing to compare (not asked, or hidden). */
  resultCheck?: ResultCheck | null
}

export interface QuizDetail {
  id: number
  title: string
  description: string | null
  status: QuizStatus
  items: QuizItemDto[]
  /** The chapter its items inherit. */
  chapterId: number | null
  /** Students have attempts: its questions and points are frozen, only the texts can change. */
  taken: boolean
}

export interface OptionInput {
  position: number
  text: string
  correct: boolean
  mistake?: string | null
}

export interface ItemInput {
  type: QuizItemType
  position: number
  statement: string
  points: number
  solution: string | null
  options: OptionInput[] | null
  /** NUMERIC only: the right answer, "1/2", "0,5"... */
  numericAnswer?: string | null
  /** Up to 5 hints, in order; empty = none. */
  hints: string[]
  /** Overrides the quiz's chapter; null/absent = inherit. */
  chapterId?: number | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** Imported with "[imagine]": the question still needs its picture (only read when it is created). */
  imageRequired?: boolean
  /** OPEN only: requirements a), b)... with their own points; the item's points become their sum. */
  parts?: PartInput[] | null
  /** The EN chapter page for this question; null/absent = automatic (by its place on the paper). */
  enChapterId?: number | null
  /** The YouTube link of the explanation (youtube.com/watch?v=… or youtu.be/…); null/blank = none. */
  videoUrl?: string | null
}

// ---------- Quiz from textbook photos (Faza 3, AI) ----------

/** Whether the "Din poze (AI)" button shows, and how many pages are left today. */
export interface AiImportSettings {
  enabled: boolean
  maxPages: number
  dailyPageLimit: number
  pagesUsedToday: number
}

export type AiImportStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED'

/** One question as the AI read it from a page. Never an answer: the teacher marks the correct option. */
export interface ExtractedItem {
  /** The photo it is on, 1-based. */
  page: number
  section: string | null
  type: QuizItemType
  statement: string
  /** A grilă's choices, without letters; empty for an open question. */
  options: string[]
  /** The points printed next to it; null = none printed. */
  points: number | null
  /** It refers to a drawing the teacher adds as the question's picture. */
  hasFigure: boolean
  warnings: string[]
  /** An open problem's requirements a), b)... with their printed points (and proposed chapter); absent on older readings. */
  parts?: { statement: string; points: number | null; enChapter?: string | null; enChapterReason?: string | null }[] | null
  /** The EN chapter the AI proposes ("A1"), or null/absent; the teacher confirms it in the review. */
  enChapter?: string | null
  /** Why, in one sentence. */
  enChapterReason?: string | null
  /** The photo the drawing is on (with figureBox); null/absent = no usable box, the teacher adds the picture. */
  figurePage?: number | null
  /** The drawing's box on that photo: [ymin, xmin, ymax, xmax] on a 0-1000 scale; empty/absent = none. */
  figureBox?: number[] | null
}

export interface AiImport {
  id: number
  status: AiImportStatus
  pageCount: number
  /** False once the photos are deleted (quiz made, or a week passed): no page previews, no retry. */
  pagesAvailable: boolean
  itemCount: number | null
  error: string | null
  schoolClassId: number | null
  chapterId: number | null
  quizId: number | null
  createdAt: string
  finishedAt: string | null
  /** Only on getAiImport (null in the list). */
  items: ExtractedItem[] | null
  /** The same pages were read before: that reading was copied (no AI call, no cost); null = read by the AI. */
  reusedFrom?: number | null
  /** Read from the PDF's own text, with no AI call (app.ai.savings.text-layer=ON). */
  readWithoutAi?: boolean
  /** Pages the AI has finished so far: the reading goes a few pages at a time. */
  pagesRead?: number
}

export async function getAiImportSettings(): Promise<AiImportSettings> {
  const response = await apiFetch('/admin/ai-imports/settings')
  return response.json()
}

/** Uploads the pages to be read (at most settings.maxPages); answers at once (QUEUED), poll getAiImport until DONE or FAILED. */
export async function createAiImport(pages: File[], schoolClassId: number | null, chapterId: number | null,
  sourcePdf: File | null = null): Promise<AiImport> {
  const formData = new FormData()
  pages.forEach((page) => formData.append('files', page))
  // only for its text layer: the server reads a born-digital PDF's questions without the AI when it safely can
  if (sourcePdf) formData.append('sourcePdf', sourcePdf)
  if (schoolClassId !== null) formData.append('schoolClassId', String(schoolClassId))
  if (chapterId !== null) formData.append('chapterId', String(chapterId))
  const response = await apiFetch('/admin/ai-imports', { method: 'POST', body: formData })
  return response.json()
}

export async function listAiImports(): Promise<AiImport[]> {
  const response = await apiFetch('/admin/ai-imports')
  return response.json()
}

export async function getAiImport(id: number): Promise<AiImport> {
  const response = await apiFetch(`/admin/ai-imports/${id}`)
  return response.json()
}

/** Page `page` (1-based) of an import, for the review screen. */
export function aiImportPageUrl(id: number, page: number): string {
  return `/api/admin/ai-imports/${id}/pages/${page}`
}

export async function retryAiImport(id: number): Promise<AiImport> {
  const response = await postJson(`/admin/ai-imports/${id}/retry`, {})
  return response.json()
}

export async function discardAiImport(id: number): Promise<void> {
  await del(`/admin/ai-imports/${id}`)
}

// ---------- 4.2 Question bank ----------

export type BankDifficulty = 'NEW' | 'EASY' | 'MEDIUM' | 'HARD'

export interface BankItem {
  itemId: number
  quizId: number
  quizTitle: string
  template: boolean
  statement: string
  type: QuizItemType
  points: number
  enChapterCode: string | null
  enChapterTitle: string | null
  /** Points earned out of points possible over the graded answers; null = none yet. */
  successPercent: number | null
  answers: number
  difficulty: BankDifficulty
  difficultyOverridden: boolean
  lastAnsweredAt: string | null
}

export interface BankPage {
  items: BankItem[]
  total: number
  page: number
  pageSize: number
}

export interface BankFilter {
  q?: string
  enChapter?: number | null
  type?: QuizItemType | ''
  difficulty?: BankDifficulty | ''
  maxSuccess?: number | null
  unused?: boolean
  page?: number
}

export async function searchQuestionBank(filter: BankFilter): Promise<BankPage> {
  const query = new URLSearchParams()
  if (filter.q?.trim()) query.set('q', filter.q.trim())
  if (filter.enChapter) query.set('enChapter', String(filter.enChapter))
  if (filter.type) query.set('type', filter.type)
  if (filter.difficulty) query.set('difficulty', filter.difficulty)
  if (filter.maxSuccess != null) query.set('maxSuccess', String(filter.maxSuccess))
  if (filter.unused) query.set('unused', 'true')
  if (filter.page) query.set('page', String(filter.page))
  const qs = query.toString()
  const response = await apiFetch(`/admin/question-bank${qs ? `?${qs}` : ''}`)
  return response.json()
}

/** Copies of the picked questions at the end of the test (with options, hints and pictures). */
export async function importBankItems(quizId: number, itemIds: number[]): Promise<{ added: number }> {
  const response = await postJson(`/admin/quizzes/${quizId}/items/import`, { itemIds })
  return response.json()
}

/** The teacher's say on a question's difficulty; null = back to what the answers say. */
export async function setItemDifficulty(itemId: number, difficulty: Exclude<BankDifficulty, 'NEW'> | null): Promise<void> {
  await putJson(`/admin/quiz-items/${itemId}/difficulty`, { difficulty })
}

// --- 7.3 Tipărire test pentru hârtie ---

export interface PrintCreated {
  printId: number
  token: string
  variants: number
  letters: string[]
}

export interface PrintRosterRow {
  studentId: number
  name: string
  attemptId: number | null
  letter: string | null
  status: QuizAttemptStatus | null
  pages: number
}

export interface PaperPrintInfo {
  printId: number
  quizId: number
  quizTitle: string
  classId: number | null
  className: string | null
  variants: number
  letters: string[]
  token: string
  createdAt: string
  students: PrintRosterRow[]
}

export interface PrintVariantItem {
  id: number
  number: number
  type: QuizItemType
  section: string | null
  statement: string
  points: number
  image: string | null
  options: { letter: string; text: string; correct: boolean }[]
  parts: { label: string; statement: string; points: number; solution: string | null }[]
  correctLetter: string | null
  answer: string | null
  solution: string | null
}

export interface PrintVariant {
  printId: number
  quizId: number
  quizTitle: string
  className: string | null
  letter: string
  variants: number
  token: string
  maxScore: number
  items: PrintVariantItem[]
}

export interface PaperAttempt {
  attemptId: number
  quizId: number
  quizTitle: string
  letter: string
  status: QuizAttemptStatus
  uploadUntil: string | null
  photoItemId: number | null
  photoIds: number[]
  choices: { itemId: number; number: number; statement: string; options: { id: number; letter: string; text: string }[]; selectedOptionId: number | null }[]
  studentName: string
}

export async function createPaperPrint(quizId: number, classId: number, variants: number): Promise<PrintCreated> {
  const response = await postJson(`/admin/quizzes/${quizId}/prints`, { classId, variants })
  return response.json()
}

export async function getPaperPrint(printId: number): Promise<PaperPrintInfo> {
  const response = await apiFetch(`/admin/prints/${printId}`)
  return response.json()
}

export async function getPrintVariant(printId: number, letter: string): Promise<PrintVariant> {
  const response = await apiFetch(`/admin/prints/${printId}/variant/${encodeURIComponent(letter)}`)
  return response.json()
}

/** The QR code: opens (or reopens) the signed-in student's attempt for this sheet. */
export async function openPaperAttempt(token: string, letter: string): Promise<PaperAttempt> {
  const response = await apiFetch(`/paper/${encodeURIComponent(token)}/${encodeURIComponent(letter)}`)
  return response.json()
}

/** The teacher scans one student's sheet in: their paper attempt, opened for them. */
export async function scanPaperFor(printId: number, studentId: number, letter: string): Promise<PaperAttempt> {
  const response = await postJson(`/admin/prints/${printId}/scan`, { studentId, letter })
  return response.json()
}

export async function uploadPaperPageAsTeacher(attemptId: number, file: File): Promise<AnswerPhotos> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiFetch(`/admin/prints/attempts/${attemptId}/photo`, { method: 'POST', body: formData })
  return response.json()
}

export async function choosePaperOptionAsTeacher(attemptId: number, itemId: number, optionId: number): Promise<void> {
  await putJson(`/admin/prints/attempts/${attemptId}/responses/${itemId}`, { optionId })
}

export async function submitPaperAsTeacher(attemptId: number): Promise<void> {
  await apiFetch(`/admin/prints/attempts/${attemptId}/submit`, { method: 'POST' })
}

// ---------- The teacher's test list and editor actions ----------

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
