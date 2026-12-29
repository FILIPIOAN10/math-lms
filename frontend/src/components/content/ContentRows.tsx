import { RowMenu } from '@/components/RowMenu'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

interface ContentRow {
  id: number
  title: string
  description: string | null
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
  onMoveUp?: () => void
  onMoveDown?: () => void
}

/** A class's books, or a book's chapters: open one, change it, move it or delete it. */
export function ContentRows({ rows }: { rows: ContentRow[] }) {
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <Card key={row.id} data-testid="content-row">
          <CardContent className="flex items-center justify-between gap-3 py-3">
            <div className="min-w-0">
              <p className="truncate font-medium">{row.title}</p>
              {row.description && <p className="truncate text-sm text-muted-foreground">{row.description}</p>}
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button size="sm" variant="outline" onClick={row.onOpen}>Deschide</Button>
              <RowMenu
                label={`Mai multe acțiuni pentru ${row.title}`}
                items={[
                  ...(row.onMoveUp ? [{ label: 'Mută mai sus', onClick: row.onMoveUp }] : []),
                  ...(row.onMoveDown ? [{ label: 'Mută mai jos', onClick: row.onMoveDown }] : []),
                  { label: 'Editează', onClick: row.onEdit },
                  { label: 'Șterge', destructive: true, onClick: row.onDelete },
                ]}
              />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
