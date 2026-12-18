import { type ReviewStatus } from '@/lib/api'
import { roCount } from '@/lib/format'

/**
 * One line about a student's daily review (E4): done today / how many questions are left / nothing due, plus the
 * streak. Read by a parent and the teacher, so it says what is counted ("7 întrebări", never a bare "7").
 * Nothing is shown before the student has any question in review.
 */
export function ReviewStatusLine({ review, testId }: { review: ReviewStatus | null; testId?: string }) {
  if (!review || review.totalCards === 0) return null
  return (
    <p data-testid={testId} className="text-sm">
      {review.remainingToday === 0 && review.doneToday > 0 ? (
        <span className="font-medium text-success-foreground">Recapitularea de azi: făcută ✓</span>
      ) : review.remainingToday > 0 ? (
        <span className="font-medium">
          Recapitularea de azi: mai are {roCount(review.remainingToday, 'întrebare', 'întrebări')}
        </span>
      ) : (
        <span className="text-muted-foreground">Recapitularea de azi: nimic de făcut</span>
      )}
      {review.streak > 0 && <span className="text-muted-foreground"> · seria {roCount(review.streak, 'zi', 'zile')}</span>}
    </p>
  )
}
