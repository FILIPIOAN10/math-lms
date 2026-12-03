/**
 * 6.5: the formulas of a lesson, the same rules as the server's FormulaBlocks (same test lesson on both sides), so the
 * ☆ next to a formula names the formula the server stored. Two ways, in reading order:
 *  - marked by hand anywhere:
 *      :::formula id=aria-trapez name="Aria trapezului"
 *      $A = …$
 *      :::
 *    A block without an id, empty, too long or never closed stays plain text.
 *  - on their own: every bullet with math ($…$) of the „## Formule și proprietăți” section. Its name is the bold label
 *    („**Teorema bisectoarei:** …”) or the words before the first formula; its id comes from the name.
 */
export type LessonSegment =
  | { kind: 'text'; text: string }
  | { kind: 'formula'; slug: string; name: string; latex: string }

export const FORMULAS_SECTION = '## Formule și proprietăți'
const MAX_BODY = 1000
const LONG_NAME = 60
const CUT_NAME = 55

const OPEN = /^:::formula\b(.*)$/
const ID = /\bid=([A-Za-z0-9_-]{1,80})/
const NAME = /\bname="([^"]{1,120})"/
const LABEL = /^\*\*(.+?):\*\*\s*(.*)$|^\*\*(.+?)\*\*:\s*(.*)$/

export function splitFormulas(markdown: string): LessonSegment[] {
  const lines = markdown.split(/\r?\n/)
  const segments: LessonSegment[] = []
  const slugs = new Set<string>()
  let text: string[] = []
  let inSection = false
  let bullet = 0
  const flush = () => {
    const joined = text.join('\n').trim()
    if (joined) segments.push({ kind: 'text', text: joined })
    text = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim()
    const open = OPEN.exec(line)
    if (open) {
      const close = lines.findIndex((l, j) => j > i && l.trim() === ':::')
      if (close < 0) {
        text.push(lines[i])
        continue
      }
      const id = ID.exec(open[1])
      const body = lines.slice(i + 1, close).join('\n').trim()
      if (id && body && body.length <= MAX_BODY && !slugs.has(id[1])) {
        slugs.add(id[1])
        flush()
        const name = NAME.exec(open[1])
        segments.push({ kind: 'formula', slug: id[1], name: name ? name[1].trim() : id[1], latex: body })
      } else {
        text.push(...lines.slice(i, close + 1))
      }
      i = close
      continue
    }
    if (line.startsWith('#')) {
      inSection = line === FORMULAS_SECTION
      bullet = 0
      text.push(lines[i])
      continue
    }
    if (inSection && line.startsWith('- ')) {
      bullet++
      const formula = fromBullet(line.slice(2).trim(), bullet, slugs)
      if (formula) {
        flush()
        segments.push(formula)
        continue
      }
    }
    text.push(lines[i])
  }
  flush()
  return segments
}

function fromBullet(text: string, bullet: number, slugs: Set<string>): LessonSegment | null {
  if (!text.includes('$')) return null
  let name: string
  let body = text
  const label = LABEL.exec(text)
  if (label) {
    name = (label[1] ?? label[3]).trim()
    body = (label[1] !== undefined ? label[2] : label[4]).trim()
    if (name.includes('$')) name = shortName(name) // a name is plain text: no half-typeset math in it
  } else {
    name = shortName(text)
  }
  if (!name) name = `Formula ${bullet}`
  if (!body || !body.includes('$') || body.length > MAX_BODY) return null
  const base = slug(name)
  let id = base
  for (let n = 2; slugs.has(id); n++) id = `${base}-${n}`
  slugs.add(id)
  return { kind: 'formula', slug: id, name, latex: body }
}

/** The words before the first formula, bracket or colon; a long one cut at a word, with „…”. */
export function shortName(text: string): string {
  let end = text.length
  for (const stop of ['$', '(', ':']) {
    const at = text.indexOf(stop)
    if (at >= 0 && at < end) end = at
  }
  const name = text.slice(0, end).replaceAll('**', '').trim().replace(/[,;.\s]+$/, '')
  if (name.length <= LONG_NAME) return name
  let cut = ''
  for (const word of name.split(/\s+/)) {
    if (cut.length + (cut ? 1 : 0) + word.length > CUT_NAME) break
    cut = cut ? `${cut} ${word}` : word
  }
  return `${cut.replace(/[,;.]+$/, '')}…`
}

/** "Distanța dintre două puncte" → "distanta-dintre-doua-puncte". */
export function slug(name: string): string {
  let s = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  if (s.length > 70) s = s.slice(0, 70).replace(/-+$/, '')
  return s || 'formula'
}
