import { type ReactNode } from 'react'
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import { cn } from '@/lib/utils'

/**
 * A controlled modal dialog built on Base UI. Kept intentionally small: the caller owns
 * `open` state and renders the form/content and its own action buttons as children.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  finalFocus,
  wide = false,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  /** Where focus goes on close: return an element, or true for the default (back to what opened the dialog). */
  finalFocus?: () => HTMLElement | boolean | null
  /** Room for a longer form (e.g. text with its rendered preview). */
  wide?: boolean
  children: ReactNode
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="dialog-backdrop fixed inset-0 z-40 bg-black/40" />
        <DialogPrimitive.Popup
          finalFocus={finalFocus}
          // On a phone a sheet from the bottom edge, in reach of the thumb; from 640 px up a card in the middle.
          className={cn(
            'dialog-popup fixed z-50 overflow-y-auto bg-card p-5 text-card-foreground shadow-lg ring-1 ring-foreground/10 outline-none',
            'inset-x-0 bottom-0 mx-auto max-h-[90dvh] rounded-t-2xl pb-[calc(1.25rem+env(safe-area-inset-bottom))]',
            'sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100%-2rem)] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:pb-5',
            wide ? 'max-w-2xl' : 'max-w-md',
          )}>
          <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-muted-foreground/30 sm:hidden" />
          <DialogPrimitive.Title className="text-lg font-medium">{title}</DialogPrimitive.Title>
          {description && (
            <DialogPrimitive.Description className="mt-1 text-sm text-muted-foreground">
              {description}
            </DialogPrimitive.Description>
          )}
          <div className="mt-4">{children}</div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}
