import type { ReactNode } from 'react'
import { MarkdownText } from '@/components/MarkdownText'
import { Button } from '@/components/ui/button'
import { enChapterDrawingUrl, type EnLessonPage } from '@/lib/api'
import { useInTurns } from '@/lib/useShown'
import { cn } from '@/lib/utils'

/**
 * The book's pages of a chapter, written out. They come in one after another: fourteen pages of formulas at once froze
 * a phone for seconds. A page a link names is there from the start, with the ones above it, so nothing moves it.
 */
export function LessonPages({ chapterId, pages, linkedPage, photoUrl, photoIndexOf, onOpenPhoto, reviewOf }: {
  chapterId: number
  pages: EnLessonPage[]
  linkedPage: number | null
  photoUrl?: (photoId: number) => string
  /** The photo of the page among the chapter's photos; -1 = it has none. */
  photoIndexOf: (photoId: number) => number
  onOpenPhoto: (index: number) => void
  /** What the teacher still has to check on the page. */
  reviewOf: (page: EnLessonPage) => ReactNode
}) {
  const linkedAt = pages.findIndex((p) => p.photoId === linkedPage)
  const shown = useInTurns(pages.length, Math.max(linkedAt + 1, 1))
  return (
    <div className="space-y-8" aria-busy={shown < pages.length}>
      {pages.slice(0, shown).map((written) => {
        const index = photoIndexOf(written.photoId)
        const linked = written.photoId === linkedPage
        return (
          <article
            key={written.photoId}
            id={`pagina-${written.photoId}`}
            data-testid={`lesson-page-${written.photoId}`}
            data-linked={linked || undefined}
            className={cn('scroll-mt-20 space-y-2 border-t pt-4', linked && 'rounded-lg bg-warning/10 px-3 ring-2 ring-warning/60')}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {written.bookPage !== null ? `Pagina ${written.bookPage} din carte` : ''}
              </span>
              {index >= 0 && (
                <Button size="sm" variant="ghost" onClick={() => onOpenPhoto(index)}>Vezi pagina din carte</Button>
              )}
            </div>
            {reviewOf(written)}
            <MarkdownText photoUrl={photoUrl} drawingUrl={(id) => enChapterDrawingUrl(chapterId, id)} headingLevel={3}>
              {written.markdown}
            </MarkdownText>
          </article>
        )
      })}
    </div>
  )
}
