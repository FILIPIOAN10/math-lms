import { TriangleAlert, X } from 'lucide-react'
import { InlineIcon } from '@/components/InlineIcon'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MathContent } from '@/components/MathContent'
import { PhotoPages } from '@/components/PhotoPages'
import { EnChapterSelect } from '@/components/EnChapterSelect'
import { type EnChapterSummary, type QuizItemType } from '@/lib/api'
import {
  boxToPhoto, draftPoints, openWarnings, photoToBox, toBaremQuestion, withQuestionBarem, type DraftItem, type DraftPart,
} from '@/lib/aiImport'
import { QuestionBaremReader } from '@/components/QuestionBaremReader'
import { FigureCropEditor } from '@/components/FigureCropEditor'
import { PhotoCrop } from '@/components/PhotoCrop'
import { optionLetter } from '@/lib/format'
import { selectClass } from '@/lib/formClasses'
import { cn } from '@/lib/utils'

/** What the read view cannot show sensibly: the form opens by itself for these. */
const needsForm = (d: DraftItem) => d.statement.trim() === ''
  || (d.type === 'SINGLE_CHOICE' && d.options.filter((o) => o.trim() !== '').length < 2)
  || (d.type === 'OPEN' && d.parts.some((p) => p.statement.trim() === ''))

/** The AI's reason for a proposed chapter, shown under the choice while the proposal is still the one chosen. */
function ProposalReason({ reason, shown }: { reason: string | null; shown: boolean }) {
  if (!reason || !shown) return null
  return <p className="text-xs text-muted-foreground">Propus de AI: {reason}</p>
}

