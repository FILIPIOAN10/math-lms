import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { AiProposalPanel } from '@/components/grading/AiProposalPanel'
import type { AiProposal } from '@/lib/api'

const proposal = (over: Partial<AiProposal>): AiProposal => ({
  itemId: 1, status: 'DONE', points: 4, parts: [], reason: 'Lipsește justificarea.', confidence: 'LOW', error: null, ...over,
})

function renderPanel(p: AiProposal | null, over: { canRequest?: boolean; readOnly?: boolean } = {}) {
  const onRequest = vi.fn()
  const onAccept = vi.fn()
  render(<AiProposalPanel proposal={p} max={7} canRequest={over.canRequest ?? true} readOnly={over.readOnly ?? false}
                          onRequest={onRequest} onAccept={onAccept} />)
  return { onRequest, onAccept }
}

describe('AiProposalPanel', () => {
  it('with no proposal offers to ask for one, when the answer has photos and a barem', async () => {
    const { onRequest } = renderPanel(null)
    await userEvent.click(screen.getByRole('button', { name: 'Cere propunere AI' }))
    expect(onRequest).toHaveBeenCalled()
  })

  it('nothing to ask without photos or barem, or on a paper already graded', () => {
    renderPanel(null, { canRequest: false })
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('read-only hides the request button too', () => {
    renderPanel(null, { readOnly: true })
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('while the AI works it says the proposal comes in a few minutes', () => {
    renderPanel(proposal({ status: 'RUNNING', points: null }))
    expect(screen.getByRole('status')).toHaveTextContent('AI-ul citește rezolvarea')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('a failed proposal says why and can be asked again', async () => {
    const { onRequest } = renderPanel(proposal({ status: 'FAILED', points: null, error: 'poza e neclară' }))
    expect(screen.getByText('AI-ul nu a putut propune: poza e neclară')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Cere din nou' }))
    expect(onRequest).toHaveBeenCalled()
  })

  it('a ready proposal shows points, confidence and reason; accepting takes it', async () => {
    const { onAccept } = renderPanel(proposal({}))
    expect(screen.getByTestId('ai-proposal')).toHaveTextContent('Propunere AI: 4 / 7 p · încredere mică - verifică atent')
    expect(screen.getByTestId('ai-proposal')).toHaveTextContent('Lipsește justificarea.')
    await userEvent.click(screen.getByRole('button', { name: 'Acceptă propunerea AI' }))
    expect(onAccept).toHaveBeenCalled()
  })

  it('a ready proposal on a read-only paper cannot be accepted', () => {
    renderPanel(proposal({ confidence: 'HIGH' }), { readOnly: true })
    expect(screen.getByTestId('ai-proposal')).toHaveTextContent('încredere mare')
    expect(screen.queryByRole('button')).toBeNull()
  })
})
