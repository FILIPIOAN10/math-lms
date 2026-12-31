import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import type { Role } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { newsFor } from '@/lib/whatsNew'

/** „Ce e nou”: the news written for this role, newest first. */
export function WhatsNewDialog({ role, open, onClose }: { role: Role; open: boolean; onClose: () => void }) {
  const news = newsFor(role)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title="Ce e nou">
      {news.length === 0 && <p className="text-sm text-muted-foreground">Nimic nou deocamdată.</p>}
      <ul className="space-y-4">
        {news.map((item) => (
          <li key={item.id} className="text-sm">
            <p className="font-medium">{item.title}</p>
            <p>{item.text}</p>
            <p className="text-xs text-muted-foreground">{formatDate(item.date)}</p>
          </li>
        ))}
      </ul>
      <div className="mt-5 flex justify-end">
        <Button variant="outline" onClick={onClose}>Închide</Button>
      </div>
    </Dialog>
  )
}
