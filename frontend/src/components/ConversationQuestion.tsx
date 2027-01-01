import { Link } from 'react-router-dom'
import { MathContent } from '@/components/MathContent'
import { PartsView } from '@/components/PartsView'
import { ZoomableImage } from '@/components/QuestionImage'
import { Solution } from '@/components/Solution'
import { Button } from '@/components/ui/button'
import { questionImageUrl, type ConversationSummary } from '@/lib/api'
import { useConversationItem, type ConversationItem, type ConversationReader } from '@/lib/queries'

const PAPER: Record<ConversationReader, (c: ConversationSummary) => string> = {
  staff: (c) => `/admin/grading?attempt=${c.attemptId}`,
  parent: (c) => `/parent/children/${c.studentId}/attempts/${c.attemptId}`,
  student: (c) => `/quizzes/attempts/${c.attemptId}/result`,
}

/** The whole worked solution as one message: each requirement under its letter. */
function solutionText(item: ConversationItem): string {
  return [
    item.barem,
    ...(item.parts ?? []).map((p) => p.barem && `${p.label}) ${p.barem}`),
  ].filter(Boolean).join('\n')
}

/**
 * The question a conversation is about, over its messages: statement, figure, requirements and the solution in steps.
 * It reads the paper as each person may see it, so a student gets the solution only once their result shows it. The
 * teacher can put it in the message (`onUse`).
 */
export function ConversationQuestion({ conversation, reader, onUse }: {
  conversation: ConversationSummary
  reader: ConversationReader
  onUse: (text: string) => void
}) {
  const { data: item } = useConversationItem(conversation, reader)
  const solution = item ? solutionText(item) : ''
  return (
    <div data-testid="conversation-question" className="border-b bg-muted/40 text-sm">
      <div className="max-h-[50vh] space-y-2 overflow-y-auto px-4 pt-3">
        <p className="text-xs font-medium text-muted-foreground">Întrebarea din lucrare · {conversation.questionPoints ?? 0} p</p>
        <MathContent>{conversation.questionText ?? ''}</MathContent>
        {item?.image && (
          <ZoomableImage src={questionImageUrl(item.itemId, item.image)} alt="Figura întrebării" imgClassName="max-h-36" />
        )}
        {item && (
          <PartsView parts={(item.parts ?? []).map((p) => ({ label: p.label, statement: p.statement, points: p.points, barem: p.barem }))} />
        )}
        {item?.barem && (
          <div className="rounded-md bg-muted p-2">
            <Solution text={item.barem} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3 px-4 py-2">
        {reader === 'staff' && solution && (
          <Button type="button" size="xs" variant="outline" onClick={() => onUse(solution)}>Pune rezolvarea în mesaj</Button>
        )}
        <Link className="text-xs text-primary underline" to={PAPER[reader](conversation)}>Deschide lucrarea</Link>
      </div>
    </div>
  )
}
