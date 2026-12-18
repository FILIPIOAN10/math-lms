import { useState, type FormEvent } from 'react'
import { Page } from '@/components/Page'
import { PageHeader } from '@/components/PageHeader'
import { HomeSection } from '@/components/home/HomeBits'
import { ErrorState } from '@/components/ErrorState'
import { LoadingCards } from '@/components/LoadingCards'
import { MathContent } from '@/components/MathContent'
import { RowMenu } from '@/components/RowMenu'
import { StaleNote } from '@/components/StaleNote'
import { useConfirm } from '@/components/useConfirm'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  createMisconception,
  deleteMisconception,
  tagExplanation,
  updateMisconception,
  type EnChapterSummary,
  type Misconception,
  type MisconceptionInput,
  type UntaggedExplanation,
} from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { roCount } from '@/lib/format'
import { selectClass } from '@/lib/formClasses'
import { suggestedName } from '@/lib/misconceptions'
import { useEnChapters, useMisconceptionCatalogue, useUntaggedExplanations } from '@/lib/queries'

const NEW = 'new'

/**
 * „Greșeli tipice” (V118): the catalogue every teacher shares - a typical mistake by name, what to know instead and its
 * EN chapter - and the explanations already written on wrong options, to group into it in one pass. A tag says which
 * catalogue mistake a wrong option gives away; the class page then shows who makes it across every test.
 */
