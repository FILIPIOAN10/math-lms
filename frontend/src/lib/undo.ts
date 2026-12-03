import { toast } from '@/lib/toast'
import { errorMessage } from '@/lib/errors'

/**
 * 3.6: do it now, offer a way back. The toast stays 8 seconds with "Anulează"; pressing it runs `onUndo`. A failed
 * undo (too late, someone started the test) says why in a toast of its own - the action already happened.
 */
export function undoToast(message: string, onUndo: () => Promise<void> | void, key?: string): number {
  return toast({
    message,
    key,
    action: {
      label: 'Anulează',
      onClick: () => {
        Promise.resolve()
          .then(onUndo)
          .catch((e) => toast({ message: errorMessage(e), tone: 'danger' }))
      },
    },
  })
}
