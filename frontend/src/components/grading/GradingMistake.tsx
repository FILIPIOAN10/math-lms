import { MisconceptionTagSelect } from '@/components/misconceptions/MisconceptionTag'
import { MistakeEditor } from '@/components/MistakeEditor'
import { type AdminItemReview, type OptionStat, type TutorLessonLink } from '@/lib/api'
import { useOptionTagging } from '@/lib/useMisconceptionTagging'

/**
 * „De ce e greșit” under a wrong grilă of the paper being marked: what the student reads about the option they chose,
 * and the place to write it when it is missing - most of all when students asked „De ce am greșit?” about it. The
 * explanation belongs to the option, so it reaches every student who chose it, on this test and later ones. Under it,
 * the typical mistake of the catalogue the option gives away (V118), tagged here as on the test's statistics.
 */
export function GradingMistake({ item, aiOn, tutorOn, onSaved, onTagged }: {
  item: AdminItemReview
  aiOn: boolean
  tutorOn: boolean
  onSaved: (mistake: string, lesson: TutorLessonLink | null) => void
  /** The option now gives away this typical mistake (null = none): the paper shows it. */
  onTagged: (misconceptionId: number | null) => void
}) {
  const optionId = item.selectedOptionId ?? null
  // the catalogue is asked for only under a wrong grilă; the select stays away while it is missing
  const tagging = useOptionTagging(
    optionId !== null && item.misconceptionId != null ? { [optionId]: item.misconceptionId } : {},
    (_optionId, misconceptionId) => onTagged(misconceptionId),
    optionId !== null,
  )
  if (optionId === null) return null
  const requests = item.explanationRequests ?? 0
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
          ? 'space-y-1.5 rounded-lg border border-warning/50 bg-warning/10 px-3 py-2'
          : 'space-y-1.5 rounded-lg border px-3 py-2'
      }
    >
      <p className="text-xs font-medium text-muted-foreground">
        De ce e greșit „{item.selectedOptionLetter})”
        {/* the editor itself says how many asked */}
        {item.mistake ? ' — elevii care l-au ales văd:' : requests > 0 ? '' : ' — încă fără explicație'}
      </p>
      <MistakeEditor
        // a new paper, or a saved text, starts the editor again from what the server has
        key={`${optionId}-${item.mistake ?? ''}`}
        option={option}
        aiOn={aiOn}
        tutorOn={tutorOn}
        onSaved={onSaved}
      />
      {tagging && <MisconceptionTagSelect key={optionId} option={option} tagging={tagging} />}
    </div>
  )
}
