import { selectClass } from '@/lib/formClasses'
import { cn } from '@/lib/utils'

/** A dropdown gets a search box above it from this many choices: a longer list is hard to scroll on a phone. */
export const SELECT_SEARCH_FROM = 15

/**
 * The search box over a long native dropdown: what is typed narrows the dropdown's choices (every word, in any order,
 * without diacritics; see matchesQuery). The dropdown itself stays native, so the phone's own picker and the keyboard
 * still work; the choice already made is never filtered away.
 */
export function SelectSearch({ query, onQuery, label }: { query: string; onQuery: (query: string) => void; label: string }) {
  return (
    <input
      type="search"
      value={query}
      onChange={(e) => onQuery(e.target.value)}
      placeholder="Caută în listă…"
      aria-label={`Caută în lista: ${label}`}
      className={cn(selectClass, 'w-full')}
    />
  )
}
