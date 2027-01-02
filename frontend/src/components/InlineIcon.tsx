import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** A small icon at the start of a line of text, in the text's own colour; the words beside it say the same. */
export function InlineIcon({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return <Icon aria-hidden="true" className={cn('mr-1 inline size-[1.1em] shrink-0 align-[-0.15em]', className)} />
}
