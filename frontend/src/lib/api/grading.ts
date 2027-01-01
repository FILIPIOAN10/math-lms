import { apiFetch, del, postJson, putJson } from './client'
import type { AiImportStatus, GradedPart, ItemInput, QuizItemDto, QuizItemType, QuizSummary } from './quizzes'
import type { QuizAttemptStatus } from './attempts'
import type { Stroke } from '@/lib/ink'
import type { TutorLessonLink } from './tutor'
import type { QuizInput } from './analytics'

// --- Barem din poze + AI grade proposals (V44) ---

export interface AiGradingSettings {
  /** "Barem din poze" in the builder and the AI's proposals in grading are both on. */
  enabled: boolean
  baremMaxPages: number
  baremDailyPageLimit: number
  baremPagesUsedToday: number
}

/** One feature and model in this month's AI bill (output tokens include the thinking). */
export interface AiUsageRow {
  feature: 'IMPORT' | 'BAREM' | 'GRADING' | 'CHAPTERS' | 'MISTAKES' | string
  model: string
  calls: number
  inputTokens: number
  outputTokens: number
}

/** Every billed AI call since the 1st of this month (Romanian time), admin only. */
export async function getAiUsage(): Promise<{ from: string; rows: AiUsageRow[] }> {
  const response = await apiFetch('/admin/ai-usage')
  return response.json()
}

/** Whether hand-ins of this test ask the AI for grade proposals by themselves; `queued` only after turning it on. */
export interface AutoProposals {
  auto: boolean
  queued: number
}

export async function getAutoProposals(quizId: number): Promise<AutoProposals> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/ai-proposals`)
  return response.json()
}

/** Turning them on also asks for the papers of this test already waiting for a grade. */
export async function setAutoProposals(quizId: number, auto: boolean): Promise<AutoProposals> {
  const response = await putJson(`/admin/quizzes/${quizId}/ai-proposals`, { auto })
  return response.json()
}

/** A test's shuffle switches: questions (within each section) and the options of each grilă, per student. */
export interface ShuffleSettings {
  items: boolean
  options: boolean
}

export async function getShuffle(quizId: number): Promise<ShuffleSettings> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/shuffle`)
  return response.json()
}

/** Decides the attempts started from now on; one already open keeps its order. */
export async function setShuffle(quizId: number, settings: ShuffleSettings): Promise<ShuffleSettings> {
  const response = await putJson(`/admin/quizzes/${quizId}/shuffle`, settings)
  return response.json()
}

