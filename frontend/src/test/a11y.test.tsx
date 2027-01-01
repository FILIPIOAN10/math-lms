import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { AdminAttemptDetail, AdminItemReview, AiProposal, PrincipalClass, StudentItemDto } from '@/lib/api'
import { axeViolations } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: null, loading: false, login: vi.fn(), verifyTwoFactor: vi.fn() }),
}))

import { LoginPage } from '@/pages/LoginPage'
import { QuestionCard } from '@/components/take/QuestionCard'
import { QuestionNav } from '@/components/take/QuestionNav'
import { TakeHeader, TopBanner } from '@/components/take/TakeHeader'
import { ResponsePhotos } from '@/components/take/ResponsePhotos'
import { OpenItemGrader } from '@/components/grading/OpenItemGrader'
import { AiProposalPanel } from '@/components/grading/AiProposalPanel'
import { NewTestDialog } from '@/components/quiz/NewTestDialog'
import { ItemDialog } from '@/components/quiz/ItemDialog'
import { PrincipalHome } from '@/components/home/PrincipalHome'
import { ParentAnswerForm } from '@/components/consent/ParentAnswerForm'
import { StudentConsentDialog } from '@/components/consent/StudentConsents'
import { PrivacyPage } from '@/pages/PrivacyPage'

/**
 * One axe pass over the screens most people use: signing in, taking a test, grading an answer, writing a question,
 * the principal's board, the agreement for an account (parents who never saw the app open it). A new problem there (a field with no label, a button with no name, a wrong ARIA attribute)
 * fails here with the rule and the element. The student's and the parent's pages are checked whole, in their own test
 * files (axeAfterEach).
 */
