import type { Stroke } from '@/lib/ink'
import type { EnChapterLink } from './enChapters'
import type { AttemptMode, GradedPart, QuizItemType } from './quizzes'
import type { ChapterLink, Confidence } from './review'
import type { TutorLessonLink } from './tutor'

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
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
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
  /** The YouTube id of the explanation on video; null/absent = none. */
  videoId?: string | null
  photoUploaded: boolean
  /** S2: the pages of the open answer, oldest first. */
  photoIds: number[]
  /** What the teacher wrote on them, by photo id; absent or empty until the final grade. */
  photoInk?: Record<string, Stroke[]>
  /** Practice only (0 in a graded test). */
  hintsUsed: number
  hintsAvailable: number
  /** The teacher's comment on this answer (graded open items), or null. */
  teacherComment: string | null
  /** The teacher also recorded a spoken comment on it (see ownVoiceNoteUrl); absent = no. */
  teacherAudio?: boolean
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
  /** What correcting it earned, beside the grade; null/absent = not tried. */
  correctedPoints?: number | null
  /** Wrong and not tried again yet: its right answer and barem wait for that. Absent = false. */
  correctionOpen?: boolean
  /** „Întrebarea asta e greșită” said by this student and not closed by the teacher yet. */
  flagged?: boolean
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
  /** S4: the quiz is published and open for practice, so "Exersează greșelile" can start one. */
  practiceAllowed: boolean
  /**
   * The result is not final yet (or a new attempt is open): the items say only right or wrong - no right option, numeric answer, barem nor note on a
   * wrong option - until the grade is in. Absent = false.
   */
  answerKeyHidden?: boolean
  /** „Am văzut”, only when a parent reads it; null = not pressed yet. */
  parentSeenAt?: string | null
  /** The score with what the corrections earned; null/absent = nothing earned. */
  correctedScore?: number | null
  /** The questions of this paper the student may correct now; absent = 0. */
  correctionsLeft?: number
}
