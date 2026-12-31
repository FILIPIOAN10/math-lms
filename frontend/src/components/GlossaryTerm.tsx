import { useContext } from 'react'
import { Popover } from '@base-ui/react/popover'
import { MathContent } from '@/components/MathContent'
import { GlossaryContext } from '@/lib/glossary'

/** A word of the lesson that is in the dictionary: pressed, it says what it means. */
export function GlossaryTerm({ id, children }: { id: number; children: string }) {
  const term = useContext(GlossaryContext).find((t) => t.id === id)
  if (!term) return children
  return (
    <Popover.Root>
      <Popover.Trigger
        data-testid="glossary-term"
        className="cursor-help rounded-sm underline decoration-primary/60 decoration-dotted decoration-2 underline-offset-4 outline-none hover:text-primary focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {children}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} className="z-50">
          <Popover.Popup aria-label={`Ce înseamnă „${term.term}”`} className="max-w-xs space-y-1 rounded-lg bg-popover p-3 text-sm font-normal text-popover-foreground shadow-lg ring-1 ring-foreground/10 outline-none">
            <p className="font-semibold">{term.term}</p>
            <MathContent>{term.definition}</MathContent>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
