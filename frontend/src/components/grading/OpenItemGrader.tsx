import { MathContent } from '@/components/MathContent'
import { PhotoPages } from '@/components/PhotoPages'
import { VoiceNote } from '@/components/grading/VoiceNote'
import { ItemGradeForm } from '@/components/grading/ItemGradeForm'
import {
  attemptPhotoUrl,
  gradeOpenItem,
  gradeOpenItemParts,
  savePhotoInk,
  type AdminAttemptDetail,
  type AiProposal,
  type AdminItemReview,
} from '@/lib/api'
import { type SaveStatus } from '@/lib/useAutosave'
import { gradedItem, hasParts, partsPayload } from '@/lib/grading'
import type { Stroke } from '@/lib/ink'
import { inkOf } from '@/lib/photoInk'
import { type SnippetBank } from '@/lib/useCommentSnippets'
import { cn } from '@/lib/utils'

/**
 * The student's photo on the left, barem and points on the right, on a wide screen: the teacher reads the solution and
 * scores it without scrolling between the two. The photo stays in view while the right column scrolls. On a phone
 * they stack, photo first.
 */
export function OpenItemGrader({
  attempt,
  item,
  bank,
  autoFocus,
  onGraded,
  registerFlush,
  onStatus,
  aiOn,
  aiProposal,
  onRequestAiProposal,
  onWritten,
  registerInkFlush,
  onInkStatus,
  onSpoken,
  registerVoiceFlush,
  onVoiceStatus,
}: {
  attempt: AdminAttemptDetail
  item: AdminItemReview
  bank: SnippetBank
  /** The first answer still without points: the keyboard starts here. */
  autoFocus: boolean
  aiOn: boolean
  aiProposal: AiProposal | null
  onRequestAiProposal: () => void
  /** The answer as graded once the server accepted it, to update the page without fetching the paper again. */
  onGraded: (item: AdminItemReview) => void
  registerFlush: (flush: (() => Promise<boolean>) | null) => void
  onStatus: (status: SaveStatus) => void
  /** „Scrie pe poză”: what is now on a photo, and how its saving stands. */
  onWritten: (photoId: number, strokes: Stroke[]) => void
  registerInkFlush: (photoId: number, flush: (() => Promise<boolean>) | null) => void
  onInkStatus: (photoId: number, status: SaveStatus) => void
  /** „Comentariu vocal”: whether the answer has one now, and how its saving stands. */
  onSpoken: (recorded: boolean) => void
  registerVoiceFlush: (flush: (() => Promise<boolean>) | null) => void
  onVoiceStatus: (status: SaveStatus) => void
}) {
  const hasPhotos = item.photoIds.length > 0
  return (
    <div data-testid="grade-split" className={cn('space-y-3', hasPhotos && 'lg:grid lg:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)] lg:items-start lg:gap-6 lg:space-y-0')}>
      <div className={cn(hasPhotos && 'lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto')}>
        {hasPhotos ? (
          <PhotoPages
            stacked
            urls={item.photoIds.map((photoId) => attemptPhotoUrl(attempt.attemptId, item.itemId, photoId))}
            alt={(page) => `Rezolvarea trimisă de elev, pagina ${page} din ${item.photoIds.length}`}
            ink={inkOf(item)}
            writing={attempt.status !== 'SUBMITTED' ? undefined : {
              save: async (index, strokes) => {
                await savePhotoInk(attempt.attemptId, item.itemId, item.photoIds[index], strokes)
                onWritten(item.photoIds[index], strokes)
              },
              registerFlush: (index, flush) => registerInkFlush(item.photoIds[index], flush),
              onStatus: (index, status) => onInkStatus(item.photoIds[index], status),
            }}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Elevul nu a trimis nicio poză.</p>
        )}
      </div>

      <div className="min-w-0 space-y-3">
        {item.barem && (
          <div className="rounded-lg bg-muted p-3 text-sm">
            <p className="mb-1 font-medium">Barem</p>
            <MathContent>{item.barem}</MathContent>
          </div>
        )}

        <ItemGradeForm
          item={item}
          readOnly={attempt.status !== 'SUBMITTED'}
          bank={bank}
          autoFocus={autoFocus}
          registerFlush={registerFlush}
          onStatus={onStatus}
          aiOn={aiOn}
          aiProposal={aiProposal}
          onRequestAiProposal={onRequestAiProposal}
          voiceNote={(
            <VoiceNote
              attemptId={attempt.attemptId}
              itemId={item.itemId}
              recorded={item.teacherAudio ?? false}
              readOnly={attempt.status !== 'SUBMITTED'}
              onChange={onSpoken}
              registerFlush={registerVoiceFlush}
              onStatus={onVoiceStatus}
            />
          )}
          save={async (grade) => {
            const comment = grade.comment.trim() === '' ? null : grade.comment.trim()
            if (hasParts(item)) {
              await gradeOpenItemParts(attempt.attemptId, item.itemId, partsPayload(item, grade), comment)
            } else {
              await gradeOpenItem(attempt.attemptId, item.itemId, grade.points!, comment)
            }
            onGraded(gradedItem(item, grade))
          }}
        />
      </div>
    </div>
  )
}
