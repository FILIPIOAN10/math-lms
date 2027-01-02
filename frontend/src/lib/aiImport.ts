import type { PhotoBox } from '@/components/PhotoCrop'
import type { EnChapterSummary, ExtractedItem, FigureInput, ItemInput, QuestionBarem, QuestionBaremRequest, QuizItemType } from '@/lib/api'

/** Points a question gets when none are printed next to it (EN: a grilă is 5 p, a full solution usually 10 p). */
export const DEFAULT_POINTS: Record<QuizItemType, number> = { SINGLE_CHOICE: 5, OPEN: 10, NUMERIC: 5 }

/** A question in the review: what the AI read, as the teacher edits it. */
export interface DraftItem {
  key: number
  include: boolean
  page: number
  section: string
  type: QuizItemType
  statement: string
  options: string[]
  /** Index into `options` of the right answer; null until the teacher marks it (the AI never does). */
  correct: number | null
  points: number
  /** The barem; optional. */
  solution: string
  /** Has a drawing: the question waits for its picture in the editor. */
  imageRequired: boolean
  warnings: string[]
  /** An open problem's requirements a), b)... (EN Subiectul III); the question's points are then their sum. */
  parts: DraftPart[]
  /** The EN chapter's code ("A1"), proposed by the AI and changeable; '' = automatic (by its place on the paper). */
  enChapter: string
  /** Why the AI proposed it; null when it did not. */
  enChapterReason: string | null
  /** The drawing cut out of a page photo, to become the question's picture; null = none (added by hand, if at all). */
  figure: DraftFigure | null
}

/** A drawing's place: page `page` (1-based), `box` = [ymin, xmin, ymax, xmax] on a 0-1000 scale (as the AI gives it). */
export interface DraftFigure {
  page: number
  box: number[]
}

export interface DraftPart {
  statement: string
  points: number
  /** This requirement's barem; '' = none (typed, or read from the barem photo). */
  solution: string
  /** '' = automatic */
  enChapter: string
  enChapterReason: string | null
}

/**
 * Where each kept question will sit in the test, as the teacher finds it on the paper: "SUBIECTUL II · Exercițiul 3",
 * counted again from 1 under each subject (by the section's first line) the way the test numbers them; a question
 * left out has no place. Keyed by the draft's key.
 */
export function draftPlaces(drafts: DraftItem[]): Map<number, string> {
  const places = new Map<number, string>()
  let subject: string | null = null
  let number = 0
  for (const d of drafts) {
    if (!d.include) continue
    const title = d.section.split('\n')[0].trim()
    if (title !== subject) {
      subject = title
      number = 0
    }
    number++
    places.set(d.key, title ? `${title} · Exercițiul ${number}` : `Exercițiul ${number}`)
  }
  return places
}

/** A question's points: its own, or the sum of its requirements. */
export const draftPoints = (d: DraftItem) => (d.parts.length > 0 ? d.parts.reduce((s, p) => s + p.points, 0) : d.points)

export function toDrafts(items: ExtractedItem[]): DraftItem[] {
  return items.map((item, index) => ({
    key: index,
    include: true,
    page: item.page,
    section: item.section ?? '',
    type: item.type,
    statement: item.statement,
    options: item.type === 'SINGLE_CHOICE' ? [...item.options] : [],
    correct: null,
    points: item.points ?? DEFAULT_POINTS[item.type],
    solution: '',
    imageRequired: item.hasFigure,
    warnings: item.warnings,
    parts: item.type === 'OPEN'
      ? (item.parts ?? []).map((p) => ({
          statement: p.statement, points: p.points ?? 0, solution: '', enChapter: p.enChapter ?? '', enChapterReason: p.enChapterReason ?? null,
        }))
      : [],
    enChapter: item.enChapter ?? '',
    enChapterReason: item.enChapterReason ?? null,
    figure: item.figurePage && item.figureBox?.length === 4 ? { page: item.figurePage, box: [...item.figureBox] } : null,
  }))
}

/** How the server's note about a drawing it cut out begins (ExtractedItems.FIGURE_CROPPED). */
const CROP_NOTE = 'Am decupat desenul'

