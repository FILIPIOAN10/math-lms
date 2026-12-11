import { Page } from '@/components/Page'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { MathContent } from '@/components/MathContent'
import { PageHeader } from '@/components/PageHeader'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { answerFormulaDrill, type FormulaEntry } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useFormulaDrill } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { toast } from '@/lib/toast'
import { usePageTitle } from '@/lib/usePageTitle'

/** „Repetă” (6.5): the name on the front, the formula on the back; „Nu știu” brings it back tomorrow. */
export function FormulaDrillPage() {
  usePageTitle('Repetă formulele')
  const client = useAppQueryClient()
  // today's cards, read once: each answer takes the first one off (the server would not give it again today)
  const drill = useFormulaDrill()
  const cards = drill.data
  const error = drill.error ? errorMessage(drill.error) : null
  const [turned, setTurned] = useState(false)
  const [busy, setBusy] = useState(false)

  if (error) return <Page width="read"><ErrorState message={error} /></Page>
  if (!cards) return <Page width="read"><LoadingCards /></Page>

  const card = cards[0]

  async function answer(known: boolean) {
    if (!card) return
    setBusy(true)
    try {
      await answerFormulaDrill(card.id, known)
      client.setQueryData<FormulaEntry[]>(queryKeys.formulas.drill(), (list) => (list ?? []).slice(1))
      setTurned(false)
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Page width="read">
      <PageHeader title="Repetă formulele" description={card ? `${cards.length} rămase azi` : undefined} />
      {!card ? (
        <Card>
          <CardContent className="space-y-3 py-6">
            <p className="font-medium">Gata pe azi!</p>
            <p className="text-sm text-muted-foreground">Formulele pe care le știi revin peste câteva zile, celelalte mâine.</p>
            <Link to="/fisa-formule" className={buttonVariants({ variant: 'outline' })}>Înapoi la fișă</Link>
          </CardContent>
        </Card>
      ) : (
        <Card data-testid="formula-card-drill">
          <CardContent className="space-y-4 py-6 text-center">
            {card.chapterCode && <p className="text-xs text-muted-foreground">{card.chapterCode} · {card.chapterTitle}</p>}
            <p className="text-xl font-semibold">{card.name}</p>
            {turned ? (
              <>
                <div className="rounded-md bg-muted p-3"><MathContent large>{card.latex}</MathContent></div>
                {card.note && <p className="text-sm text-muted-foreground">{card.note}</p>}
                <div className="flex justify-center gap-2">
                  <Button variant="outline" onClick={() => answer(false)} disabled={busy}>Nu știu</Button>
                  <Button onClick={() => answer(true)} disabled={busy}>Știu</Button>
                </div>
              </>
            ) : (
              <Button onClick={() => setTurned(true)}>Arată formula</Button>
            )}
          </CardContent>
        </Card>
      )}
    </Page>
  )
}
