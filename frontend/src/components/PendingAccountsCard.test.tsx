import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PendingAccountsCard } from '@/components/PendingAccountsCard'
import { queryKeys } from '@/lib/queryKeys'
import { renderWithQuery } from '@/test/query'

const api = vi.hoisted(() => ({ listPendingUsers: vi.fn(), approveUser: vi.fn(), rejectUser: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const waiting = [
  { id: 9, email: 'mama@scoala.ro', fullName: 'Mama Pop', requestedRole: 'PARENT', emailVerified: true },
  { id: 10, email: 'nou@scoala.ro', fullName: 'Elev Nou', requestedRole: null, emailVerified: true },
]

describe('PendingAccountsCard', () => {
  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    api.listPendingUsers.mockResolvedValue(waiting)
    api.approveUser.mockResolvedValue({})
  })

  it('approves with the role asked for, and the account leaves the list the menu counts at once', async () => {
    const onApproved = vi.fn()
    const { client } = renderWithQuery(<PendingAccountsCard onApproved={onApproved} />)
    expect(await screen.findByText('Conturi de aprobat (2)')).toBeInTheDocument()

    await userEvent.click(screen.getAllByRole('button', { name: 'Aprobă' })[0])

    expect(api.approveUser).toHaveBeenCalledWith(9, 'PARENT')
    expect(onApproved).toHaveBeenCalled()
    expect(await screen.findByText('Conturi de aprobat (1)')).toBeInTheDocument()
    expect(client.getQueryData<{ id: number }[]>(queryKeys.users.pending())?.map((u) => u.id)).toEqual([10])
  })

  it('approves an account with no role asked for as a student, unless the teacher picks another', async () => {
    renderWithQuery(<PendingAccountsCard />)
    await screen.findByText('Conturi de aprobat (2)')
    const pick = screen.getAllByRole('combobox')[1]
    expect(pick).toHaveValue('STUDENT')

    await userEvent.selectOptions(pick, 'TEACHER')
    await userEvent.click(screen.getAllByRole('button', { name: 'Aprobă' })[1])
    expect(api.approveUser).toHaveBeenCalledWith(10, 'TEACHER')
  })

  it('says so when the list cannot be read', async () => {
    api.listPendingUsers.mockRejectedValue(new Error('down'))
    renderWithQuery(<PendingAccountsCard />)
    expect(await screen.findByText('Nu am putut încărca conturile în așteptare.')).toBeInTheDocument()
  })
})