export function AdminMisconceptionsPage() {
  // shown at once on the way back, then refreshed (lib/queries); the chapters are the EN pages' list
  const catalogueQ = useMisconceptionCatalogue()
  const untaggedQ = useUntaggedExplanations()
  const chapters = useEnChapters().data
  const catalogue = catalogueQ.data
  const loadError = catalogueQ.error !== null && !catalogue ? errorMessage(catalogueQ.error) : null
  const stale = catalogueQ.error !== null && catalogue !== undefined
  const [editing, setEditing] = useState<Misconception | 'new' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { confirm, dialog: confirmDialog } = useConfirm()

  function reload() {
    void catalogueQ.refetch()
    void untaggedQ.refetch()
  }

  async function remove(m: Misconception) {
    const yes = await confirm({
      title: `Ștergi „${m.name}” din catalog?`,
      body: m.options > 0
        ? `${roCount(m.options, 'variantă își pierde', 'variante își pierd')} eticheta. Explicațiile scrise la ele rămân.`
        : 'Nicio variantă nu e etichetată cu ea.',
      confirmLabel: 'Șterge',
      destructive: true,
    })
    if (!yes) return
    setError(null)
    try {
      await deleteMisconception(m.id)
      setNotice(`Am șters „${m.name}”.`)
      reload()
    } catch (e) {
      setError(errorMessage(e))
    }
  }

  return (
    <Page width="work">
      <PageHeader
        title="Greșeli tipice"
        description="Catalogul comun al greșelilor pe care le ascund variantele greșite. Etichetezi o variantă cu o greșeală (la statisticile testului sau din corectură) și o urmărești în toate testele: pe clasă, pe elev, cu o temă de recuperare țintită."
        actions={<Button type="button" size="sm" onClick={() => setEditing(NEW)}>Adaugă o greșeală</Button>}
      />
      {confirmDialog}
      {loadError && <ErrorState message={loadError} />}
      {stale && <StaleNote onRetry={reload} />}
      {!catalogue && !loadError && <LoadingCards />}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      {catalogue && untaggedQ.data && untaggedQ.data.length > 0 && (
        <HomeSection title="Explicații de grupat">
          <p className="text-sm text-muted-foreground">
            Explicațiile pe care le-ai scris deja la variantele greșite, încă fără greșeală tipică. Pune fiecare într-o
            greșeală din catalog (sau fă din ea una nouă): toate variantele cu același text se etichetează odată.
          </p>
          <Card>
            <CardContent className="divide-y p-0" data-testid="untagged-explanations">
              {untaggedQ.data.map((u) => (
                <UntaggedRow key={u.text} untagged={u} catalogue={catalogue}
                             onTagged={(text) => { setNotice(text); reload() }} />
              ))}
            </CardContent>
          </Card>
        </HomeSection>
      )}

      {catalogue && (
        <HomeSection title={`Catalog (${catalogue.length})`}>
          {catalogue.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="misconceptions-empty">
              Catalogul e gol. Adaugă o greșeală sau fă una din explicațiile de mai sus.
            </p>
          ) : (
            <Card>
              <CardContent className="divide-y p-0" data-testid="misconceptions">
                {catalogue.map((m) => (
                  <div key={m.id} className="flex items-start justify-between gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0 space-y-1">
                      <p className="font-medium"><MathContent inline>{m.name}</MathContent></p>
                      {m.explanation && (
                        <p className="text-muted-foreground"><MathContent inline>{m.explanation}</MathContent></p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {m.chapter ? `${m.chapter.code} · ${m.chapter.title} · ` : ''}
                        {m.options === 0 ? 'nicio variantă etichetată' : `la ${roCount(m.options, 'variantă', 'variante')}`}
                      </p>
                    </div>
                    {m.editable && (
                      <RowMenu label={`Acțiuni pentru ${m.name}`} items={[
                        { label: 'Schimbă', onClick: () => setEditing(m) },
                        { label: 'Șterge', onClick: () => void remove(m), destructive: true },
                      ]} />
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </HomeSection>
      )}

      {editing && (
        <MisconceptionDialog
          misconception={editing === NEW ? null : editing}
          chapters={(chapters ?? []).filter((c) => c.parentId === null)}
          onClose={() => setEditing(null)}
          onSaved={(saved) => { setNotice(`Am salvat „${saved.name}”.`); reload() }}
        />
      )}
    </Page>
  )
}

/** One explanation to group: put it in a catalogue mistake, or make it a new one with its own words as the name. */
function UntaggedRow({ untagged, catalogue, onTagged }: {
  untagged: UntaggedExplanation
  catalogue: Misconception[]
  onTagged: (text: string) => void
}) {
  const [choice, setChoice] = useState('')
  const [name, setName] = useState(() => suggestedName(untagged.text))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function apply() {
    setBusy(true)
    setError(null)
    try {
      const target = choice === NEW
        ? await createMisconception({ name: name.trim() })
        : catalogue.find((m) => m.id === Number(choice))!
      const tagged = await tagExplanation(target.id, untagged.text)
      onTagged(`Am etichetat ${roCount(tagged, 'variantă', 'variante')} cu „${target.name}”.`)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2 px-4 py-3 text-sm">
      <p><MathContent inline>{untagged.text}</MathContent></p>
      <p className="text-xs text-muted-foreground">
        {roCount(untagged.options, 'variantă', 'variante')} · de exemplu la: <MathContent inline>{untagged.example}</MathContent>
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label={`Greșeala tipică pentru „${untagged.text}”`} className={selectClass + ' h-8 max-w-full text-xs sm:max-w-80'}
                value={choice} onChange={(e) => setChoice(e.target.value)} disabled={busy}>
          <option value="">Alege greșeala tipică…</option>
          {catalogue.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          <option value={NEW}>+ Greșeală nouă în catalog…</option>
        </select>
        {choice === NEW && (
          <Input aria-label={`Numele greșelii noi pentru „${untagged.text}”`} value={name} maxLength={120}
                 onChange={(e) => setName(e.target.value)} placeholder="Un nume scurt: „Unghiul înscris = arcul întreg”"
                 className="h-8 max-w-full text-xs sm:max-w-80" />
        )}
        <Button type="button" size="xs" disabled={busy || choice === '' || (choice === NEW && name.trim() === '')}
                onClick={() => void apply()}>
          {busy ? 'Se salvează...' : 'Etichetează'}
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  )
}

/** Adds an entry or changes one: the name, what to know instead, the EN chapter. */
function MisconceptionDialog({ misconception, chapters, onClose, onSaved }: {
  misconception: Misconception | null
  chapters: EnChapterSummary[]
  onClose: () => void
  onSaved: (saved: Misconception) => void
}) {
  const [name, setName] = useState(misconception?.name ?? '')
  const [explanation, setExplanation] = useState(misconception?.explanation ?? '')
  const [chapterId, setChapterId] = useState(misconception?.chapter ? String(misconception.chapter.id) : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const input: MisconceptionInput = {
      name: name.trim(), explanation: explanation.trim() || null, enChapterId: chapterId ? Number(chapterId) : null,
    }
    try {
      const saved = misconception ? await updateMisconception(misconception.id, input) : await createMisconception(input)
      onSaved(saved)
      onClose()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={misconception ? 'Schimbă greșeala tipică' : 'Greșeală tipică nouă'}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="mname">Numele greșelii</Label>
          <Input id="mname" value={name} maxLength={120} onChange={(e) => setName(e.target.value)}
                 placeholder="Adună numărătorii și numitorii" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="mexplanation">Ce trebuie să știe elevul (opțional)</Label>
          <Textarea id="mexplanation" value={explanation} maxLength={500} className="min-h-16"
                    onChange={(e) => setExplanation(e.target.value)}
                    placeholder="Aduci fracțiile la același numitor, apoi aduni numărătorii." />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="mchapter">Capitolul EN (opțional)</Label>
          <select id="mchapter" className={selectClass} value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
            <option value="">Fără capitol</option>
            {chapters.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.title}</option>)}
          </select>
          <p className="text-xs text-muted-foreground">Elevul și părintele primesc link spre lecția capitolului.</p>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Anulează</Button>
          <Button type="submit" disabled={busy || name.trim() === ''}>{busy ? 'Se salvează...' : 'Salvează'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
