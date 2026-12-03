/**
 * 6.5: the formulas marked in a lesson, the same rule as the server's FormulaBlocks:
 *   :::formula id=aria-trapez name="Aria trapezului"
 *   $A = …$
 *   :::
 * A block without an id, empty or never closed stays plain text.
 */
export type LessonSegment =
  | { kind: 'text'; text: string }
  | { kind: 'formula'; slug: string; name: string; latex: string }

const OPEN = /^:::formula\b(.*)$/
const ID = /\bid=([A-Za-z0-9_-]{1,80})/
const NAME = /\bname="([^"]{1,120})"/

export function splitFormulas(markdown: string): LessonSegment[] {
  const lines = markdown.split(/\r?\n/)
  const segments: LessonSegment[] = []
  let text: string[] = []
  const flush = () => {
    const joined = text.join('\n').trim()
    if (joined) segments.push({ kind: 'text', text: joined })
    text = []
  }
  for (let i = 0; i < lines.length; i++) {
    const open = OPEN.exec(lines[i].trim())
    const close = open ? lines.findIndex((l, j) => j > i && l.trim() === ':::') : -1
    const id = open ? ID.exec(open[1]) : null
    const body = close > 0 ? lines.slice(i + 1, close).join('\n').trim() : ''
    if (!open || close < 0 || !id || !body) {
      text.push(lines[i])
      continue
    }
    flush()
    const name = NAME.exec(open[1])
    segments.push({ kind: 'formula', slug: id[1], name: name ? name[1].trim() : id[1], latex: body })
    i = close
  }
  flush()
  return segments
}
