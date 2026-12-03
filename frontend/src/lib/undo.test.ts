import { beforeEach, describe, expect, it, vi } from 'vitest'
import { clearToasts, readToasts } from '@/lib/toast'
import { undoToast } from '@/lib/undo'
import { ApiError } from '@/lib/api'

beforeEach(() => clearToasts())

describe('undoToast', () => {
  it('shows the message with "Anulează", which runs the undo', async () => {
    const onUndo = vi.fn().mockResolvedValue(undefined)
    undoToast('Întrebarea 2 a fost ștearsă.', onUndo)
    const [shown] = readToasts()
    expect(shown.message).toBe('Întrebarea 2 a fost ștearsă.')
    expect(shown.action?.label).toBe('Anulează')
    shown.action?.onClick()
    await vi.waitFor(() => expect(onUndo).toHaveBeenCalled())
  })

  it('a failed undo says why', async () => {
    undoToast('Șters.', () => Promise.reject(new ApiError(409, 'Prea târziu.')))
    readToasts()[0].action?.onClick()
    await vi.waitFor(() => expect(readToasts().some((t) => t.message === 'Prea târziu.' && t.tone === 'danger')).toBe(true))
  })
})
