import { Page } from '@/components/Page'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { MathContent } from '@/components/MathContent'
import { OfflineStrip } from '@/components/OfflineStrip'
import { PageHeader } from '@/components/PageHeader'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  addFormula, copyClassFormulas, orderFormulas, removeFormula, saveFormulaNote,
  type FormulaEntry, type FormulaSheet,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { groupByChapter, moveEntry } from '@/lib/formulaSheet'
import { useOfflineCopy } from '@/lib/offlineCopy'
import { useFormulaSheet, useRefresh } from '@/lib/queries'
import { useAppQueryClient } from '@/lib/queryClient'
import { queryKeys } from '@/lib/queryKeys'
import { toast } from '@/lib/toast'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * Fișa mea de formule (6.5): the formulas saved from the lessons (☆) and the student's own, by EN chapter, in their
 * order, each with a note. „Tipărește” makes a compact A4; „Repetă” drills them (Știu / Nu știu).
 */
export function FormulaSheetPage() {
  usePageTitle('Fișa mea de formule')
  const client = useAppQueryClient()
  const refresh = useRefresh()
  const sheetQuery = useFormulaSheet()
  const sheet = sheetQuery.data
  const error = sheetQuery.error && !sheet ? errorMessage(sheetQuery.error) : null
  // Read from this device's copy: nothing that saves works until the internet is back.
  const offlineSince = useOfflineCopy(queryKeys.formulas.sheet(), sheetQuery.refetch)
  const offline = offlineSince !== null
  const [adding, setAdding] = useState(false)
  // one change to the sheet at a time: a double click must not move, remove or copy twice
  const [busy, setBusy] = useState(false)
  async function once(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  const load = () => void refresh(queryKeys.formulas.sheet())
  const setSheet = (next: FormulaSheet) => client.setQueryData(queryKeys.formulas.sheet(), next)

  if (error) return <Page width="read"><ErrorState message={error} /></Page>
  if (!sheet) return <Page width="read"><LoadingCards /></Page>

  const move = (id: number, direction: -1 | 1) => once(() => moveNow(id, direction))
  const remove = (entry: FormulaEntry) => once(() => removeNow(entry))
  const copyClass = () => once(copyClassNow)

  async function moveNow(id: number, direction: -1 | 1) {
    if (!sheet) return
    const entries = moveEntry(sheet.entries, id, direction)
    setSheet({ ...sheet, entries })
    try {
      await orderFormulas(entries.map((e) => e.id))
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
      load()
    }
  }

  async function removeNow(entry: FormulaEntry) {
    try {
      await removeFormula(entry.id)
      load()
      toast({
        message: `„${entry.name}” a ieșit din fișă.`,
        action: {
          label: 'Anulează',
          onClick: () => {
            const again = entry.formulaId !== null
              ? addFormula({ formulaId: entry.formulaId })
              : addFormula({ name: entry.name, latex: entry.latex, chapterId: entry.chapterId, note: entry.note })
            again.then(load).catch(() => undefined)
          },
        },
      })
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
    }
  }

  async function copyClassNow() {
    try {
      const { added } = await copyClassFormulas()
      toast({ message: added > 0 ? `Am adăugat ${added} din fișa clasei.` : 'Le ai deja pe toate.', tone: 'success' })
      load()
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
    }
  }

  const groups = groupByChapter(sheet.entries)

  return (
    <Page width="read">
      <PageHeader title="Fișa mea de formule"
        breadcrumbs={[{ label: 'Exersez', to: '/exersez' }, { label: 'Fișa de formule' }]}
        description="Formulele salvate din lecții (☆) și cele scrise de tine, pe capitole." />
      <OfflineStrip since={offlineSince}>Schimbările se pot face când revine internetul.</OfflineStrip>
      <div className="flex flex-wrap gap-2">
        {offline ? (
          <>
            <Button disabled>Repetă</Button>
            <Button variant="outline" disabled>Tipărește</Button>
          </>
        ) : (
          <>
            <Link to="/fisa-formule/repeta" className={buttonVariants()} data-testid="formula-drill-link">
              Repetă{sheet.dueToday > 0 ? ` (${sheet.dueToday})` : ''}
            </Link>
            <Link to="/fisa-formule/tipar" className={buttonVariants({ variant: 'outline' })}>Tipărește</Link>
          </>
        )}
        <Button variant="outline" disabled={offline} onClick={() => setAdding((a) => !a)}>Scrie o formulă</Button>
        {sheet.classSheet > 0 && (
          <Button variant="outline" onClick={copyClass} disabled={busy || offline}>Copiază fișa clasei ({sheet.classSheet})</Button>
        )}
      </div>
      {adding && !offline && <OwnFormulaForm onSaved={() => { setAdding(false); load() }} />}

      {sheet.entries.length === 0 ? (
        <Card>
          <CardContent className="py-6 text-sm text-muted-foreground">
            Fișa e goală. Deschide lecția unui capitol EN și apasă „☆ Pune în fișa mea” la formulele pe care vrei să le ai la
            îndemână, sau scrie una a ta.
          </CardContent>
        </Card>
      ) : groups.map((group) => (
        <section key={group.key} className="space-y-2" data-testid="formula-group">
          <h2 className="text-lg font-semibold">{group.title}</h2>
          {group.entries.map((entry) => (
            <Card key={entry.id} data-testid="formula-entry">
              <CardContent className="space-y-2 py-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{entry.name}{entry.own && <span className="text-muted-foreground"> · a mea</span>}</p>
                    <MathContent>{entry.latex}</MathContent>
                  </div>
                  <Button size="icon" variant="ghost" aria-label={`Mută mai sus: ${entry.name}`} disabled={busy || offline} onClick={() => move(entry.id, -1)}><ArrowUp /></Button>
                  <Button size="icon" variant="ghost" aria-label={`Mută mai jos: ${entry.name}`} disabled={busy || offline} onClick={() => move(entry.id, 1)}><ArrowDown /></Button>
                  <Button size="icon" variant="ghost" aria-label={`Scoate din fișă: ${entry.name}`} disabled={busy || offline} onClick={() => remove(entry)}><Trash2 /></Button>
                </div>
                <NoteField entry={entry} disabled={offline} />
              </CardContent>
            </Card>
          ))}
        </section>
      ))}
    </Page>
  )
}

function NoteField({ entry, disabled }: { entry: FormulaEntry; disabled: boolean }) {
  const client = useAppQueryClient()
  const [note, setNote] = useState(entry.note ?? '')
  async function save() {
    if (note === (entry.note ?? '')) return
    try {
      await saveFormulaNote(entry.id, note)
      // the field starts from the loaded sheet: keep the saved note there too, or coming back shows the old one
      client.setQueryData<FormulaSheet>(queryKeys.formulas.sheet(), (sheet) => sheet && {
        ...sheet,
        entries: sheet.entries.map((e) => (e.id === entry.id ? { ...e, note } : e)),
      })
      toast({ message: 'Nota e salvată.', tone: 'success' })
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
    }
  }
  return (
    <Input value={note} disabled={disabled} maxLength={300} onChange={(e) => setNote(e.target.value)} onBlur={save}
      placeholder="Nota ta (de ex. „folosesc la arii”)" aria-label={`Nota la ${entry.name}`} />
  )
}

function OwnFormulaForm({ onSaved }: { onSaved: () => void }) {
  const [name, setName] = useState('')
  const [latex, setLatex] = useState('')
  const [saving, setSaving] = useState(false)
  async function save() {
    setSaving(true)
    try {
      await addFormula({ name, latex: latex.includes('$') ? latex : `$${latex}$` })
      toast({ message: 'Formula e în fișă.', tone: 'success' })
      onSaved()
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'danger' })
      setSaving(false)
    }
  }
  return (
    <Card>
      <CardContent className="space-y-2 py-3">
        <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="Numele (de ex. „Aria cercului”)" aria-label="Numele formulei" />
        <Textarea value={latex} maxLength={1000} onChange={(e) => setLatex(e.target.value)} placeholder="Formula, de ex. A = \pi r^2" aria-label="Formula" />
        {latex.trim() && (
          <div className="rounded-md bg-muted p-2" role="group" aria-label="Previzualizare">
            <MathContent>{latex.includes('$') ? latex : `$${latex}$`}</MathContent>
          </div>
        )}
        <Button onClick={save} disabled={saving || !name.trim() || !latex.trim()}>Salvează</Button>
      </CardContent>
    </Card>
  )
}
