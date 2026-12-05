import { useState } from 'react'
import { SELECT_SEARCH_FROM, SelectSearch } from '@/components/SelectSearch'
import { type ChapterOption } from '@/lib/api'
import { matchesQuery } from '@/lib/search'
import { selectClass } from '@/lib/formClasses'

// ---------- Chapter select (E6 mastery map) ----------

/** The chapters as a select grouped by class and book; the empty value means "none" (or "inherit"). */
export function ChapterSelect({ id, value, onChange, chapters, emptyLabel }: {
  id: string
  value: string
  onChange: (value: string) => void
  chapters: ChapterOption[]
  emptyLabel: string
}) {
  const [query, setQuery] = useState('')
  // A long list gets a search box (by title, class or book); the chosen chapter always stays in the list.
  const searchable = chapters.length > SELECT_SEARCH_FROM
  const shown = searchable
    ? chapters.filter((c) => String(c.id) === value || matchesQuery(query, c.title, c.schoolClassName, c.bookTitle))
    : chapters
  const groups: { label: string; chapters: ChapterOption[] }[] = []
  for (const chapter of shown) {
    const label = `${chapter.schoolClassName} · ${chapter.bookTitle}`
    const group = groups.find((g) => g.label === label)
    if (group) group.chapters.push(chapter)
    else groups.push({ label, chapters: [chapter] })
  }
  const select = (
    <select id={id} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{emptyLabel}</option>
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.chapters.map((c) => (
            <option key={c.id} value={c.id}>{c.title}</option>
          ))}
        </optgroup>
      ))}
    </select>
  )
  if (!searchable) return select
  return (
    <div className="flex flex-col gap-1.5">
      <SelectSearch query={query} onQuery={setQuery} label="Capitol" />
      {select}
    </div>
  )
}
