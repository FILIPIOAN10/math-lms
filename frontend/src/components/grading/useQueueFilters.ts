import { useState } from 'react'
import type { AdminAttemptSummary } from '@/lib/api'
import { matchesQuery } from '@/lib/search'

/** Which papers of the queue are shown: by student, test or class. */
export function useQueueFilters(attempts: AdminAttemptSummary[]) {
  const [query, setQuery] = useState('')
  const [className, setClassName] = useState('')
  return {
    query, setQuery, className, setClassName,
    active: query.trim() !== '' || className !== '',
    clear: () => {
      setQuery('')
      setClassName('')
    },
    classNames: [...new Set(attempts.map((a) => a.schoolClassName).filter((n): n is string => n !== null))]
      .sort((a, b) => a.localeCompare(b, 'ro', { numeric: true })),
    visible: attempts.filter((a) =>
      matchesQuery(query, a.studentName, a.quizTitle, a.schoolClassName)
      && (className === '' || a.schoolClassName === className)),
  }
}

export type QueueFilters = ReturnType<typeof useQueueFilters>
