import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { QuizSettings } from '@/components/quiz/QuizSettings'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({
  getShuffle: vi.fn(), setShuffle: vi.fn(), getCorrectionsSwitch: vi.fn(), setCorrectionsSwitch: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

describe('QuizSettings', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.getShuffle.mockResolvedValue({ items: false, options: false })
    api.getCorrectionsSwitch.mockResolvedValue({ enabled: false, practiceAllowed: false })
  })

  it('waits folded, saying what it is set to, and the line follows a change', async () => {
    api.setShuffle.mockResolvedValue({ items: true, options: false })
    renderWithQuery(<QuizSettings quizId={4} shuffle corrections />)
    const box = await screen.findByTestId('student-settings')
    await waitFor(() => expect(box).toHaveTextContent('Setări pentru elevi · aceeași ordine la toți · fără corecturi pentru puncte'))
    expect(box).not.toHaveAttribute('open')

    await userEvent.click(screen.getByText('Setări pentru elevi'))
    await userEvent.click(screen.getByRole('checkbox', { name: /Amestecă întrebările/ }))
    await waitFor(() => expect(box).toHaveTextContent('Setări pentru elevi · întrebări amestecate · fără corecturi pentru puncte'))
  })

  it('asks only for what the test can use, and shows nothing when nothing could be read', async () => {
    api.getCorrectionsSwitch.mockRejectedValue(new Error('403'))
    renderWithQuery(<QuizSettings quizId={4} shuffle={false} corrections />)
    await waitFor(() => expect(api.getCorrectionsSwitch).toHaveBeenCalled())
    expect(api.getShuffle).not.toHaveBeenCalled()
    expect(screen.queryByTestId('student-settings')).not.toBeInTheDocument()
  })
})
