import { MathContent } from '@/components/MathContent'
import { PartsView } from '@/components/PartsView'
import { QuestionImage } from '@/components/QuestionImage'
import type { StudentItemDto } from '@/lib/api'

/** What an open problem asks - statement, figure, requirements - beside the sheet the student writes on. */
export function QuestionStatement({ item, label }: { item: StudentItemDto; label: string }) {
  return (
    <>
      <p className="text-sm text-muted-foreground">Întrebarea {label} · {item.points} p</p>
      <MathContent>{item.statement}</MathContent>
      <QuestionImage itemId={item.id} image={item.image} />
      <PartsView parts={item.parts ?? []} />
    </>
  )
}
