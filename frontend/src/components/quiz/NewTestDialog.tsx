import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'

/** The ways to start a test, in one place; the photo import first, where the server reads photos. */
export function NewTestDialog({ open, onOpenChange, fromPhotos, onBlank, onTemplate, onSchool }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  fromPhotos: boolean
  onBlank: () => void
  onTemplate: () => void
  onSchool: () => void
}) {
  const choice = 'flex w-full flex-col items-start gap-0.5 rounded-lg border p-3 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
  const pick = (then: () => void) => () => { onOpenChange(false); then() }
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Test nou" description="Cum vrei să-l începi?">
      <div className="space-y-2">
        {fromPhotos && (
          <Link to="/admin/quizzes/ai-import" className={choice}>
            <span className="font-medium">Din poze (AI)</span>
            <span className="text-sm text-muted-foreground">Fotografiezi paginile din culegere; AI-ul scrie întrebările, tu le verifici.</span>
          </Link>
        )}
        <button type="button" className={choice} onClick={pick(onBlank)}>
          <span className="font-medium">Test gol</span>
          <span className="text-sm text-muted-foreground">Scrii tu întrebările, una câte una.</span>
        </button>
        <button type="button" className={choice} onClick={pick(onTemplate)}>
          <span className="font-medium">Din șablon</span>
          <span className="text-sm text-muted-foreground">Pornești de la un test salvat ca șablon.</span>
        </button>
        <button type="button" className={choice} onClick={pick(onSchool)}>
          <span className="font-medium">Ale școlii</span>
          <span className="text-sm text-muted-foreground">Copiezi un test pus în comun de colegii din școală.</span>
        </button>
      </div>
      <div className="flex justify-end pt-3">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Anulează</Button>
      </div>
    </Dialog>
  )
}
