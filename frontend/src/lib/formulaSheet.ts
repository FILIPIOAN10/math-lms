import type { FormulaEntry } from '@/lib/api'

export interface FormulaGroup {
  key: string
  title: string
  entries: FormulaEntry[]
}

/** The sheet by EN chapter (A1…A15 before G1…G10, by number), the student's own order inside; „Altele” last. */
export function groupByChapter(entries: FormulaEntry[]): FormulaGroup[] {
  const groups = new Map<string, FormulaGroup>()
  for (const entry of entries) {
    const key = entry.chapterCode ?? '—'
    const title = entry.chapterCode ? `${entry.chapterCode} · ${entry.chapterTitle}` : 'Altele'
    if (!groups.has(key)) groups.set(key, { key, title, entries: [] })
    groups.get(key)!.entries.push(entry)
  }
  return [...groups.values()].sort((a, b) => rank(a.key) - rank(b.key))
}

function rank(code: string): number {
  const match = /^([AG])(\d+)$/.exec(code)
  if (!match) return 10_000
  return (match[1] === 'A' ? 0 : 1000) + Number(match[2])
}

/** The sheet with one formula moved one place up or down among the formulas of its chapter. */
export function moveEntry(entries: FormulaEntry[], id: number, direction: -1 | 1): FormulaEntry[] {
  const index = entries.findIndex((e) => e.id === id)
  if (index < 0) return entries
  const chapter = entries[index].chapterCode
  let target = index + direction
  while (target >= 0 && target < entries.length && entries[target].chapterCode !== chapter) target += direction
  if (target < 0 || target >= entries.length) return entries
  const next = [...entries]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}
