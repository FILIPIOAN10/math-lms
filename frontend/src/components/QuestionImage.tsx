import { useState } from 'react'
import { PhotoViewer } from '@/components/PhotoViewer'
import { Button } from '@/components/ui/button'
import { questionImageUrl } from '@/lib/api'
import { cn } from '@/lib/utils'

/**
 * A picture shown inside a page (a question's figure, a worked example's drawing), centred under its text whatever its
 * width, so the teacher need not crop it to the pixel. A click opens it large on the same page - the question stays
 * where it was - and the viewer still has "Tab nou" for whoever wants it apart. One that does not load says so and can
 * be asked for again: without it a question may be impossible, and a broken image looks like one without a figure.
 */
export function ZoomableImage({
  src,
  alt,
  testId,
  imgClassName = 'max-h-80',
  className,
  onLoad,
  onError,
}: {
  src: string
  alt: string
  testId?: string
  imgClassName?: string
  className?: string
  onLoad?: () => void
  /** The caller shows the failure its own way. */
  onError?: () => void
}) {
  const [open, setOpen] = useState(false)
  // By address: another picture in the same place starts afresh.
  const [failed, setFailed] = useState<string | null>(null)
  const [retried, setRetried] = useState<string | null>(null)
  if (failed === src) {
    return (
      <div role="alert" data-testid="image-failed"
           className={cn('mx-auto flex w-fit max-w-full flex-wrap items-center justify-center gap-2 rounded-lg border border-dashed border-input bg-card px-4 py-3 text-sm', className)}>
        <span>
          {alt} nu s-a încărcat.
          {retried === src && ' Dacă internetul merge, imaginea lipsește de pe server.'}
        </span>
        <Button type="button" size="sm" variant="outline" onClick={() => { setRetried(src); setFailed(null) }}>
          Încarcă din nou
        </Button>
      </div>
    )
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Apasă ca s-o vezi mare"
        className={cn(
          'mx-auto block w-fit max-w-full cursor-zoom-in rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
          className,
        )}
      >
        <img src={src} alt={alt} data-testid={testId} onLoad={onLoad} onError={onError ?? (() => setFailed(src))}
          className={cn('max-w-full rounded-lg border bg-white object-contain', imgClassName)} />
      </button>
      <PhotoViewer
        urls={[src]}
        alt={() => alt}
        title={() => alt}
        index={open ? 0 : null}
        onIndexChange={() => undefined}
        onClose={() => setOpen(false)}
      />
    </>
  )
}

/** The picture under a question's statement (EN Subiectul II figures), wherever the question is shown. Nothing when the question has none. */
export function QuestionImage({ itemId, image, className }: { itemId: number; image?: string | null; className?: string }) {
  if (!image) return null
  return (
    <ZoomableImage src={questionImageUrl(itemId, image)} alt="Figura întrebării" testId="question-image" className={className} />
  )
}
