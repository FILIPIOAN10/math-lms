/**
 * A barem written the way the papers do it - "$…$ (2p); $…$ (3p)" - read as steps the teacher can tick. Nothing is
 * stored: the steps are the "(Np)" marks of the barem text, and what is saved stays the requirement's single score
 * (the sum of the ticked steps), so no migration and every barem already imported works.
 */
export interface BaremStep {
  text: string
  points: number
}

const MARK = /\(\s*(\d+)\s*(?:p|pct|puncte?)\s*\)/gi

/**
 * The steps of `barem`, or null when it cannot be ticked reliably: fewer than two marks (the points row is enough),
 * or marks that do not add up to `max` (the teacher's own wording, so the plain points row stays the way to grade).
 */
export function parseBaremSteps(barem: string | null | undefined, max: number): BaremStep[] | null {
  const text = barem?.trim()
  if (!text) return null
  const steps: BaremStep[] = []
  let from = 0
  for (const m of text.matchAll(MARK)) {
    const raw = text.slice(from, m.index).replace(/^\s*R:\s*/i, '').replace(/^[\s;,]+|[\s;,]+$/g, '')
    steps.push({ text: raw, points: Number(m[1]) })
    from = (m.index ?? 0) + m[0].length
  }
  if (steps.length < 2) return null
  return steps.reduce((s, x) => s + x.points, 0) === max ? steps : null
}

/** Any barem as steps to tick; `points` null where it does not say how much a step is worth. */
export interface TickStep {
  text: string
  points: number | null
}

/**
 * The steps a student ticks against their own paper: the "(Np)" marks when the barem has them, otherwise one step per
 * line. A line break inside a formula or before a table's row does not end a step.
 */
export function tickSteps(barem: string | null | undefined, max: number | null): TickStep[] {
  const marked = max === null ? null : parseBaremSteps(barem, max)
  if (marked) return marked
  const steps: string[] = []
  for (const line of (barem ?? '').split(/\r?\n/)) {
    const last = steps.length - 1
    if (last >= 0 && (/^\s*\|.*\|\s*$/.test(line) || endsInsideMath(steps[last]))) steps[last] += `\n${line}`
    else if (line.trim() !== '') steps.push(line.trim())
  }
  return steps.map((text) => ({ text, points: null }))
}

/** Whether a `$…$`, `$$…$$`, `\(…\)`, `\[…\]` or `\begin{…}…\end{…}` is still open at the end of `text`. */
function endsInsideMath(text: string): boolean {
  let open: string | null = null
  let environments = 0
  for (const [token] of text.matchAll(/\\\\|\\\$|\$\$|\$|\\[[\]()]|\\(?:begin|end)\{/g)) {
    if (token === '\\begin{') environments++
    else if (token === '\\end{') environments--
    else if (token === '$' || token === '$$') open = open === null ? token : open === token ? null : open
    else if (token === '\\(' || token === '\\[') open ??= token
    else if (token === '\\)' || token === '\\]') open = null
  }
  return open !== null || environments > 0
}

export const sumOf = (steps: BaremStep[], ticked: boolean[]): number =>
  steps.reduce((sum, s, i) => sum + (ticked[i] ? s.points : 0), 0)

/**
 * Which steps a saved score stands for: none for no score or 0, all for the full score, else a subset of steps adding
 * up to it - the earliest one when several do (2 of 2+2+1 shows the first step ticked, and the teacher can move the
 * tick). No subset at all (the score was typed in the points row): nothing ticked, the score still shows there.
 */
export function stepsTicked(steps: BaremStep[], value: number | null): boolean[] {
  const none = steps.map(() => false)
  if (value === null || value === 0) return none
  for (let mask = 1; mask < 1 << steps.length; mask++) {
    const ticked = steps.map((_, i) => (mask & (1 << i)) !== 0)
    if (sumOf(steps, ticked) === value) return ticked
  }
  return none
}
