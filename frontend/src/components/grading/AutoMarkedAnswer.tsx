import type { ComponentProps } from 'react'
import { GradingMistake } from '@/components/grading/GradingMistake'
import { MathContent } from '@/components/MathContent'
import { Solution } from '@/components/Solution'
import { ResultMark } from '@/components/VerdictPanel'
import { cn } from '@/lib/utils'

/** An answer the server marked (a grilă or a number): what the student gave, the right one, the solution and „De ce e greșit”. */
export function AutoMarkedAnswer({ item, aiOn, tutorOn, onSaved }: ComponentProps<typeof GradingMistake>) {
  // Left empty is not the same as wrong: no cross and no red, as on the student's result page.
  const empty = item.selectedOptionText === null
  return (
    <div className="space-y-1 text-sm">
      <p className={cn('flex flex-wrap items-center gap-x-1.5',
        item.correct ? 'text-success-foreground' : empty ? 'text-muted-foreground' : 'text-destructive')}>
        {!empty && <ResultMark right={item.correct === true} />}{item.type === 'NUMERIC' ? 'Scris' : 'Ales'}:{' '}
        {empty ? (
          <em>fără răspuns</em>
        ) : (
          <>
            {item.selectedOptionLetter && `${item.selectedOptionLetter}) `}
            <MathContent inline>{item.selectedOptionText ?? ''}</MathContent>
          </>
        )}{' '}
        ({item.awardedPoints ?? 0} p, corectat automat)
      </p>
      {!item.correct && item.correctOptionText !== null && (
        <p>
          Corect: {item.correctOptionLetter && `${item.correctOptionLetter}) `}
          <MathContent inline>{item.correctOptionText}</MathContent>
        </p>
      )}
      {item.barem && (
        <div className="rounded-lg bg-muted p-3" data-testid="item-solution">
          <Solution text={item.barem} />
        </div>
      )}
      <GradingMistake
        item={item}
        aiOn={aiOn}
        tutorOn={tutorOn}
        onSaved={onSaved}
      />
    </div>
  )
}
