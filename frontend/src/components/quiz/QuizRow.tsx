import { Timer } from 'lucide-react'
import { InlineIcon } from '@/components/InlineIcon'
import { Link } from 'react-router-dom'
import { ListRow } from '@/components/ListCard'
import { QuizRowNumbers } from '@/components/quiz/QuizRowNumbers'
import { QuizStatusBadge } from '@/components/quiz/QuizStatusBadge'
import { RowMenu } from '@/components/RowMenu'
import { Button, buttonVariants } from '@/components/ui/button'
import type { QuizListSummary, QuizSummary } from '@/lib/api'
import { attemptsLabel } from '@/lib/attempts'
import { roCount } from '@/lib/format'

/** What the teacher can do with a test from its row. */
export type QuizRowActions = Record<
  'publish' | 'unpublish' | 'editDetails' | 'duplicate' | 'keepAsTemplate' | 'print' | 'toggleSharing' | 'goLive' | 'remove',
  (quiz: QuizSummary) => void
> & {
  /** Absent where there are no folders to move it to. */
  move?: (quiz: QuizSummary) => void
}

/** One test on the list: ONE main action (homework once published, else „Publică”) and the rest in a "⋯" menu. */
export function QuizRow({ quiz: q, summary, where, description, shared, checked, onToggle, actions }: {
  quiz: QuizSummary
  /** Its numbers; a row simply shows none if they could not be loaded. */
  summary: QuizListSummary | undefined
  /** The folder a search found it in, when it is not the open one. */
  where: string | null
  /** What it says about itself; null when it has nothing of its own to say. */
  description: string | null
  shared: boolean
  checked: boolean
  onToggle: () => void
  actions: QuizRowActions
}) {
  const taken = (summary?.papers ?? 0) > 0
  const toCheck = summary?.toCheck ?? 0
  return (
    <ListRow data-testid="quiz-row">
      <input
        type="checkbox"
        aria-label={`Selectează ${q.title}`}
        className="mt-1 size-4 shrink-0 self-start accent-primary"
        checked={checked}
        onChange={onToggle}
      />
      <div className="min-w-0 flex-1 basis-56 space-y-0.5">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Link to={`/admin/quizzes/${q.id}`} className="truncate font-medium hover:underline">
            {q.title}
          </Link>
          <QuizStatusBadge status={q.status} />
          {/* A wrong key marks every paper wrong: the warning sits on the row, not only on Statistici. */}
          {toCheck > 0 && (
            <Link
              to={`/admin/quizzes/${q.id}/stats`}
              data-testid="quiz-to-check"
              className="rounded-md bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning-foreground hover:underline"
            >
              {roCount(toCheck, 'răspuns', 'răspunsuri')} de verificat
            </Link>
          )}
        </p>
        {description && <p className="truncate text-sm text-muted-foreground">{description}</p>}
        {/* Who it is for and how it is doing share a line where they fit: the list is long. */}
        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-sm text-muted-foreground">
          <p className="max-w-full truncate" data-testid="quiz-audience">
            {where && `în ${where} · `}
            {q.schoolClassName ? `Clasa: ${q.schoolClassName}` : 'Toți elevii'}
            {q.classArchived && ' · în arhivă'}
            {q.timeLimitMinutes !== null && <> · <InlineIcon icon={Timer} />{q.timeLimitMinutes} min</>}
            {` · ${attemptsLabel(q.maxAttempts)}`}
            {q.practiceAllowed && ' · exersare permisă'}
          </p>
          {summary && <QuizRowNumbers summary={summary} />}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {(q.status === 'PUBLISHED' || taken) && (
          <Link
            to={`/admin/quizzes/${q.id}/stats`}
            data-testid="quiz-stats"
            className={buttonVariants({ size: 'sm', variant: 'ghost' })}
          >
            Statistici
          </Link>
        )}
        {q.classArchived ? (
          // nobody is left to give it to: one that was used is copied, a draft gets another class
          q.status === 'PUBLISHED' || taken
            ? <Button size="sm" variant="outline" onClick={() => actions.duplicate(q)}>Copiază</Button>
            : <Button size="sm" variant="outline" onClick={() => actions.editDetails(q)}>Alege clasa</Button>
        ) : q.status === 'PUBLISHED' ? (
          <Link to={`/admin/assignments?quizId=${q.id}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            Dă ca temă
          </Link>
        ) : (
          <Button size="sm" variant="outline" onClick={() => actions.publish(q)}>
            Publică
          </Button>
        )}
        <RowMenu
          label={`Mai multe acțiuni pentru ${q.title}`}
          items={[
            { label: 'Editează detaliile', onClick: () => actions.editDetails(q) },
            { label: 'Copiază', onClick: () => actions.duplicate(q) },
            ...(actions.move ? [{ label: 'Mută în folder', onClick: () => actions.move?.(q) }] : []),
            { label: 'Salvează ca șablon', onClick: () => actions.keepAsTemplate(q) },
            ...(q.classArchived ? []
              : [{ label: 'Tipărește', onClick: () => actions.print(q) }]),
            { label: shared ? 'Nu mai partaja cu școala' : 'Partajează cu școala', onClick: () => actions.toggleSharing(q) },
            ...(q.classArchived ? []
              : [{ label: 'Pornește la clasă', onClick: () => actions.goLive(q) }]),
            ...(q.status === 'PUBLISHED' ? [{ label: 'Depublică', onClick: () => actions.unpublish(q) }] : []),
            { label: 'Șterge', onClick: () => actions.remove(q), destructive: true },
          ]}
        />
      </div>
    </ListRow>
  )
}
