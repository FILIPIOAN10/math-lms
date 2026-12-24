import type { ChapterDrawings, LessonDrawing } from '@/lib/api'
import { formatDay } from '@/lib/format'
import { isTypingTarget } from '@/lib/gradingKeys'

/**
 * The teacher's pass over the lessons' drawings (pages/AdminLessonDrawingsPage): what is left, which drawing and which
 * chapter come next, the words about a drawing, and the page's keys.
 */

const waits = (d: LessonDrawing) => d.status === 'PENDING'

/** How many drawings of a chapter still wait for the teacher. */
export function leftIn(chapter: ChapterDrawings): number {
  return chapter.drawings.filter(waits).length
}

/**
 * What the teacher has decided and what waits for them. The drawings the automatic check accepted are in neither:
 * they were never theirs to do.
 */
export function reviewProgress(chapters: ChapterDrawings[]): { done: number; left: number; total: number } {
  const all = chapters.flatMap((c) => c.drawings)
  const left = all.filter(waits).length
  const done = all.filter((d) => !waits(d) && d.decidedAt !== null).length
  return { done, left, total: done + left }
}

/** The chapter asked for in the address, else the first with drawings left, else the first. */
export function chapterToOpen(chapters: ChapterDrawings[], wantedId: number | null): ChapterDrawings | null {
  return chapters.find((c) => c.chapterId === wantedId) ?? chapters.find((c) => leftIn(c) > 0) ?? chapters[0] ?? null
}

/** The next chapter with drawings left, round to the ones before; null when no other has any. */
export function nextChapterWithDrawings(chapters: ChapterDrawings[], currentId: number): ChapterDrawings | null {
  const at = chapters.findIndex((c) => c.chapterId === currentId)
  return [...chapters.slice(at + 1), ...chapters.slice(0, Math.max(0, at))].find((c) => leftIn(c) > 0) ?? null
}

/**
 * The drawing after `id` in the row being looked through (with `all`, whatever was decided about it), else the first
 * one passed over earlier; null at the end, with nothing left.
 */
export function nextAfterDecision(row: LessonDrawing[], id: number, all: boolean): number | null {
  const at = row.findIndex((d) => d.id === id)
  const next = row.slice(at + 1).find((d) => all || waits(d)) ?? row.find((d) => d.id !== id && waits(d))
  return next?.id ?? null
}

/** Where to look for the figure in the book: its page and, on that page, which figure it is. */
export function drawingPlace(d: LessonDrawing): string {
  return `${bookPageOf(d)}, figura ${d.number}`
}

/** "Pagina 144 din carte", or the photo's place in the chapter when no printed number was seen on it. */
export function bookPageOf(d: LessonDrawing): string {
  return d.bookPage !== null ? `Pagina ${d.bookPage} din carte` : `Poza ${d.page} a capitolului`
}

/** What was decided about a drawing, by whom and when; null while nobody has said anything about it. */
export function drawingState(
  d: LessonDrawing,
): { tone: 'success' | 'destructive' | 'warning'; label: string; detail: string } | null {
  const day = formatDay(d.decidedAt)
  if (waits(d)) {
    return d.decidedAt === null ? null
      : { tone: 'warning', label: 'S-a schimbat', detail: `după hotărârea din ${day}: mai uită-te o dată` }
  }
  const detail = d.decidedAt === null ? 'la verificarea automată' : d.decidedBy ? `de ${d.decidedBy}, ${day}` : day
  return d.status === 'APPROVED' ? { tone: 'success', label: 'Aprobat', detail } : { tone: 'destructive', label: 'Respins', detail }
}

export type ReviewKey = 'approve' | 'reject' | 'previous' | 'next'

const KEYS: Record<string, ReviewKey> = { b: 'approve', n: 'reject', arrowleft: 'previous', arrowright: 'next' }

/**
 * B = "E bun", N = "Nu", ← / → = the drawing before / after. Never while typing, with Ctrl/⌘/Alt, over an open dialog
 * (the enlarged picture has its own arrows), nor for a key held down: it would answer about drawings nobody looked at.
 */
export function reviewKey(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'repeat' | 'target'> & { defaultPrevented?: boolean },
  dialogOpen: boolean,
): ReviewKey | null {
  if (e.defaultPrevented || e.repeat || e.ctrlKey || e.metaKey || e.altKey || dialogOpen || isTypingTarget(e.target)) return null
  return KEYS[e.key.toLowerCase()] ?? null
}
