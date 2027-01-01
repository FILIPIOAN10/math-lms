import { act, render, screen } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { FormulasNotice } from '@/components/FormulasNotice'

const state = vi.hoisted(() => ({ missing: false, tell: () => undefined as void }))
vi.mock('@/lib/katex', () => ({
  formulasMissing: () => state.missing,
  subscribeToFormulas: (listener: () => void) => {
    state.tell = listener
    return () => undefined
  },
  loadKatex: () => Promise.resolve(),
}))

it('shows only while the formulas are missing, with the way to get them', () => {
  render(<FormulasNotice />)
  expect(screen.queryByTestId('formulas-notice')).not.toBeInTheDocument()

  act(() => { state.missing = true; state.tell() })
  expect(screen.getByRole('alert')).toHaveTextContent('Formulele nu s-au încărcat')
  expect(screen.getByRole('button', { name: 'Reîncarcă' })).toBeInTheDocument()

  act(() => { state.missing = false; state.tell() })
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})
