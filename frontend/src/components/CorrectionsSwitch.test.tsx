import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { renderWithQuery } from '@/test/query'
import { CorrectionsSwitch } from './CorrectionsSwitch'

const api = vi.hoisted(() => ({ getCorrectionsSwitch: vi.fn(), setCorrectionsSwitch: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

describe('CorrectionsSwitch', () => {
  beforeEach(() => {
    api.getCorrectionsSwitch.mockReset().mockResolvedValue({ enabled: false, practiceAllowed: false })
    api.setCorrectionsSwitch.mockReset().mockResolvedValue({ enabled: true, practiceAllowed: false })
  })

  it('turns the corrections of a test on', async () => {
    renderWithQuery(<CorrectionsSwitch quizId={4} />)
    const box = await screen.findByRole('checkbox')
    await userEvent.click(box)

    expect(api.setCorrectionsSwitch).toHaveBeenCalledWith(4, true)
    await vi.waitFor(() => expect(box).toBeChecked())
  })

  it('cannot be turned on while the test is open for practice', async () => {
    api.getCorrectionsSwitch.mockResolvedValue({ enabled: false, practiceAllowed: true })
    renderWithQuery(<CorrectionsSwitch quizId={4} />)
    expect(await screen.findByRole('checkbox')).toBeDisabled()
    expect(screen.getByText(/deschis la exersare/)).toBeInTheDocument()
  })
})
