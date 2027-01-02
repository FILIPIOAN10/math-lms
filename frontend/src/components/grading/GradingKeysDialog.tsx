import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Dialog } from '@/components/ui/dialog'
import { GRADING_KEY_GROUPS } from '@/lib/gradingKeys'

/** The grading keys by group (lib/gradingKeys); question by question leaves out the ones that only work on a paper. */
export function GradingKeysDialog({ open, onOpenChange, byItem }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  byItem: boolean
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Scurtături de tastatură">
      <div data-testid="grading-keys" className="space-y-4 text-sm">
        {GRADING_KEY_GROUPS.map((group) => (
          <section key={group.title}>
            <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</h3>
            <dl className="space-y-2">
              {group.keys.filter((k) => !byItem || !k.paperOnly).map(({ keys, what }) => (
                <div key={what} className="flex items-baseline gap-3">
                  <dt className="flex w-20 shrink-0 gap-1">
                    {keys.map((k) => <kbd key={k} className="rounded border bg-muted px-1.5 font-mono text-xs">{k}</kbd>)}
                  </dt>
                  <dd className="text-muted-foreground">{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="mt-5 flex justify-end">
        <Button variant="outline" onClick={() => onOpenChange(false)}>Închide</Button>
      </div>
    </Dialog>
  )
}

/** Opens the list of keys; „?” does the same. Not on a phone or a tablet, where there are no keys to press. */
export function GradingKeysButton({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <Button variant="ghost" size="sm" className={cn('touch:hidden', className)} onClick={onClick} aria-keyshortcuts="?">
      Scurtături <kbd className="rounded border px-1 font-mono text-xs">?</kbd>
    </Button>
  )
}
