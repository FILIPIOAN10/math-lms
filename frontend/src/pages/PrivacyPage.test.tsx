import { screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/lib/api'
import { renderWithQuery } from '@/test/query'
import { PrintConsentFormPage } from '@/pages/PrintConsentFormPage'
import { PrivacyPage } from '@/pages/PrivacyPage'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const api = vi.hoisted(() => ({ getPrivacyInfo: vi.fn() }))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const INFO = { operator: 'Ion Popescu PFA', contact: 'date@exemplu.ro', version: '2026-12-23', aiQuestions: false, aiPhotos: false }
const renderPage = () => renderWithQuery(<MemoryRouter><PrivacyPage /></MemoryRouter>)

describe('PrivacyPage', () => {
  beforeEach(() => { api.getPrivacyInfo.mockResolvedValue(INFO) })
  afterEach(() => vi.resetAllMocks())

  it('names who answers for the data and how to write to them', async () => {
    renderPage()
    expect(await screen.findByText('Ion Popescu PFA')).toBeInTheDocument()
    for (const link of screen.getAllByRole('link', { name: 'date@exemplu.ro' })) {
      expect(link).toHaveAttribute('href', 'mailto:date@exemplu.ro')
    }
  })

  it('has every part the law asks for', async () => {
    renderPage()
    await screen.findByText('Ion Popescu PFA')
    for (const title of ['Cine răspunde de date', 'Ce date păstrăm', 'De ce avem voie să le păstrăm', 'Cine le vede',
      'Funcțiile AI', 'Cât timp', 'Ce poți cere', 'Dacă ai sub 16 ani']) {
      expect(screen.getByRole('region', { name: title })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'www.dataprotection.ro' })).toBeInTheDocument()
  })

  it('never invents an operator: says when the name is not filled in', async () => {
    api.getPrivacyInfo.mockResolvedValue({ ...INFO, operator: '', contact: '' })
    renderPage()
    expect(await screen.findByTestId('no-operator')).toHaveTextContent('nu e completat încă')
    expect(screen.queryByRole('link', { name: /@/ })).toBeNull()
  })

  it('describes only the AI functions that are on here', async () => {
    renderPage()
    expect(await screen.findByTestId('ai-off')).toBeInTheDocument()
  })

  it('says what goes to Google when they are on', async () => {
    api.getPrivacyInfo.mockResolvedValue({ ...INFO, aiQuestions: true, aiPhotos: true })
    renderPage()
    expect(await screen.findByTestId('ai-on')).toHaveTextContent('Google (Gemini)')
    expect(screen.getByRole('region', { name: 'Funcțiile AI' })).toHaveTextContent('în afara Uniunii Europene')
    expect(screen.getByRole('region', { name: 'Funcțiile AI' })).toHaveTextContent('pozele rezolvărilor')
  })

  it('still shows the text when the operator’s details do not load', async () => {
    api.getPrivacyInfo.mockRejectedValue(new ApiError(503, ''))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('nu s-au încărcat')
    expect(screen.getByRole('region', { name: 'Ce date păstrăm' })).toBeInTheDocument()
  })
})

describe('the agreement on paper', () => {
  beforeEach(() => { api.getPrivacyInfo.mockResolvedValue(INFO) })
  afterEach(() => vi.resetAllMocks())
  const renderForm = () => renderWithQuery(<MemoryRouter><PrintConsentFormPage /></MemoryRouter>)

  it('names the operator, and speaks of "the pupil", since one form is copied for the class', async () => {
    renderForm()
    expect(await screen.findByText('Ion Popescu PFA')).toBeInTheDocument()
    expect(screen.getByText(/numele și emailul copilului/)).toBeInTheDocument()
    expect(screen.queryByText(/funcțiile AI/)).toBeNull()
  })

  it('warns the teacher before printing a form with nobody’s name on it', async () => {
    api.getPrivacyInfo.mockResolvedValue({ ...INFO, operator: '', aiPhotos: true })
    renderForm()
    expect(await screen.findByRole('alert')).toHaveTextContent('PRIVACY_OPERATOR')
    expect(screen.getByText(/funcțiile AI/)).toBeInTheDocument()
  })
})
