import { screen, waitFor, within } from '@testing-library/react'
import { renderWithQuery } from '@/test/query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountPage } from '@/pages/AccountPage'
import { ApiError, type Account, type DeviceSession, type MyConsent } from '@/lib/api'
import { axeAfterEach } from '@/test/axe'

axeAfterEach()

const auth = vi.hoisted(() => ({ logout: vi.fn(), refreshUser: vi.fn() }))
vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ user: null, loading: false, logout: auth.logout, refreshUser: auth.refreshUser }),
}))

const api = vi.hoisted(() => ({
  getAccount: vi.fn(),
  changePassword: vi.fn(),
  listSessions: vi.fn(),
  revokeSession: vi.fn(),
  logoutAll: vi.fn(),
  requestMyData: vi.fn(),
  requestAccountErasure: vi.fn(),
  resetTour: vi.fn(),
  setWeeklyDigest: vi.fn(),
  getNotificationPreferences: vi.fn(),
  listPushDevices: vi.fn(),
  saveNotificationPreferences: vi.fn(),
  deletePushDevice: vi.fn(),
  getPushPublicKey: vi.fn(),
  getMessagingSettings: vi.fn(),
  saveMessagingSettings: vi.fn(),
  getMyConsent: vi.fn(),
  getPrivacyInfo: vi.fn(),
  changeMyAiConsent: vi.fn(),
  withdrawMyConsent: vi.fn(),
  listChildConsents: vi.fn(),
  listMyFeedback: vi.fn(),
}))
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), ...api }))

const account = (over: Partial<Account> = {}): Account => ({
  email: 'ana@scoala.ro', fullName: 'Ana Student', role: 'STUDENT', hasPassword: true, googleLinked: false, ...over,
})
const consent = (over: Partial<MyConsent> = {}): MyConsent => ({
  state: 'GIVEN', linkedParent: null, parentEmail: null, sentAt: null, answeredBy: 'STUDENT', answeredAt: '2026-12-22T10:00:00Z', ai: false, ...over,
})
const session = (id: string, current: boolean, device = 'Chrome pe Windows'): DeviceSession => ({
  sessionId: id, deviceInfo: device, ipAddress: '10.0.0.1', createdAt: Date.now() - 86_400_000, lastUsedAt: Date.now(), current,
})

function renderPage() {
  return renderWithQuery(
    <MemoryRouter>
      <AccountPage />
    </MemoryRouter>,
  )
}

const section = (name: string) => screen.findByRole('region', { name })

