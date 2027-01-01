/**
 * A native dropdown, the same everywhere: 44 px tall with 16 px text on a phone (iPhone zooms the page in on anything
 * smaller), compact from 640 px up.
 */
export const selectClass =
  'h-9 rounded-lg border border-border bg-background px-2 text-sm outline-none max-sm:h-11 max-sm:text-base focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50'

/**
 * One answer of a grilă, wherever a student reads it: at least 44 px tall, with 16 px text on a phone. Pair it with
 * MathContent's `large`, so the digits of a fraction are full size too.
 */
export const optionRowClass =
  'group/option relative flex min-h-14 items-center gap-3 rounded-xl border p-2.5 text-[0.9375rem] transition-[background-color,border-color,box-shadow] duration-150 max-sm:text-base'

/** Where an answer row stands: the right one, a wrong pick, the student's pick so far, or untouched. */
export type OptionState = 'right' | 'wrong' | 'picked' | 'idle'

/**
 * The colours of an answer row for its state - one set for the test, the practice and the review. The right answer
 * settles with a small pop, a wrong pick gives one short shake (both only without reduced motion, see index.css).
 * `interactive` = it can still be clicked: only then does an untouched row answer the mouse.
 */
export function optionStateClass(state: OptionState, interactive = true): string {
  switch (state) {
    case 'right':
      return 'answer-right border-success bg-success/10'
    case 'wrong':
      return 'answer-wrong border-destructive bg-destructive/10'
    case 'picked':
      return 'border-primary bg-accent ring-1 ring-primary/25'
    default:
      return interactive ? 'border-border hover:border-primary/40 hover:bg-muted/60' : 'border-border'
  }
}

/** The radio of such a row, drawn as the square its letter sits in (OptionLetter); filled with ink once picked. */
export const optionRadioClass =
  'size-9 shrink-0 cursor-pointer appearance-none rounded-lg border border-input bg-background outline-none checked:border-primary checked:bg-primary focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default'

/** Where a student reads a question or a lesson: 15 px with airy lines (16 px on a phone), not the 14 px of a form. */
export const readingTextClass = 'text-[0.9375rem] leading-7 max-sm:text-base max-sm:leading-relaxed'
