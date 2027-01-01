import { numberItems } from '@/lib/sections'
import type { QuizItemDto } from '@/lib/api'

/** The questions of a long test in a narrow column beside it, on a computer: one click goes to a question's card. */
export function QuestionOutline({ items }: { items: QuizItemDto[] }) {
  function go(id: number) {
    const card = document.getElementById(`intrebarea-${id}`)
    card?.scrollIntoView?.({ block: 'start' })
    card?.focus({ preventScroll: true })
  }
  return (
    <nav aria-label="Cuprinsul testului" className="sticky top-4 hidden max-h-[calc(100vh-2rem)] overflow-y-auto lg:block">
      <ul className="space-y-0.5">
        {numberItems(items).map(({ item, label, heading }) => (
          <li key={item.id}>
            {heading && <p className="px-2 pt-3 pb-1 text-xs font-semibold text-muted-foreground">{heading.title}</p>}
            <button type="button" onClick={() => go(item.id)}
                    className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
              <span>Întrebarea {label}</span>
              <span className="text-muted-foreground tabular-nums">{item.points} p</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}
