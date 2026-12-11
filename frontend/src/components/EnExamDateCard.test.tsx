import { fireEvent, screen } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EnExamDateCard } from './EnExamDateCard'

const api = vi.hoisted(() => ({ getEnExamDate: vi.fn(), setEnExamDate: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

describe('EnExamDateCard', () => {
  beforeEach(() => {
    api.getEnExamDate.mockReset()
    api.setEnExamDate.mockReset()
  })

  it('shows the date every plan counts down to and saves a new one', async () => {
    api.getEnExamDate.mockResolvedValue('2027-06-17')
    api.setEnExamDate.mockResolvedValue('2027-06-18')

    renderWithQuery(<EnExamDateCard />)

    const input = await screen.findByLabelText('Data EN')
    expect(input).toHaveValue('2027-06-17')
    fireEvent.change(input, { target: { value: '2027-06-18' } }) // a date field takes a whole date, not keystrokes
    await userEvent.click(screen.getByRole('button', { name: 'Salvează data' }))

    expect(api.setEnExamDate).toHaveBeenCalledWith('2027-06-18')
    expect(await screen.findByRole('status')).toHaveTextContent('Salvat')
  })

  it('a saved date is still there on the way back, before the server answers again', async () => {
    api.getEnExamDate.mockResolvedValue('2027-06-17') // the server's date from before the change
    api.setEnExamDate.mockResolvedValue('2027-06-18')
    const first = renderWithQuery(<EnExamDateCard />)
    fireEvent.change(await screen.findByLabelText('Data EN'), { target: { value: '2027-06-18' } })
    await userEvent.click(screen.getByRole('button', { name: 'Salvează data' }))
    await screen.findByRole('status')
    first.unmount()

    renderWithQuery(<EnExamDateCard />, { client: first.client })
    expect(screen.getByLabelText('Data EN')).toHaveValue('2027-06-18')
    expect(screen.getByRole('button', { name: 'Salvează data' })).toBeDisabled() // nothing new to save
  })

  it('says that there are no plans until the date is set', async () => {
    api.getEnExamDate.mockResolvedValue(null)

    renderWithQuery(<EnExamDateCard />)

    expect(await screen.findByText(/Fără dată, elevii nu au plan/)).toBeInTheDocument()
    expect(screen.getByLabelText('Data EN')).toHaveValue('')
  })

  it("shows the server's sentence when the date is refused", async () => {
    api.getEnExamDate.mockResolvedValue('2027-06-17')
    api.setEnExamDate.mockRejectedValue({ status: 400, body: 'Data EN nu poate fi în trecut.' })

    renderWithQuery(<EnExamDateCard />)

    const input = await screen.findByLabelText('Data EN')
    fireEvent.change(input, { target: { value: '2020-01-01' } })
    await userEvent.click(screen.getByRole('button', { name: 'Salvează data' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Data EN nu poate fi în trecut.')
  })

  it('shows nothing when the date cannot be read', async () => {
    api.getEnExamDate.mockRejectedValue(new Error('500'))

    const { container } = renderWithQuery(<EnExamDateCard />)

    await vi.waitFor(() => expect(api.getEnExamDate).toHaveBeenCalled())
    expect(container).toBeEmptyDOMElement()
  })
})
