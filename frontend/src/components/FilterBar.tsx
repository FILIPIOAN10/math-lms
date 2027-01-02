import { useId, useState, type ReactNode } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { selectClass } from '@/lib/formClasses'
import { cn } from '@/lib/utils'

/** A dropdown filter: the first option (value "") is "everything". `label` is what a screen reader calls it. */
export function FilterSelect({ label, value, onChange, options }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <select aria-label={label} className={selectClass} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  )
}

/**
 * The search box and filters above a list. While something is filtered it says how many rows are left, and one button
 * clears everything. `children` are the FilterSelects; with `foldedOn` they wait behind „Filtre” on a phone, where
 * several of them would fill the screen before the first row.
 */
export function FilterBar({ label, search, onSearch, active, onClear, shown, total, foldedOn, children }: {
  /** What is searched, e.g. "Caută elev". */
  label: string
  search: string
  onSearch: (value: string) => void
  active: boolean
  onClear: () => void
  shown: number
  total: number
  /** How many of the folded filters are set, said on the „Filtre” button; absent = nothing is folded. */
  foldedOn?: number
  children?: ReactNode
}) {
  const folds = foldedOn !== undefined
  const [open, setOpen] = useState(false)
  const filtersId = useId()
  return (
    <div role="search" data-testid="filter-bar" className="flex flex-wrap items-center gap-2">
      <Input
        type="search"
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        placeholder={label}
        aria-label={label}
        className={cn('sm:w-64', folds ? 'max-sm:w-auto max-sm:min-w-0 max-sm:flex-1' : 'w-full')}
      />
      {folds && (
        <Button type="button" variant="outline" className="sm:hidden" aria-expanded={open} aria-controls={filtersId}
                onClick={() => setOpen((o) => !o)}>
          <SlidersHorizontal aria-hidden="true" />
          {foldedOn > 0 ? `Filtre (${foldedOn})` : 'Filtre'}
        </Button>
      )}
      {folds ? (
        <div id={filtersId} className={cn('flex flex-wrap items-center gap-2 max-sm:w-full max-sm:flex-col max-sm:items-stretch sm:contents', !open && 'max-sm:hidden')}>
          {children}
        </div>
      ) : children}
      {active && <Button type="button" variant="ghost" size="sm" onClick={onClear}>Șterge filtrele</Button>}
      <span role="status" className="text-sm text-muted-foreground sm:ml-auto">
        {active ? `${shown} din ${total}` : ''}
      </span>
    </div>
  )
}

/** What a filtered list says when nothing is left: not "nothing yet", but "nothing like this". */
export function NoMatches({ onClear }: { onClear: () => void }) {
  return (
    <p data-testid="no-matches" className="text-sm text-muted-foreground">
      Niciun rezultat pentru filtrele alese.{' '}
      <button type="button" className="font-medium text-foreground underline underline-offset-2" onClick={onClear}>
        Șterge filtrele
      </button>
    </p>
  )
}
