import { Card, CardContent } from '@/components/ui/card'
import { averageText, type LostPoints } from '@/lib/quizStats'

/** The requirements worth going over in class, the weakest first; each opens its question. Nothing when none is weak. */
export function LostPointsCard({ lost, graded, onOpen }: {
  lost: LostPoints[]
  graded: number
  onOpen: (itemId: number) => void
}) {
  if (lost.length === 0) return null
  return (
    <Card>
      <CardContent className="space-y-2 py-4" data-testid="stats-lost">
        <h2 className="font-medium">Unde s-au pierdut puncte la probleme</h2>
        <ul className="space-y-1 text-sm">
          {lost.map(({ itemId, label, part }) => (
            <li key={`${itemId}-${part.partId}`}>
              <button
                type="button"
                className="font-medium underline underline-offset-2 hover:no-underline"
                onClick={() => onOpen(itemId)}
              >
                Întrebarea {label}{part.label !== null && `, cerința ${part.label})`}
              </button>
              : {averageText(part)}{part.none > 0 && ` · ${part.none} din ${graded} cu 0 puncte`}
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}
