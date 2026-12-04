import { type ChapterOption } from '@/lib/api'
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
  const groups: { label: string; chapters: ChapterOption[] }[] = []
  for (const chapter of chapters) {
    const label = `${chapter.schoolClassName} · ${chapter.bookTitle}`
    const group = groups.find((g) => g.label === label)
    if (group) group.chapters.push(chapter)
    else groups.push({ label, chapters: [chapter] })
  }
  return (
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
}
