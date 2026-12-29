import { screen, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminSchoolsPage } from '@/pages/AdminSchoolsPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({
  listSchools: vi.fn(),
  createSchool: vi.fn(),
  listSchoolMembers: vi.fn(),
  setSchoolMember: vi.fn(),
  removeSchoolMember: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const school = { id: 3, name: 'Școala 1', city: 'Iași', teachers: 2, principals: 1, classes: 4 }
const ana = { id: 21, name: 'Ana Prof', email: 'ana@scoala.ro', role: 'TEACHER' as const }

function renderPage() {
  return renderWithQuery(<MemoryRouter><AdminSchoolsPage /></MemoryRouter>)
}

describe('AdminSchoolsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    api.listSchools.mockResolvedValue([school])
    api.listSchoolMembers.mockResolvedValue([ana])
  })

  it('lists the schools with their counts', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Școala 1 · Iași' })).toBeInTheDocument()
    expect(screen.getByText('2 profesori · 1 directori · 4 clase')).toBeInTheDocument()
  })

  it('an empty list says what to do first', async () => {
    api.listSchools.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText('Nicio școală încă')).toBeInTheDocument()
  })

  it('creates a school from a trimmed name and city, then reloads the list', async () => {
    api.createSchool.mockResolvedValue({ ...school, id: 4 })
    renderPage()
    await screen.findByText('Școala 1 · Iași')
    expect(screen.getByRole('button', { name: 'Creează' })).toBeDisabled()

    await userEvent.type(screen.getByLabelText('Școală nouă'), '  Școala 2 ')
    await userEvent.type(screen.getByLabelText('Localitatea'), ' Cluj ')
    await userEvent.click(screen.getByRole('button', { name: 'Creează' }))

    expect(api.createSchool).toHaveBeenCalledWith({ name: 'Școala 2', city: 'Cluj' })
    await vi.waitFor(() => expect(api.listSchools).toHaveBeenCalledTimes(2))
    expect(screen.getByLabelText('Școală nouă')).toHaveValue('')
  })

  it('a refused school shows the reason', async () => {
    api.createSchool.mockRejectedValue(new Error('Numele e prea lung.'))
    renderPage()
    await screen.findByText('Școala 1 · Iași')
    await userEvent.type(screen.getByLabelText('Școală nouă'), 'X')
    await userEvent.click(screen.getByRole('button', { name: 'Creează' }))
    expect(await screen.findByText('Numele e prea lung.')).toBeInTheDocument()
  })

  it('puts an account in the school as a principal by email', async () => {
    api.setSchoolMember.mockResolvedValue(undefined)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Oamenii școlii' }))
    expect(await screen.findByText('Ana Prof')).toBeInTheDocument()
    expect(screen.getByText('ana@scoala.ro · Profesor')).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('Email (cont de profesor sau director)'), ' dir@scoala.ro ')
    await userEvent.selectOptions(screen.getByLabelText('Ca'), 'PRINCIPAL')
    await userEvent.click(screen.getByRole('button', { name: 'Pune în școală' }))

    expect(api.setSchoolMember).toHaveBeenCalledWith(3, { email: 'dir@scoala.ro', role: 'PRINCIPAL' })
    await vi.waitFor(() => expect(api.listSchoolMembers).toHaveBeenCalledTimes(2))
    expect(api.listSchools).toHaveBeenCalledTimes(2) // the counts change too
  })

  it('a refused account shows the reason under the form', async () => {
    api.setSchoolMember.mockRejectedValue(new Error('Doar un cont activ de profesor sau director poate fi pus într-o școală.'))
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Oamenii școlii' }))
    await userEvent.type(await screen.findByLabelText('Email (cont de profesor sau director)'), 'elev@scoala.ro')
    await userEvent.click(screen.getByRole('button', { name: 'Pune în școală' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Doar un cont activ')
  })

  it('takes a member out only after asking', async () => {
    api.removeSchoolMember.mockResolvedValue(undefined)
    renderPage()
    await userEvent.click(await screen.findByRole('button', { name: 'Oamenii școlii' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Scoate pe Ana Prof din școală' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Scoți pe Ana Prof din școală?')).toBeInTheDocument()
    expect(api.removeSchoolMember).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Scoate' }))
    await vi.waitFor(() => expect(api.removeSchoolMember).toHaveBeenCalledWith(3, 21))
  })
})
