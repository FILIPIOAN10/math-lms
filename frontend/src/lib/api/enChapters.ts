import { apiFetch, del, postJson, putJson } from './client'

// --- EN chapter pages: the theory photos and worked examples a student opens after an EN question goes wrong ---

export type EnArea = 'ALGEBRA' | 'GEOMETRY'

/** Where a question sends a student who lost points on it; `ready` = its page has photos or worked examples. */
export interface EnChapterLink {
  id: number
  code: string
  title: string
  ready: boolean
  /** What a wrong answer sends the student to revise: "noțiunile despre …"; null = not written. */
  revisionTopic: string | null
}

/** A chapter in the list ("A1 Ordinea efectuării operațiilor"), with how much the teacher has put on its page. */
export interface EnChapterSummary {
  id: number
  code: string
  title: string
  area: EnArea
  position: number
  /** The chapter (or section) this is a section (or point) of; null = a chapter of its own. */
  parentId: number | null
  /** The page printed in the book where it starts; null = not known. */
  bookPage: number | null
  photoCount: number
  exampleCount: number
}

/** A section or a point under a chapter, with the page of the book it starts on. */
export interface EnSection {
  id: number
  code: string
  title: string
  parentId: number | null
  bookPage: number | null
  /** The written theory of this section (LaTeX between $...$); null = none yet. */
  notes: string | null
  /** The YouTube id of the section's clip; null/absent = none. */
  videoId?: string | null
}

/** A worked example; `image` is a version token for enExampleImageUrl(), or null when it has no figure. */
export interface EnExample {
  id: number
  statement: string
  solution: string
  image: string | null
}

export interface EnChapterPage {
  id: number
  code: string
  title: string
  area: EnArea
  /** Optional text above the photos (LaTeX allowed). */
  notes: string | null
  parentId: number | null
  /** The chapter whose photos hold this page: itself for a chapter, the chapter above for a section or a point. */
  rootId: number
  bookPage: number | null
  /** Everything under this page (sections, then their points), in book order. */
  sections: EnSection[]
  photos: { id: number }[]
  examples: EnExample[]
  revisionTopic: string | null
  /** The YouTube id of the chapter's clip; null/absent = none. */
  videoId?: string | null
}

export interface EnChapterInput {
  code: string
  title: string
  area: EnArea
  notes: string | null
  /** Omitted = keep it a chapter of its own. */
  parentId?: number | null
  bookPage?: number | null
  revisionTopic?: string | null
  /** The YouTube link of the clip; null/blank = none. */
  videoUrl?: string | null
}

export interface EnExampleInput {
  statement: string
  solution: string
}

export async function listEnChapters(): Promise<EnChapterSummary[]> {
  const response = await apiFetch('/en-chapters')
  return response.json()
}

export async function getEnChapter(id: number): Promise<EnChapterPage> {
  const response = await apiFetch(`/en-chapters/${id}`)
  return response.json()
}

/** A photo never changes (a replaced page is a new photo), so its id is enough for the browser cache. */
export function enChapterPhotoUrl(chapterId: number, photoId: number): string {
  return `/api/en-chapters/${chapterId}/photos/${photoId}`
}

/** One book page written out (V73): the photo it comes from and its text, "![…](desen:<id>)" for each approved drawing. */
export interface EnLessonPage {
  photoId: number
  position: number
  /** The page printed in the book (null when the transcript saw none): a "pagina N" link finds the page by it. */
  bookPage: number | null
  markdown: string
  /** V77: the transcription could not read part of it or warned about it; the teacher reads it before any student. */
  needsReview: boolean
  /** Why it needs review ("text necitit: [?]; avertisment: ..."); null when it does not. */
  reviewNote: string | null
}

/**
 * A chapter's book pages written out; a student gets them only once the teacher has shown them (published).
 * photoCount and needsReview are for the teacher (0 for a student): it can be shown only with every photo written out
 * and no page left to review. pendingDrawings (V126, for the teacher too) does not hold it back: until a drawing is
 * approved, the text says where its figure is in the book.
 */