/** 3.4: whether a test counts how often a student leaves it while it runs (meant for the EN mocks). */
export async function getFocusTracking(quizId: number): Promise<boolean> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/focus-tracking`)
  return ((await response.json()) as { enabled: boolean }).enabled
}

export async function setFocusTracking(quizId: number, enabled: boolean): Promise<boolean> {
  const response = await putJson(`/admin/quizzes/${quizId}/focus-tracking`, { enabled })
  return ((await response.json()) as { enabled: boolean }).enabled
}

export async function getAiGradingSettings(): Promise<AiGradingSettings> {
  const response = await apiFetch('/admin/ai-grading/settings')
  return response.json()
}

export interface BaremPartProposal {
  partId: number
  label: string
  points: number
  statement: string
  currentBarem: string | null
  proposedBarem: string | null
}

/** One question: what is saved now next to what the AI read from the barem. */
export interface BaremItemProposal {
  itemId: number
  /** "I.1", "III.2" - as on screen. */
  label: string
  type: QuizItemType
  statement: string
  points: number
  currentLetter: string | null
  proposedLetter: string | null
  proposedOptionId: number | null
  currentBarem: string | null
  proposedBarem: string | null
  parts: BaremPartProposal[]
  warnings: string[]
}

export interface BaremProposal {
  items: BaremItemProposal[]
  /** Numbers the barem has and the test does not. */
  unmatched: string[]
  /** Students took the test: a grilă's right answer can no longer change. */
  taken: boolean
}

export interface BaremRead {
  id: number
  status: AiImportStatus
  error: string | null
  proposal: BaremProposal | null
}

/** Sends 1–5 photos of the test's official barem; answers at once (QUEUED), poll getBaremRead until DONE or FAILED. */
export async function createBaremRead(quizId: number, photos: File[]): Promise<BaremRead> {
  const formData = new FormData()
  photos.forEach((photo) => formData.append('files', photo))
  const response = await apiFetch(`/admin/quizzes/${quizId}/barem-reads`, { method: 'POST', body: formData })
  return response.json()
}

export async function getBaremRead(quizId: number, id: number): Promise<BaremRead> {
  const response = await apiFetch(`/admin/quizzes/${quizId}/barem-reads/${id}`)
  return response.json()
}

/** One open question of an AI import still in review, as the barem reader is told about it (requirements in order). */
export interface QuestionBaremRequest {
  statement: string
  points: number
  parts: { statement: string; points: number }[]
}

/** What the AI read for that question: `barem` without requirements (or general remarks), else one per requirement. */
export interface QuestionBarem {
  barem: string | null
  /** In the question's order, lettered a), b)...; `barem` null where the photo had none. */
  parts: { label: string; barem: string | null }[]
  warnings: string[]
}

export interface QuestionBaremRead {
  id: number
  status: AiImportStatus
  error: string | null
  barem: QuestionBarem | null
}

/**
 * The barem of ONE open question while the test does not exist yet (the review of "Test din poze"): the photo framed
 * on that problem, and the question. Answers at once (QUEUED); poll getQuestionBaremRead until DONE or FAILED.
 */
export async function createQuestionBaremRead(photo: File, question: QuestionBaremRequest): Promise<QuestionBaremRead> {
  const formData = new FormData()
  formData.append('files', photo)
  formData.append('question', new Blob([JSON.stringify(question)], { type: 'application/json' }))
  const response = await apiFetch('/admin/barem-reads', { method: 'POST', body: formData })
  return response.json()
}

export async function getQuestionBaremRead(id: number): Promise<QuestionBaremRead> {
  const response = await apiFetch(`/admin/barem-reads/${id}`)
  return response.json()
}

/** What the teacher kept of one question: the right option, the barem, a requirement's barem. Absent = unchanged. */
export interface BaremEntry {
  itemId: number
  correctOptionId?: number
  barem?: string
  parts?: { partId: number; barem: string }[]
}

export async function applyBarem(quizId: number, items: BaremEntry[]): Promise<void> {
  await putJson(`/admin/quizzes/${quizId}/barem`, { items })
}

export interface QuizFromImportInput {
  title: string
  schoolClassId: number | null
  chapterId: number | null
  /** The kept questions in order (positions are assigned by the server). */
  items: ItemInput[]
  /** Drawings to cut out of the page photos, each for items[index]. */
  figures?: FigureInput[]
}

/** The picture of a question: `box` ([ymin, xmin, ymax, xmax], 0-1000) of page `page` (1-based). */
export interface FigureInput {
  index: number
  page: number
  box: number[]
}

/** The reviewed questions become a DRAFT quiz; returns its id. */
export async function createQuizFromAiImport(id: number, input: QuizFromImportInput): Promise<number> {
  const response = await postJson(`/admin/ai-imports/${id}/quiz`, input)
  return (await response.json()).quizId
}

export async function createQuiz(input: QuizInput): Promise<QuizSummary> {
  const response = await postJson('/admin/quizzes', input)
  return response.json()
}

export async function updateQuiz(id: number, input: QuizInput): Promise<QuizSummary> {
  const response = await putJson(`/admin/quizzes/${id}`, input)
  return response.json()
}

/** {@code withResults}: also the attempts students handed in, with their grades (asked a second time first). */
export async function deleteQuiz(id: number, withResults = false): Promise<void> {
  await del(`/admin/quizzes/${id}${withResults ? '?withResults=true' : ''}`)
}

/** A DRAFT copy with the same settings and items (attempts and homework are not copied). */
export async function copyQuiz(id: number): Promise<QuizSummary> {
  const response = await postJson(`/admin/quizzes/${id}/copy`, {})
  return response.json()
}

/** 4.1: a template in "Din șablon" - the teacher's own (`id`) or a built-in one (`key`, settings only). */
export interface QuizTemplate {
  id: number | null
  key: string | null
  title: string
  description: string | null
  questions: number
  timeLimitMinutes: number | null
  builtIn: boolean
}

export async function listQuizTemplates(): Promise<QuizTemplate[]> {
  const response = await apiFetch('/admin/quizzes/templates')
  return response.json()
}

/** "Salvează ca șablon": a copy kept as a template; the test itself is untouched. */
export async function saveQuizAsTemplate(id: number): Promise<QuizSummary> {
  const response = await postJson(`/admin/quizzes/${id}/template`, {})
  return response.json()
}

/** The server copies at most 20 whole tests in one answer; the page asks for fewer, so it can say how far it got. */
export const TEMPLATES_AT_ONCE = 10

/** The same for several; `saved` = the ids of the new templates. */
export async function saveQuizzesAsTemplates(ids: number[]): Promise<{ saved: number[]; refused: RefusedQuiz[] }> {
  const response = await postJson('/admin/quizzes/templates', { ids })
  return response.json()
}

/** A draft test from a template: the teacher's own keeps its questions and class; a built-in one needs the class. */
export async function createQuizFromTemplate(
  template: QuizTemplate,
  input: { title?: string; schoolClassId?: number | null },
): Promise<QuizSummary> {
  const path = template.builtIn ? `/admin/quizzes/from-preset/${template.key}` : `/admin/quizzes/from-template/${template.id}`
  const response = await postJson(path, input)
  return response.json()
}

export async function deleteQuizTemplate(id: number): Promise<void> {
  await del(`/admin/quizzes/templates/${id}`)
}

export async function setQuizPublished(id: number, published: boolean): Promise<QuizSummary> {
  const response = await postJson(`/admin/quizzes/${id}/${published ? 'publish' : 'unpublish'}`, {})
  return response.json()
}

/** A test left as it was, and why. */
export interface RefusedQuiz { id: number; title: string; reason: string }

export interface PublishSeveralResult {
  published: number
  notPublished: RefusedQuiz[]
}

/**
 * `attemptsIfUnlimited`: the limit given to the tests without one; null = they stay without. `classIfNone`: the class
 * of the tests without one; null = every student.
 */
export async function publishQuizzes(ids: number[], attemptsIfUnlimited: number | null, classIfNone: number | null): Promise<PublishSeveralResult> {
  const response = await postJson('/admin/quizzes/publish', { ids, attemptsIfUnlimited, classIfNone })
  return response.json()
}

/** Where a question's picture is served from; the version token changes with every new picture (no stale cache). */
export function questionImageUrl(itemId: number, version: string): string {
  return `/api/quiz/items/${itemId}/image?v=${encodeURIComponent(version)}`
}

/** Puts a picture under the question's statement (PNG/JPG/WEBP; stored as a clean PNG or JPEG), replacing any earlier one. */
export async function uploadQuestionImage(itemId: number, file: File): Promise<void> {
  const formData = new FormData()
  formData.append('file', file)
  // No Content-Type header: the browser sets multipart/form-data with the boundary itself.
  await apiFetch(`/admin/quiz-items/${itemId}/image`, { method: 'PUT', body: formData })
}

/** The part of the imported page kept around a question's figure, for cutting it again (teachers of the test only). */
export function figureSourceUrl(itemId: number, version: string): string {
  return `/api/admin/quiz-items/${itemId}/figure-source?v=${encodeURIComponent(version)}`
}

/** Cuts the figure again at `box` ([ymin, xmin, ymax, xmax], 0-1000 of the kept part); the picture is replaced. */
export async function recutQuestionFigure(itemId: number, box: number[]): Promise<void> {
  await putJson(`/admin/quiz-items/${itemId}/figure`, { box })
}

export async function removeQuestionImage(itemId: number): Promise<void> {
  await del(`/admin/quiz-items/${itemId}/image`)
}

export async function addQuizItem(quizId: number, input: ItemInput): Promise<QuizItemDto> {
  const response = await postJson(`/admin/quizzes/${quizId}/items`, input)
  return response.json()
}

export async function updateQuizItem(itemId: number, input: ItemInput): Promise<QuizItemDto> {
  const response = await putJson(`/admin/quiz-items/${itemId}`, input)
  return response.json()
}

export async function deleteQuizItem(itemId: number): Promise<void> {
  await del(`/admin/quiz-items/${itemId}`)
}

/** "Anulează" after deleting a question: back with its options, within 10 minutes (409 later or once the test is taken). */
export async function restoreQuizItem(itemId: number): Promise<void> {
  await postJson(`/admin/quiz-items/${itemId}/restore`, {})
}

// ---------- Teacher grading (Q10) ----------

export interface AdminAttemptSummary {
  attemptId: number
  quizId: number
  quizTitle: string
  studentId: number
  studentName: string
  status: QuizAttemptStatus
  submittedAt: string | null
  score: number | null
  maxScore: number
  /** The class the test is for; null = a test for every student. */
  schoolClassName: string | null
}

export interface AdminItemReview {
  itemId: number
  position: number
  type: QuizItemType
  statement: string
  points: number
  barem: string | null
  selectedOptionText: string | null
  correctOptionText: string | null
  /** "a", "b"... as on the paper test; null = no answer / not a grilă (absent in older fixtures). */
  selectedOptionLetter?: string | null
  correctOptionLetter?: string | null
  correct: boolean | null
  awardedPoints: number | null
  photoUploaded: boolean
  /** S2: the pages of the open answer, oldest first. */
  photoIds: number[]
  /** What the teacher wrote on them, by photo id (see lib/photoInk); absent = nothing. */
  photoInk?: Record<string, Stroke[]>
  teacherComment: string | null
  /** The heading it sits under (EN style: "SUBIECTUL I" + optional instruction lines); null/absent = none. */
  section?: string | null
  /** The picture under the statement: a version token for questionImageUrl(), or null/absent = none. */
  image?: string | null
  /** Requirements a), b)... graded one by one; empty/absent = one grade for the whole answer. */
  parts?: GradedPart[]
  /** The wrong option chosen, to explain from the paper; null/absent = right, no answer or not a grilă. */
  selectedOptionId?: number | null
  /** The teacher's explanation of that option (what the student sees); null/absent = not written yet. */
  mistake?: string | null
  mistakeLesson?: TutorLessonLink | null
  /** Students of this test waiting for „De ce am greșit?" on that option; absent = 0. */
  explanationRequests?: number
  /** The typical mistake of the catalogue that option is tagged with (V118); null/absent = none. */
  misconceptionId?: number | null
  /** The teacher's spoken comment is recorded (V139); absent = no. */
  teacherAudio?: boolean
}

export interface AdminAttemptDetail {
  attemptId: number
  quizTitle: string
  studentName: string
  status: QuizAttemptStatus
  submittedAt: string | null
  score: number | null
  maxScore: number
  items: AdminItemReview[]
  /** On the whole paper. */
  teacherComment: string | null
  /** This student's limit at the test, their extra attempts included; null = no limit. */
  attemptsAllowed: number | null
  /** The handed-in tests that count against it. */
  attemptsUsed: number
  /** 3.4: how often the student left the running test; null = the test does not count it. */
  focusLostCount?: number | null
  /** 7.3: "A".."D" for a paper sheet (its barem letters follow it); null = taken in the app. */
  paperVariant?: string | null
  /** The score with what the student's corrections earned; null/absent = nothing earned. */
  correctedScore?: number | null
}

/** "+1 încercare": one more graded attempt for the student of this paper; answers with their new limit. */
export async function grantExtraAttempt(attemptId: number): Promise<{ attemptsAllowed: number }> {
  const response = await postJson(`/admin/quiz/attempts/${attemptId}/extra-attempt`, {})
  return response.json()
}

/** Papers graded per page: GRADED only grows, so it comes newest first, a page at a time (F7). */
export const GRADED_PAGE = 50

/**
 * The grading list. SUBMITTED is the whole queue (oldest first); GRADED is one page, newest first — pass the last
 * attemptId shown as `before` for the next one.
 */
export async function listAttemptsForGrading(status: QuizAttemptStatus, before?: number): Promise<AdminAttemptSummary[]> {
  const query = new URLSearchParams({ status })
  if (before !== undefined) query.set('before', String(before))
  const response = await apiFetch(`/admin/quiz/attempts?${query}`)
  return response.json()
}

export async function getAttemptForGrading(attemptId: number): Promise<AdminAttemptDetail> {
  const response = await apiFetch(`/admin/quiz/attempts/${attemptId}`)
  return response.json()
}

/** Points for one open answer, with an optional comment for the student (blank = none). */
export async function gradeOpenItem(attemptId: number, itemId: number, points: number, comment: string | null = null): Promise<void> {
  await putJson(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/grade`, { points, comment })
}

