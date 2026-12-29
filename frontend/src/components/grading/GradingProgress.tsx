import { Progress } from '@/components/ui/progress'

/** "3 din 12 corectate": the papers finalised since the page opened, with those still waiting. */
export function GradingProgress({ done, waiting }: { done: number; waiting: number }) {
  return (
    <div data-testid="grading-progress" className="min-w-48 flex-1 space-y-1">
      <p className="text-sm text-muted-foreground">
        <span className="font-medium text-foreground">{done} din {done + waiting}</span> corectate
      </p>
      <Progress
        value={done}
        max={done + waiting}
        label="Lucrări corectate"
        valueText={`${done} din ${done + waiting}`}
        tone={waiting === 0 ? 'success' : 'primary'}
      />
    </div>
  )
}
