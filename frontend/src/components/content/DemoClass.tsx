import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useConfirm } from '@/components/useConfirm'
import { createDemoClass, deleteDemoClass } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useRefresh } from '@/lib/queries'
import { toast } from '@/lib/toast'

/** For a teacher with no class yet: a class with made-up students and papers, to look around in. */
export function TryDemoClass() {
  const navigate = useNavigate()
  const refresh = useRefresh()
  const [working, setWorking] = useState(false)

  async function create() {
    setWorking(true)
    try {
      const demo = await createDemoClass()
      await refresh([]) // a class, a test and papers at once: every list is out of date
      void navigate(`/admin/classes/${demo.id}`)
    } catch (e) {
      toast({ tone: 'danger', message: errorMessage(e) })
      setWorking(false)
    }
  }

  return (
    <Card data-testid="try-demo-class">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <p className="font-medium">Vrei să vezi întâi cum arată?</p>
          <p className="text-sm text-muted-foreground">
            Primești o clasă cu 6 elevi inventați și un test deja dat; o lucrare te așteaptă la corectat. Nu se trimite niciun
            email și o ștergi când vrei.
          </p>
        </div>
        <Button variant="outline" disabled={working} onClick={() => void create()}>
          {working ? 'Se pregătește…' : 'Încearcă cu o clasă de probă'}
        </Button>
      </CardContent>
    </Card>
  )
}

/** On the demo class's page: what it is, and the way to be rid of it. */
export function DemoClassBanner() {
  const navigate = useNavigate()
  const refresh = useRefresh()
  const { confirm, dialog } = useConfirm()
  const [working, setWorking] = useState(false)

  async function remove() {
    const yes = await confirm({
      title: 'Ștergi clasa de probă?',
      body: 'Dispar clasa, testele ei, lucrările și elevii inventați. Clasele tale adevărate rămân cum sunt.',
      confirmLabel: 'Șterge clasa de probă',
      destructive: true,
    })
    if (!yes) return
    setWorking(true)
    try {
      await deleteDemoClass()
      void navigate('/')
      await refresh([])
      toast({ tone: 'success', message: 'Clasa de probă a fost ștearsă.' })
    } catch (e) {
      toast({ tone: 'danger', message: errorMessage(e) })
      setWorking(false)
    }
  }

  return (
    <>
      {dialog}
      <div data-testid="demo-class-banner"
           className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-info/40 bg-info-soft px-4 py-3">
        <p className="min-w-0 flex-1 basis-64 text-sm">
          <strong>Clasă de probă.</strong> Elevii și lucrările sunt inventate. Uită-te la Rezultate și corectează lucrarea care
          așteaptă, din Corectare.
        </p>
        <Button size="sm" variant="outline" disabled={working} onClick={() => void remove()}>Șterge clasa de probă</Button>
      </div>
    </>
  )
}