/** The notes still worth checking: the one about a cut-out drawing goes once there is no cut to look at. */
export function openWarnings(draft: DraftItem, pagesKept: boolean): string[] {
  return pagesKept && draft.figure ? draft.warnings : draft.warnings.filter((w) => !w.startsWith(CROP_NOTE))
}

/** [ymin, xmin, ymax, xmax] on 0-1000 -> the fractions of the photo the picture is drawn from. */
export function boxToPhoto(box: number[]): PhotoBox {
  const [ymin, xmin, ymax, xmax] = box
  return { x: xmin / 1000, y: ymin / 1000, w: (xmax - xmin) / 1000, h: (ymax - ymin) / 1000 }
}

const onPage = (value: number) => Math.min(1000, Math.max(0, Math.round(value * 1000)))

/** Fractions of the photo -> [ymin, xmin, ymax, xmax] on 0-1000, kept on the page. */
export function photoToBox(box: PhotoBox): number[] {
  return [onPage(box.y), onPage(box.x), onPage(box.y + box.h), onPage(box.x + box.w)]
}

/** Smaller than this (1.5 % of the photo, either way) is a slip of the finger, not a drawing. */
const MIN_FIGURE = 0.015

/** The rectangle between where a drag started and ended (either direction), as fractions; null for a mere click. */
export function boxFromDrag(start: { x: number; y: number }, end: { x: number; y: number }): PhotoBox | null {
  const clamp = (v: number) => Math.min(1, Math.max(0, v))
  const x = clamp(Math.min(start.x, end.x))
  const y = clamp(Math.min(start.y, end.y))
  const w = clamp(Math.max(start.x, end.x)) - x
  const h = clamp(Math.max(start.y, end.y)) - y
  return w < MIN_FIGURE || h < MIN_FIGURE ? null : { x, y, w, h }
}

/** A grip on the box's edge, by compass point: `n` moves the top side, `se` the bottom-right corner, and so on. */
export type BoxHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/**
 * The box with the sides of `handle` moved to `point`, the other sides staying where they were. A side stops just
 * before the opposite one (the box never flips or gets thinner than a drawing) and at the photo's edge.
 */
export function resizeBox(box: PhotoBox, handle: BoxHandle, point: { x: number; y: number }): PhotoBox {
  let left = box.x
  let top = box.y
  let right = box.x + box.w
  let bottom = box.y + box.h
  if (handle.includes('w')) left = Math.min(Math.max(0, point.x), right - MIN_FIGURE)
  if (handle.includes('e')) right = Math.max(Math.min(1, point.x), left + MIN_FIGURE)
  if (handle.includes('n')) top = Math.min(Math.max(0, point.y), bottom - MIN_FIGURE)
  if (handle.includes('s')) bottom = Math.max(Math.min(1, point.y), top + MIN_FIGURE)
  return { x: left, y: top, w: right - left, h: bottom - top }
}

/** The box shifted by (dx, dy), same size, stopped at the photo's edges. */
export function moveBox(box: PhotoBox, dx: number, dy: number): PhotoBox {
  return {
    ...box,
    x: Math.min(1 - box.w, Math.max(0, box.x + dx)),
    y: Math.min(1 - box.h, Math.max(0, box.y + dy)),
  }
}

/** The drawings to cut out, for the kept questions only, each numbered by its place among them (as toItemInputs). */
export function toFigureInputs(drafts: DraftItem[]): FigureInput[] {
  return drafts.filter((d) => d.include).flatMap((d, index) =>
    d.figure ? [{ index, page: d.figure.page, box: [...d.figure.box] }] : [])
}

