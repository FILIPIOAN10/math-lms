import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SimulationSettingsDialog } from '@/components/SimulationSettingsDialog'

describe('SimulationSettingsDialog', () => {
  it('shows the class settings and saves the new ones', async () => {
    const load = vi.fn().mockResolvedValue({ grading: 'SELF', perWeek: 2 })
    const save = vi.fn().mockResolvedValue({ grading: 'TEACHER', perWeek: 1 })
    const onClose = vi.fn()
    render(<SimulationSettingsDialog classId={4} className="8B" onClose={onClose} load={load} save={save} />)

    expect(await screen.findByRole('radio', { name: /Elevul își corectează singur/ })).toBeChecked()
    expect(screen.getByLabelText('Simulări pe săptămână, de elev')).toHaveValue(2)

    await userEvent.click(screen.getByRole('radio', { name: /Le corectez eu/ }))
    await userEvent.clear(screen.getByLabelText('Simulări pe săptămână, de elev'))
    await userEvent.type(screen.getByLabelText('Simulări pe săptămână, de elev'), '1')
    await userEvent.click(screen.getByRole('button', { name: 'Salvează' }))

    expect(save).toHaveBeenCalledWith(4, { grading: 'TEACHER', perWeek: 1 })
    expect(onClose).toHaveBeenCalled()
  })

  it('says what went wrong and stays open', async () => {
    const save = vi.fn().mockRejectedValue(new Error('Alege între 0 și 14 simulări pe săptămână.'))
    const onClose = vi.fn()
    render(<SimulationSettingsDialog classId={4} className="8B" onClose={onClose}
      load={() => Promise.resolve({ grading: 'SELF', perWeek: 2 })} save={save} />)
    await userEvent.click(await screen.findByRole('button', { name: 'Salvează' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Alege între 0 și 14')
    expect(onClose).not.toHaveBeenCalled()
  })
})