/** What the teacher wrote on one photo of the answer: all its lines each time (none = wiped). */
export async function savePhotoInk(attemptId: number, itemId: number, photoId: number, lines: Stroke[]): Promise<void> {
  await putJson(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/photos/${photoId}/ink`, { lines })
}

/** The teacher's spoken comment on an answer, for the grading page. */
export function voiceNoteUrl(attemptId: number, itemId: number): string {
  return `/api/admin/quiz/attempts/${attemptId}/responses/${itemId}/audio`
}

/** Keeps a recording as the spoken comment on an answer, in place of the one before. */
export async function saveVoiceNote(attemptId: number, itemId: number, recording: Blob): Promise<void> {
  const formData = new FormData()
  formData.append('file', recording, 'comentariu')
  await apiFetch(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/audio`, { method: 'PUT', body: formData })
}

export async function deleteVoiceNote(attemptId: number, itemId: number): Promise<void> {
  await del(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/audio`)
}

/** A problem with requirements a), b)...: points per requirement (null = not yet), one comment for the whole answer. */
export type AiProposalStatus = 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED'
export type AiConfidence = 'HIGH' | 'MEDIUM' | 'LOW'

/**
 * The AI's proposed points for one open answer (Subiectul III) - only a proposal: nothing is graded until the teacher
 * saves points. While QUEUED/RUNNING only the status; DONE has the points, in total and per requirement; FAILED says why.
 */
export interface AiProposal {
  itemId: number
  status: AiProposalStatus
  points: number | null
  parts: { partId: number; label: string; points: number; reason: string | null }[]
  reason: string | null
  confidence: AiConfidence | null
  error: string | null
}

export async function getAiProposals(attemptId: number): Promise<AiProposal[]> {
  const response = await apiFetch(`/admin/quiz/attempts/${attemptId}/ai-proposals`)
  return response.json()
}

/** Asks the AI (again) for one answer: a paper from before the feature, a barem added later, a failed proposal. */
export async function requestAiProposal(attemptId: number, itemId: number): Promise<AiProposal> {
  const response = await postJson(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/ai-proposal`, {})
  return response.json()
}

