import { Page } from '@/components/Page'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { MathContent } from '@/components/MathContent'
import { PageHeader } from '@/components/PageHeader'
import { PhotoViewer } from '@/components/PhotoViewer'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { getSelfGradeSheet, ownPhotoUrl, submitSelfGrade, type SelfGradeSheet } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { toast } from '@/lib/toast'
import { usePageTitle } from '@/lib/usePageTitle'

/** Self-grading (6.3): each SUBIECTUL III problem next to its barem; the student gives the points. */
export function SimulationSelfGradePage() {
  usePageTitle('Corectează-ți problemele')
  const attemptId = Number(useParams().attemptId)
  const navigate = useNavigate()
  const [sheet, setSheet] = useState<SelfGradeSheet | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [itemPoints, setItemPoints] = useState<Record<number, number>>({})
  const [partPoints, setPartPoints] = useState<Record<number, number>>({})
  const [saving, setSaving] = useState(false)
  const [viewer, setViewer] = useState<{ itemId: number; photoIds: number[]; index: number } | null>(null)

  useEffect(() => {
    let cancelled = false
    // another id: drop the old data at once and ignore its late answer
    setSheet(null)
    setError(null)
    setItemPoints({})
    setPartPoints({})
    getSelfGradeSheet(attemptId).then((d) => !cancelled && setSheet(d)).catch((e) => !cancelled && setError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [attemptId])

  if (error) return <Page width="read"><ErrorState message={error} /></Page>
  if (!sheet) return <Page width="read"><LoadingCards /></Page>

  const complete = sheet.items.every((item) => item.parts.length > 0
    ? item.parts.every((p) => partPoints[p.partId] !== undefined)
    : itemPoints[item.itemId] !== undefined)

  async function save() {
    if (saving) return
    setSaving(true)
    try {
      await submitSelfGrade(attemptId, { itemPoints, partPoints })
      toast({ message: 'Corectura e salvată.', tone: 'success' })
      navigate(`/simulare/${attemptId}/raport`)
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
      setSaving(false)
    }
  }

  return (
    <Page width="read">
      <PageHeader title="Corectează-ți problemele"
        description="Compară rezolvarea ta cu baremul și dă-ți punctele cinstit: nota contează doar pentru tine." />
      {sheet.items.map((item) => (
        <Card key={item.itemId} data-testid="self-grade-item">
          <CardContent className="space-y-3 py-4">
            <p className="font-medium">Problema {item.number} · {item.points} p</p>
            <MathContent>{item.statement}</MathContent>
            {item.photoIds.length > 0 && (
              <Button variant="outline" size="sm"
                onClick={() => setViewer({ itemId: item.itemId, photoIds: item.photoIds, index: 0 })}>
                Vezi rezolvarea ta ({item.photoIds.length} {item.photoIds.length === 1 ? 'pagină' : 'pagini'})
              </Button>
            )}
            {item.parts.length > 0 ? item.parts.map((part) => (
              <div key={part.partId} className="space-y-2 rounded-md border p-3">
                <p className="text-sm font-medium">{part.label}) · {part.points} p</p>
                {part.solution && <Barem text={part.solution} />}
                <PointsPicker label={`Punctele la ${part.label})`} max={part.points} value={partPoints[part.partId]}
                  onChange={(v) => setPartPoints((prev) => ({ ...prev, [part.partId]: v }))} />
              </div>
            )) : (
              <>
                {item.solution && <Barem text={item.solution} />}
                <PointsPicker label={`Punctele la problema ${item.number}`} max={item.points} value={itemPoints[item.itemId]}
                  onChange={(v) => setItemPoints((prev) => ({ ...prev, [item.itemId]: v }))} />
              </>
            )}
          </CardContent>
        </Card>
      ))}
      <Button onClick={save} disabled={!complete || saving} data-testid="self-grade-save">
        {saving ? 'Se salvează…' : 'Salvează corectura'}
      </Button>
      {viewer && (
        <PhotoViewer
          urls={viewer.photoIds.map((id) => ownPhotoUrl(attemptId, viewer.itemId, id))}
          alt={(page) => `Pagina ${page} a rezolvării`}
          index={viewer.index}
          onIndexChange={(index) => setViewer({ ...viewer, index })}
          onClose={() => setViewer(null)}
        />
      )}
    </Page>
  )
}

function Barem({ text }: { text: string }) {
  return (
    <div className="rounded-md bg-muted p-3 text-sm">
      <p className="mb-1 font-medium">Barem</p>
      <MathContent>{text}</MathContent>
    </div>
  )
}

function PointsPicker({ label, max, value, onChange }: {
  label: string
  max: number
  value: number | undefined
  onChange: (value: number) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1">
      {Array.from({ length: max + 1 }, (_, p) => (
        <Button key={p} type="button" size="sm" variant={value === p ? 'default' : 'outline'}
          role="radio" aria-checked={value === p} onClick={() => onChange(p)}>
          {p}
        </Button>
      ))}
    </div>
  )
}
