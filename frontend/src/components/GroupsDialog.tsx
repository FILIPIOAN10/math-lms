import { useState } from 'react'
import { createPortal } from 'react-dom'
import { ErrorState } from '@/components/ErrorState'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import type { GroupMode, WorkGroup } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'
import { useClassGroups } from '@/lib/queries'

const SIZES = [2, 3, 4, 5, 6, 8]

function GroupList({ groups }: { groups: WorkGroup[] }) {
  return (
    <ol className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
      {groups.map((group, i) => (
        <li key={group.members[0].studentId} className="break-inside-avoid rounded-lg border p-3">
          <p className="font-medium">Grupa {i + 1}</p>
          <ul className="mt-1 text-sm">
            {group.members.map((m) => <li key={m.studentId}>{m.fullName}</li>)}
          </ul>
        </li>
      ))}
    </ol>
  )
}

/**
 * Work groups for a lesson, from the levels on the map. Names only, with no percent beside them: the list goes on the
 * projector or on the wall. Nothing is saved - closing the dialog forgets them, so there is a button to print.
 */
export function GroupsDialog({ classId, className, chapters, enChapters, onClose }: {
  classId: number
  className: string
  chapters: { id: number; title: string }[]
  enChapters: { id: number; code: string; title: string }[]
  onClose: () => void
}) {
  // '' = by all the chapters; else c<id> (one of the class) or en<id>
  const [by, setBy] = useState('')
  const [size, setSize] = useState(4)
  const [mode, setMode] = useState<GroupMode>('MIXED')
  const [draw, setDraw] = useState(0)
  const choice = {
    size, mode,
    ...(by.startsWith('en') ? { enChapterId: Number(by.slice(2)) } : by ? { chapterId: Number(by.slice(1)) } : {}),
  }
  const query = useClassGroups(classId, choice, draw)
  const groups = query.data

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }} title="Grupe de lucru" wide
            description="După rezultatele de până acum. Grupele nu se salvează: tipărește-le dacă vrei să le păstrezi.">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="groups-by">Capitolul</Label>
            <select id="groups-by" className={selectClass} value={by} onChange={(e) => setBy(e.target.value)}>
              <option value="">Toate capitolele</option>
              {chapters.length > 0 && (
                <optgroup label="Capitolele clasei">
                  {chapters.map((c) => <option key={c.id} value={`c${c.id}`}>{c.title}</option>)}
                </optgroup>
              )}
              {enChapters.length > 0 && (
                <optgroup label="Capitolele EN">
                  {enChapters.map((c) => <option key={c.id} value={`en${c.id}`}>{c.code} {c.title}</option>)}
                </optgroup>
              )}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="groups-size">Cel mult</Label>
            <select id="groups-size" className={selectClass} value={size} onChange={(e) => setSize(Number(e.target.value))}>
              {SIZES.map((n) => <option key={n} value={n}>{n} elevi în grupă</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="groups-mode">Cum</Label>
            <select id="groups-mode" className={selectClass} value={mode} onChange={(e) => setMode(e.target.value as GroupMode)}>
              <option value="MIXED">Amestecate</option>
              <option value="LEVEL">Pe niveluri</option>
            </select>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {mode === 'MIXED'
            ? 'În fiecare grupă sunt elevi care știu bine capitolul și elevi care au nevoie de ajutor.'
            : 'Elevii cu rezultate apropiate lucrează împreună. Cei fără răspunsuri sunt la sfârșit.'}
        </p>
        {query.error && <ErrorState message={errorMessage(query.error)} />}
        {groups && <div data-testid="groups"><GroupList groups={groups} /></div>}
        <div className="flex flex-wrap justify-end gap-2">
          {mode === 'MIXED' && (
            <Button type="button" variant="outline" disabled={query.isFetching} onClick={() => setDraw((d) => d + 1)}>Amestecă din nou</Button>
          )}
          <Button type="button" disabled={!groups} onClick={() => window.print()}>Tipărește</Button>
        </div>
      </div>
      {groups && createPortal(
        <div className="print-only hidden p-6 print:block" aria-hidden="true">
          <p className="mb-4 text-xl font-bold">Grupe de lucru, {className}</p>
          <GroupList groups={groups} />
        </div>, document.body)}
    </Dialog>
  )
}
