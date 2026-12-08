import { MathContent } from '@/components/MathContent'

/** The worked solution under a checked question: a small "Rezolvare" label over the maths. */
export function Solution({ text }: { text: string }) {
  return (
    <div className="text-foreground">
      <p className="text-xs font-medium text-muted-foreground">Rezolvare</p>
      <MathContent>{text}</MathContent>
    </div>
  )
}
