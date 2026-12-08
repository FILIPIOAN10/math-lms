import { lazy, Suspense } from 'react'
import { Page } from '@/components/Page'
import { LoadingCards } from '@/components/LoadingCards'
import { TwoFactorRequired } from '@/components/TwoFactorRequired'
import { useAuth } from '@/context/AuthContext'
import { InstallBanner } from '@/components/InstallApp'
import { usePageTitle } from '@/lib/usePageTitle'
import { greeting } from '@/lib/home'
import { PushOptInCard } from '@/components/PushOptInCard'

// Each role's home is its own chunk: a student's phone never downloads the teacher's dashboard, and the reverse.
const StudentHome = lazy(() => import('@/components/home/StudentHome').then((m) => ({ default: m.StudentHome })))
const TeacherHome = lazy(() => import('@/components/home/TeacherHome').then((m) => ({ default: m.TeacherHome })))
const ParentHome = lazy(() => import('@/components/home/ParentHome').then((m) => ({ default: m.ParentHome })))
const PrincipalHome = lazy(() => import('@/components/home/PrincipalHome').then((m) => ({ default: m.PrincipalHome })))

const SUBTITLES = {
  STUDENT: 'Iată ce ai de făcut.',
  ADMIN: 'Iată ce te așteaptă.',
  TEACHER: 'Iată ce te așteaptă.',
  PARENT: 'Iată cum le merge copiilor tăi.',
  PRINCIPAL: 'Iată cum merg clasele școlii.',
} as const

/** The start page: a greeting, then the home of the signed-in role. The navigation lives in the app shell. */
export function DashboardPage() {
  usePageTitle('Acasă')
  const { user } = useAuth()

  if (!user?.role) {
    return null
  }

  return (
    // A parent has one card per child: a narrow column reads better. Staff get a wide page with a side column (see
    // TeacherHome); a student gets the working width the student pages share.
    <Page width={user.role === 'PARENT' ? 'read' : user.role === 'STUDENT' ? 'work' : 'wide'} className="space-y-6 lg:space-y-6">
      <div>
        <p className="text-sm text-muted-foreground first-letter:uppercase">
          {new Date().toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' })}
        </p>
        {/* The whole name: Romanian names are often written surname first, so a "first name" would be a guess. */}
        <h1 data-testid="welcome" className="text-2xl font-semibold tracking-tight lg:text-3xl">
          {greeting()}, {user.fullName}
        </h1>
        <p className="text-sm text-muted-foreground">{SUBTITLES[user.role]}</p>
      </div>
      <InstallBanner />
      <PushOptInCard />
      <Suspense fallback={<LoadingCards />}>
        {user.role === 'STUDENT' && <StudentHome />}
        {/* F8: Acasă is not behind the staff gate, so it shows the same card instead of the server's 403s. */}
        {(user.role === 'ADMIN' || user.role === 'TEACHER') &&
          (user.twoFactorSetupRequired ? <TwoFactorRequired /> : <TeacherHome canApprove={user.role === 'ADMIN'} />)}
        {user.role === 'PARENT' && <ParentHome />}
        {user.role === 'PRINCIPAL' && <PrincipalHome />}
      </Suspense>
    </Page>
  )
}
