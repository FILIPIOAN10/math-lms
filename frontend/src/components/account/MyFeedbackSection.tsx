import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { HomeSection } from '@/components/home/HomeBits'
import { formatDate } from '@/lib/format'
import { useMyFeedback } from '@/lib/queries'

/** „Părerile mele”: what this person wrote with „Spune-ne ce nu merge” and the admin's answers. Not there until they wrote. */
export function MyFeedbackSection() {
  const messages = useMyFeedback().data
  const { hash } = useLocation()
  const ref = useRef<HTMLDivElement>(null)
  const shown = !!messages?.length
  // The bell's link to an answer ends in #pareri; the section only exists once the messages arrived.
  useEffect(() => {
    if (shown && hash === '#pareri') ref.current?.scrollIntoView?.({ block: 'start' })
  }, [shown, hash])

  if (!shown) return null
  return (
    <div id="pareri" ref={ref} className="scroll-mt-20">
      <HomeSection title="Părerile mele">
        <Card>
          <CardContent className="py-2">
            <ul className="divide-y">
              {messages.map((m) => (
                <li key={m.id} data-testid="my-feedback" className="space-y-2 py-3 text-sm">
                  <p className="break-words whitespace-pre-wrap">{m.message}</p>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    {formatDate(m.createdAt)}
                    <Badge variant="secondary">{m.status === 'RESOLVED' ? 'Rezolvat' : 'Trimis'}</Badge>
                  </p>
                  {m.reply && (
                    <div className="rounded-lg bg-muted p-3">
                      <p className="text-xs text-muted-foreground">Răspuns{m.repliedAt && ` · ${formatDate(m.repliedAt)}`}</p>
                      <p className="break-words whitespace-pre-wrap">{m.reply}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </HomeSection>
    </div>
  )
}