export async function gradeOpenItemParts(
  attemptId: number,
  itemId: number,
  parts: { partId: number; points: number | null }[],
  comment: string | null = null,
): Promise<void> {
  await putJson(`/admin/quiz/attempts/${attemptId}/responses/${itemId}/grade`, { comment, parts })
}

// ---------- Saved grading comments ("comentarii frecvente") ----------

/** One of the teacher's reusable grading comments; the list comes most used first. */
export interface CommentSnippet {
  id: number
  text: string
  useCount: number
}

export async function listCommentSnippets(): Promise<CommentSnippet[]> {
  const response = await apiFetch('/admin/comment-snippets')
  return response.json()
}

/** Saves a comment for reuse; one the teacher already has (whatever the case) comes back as it is. */
export async function createCommentSnippet(text: string): Promise<CommentSnippet> {
  const response = await postJson('/admin/comment-snippets', { text })
  return response.json()
}

export async function deleteCommentSnippet(id: number): Promise<void> {
  await del(`/admin/comment-snippets/${id}`)
}

/** Counts one more use (moves it up the list). */
export async function markCommentSnippetUsed(id: number): Promise<void> {
  await postJson(`/admin/comment-snippets/${id}/use`, {})
}

/** The teacher's comment on the whole paper, while grading or after; blank removes it. */
export async function commentOnAttempt(attemptId: number, comment: string): Promise<void> {
  await putJson(`/admin/quiz/attempts/${attemptId}/comment`, { comment })
}

