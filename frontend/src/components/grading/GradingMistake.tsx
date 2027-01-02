import { MistakeEditor } from '@/components/MistakeEditor'
import { type AdminItemReview, type OptionStat, type TutorLessonLink } from '@/lib/api'

/**
 * „De ce e greșit” under a wrong grilă of the paper being marked: what the student reads about the option they chose.
 * The place to write it shows only when students asked „De ce am greșit?” about it - otherwise the solution above says
 * enough. The explanation belongs to the option, so it reaches every student who chose it, on this test and later ones.
 */
export function GradingMistake({ item, aiOn, tutorOn, onSaved }: {
  item: AdminItemReview
  aiOn: boolean
  tutorOn: boolean
  onSaved: (mistake: string, lesson: TutorLessonLink | null) => void
}) {
  const optionId = item.selectedOptionId ?? null
  const requests = item.explanationRequests ?? 0
  if (optionId === null || (!item.mistake && requests === 0)) return null
  const option: OptionStat = {
    id: optionId,
    letter: item.selectedOptionLetter ?? '?',
    text: item.selectedOptionText ?? '',
    correct: false,
    chosen: 0,
    mistake: item.mistake ?? null,
    mistakeLesson: item.mistakeLesson ?? null,
    requests,
  }
  return (
    <div
      data-testid={`grading-mistake-${item.itemId}`}
      className={
        requests > 0 && !item.mistake
          ? 'space-y-1.5 rounded-lg border border-warning/50 bg-warning-soft px-3 py-2'
          : 'space-y-1.5 rounded-lg border px-3 py-2'
      }
    >
      <p className="text-xs font-medium text-muted-foreground">
        De ce e greșit „{item.selectedOptionLetter})”
        {/* the editor itself says how many asked */}
        {item.mistake ? ' — elevii care l-au ales văd:' : ''}
      </p>
      <MistakeEditor
        // a new paper, or a saved text, starts the editor again from what the server has
        key={`${optionId}-${item.mistake ?? ''}`}
        option={option}
        aiOn={aiOn}
        tutorOn={tutorOn}
        writeLabel="Scrie explicația"
        onSaved={onSaved}
      />
    </div>
  )
}
