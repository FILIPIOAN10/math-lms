import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { sendFeedback } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useRefresh } from '@/lib/queries'
import { queryKeys } from '@/lib/queryKeys'
import { toast } from '@/lib/toast'

/** What the server takes (Feedback.MAX_MESSAGE). */
const MAX_MESSAGE = 2000

/**
 * „Spune-ne ce nu merge”: a few words to the admin, with the page the person is on sent along so they need not describe
 * it. What was typed stays when the dialog is closed or the sending fails.
 */
export function FeedbackDialog({ open, onClose, page }: { open: boolean; onClose: () => void; page: string }) {
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = useId()
  const refresh = useRefresh()

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending || !message.trim()) return
    setSending(true)
    setError(null)
    try {
      await sendFeedback(message.trim(), page)
      void refresh(queryKeys.feedback.mine())
      setMessage('')
      onClose()
      toast({ message: 'Mulțumim! Mesajul a ajuns la administrator.', tone: 'success' })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title="Spune-ne ce nu merge"
      description="Mesajul ajunge la administratorul aplicației, cu numele tău și pagina pe care ești acum."
    >
      <form onSubmit={submit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor={id}>Ce s-a întâmplat?</Label>
          <Textarea id={id} rows={5} maxLength={MAX_MESSAGE} value={message} onChange={(e) => setMessage(e.target.value)} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose}>Renunță</Button>
          <Button type="submit" disabled={sending || !message.trim()}>{sending ? 'Se trimite…' : 'Trimite'}</Button>
        </div>
      </form>
    </Dialog>
  )
}