/** One question read from the pages, as the teacher checks and edits it before the test is made (AdminAiImportPage). */
export function DraftCard({ draft: d, place, enChapters, onChange, pageUrl, barem = null }: {
  draft: DraftItem
  /** "SUBIECTUL II · Exercițiul 3": where it sits on the paper and in the test; null when left out. */
  place: string | null
  enChapters: EnChapterSummary[]
  onChange: (change: Partial<DraftItem>) => void
  /** The page photos, while they are kept (null once gone: then there is nothing to cut from). */
  pageUrl: ((page: number) => string) | null
  /** "Barem din poză (AI)": the barem pages shared by the review; null when the server does not read barems. */
  barem?: { photos: File[]; onPhotos: (photos: File[]) => void } | null
}) {
  const [editingFigure, setEditingFigure] = useState(false)
  const [showingPage, setShowingPage] = useState(false)
  // Read first: the form is there for the few questions the AI got wrong.
  const [editing, setEditing] = useState(() => needsForm(d))
  const enChapter = d.enChapter === '' ? null : enChapters.find((c) => c.code === d.enChapter) ?? null
  // What the AI proposed, to keep showing its reason only while the teacher has not picked something else.
  const [proposed] = useState(() => ({ item: d.enChapter, parts: d.parts.map((p) => p.enChapter) }))
  const id = `ai-item-${d.key}`
  const warnings = openWarnings(d, pageUrl !== null)
  // A question turned into a grilă gets at least two (empty) variants to fill in.
  const setType = (type: QuizItemType) => onChange({
    type,
    options: type === 'SINGLE_CHOICE' ? [...d.options, '', ''].slice(0, Math.max(2, d.options.length)) : d.options,
    correct: null,
  })
  const setOption = (index: number, text: string) => onChange({ options: d.options.map((o, i) => (i === index ? text : o)) })
  const removeOption = (index: number) => onChange({
    options: d.options.filter((_, i) => i !== index),
    correct: d.correct === null || d.correct === index ? null : d.correct > index ? d.correct - 1 : d.correct,
  })

  return (
    <Card className={d.include ? undefined : 'opacity-60'} data-testid="ai-draft">
      <CardContent className="space-y-3 pt-4">
        {/* Which exercise of the paper this is, so it can be checked against the photo at a glance. */}
        <div className="flex flex-wrap items-center gap-3">
          {/* The subject is the group's heading above; here only the exercise's number in it. */}
          <h3 data-testid="ai-draft-place" className={cn('mr-auto text-base font-semibold', pageUrl && 'max-sm:w-full')}>
            {place ? place.split(' · ').pop() : 'Nu intră în test'}
          </h3>
          <span className={cn('text-xs text-muted-foreground', pageUrl && 'max-lg:hidden')}>pagina {d.page}</span>
          {/* Narrow screens have no page beside the list: each question opens its own. */}
          {pageUrl && (
            <Button type="button" variant="ghost" size="xs" className="-ml-2 lg:hidden" aria-expanded={showingPage}
                    onClick={() => setShowingPage(!showingPage)}>
              {showingPage ? 'Ascunde pagina' : `Vezi pagina ${d.page}`}
            </Button>
          )}
          <label className="flex items-center gap-2 text-sm font-medium touch:min-h-11">
            <input type="checkbox" checked={d.include} onChange={(e) => onChange({ include: e.target.checked })} />
            Îl includ
          </label>
          {d.include && (
            <Button type="button" variant={editing ? 'default' : 'outline'} size="xs" className={cn(pageUrl && 'max-sm:ml-auto')}
                    onClick={() => setEditing(!editing)}
                    disabled={editing && needsForm(d)}>
              {editing ? 'Gata' : 'Editează'}
            </Button>
          )}
        </div>

        {showingPage && pageUrl && (
          <div className="lg:hidden">
            <PhotoPages stacked urls={[pageUrl(d.page)]} alt={() => `Pagina ${d.page} din manual`} />
          </div>
        )}
        {d.include && (
          <>
            {warnings.length > 0 && (
              <ul className="space-y-1 text-sm text-warning-foreground">
                {warnings.map((w) => <li key={w}><InlineIcon icon={TriangleAlert} />{w}</li>)}
              </ul>
            )}
            {!editing && (
              <div className="space-y-3">
                <MathContent className="text-sm">{d.statement}</MathContent>
                {d.type === 'SINGLE_CHOICE' && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">
                      Apasă pe varianta corectă (sau las-o: o pune baremul după ce creezi testul).
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {d.options.map((option, i) => option.trim() !== '' && (
                        <button key={i} type="button" aria-pressed={d.correct === i}
                                aria-label={`Varianta ${optionLetter(i)}) e corectă`}
                                onClick={() => onChange({ correct: d.correct === i ? null : i })}
                                className={`flex min-h-11 items-center gap-2 rounded-md border px-3 py-2 text-left text-sm ${
                                  d.correct === i
                                    ? 'border-success bg-success-soft font-medium'
                                    : 'hover:bg-muted/60'}`}>
                          <span className="font-semibold">{optionLetter(i)})</span>
                          <MathContent inline>{option}</MathContent>
                          {d.correct === i && <span className="ml-auto text-success-foreground">✓</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {d.type === 'OPEN' && d.parts.length > 0 && (
                  <ol className="space-y-1 text-sm" data-testid="ai-parts">
                    {d.parts.map((part, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="font-semibold">{String.fromCharCode(97 + i)})</span>
                        <MathContent className="flex-1">{part.statement}</MathContent>
                        <span className="shrink-0 text-muted-foreground">{part.points} p</span>
                      </li>
                    ))}
                  </ol>
                )}
                <p className="text-xs text-muted-foreground">
                  {d.type === 'SINGLE_CHOICE' ? 'Grilă' : 'Rezolvare completă'} · {draftPoints(d)} p
                  {enChapter && <> · Capitol EN {enChapter.code} {enChapter.title}</>}
                  {(d.solution.trim() !== '' || d.parts.some((p) => p.solution.trim() !== '')) && <> · are barem</>}
                </p>
              </div>
            )}
            {editing && (<>
            <div className="flex flex-wrap items-center gap-3">
              <select aria-label="Tipul" className={selectClass} value={d.type}
                      onChange={(e) => setType(e.target.value as QuizItemType)}>
                <option value="SINGLE_CHOICE">Grilă</option>
                <option value="OPEN">Rezolvare completă</option>
              </select>
              <label className="flex items-center gap-2 text-sm">
                Puncte
                <Input type="number" min={0} max={100} className="w-20" value={draftPoints(d)}
                       disabled={d.parts.length > 0}
                       onChange={(e) => onChange({ points: e.target.value === '' ? 0 : Number(e.target.value) })} />
              </label>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-section`}>Secțiunea</Label>
              {/* Two lines: the heading, then its instruction ("Încercuiește litera…"), as the quiz builder shows them. */}
              <Textarea id={`${id}-section`} rows={2} value={d.section} maxLength={300} placeholder="ex. SUBIECTUL I"
                        onChange={(e) => onChange({ section: e.target.value })} />
            </div>
            {enChapters.length > 0 && (
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-en`}>Capitol EN (unde ajunge elevul dacă greșește)</Label>
                <EnChapterSelect id={`${id}-en`} by="code" value={d.enChapter} chapters={enChapters}
                                 onChange={(code) => onChange({ enChapter: code })} />
                <ProposalReason reason={d.enChapterReason} shown={d.enChapter !== '' && d.enChapter === proposed.item} />
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-statement`}>Enunțul</Label>
              <Textarea id={`${id}-statement`} rows={3} value={d.statement} onChange={(e) => onChange({ statement: e.target.value })} />
              <MathContent className="rounded-md bg-muted/40 p-2 text-sm">{d.statement}</MathContent>
            </div>
            {d.type === 'SINGLE_CHOICE' && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Variante — bifează răspunsul corect</legend>
                {d.options.map((option, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input type="radio" name={`${id}-correct`} checked={d.correct === i} aria-label={`Varianta ${optionLetter(i)}) e corectă`}
                           onChange={() => onChange({ correct: i })} />
                    <span aria-hidden="true" className="w-4 shrink-0 text-sm font-semibold">{optionLetter(i)})</span>
                    <Input value={option} aria-label={`Varianta ${optionLetter(i)})`} onChange={(e) => setOption(i, e.target.value)} />
                    <MathContent inline className="min-w-16 text-sm">{option}</MathContent>
                    <Button type="button" variant="ghost" size="xs" onClick={() => removeOption(i)}
                            disabled={d.options.length <= 2} aria-label={`Șterge varianta ${optionLetter(i)})`}><X aria-hidden="true" /></Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="xs" onClick={() => onChange({ options: [...d.options, ''] })}
                        disabled={d.options.length >= 6}>Adaugă variantă</Button>
              </fieldset>
            )}
            {d.type === 'OPEN' && d.parts.length > 0 && (
              <fieldset className="space-y-2" data-testid="ai-parts">
                <legend className="text-sm font-medium">Cerințe (fiecare se notează separat)</legend>
                {d.parts.map((part, i) => {
                  const letter = String.fromCharCode(97 + i)
                  const setPart = (change: Partial<DraftPart>) =>
                    onChange({ parts: d.parts.map((p, j) => (j === i ? { ...p, ...change } : p)) })
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex items-start gap-2">
                        <span className="mt-2 w-5 shrink-0 text-sm font-semibold">{letter})</span>
                        <Textarea rows={2} value={part.statement} aria-label={`Cerința ${letter})`}
                                  onChange={(e) => setPart({ statement: e.target.value })} />
                        <Input type="number" min={0} max={100} className="w-16 shrink-0" value={part.points}
                               aria-label={`Puncte cerința ${letter})`}
                               onChange={(e) => setPart({ points: e.target.value === '' ? 0 : Number(e.target.value) })} />
                        <span className="mt-2 text-sm text-muted-foreground">p</span>
                      </div>
                      <MathContent className="ml-7 rounded-md bg-muted/40 p-2 text-sm">{part.statement}</MathContent>
                      <div className="ml-7 space-y-1">
                        <Textarea rows={2} value={part.solution} aria-label={`Barem cerința ${letter})`}
                                  placeholder={`Barem ${letter}) (opțional)`}
                                  onChange={(e) => setPart({ solution: e.target.value })} />
                        {part.solution.trim() !== '' && (
                          <MathContent className="whitespace-pre-line rounded-md bg-muted/40 p-2 text-sm">{part.solution}</MathContent>
                        )}
                      </div>
                      {enChapters.length > 0 && (
                        <div className="ml-7 space-y-1">
                          <EnChapterSelect id={`${id}-part-${i}-en`} label={`Capitol EN cerința ${letter})`} by="code"
                                           value={part.enChapter} chapters={enChapters}
                                           onChange={(code) => setPart({ enChapter: code })} />
                          <ProposalReason reason={part.enChapterReason}
                                          shown={part.enChapter !== '' && part.enChapter === proposed.parts[i]} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </fieldset>
            )}
            {d.type === 'OPEN' && barem && d.statement.trim() !== '' && (
              <QuestionBaremReader question={toBaremQuestion(d)} photos={barem.photos} onPhotos={barem.onPhotos}
                                   onRead={(read) => onChange(withQuestionBarem(d, read))} />
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor={`${id}-solution`}>Barem / rezolvare (opțional)</Label>
              <Textarea id={`${id}-solution`} rows={2} value={d.solution} onChange={(e) => onChange({ solution: e.target.value })} />
            </div>
            </>)}
            {d.figure && pageUrl ? (
              <div className="space-y-2" data-testid="ai-figure">
                <p className="text-sm font-medium">Desenul (decupat automat din pagina {d.figure.page})</p>
                {editingFigure ? (
                  <FigureCropEditor src={pageUrl(d.figure.page)} box={boxToPhoto(d.figure.box)}
                                    alt={`Pagina ${d.figure.page} din manual`}
                                    onDone={(box) => { onChange({ figure: { page: d.figure!.page, box: photoToBox(box) } }); setEditingFigure(false) }}
                                    onCancel={() => setEditingFigure(false)} />
                ) : (
                  <>
                    <PhotoCrop src={pageUrl(d.figure.page)} box={boxToPhoto(d.figure.box)} alt={`Desenul întrebării ${d.key + 1}`}
                               className="mx-auto block max-h-72" />
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="xs" onClick={() => setEditingFigure(true)}>
                        Ajustează decupajul
                      </Button>
                      <Button type="button" variant="ghost" size="xs" onClick={() => onChange({ figure: null })}>
                        Scoate desenul
                      </Button>
                    </div>
                  </>
                )}
              </div>
            ) : (editing || d.imageRequired) && (
              // Read view: only for a question that has one (so it can be unticked); the form always offers it.
              <label className="flex items-center gap-2 text-sm touch:min-h-11">
                <input type="checkbox" checked={d.imageRequired} onChange={(e) => onChange({ imageRequired: e.target.checked })} />
                Are desen (îl adaugi ca imagine după ce creezi testul)
              </label>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
