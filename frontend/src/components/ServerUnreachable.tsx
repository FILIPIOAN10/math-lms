import { useState } from 'react'
import { AuthLayout } from '@/components/AuthLayout'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { User } from '@/lib/api'

/**
 * Instead of the app, when the first call to the server gets no answer (no internet, a restart during a deploy). The
 * session may be perfectly fine, so this must never look like being signed out: reloading in the middle of a test
 * lands here, and the test comes back at the same address once the server answers. `reader`: there is no internet at
 * all, but this device kept some formulas and lessons for this person, so the way to them is here.
 */
export function ServerUnreachable({ onRetry, reader = null }: { onRetry: () => Promise<void>; reader?: User | null }) {
  const [retrying, setRetrying] = useState(false)

  async function retry() {
    setRetrying(true)
    await onRetry()
    setRetrying(false)
  }

  return (
    <AuthLayout>
      <Card className="w-full max-w-sm" data-testid="server-unreachable">
        <CardHeader className="text-center">
          <CardTitle className="text-xl">Nu ne putem conecta la server</CardTitle>
          <CardDescription>Nu te-am deconectat, iar ce ai salvat rămâne salvat.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-center text-sm text-muted-foreground">
            Verifică internetul. Încercăm din nou singuri la câteva secunde.
          </p>
          <Button className="w-full" onClick={() => void retry()} disabled={retrying}>
            {retrying ? 'Se reîncearcă…' : 'Reîncearcă'}
          </Button>
          {reader && (
            <nav aria-label="Fără internet" className="flex flex-col gap-2 border-t pt-3">
              <p className="text-center text-sm text-muted-foreground">Fără internet poți citi ce ai deschis deja:</p>
              {/* Plain links: the app starts again at that address, from what this device kept. */}
              {reader.role === 'STUDENT' && (
                <a href="/fisa-formule" className={buttonVariants({ variant: 'outline' })}>Fișa mea de formule</a>
              )}
              <a href="/capitole" className={buttonVariants({ variant: 'outline' })}>Capitole EN</a>
              <a href="/dictionar" className={buttonVariants({ variant: 'outline' })}>Dicționar</a>
            </nav>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  )
}
