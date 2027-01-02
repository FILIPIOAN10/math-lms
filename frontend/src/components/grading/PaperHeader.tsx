import { Link } from 'react-router-dom'
import { AttemptStatusBadge } from '@/components/AttemptStatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { AdminAttemptDetail } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { correctedLine, scoreLine } from '@/lib/grades'

/** Whose paper is open, how it was written and how many points it has so far. */
export function PaperHeader({ paper, aiOn, granting, granted, onGrant, followUp, onFollowUp }: {
  paper: AdminAttemptDetail
  aiOn: boolean
  /** "+1 încercare" is on its way; `granted` says it was given. */
  granting: boolean
  granted: string | null
  onGrant: () => void
  /** The „Test asemănător” just made from this paper. */
  followUp: { text: string; quizId: number } | null
  onFollowUp: () => void
}) {
  const pointsSoFar = paper.items.reduce((sum, i) => sum + (i.awardedPoints ?? 0), 0)
  return (
    <Card>
      <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div>
          <p className="font-medium">{paper.studentName}</p>
          <p className="text-sm text-muted-foreground">Trimis: {formatDate(paper.submittedAt)}</p>
          {paper.paperVariant && (
            <p className="text-sm font-medium" data-testid="paper-variant">Pe hârtie · Varianta {paper.paperVariant}</p>
          )}
          {paper.focusLostCount != null && (
            <p data-testid="focus-lost-count" className="text-sm text-muted-foreground">
              {paper.focusLostCount === 0
                ? 'Nu a ieșit din test cât a lucrat.'
                : `A ieșit din test ${paper.focusLostCount === 1 ? 'o dată' : `de ${paper.focusLostCount} ori`} cât a lucrat.`}
            </p>
          )}
          {paper.attemptsAllowed !== null && (
            <p data-testid="attempts-line" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              Încercări: {paper.attemptsUsed} din {paper.attemptsAllowed}
              <Button
                size="sm"
                variant="outline"
                aria-label={`+1 încercare pentru ${paper.studentName}`}
                disabled={granting}
                onClick={onGrant}
              >
                +1 încercare
              </Button>
            </p>
          )}
          {granted && <p role="status" className="text-sm text-success-foreground">{granted}</p>}
          {followUp && (
            <p role="status" data-testid="follow-up-done" className="text-sm text-success-foreground">
              {followUp.text}{' '}
              <Link className="underline" to={`/admin/quizzes/${followUp.quizId}/preview`}>Vezi testul</Link>
            </p>
          )}
          {paper.status === 'SUBMITTED' && (
            <p className="text-xs text-muted-foreground touch:hidden">
              Din tastatură: <kbd className="rounded border px-1 font-mono">0–9</kbd> dă punctajul și trece la
              următorul, săgețile îl schimbă{aiOn && <>, <kbd className="rounded border px-1 font-mono">Enter</kbd> ia
              propunerea AI</>}, <kbd className="rounded border px-1 font-mono">N</kbd> /{' '}
              <kbd className="rounded border px-1 font-mono">P</kbd> lucrarea următoare / dinainte.
            </p>
          )}
        </div>
        <div className="flex items-center gap-3">
          {paper.status === 'GRADED' && paper.items.some((i) => i.points > 0 && (i.awardedPoints ?? 0) < i.points) && (
            <Button size="sm" variant="outline" onClick={onFollowUp}
                    title="Un test doar pentru acest elev, cu întrebări asemănătoare celor greșite (fără AI)">
              Test asemănător
            </Button>
          )}
          <AttemptStatusBadge status={paper.status} />
          <span className="text-sm">
            {paper.status === 'GRADED' && paper.score !== null
              ? scoreLine(paper.score, paper.maxScore) + correctedLine(paper.correctedScore, paper.maxScore)
              : `${pointsSoFar} / ${paper.maxScore} p`}
          </span>
        </div>
      </CardContent>
    </Card>
  )
}
