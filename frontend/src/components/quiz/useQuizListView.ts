import { useState } from 'react'
import type { QuizSummary } from '@/lib/api'
import { matchesQuery } from '@/lib/search'
import { useSelection } from '@/lib/useSelection'

/** What the list of tests shows of `quizzes`: the filters, the rows they leave and the ticked ones. */
export function useQuizListView(quizzes: QuizSummary[]) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [className, setClassName] = useState('')
  // The tests of the classes in the archive wait behind a click: with them the list would only grow, year after year.
  const [showArchived, setShowArchived] = useState(false)
  const selection = useSelection()

  const listed = showArchived ? quizzes : quizzes.filter((q) => !q.classArchived)
  const visible = listed.filter((q) =>
    matchesQuery(query, q.title, q.schoolClassName, q.description)
    && (status === '' || q.status === status)
    && (className === '' || q.schoolClassName === className))
  return {
    filters: {
      query, setQuery, status, setStatus, className, setClassName, showArchived, setShowArchived,
      active: query.trim() !== '' || status !== '' || className !== '',
      clear: () => {
        setQuery('')
        setStatus('')
        setClassName('')
      },
    },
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
