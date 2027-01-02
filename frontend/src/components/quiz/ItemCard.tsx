import { TriangleAlert } from 'lucide-react'
import { InlineIcon } from '@/components/InlineIcon'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { MathContent } from '@/components/MathContent'
import { QuestionImage } from '@/components/QuestionImage'
import { PartsView } from '@/components/PartsView'
import { Solution } from '@/components/Solution'
import { RowMenu, type RowMenuItem } from '@/components/RowMenu'
import type { QuizItemDto } from '@/lib/api'
import { hasVariantsInStatement } from '@/lib/importItems'
import { itemTypeLabel } from '@/lib/numericAnswer'
import { optionLetter } from '@/lib/format'

/**
 * One question in the test editor: its number, type and points, the chapter chips, the statement with its picture,
 * the requirements and the options, the worked solution (only the teacher opens this page), and the warnings that block publishing. Moving and deleting sit in the ⋯ menu
 * (`menu`, empty once students took the test).
 */
export function ItemCard({ item, label, local, chapterTitle, enChapter, onEdit, onAdjustFigure, menu }: {
  item: QuizItemDto
  /** The full number ("II.3"), for the screen reader labels. */
  label: string
  /** The number shown on the card. */
  local: string | number
  /** The mastery-map chapter's title; null when the question has none. */
  chapterTitle: string | null
  /** The EN chapter a wrong answer sends the student to, set or automatic. */
  enChapter: { code: string; title: string } | null
  onEdit: () => void
  /** Cut the picture again from the part of the imported page kept around it; shown only where one was kept. */
  onAdjustFigure?: () => void
  menu: RowMenuItem[]
}) {
  return (
        <Card>
          <CardContent className="space-y-2 py-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-medium">
                {local}. {itemTypeLabel(item.type)} · {item.points} p
                {item.chapterId !== null && (
                  <span className="ml-2 rounded-md bg-info/15 px-1.5 py-0.5 text-xs font-medium text-info-foreground">
                    {chapterTitle ?? 'alt capitol'}
                  </span>
                )}
                {enChapter && (
                  <span
                    data-testid="item-en-chapter"
                    title={`Dacă greșește, elevul e trimis la ${enChapter.code} ${enChapter.title}`
                      + (item.enChapterId == null ? ' (automat, după enunț sau locul din test)' : '')}
                    className="ml-2 rounded-md bg-accent px-1.5 py-0.5 text-xs font-medium text-accent-foreground"
                  >
                    → {enChapter.code}
                  </span>
                )}
              </p>
              {/* Deleting sits behind ⋯ (with its own confirmation), not as a red button on every card. */}
              <div className="flex shrink-0 items-center gap-2">
                <Button size="xs" variant="outline" onClick={onEdit} aria-label={`Editează întrebarea ${label}`}>
                  Editează
                </Button>
                {menu.length > 0 && <RowMenu label={`Mai multe acțiuni pentru întrebarea ${label}`} items={menu} />}
              </div>
            </div>
            <MathContent className="text-sm">{item.statement}</MathContent>
            <QuestionImage itemId={item.id} image={item.image} />
            {item.image && item.figureBox && onAdjustFigure && (
              <Button size="xs" variant="outline" onClick={onAdjustFigure} aria-label={`Ajustează decupajul întrebării ${label}`}>
                Ajustează decupajul
              </Button>
            )}
            {item.type === 'OPEN' && (item.parts ?? []).length === 0 && hasVariantsInStatement(item.statement) && (
              <p data-testid="variants-in-statement" className="text-sm font-medium text-warning-foreground">
                <InlineIcon icon={TriangleAlert} />
                Variantele a), b)… sunt scrise în enunț, așa că elevul nu le poate bifa (primește doar „Fă o poză”).
                Șterge întrebarea și adaug-o ca grilă, sau import-o din nou cu * la varianta corectă (ex. „*b)”).
              </p>
            )}
            {item.imageRequired && !item.image && (
              <p data-testid="image-missing" className="text-sm font-medium text-warning-foreground">
                <InlineIcon icon={TriangleAlert} />
                Lipsește imaginea — apasă „Editează” și lipește figura (Ctrl+V).
              </p>
            )}
            <PartsView
              parts={(item.parts ?? []).map((p) => ({ label: p.label, statement: p.statement, points: p.points, barem: p.solution }))}
            />
            {item.type === 'NUMERIC' && (
              <p className="text-sm font-medium text-success-foreground">✓ Răspuns corect: {item.numericAnswer}</p>
            )}
            {item.type === 'SINGLE_CHOICE' && (
              <ul className="space-y-1 text-sm">
                {item.options.map((o, i) => (
                  <li key={o.id} className={o.correct ? 'font-medium text-success-foreground' : ''}>
                    {o.correct ? '✓ ' : ''}
                    {optionLetter(i)}){' '}
                    <MathContent inline>{o.text}</MathContent>
                  </li>
                ))}
              </ul>
            )}
            {item.type === 'SINGLE_CHOICE' && !item.options.some((o) => o.correct) && (
              <p data-testid="no-correct-answer" className="text-sm font-medium text-warning-foreground">
                <InlineIcon icon={TriangleAlert} />
                Fără răspuns corect: îl pune baremul sau îl bifezi în „Editează”.
              </p>
            )}
            {item.solution && (
              <div className="rounded-md bg-muted p-2 text-sm">
                <Solution text={item.solution} />
              </div>
            )}
          </CardContent>
        </Card>
  )
}
