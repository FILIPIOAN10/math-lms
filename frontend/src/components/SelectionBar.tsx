import { Button } from '@/components/ui/button'
import type { ReactNode } from 'react'
import type { Selection } from '@/lib/useSelection'

/** Over a list with ticks: all of it at once, and what can be done with the ticked rows. */
export function SelectionBar({ visible, selection, counted, onDelete, children }: {
  /** The rows on screen: a ticked one the filters hide is not counted. */
  visible: number[]
  selection: Selection
  /** "3 teste selectate". */
  counted: (count: number) => string
  onDelete: () => void
  /** What else can be done with the ticked rows, before „Șterge”. */
  children?: ReactNode
}) {
  const count = visible.filter(selection.has).length
  const all = visible.length > 0 && count === visible.length
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-3 px-4 text-sm">
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={all}
          onChange={() => selection.replace(all ? [] : visible)}
        />
        <span>Selectează toate</span>
      </label>
      {count > 0 && (
        <>
          <span className="text-muted-foreground">{counted(count)}</span>
          {children}
          <Button size="sm" variant="destructive" onClick={onDelete}>Șterge selectate</Button>
          <Button size="sm" variant="ghost" onClick={selection.clear}>Deselectează</Button>
        </>
      )}
    </div>
  )
}
