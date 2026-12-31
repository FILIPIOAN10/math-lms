import { ClassNumbers } from '@/components/content/ClassArchive'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { ClassSummary, SchoolClass } from '@/lib/api'

/** One of the teacher's classes on the list, with its numbers. */
export function ClassCard({ schoolClass, summary, teacherName, onOpen, onInvite, menu, selected, onToggle }: {
  schoolClass: SchoolClass
  selected: boolean
  onToggle: () => void
  summary: ClassSummary | null
  teacherName: string | null
  onOpen: () => void
  onInvite: () => void
  menu: RowMenuItem[]
}) {
  return (
    <Card data-testid="class-card" className="hover-lift">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="flex min-w-0 items-start gap-3">
        <input
          type="checkbox"
          aria-label={`Selectează ${schoolClass.name}`}
          className="mt-1 size-4 shrink-0 accent-primary"
          checked={selected}
          onChange={onToggle}
        />
        <div className="min-w-0">
          <p className="truncate font-medium">{schoolClass.name}</p>
          {schoolClass.description && <p className="truncate text-sm text-muted-foreground">{schoolClass.description}</p>}
          <ClassNumbers summary={summary} teacherName={teacherName} />
        </div>
        </div>
        <div className="flex items-center gap-2">
          {!schoolClass.demo && <Button size="sm" variant="outline" onClick={onInvite}>Invită elevi</Button>}
          <Button size="sm" onClick={onOpen}>Deschide</Button>
          <RowMenu label={`Mai multe acțiuni pentru ${schoolClass.name}`} items={menu} />
        </div>
      </CardContent>
    </Card>
  )
}
