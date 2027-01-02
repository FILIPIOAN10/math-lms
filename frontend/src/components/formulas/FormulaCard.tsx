import { Star } from 'lucide-react'
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import { MathContent } from '@/components/MathContent'
import { addFormula, removeFormula, type FormulaEntry, type FormulaSheet } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useKeptSince } from '@/lib/offlineCopy'
import { useFormulaSheet } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'

interface FormulaStar {
  saved: (slug: string) => boolean
  /** Read without internet: the ☆ shows what is saved, but nothing can be changed. */
  offline: boolean
  toggle: (slug: string, name: string) => Promise<void>
}

const FormulaStarContext = createContext<FormulaStar | null>(null)

/**
 * 6.5: around a lesson a student reads, the ☆ of each formula card saves it to „Fișa mea de formule” (filled when it is
 * already there; pressing it again takes it off, with „Anulează”).
 */
export function FormulaStarProvider({ chapterId, children }: { chapterId: number; children: ReactNode }) {
  // null until the sheet answers; a parent (403) or a failed load keeps the cards without ☆.
  // the same sheet as „Fișa mea de formule”: a ☆ saved here is there at once, and the other way round
  const client = useAppQueryClient()
  const entries = useFormulaSheet().data?.entries ?? null
  const offline = useKeptSince(queryKeys.formulas.sheet()) !== null
  const setEntries = useCallback((change: (list: FormulaEntry[]) => FormulaEntry[]) =>
    client.setQueryData<FormulaSheet>(queryKeys.formulas.sheet(), (sheet) => (sheet ? { ...sheet, entries: change(sheet.entries) } : sheet)),
  [client])

  const entryOf = useCallback(
    (slug: string) => (entries ?? []).find((e) => e.slug === slug && e.chapterId === chapterId),
    [entries, chapterId],
  )

  const value = useMemo<FormulaStar>(() => ({
    saved: (slug) => entryOf(slug) !== undefined,
    offline,
    toggle: async (slug, name) => {
      const existing = entryOf(slug)
      try {
        if (existing) {
          await removeFormula(existing.id)
          setEntries((list) => (list ?? []).filter((e) => e.id !== existing.id))
          toast({
            message: `„${name}” a ieșit din fișă.`,
            action: {
              label: 'Anulează',
              onClick: () => {
                addFormula({ chapterId, slug }).then((e) => setEntries((list) => [...(list ?? []), e])).catch(() => undefined)
              },
            },
          })
        } else {
          const entry = await addFormula({ chapterId, slug })
          setEntries((list) => [...(list ?? []), entry])
          toast({ message: `„${name}” e în fișa ta de formule.`, tone: 'success' })
        }
      } catch (e) {
        toast({ message: errorMessage(e), tone: 'danger' })
      }
    },
  }), [entryOf, chapterId, setEntries, offline])

  return <FormulaStarContext.Provider value={entries === null ? null : value}>{children}</FormulaStarContext.Provider>
}

/** A formula marked in a lesson: its name, the formula typeset, and ☆ when a student reads it. */
export function FormulaCard({ slug, name, latex }: { slug: string; name: string; latex: string }) {
  const star = useContext(FormulaStarContext)
  const saved = star?.saved(slug) ?? false
  return (
    <div className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary-soft p-3" data-testid="formula-card">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-medium">{name}</p>
        <MathContent>{latex}</MathContent>
      </div>
      {star && (
        <button
          type="button"
          onClick={() => void star.toggle(slug, name)}
          aria-pressed={saved}
          disabled={star.offline}
          className={cn('inline-flex min-h-11 items-center gap-1 rounded-md border px-3 text-sm disabled:opacity-50',
            saved ? 'border-primary bg-primary/10' : 'hover:bg-muted')}
        >
          <Star className={cn('size-4', saved && 'fill-current')} aria-hidden="true" />
          {saved ? 'În fișa mea' : 'Pune în fișa mea'}
        </button>
      )}
    </div>
  )
}
