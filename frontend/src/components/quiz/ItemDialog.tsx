import { ChapterSelect } from '@/components/quiz/ChapterSelect'
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { MathField } from '@/components/MathField'
import { MAX_MISTAKE } from '@/lib/quizStats'
import { isNumber, MAX_NUMBER_LENGTH } from '@/lib/numericAnswer'
import { questionImageUrl, type ItemInput, type ChapterOption, type QuizItemDto, type QuizItemType, type EnChapterSummary } from '@/lib/api'
import { EnChapterSelect } from '@/components/EnChapterSelect'
import { TutorHintsPanel } from '@/components/TutorHintsPanel'
import { optionLetter, roCount } from '@/lib/format'
import { errorMessage } from '@/lib/errors'
import { selectClass } from '@/lib/formClasses'

/** A requirement a), b)... while it is being edited (points as typed). */
interface PartDraft {
  statement: string
  points: string
  solution: string
  /** '' = automatic */
  enChapterId: string
  /** The final result the student is asked to type (a number); '' = none. */
  finalAnswer: string
}

/** Same limit as the server (QuizItemPart.MAX_PARTS). */
export const MAX_PARTS = 6

/** What the question dialog does with the picture under the statement. */
export type ImageChange = 'keep' | 'remove' | File


const MAX_HINTS = 5 // matches QuizItem.MAX_HINTS on the server

interface OptionDraft {
  text: string
  correct: boolean
  mistake: string
}

/** Four boxes, the first marked right: most multiple-choice items have four options. */
const emptyOptions = (): OptionDraft[] => [
  { text: '', correct: true, mistake: '' },
  { text: '', correct: false, mistake: '' },
  { text: '', correct: false, mistake: '' },
  { text: '', correct: false, mistake: '' },
]