export interface EnLesson {
  published: boolean
  photoCount: number
  needsReview: number
  pendingDrawings: number
  pages: EnLessonPage[]
}

export async function getEnChapterLesson(id: number): Promise<EnLesson> {
  const response = await apiFetch(`/en-chapters/${id}/lesson`)
  return response.json()
}

/** A drawing the app made of a figure; a redrawn figure gets a new id. */
export function enChapterDrawingUrl(chapterId: number, drawingId: number): string {
  return `/api/en-chapters/${chapterId}/drawings/${drawingId}`
}

/** PENDING: nobody decided yet and the automatic check did not accept it; students see only an APPROVED one. */
export type LessonDrawingStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

/** A drawing of a written-out page, for the teacher who decides whether students see it (V126). */
export interface LessonDrawing {
  id: number
  photoId: number
  /** The place of its page in the chapter (1 = the first photo). */
  page: number
  /** The page printed in the book; null when the transcript saw none. */
  bookPage: number | null
  /** Which figure of that page. */
  number: number
  description: string
  status: LessonDrawingStatus
  /** The last time a person decided; null when only the check has. On a PENDING one: about a picture changed since. */
  decidedAt: string | null
  decidedBy: string | null
}

export interface ChapterDrawings {
  chapterId: number
  code: string
  title: string
  drawings: LessonDrawing[]
}

/** Every lesson drawing, decided or not, by chapter and in book order. For the teacher only. */
export async function listLessonDrawings(): Promise<ChapterDrawings[]> {
  const response = await apiFetch('/admin/en-chapters/drawings')
  return response.json()
}

/** The teacher's word on a drawing: students see it in the lesson from now on, or are sent to the book page instead. */
export async function decideLessonDrawing(chapterId: number, drawingId: number, approved: boolean): Promise<LessonDrawing> {
  const response = await putJson(`/admin/en-chapters/${chapterId}/drawings/${drawingId}`, { approved })
  return response.json()
}

export async function showEnChapterLesson(id: number, published: boolean): Promise<void> {
  await putJson(`/admin/en-chapters/${id}/lesson`, { published })
}

/** One claim of a chapter's new lesson, with the colour its checks gave it (V78, tutor.verify_lesson). */
export interface WrittenLessonClaim {
  id: string
  where: string
  text: string
  colour: 'green' | 'yellow' | 'red'
  reasons: string[]
  sourceIds: string[]
}

export interface WrittenLessonSource {
  id: string
  kind: string
  label: string
  text: string
}

/**
 * A chapter's NEW lesson (V78), written from all its sources and checked claim by claim. A student gets only
 * `exists` and `markdown`, once it is approved and the chapter shown; the rest is the teacher's review.
 */
export interface WrittenLesson {
  exists: boolean
  markdown?: string | null
  status?: 'draft' | 'flagged' | 'approved' | null
  editedByTeacher?: boolean | null
  redCount?: number | null
  yellowCount?: number | null
  model?: string | null
  approvedAt?: string | null
  updatedAt?: string | null
  claims?: WrittenLessonClaim[] | null
  sources?: WrittenLessonSource[] | null
}

export async function getWrittenLesson(chapterId: number): Promise<WrittenLesson> {
  const response = await apiFetch(`/en-chapters/${chapterId}/written-lesson`)
  return response.json()
}

export async function editWrittenLesson(chapterId: number, markdown: string): Promise<void> {
  await putJson(`/admin/en-chapters/${chapterId}/written-lesson`, { markdown })
}

/** `updatedAt`: the version the teacher read; a lesson generated again or corrected since is refused (409). */
export async function approveWrittenLesson(chapterId: number, readYellow: boolean, updatedAt: string | null | undefined): Promise<void> {
  await postJson(`/admin/en-chapters/${chapterId}/written-lesson/approve`, { readYellow, updatedAt })
}

/**
 * The AI writing a chapter's lesson (V147): `status` null = never asked for; WAITING = the draft waits for the teacher;
 * FAILED = stopped, with `error`, and may go on from `step`.
 */
