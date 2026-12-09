/**
 * The grading page's own keys, on top of the points picker's digits and arrows: N / P go to the next / previous paper
 * in the list (nothing is finalised - the grades already given are saved as they are typed), C jumps to the paper's
 * comment, ? shows the list of keys. A digit pressed anywhere on the page gives those points to the active question
 * (the one being graded, else the first still without points) and moves on; J / K move between the questions; Enter
 * finalises and opens the next paper. Never while typing, never with Ctrl/⌘/Alt (the browser's own shortcuts), never
 * while a dialog is open, never for a key something on the page already handled (the picker's own digits).
 */
export type GradingKey =
  | 'next' | 'prev' | 'comment' | 'help' | 'itemNext' | 'itemPrev' | 'finish'
  | { kind: 'points'; value: number }

const KEYS: Record<string, GradingKey> = {
  n: 'next', p: 'prev', c: 'comment', '?': 'help', j: 'itemNext', k: 'itemPrev',
}

/** Whether the key goes into something being typed in (a comment, a points field, a search box). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  if (target instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range'].includes(target.type)
  }
  return false
}

/** Whether Enter on it already does something of its own (a button, a link, a menu item). */
function pressable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('button, a[href], [role="button"], [role="menuitem"], [role="radio"]') !== null
}

export function gradingKey(
  e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'target'> & { defaultPrevented?: boolean; repeat?: boolean },
  dialogOpen: boolean,
): GradingKey | null {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || dialogOpen || isTypingTarget(e.target)) return null
  if (/^[0-9]$/.test(e.key)) return { kind: 'points', value: Number(e.key) }
  // Held down, Enter repeats: each repeat would finalise the next paper before anyone looked at it.
  if (e.key === 'Enter') return pressable(e.target) || e.repeat ? null : 'finish'
  return KEYS[e.key.toLowerCase()] ?? null
}

/** The points rows on the page, top to bottom (components/grading/PointsPicker marks each with data-points-picker). */
function pickers(root: ParentNode): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('[data-points-picker]')]
}

function hasPoints(picker: HTMLElement): boolean {
  if (picker instanceof HTMLInputElement) return picker.value.trim() !== ''
  return picker.querySelector('[aria-checked="true"]') !== null
}

/**
 * The question a digit goes to: the one holding the focus, else the first without points yet, else none (all graded:
 * a digit then changes nothing by surprise).
 */
export function activePicker(root: ParentNode, focused: Element | null): HTMLElement | null {
  const all = pickers(root)
  return all.find((p) => focused !== null && p.contains(focused)) ?? all.find((p) => !hasPoints(p)) ?? null
}

/** The most points a row gives: its last button, or the number box's max. */
export function pickerMax(picker: HTMLElement): number {
  if (picker instanceof HTMLInputElement) return Number(picker.max)
  return picker.querySelectorAll('[role="radio"]').length - 1
}

/**
 * A digit for `picker`: presses its button (which saves, as a tap does) and puts the focus on the next row. A number
 * box (questions over 10 p) only gets the focus, the teacher types there. 'too-high' when the question is worth less.
 */
export function givePoints(root: ParentNode, picker: HTMLElement, value: number): 'given' | 'too-high' | 'focused' {
  if (picker instanceof HTMLInputElement) {
    picker.focus()
    return 'focused'
  }
  if (value > pickerMax(picker)) return 'too-high'
  const button = [...picker.querySelectorAll<HTMLElement>('[role="radio"]')][value]
  button?.click()
  const all = pickers(root)
  const next = all[all.indexOf(picker) + 1]
  setTimeout(() => focusPicker(next ?? null), 0)
  return 'given'
}

/** J / K: the focus on the row after / before the active one (its picked button, else the first). */
export function stepPicker(root: ParentNode, focused: Element | null, step: 1 | -1): boolean {
  const all = pickers(root)
  if (all.length === 0) return false
  const current = all.findIndex((p) => focused !== null && p.contains(focused))
  const at = current < 0 ? (step === 1 ? 0 : all.length - 1) : current + step
  const target = all[at]
  if (!target) return false
  focusPicker(target)
  return true
}

function focusPicker(picker: HTMLElement | null) {
  if (!picker) return
  const target = picker.matches('input') ? picker : picker.querySelector<HTMLElement>('[tabindex="0"]')
  target?.scrollIntoView?.({ block: 'center' })
  target?.focus({ preventScroll: true })
}

/** The neighbour of `current` in the list shown, or null at either end (or when it is not in the list). */
export function neighbourPaper(ids: number[], current: number, step: 1 | -1): number | null {
  const at = ids.indexOf(current)
  if (at < 0) return null
  return ids[at + step] ?? null
}

/** What the "?" dialog lists, in groups. `paperOnly`: not in the by-question view (one paper at a time only). */
export const GRADING_KEY_GROUPS: { title: string; keys: { keys: string[]; what: string; paperOnly?: boolean }[] }[] = [
  {
    title: 'Puncte',
    keys: [
      { keys: ['0–9'], what: 'dă punctajul întrebării active (sau primei fără punctaj) și trece la următoarea' },
      { keys: ['←', '→'], what: 'schimbă punctajul întrebării pe care ești' },
      { keys: ['Enter'], what: 'pe o întrebare: ia punctajul propus; altfel: finalizează și treci la lucrarea următoare', paperOnly: true },
    ],
  },
  {
    title: 'Navigare',
    keys: [
      { keys: ['J', 'K'], what: 'întrebarea următoare / dinainte' },
      { keys: ['N'], what: 'lucrarea următoare din listă (nu finalizează nimic)', paperOnly: true },
      { keys: ['P'], what: 'lucrarea dinainte', paperOnly: true },
    ],
  },
  {
    title: 'Comentarii',
    keys: [
      { keys: ['C'], what: 'comentariul pentru toată lucrarea', paperOnly: true },
      { keys: ['?'], what: 'lista asta' },
    ],
  },
]

/** The flat list (older callers and tests). */
export const GRADING_KEYS = GRADING_KEY_GROUPS.flatMap((g) => g.keys)
