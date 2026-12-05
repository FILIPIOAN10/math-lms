import { useState } from 'react'
import { SELECT_SEARCH_FROM, SelectSearch } from '@/components/SelectSearch'
import { type EnChapterSummary } from '@/lib/api'
import { matchesQuery } from '@/lib/search'
import { EN_AREAS } from '@/lib/enChapters'
import { selectClass } from '@/lib/formClasses'

/**
 * Where a question (or a requirement) sends a student who loses points on it: "Automat" follows what its statement is
 * about, else its place on the EN paper (and says where that is, when known), or one chapter picked from the list. The value is the chapter's id, or
 * its code with {@code by="code"} (the AI import review, which knows proposals by code); '' = automatic.
 */
export function EnChapterSelect({ id, label, value, onChange, chapters, autoId, by = 'id', disabled, emptyLabel }: {
  id: string
  label?: string
  value: string
  onChange: (value: string) => void
  chapters: EnChapterSummary[]
  autoId?: number | null
  by?: 'id' | 'code'
  disabled?: boolean
  /** What the empty choice says, when it is not "automatic" (e.g. "— fără legătură —"). */
  emptyLabel?: string
}) {
  const auto = autoId == null ? null : chapters.find((c) => c.id === autoId)
  const [query, setQuery] = useState('')
  const valueOf = (c: EnChapterSummary) => (by === 'id' ? String(c.id) : c.code)
  // A long list gets a search box; the chosen chapter always stays in the list.
  const searchable = chapters.length > SELECT_SEARCH_FROM && !disabled
  const shown = searchable ? chapters.filter((c) => valueOf(c) === value || matchesQuery(query, c.code, c.title)) : chapters
  const select = (
    <select id={id} aria-label={label} className={selectClass} value={value} disabled={disabled}
            onChange={(e) => onChange(e.target.value)}>
      <option value="">{emptyLabel ?? (auto ? `Automat: ${auto.code} ${auto.title}` : 'Automat (după enunț, apoi după locul din test)')}</option>
      {EN_AREAS.filter((area) => shown.some((c) => c.area === area.value)).map((area) => (
        <optgroup key={area.value} label={area.label}>
          {shown.filter((c) => c.area === area.value).map((c) => (
            <option key={c.id} value={valueOf(c)}>{c.code} {c.title}</option>
          ))}
        </optgroup>
      ))}
    </select>
  )
  if (!searchable) return select
  return (
    <div className="flex flex-col gap-1.5">
      <SelectSearch query={query} onQuery={setQuery} label={label ?? 'Capitol EN'} />
      {select}
    </div>
  )
}
