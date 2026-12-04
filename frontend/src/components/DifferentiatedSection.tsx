import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'
import { type DifferentiatedHomework } from '@/lib/api'
import { dueCountdown } from '@/lib/assignments'
import { formatDate, roCount } from '@/lib/format'

/**
 * 7.2: the differentiated homeworks on the teacher's homework page, one card each: the per-student homeworks behind
 * them are folded away from the list below, and the card opens the result per level.
 */
export function DifferentiatedSection({ homeworks, now }: { homeworks: DifferentiatedHomework[]; now: number }) {
  if (homeworks.length === 0) return null
  return (
    <section className="space-y-2" aria-label="Teme diferențiate">
      {homeworks.map((h) => (
        <Card key={h.id}>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3" data-testid="differentiated-row">
            <div className="min-w-0">
              <p className="truncate font-medium">
                {h.title} <span className="font-normal text-muted-foreground">· {h.className}</span>
                <span className="ml-2 rounded-full bg-violet-500/15 px-2 py-0.5 text-xs font-medium text-violet-700 dark:text-violet-300">
                  Diferențiată · {roCount(h.students, 'elev', 'elevi')}
                </span>
              </p>
              <p className="text-sm text-muted-foreground">Termen: {formatDate(h.dueAt)} ({dueCountdown(h.dueAt, now)})</p>
              <p className="text-sm">Predate {h.handedIn}/{h.students}</p>
            </div>
            <Link to={`/admin/teme-diferentiate/${h.id}`} className="text-sm font-medium text-primary underline-offset-4 hover:underline">
              Rezultate pe niveluri
            </Link>
          </CardContent>
        </Card>
      ))}
    </section>
  )
}
