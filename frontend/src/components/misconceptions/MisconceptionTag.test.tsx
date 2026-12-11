import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { MisconceptionTagSelect } from '@/components/misconceptions/MisconceptionTag'
import { suggestedName } from '@/lib/misconceptions'
import type { MisconceptionTagging } from '@/lib/useMisconceptionTagging'
import type { OptionStat } from '@/lib/api'

const option = (over: Partial<OptionStat> = {}): OptionStat => ({
  id: 21, letter: 'b', text: '3/4', correct: false, chosen: 2, mistake: 'A adunat numitorii.', ...over,
})

const tagging = (over: Partial<MisconceptionTagging> = {}): MisconceptionTagging => ({
  catalogue: [{ id: 4, name: 'Adună numitorii', explanation: null, chapter: null, options: 1, editable: true }],
  tags: {},
  tag: vi.fn().mockResolvedValue(undefined),
  addAndTag: vi.fn().mockResolvedValue(undefined),
  ...over,
})

describe('MisconceptionTagSelect', () => {
  it('tags a wrong option with a catalogue mistake and untags it', async () => {
    const t = tagging()
    const { rerender } = render(<MemoryRouter><MisconceptionTagSelect option={option()} tagging={t} /></MemoryRouter>)

    await userEvent.selectOptions(screen.getByLabelText('Greșeala tipică'), '4')
    expect(t.tag).toHaveBeenCalledWith(21, 4)

    rerender(<MemoryRouter><MisconceptionTagSelect option={option()} tagging={{ ...t, tags: { 21: 4 } }} /></MemoryRouter>)
    expect(screen.getByLabelText('Greșeala tipică')).toHaveValue('4')
    expect(screen.queryByRole('option', { name: /Fă din explicație/ })).not.toBeInTheDocument()
    await userEvent.selectOptions(screen.getByLabelText('Greșeala tipică'), '')
    expect(t.tag).toHaveBeenCalledWith(21, null)
  })

  it('makes a new catalogue mistake, offering a short explanation as its name', async () => {
    const t = tagging()
    render(<MemoryRouter><MisconceptionTagSelect option={option()} tagging={t} /></MemoryRouter>)

    await userEvent.selectOptions(screen.getByLabelText('Greșeala tipică'), 'new')
    const name = screen.getByRole('textbox', { name: 'Numele greșelii noi pentru varianta b)' })
    expect(name).toHaveValue('A adunat numitorii.')
    await userEvent.clear(name)
    await userEvent.type(name, 'Adună numitorii')
    await userEvent.click(screen.getByRole('button', { name: 'Adaugă și etichetează' }))

    expect(t.addAndTag).toHaveBeenCalledWith(21, 'Adună numitorii')
    expect(t.tag).not.toHaveBeenCalled()
  })

  it('asks for a name when the explanation is a whole sentence', async () => {
    render(<MemoryRouter><MisconceptionTagSelect option={option({ mistake: 'x'.repeat(81) })} tagging={tagging()} /></MemoryRouter>)

    await userEvent.selectOptions(screen.getByLabelText('Greșeala tipică'), 'new')

    expect(screen.getByRole('textbox', { name: /Numele greșelii noi/ })).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Adaugă și etichetează' })).toBeDisabled()
  })

  it('says the refusal next to the select', async () => {
    const t = tagging({ tag: vi.fn().mockRejectedValue(new Error('Varianta nu mai există.')) })
    render(<MemoryRouter><MisconceptionTagSelect option={option()} tagging={t} /></MemoryRouter>)

    await userEvent.selectOptions(screen.getByLabelText('Greșeala tipică'), '4')

    expect(await screen.findByRole('alert')).toHaveTextContent('Varianta nu mai există.')
  })

  it('names a new mistake after a short explanation only', () => {
    expect(suggestedName('  A adunat   numitorii. ')).toBe('A adunat numitorii.')
    expect(suggestedName('cuvânt '.repeat(20))).toBe('')
    expect(suggestedName(null)).toBe('')
  })
})
