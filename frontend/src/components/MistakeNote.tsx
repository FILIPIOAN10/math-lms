import { Link } from 'react-router-dom'
import { MathContent } from '@/components/MathContent'
import { buttonVariants } from '@/components/ui/button'
import { type TutorLessonLink } from '@/lib/api'
import { lessonHref, lessonLabel } from '@/lib/lessons'
import { cn } from '@/lib/utils'

/**
 * What the teacher wrote about the wrong option a student chose: their mistake, not the general solution. With the
 * lesson it comes from („De ce am greșit?”), a link to it at its page.
 */
export function MistakeNote({ text, lesson = null }: { text: string; lesson?: TutorLessonLink | null }) {
  return (
    <div data-testid="item-mistake" className="space-y-2 rounded-lg border-l-4 border-warning bg-warning/10 p-3 text-sm">
      <p className="text-xs font-medium text-warning-foreground">De ce e greșit</p>
      <MathContent>{text}</MathContent>
      {lesson && (
        <Link
          to={lessonHref(lesson)}
          className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'h-auto py-1.5 text-left whitespace-normal touch:h-auto touch:min-h-11')}
        >
          Deschide lecția {lessonLabel(lesson)}
          <span className="sr-only"> ({lesson.title})</span>
        </Link>
      )}
    </div>
  )
}
