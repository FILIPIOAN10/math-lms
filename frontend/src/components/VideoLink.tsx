import { useState } from 'react'
import { Play } from 'lucide-react'
import { Button } from '@/components/ui/button'

/**
 * „Vezi explicația video”: the teacher's YouTube clip. YouTube hears of the student only when they ask for the clip:
 * until the button is pressed the page holds no frame, no picture and no script of theirs. The address is built here
 * from the clip's id, the only thing the server keeps.
 */
export function VideoLink({ videoId, label = 'Vezi explicația video' }: { videoId: string | null | undefined; label?: string }) {
  const [open, setOpen] = useState(false)
  if (!videoId) return null
  if (!open) {
    return (
      <Button variant="outline" size="sm" data-testid="video-open" onClick={() => setOpen(true)}>
        <Play aria-hidden="true" /> {label}
      </Button>
    )
  }
  return (
    <iframe
      data-testid="video-frame"
      title="Explicația video"
      src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}`}
      className="aspect-video w-full max-w-2xl rounded-lg border"
      allow="fullscreen; encrypted-media; picture-in-picture"
      allowFullScreen
      referrerPolicy="strict-origin-when-cross-origin"
    />
  )
}
