import { Star } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { MathContent } from '@/components/MathContent'
import { addFormula, getFormulaSheet, removeFormula, type FormulaEntry } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'

interface FormulaStar {
  saved: (slug: string) => boolean
  toggle: (slug: string, name: string) => Promise<void>
}

const FormulaStarContext = createContext<FormulaStar | null>(null)

/**
 * 6.5: around a lesson a student reads, the ☆ of each formula card saves it to „Fișa mea de formule” (filled when it is
 * already there; pressing it again takes it off, with „Anulează”).
 */
export function FormulaStarProvider({ chapterId, children }: { chapterId: number; children: ReactNode }) {
  // null until the sheet answers; a parent (403) or a failed load keeps the cards without ☆.
  const [entries, setEntries] = useState<FormulaEntry[] | null>(null)

  useEffect(() => {
    getFormulaSheet().then((s) => setEntries(s.entries)).catch(() => undefined) // the lesson reads without it
  }, [])

  const entryOf = useCallback(
    (slug: string) => (entries ?? []).find((e) => e.slug === slug && e.chapterId === chapterId),
    [entries, chapterId],
  )

  const value = useMemo<FormulaStar>(() => ({
    saved: (slug) => entryOf(slug) !== undefined,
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
  }), [entryOf, chapterId])

  return <FormulaStarContext.Provider value={entries === null ? null : value}>{children}</FormulaStarContext.Provider>
}

/** A formula marked in a lesson: its name, the formula typeset, and ☆ when a student reads it. */
export function FormulaCard({ slug, name, latex }: { slug: string; name: string; latex: string }) {
  const star = useContext(FormulaStarContext)
  const saved = star?.saved(slug) ?? false
  return (
    <div className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/5 p-3" data-testid="formula-card">
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-medium">{name}</p>
        <MathContent>{latex}</MathContent>
      </div>
      {star && (
        <button
          type="button"
          onClick={() => void star.toggle(slug, name)}
          aria-pressed={saved}
          className={cn('inline-flex min-h-11 items-center gap-1 rounded-md border px-3 text-sm',
            saved ? 'border-primary bg-primary/10' : 'hover:bg-muted')}
        >
          <Star className={cn('size-4', saved && 'fill-current')} aria-hidden="true" />
          {saved ? 'În fișa mea' : 'Pune în fișa mea'}
        </button>
      )}
    </div>
  )
}