/** What still stops the quiz from being made, one line per question ("Subiectul 2: marchează răspunsul corect."). */
export function draftProblems(drafts: DraftItem[]): string[] {
  const problems: string[] = []
  drafts.filter((d) => d.include).forEach((d, index) => {
    const label = `Întrebarea ${index + 1}`
    if (d.statement.trim() === '') {
      problems.push(`${label}: enunțul e gol.`)
    }
    if (!Number.isInteger(draftPoints(d)) || draftPoints(d) < 0 || draftPoints(d) > 100) {
      problems.push(`${label}: punctajul trebuie să fie între 0 și 100.`)
    }
    if (d.type === 'OPEN' && d.parts.some((p) => p.statement.trim() === '')) {
      problems.push(`${label}: o cerință nu are enunț.`)
    }
    if (d.type === 'SINGLE_CHOICE') {
      const filled = d.options.filter((o) => o.trim() !== '').length
      // No answer marked is fine: "Barem din poze" marks it once the test exists (and publishing waits for it).
      if (filled < 2) {
        problems.push(`${label}: o grilă are nevoie de cel puțin 2 variante.`)
      }
    }
  })
  return problems
}

/** The kept questions, as the quiz builder takes them (empty options dropped, the marked one correct). */
export function toItemInputs(drafts: DraftItem[], enChapters: EnChapterSummary[] = []): ItemInput[] {
  // A code the list no longer has (renamed meanwhile) falls back to automatic.
  const idOf = (code: string) => (code === '' ? null : enChapters.find((c) => c.code === code)?.id ?? null)
  return drafts.filter((d) => d.include).map((d, index) => {
    const options = d.type === 'SINGLE_CHOICE'
      ? d.options
          .map((text, i) => ({ text: text.trim(), correct: i === d.correct }))
          .filter((o) => o.text !== '')
          .map((o, position) => ({ position, text: o.text, correct: o.correct }))
      : null
    return {
      type: d.type,
      position: index,
      statement: d.statement.trim(),
      points: draftPoints(d),
      solution: d.solution.trim() === '' ? null : d.solution.trim(),
      options,
      hints: [],
      section: d.section.trim() === '' ? null : d.section.trim(),
      imageRequired: d.imageRequired,
      parts: d.type === 'OPEN' && d.parts.length > 0
        ? d.parts.map((p) => ({
          statement: p.statement.trim(), points: p.points, solution: p.solution.trim() === '' ? null : p.solution.trim(),
          enChapterId: idOf(p.enChapter),
        }))
        : null,
      enChapterId: idOf(d.enChapter),
    }
  })
}

/** An open question as the barem reader is told about it: its text, points and requirements, as the review has them. */
export function toBaremQuestion(d: DraftItem): QuestionBaremRequest {
  return {
    statement: d.statement.trim(),
    points: draftPoints(d),
    parts: d.parts.map((p) => ({ statement: p.statement.trim(), points: p.points })),
  }
}

/**
 * What the AI read from the barem photo, put on the question: each requirement gets its own barem (one the photo did
 * not have keeps what was there), and the question's barem (a question without requirements, or general remarks).
 */
export function withQuestionBarem(d: DraftItem, barem: QuestionBarem): Partial<DraftItem> {
  return {
    parts: d.parts.map((p, i) => ({ ...p, solution: barem.parts[i]?.barem ?? p.solution })),
    solution: barem.barem ?? d.solution,
  }
}

/**
 * The teacher's corrections on an import's review, kept in this browser until the test is made: a refresh, the back
 * button or a closed tab no longer loses them. Tied to the reading they were made on (`readAt`), so a new reading of
 * the same pages starts clean.
 */
export interface SavedReview {
  readAt: string | null
  title: string
  classId: number | null
  chapterId: number | null
  drafts: DraftItem[]
}

const reviewKey = (importId: number) => `mathlms.ai-review.${importId}`

export function loadReview(importId: number, readAt: string | null): SavedReview | null {
  try {
    const raw = localStorage.getItem(reviewKey(importId))
    if (raw === null) return null
    const saved = JSON.parse(raw) as SavedReview
    return saved.readAt === readAt && Array.isArray(saved.drafts) ? saved : null
  } catch {
    return null
  }
}

/** Never throws: a full or blocked storage only means the corrections are not kept. */
export function saveReview(importId: number, review: SavedReview) {
  try {
    localStorage.setItem(reviewKey(importId), JSON.stringify(review))
  } catch {
    // nothing to do: the review still works, it just is not kept
  }
}

export function forgetReview(importId: number) {
  try {
    localStorage.removeItem(reviewKey(importId))
  } catch {
    // as above
  }
}
