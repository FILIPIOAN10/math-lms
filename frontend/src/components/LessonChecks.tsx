import { useState } from 'react'
import { HomeSection } from '@/components/home/HomeBits'
import { MathContent } from '@/components/MathContent'
import { Card, CardContent } from '@/components/ui/card'
import { OptionVerdict, VerdictPanel } from '@/components/VerdictPanel'
import type { LessonCheck } from '@/lib/api'
import { optionRowClass, optionStateClass } from '@/lib/formClasses'
import { optionLetter } from '@/lib/format'
import { useLessonChecks } from '@/lib/queries'
import { track } from '@/lib/usage'
import { cn } from '@/lib/utils'

/** „Ai înțeles?” under a chapter's lesson: a few questions answered on the spot, for the reader alone. Nothing is saved. */
export function LessonChecks({ chapterId }: { chapterId: number }) {
  // The chapter page works without them, so a failure shows nothing.
  const checks = useLessonChecks(chapterId).data ?? []
  if (checks.length === 0) return null
  return (
    <HomeSection title="Ai înțeles?">
      <p className="text-sm text-muted-foreground">Fără punctaj: răspunsurile nu se salvează și nu le vede nimeni.</p>
      {checks.map((check, i) => <CheckCard key={check.id} check={check} number={i + 1} />)}
    </HomeSection>
  )
}

function CheckCard({ check, number }: { check: LessonCheck; number: number }) {
  const [chosen, setChosen] = useState<number | null>(null)
  const answered = chosen !== null
  return (
    <Card data-testid="lesson-check">
      <CardContent className="space-y-3 py-4">
        <MathContent large>{`${number}. ${check.question}`}</MathContent>
        <div role="radiogroup" aria-label={`Variantele întrebării ${number}`} className="space-y-2">
          {check.options.map((text, i) => {
            const right = answered && i === check.correctIndex
            const wrong = answered && i === chosen && !right
            return (
              <button
                key={i}
                type="button"
                role="radio"
                aria-label={`Varianta ${optionLetter(i)}`}
                aria-checked={chosen === i}
                disabled={answered}
                onClick={() => {
                  setChosen(i)
                  track('LESSON_CHECK')
                }}
                className={cn(optionRowClass, 'w-full text-left disabled:cursor-default',
                  optionStateClass(right ? 'right' : wrong ? 'wrong' : 'idle', !answered))}
              >
                <span className="font-semibold">{optionLetter(i)})</span>
                <MathContent inline large>{text}</MathContent>
                {(right || wrong) && <OptionVerdict right={right} />}
              </button>
            )
          })}
        </div>
        {answered && (
          <VerdictPanel testId="lesson-check-verdict" right={chosen === check.correctIndex}
                        title={chosen === check.correctIndex ? 'Corect!' : `Nu chiar. Răspunsul corect e ${optionLetter(check.correctIndex)}).`}>
            {check.explanation && <MathContent>{check.explanation}</MathContent>}
          </VerdictPanel>
        )}
      </CardContent>
    </Card>
  )
}
