import { useState } from 'react'
import { Link } from 'react-router-dom'
import { MathContent } from '@/components/MathContent'
import { VideoLink } from '@/components/VideoLink'
import { MistakeNote } from '@/components/MistakeNote'
import { PhotoViewer } from '@/components/PhotoViewer'
import { RetryPanel } from '@/components/mistakes/RetryPanel'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import {
  attemptPhotoUrl,
  ownPhotoUrl,
  questionImageUrl,
  saveMistakeNote,
  type MistakeEntry,
  type MistakeRetryResult,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { letterOf, sourceLabel, streakLine, studentAnswerOf } from '@/lib/mistakeNotebook'
import { toast } from '@/lib/toast'
import { cn } from '@/lib/utils'

/**
 * One mistake: the question, the student's answer, the key (only once no retake of the test is left), the teacher's
 * comment, the note on the wrong option, the student's own note and „Reîncearcă”. {@code readOnly}: the teacher's view
 * and the printed notebook (no buttons).
 */
export function MistakeCard({
  entry,
  readOnly = false,
  teacherView = false,
  onChanged,
}: {
  entry: MistakeEntry
  readOnly?: boolean
  teacherView?: boolean
  onChanged?: (result: MistakeRetryResult) => void
}) {
  const [retrying, setRetrying] = useState(false)
  const [editing, setEditing] = useState(false)
  const [note, setNote] = useState(entry.studentNote ?? '')
  const [savedNote, setSavedNote] = useState(entry.studentNote)
  const [photo, setPhoto] = useState<number | null>(null)
  const answer = studentAnswerOf(entry)
  const photoUrls = entry.attemptId === null ? [] : entry.photoIds.map((id) =>
    teacherView ? attemptPhotoUrl(entry.attemptId!, entry.itemId, id) : ownPhotoUrl(entry.attemptId!, entry.itemId, id))

  const [savingNote, setSavingNote] = useState(false)
  async function saveNote() {
    if (savingNote) return
    setSavingNote(true)
    try {
      await saveMistakeNote(entry.id, note)
      setSavedNote(note.trim() || null)
      setEditing(false)
      toast({ message: 'Nota a fost salvată.', tone: 'success' })
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
    } finally {
      setSavingNote(false)
    }
  }

  return (
    <Card data-testid="mistake-card" className="mistake-card break-inside-avoid">
      <CardContent className="space-y-3 pt-4">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant="outline">{sourceLabel(entry.source)}</Badge>
          <span>{entry.quizTitle}</span>
          <span className={cn('ml-auto font-medium', entry.learned ? 'text-success' : '')}>{streakLine(entry)}</span>
        </div>
        <MathContent speakable options={entry.options.map((o) => o.text)}>{entry.statement}</MathContent>
        {entry.image && (
          <img src={questionImageUrl(entry.itemId, entry.image)} alt="Figura întrebării" className="max-h-60" />
        )}
        {entry.type === 'SINGLE_CHOICE' && (
          <ol className="space-y-1 text-sm">
            {entry.options.map((o, i) => (
              <li
                key={o.id}
                className={cn(
                  'flex gap-2 rounded px-2 py-1',
                  o.correct === true && 'bg-success/10',
                  o.id === entry.selectedOptionId && o.correct !== true && 'bg-destructive/10',
                )}
              >
                <span className="font-semibold">{letterOf(i)}.</span>
                <MathContent inline>{o.text}</MathContent>
                {o.id === entry.selectedOptionId && <span className="ml-auto text-xs">răspunsul tău</span>}
                {o.correct === true && <span className="ml-auto text-xs text-success">corect</span>}
              </li>
            ))}
          </ol>
        )}
        {answer && entry.type !== 'SINGLE_CHOICE' && <p className="text-sm" data-testid="mistake-answer">{answer}</p>}
        {photoUrls.length > 0 && (
          <div className="flex flex-wrap gap-2 print:hidden">
            {photoUrls.map((url, i) => (
              <button key={url} type="button" onClick={() => setPhoto(i)} className="rounded border">
                <img src={url} alt={`Pagina ${i + 1} a rezolvării tale`} className="h-20 w-auto" />
              </button>
            ))}
          </div>
        )}
        {photo !== null && (
          <PhotoViewer urls={photoUrls} alt={(page) => `Pagina ${page} a rezolvării`} index={photo}
                       onIndexChange={setPhoto} onClose={() => setPhoto(null)} />
        )}

        {entry.keyHidden ? (
          <p className="rounded bg-muted p-2 text-sm text-muted-foreground" data-testid="key-hidden">
            Rezolvarea apare după ultima încercare a testului.
          </p>
        ) : (
          <>
            {entry.correctNumeric && (
              <p className="text-sm">Răspunsul corect: <MathContent inline>{entry.correctNumeric}</MathContent></p>
            )}
            {entry.solution && (
              <div className="rounded-lg border-l-4 border-success bg-success/5 p-2 text-sm" data-testid="mistake-solution">
                <p className="text-xs font-medium">Rezolvarea</p>
                <MathContent>{entry.solution}</MathContent>
              </div>
            )}
            {entry.parts.filter((p) => p.solution).map((p) => (
              <div key={p.id} className="text-sm">
                <span className="font-semibold">{p.label}) ({p.points}p)</span>{' '}
                <MathContent inline>{p.solution!}</MathContent>
              </div>
            ))}
            <VideoLink videoId={entry.videoId} />
          </>
        )}
        {entry.teacherComment && (
          <p className="rounded bg-muted p-2 text-sm"><span className="font-medium">Profesorul: </span>{entry.teacherComment}</p>
        )}
        {entry.mistakeNote && <MistakeNote text={entry.mistakeNote} />}

        {savedNote && !editing && (
          <p className="text-sm italic" data-testid="student-note">Nota mea: {savedNote}</p>
        )}
        {!readOnly && editing && (
          <div className="space-y-2 print:hidden">
            <Textarea
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
              aria-label="Unde am greșit"
              placeholder="Unde am greșit? (ex.: am uitat să schimb semnul)"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={saveNote} disabled={savingNote}>Salvează nota</Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Renunță</Button>
            </div>
          </div>
        )}

        {!readOnly && (
          <div className="flex flex-wrap gap-2 print:hidden">
            {!entry.keyHidden && !retrying && (
              <Button size="sm" onClick={() => setRetrying(true)} data-testid="mistake-retry">Reîncearcă</Button>
            )}
            {!editing && (
              <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
                {savedNote ? 'Schimbă nota' : 'Adaugă o notă'}
              </Button>
            )}
            {entry.chapter && (
              <Link to={`/capitole/${entry.chapter.id}`} className={buttonVariants({ size: 'sm', variant: 'outline' })}>
                Lecția {entry.chapter.code}
              </Link>
            )}
          </div>
        )}
        {retrying && <RetryPanel mistakeId={entry.id} onDone={(r) => onChanged?.(r)} />}
      </CardContent>
    </Card>
  )
}
