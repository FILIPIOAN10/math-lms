import { useState } from 'react'
import { Page } from '@/components/Page'
import { AppearanceSection } from '@/components/account/AppearanceSection'
import { ConsentSection } from '@/components/account/ConsentSection'
import { DataSection } from '@/components/account/DataSection'
import { EraseSection } from '@/components/account/EraseSection'
import { GuideSection } from '@/components/account/GuideSection'
import { MyFeedbackSection } from '@/components/account/MyFeedbackSection'
import { MessagingSettingsSection } from '@/components/account/MessagingSettingsSection'
import { PasswordSection } from '@/components/account/PasswordSection'
import { FeedbackSection } from '@/components/account/FeedbackSection'
import { ProfileSection } from '@/components/account/ProfileSection'
import { PushSettingsSection } from '@/components/account/PushSettingsSection'
import { SessionsSection } from '@/components/account/SessionsSection'
import { ChildConsentsSection } from '@/components/consent/ChildConsents'
import { InstallAppSection } from '@/components/InstallApp'
import { LoadingCards } from '@/components/LoadingCards'
import { PageHeader } from '@/components/PageHeader'
import { SpeechSettingsSection } from '@/components/SpeechSettingsSection'
import { TwoFactorSection } from '@/components/TwoFactorSection'
import { Button } from '@/components/ui/button'
import { useConfirm } from '@/components/useConfirm'
import { useAuth } from '@/context/AuthContext'
import { logoutAll } from '@/lib/api'
import { errorMessage } from '@/lib/errors'
import { useAccount, useSessions } from '@/lib/queries'

/**
 * "Contul meu", for every role: who you are, the password, the devices signed in, your data (GDPR Art. 15) and
 * deleting the account (Art. 17, confirmed by email). Everything acts on the signed-in account only.
 */
export function AccountPage() {
  const { logout } = useAuth()
  const { confirm, dialog } = useConfirm()
  const accountQuery = useAccount()
  const account = accountQuery.data ?? null
  const sessionsQuery = useSessions()
  const sessions = sessionsQuery.data ?? null
  const sessionsFailed = sessionsQuery.isError && !sessions
  const reloadSessions = async () => {
    await sessionsQuery.refetch()
  }
  const [actionError, setError] = useState<string | null>(null)
  const error = actionError ?? (accountQuery.isError && !account ? errorMessage(accountQuery.error) : null)

  const [signingOut, setSigningOut] = useState(false)
  async function signOutEverywhere() {
    if (signingOut) return
    const yes = await confirm({
      title: 'Te deconectezi de peste tot?',
      body: 'Toate dispozitivele, inclusiv acesta, vor trebui să se conecteze din nou.',
      confirmLabel: 'Deconectează-te',
    })
    if (!yes) return
    setSigningOut(true)
    try {
      await logoutAll()
    } catch (e) {
      setError(errorMessage(e))
      setSigningOut(false)
      return
    }
    await logout().catch(() => undefined) // the server already ended every session; this clears the app's state
  }

  return (
    <Page width="read">
      <PageHeader title="Contul meu" description="Datele contului, parola, dispozitivele conectate, aplicația pe telefon și datele tale."
        // On a phone this is the only way out: the top bar has no room for it.
        actions={<Button variant="outline" className="md:hidden" data-testid="logout" onClick={() => void logout()}>Ieșire</Button>} />
      {dialog}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!account && !error && <LoadingCards />}
      {account && (
        <>
          <ProfileSection account={account} />
          <AppearanceSection />
          <SpeechSettingsSection />
          <GuideSection account={account} />
          <PushSettingsSection student={account.role === 'STUDENT'} />
          {(account.role === 'TEACHER' || account.role === 'ADMIN') && <MessagingSettingsSection />}
          <PasswordSection account={account} onChanged={() => void reloadSessions()} />
          {(account.role === 'ADMIN' || account.role === 'TEACHER' || account.role === 'PRINCIPAL') && <TwoFactorSection />}
          <SessionsSection sessions={sessions} failed={sessionsFailed} signingOut={signingOut} reload={reloadSessions} onLogoutAll={() => void signOutEverywhere()} />
          <InstallAppSection />
          <FeedbackSection />
          <MyFeedbackSection />
          {account.role === 'STUDENT' && <ConsentSection confirm={confirm} />}
          {account.role === 'PARENT' && <ChildConsentsSection />}
          <DataSection email={account.email} />
          <EraseSection account={account} confirm={confirm} />
        </>
      )}
    </Page>
  )
}
