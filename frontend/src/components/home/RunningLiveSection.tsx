import { Radio } from 'lucide-react'
import { Link } from 'react-router-dom'
import { HomeSection } from '@/components/home/HomeBits'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { relativeTime } from '@/lib/format'
import { useRunningLive } from '@/lib/queries'
import { cn } from '@/lib/utils'

/**
 * A live test the teacher started and nobody ended: the way back to it once the projector's page was closed. Nothing
 * at all when none runs or the list cannot be read.
 */
export function RunningLiveSection() {
  const running = useRunningLive().data ?? []
  if (running.length === 0) return null
  return (
    <HomeSection title="Test live pornit">
      {running.map((live) => (
        <Link
          key={live.sessionId}
          to={`/admin/live/${live.sessionId}`}
          className="block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Card data-testid="running-live" className="hover-lift border-primary/30 bg-primary-soft">
            <CardContent className="flex flex-wrap items-start gap-3 py-3">
              <Radio aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
              <div className="min-w-0 flex-1 basis-56 space-y-0.5">
                <p className="truncate font-medium">{live.quizTitle}</p>
                <p className="text-sm">
                  {live.className} · pornit {relativeTime(live.startedAt)}. Continuă de unde a rămas sau încheie-l, ca
                  răspunsurile să intre în istoricul elevilor.
                </p>
              </div>
              <span className={cn(buttonVariants({ size: 'sm' }), 'shrink-0')}>Continuă</span>
            </CardContent>
          </Card>
        </Link>
      ))}
    </HomeSection>
  )
}
