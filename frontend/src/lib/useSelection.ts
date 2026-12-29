import { useState } from 'react'

/** The rows ticked on the left of a list, for one action on several (<SelectionBar> above the list). */
export function useSelection() {
  const [ids, setIds] = useState<ReadonlySet<number>>(new Set())
  return {
    has: (id: number) => ids.has(id),
    /** Ticks a row, or several shown as one; clears them when all were ticked. */
    toggle: (...rows: number[]) => setIds((old) => {
      const next = new Set(old)
      const all = rows.every((id) => next.has(id))
      for (const id of rows) {
        if (all) next.delete(id)
        else next.add(id)
      }
      return next
    }),
    replace: (rows: number[]) => setIds(new Set(rows)),
    clear: () => setIds(new Set()),
  }
}

export type Selection = ReturnType<typeof useSelection>