export interface LessonRun {
  enabled: boolean
  status: 'QUEUED' | 'RUNNING' | 'WAITING' | 'DONE' | 'FAILED' | null
  step: string | null
  error: string | null
}

export async function getLessonRun(chapterId: number): Promise<LessonRun> {
  const response = await apiFetch(`/admin/en-chapters/${chapterId}/lesson-run`)
  return response.json()
}

/** Writes the lesson from the start. A paid run of the strongest model. */
export async function startLessonRun(chapterId: number): Promise<void> {
  await postJson(`/admin/en-chapters/${chapterId}/lesson-run`, {})
}

export async function askLessonChanges(chapterId: number, remarks: string): Promise<void> {
  await postJson(`/admin/en-chapters/${chapterId}/lesson-run/changes`, { remarks })
}

/** A stopped run, from the step that did not finish: what is done is not paid for again. */
export async function continueLessonRun(chapterId: number): Promise<void> {
  await postJson(`/admin/en-chapters/${chapterId}/lesson-run/continue`, {})
}

/** The teacher has read a flagged page against the book (V77). */
export async function markEnLessonPageReviewed(chapterId: number, photoId: number): Promise<void> {
  await postJson(`/admin/en-chapters/${chapterId}/lesson/pages/${photoId}/reviewed`, {})
}

export function enExampleImageUrl(chapterId: number, exampleId: number, version: string): string {
  return `/api/en-chapters/${chapterId}/examples/${exampleId}/image?v=${encodeURIComponent(version)}`
}

export async function createEnChapter(input: EnChapterInput): Promise<EnChapterSummary> {
  const response = await postJson('/admin/en-chapters', input)
  return response.json()
}

export async function updateEnChapter(id: number, input: EnChapterInput): Promise<EnChapterSummary> {
  const response = await putJson(`/admin/en-chapters/${id}`, input)
  return response.json()
}

export async function deleteEnChapter(id: number): Promise<void> {
  await del(`/admin/en-chapters/${id}`)
}

export async function moveEnChapter(id: number, direction: 'UP' | 'DOWN'): Promise<void> {
  await apiFetch(`/admin/en-chapters/${id}/move?direction=${direction}`, { method: 'POST' })
}

export async function uploadEnChapterPhoto(chapterId: number, file: File): Promise<{ id: number }> {
  const formData = new FormData()
  formData.append('file', file)
  const response = await apiFetch(`/admin/en-chapters/${chapterId}/photos`, { method: 'POST', body: formData })
  return response.json()
}

export async function removeEnChapterPhoto(chapterId: number, photoId: number): Promise<void> {
  await del(`/admin/en-chapters/${chapterId}/photos/${photoId}`)
}

export async function addEnExample(chapterId: number, input: EnExampleInput): Promise<EnExample> {
  const response = await postJson(`/admin/en-chapters/${chapterId}/examples`, input)
  return response.json()
}

export async function updateEnExample(chapterId: number, exampleId: number, input: EnExampleInput): Promise<EnExample> {
  const response = await putJson(`/admin/en-chapters/${chapterId}/examples/${exampleId}`, input)
  return response.json()
}

export async function deleteEnExample(chapterId: number, exampleId: number): Promise<void> {
  await del(`/admin/en-chapters/${chapterId}/examples/${exampleId}`)
}

export async function uploadEnExampleImage(chapterId: number, exampleId: number, file: File): Promise<void> {
  const formData = new FormData()
  formData.append('file', file)
  await apiFetch(`/admin/en-chapters/${chapterId}/examples/${exampleId}/image`, { method: 'PUT', body: formData })
}

export async function removeEnExampleImage(chapterId: number, exampleId: number): Promise<void> {
  await del(`/admin/en-chapters/${chapterId}/examples/${exampleId}/image`)
}

// --- EN chapter proposals for an existing test (stage 3) ---

export interface PartChapterSuggestion {
  partId: number
  chapterId: number | null
  code: string | null
  reason: string | null
}

/** The AI's proposal for one question (null code = none); nothing is changed until the teacher applies it. */
export interface ItemChapterSuggestion {
  itemId: number
  chapterId: number | null
  code: string | null
  reason: string | null
  parts: PartChapterSuggestion[]
}

