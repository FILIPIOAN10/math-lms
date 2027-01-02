import { useEffect, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { HomeSection } from '@/components/home/HomeBits'
import { useConfirm } from '@/components/useConfirm'
import { askLessonChanges, continueLessonRun, startLessonRun } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useLessonRun, useWrittenLesson } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'

const STEPS: Record<string, string> = {
  check: 'AI-ul verifică fiecare afirmație a lecției…',
  save: 'Se salvează ciorna…',
}

/**
 * „Scrie lecția cu AI”: starts the lesson flow of a chapter and follows it (write, check, save, wait for the teacher).
 * The draft itself is read and approved in WrittenLessonSection, below. Nothing shows while the flow is switched off,
 * nor over a text the teacher has corrected: a new lesson would replace it.
 */
export function LessonRunPanel({ chapterId, pollMs = 5000 }: { chapterId: number; pollMs?: number }) {
  const client = useAppQueryClient()
  const run = useLessonRun(chapterId, pollMs).data
  const lesson = useWrittenLesson(chapterId).data
  const { confirm, dialog } = useConfirm()
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const status = run?.status

  useEffect(() => {
    // the draft is saved (again): read it
    if (status === 'WAITING') void client.invalidateQueries({ queryKey: queryKeys.chapters.writtenLesson(chapterId) })
  }, [client, chapterId, status])

  if (!run?.enabled || lesson?.editedByTeacher) return null

  function send(action: () => Promise<void>, done?: () => void) {
    setBusy(true)
    setError(null)
    action()
      .then(done)
      .catch((e) => setError(errorMessage(e)))
      .finally(() => {
        setBusy(false)
        void client.invalidateQueries({ queryKey: queryKeys.chapters.lessonRun(chapterId) })
      })
  }

  async function start() {
    const agreed = await confirm({
      title: 'Scrii lecția cu AI?',
      body: 'Folosește modelul cel mai scump și durează câteva minute. '
        + (lesson?.exists ? 'Lecția de acum rămâne până e gata cea nouă; apoi e înlocuită, iar elevii n-o mai văd până o aprobi și o arăți din nou.'
          : 'Elevii n-o văd până o aprobi.'),
      confirmLabel: 'Scrie lecția',
    })
    if (agreed) send(() => startLessonRun(chapterId))
  }

  const working = status === 'QUEUED' || status === 'RUNNING'
  return (
    <HomeSection title="Lecție scrisă cu AI">
      {working && (
        <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
          {STEPS[run.step ?? ''] ?? 'AI-ul scrie lecția din paginile capitolului…'} Durează câteva minute; poți pleca din pagină.
        </p>
      )}
      {status === 'FAILED' && <p className="text-sm text-destructive">{run.error}</p>}
      {status === 'WAITING' && (
        <div className="space-y-2">
          <label htmlFor="lesson-remarks" className="block text-sm">
            Ciorna e mai jos: aprob-o sau scrie ce să schimbe AI-ul.
          </label>
          <Textarea id="lesson-remarks" value={remarks} maxLength={4000} rows={3} onChange={(e) => setRemarks(e.target.value)} />
        </div>
      )}
      {!working && (
        <div className="flex flex-wrap gap-2">
          {status === 'WAITING' && (
            <Button size="sm" disabled={busy || !remarks.trim()}
              onClick={() => send(() => askLessonChanges(chapterId, remarks.trim()), () => setRemarks(''))}>
              Trimite observațiile
            </Button>
          )}
          {status === 'FAILED' && (
            <Button size="sm" disabled={busy} onClick={() => send(() => continueLessonRun(chapterId))}>Continuă</Button>
          )}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void start()}>
            {status || lesson?.exists ? 'Scrie lecția de la capăt' : 'Scrie lecția cu AI'}
          </Button>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {dialog}
    </HomeSection>
  )
}
