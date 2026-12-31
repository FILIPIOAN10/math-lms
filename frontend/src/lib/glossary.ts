import { createContext } from 'react'
import type { GlossaryTerm } from '@/lib/api'

/** The terms a text may explain (set by MarkdownText when it is given a dictionary). */
export const GlossaryContext = createContext<GlossaryTerm[]>([])

/**
 * Finds the dictionary's terms in a lesson's text, so the first time each appears it can be pressed for its meaning
 * (components/GlossaryTerm). The text keeps its shape: a term found is wrapped as START id MIDDLE words END, three
 * characters no lesson contains, and MarkdownText turns that back into a button.
 */
const START = '\u0001'
const MIDDLE = '\u0002'
const END = '\u0003'
// oxlint-disable-next-line no-control-regex -- the three marks above
const MARKED = /\u0001(\d+)\u0002([^\u0003]*)\u0003/g

/** What is never looked into: formulas, headings, table rows, figures, and a line with LaTeX written without its $. */
const SKIP = String.raw`\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|\\\([\s\S]+?\\\)|\\\[[\s\S]+?\\\]|^\s*(?:#|\||!\[).*$|^(?![^\n]*(?:\$|\\[(\[])).*\\[a-zA-Z].*$`

/** Lower case and one way of writing ș and ț (old texts have them with a cedilla). */
const keyOf = (text: string) => text.toLocaleLowerCase('ro').replaceAll('ş', 'ș').replaceAll('ţ', 'ț').replace(/\s+/g, ' ')

/** Marks the first appearance of each term in one lesson: call the result on its pieces in order. */
export function termMarker(terms: GlossaryTerm[]): (text: string) => string {
  const byKey = new Map(terms.map((t) => [keyOf(t.term), t.id]))
  if (byKey.size === 0) return (text) => text
  // The longest first, so „număr prim” wins over „număr”.
  const words = [...byKey.keys()].sort((a, b) => b.length - a.length).map((key) =>
    key.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`).replaceAll(' ', String.raw`\s+`).replaceAll('ș', '[șş]').replaceAll('ț', '[țţ]'))
  const pattern = new RegExp(`${SKIP}|(?<![\\p{L}\\p{N}\\\\])(${words.join('|')})(?![\\p{L}\\p{N}])`, 'gimu')
  const seen = new Set<number>()
  return (text) => text.replace(pattern, (match, found?: string) => {
    const id = found === undefined ? undefined : byKey.get(keyOf(found))
    if (id === undefined || seen.has(id)) return match
    seen.add(id)
    return `${START}${id}${MIDDLE}${match}${END}`
  })
}

export interface TextPiece {
  text: string
  /** The term these words are; null = plain text. */
  termId: number | null
}

/** A marked text cut into its plain parts and its terms. */
export function piecesOf(text: string): TextPiece[] {
  const pieces: TextPiece[] = []
  let from = 0
  for (const match of text.matchAll(MARKED)) {
    if (match.index > from) pieces.push({ text: text.slice(from, match.index), termId: null })
    pieces.push({ text: match[2], termId: Number(match[1]) })
    from = match.index + match[0].length
  }
  if (from < text.length) pieces.push({ text: text.slice(from), termId: null })
  return pieces
}
