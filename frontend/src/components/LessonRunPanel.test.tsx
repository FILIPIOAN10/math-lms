import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LessonRunPanel } from '@/components/LessonRunPanel'
import { ApiError, type LessonRun } from '@/lib/api'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({
  getLessonRun: vi.fn(),
  getWrittenLesson: vi.fn(),
  startLessonRun: vi.fn(),
  askLessonChanges: vi.fn(),
  continueLessonRun: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const run = (over: Partial<LessonRun> = {}): LessonRun => ({ enabled: true, status: null, step: null, error: null, ...over })
const show = () => renderWithQuery(<LessonRunPanel chapterId={7} pollMs={10} />)

describe('LessonRunPanel', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset().mockResolvedValue(undefined))
    api.getWrittenLesson.mockResolvedValue({ exists: false })
  })

  it('shows nothing while the flow is off, nor over a text the teacher corrected', async () => {
    api.getLessonRun.mockResolvedValue(run({ enabled: false }))
    const { container, unmount } = show()
    await waitFor(() => expect(api.getLessonRun).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
    unmount()

    api.getLessonRun.mockResolvedValue(run())
    api.getWrittenLesson.mockResolvedValue({ exists: true, editedByTeacher: true })
    const second = show()
    await waitFor(() => expect(api.getWrittenLesson).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(second.container).toBeEmptyDOMElement())
  })

  it('asks before it spends, follows the steps, and reads the draft once it is saved', async () => {
    api.getLessonRun.mockResolvedValue(run())
    show()
    fireEvent.click(await screen.findByRole('button', { name: 'Scrie lecția cu AI' }))
    expect(api.startLessonRun).not.toHaveBeenCalled()

    api.getLessonRun.mockResolvedValue(run({ status: 'RUNNING', step: 'check' }))
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Scrie lecția' }))
    await waitFor(() => expect(api.startLessonRun).toHaveBeenCalledWith(7))
    expect(await screen.findByRole('status')).toHaveTextContent('verifică fiecare afirmație')
    expect(screen.queryByRole('button', { name: /Scrie lecția/ })).not.toBeInTheDocument()

    const reads = api.getWrittenLesson.mock.calls.length
    api.getLessonRun.mockResolvedValue(run({ status: 'WAITING', step: 'teacher' }))
    expect(await screen.findByText(/Ciorna e mai jos/)).toBeInTheDocument()
    await waitFor(() => expect(api.getWrittenLesson.mock.calls.length).toBeGreaterThan(reads))
  })

  it("sends the teacher's remarks back to the AI", async () => {
    api.getLessonRun.mockResolvedValue(run({ status: 'WAITING', step: 'teacher' }))
    show()
    const box = await screen.findByRole('textbox')
    const button = screen.getByRole('button', { name: 'Trimite observațiile' })
    expect(button).toBeDisabled()
    fireEvent.change(box, { target: { value: ' Mai multe exemple. ' } })
    fireEvent.click(button)
    await waitFor(() => expect(api.askLessonChanges).toHaveBeenCalledWith(7, 'Mai multe exemple.'))
  })

  it('a stopped run says why and goes on; a refusal is shown', async () => {
    api.getLessonRun.mockResolvedValue(run({ status: 'FAILED', step: 'check', error: 'Google nu răspunde acum.' }))
    api.continueLessonRun.mockRejectedValue(new ApiError(409, 'Lecția nu s-a oprit. Reîncarcă pagina.'))
    show()
    expect(await screen.findByText('Google nu răspunde acum.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Continuă' }))
    expect(await screen.findByText('Lecția nu s-a oprit. Reîncarcă pagina.')).toBeInTheDocument()
  })
})
