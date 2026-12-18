import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { CommentPreview } from '@/components/grading/CommentPreview'
import {
  commentOnAttempt,
  type AdminAttemptDetail,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useAutosave, type SaveStatus } from '@/lib/useAutosave'

/** Same limit as the server (V20 columns). */
const MAX_COMMENT = 2000

/**
 * One comment for the whole paper, saved when the teacher leaves the box. Open while grading AND after: an all-grilă
 * test is graded the moment it is handed in, and the teacher may still want to say something about it.
 */
export function OverallComment({
  attempt,
  registerFlush,
  onStatus,
}: {
  attempt: AdminAttemptDetail
  registerFlush: (flush: (() => Promise<boolean>) | null) => void
  onStatus: (status: SaveStatus) => void
}) {
  const id = useId()
  const { value, setValue, status, error, flush } = useAutosave<string>(
    attempt.teacherComment ?? '',
    (comment) => commentOnAttempt(attempt.attemptId, comment.trim()),
    { equals: (a, b) => a.trim() === b.trim(), isReady: () => true },
  )
  const register = useRef(registerFlush)
  const report = useRef(onStatus)
  useLayoutEffect(() => {
    register.current = registerFlush
    report.current = onStatus
  })
  useEffect(() => {
    register.current(flush)
    return () => register.current(null)
  }, [flush])
  useEffect(() => report.current(status), [status])

  return (
    <Card>
      <CardContent className="space-y-2 py-4">
        <label htmlFor={id} className="text-sm font-medium">Comentariu pentru toată lucrarea (opțional)</label>
        <Textarea
          id={id}
          data-grading-comment
          value={value}
          maxLength={MAX_COMMENT}
          onChange={(e) => setValue(e.target.value)}
          onBlur={() => void flush()}
          placeholder="Îl văd elevul și părintele, împreună cu rezultatul. Se salvează singur."
        />
        <CommentPreview text={value} />
        <p role="status" className="text-sm">
          {status === 'saving' && <span className="text-muted-foreground">Se salvează…</span>}
          {status === 'saved' && <span className="text-success-foreground">✓ Comentariu salvat</span>}
          {status === 'error' && (
            <span className="text-destructive">
              Nesalvat: {errorMessage(error)}{' '}
              <Button type="button" size="xs" variant="outline" onClick={() => void flush()}>Reîncearcă</Button>
            </span>
          )}
        </p>
      </CardContent>
    </Card>
  )
}
