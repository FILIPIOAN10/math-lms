import { useState } from 'react'
import type { QuizListSummary, QuizSummary } from '@/lib/api'
import { matchesQuery, wordsOnly } from '@/lib/search'
import { useSelection } from '@/lib/useSelection'

/** What was done with a test, as the second filter asks it; the numbers come from the list's summaries. */
const USES: Record<string, (row: QuizListSummary | undefined) => boolean> = {
  HOMEWORK: (row) => !!row?.dueAt,
  NO_HOMEWORK: (row) => !row?.dueAt,
  PAPERS: (row) => (row?.papers ?? 0) > 0,
  NO_PAPERS: (row) => (row?.papers ?? 0) === 0,
  TO_CHECK: (row) => (row?.toCheck ?? 0) > 0,
}

export type QuizOrder = 'NAME' | 'NEWEST' | 'DUE' | 'AVERAGE'

const byName = (a: QuizSummary, b: QuizSummary) => a.title.localeCompare(b.title, 'ro', { numeric: true }) || a.id - b.id

/** The tests in the order asked for; one without the number asked about (no deadline, no grade) goes last, by name. */
function inOrder(quizzes: QuizSummary[], order: QuizOrder, summaries: Record<number, QuizListSummary>, now: number): QuizSummary[] {
  if (order === 'NEWEST') return [...quizzes].sort((a, b) => b.id - a.id)
  const rank = (q: QuizSummary): number => {
    const row = summaries[q.id]
    if (order === 'AVERAGE') return row?.average ?? Infinity
    if (order === 'DUE' && row?.dueAt) {
      const due = Date.parse(row.dueAt)
      // the next deadline first; those already passed after every one to come, the latest first
      return due >= now ? due : 1e15 - due
    }
    return order === 'DUE' ? Infinity : 0
  }
  const ranks = new Map(quizzes.map((q) => [q.id, rank(q)]))
  return [...quizzes].sort((a, b) => {
    const [x, y] = [ranks.get(a.id)!, ranks.get(b.id)!]
    return x === y ? byName(a, b) : x - y
  })
}

/** What the list of tests shows of `quizzes`: the filters, the order, the rows they leave and the ticked ones. */
export function useQuizListView(quizzes: QuizSummary[], summaries: Record<number, QuizListSummary>) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [className, setClassName] = useState('')
  const [use, setUse] = useState('')
  // By name, numbers as numbers (Testul 2 before Testul 10): the server sends them in no order of its own.
  const [order, setOrder] = useState<QuizOrder>('NAME')
  // The tests of the classes in the archive wait behind a click: with them the list would only grow, year after year.
  const [showArchived, setShowArchived] = useState(false)
  const [openedAt] = useState(() => Date.now())
  const selection = useSelection()

  const listed = showArchived ? quizzes : quizzes.filter((q) => !q.classArchived)
  const visible = inOrder(listed.filter((q) =>
    matchesQuery(query, q.title, q.schoolClassName, wordsOnly(q.description))
    && (status === '' || q.status === status)
    && (className === '' || q.schoolClassName === className)
    && (use === '' || USES[use](summaries[q.id]))), order, summaries, openedAt)
  return {
    filters: {
      query, setQuery, status, setStatus, className, setClassName, use, setUse, showArchived, setShowArchived,
      active: query.trim() !== '' || status !== '' || className !== '' || use !== '',
      clear: () => {
        setQuery('')
        setStatus('')
        setClassName('')
        setUse('')
      },
    },
    /** Not a filter: it hides nothing, so „Șterge filtrele” leaves it. */
    order,
    setOrder,
    /** Before the filters. */
    listed,
    visible,
    archivedCount: quizzes.filter((q) => q.classArchived).length,
    classNames: [...new Set(listed.map((q) => q.schoolClassName).filter((n): n is string => n !== null))]
      .sort((a, b) => a.localeCompare(b, 'ro', { numeric: true })),
    selection,
    /** Only the ticked tests the filters still show: a hidden one is never deleted or published unseen. */
    selected: visible.filter((q) => selection.has(q.id)),
  }
}

export type QuizListView = ReturnType<typeof useQuizListView>
