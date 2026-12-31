import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { WhatsNewDialog } from '@/components/WhatsNewDialog'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

it('shows the student what is new for students, not what is for others', async () => {
  const onClose = vi.fn()
  render(<WhatsNewDialog role="STUDENT" open onClose={onClose} />)
  expect(screen.getByRole('dialog', { name: 'Ce e nou' })).toBeInTheDocument()
  expect(screen.getByText('Poți ascunde ceasul la test')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Închide' }))
  expect(onClose).toHaveBeenCalled()
})

it('a parent does not read about the test clock', () => {
  render(<WhatsNewDialog role="PARENT" open onClose={vi.fn()} />)
  expect(screen.queryByText('Poți ascunde ceasul la test')).toBeNull()
  expect(screen.getByText('Primești răspuns la mesajele tale')).toBeInTheDocument()
})
