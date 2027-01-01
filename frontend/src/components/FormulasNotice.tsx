import { useSyncExternalStore } from 'react'
import { Button } from '@/components/ui/button'
import { formulasMissing, subscribeToFormulas } from '@/lib/katex'

/** Over any page whose formulas show as source ($\frac{1}{2}$) because KaTeX did not load: says it, and how to fix it. */
export function FormulasNotice() {
  const missing = useSyncExternalStore(subscribeToFormulas, formulasMissing)
  if (!missing) return null
  return (
    // above the bar at the bottom of a test
    <div role="alert" data-testid="formulas-notice"
      className="fixed inset-x-3 bottom-24 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-lg border border-warning/60 bg-background px-3 py-2 text-sm shadow-lg print:hidden">
      <p>Formulele nu s-au încărcat. Reîncarcă pagina ca să le vezi.</p>
      <Button size="sm" onClick={() => window.location.reload()}>Reîncarcă</Button>
    </div>
  )
}