export async function finalizeGrading(attemptId: number): Promise<void> {
  await postJson(`/admin/quiz/attempts/${attemptId}/mark-graded`, {})
}

/** Takes a final grade back so it can be corrected; the journal keeps it. */
export async function reopenGrading(attemptId: number): Promise<void> {
  await postJson(`/admin/quiz/attempts/${attemptId}/reopen`, {})
}

/**
 * „Test asemănător”: a replacement for a lost question - a question of another of the teacher's tests (`origin` = its
 * title) or an approved exercise of the collection (`origin` = its key, "T8-19"); `image` = its picture's key or null.
 */
export interface FollowUpCandidate {
  kind: 'QUESTION' | 'RECAP'
  id: number
  type: QuizItemType
  statement: string
  points: number
  origin: string
  image: string | null
  options: string[]
  parts: string[]
}

/** A question the student lost points on, its replacements best first, the one picked by default (null = none left). */
export interface FollowUpQuestion {
  itemId: number
  number: string
  type: QuizItemType
  statement: string
  points: number
  awardedPoints: number
  enChapter: { id: number; code: string; title: string } | null
  candidates: FollowUpCandidate[]
  suggestedIndex: number | null
}

export interface FollowUpProposal {
  attemptId: number
  quizTitle: string
  studentName: string
  suggestedTitle: string
  questions: FollowUpQuestion[]
}