export function ItemDialog({
  open,
  onClose,
  initial,
  onSubmit,
  chapters = [],
  enChapters = [],
  quizChapterTitle = null,
  defaultSection = null,
  tutorOn = false,
  typeEditable = false,
}: {
  open: boolean
  onClose: () => void
  initial: QuizItemDto | null
  /** The EN chapter pages a question may send a student to; none = no choice shown. */
  enChapters?: EnChapterSummary[]
  /** `image`: a new picture to put under the statement, 'remove' to take it away, 'keep' to leave it as it is. */
  onSubmit: (input: ItemInput, image: ImageChange) => Promise<void>
  /** The chapters this question may be tagged with; none = no chapter choice shown. */
  chapters?: ChapterOption[]
  /** What "inherit" means here, e.g. "Fracții". */
  quizChapterTitle?: string | null
  /** For a new question: the heading of the last one, so a section keeps filling up ("SUBIECTUL al III-lea"). */
  defaultSection?: string | null
  /** The server has the tutor on: a saved question can ask it for hints ("Sugerează indicii (AI)"). */
  tutorOn?: boolean
  /** A saved question may change its type: only in a draft no student took (the server checks it again). */
  typeEditable?: boolean
}) {
  const [type, setType] = useState<QuizItemType>(initial?.type ?? 'SINGLE_CHOICE')
  const [statement, setStatement] = useState(initial?.statement ?? '')
  const [points, setPoints] = useState(String(initial?.points ?? 5))
  const [solution, setSolution] = useState(initial?.solution ?? '')
  const [numericAnswer, setNumericAnswer] = useState(initial?.numericAnswer ?? '')
  const [video, setVideo] = useState(initial?.videoId ? `https://youtu.be/${initial.videoId}` : '')
  const [hints, setHints] = useState<string[]>(initial?.hints ?? [])
  const [chapterId, setChapterId] = useState(initial?.chapterId == null ? '' : String(initial.chapterId))
  const [enChapterId, setEnChapterId] = useState(initial?.enChapterId == null ? '' : String(initial.enChapterId))
  const [section, setSection] = useState(initial ? initial.section ?? '' : defaultSection ?? '')
  const [options, setOptions] = useState<OptionDraft[]>(
    initial && initial.options.length > 0
      ? initial.options.map((o) => ({ text: o.text, correct: o.correct, mistake: o.mistake ?? '' }))
      : emptyOptions(),
  )
  // EN Subiectul III: requirements a), b)... each with its points and barem; the question's points are their sum.
  const [parts, setParts] = useState<PartDraft[]>(
    (initial?.parts ?? []).map((p) => ({
      statement: p.statement, points: String(p.points), solution: p.solution ?? '',
      enChapterId: p.enChapterId == null ? '' : String(p.enChapterId),
      finalAnswer: p.finalAnswer ?? '',
    })),
  )
  const partsTotal = parts.reduce((sum, p) => sum + (Number(p.points) || 0), 0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(0) // items added with "Salvează și adaugă încă unul" while the dialog stayed open
  // The picture under the statement: what is stored (initial), and what this dialog will do with it.
  const [image, setImage] = useState<ImageChange>('keep')
  const imagePicker = useRef<HTMLInputElement>(null)
  const newImageUrl = useMemo(() => (image instanceof File ? URL.createObjectURL(image) : null), [image])
  useEffect(() => () => {
    if (newImageUrl) URL.revokeObjectURL(newImageUrl)
  }, [newImageUrl])
  const shownImage = newImageUrl
    ?? (image === 'keep' && initial?.image ? questionImageUrl(initial.id, initial.image) : null)

  // "Mai multe opțiuni": folded unless the question still waits for its figure.
  const [more, setMore] = useState(Boolean(initial?.imageRequired))
  const moreSet = [
    shownImage ? 'desen' : null,
    section.trim() ? section.split('\n')[0].trim() : null,
    chapterId ? 'capitol' : null,
    enChapterId ? 'capitol EN' : null,
    solution.trim() ? (type === 'OPEN' ? 'barem' : 'rezolvare') : null,
    video.trim() ? 'clip video' : null,
    hints.some((h) => h.trim()) ? roCount(hints.filter((h) => h.trim()).length, 'indiciu', 'indicii') : null,
    type === 'SINGLE_CHOICE' && options.some((o) => !o.correct && o.mistake.trim()) ? 'explicații greșeli' : null,
  ].filter((x): x is string => x !== null)

  function pickImage(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setError('Alege o imagine (PNG, JPG sau WEBP).')
      return
    }
    setError(null)
    setImage(file)
  }

  /** Ctrl+V anywhere in the dialog with a screenshot on the clipboard puts it under the statement; text pastes as usual. */
  function onPaste(e: ClipboardEvent<HTMLFormElement>) {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'))
    if (!file) return
    e.preventDefault()
    pickImage(file)
    setMore(true) // show the figure just pasted
  }

  const isEdit = initial !== null

  function setCorrect(index: number) {
    setOptions((prev) => prev.map((o, i) => ({ ...o, correct: i === index })))
  }
  function setOptionText(index: number, text: string) {
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, text } : o)))
  }
  function setOptionMistake(index: number, mistake: string) {
    setOptions((prev) => prev.map((o, i) => (i === index ? { ...o, mistake } : o)))
  }
  function addOption() {
    setOptions((prev) => [...prev, { text: '', correct: false, mistake: '' }])
  }
  function setHintText(index: number, text: string) {
    setHints((prev) => prev.map((h, i) => (i === index ? text : h)))
  }
  function removeHint(index: number) {
    setHints((prev) => prev.filter((_, i) => i !== index))
  }

  /** Enter in an option moves to the next one (adding it after the last) instead of saving a half-written item. */
  function onOptionEnter(e: KeyboardEvent<HTMLInputElement>, index: number) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (index === options.length - 1) addOption()
    setTimeout(() => document.getElementById(`ioption-${index + 1}`)?.focus(), 0)
  }

  function removeOption(index: number) {
    setOptions((prev) => (prev.length <= 2 ? prev : prev.filter((_, i) => i !== index)))
  }

  function setPart(index: number, change: Partial<PartDraft>) {
    setParts((prev) => prev.map((p, i) => (i === index ? { ...p, ...change } : p)))
  }

  async function save(addAnother: boolean) {
    setError(null)
    const withParts = type === 'OPEN' && parts.length > 0
    if (withParts) {
      if (parts.some((p) => p.statement.trim() === '')) {
        setError('Completează enunțul fiecărei cerințe.')
        return
      }
      if (parts.some((p) => !/^\d+$/.test(p.points.trim()))) {
        setError('Fiecare cerință are nevoie de un punctaj (număr întreg).')
        return
      }
    }
    if (type === 'SINGLE_CHOICE') {
      if (options.some((o) => o.text.trim() === '')) {
        setError('Completează textul fiecărei variante.')
        return
      }
      // None is fine (the barem marks it later; the test is not published before); two is not.
      if (options.filter((o) => o.correct).length > 1) {
        setError('Bifează o singură variantă corectă.')
        return
      }
    }
    if (type === 'NUMERIC' && !isNumber(numericAnswer)) {
      setError('Scrie răspunsul corect ca număr: 12, 0,5, 1/2 sau 0,(3).')
      return
    }
    const input: ItemInput = {
      type,
      numericAnswer: type === 'NUMERIC' ? numericAnswer.trim() : null,
      position: initial?.position ?? 0,
      statement: statement.trim(),
      points: withParts ? partsTotal : Number(points) || 0,
      solution: solution.trim() || null,
      videoUrl: video.trim() || null,
      options:
        type === 'SINGLE_CHOICE'
          ? options.map((o, i) => ({
              position: i, text: o.text.trim(), correct: o.correct, mistake: o.correct ? null : o.mistake.trim() || null,
            }))
          : null,
      hints: hints.map((h) => h.trim()).filter((h) => h !== ''), // an empty box is just dropped
      chapterId: chapterId === '' ? null : Number(chapterId),
      enChapterId: enChapterId === '' ? null : Number(enChapterId),
      section: section.trim() || null,
      parts:
        type === 'OPEN'
          ? parts.map((p) => ({
              statement: p.statement.trim(), points: Number(p.points), solution: p.solution.trim() || null,
              enChapterId: p.enChapterId === '' ? null : Number(p.enChapterId),
              finalAnswer: p.finalAnswer.trim() || null,
            }))
          : null,
    }
    setBusy(true)
    try {
      await onSubmit(input, image)
      if (addAnother) {
        // Same type and points as the item just saved: a test is usually a run of similar items.
        setStatement('')
        setSolution('')
        setVideo('')
        setNumericAnswer('')
        setHints([])
        setParts([])
        setEnChapterId('')
        setOptions(emptyOptions())
        setImage('keep')
        setSaved((n) => n + 1)
        document.getElementById('istatement')?.focus()
      } else {
        onClose()
      }
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    void save(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={isEdit ? 'Editează întrebarea' : 'Adaugă întrebare'}
      description="Enunțul, variantele și baremul pot conține LaTeX între $…$."
    >
      <form className="flex max-h-[75vh] flex-col gap-4 overflow-y-auto pr-1" onSubmit={submit} onPaste={onPaste}>
        {(!isEdit || typeEditable) && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="itype">Tip</Label>
            <select
              id="itype"
              className={selectClass}
              value={type}
              onChange={(e) => setType(e.target.value as QuizItemType)}
            >
              <option value="SINGLE_CHOICE">Grilă (o singură variantă corectă)</option>
              <option value="OPEN">Cu rezolvare (elevul trimite poza)</option>
              <option value="NUMERIC">Răspuns numeric (se corectează singur)</option>
            </select>
            {isEdit && (
              <p className="text-xs text-muted-foreground">
                Se poate schimba cât testul e ciornă. Enunțul rămâne; variantele, barem-ul sau răspunsul le completezi pentru
                noul tip.
              </p>
            )}
          </div>

        )}

        <div className="flex flex-col gap-2">
          <Label htmlFor="istatement">Enunț</Label>
          {/* Typeset as the student sees it; a click makes it editable (with the typeset preview under the box). */}
          <MathField id="istatement" label="Enunț" multiline livePreview value={statement} onChange={setStatement} />
        </div>

        {type === 'SINGLE_CHOICE' ? (
          <div className="flex flex-col gap-2">
            <Label>Variante (bifează corecta)</Label>
            {options.map((o, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="correct-option"
                  checked={o.correct}
                  onChange={() => setCorrect(i)}
                  aria-label={`Varianta ${optionLetter(i)}) corectă`}
                />
                <span aria-hidden="true" className="w-4 shrink-0 text-sm font-semibold">{optionLetter(i)})</span>
                <MathField
                  id={`ioption-${i}`}
                  label={`Varianta ${optionLetter(i)})`}
                  value={o.text}
                  onChange={(text) => setOptionText(i, text)}
                  onKeyDown={(e) => onOptionEnter(e, i)}
                  placeholder={`Varianta ${optionLetter(i)})`}
                />
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeOption(i)} disabled={options.length <= 2} aria-label="Șterge varianta">
                  ×
                </Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={addOption} className="self-start">
              Adaugă variantă
            </Button>
          </div>
        ) : null}

        {type === 'NUMERIC' && (
          <div className="flex flex-col gap-2">
            <Label htmlFor="inumeric">Răspunsul corect</Label>
            <Input
              id="inumeric"
              value={numericAnswer}
              onChange={(e) => setNumericAnswer(e.target.value)}
              maxLength={MAX_NUMBER_LENGTH}
              autoComplete="off"
              placeholder="3/4"
              className="w-44"
            />
            <p className="text-xs text-muted-foreground">
              Se acceptă orice formă cu aceeași valoare: 3/4, 0,75, 6/8. Rezultatele cu radicali sau unități rămân întrebări cu rezolvare.
            </p>
          </div>
        )}

        {type === 'OPEN' && (
          <div className="flex flex-col gap-2" data-testid="parts-editor">
            <Label>Cerințe a), b)… (opțional, ca la Subiectul III)</Label>
            {parts.map((part, i) => {
              const label = String.fromCharCode(97 + i)
              return (
                <div key={i} className="space-y-2 rounded-lg border p-2">
                  <div className="flex items-start gap-2">
                    <span className="mt-2 w-5 shrink-0 text-sm font-semibold">{label})</span>
                    <Textarea
                      value={part.statement}
                      onChange={(e) => setPart(i, { statement: e.target.value })}
                      placeholder={i === 0 ? 'Arată că $x = 25$.' : 'Calculează …'}
                      aria-label={`Cerința ${label})`}
                      className="min-h-14"
                    />
                    <Input
                      type="number"
                      min={0}
                      value={part.points}
                      onChange={(e) => setPart(i, { points: e.target.value })}
                      aria-label={`Puncte cerința ${label})`}
                      className="w-16 shrink-0"
                    />
                    <span className="mt-2 text-sm text-muted-foreground">p</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => setParts((prev) => prev.filter((_, j) => j !== i))}
                      aria-label={`Șterge cerința ${label})`}
                    >
                      ×
                    </Button>
                  </div>
                  <Textarea
                    value={part.solution}
                    onChange={(e) => setPart(i, { solution: e.target.value })}
                    placeholder={`Barem ${label}) (opțional)`}
                    aria-label={`Barem cerința ${label})`}
                    className="ml-7 min-h-12 w-[calc(100%-1.75rem)]"
                  />
                  <div className="ml-7 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <label htmlFor={`ipart-result-${i}`} className="text-sm">
                        Rezultat final {label}) <span className="text-muted-foreground">(opțional)</span>
                      </label>
                      <Input
                        id={`ipart-result-${i}`}
                        value={part.finalAnswer}
                        maxLength={MAX_NUMBER_LENGTH}
                        autoComplete="off"
                        onChange={(e) => setPart(i, { finalAnswer: e.target.value })}
                        placeholder="ex. 24"
                        className="w-32"
                      />
                    </div>
                    {part.finalAnswer.trim() !== '' && !isNumber(part.finalAnswer) && (
                      <p role="status" className="text-sm text-warning-foreground">
                        Scrie doar numărul: 12, 0,5, 1/2 sau 0,(3). Dacă rezultatul nu e un număr, lasă gol.
                      </p>
                    )}
                  </div>
                  {more && enChapters.length > 0 && (
                    <div className="ml-7">
                      <EnChapterSelect
                        id={`ienchapter-part-${i}`}
                        label={`Capitol EN cerința ${label})`}
                        value={part.enChapterId}
                        onChange={(value) => setPart(i, { enChapterId: value })}
                        chapters={enChapters}
                        autoId={initial?.parts?.[i]?.enChapterAuto}
                      />
                    </div>
                  )}
                </div>
              )
            })}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={parts.length >= MAX_PARTS}
              onClick={() => setParts((prev) => [...prev, { statement: '', points: prev.length === 0 ? '2' : '3', solution: '', enChapterId: '', finalAnswer: '' }])}
            >
              Adaugă cerința {String.fromCharCode(97 + parts.length)})
            </Button>
            <p className="text-xs text-muted-foreground">
              Fiecare cerință se notează separat la corectură; elevul trimite o singură rezolvare (poze) pentru toată întrebarea.
              Dacă scrii rezultatul final al unei cerințe, elevul îl tastează lângă poză, iar la corectură vezi dacă e
              corect și ți se propune punctajul întreg — fără AI.
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <Label htmlFor="ipoints">Punctaj</Label>
          <Input
            id="ipoints"
            type="number"
            min={0}
            value={type === 'OPEN' && parts.length > 0 ? String(partsTotal) : points}
            onChange={(e) => setPoints(e.target.value)}
            disabled={type === 'OPEN' && parts.length > 0}
            className="w-28"
          />
          {type === 'OPEN' && parts.length > 0 && (
            <p className="text-xs text-muted-foreground">Suma cerințelor de mai jos.</p>
          )}
        </div>

        {/* What most questions never need sits folded below: the folded line says what is already set. */}
        <details data-testid="item-more" open={more} onToggle={(e) => setMore(e.currentTarget.open)}
                 className="rounded-lg border px-3 py-2">
          <summary className="cursor-pointer text-sm font-medium">
            Mai multe opțiuni
            {moreSet.length > 0 && (
              <span data-testid="item-more-summary" className="ml-2 font-normal text-muted-foreground">({moreSet.join(' · ')})</span>
            )}
          </summary>
          <div className="mt-3 flex flex-col gap-4">
            <div className="flex flex-col gap-2" data-testid="image-field">
              <Label>Desen sau figură (opțional)</Label>
              {shownImage ? (
                <img src={shownImage} alt="Figura întrebării" className="max-h-56 w-fit rounded-lg border bg-white object-contain" />
              ) : (
                <p className="rounded-lg border border-dashed px-3 py-4 text-center text-sm text-muted-foreground">
                  Doar dacă enunțul are un desen, un grafic sau un tabel (ex. un triunghi, o dreaptă cu puncte). Fă o captură
                  (Win+Shift+S) și apasă Ctrl+V oriunde aici, sau alege un fișier.
                  {initial?.imageRequired && <span className="block font-medium text-warning-foreground">Întrebarea așteaptă o figură.</span>}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => imagePicker.current?.click()}>
                  {shownImage ? 'Înlocuiește imaginea' : 'Alege imaginea'}
                </Button>
                {shownImage && (
                  <Button type="button" size="sm" variant="outline" className="text-destructive"
                          onClick={() => setImage(initial?.image ? 'remove' : 'keep')}>
                    Scoate imaginea
                  </Button>
                )}
              </div>
              <input
                ref={imagePicker}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                aria-label="Fișierul imaginii"
                onChange={(e) => {
                  pickImage(e.target.files?.[0])
                  e.target.value = '' // the same file again still counts as a choice
                }}
              />
            </div>

            <div className="flex flex-col gap-2">
              <Label htmlFor="isection">Secțiune (opțional)</Label>
              <Textarea id="isection" rows={2} maxLength={300} value={section} onChange={(e) => setSection(e.target.value)}
                        placeholder={'SUBIECTUL I\nÎncercuiește litera corespunzătoare răspunsului corect.'} className="min-h-0" />
              <p className="text-xs text-muted-foreground">
                Ca la Evaluarea Națională: întrebările cu aceeași secțiune apar grupate sub titlu (primul rând) și numerotate de la 1.
                Gol = fără secțiune.
              </p>
            </div>

            {chapters.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="ichapter">Capitol</Label>
                <ChapterSelect
                  id="ichapter"
                  value={chapterId}
                  onChange={setChapterId}
                  chapters={chapters}
                  emptyLabel={quizChapterTitle ? `Ca la test (${quizChapterTitle})` : 'Ca la test (niciunul)'}
                />
              </div>
            )}
            {enChapters.length > 0 && (
              <div className="flex flex-col gap-2">
                <Label htmlFor="ienchapter">Capitol EN (unde ajunge elevul dacă greșește)</Label>
                <EnChapterSelect id="ienchapter" value={enChapterId} onChange={setEnChapterId} chapters={enChapters}
                                 autoId={initial?.enChapterAuto} />
              </div>
            )}
            {type === 'SINGLE_CHOICE' && (
              <div className="flex flex-col gap-2" data-testid="item-mistakes">
                <Label>Ce greșeală ascunde fiecare variantă greșită (opțional)</Label>
                {options.map((o, i) => !o.correct && (
                  <div key={i} className="flex items-start gap-2">
                    <span aria-hidden="true" className="mt-2 w-4 shrink-0 text-sm font-semibold">{optionLetter(i)})</span>
                    <Textarea
                      value={o.mistake}
                      onChange={(e) => setOptionMistake(i, e.target.value)}
                      maxLength={MAX_MISTAKE}
                      aria-label={`Greșeala din spatele variantei ${optionLetter(i)})`}
                      placeholder="Ai adunat numitorii. Aduci întâi la același numitor."
                      className="min-h-12"
                    />
                  </div>
                ))}
                <p className="text-xs text-muted-foreground">
                  Elevul care alege varianta citește textul ăsta la rezultat și la exersare.
                </p>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Label htmlFor="isolution">
                {type === 'OPEN' ? 'Barem / rezolvare (opțional)' : 'Rezolvare explicată (opțional)'}
              </Label>
              <Textarea id="isolution" value={solution} onChange={(e) => setSolution(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                Elevul o vede după trimitere (în rezultat) și, la exersare, imediat după ce răspunde.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="ivideo">Explicație video (opțional)</Label>
              <Input id="ivideo" type="url" value={video} maxLength={300} onChange={(e) => setVideo(e.target.value)}
                placeholder="https://youtu.be/…" />
              <p className="text-xs text-muted-foreground">
                Un link de YouTube. Elevul îl vede odată cu rezolvarea, niciodată înainte să răspundă.
              </p>
            </div>

            <div className="flex flex-col gap-2" data-testid="hints-editor">
              <Label>Indicii progresive (opțional, maxim {MAX_HINTS})</Label>
              {hints.map((h, i) => (
                <div key={i} className="flex items-start gap-2">
                  <span className="mt-2 w-5 text-xs text-muted-foreground">{i + 1}.</span>
                  <Textarea
                    value={h}
                    onChange={(e) => setHintText(i, e.target.value)}
                    placeholder={`Indiciul ${i + 1} — de la vag la concret`}
                    aria-label={`Indiciul ${i + 1}`}
                  />
                  <Button type="button" variant="ghost" size="icon-sm" onClick={() => removeHint(i)} aria-label={`Șterge indiciul ${i + 1}`}>
                    ×
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start"
                disabled={hints.length >= MAX_HINTS}
                onClick={() => setHints((prev) => [...prev, ''])}
              >
                Adaugă indiciu
              </Button>
              <p className="text-xs text-muted-foreground">
                Apar doar la exersare, unul câte unul, în ordinea de mai sus. Testul notat nu are indicii.
              </p>
              {tutorOn && initial && (
                <TutorHintsPanel
                  itemId={initial.id}
                  hintsLeft={MAX_HINTS - hints.length}
                  canUseAsSolution={type !== 'OPEN' && solution.trim() === ''}
                  onAddHint={(text) => setHints((prev) => (prev.length < MAX_HINTS ? [...prev, text] : prev))}
                  onUseAsSolution={setSolution}
                />
              )}
            </div>
          </div>
        </details>

        {saved > 0 && (
          <p role="status" className="text-sm text-success-foreground">
            ✓ {roCount(saved, 'întrebare salvată', 'întrebări salvate')}. Continuă cu următorul sau închide.
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{saved > 0 ? 'Închide' : 'Anulează'}</Button>
          {!isEdit && (
            <Button type="button" variant="secondary" disabled={busy || statement.trim() === ''} onClick={() => void save(true)}>
              Salvează și adaugă încă unul
            </Button>
          )}
          <Button type="submit" disabled={busy || statement.trim() === ''}>Salvează</Button>
        </div>
      </form>
    </Dialog>
  )
}
