import { EmptyState } from '@/components/EmptyState'
import { MathContent } from '@/components/MathContent'
import { RowMenu } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { Exercise } from '@/lib/api'
import { EMPTY } from '@/lib/emptyStates'

/** A chapter's exercises, with the way to make a test out of them. */
export function ExerciseList({ exercises, onCreateTest, onEdit, onDelete }: {
  exercises: Exercise[]
  onCreateTest: () => void
  onEdit: (exercise: Exercise) => void
  onDelete: (exercise: Exercise) => void
}) {
  if (exercises.length === 0) return <EmptyState text={EMPTY.teacher.noExercises} />
  return (
    <>
      <Card data-testid="chapter-quiz-cta" className="border-primary/30 bg-primary-soft">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-3">
          <p className="text-sm">
            <span className="font-medium">Fă un test din aceste exerciții.</span>{' '}
            <span className="text-muted-foreground">Alegi exercițiile, iar testul se creează pentru clasa capitolului.</span>
          </p>
          <Button size="sm" onClick={onCreateTest}>Creează test din capitol</Button>
        </CardContent>
      </Card>
      <div className="space-y-2">
        {exercises.map((ex, i) => (
          <Card key={ex.id}>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">Exercițiul {i + 1}{ex.difficulty ? ` · ${ex.difficulty}` : ''}</CardTitle>
                <RowMenu
                  label={`Mai multe acțiuni pentru exercițiul ${i + 1}`}
                  items={[
                    { label: 'Editează', onClick: () => onEdit(ex) },
                    { label: 'Șterge', destructive: true, onClick: () => onDelete(ex) },
                  ]}
                />
              </div>
            </CardHeader>
            <CardContent>
              <MathContent className="text-sm text-muted-foreground">{ex.statement}</MathContent>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  )
}