describe('AccountPage', () => {
  it('switches the app to dark and back from "Aspect", remembering the choice', async () => {
    renderPage()
    const aspect = await section('Aspect')
    expect(within(aspect).getByRole('radio', { name: 'Luminos' })).toBeChecked()

    await userEvent.click(within(aspect).getByRole('radio', { name: 'Întunecat' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('mathlms-theme')).toBe('dark')

    await userEvent.click(within(aspect).getByRole('radio', { name: 'Luminos' }))
    expect(document.documentElement).not.toHaveClass('dark')
    localStorage.clear()
  })

  it('makes the text bigger from "Aspect" and remembers it in this browser', async () => {
    renderPage()
    const aspect = await section('Aspect')
    expect(within(aspect).getByRole('radio', { name: 'Text Normal' })).toBeChecked()

    await userEvent.click(within(aspect).getByRole('radio', { name: 'Text Foarte mare' }))
    expect(document.documentElement.dataset.textSize).toBe('xlarge')
    expect(localStorage.getItem('mathlms-text-size')).toBe('xlarge')

    await userEvent.click(within(aspect).getByRole('radio', { name: 'Text Normal' }))
    expect(document.documentElement.hasAttribute('data-text-size')).toBe(false)
    localStorage.clear()
  })

  beforeEach(() => {
    Object.values(api).forEach((fn) => fn.mockReset())
    auth.logout.mockReset()
    auth.logout.mockResolvedValue(undefined)
    api.getAccount.mockResolvedValue(account())
    api.getMyConsent.mockResolvedValue(consent({ state: 'NOT_ASKED', answeredBy: null, answeredAt: null }))
    api.getPrivacyInfo.mockResolvedValue({ operator: 'Școala 1', contact: '', version: '2026-12-23', aiQuestions: false, aiPhotos: false })
    api.listChildConsents.mockResolvedValue([])
    api.listMyFeedback.mockResolvedValue([])
    api.listSessions.mockResolvedValue([session('s1', true), session('s2', false, 'Safari pe iPhone')])
    auth.refreshUser.mockReset().mockResolvedValue(undefined)
    api.resetTour.mockResolvedValue(undefined)
    api.setWeeklyDigest.mockResolvedValue(undefined)
    api.getNotificationPreferences.mockResolvedValue({ types: {}, quietFrom: '22:00', quietTo: '07:00', studyReminderAt: null })
    api.listPushDevices.mockResolvedValue([])
    api.getPushPublicKey.mockRejectedValue(new ApiError(404, ''))
    api.saveNotificationPreferences.mockResolvedValue({ types: {}, quietFrom: '22:00', quietTo: '07:00', studyReminderAt: null })
    api.deletePushDevice.mockResolvedValue(undefined)
    api.getMessagingSettings.mockResolvedValue({ messagesFromParents: true, parentsOfficeHoursOnly: false, officeHoursNote: null })
    api.saveMessagingSettings.mockResolvedValue({ messagesFromParents: true, parentsOfficeHoursOnly: false, officeHoursNote: null })
  })

  it('"Arată din nou turul" resets it on the server and reloads the account', async () => {
    renderPage()
    const guide = await section('Ghid și rezumat')
    await userEvent.click(within(guide).getByRole('button', { name: 'Arată din nou turul' }))
    expect(api.resetTour).toHaveBeenCalledTimes(1)
    expect(auth.refreshUser).toHaveBeenCalledTimes(1)
  })

  it('a student picks the hour of the daily reminder, and switches it off with "Fără"', async () => {
    const kept = { types: { ANNOUNCEMENT: false }, quietFrom: '22:00', quietTo: '07:00' }
    api.getNotificationPreferences.mockResolvedValue({ ...kept, studyReminderAt: null })
    api.saveNotificationPreferences.mockImplementation(async (sent) => sent)
    renderPage()
    const push = await section('Notificări')
    const hour = await within(push).findByRole('combobox', { name: 'Amintește-mi să exersez la' })
    expect(hour).toHaveDisplayValue('Fără')

    await userEvent.selectOptions(hour, '18:30')
    expect(api.saveNotificationPreferences).toHaveBeenCalledWith({ ...kept, studyReminderAt: '18:30' })
    expect(await within(push).findByRole('status')).toHaveTextContent('Îți amintim zilnic la 18:30')

    await userEvent.selectOptions(hour, 'Fără')
    expect(api.saveNotificationPreferences).toHaveBeenLastCalledWith({ ...kept, studyReminderAt: null })
    expect(await within(push).findByText('Nu îți mai amintim să exersezi.')).toBeInTheDocument()
  })

  it('shows what the person wrote to us and the answer; nothing until they wrote', async () => {
    const { unmount } = renderPage()
    await section('Notificări')
    expect(screen.queryByRole('region', { name: 'Părerile mele' })).toBeNull()
    unmount()

    api.listMyFeedback.mockResolvedValue([
      { id: 2, createdAt: '2026-12-30T10:00:00Z', message: 'Nu merge poza.', status: 'RESOLVED', reply: 'Am reparat.', repliedAt: '2026-12-31T10:00:00Z' },
      { id: 1, createdAt: '2026-12-29T10:00:00Z', message: 'Ceva.', status: 'NEW', reply: null, repliedAt: null },
    ])
    renderPage()
    const [answered, waiting] = within(await section('Părerile mele')).getAllByTestId('my-feedback')
    expect(answered).toHaveTextContent('Nu merge poza.')
    expect(answered).toHaveTextContent('Am reparat.')
    expect(waiting).toHaveTextContent('Trimis')
    expect(waiting).not.toHaveTextContent('Răspuns')
  })

  it('a parent has no hour to practise at', async () => {
    api.getAccount.mockResolvedValue(account({ role: 'PARENT' }))
    renderPage()
    const push = await section('Notificări')
    expect(await within(push).findByText(/Ore de liniște/)).toBeInTheDocument()
    expect(within(push).queryByRole('combobox')).toBeNull()
  })

  it('the weekly summary email is on by default and switches off', async () => {
    api.getAccount.mockResolvedValue(account({ weeklyDigestEnabled: true }))
    renderPage()
    const toggle = within(await section('Ghid și rezumat')).getByTestId('digest-email-toggle')
    expect(toggle).toBeChecked()
    await userEvent.click(toggle)
    expect(api.setWeeklyDigest).toHaveBeenCalledWith(false)
    expect(toggle).not.toBeChecked()
  })

  it('coming back to the page shows the summary switch as saved, not as the account was first read', async () => {
    api.getAccount.mockResolvedValue(account({ weeklyDigestEnabled: true }))
    api.setWeeklyDigest.mockResolvedValue(undefined)
    const first = renderPage()
    await userEvent.click(within(await section('Ghid și rezumat')).getByTestId('digest-email-toggle'))
    await waitFor(() => expect(api.setWeeklyDigest).toHaveBeenCalledWith(false))
    first.unmount()

    renderWithQuery(<MemoryRouter><AccountPage /></MemoryRouter>, { client: first.client })
    expect(within(await section('Ghid și rezumat')).getByTestId('digest-email-toggle')).not.toBeChecked()
  })

  it('names the page and shows who is signed in, with the role in Romanian', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { level: 1, name: 'Contul meu' })).toBeInTheDocument()
    const profile = await section('Profil')
    expect(profile).toHaveTextContent('Ana Student')
    expect(profile).toHaveTextContent('ana@scoala.ro')
    expect(profile).toHaveTextContent('Elev')
    expect(profile).toHaveTextContent('Email și parolă')
    expect(document.title).toBe('Contul meu · Math LMS')
  })

  describe('password', () => {
    it('changes it and says the other devices were signed out', async () => {
      api.changePassword.mockResolvedValue(undefined)
      renderPage()
      const box = await section('Parola')

      await userEvent.type(within(box).getByLabelText('Parola actuală'), 'parola-veche')
      await userEvent.type(within(box).getByLabelText('Parola nouă'), 'parola-noua-123')
      await userEvent.type(within(box).getByLabelText('Repetă parola nouă'), 'parola-noua-123')
      await userEvent.click(within(box).getByRole('button', { name: 'Schimbă parola' }))

      await waitFor(() => expect(api.changePassword).toHaveBeenCalledWith('parola-veche', 'parola-noua-123'))
      expect(await within(box).findByRole('status')).toHaveTextContent('Parola a fost schimbată')
      expect(within(box).getByLabelText('Parola actuală')).toHaveValue('')
      expect(api.listSessions).toHaveBeenCalledTimes(2) // the session list is re-read: the other devices are gone
    })

    it('checks the two new passwords match before asking the server', async () => {
      renderPage()
      const box = await section('Parola')

      await userEvent.type(within(box).getByLabelText('Parola actuală'), 'parola-veche')
      await userEvent.type(within(box).getByLabelText('Parola nouă'), 'parola-noua-123')
      await userEvent.type(within(box).getByLabelText('Repetă parola nouă'), 'alta-parola-123')
      await userEvent.click(within(box).getByRole('button', { name: 'Schimbă parola' }))

      expect(await within(box).findByRole('alert')).toHaveTextContent('Parolele noi nu coincid')
      expect(api.changePassword).not.toHaveBeenCalled()
    })

    it('says when the new password is too long before asking the server', async () => {
      renderPage()
      const box = await section('Parola')

      await userEvent.type(within(box).getByLabelText('Parola actuală'), 'parola-veche')
      await userEvent.type(within(box).getByLabelText('Parola nouă'), 'ș'.repeat(40))
      await userEvent.type(within(box).getByLabelText('Repetă parola nouă'), 'ș'.repeat(40))
      await userEvent.click(within(box).getByRole('button', { name: 'Schimbă parola' }))

      expect(await within(box).findByRole('alert')).toHaveTextContent('Parola aleasă e prea lungă')
      expect(api.changePassword).not.toHaveBeenCalled()
    })

    it("shows the server's reason when the current password is wrong", async () => {
      api.changePassword.mockRejectedValue(new ApiError(400, 'Parola actuală nu e corectă.'))
      renderPage()
      const box = await section('Parola')

      await userEvent.type(within(box).getByLabelText('Parola actuală'), 'gresita')
      await userEvent.type(within(box).getByLabelText('Parola nouă'), 'parola-noua-123')
      await userEvent.type(within(box).getByLabelText('Repetă parola nouă'), 'parola-noua-123')
      await userEvent.click(within(box).getByRole('button', { name: 'Schimbă parola' }))

      expect(await within(box).findByRole('alert')).toHaveTextContent('Parola actuală nu e corectă.')
    })

    it('sends a Google-only account to the reset flow instead of a form', async () => {
      api.getAccount.mockResolvedValue(account({ hasPassword: false, googleLinked: true }))
      renderPage()
      const box = await section('Parola')

      expect(within(box).queryByLabelText('Parola actuală')).not.toBeInTheDocument()
      expect(box).toHaveTextContent('Google')
      expect(within(box).getByRole('link', { name: 'Setează o parolă' })).toHaveAttribute('href', '/forgot-password')
    })
  })

  describe('sessions', () => {
    it('lists the devices, marks this one, and signs another one out', async () => {
      api.revokeSession.mockResolvedValue(undefined)
      renderPage()
      const box = await section('Dispozitive conectate')

      const rows = await within(box).findAllByTestId('session-row')
      expect(rows).toHaveLength(2)
      expect(rows[0]).toHaveTextContent('Acest dispozitiv')
      expect(within(rows[0]).queryByRole('button', { name: /Deconectează/ })).not.toBeInTheDocument()

      await userEvent.click(within(rows[1]).getByRole('button', { name: 'Deconectează Safari pe iPhone' }))

      await waitFor(() => expect(api.revokeSession).toHaveBeenCalledWith('s2'))
    })

    it('signs out everywhere after confirming, and then this browser too', async () => {
      api.logoutAll.mockResolvedValue(undefined)
      renderPage()
      const box = await section('Dispozitive conectate')

      await userEvent.click(within(box).getByRole('button', { name: 'Deconectează-te de peste tot' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Deconectează-te' }))

      await waitFor(() => expect(api.logoutAll).toHaveBeenCalled())
      expect(auth.logout).toHaveBeenCalled()
    })
  })

  describe('your data', () => {
    it('asks for the archive and says the link comes by email', async () => {
      api.requestMyData.mockResolvedValue('QUEUED')
      renderPage()
      const box = await section('Datele tale')

      await userEvent.click(within(box).getByRole('button', { name: 'Cere datele mele' }))

      expect(await within(box).findByRole('status')).toHaveTextContent('primești pe email un link')
      expect(api.requestMyData).toHaveBeenCalledTimes(1)
    })

    it('says so when the archive is already being built', async () => {
      api.requestMyData.mockResolvedValue('ALREADY_BUILDING')
      renderPage()
      const box = await section('Datele tale')

      await userEvent.click(within(box).getByRole('button', { name: 'Cere datele mele' }))

      expect(await within(box).findByRole('status')).toHaveTextContent('se pregătește deja')
    })
  })

  describe('the agreement for the account', () => {
    it('is not there until the agreement is given, nor where the app does not ask for it', async () => {
      renderPage()
      await section('Șterge contul')
      await waitFor(() => expect(api.getMyConsent).toHaveBeenCalled())
      expect(screen.queryByRole('region', { name: 'Acordul pentru cont' })).toBeNull()
    })

    it('a student takes it back after one question, and the account is read again', async () => {
      api.getMyConsent.mockResolvedValue(consent())
      api.withdrawMyConsent.mockResolvedValue(undefined)
      renderPage()
      const box = await section('Acordul pentru cont')
      expect(box).toHaveTextContent('Ți-ai dat acordul')
      expect(within(box).queryByRole('checkbox')).toBeNull() // no AI function is on here

      await userEvent.click(within(box).getByRole('button', { name: 'Retrag acordul' }))
      const ask = await screen.findByRole('dialog')
      expect(ask).toHaveTextContent('nu se șterg')
      expect(ask).not.toHaveTextContent('părintele') // theirs to give again
      expect(api.withdrawMyConsent).not.toHaveBeenCalled()
      await userEvent.click(within(ask).getByRole('button', { name: 'Retrag acordul' }))

      await waitFor(() => expect(auth.refreshUser).toHaveBeenCalled())
      expect(api.withdrawMyConsent).toHaveBeenCalled()
    })

    it('before taking back a parent’s agreement, says that the parent has to open the account again', async () => {
      api.getMyConsent.mockResolvedValue(consent({ answeredBy: 'PARENT_EMAIL' }))
      renderPage()
      await userEvent.click(within(await section('Acordul pentru cont')).getByRole('button', { name: 'Retrag acordul' }))
      expect(await screen.findByRole('dialog')).toHaveTextContent('doar cu un răspuns nou de la părintele tău')
    })

    it('the AI functions have their own switch: off at any time', async () => {
      api.getPrivacyInfo.mockResolvedValue({ operator: 'Școala 1', contact: '', version: '2026-12-23', aiQuestions: true, aiPhotos: false })
      api.getMyConsent.mockResolvedValue(consent({ answeredBy: 'PARENT_EMAIL', ai: true }))
      api.changeMyAiConsent.mockResolvedValue(undefined)
      renderPage()
      const box = await section('Acordul pentru cont')
      expect(box).toHaveTextContent('Părintele tău a fost de acord')
      const tick = await within(box).findByRole('checkbox', { name: /funcțiile AI/ })
      expect(tick).toBeChecked()

      api.getMyConsent.mockResolvedValue(consent({ answeredBy: 'PARENT_EMAIL', ai: false }))
      await userEvent.click(tick)
      expect(api.changeMyAiConsent).toHaveBeenCalledWith(false)
      // only the parent can switch them on again
      await waitFor(() => expect(within(box).queryByRole('checkbox')).toBeNull())
    })

    it('a parent sees their children’s agreements instead', async () => {
      api.getAccount.mockResolvedValue(account({ role: 'PARENT', fullName: 'Maria Pop' }))
      api.listChildConsents.mockResolvedValue([
        { studentId: 4, studentName: 'Ana Pop', state: 'GIVEN', answeredBy: 'PARENT_EMAIL', answeredAt: '2026-12-22T10:00:00Z', ai: false },
      ])
      renderPage()
      expect(await section('Acordul pentru conturile copiilor')).toHaveTextContent('Ana Pop')
      expect(api.getMyConsent).not.toHaveBeenCalled()
    })
  })

  it('offers two-step sign-in to a principal, not to a student', async () => {
    api.getAccount.mockResolvedValue(account({ role: 'PRINCIPAL', fullName: 'Dana Director' }))
    const page = renderPage()
    expect(await screen.findByRole('heading', { name: 'Autentificare în doi pași' })).toBeInTheDocument()
    page.unmount()

    api.getAccount.mockResolvedValue(account())
    renderPage()
    await section('Șterge contul')
    expect(screen.queryByRole('heading', { name: 'Autentificare în doi pași' })).toBeNull()
  })

  describe('deleting the account', () => {
    it('asks for the password, confirms, and says to check the email', async () => {
      api.requestAccountErasure.mockResolvedValue(undefined)
      renderPage()
      const box = await section('Șterge contul')

      await userEvent.type(within(box).getByLabelText('Parola (pentru confirmare)'), 'parola-veche')
      await userEvent.click(within(box).getByRole('button', { name: 'Șterge contul' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Trimite emailul' }))

      await waitFor(() => expect(api.requestAccountErasure).toHaveBeenCalledWith('parola-veche'))
      expect(await within(box).findByRole('status')).toHaveTextContent('Ți-am trimis un email')
    })

    it('says plainly when the password is wrong (the server answers 401 there)', async () => {
      api.requestAccountErasure.mockRejectedValue(new ApiError(401, 'Invalid email or password'))
      renderPage()
      const box = await section('Șterge contul')

      await userEvent.type(within(box).getByLabelText('Parola (pentru confirmare)'), 'gresita')
      await userEvent.click(within(box).getByRole('button', { name: 'Șterge contul' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Trimite emailul' }))

      expect(await within(box).findByRole('alert')).toHaveTextContent('Parola nu e corectă.')
    })

    it('needs no password for a Google-only account', async () => {
      api.getAccount.mockResolvedValue(account({ hasPassword: false, googleLinked: true }))
      api.requestAccountErasure.mockResolvedValue(undefined)
      renderPage()
      const box = await section('Șterge contul')

      expect(within(box).queryByLabelText('Parola (pentru confirmare)')).not.toBeInTheDocument()
      await userEvent.click(within(box).getByRole('button', { name: 'Șterge contul' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Trimite emailul' }))

      await waitFor(() => expect(api.requestAccountErasure).toHaveBeenCalledWith(null))
    })

    it('says next to it what is kept, in the privacy page', async () => {
      renderPage()
      expect(await screen.findByRole('link', { name: 'pagina de confidențialitate' })).toHaveAttribute('href', '/confidentialitate')
    })

    it("lets a teacher try, and shows the server's reason when they still own classes", async () => {
      api.getAccount.mockResolvedValue(account({ role: 'TEACHER', fullName: 'Prof Ana', hasPassword: false }))
      api.requestAccountErasure.mockRejectedValue(
        new ApiError(409, 'Mai ai clase sau teste: cere unui administrator să le dea altui profesor, apoi poți șterge contul.'))
      renderPage()
      const box = await section('Șterge contul')

      expect(within(box).getByTestId('staff-erase-note')).toBeInTheDocument()
      await userEvent.click(within(box).getByRole('button', { name: 'Șterge contul' }))
      await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Trimite emailul' }))

      expect(await within(box).findByRole('alert')).toHaveTextContent('Mai ai clase sau teste')
    })
  })
})