describe('accessibility (axe)', () => {
  it('sign-in page', async () => {
    const { container } = render(<MemoryRouter><LoginPage /></MemoryRouter>)
    expect(await axeViolations(container)).toEqual([])
  })

  it('a test being taken: timer, header, a grilă, a numeric and an open question, the bottom bar', async () => {
    const grila: StudentItemDto = {
      id: 1, position: 0, type: 'SINGLE_CHOICE', statement: 'Cât face 2 + 2?', points: 5, hintCount: 0,
      options: [{ id: 10, position: 0, text: '3' }, { id: 11, position: 1, text: '4' }] as StudentItemDto['options'],
    }
    const numeric: StudentItemDto = { ...grila, id: 2, type: 'NUMERIC', options: [] }
    const open: StudentItemDto = { ...grila, id: 3, type: 'OPEN', options: [], parts: [{ id: 7, label: 'a', statement: 'Aria', points: 2, asksResult: true }] }
    const card = (item: StudentItemDto, label: string, photos: React.ReactNode = null) => (
      <QuestionCard item={item} label={label} local={Number(label)} practice={false} timeUp={false} flagged={label === '2'}
        onToggleFlag={vi.fn()} selected={item.type === 'SINGLE_CHOICE' ? 11 : undefined} onChoose={vi.fn()} askConfidence
        confidence={null} onRate={vi.fn()} number="" onTypeNumber={vi.fn()} onCommitNumber={vi.fn()} onCheckNumber={vi.fn()}
        partResults={{}} onTypePartResult={vi.fn()} onCommitPartResults={vi.fn()} feedback={undefined} hints={[]}
        hintBusy={false} onAskHint={vi.fn()} syncStatus={undefined} saving={false} error={undefined} photos={photos} />
    )
    const { container } = render(
      <MemoryRouter>
        <main>
          <TopBanner timeLeft={540} timeUp={false} tone="warning" practice={false}
            status={{ answered: 2, total: 3, pendingCount: 1, online: false, waiting: false, sending: false }} />
          <TakeHeader title="Teză" description={null} practice={false} onePerScreen={false} onSwitchOnePerScreen={vi.fn()}
            timesLeft={1} focusTracked={false} practiceOnly={null} storageFailed={false} online={false} waiting={false} pendingCount={1} />
          {card(grila, '1')}
          {card(numeric, '2')}
          {card(open, '3', <ResponsePhotos attemptId={1} itemId={3} label="3" pages={[41]} problems={{ 41: 'blurry' }} busy={false}
            timeUp={false} feedback={undefined} onUpload={vi.fn()} onRetake={vi.fn()} onKeep={vi.fn()} onRemove={vi.fn()}
            onView={vi.fn()} onInk={vi.fn()} />)}
          <QuestionNav questions={[{ id: 1, label: '1', answered: true }, { id: 2, label: '2', answered: false }, { id: 3, label: '3', answered: true }]}
            currentId={2} flagged={new Set([2])} statusOf={() => undefined} buttons={new Map()} onGo={vi.fn()} practice={false}
            leaving={false} submitting={false} leaveDisabled={false}
            uploading={false} onLeave={vi.fn()} onSubmit={vi.fn()} />
        </main>
      </MemoryRouter>,
    )
    expect(await axeViolations(container)).toEqual([])
  })

  it('grading an open answer, with the AI proposal', async () => {
    const item: AdminItemReview = {
      itemId: 12, position: 0, type: 'OPEN', statement: 'Arată că...', points: 3, barem: 'Pasul 1: 1p',
      selectedOptionText: null, correctOptionText: null, correct: null, awardedPoints: null, photoUploaded: true,
      photoIds: [41], teacherComment: null,
    }
    const proposal: AiProposal = { itemId: 12, status: 'DONE', points: 2, parts: [], reason: 'Lipsește un pas.', confidence: 'MEDIUM', error: null }
    const { container } = render(
      <main>
        <OpenItemGrader attempt={{ attemptId: 1, status: 'SUBMITTED' } as AdminAttemptDetail} item={item}
          bank={{ snippets: [], add: vi.fn(), remove: vi.fn() } as never} autoFocus={false} onGraded={vi.fn()}
          registerFlush={vi.fn()} onStatus={vi.fn()} aiOn aiProposal={proposal} onRequestAiProposal={vi.fn()} onWritten={vi.fn()} registerInkFlush={vi.fn()} onInkStatus={vi.fn()} onSpoken={vi.fn()}
                    registerVoiceFlush={vi.fn()} onVoiceStatus={vi.fn()} />
        <AiProposalPanel proposal={proposal} max={3} canRequest readOnly={false} onRequest={vi.fn()} onAccept={vi.fn()} />
      </main>,
    )
    expect(await axeViolations(container)).toEqual([])
  })

  it('starting a test and writing a question (dialogs)', async () => {
    render(<MemoryRouter><NewTestDialog open onOpenChange={vi.fn()} fromPhotos onBlank={vi.fn()} onTemplate={vi.fn()} onSchool={vi.fn()} /></MemoryRouter>)
    expect(await axeViolations(screen.getByRole('dialog'))).toEqual([])
  })

  it('the question editor', async () => {
    render(<ItemDialog open onClose={vi.fn()} initial={null} onSubmit={vi.fn()} />)
    expect(await axeViolations(screen.getByRole('dialog'))).toEqual([])
  })

  it('the privacy page, a parent\'s answer and the teacher\'s dialog about it', async () => {
    const privacy = { operator: 'Școala 1', contact: 'date@scoala.ro', version: '1', aiQuestions: true, aiPhotos: true }
    const page = renderWithQuery(<MemoryRouter><PrivacyPage /></MemoryRouter>)
    expect(await axeViolations(page.container)).toEqual([])
    page.unmount()

    const form = render(<MemoryRouter><main><ParentAnswerForm studentName="Ana" answeredBy={null} privacy={privacy} askName onAnswer={vi.fn()} /></main></MemoryRouter>)
    expect(await axeViolations(form.container)).toEqual([])
    form.unmount()

    renderWithQuery(
      <MemoryRouter>
        <StudentConsentDialog
          student={{ id: 1, email: 'a@x.ro', fullName: 'Ana', role: 'STUDENT', parentId: null, parentName: null }}
          consent={{ studentId: 1, state: 'WAITING', parentEmail: 'm@x.ro', sentAt: '2026-12-22T10:00:00Z', answeredBy: null, answeredAt: null, parentName: null, ai: false, erasureRequested: false }}
          onClose={vi.fn()} onDone={vi.fn()}
        />
      </MemoryRouter>,
    )
    expect(await axeViolations(screen.getByRole('dialog'))).toEqual([])
  })

  it('the principal\'s board', async () => {
    const classes: PrincipalClass[] = [{ id: 3, name: '8B', students: 24, teachers: ['Popescu'], average: 72.5, averageHidden: false, activeLast7Days: 18, papersLast30Days: 40, simulations: 2 }]
    const { container } = renderWithQuery(<MemoryRouter><main><PrincipalHome load={() => Promise.resolve(classes)} /></main></MemoryRouter>)
    await screen.findByTestId('principal-home')
    expect(await axeViolations(container)).toEqual([])
  })
})
