import { screen, waitFor } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ShuffleSwitches } from '@/components/ShuffleSwitches'

describe('ShuffleSwitches', () => {
  it('shows the test\'s switches and saves one change at a time', async () => {
    const getShuffle = vi.fn().mockResolvedValue({ items: false, options: true })
    const setShuffle = vi.fn().mockResolvedValue({ items: true, options: true })
    renderWithQuery(<ShuffleSwitches quizId={4} getShuffle={getShuffle} setShuffle={setShuffle} />)

    const items = await screen.findByRole('checkbox', { name: /Amestecă întrebările/ })
    expect(items).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Amestecă variantele de la grile' })).toBeChecked()

    await userEvent.click(items)

    expect(setShuffle).toHaveBeenCalledWith(4, { items: true, options: true })
    await waitFor(() => expect(items).toBeChecked())
  })

  it('a switch just changed is still changed when coming back to the test, without asking again', async () => {
    const getShuffle = vi.fn().mockResolvedValue({ items: false, options: true }) // the server's switches from before
    const setShuffle = vi.fn().mockResolvedValue({ items: true, options: true })
    const first = renderWithQuery(<ShuffleSwitches quizId={4} getShuffle={getShuffle} setShuffle={setShuffle} />)
    const items = await screen.findByRole('checkbox', { name: /Amestecă întrebările/ })
    await userEvent.click(items)
    await waitFor(() => expect(items).toBeChecked())
    first.unmount()

    renderWithQuery(<ShuffleSwitches quizId={4} getShuffle={getShuffle} setShuffle={setShuffle} />, { client: first.client })
    expect(screen.getByRole('checkbox', { name: /Amestecă întrebările/ })).toBeChecked()
    expect(getShuffle).toHaveBeenCalledTimes(1)
  })

  it('shows nothing when the switches cannot be read', async () => {
    const getShuffle = vi.fn().mockRejectedValue(new Error('down'))
    renderWithQuery(<ShuffleSwitches quizId={4} getShuffle={getShuffle} />)

    await waitFor(() => expect(getShuffle).toHaveBeenCalled())
    expect(screen.queryByTestId('shuffle-switches')).not.toBeInTheDocument()
  })
})
