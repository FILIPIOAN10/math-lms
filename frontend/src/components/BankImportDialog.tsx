import { useState } from 'react'
import { QuestionBankBrowser } from '@/components/QuestionBankBrowser'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { importBankItems as importRequest } from '@/lib/api'
import { errorMessage } from '@/lib/errors'

interface Props {
  open: boolean
  onClose: () => void
  quizId: number
  onAdded: (added: number) => Promise<void> | void
  importBankItems?: typeof importRequest
}

/** "Adaugă din bancă" in the test editor: the bank in a dialog; the ticked questions are copied to the end of the test. */
export function BankImportDialog({ open, onClose, quizId, onAdded, importBankItems = importRequest }: Props) {
  const [selected, setSelected] = useState<number[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function add() {
    setBusy(true)
    setError(null)
    try {
      const { added } = await importBankItems(quizId, selected)
      await onAdded(added)
      onClose()
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} wide title="Adaugă din banca de întrebări"
      description="Bifează întrebările; copiile lor ajung la sfârșitul testului, cu variante, indicii și poze.">
      <div className="space-y-4">
        <QuestionBankBrowser selected={selected} onSelectedChange={setSelected} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>Renunță</Button>
          <Button disabled={selected.length === 0 || busy} onClick={() => void add()}>
            {busy ? 'Se adaugă…' : selected.length <= 1 ? 'Adaugă întrebarea' : `Adaugă ${selected.length} întrebări`}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