export async function suggestEnChapters(quizId: number): Promise<ItemChapterSuggestion[]> {
  const response = await postJson(`/admin/quizzes/${quizId}/en-chapter-suggestions`, {})
  return ((await response.json()) as { items: ItemChapterSuggestion[] }).items
}

// --- The map of EN chapters (stage 4) ---

/** One EN chapter for one student; `percent` null = nothing scored there yet, `ready` = its page has content. */
export interface EnChapterMastery {
  chapterId: number
  code: string
  title: string
  area: EnArea
  earned: number
  possible: number
  percent: number | null
  questions: number
  ready: boolean
}

/** The class grid: students × the EN chapters the class has met (cells in the order of `chapters`). */
export interface EnClassMastery {
  chapters: { id: number; code: string; title: string; area: EnArea }[]
  students: { studentId: number; fullName: string; cells: { chapterId: number; percent: number | null; questions: number }[] }[]
}

export async function getMyEnMastery(): Promise<EnChapterMastery[]> {
  const response = await apiFetch('/quiz/en-mastery')
  return response.json()
}

export async function getChildEnMastery(childId: number): Promise<EnChapterMastery[]> {
  const response = await apiFetch(`/parent/children/${childId}/en-mastery`)
  return response.json()
}

export async function getStudentEnMastery(studentId: number): Promise<EnChapterMastery[]> {
  const response = await apiFetch(`/admin/students/${studentId}/en-mastery`)
  return response.json()
}

export async function getClassEnMastery(classId: number): Promise<EnClassMastery> {
  const response = await apiFetch(`/admin/classes/${classId}/en-mastery`)
  return response.json()
}

// --- „Ce notă iei la EN?" ---

/** The estimated EN grade; available false = too few answers yet (then the grades are null). */
export interface EnPrediction {
  available: boolean
  answers: number
  answersNeeded: number
  grade: number | null
  low: number | null
  high: number | null
  topGains: { chapterId: number; code: string; title: string; gradeGain: number }[]
}

export async function getMyEnPrediction(): Promise<EnPrediction> {
  const response = await apiFetch('/quiz/en-prediction')
  return response.json()
}

export async function getChildEnPrediction(childId: number): Promise<EnPrediction> {
  const response = await apiFetch('/parent/children/' + childId + '/en-prediction')
  return response.json()
}

export async function getStudentEnPrediction(studentId: number): Promise<EnPrediction> {
  const response = await apiFetch('/admin/students/' + studentId + '/en-prediction')
  return response.json()
}

// --- The automatic links: which EN chapter each place on the paper points at by default ---

/** "I.1" (SUBIECTUL I, question 1) or "III.5.b" (problem 5, requirement b) → a chapter. */
export interface EnChapterSlot {
  slot: string
  chapterId: number
  code?: string
}

export async function getEnChapterSlots(): Promise<EnChapterSlot[]> {
  const response = await apiFetch('/admin/en-chapter-slots')
  return response.json()
}

/** Replaces the whole list; a place left out has no automatic link any more. */
export async function saveEnChapterSlots(slots: EnChapterSlot[]): Promise<void> {
  await putJson('/admin/en-chapter-slots', { slots })
}

// --- „Ai înțeles?”: a few questions under a chapter's lesson, without points ---

export interface LessonCheckInput {
  question: string
  /** Two to four. */
  options: string[]
  /** From 0. */
  correctIndex: number
  /** Shown after the answer; null = none. */
  explanation: string | null
}

export interface LessonCheck extends LessonCheckInput {
  id: number
}

export async function getLessonChecks(chapterId: number): Promise<LessonCheck[]> {
  const response = await apiFetch(`/en-chapters/${chapterId}/checks`)
  return response.json()
}

/** The whole list, in place of what was there (at most 10). */
export async function saveLessonChecks(chapterId: number, checks: LessonCheckInput[]): Promise<LessonCheck[]> {
  const response = await putJson(`/admin/en-chapters/${chapterId}/checks`, { checks })
  return response.json()
}
