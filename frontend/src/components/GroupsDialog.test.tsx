import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GroupsDialog } from '@/components/GroupsDialog'
import { axeAfterEach } from '@/test/axe'
import { renderWithQuery } from '@/test/query'

axeAfterEach()

const api = vi.hoisted(() => ({ getClassGroups: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const group = (...names: string[]) => ({ members: names.map((fullName, i) => ({ studentId: fullName.length * 100 + i, fullName })) })

function renderDialog() {
  renderWithQuery(<GroupsDialog classId={8} className="8A" chapters={[{ id: 1, title: 'Fracții' }]}
                                enChapters={[{ id: 1, code: 'A3', title: 'Procente' }]} onClose={() => {}} />)
}

describe('GroupsDialog', () => {
  beforeEach(() => {
    api.getClassGroups.mockReset().mockResolvedValue([group('Ana Pop', 'Dan'), group('Ion Rusu')])
    window.print = vi.fn()
  })

  it('splits the class at once, and draws again only when asked', async () => {
    const user = userEvent.setup()
    renderDialog()
    const list = await screen.findByTestId('groups')
    expect(list).toHaveTextContent('Grupa 1Ana PopDanGrupa 2Ion Rusu')
    expect(api.getClassGroups).toHaveBeenLastCalledWith(8, { size: 4, mode: 'MIXED' }, false)

    api.getClassGroups.mockResolvedValue([group('Ion Rusu', 'Dan'), group('Ana Pop')])
    await user.click(screen.getByRole('button', { name: 'Amestecă din nou' }))
    await waitFor(() => expect(screen.getByTestId('groups')).toHaveTextContent('Grupa 1Ion RusuDanGrupa 2Ana Pop'))
    expect(api.getClassGroups).toHaveBeenLastCalledWith(8, { size: 4, mode: 'MIXED' }, true)
  })

  it('goes by one chapter, of the class or EN, with the size and the mode chosen', async () => {
    const user = userEvent.setup()
    renderDialog()
    await user.selectOptions(screen.getByLabelText('Capitolul'), 'Fracții')
    await waitFor(() => expect(api.getClassGroups).toHaveBeenLastCalledWith(8, { size: 4, mode: 'MIXED', chapterId: 1 }, false))
    await user.selectOptions(screen.getByLabelText('Capitolul'), 'A3 Procente')
    await user.selectOptions(screen.getByLabelText('Cel mult'), '3')
    await user.selectOptions(screen.getByLabelText('Cum'), 'Pe niveluri')
    await waitFor(() => expect(api.getClassGroups).toHaveBeenLastCalledWith(8, { size: 3, mode: 'LEVEL', enChapterId: 1 }, false))
    // the same levels give the same groups: nothing to draw
    expect(screen.queryByRole('button', { name: 'Amestecă din nou' })).not.toBeInTheDocument()
  })

  it('prints a sheet of its own, outside the page and the dialog', async () => {
    const user = userEvent.setup()
    renderDialog()
    await screen.findByTestId('groups')
    const sheet = document.querySelector<HTMLElement>('body > .print-only')!
    expect(within(sheet).getByText('Grupe de lucru, 8A')).toBeInTheDocument()
    expect(within(sheet).getByText('Ion Rusu')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tipărește' }))
    expect(window.print).toHaveBeenCalled()
  })

  it('says why when the groups cannot be made', async () => {
    api.getClassGroups.mockRejectedValue(new Error('Clasa nu există.'))
    renderDialog()
    expect(await screen.findByText('Clasa nu există.')).toBeInTheDocument()
  })
})
