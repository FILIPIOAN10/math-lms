import { Camera, Image as ImageIcon, PenLine } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { MathContent } from '@/components/MathContent'
import { RevisionNote } from '@/components/RevisionNote'
import { MAX_PHOTOS, ownPhotoUrl, type AnswerFeedback } from '@/lib/api'
import { baremLessons } from '@/lib/enChapters'
import { roCount } from '@/lib/format'
import { PHOTO_PROBLEM_TEXT, type PhotoProblem } from '@/lib/photoCheck'
import { cn } from '@/lib/utils'

/**
 * A button that opens the file picker - with `capture`, the phone's camera directly (S2). The input sits inside the
 * label (visually hidden but focusable), so the whole button is the click target and the keyboard focus ring.
 */
function PhotoPicker({
  testId,
  capture = false,
  primary,
  disabled,
  onPick,
  children,
}: {
  testId: string
  capture?: boolean
  primary: boolean
  disabled: boolean
  onPick: (file: File) => void
  children: ReactNode
}) {
  return (
    <label
      className={cn(
        buttonVariants({ variant: primary ? 'default' : 'outline' }),
        'h-10 cursor-pointer px-4 has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
        disabled && 'pointer-events-none opacity-50',
      )}
    >
      <input
        type="file"
        className="sr-only"
        data-testid={testId}
        accept="image/*"
        capture={capture ? 'environment' : undefined}
        disabled={disabled}
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onPick(file)
          e.target.value = '' // lets the student pick the same file again after an error
        }}
      />
      {children}
    </label>
  )
}

/**
 * An open problem's answer: the photographed (or drawn) pages of the solution, in order, up to MAX_PHOTOS - each one
 * large on a click and removable - the camera, gallery and "Scrie pe ecran" buttons, and in a practice the barem. Under
 * the pages, a note for each one that looks unreadable: it is sent already, and can be taken again or left as it is.
 */
export function ResponsePhotos({
  attemptId,
  itemId,
  label,
  pages,
  problems,
  busy,
  timeUp,
  feedback,
  onUpload,
  onRetake,
  onKeep,
  onRemove,
  onView,
  onInk,
}: {
  attemptId: number
  itemId: number
  /** The question's number ("3", "II.2"), for the alt texts. */
  label: string
  pages: number[]
  /** What looks wrong with a page, by photo id. */
  problems: Record<number, PhotoProblem>
  busy: boolean
  timeUp: boolean
  feedback: AnswerFeedback | undefined
  onUpload: (file: File) => void
  /** A new photo for the page `photoId`. */
  onRetake: (photoId: number, file: File) => void
  /** The page is fine as it is: its note goes away. */
  onKeep: (photoId: number) => void
  onRemove: (photoId: number) => void
  onView: (index: number) => void
  onInk: () => void
}) {
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">
        Rezolvă pe hârtie, apoi fotografiază rezolvarea și încarc-o aici — până la {MAX_PHOTOS} pagini, în ordine.
      </p>
      {pages.length > 0 && (
        <ul className="flex flex-wrap gap-3" aria-label={`Pozele tale pentru întrebarea ${label}`}>
          {pages.map((photoId, index) => (
            <li key={photoId} className="flex flex-col items-start gap-1" data-testid="item-photo-page">
              <button
                type="button"
                onClick={() => onView(index)}
                className="cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <img
                  src={ownPhotoUrl(attemptId, itemId, photoId)}
                  alt={`Pagina ${index + 1} a rezolvării, întrebarea ${label}`}
                  className="h-32 w-auto rounded-lg border bg-background object-contain"
                />
              </button>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                Pagina {index + 1}
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={busy || timeUp}
                  onClick={() => onRemove(photoId)}
                  aria-label={`Șterge pagina ${index + 1}`}
                >
                  Șterge
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {pages.map((photoId, index) => problems[photoId] && (
        <div key={photoId} role="alert" data-testid="item-photo-problem"
             className="space-y-2 rounded-lg border border-warning/40 bg-warning-soft p-3">
          <p>
            <span className="font-medium">Verifică pagina {index + 1}.</span> {PHOTO_PROBLEM_TEXT[problems[photoId]]}
          </p>
          <div className="flex flex-wrap gap-2">
            <PhotoPicker testId="item-photo-retake" capture primary disabled={busy || timeUp}
                         onPick={(file) => onRetake(photoId, file)}>
              <Camera aria-hidden="true" />
              <span>Refă poza</span>
            </PhotoPicker>
            <Button type="button" variant="outline" className="h-10 px-4" onClick={() => onKeep(photoId)}>Las-o așa</Button>
          </div>
        </div>
      ))}
      {pages.length < MAX_PHOTOS ? (
        <div className="flex flex-wrap gap-2">
          {/* On a phone `capture` opens the camera straight away; on a computer it is a file picker. */}
          <PhotoPicker
            testId="item-camera"
            capture
            primary={pages.length === 0}
            disabled={busy || timeUp}
            onPick={onUpload}
          >
            <Camera aria-hidden="true" />
            <span>Fă o poză</span>
          </PhotoPicker>
          <PhotoPicker
            testId="item-photo"
            primary={false}
            disabled={busy || timeUp}
            onPick={onUpload}
          >
            <ImageIcon aria-hidden="true" />
            <span>{pages.length > 0 ? 'Adaugă încă o pagină' : 'Alege o poză din galerie'}</span>
          </PhotoPicker>
          {/* 6.2: write the solution on the screen; each drawn page goes up like a photo. */}
          <Button
            type="button"
            variant="outline"
            className="h-10 px-4"
            data-testid="item-ink"
            disabled={busy || timeUp}
            onClick={onInk}
          >
            <PenLine aria-hidden="true" />
            <span>Scrie pe ecran</span>
          </Button>
        </div>
      ) : (
        <p className="text-muted-foreground">
          Ai {MAX_PHOTOS} pagini, cât se poate trimite. Șterge una ca să pui alta în locul ei.
        </p>
      )}
      {pages.length > 0 && (
        <p role="status" className="text-success-foreground">
          ✓ Poză încărcată · {roCount(pages.length, 'pagină trimisă', 'pagini trimise')}.
        </p>
      )}
      {feedback?.solution && (
        <div data-testid="item-feedback" className="space-y-1 rounded-lg bg-muted p-3">
          <p className="text-xs font-medium text-muted-foreground">Barem — compară-l cu rezolvarea ta</p>
          <MathContent>{feedback!.solution!}</MathContent>
        </div>
      )}
      {feedback && baremLessons(feedback!).map(({ chapter, parts }) => (
        <RevisionNote key={chapter.id} chapter={chapter} parts={parts} newTab />
      ))}
    </div>
  )
}