/** What could replace each question the student lost points on (graded papers only). No AI: a search of the bank. */
export async function getFollowUpProposal(attemptId: number): Promise<FollowUpProposal> {
  const response = await apiFetch(`/admin/quiz/attempts/${attemptId}/follow-up`)
  return response.json()
}

/** The picked replacements as a published test, given as homework to this paper's student only. */
export async function createFollowUpTest(attemptId: number, input: {
  title: string
  /** ISO instant. */
  dueAt: string
  picks: { itemId: number; kind: FollowUpCandidate['kind']; id: number }[]
}): Promise<{ quizId: number; assignmentId: number; questionCount: number }> {
  const response = await postJson(`/admin/quiz/attempts/${attemptId}/follow-up`, input)
  return response.json()
}

/** A question of the old paper and the one that stood in for it; `newAwarded` null = not graded yet. */
export interface FollowUpPair {
  oldNumber: string
  oldStatement: string
  oldAwarded: number
  oldPoints: number
  newNumber: string
  newAwarded: number | null
  newPoints: number
}

/**
 * Did it stick: for a paper of a „Test asemănător”, the paper it was made from question by question (`followsUp`,
 * null otherwise); for any paper, the tests made from it (`attemptId` null = not written yet).
 */
export interface FollowUpComparison {
  followsUp: { attemptId: number; quizTitle: string; pairs: FollowUpPair[]; understood: number; total: number } | null
  followUps: {
    quizId: number; quizTitle: string; attemptId: number | null; status: QuizAttemptStatus | null
    understood: number; total: number
  }[]
}

export async function getFollowUpComparison(attemptId: number): Promise<FollowUpComparison> {
  const response = await apiFetch(`/admin/quiz/attempts/${attemptId}/follow-up/comparison`)
  return response.json()
}

/** A plain GET the browser makes itself for an <img>; the auth cookie rides along via the /api proxy. */
export function attemptPhotoUrl(attemptId: number, itemId: number, photoId: number): string {
  return `/api/admin/quiz/attempts/${attemptId}/responses/${itemId}/photos/${photoId}`
}
