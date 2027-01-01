import { lazy, Suspense } from 'react'
import { FormulasNotice } from '@/components/FormulasNotice'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '@/context/AuthContext'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { AdminRoute } from '@/components/AdminRoute'
import { AppShell } from '@/components/AppShell'
import { useAuth } from '@/context/AuthContext'
import { IdleSessionGuard } from '@/components/IdleSessionGuard'
import { LoginRoute } from '@/components/LoginRoute'
import { ReturnAfterSignIn } from '@/components/ReturnAfterSignIn'
import { RoleRoute } from '@/components/RoleRoute'
import { ScrollToTop } from '@/components/ScrollToTop'
import { Toaster } from '@/components/Toaster'
import { DashboardPage } from '@/pages/DashboardPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { LoadingPage } from '@/components/LoadingCards'

// Every other page is its own chunk, downloaded the first time it is opened:
// a student on a phone never downloads the admin pages.
const AdminSchoolsPage = lazy(() => import('@/pages/AdminSchoolsPage').then((m) => ({ default: m.AdminSchoolsPage })))
const PrincipalClassPage = lazy(() => import('@/pages/PrincipalClassPage').then((m) => ({ default: m.PrincipalClassPage })))
const LivePresenterPage = lazy(() => import('@/pages/LivePresenterPage').then((m) => ({ default: m.LivePresenterPage })))
const LiveJoinPage = lazy(() => import('@/pages/LivePlayerPage').then((m) => ({ default: m.LiveJoinPage })))
const LivePlayerPage = lazy(() => import('@/pages/LivePlayerPage').then((m) => ({ default: m.LivePlayerPage })))
const ConsentPage = lazy(() => import('@/pages/ConsentPage').then((m) => ({ default: m.ConsentPage })))
const ParentConsentPage = lazy(() => import('@/pages/ParentConsentPage').then((m) => ({ default: m.ParentConsentPage })))
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })))
const PrintConsentFormPage = lazy(() => import('@/pages/PrintConsentFormPage').then((m) => ({ default: m.PrintConsentFormPage })))
const RegisterPage = lazy(() => import('@/pages/RegisterPage').then((m) => ({ default: m.RegisterPage })))
const ForgotPasswordPage = lazy(() => import('@/pages/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })))
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })))
const VerifyEmailPage = lazy(() => import('@/pages/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })))
const PendingPage = lazy(() => import('@/pages/PendingPage').then((m) => ({ default: m.PendingPage })))
const AdminStudentsPage = lazy(() => import('@/pages/AdminStudentsPage').then((m) => ({ default: m.AdminStudentsPage })))
const AdminContentPage = lazy(() => import('@/pages/AdminContentPage').then((m) => ({ default: m.AdminContentPage })))
const AdminQuizzesPage = lazy(() => import('@/pages/AdminQuizzesPage').then((m) => ({ default: m.AdminQuizzesPage })))
const AdminQuizPreviewPage = lazy(() => import('@/pages/AdminQuizPreviewPage').then((m) => ({ default: m.AdminQuizPreviewPage })))
const AdminAssignmentsPage = lazy(() => import('@/pages/AdminAssignmentsPage').then((m) => ({ default: m.AdminAssignmentsPage })))
const ContentBrowserPage = lazy(() => import('@/pages/ContentBrowserPage').then((m) => ({ default: m.ContentBrowserPage })))
const StudentQuizListPage = lazy(() => import('@/pages/StudentQuizListPage').then((m) => ({ default: m.StudentQuizListPage })))
const TakeQuizPage = lazy(() => import('@/pages/TakeQuizPage').then((m) => ({ default: m.TakeQuizPage })))
const AttemptResultPage = lazy(() => import('@/pages/AttemptResultPage').then((m) => ({ default: m.AttemptResultPage })))
const AdminGradingPage = lazy(() => import('@/pages/AdminGradingPage').then((m) => ({ default: m.AdminGradingPage })))
const AdminQuizStatsPage = lazy(() => import('@/pages/AdminQuizStatsPage').then((m) => ({ default: m.AdminQuizStatsPage })))
const StudentProgressPage = lazy(() => import('@/pages/StudentProgressPage').then((m) => ({ default: m.StudentProgressPage })))
const StudyPlanPage = lazy(() => import('@/pages/StudyPlanPage').then((m) => ({ default: m.StudyPlanPage })))
const ParentStudyPlanPage = lazy(() => import('@/pages/ParentStudyPlanPage').then((m) => ({ default: m.ParentStudyPlanPage })))
const WeeklyDigestPage = lazy(() => import('@/pages/WeeklyDigestPage').then((m) => ({ default: m.WeeklyDigestPage })))
const UnsubscribeDigestPage = lazy(() => import('@/pages/UnsubscribeDigestPage').then((m) => ({ default: m.UnsubscribeDigestPage })))
const ParentChildPage = lazy(() => import('@/pages/ParentChildPage').then((m) => ({ default: m.ParentChildPage })))
const ReviewPage = lazy(() => import('@/pages/ReviewPage').then((m) => ({ default: m.ReviewPage })))
const AdminStudentPage = lazy(() => import('@/pages/AdminStudentPage').then((m) => ({ default: m.AdminStudentPage })))
const AdminMasteryPage = lazy(() => import('@/pages/AdminMasteryPage').then((m) => ({ default: m.AdminMasteryPage })))
const AccountPage = lazy(() => import('@/pages/AccountPage').then((m) => ({ default: m.AccountPage })))
const EraseAccountPage = lazy(() => import('@/pages/EraseAccountPage').then((m) => ({ default: m.EraseAccountPage })))
const ParentAttemptResultPage = lazy(() => import('@/pages/ParentAttemptResultPage').then((m) => ({ default: m.ParentAttemptResultPage })))
const AdminUsagePage = lazy(() => import('@/pages/AdminUsagePage').then((m) => ({ default: m.AdminUsagePage })))
const AdminFeedbackPage = lazy(() => import('@/pages/AdminFeedbackPage').then((m) => ({ default: m.AdminFeedbackPage })))
const AdminAuditPage = lazy(() => import('@/pages/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage })))
const EnChaptersPage = lazy(() => import('@/pages/EnChaptersPage').then((m) => ({ default: m.EnChaptersPage })))
const EnChapterPage = lazy(() => import('@/pages/EnChapterPage').then((m) => ({ default: m.EnChapterPage })))
const ChapterPracticePage = lazy(() => import('@/pages/ChapterPracticePage').then((m) => ({ default: m.ChapterPracticePage })))
const AdminEnChaptersPage = lazy(() => import('@/pages/AdminEnChaptersPage').then((m) => ({ default: m.AdminEnChaptersPage })))
const AdminEnChapterSlotsPage = lazy(() => import('@/pages/AdminEnChapterSlotsPage').then((m) => ({ default: m.AdminEnChapterSlotsPage })))
const AdminLessonDrawingsPage = lazy(() => import('@/pages/AdminLessonDrawingsPage').then((m) => ({ default: m.AdminLessonDrawingsPage })))
const AdminEnChapterPage = lazy(() => import('@/pages/AdminEnChapterPage').then((m) => ({ default: m.AdminEnChapterPage })))
const AdminRecapPage = lazy(() => import('@/pages/AdminRecapPage').then((m) => ({ default: m.AdminRecapPage })))
const AdminQuestionBankPage = lazy(() => import('@/pages/AdminQuestionBankPage').then((m) => ({ default: m.AdminQuestionBankPage })))
const AdminMisconceptionsPage = lazy(() => import('@/pages/AdminMisconceptionsPage').then((m) => ({ default: m.AdminMisconceptionsPage })))
const AdminAiImportPage = lazy(() => import('@/pages/AdminAiImportPage').then((m) => ({ default: m.AdminAiImportPage })))
const MessagesPage = lazy(() => import('@/pages/MessagesPage').then((m) => ({ default: m.MessagesPage })))
const AdminClassPage = lazy(() => import('@/pages/AdminClassPage').then((m) => ({ default: m.AdminClassPage })))
const PracticeHubPage = lazy(() => import('@/pages/PracticeHubPage').then((m) => ({ default: m.PracticeHubPage })))
const MistakeNotebookPage = lazy(() => import('@/pages/MistakeNotebookPage').then((m) => ({ default: m.MistakeNotebookPage })))
const SimulationIntroPage = lazy(() => import('@/pages/SimulationIntroPage').then((m) => ({ default: m.SimulationIntroPage })))
const SimulationReportPage = lazy(() => import('@/pages/SimulationReportPage').then((m) => ({ default: m.SimulationReportPage })))
const SimulationSelfGradePage = lazy(() => import('@/pages/SimulationSelfGradePage').then((m) => ({ default: m.SimulationSelfGradePage })))
const MentalMathPage = lazy(() => import('@/pages/MentalMathPage').then((m) => ({ default: m.MentalMathPage })))
const GlossaryPage = lazy(() => import('@/pages/GlossaryPage').then((m) => ({ default: m.GlossaryPage })))
const FormulaSheetPage = lazy(() => import('@/pages/FormulaSheetPage').then((m) => ({ default: m.FormulaSheetPage })))
const PrintDiplomaPage = lazy(() => import('@/pages/PrintDiplomaPage').then((m) => ({ default: m.PrintDiplomaPage })))
const YearPage = lazy(() => import('@/pages/YearPage').then((m) => ({ default: m.YearPage })))
const FormulaSheetPrintPage = lazy(() => import('@/pages/FormulaSheetPrintPage').then((m) => ({ default: m.FormulaSheetPrintPage })))
const FormulaDrillPage = lazy(() => import('@/pages/FormulaDrillPage').then((m) => ({ default: m.FormulaDrillPage })))
const MistakeNotebookPrintPage = lazy(() => import('@/pages/MistakeNotebookPrintPage').then((m) => ({ default: m.MistakeNotebookPrintPage })))
const PrintTestPage = lazy(() => import('@/pages/PrintTestPage').then((m) => ({ default: m.PrintTestPage })))
const PaperUploadPage = lazy(() => import('@/pages/PaperUploadPage').then((m) => ({ default: m.PaperUploadPage })))
const AdminPaperScanPage = lazy(() => import('@/pages/AdminPaperScanPage').then((m) => ({ default: m.AdminPaperScanPage })))
const AdminReportsPage = lazy(() => import('@/pages/AdminReportsPage').then((m) => ({ default: m.AdminReportsPage })))
const DifferentiatedLevelsPage = lazy(() => import('@/pages/DifferentiatedLevelsPage').then((m) => ({ default: m.DifferentiatedLevelsPage })))
const PrintReportsPage = lazy(() => import('@/pages/PrintReportsPage').then((m) => ({ default: m.PrintReportsPage })))
const ParentReportPage = lazy(() => import('@/pages/ParentReportPage').then((m) => ({ default: m.ParentReportPage })))
const CalendarPage = lazy(() => import('@/pages/CalendarPage').then((m) => ({ default: m.CalendarPage })))

const AnnouncementsPage = lazy(() => import('@/components/Announcements').then((m) => ({ default: m.AnnouncementsPage })))

/** 4.4: /anunturi is the student's and the parent's, each with their own list. */
function AnnouncementsRoute() {
  const { user } = useAuth()
  const role = user?.role === 'PARENT' ? 'PARENT' : 'STUDENT'
  return (
    <RoleRoute role={role}>
      <AnnouncementsPage role={role} />
    </RoleRoute>
  )
}

function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <AuthProvider>
        <ReturnAfterSignIn />
        <IdleSessionGuard />
        <FormulasNotice />
        <Suspense fallback={<LoadingPage />}>
          <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/pending" element={<PendingPage />} />
          {/* The agreement a student's account needs: the student's page, the parent's from the email, and what they agree to. */}
          <Route path="/acord" element={<ConsentPage />} />
          <Route path="/acord-parinte" element={<ParentConsentPage />} />
          <Route path="/confidentialitate" element={<PrivacyPage />} />
          <Route path="/admin/acord/tipar" element={<AdminRoute><PrintConsentFormPage /></AdminRoute>} />
          {/* From the erasure confirmation email: works without a session (the token is the proof). */}
          <Route path="/erase-account" element={<EraseAccountPage />} />
          <Route path="/dezabonare" element={<UnsubscribeDigestPage />} />
          {/* Taking a test has no app header: its timer is pinned to the top and nothing should pull the student away. */}
          <Route
            path="/quizzes/:id/take"
            element={
              <RoleRoute role="STUDENT">
                <TakeQuizPage />
              </RoleRoute>
            }
          />
          {/* The notebook to print: no app menu on the paper. */}
          <Route
            path="/caiet-greseli/tipar"
            element={
              <RoleRoute role="STUDENT">
                <MistakeNotebookPrintPage />
              </RoleRoute>
            }
          />
          {/* 6.5: the formula sheet to print, no app menu on the paper. */}
          <Route
            path="/fisa-formule/tipar"
            element={
              <RoleRoute role="STUDENT">
                <FormulaSheetPrintPage />
              </RoleRoute>
            }
          />
          {/* The diploma of „Anul tău în cifre”, on paper too. */}
          <Route path="/anul-meu/diploma" element={<RoleRoute role="STUDENT"><PrintDiplomaPage /></RoleRoute>} />
          <Route path="/parent/children/:childId/diploma" element={<RoleRoute role="PARENT"><PrintDiplomaPage /></RoleRoute>} />
          {/* 7.3: a test (or its barem) to print, no app menu on the paper. */}
          <Route
            path="/admin/tipar/:printId"
            element={
              <AdminRoute>
                <PrintTestPage />
              </AdminRoute>
            }
          />
          {/* 7.4: the class's meeting reports to print, one page per student. */}
          <Route path="/admin/classes/:classId/rapoarte/tipar" element={<AdminRoute><PrintReportsPage /></AdminRoute>} />
          {/* 7.1: live mode, the projector and the phone, both full screen without the app menu. */}
          <Route path="/admin/live/:sessionId" element={<AdminRoute><LivePresenterPage /></AdminRoute>} />
          <Route path="/live" element={<RoleRoute role="STUDENT"><LiveJoinPage /></RoleRoute>} />
          <Route path="/live/:sessionId" element={<RoleRoute role="STUDENT"><LivePlayerPage /></RoleRoute>} />
          <Route element={<AppShell />}>
            <Route path="/admin/classes/:classId" element={<AdminRoute><AdminClassPage /></AdminRoute>} />
            <Route path="/admin/classes/:classId/carti" element={<AdminRoute><AdminContentPage /></AdminRoute>} />
            <Route path="/admin/classes/:classId/rapoarte" element={<AdminRoute><AdminReportsPage /></AdminRoute>} />
            <Route path="/admin/teme-diferentiate/:id" element={<AdminRoute><DifferentiatedLevelsPage /></AdminRoute>} />
            <Route path="/admin/scoli" element={<AdminRoute adminOnly><AdminSchoolsPage /></AdminRoute>} />
            <Route path="/director/clase/:classId" element={<RoleRoute role="PRINCIPAL"><PrincipalClassPage /></RoleRoute>} />
            <Route path="/parent/children/:childId/rapoarte/:reportId" element={<RoleRoute role="PARENT"><ParentReportPage /></RoleRoute>} />
            {/* 7.3: the QR code on a printed sheet. */}
            <Route path="/p/:token/:letter" element={<RoleRoute role="STUDENT"><PaperUploadPage /></RoleRoute>} />
            <Route path="/admin/tipar/:printId/scanare" element={<AdminRoute><AdminPaperScanPage /></AdminRoute>} />
            <Route path="/mesaje" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
            <Route path="/mesaje/:id" element={<ProtectedRoute><MessagesPage /></ProtectedRoute>} />
            <Route path="/calendar" element={<ProtectedRoute><CalendarPage /></ProtectedRoute>} />
            <Route
              path="/admin/students"
              element={
                <AdminRoute>
                  <AdminStudentsPage />
                </AdminRoute>
              }
            />
            {/* The two pages "Elevi" replaced (T6): old bookmarks and emails still land on the right page. */}
            <Route path="/admin/pending" element={<Navigate to="/admin/students" replace />} />
            <Route path="/admin/links" element={<Navigate to="/admin/students" replace />} />
            <Route
              path="/content"
              element={
                <ProtectedRoute>
                  <ContentBrowserPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/content"
              element={
                <AdminRoute>
                  <AdminContentPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/quizzes"
              element={
                <AdminRoute>
                  <AdminQuizzesPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/assignments"
              element={
                <AdminRoute>
                  <AdminAssignmentsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/students/:studentId"
              element={
                <AdminRoute>
                  <AdminStudentPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/classes/:classId/mastery"
              element={
                <AdminRoute>
                  <AdminMasteryPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/culegere"
              element={
                <AdminRoute>
                  <AdminRecapPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/question-bank"
              element={
                <AdminRoute>
                  <AdminQuestionBankPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/greseli-tipice"
              element={
                <AdminRoute>
                  <AdminMisconceptionsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/quizzes/ai-import"
              element={
                <AdminRoute>
                  <AdminAiImportPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/quizzes/ai-import/:importId"
              element={
                <AdminRoute>
                  <AdminAiImportPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/quizzes/:quizId"
              element={
                <AdminRoute>
                  <AdminQuizzesPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/quizzes/:quizId/preview"
              element={
                <AdminRoute>
                  <AdminQuizPreviewPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/quizzes/:quizId/stats"
              element={
                <AdminRoute>
                  <AdminQuizStatsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/grading"
              element={
                <AdminRoute>
                  <AdminGradingPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/journal"
              element={
                <AdminRoute adminOnly>
                  <AdminAuditPage />
                </AdminRoute>
              }
            />
            <Route path="/admin/feedback" element={<AdminRoute adminOnly><AdminFeedbackPage /></AdminRoute>} />
            <Route path="/admin/usage" element={<AdminRoute adminOnly><AdminUsagePage /></AdminRoute>} />
            <Route
              path="/quizzes"
              element={
                <RoleRoute role="STUDENT">
                  <StudentQuizListPage />
                </RoleRoute>
              }
            />
            <Route
              path="/review"
              element={
                <RoleRoute role="STUDENT">
                  <ReviewPage />
                </RoleRoute>
              }
            />
            <Route
              path="/exersez"
              element={
                <RoleRoute role="STUDENT">
                  <PracticeHubPage />
                </RoleRoute>
              }
            />
            <Route
              path="/caiet-greseli"
              element={
                <RoleRoute role="STUDENT">
                  <MistakeNotebookPage />
                </RoleRoute>
              }
            />
            <Route
              path="/fisa-formule"
              element={
                <RoleRoute role="STUDENT">
                  <FormulaSheetPage />
                </RoleRoute>
              }
            />
            <Route
              path="/fisa-formule/repeta"
              element={
                <RoleRoute role="STUDENT">
                  <FormulaDrillPage />
                </RoleRoute>
              }
            />
            <Route
              path="/simulare"
              element={
                <RoleRoute role="STUDENT">
                  <SimulationIntroPage />
                </RoleRoute>
              }
            />
            <Route
              path="/simulare/:attemptId/raport"
              element={
                <RoleRoute role="STUDENT">
                  <SimulationReportPage />
                </RoleRoute>
              }
            />
            <Route
              path="/simulare/:attemptId/autoevaluare"
              element={
                <RoleRoute role="STUDENT">
                  <SimulationSelfGradePage />
                </RoleRoute>
              }
            />
            <Route
              path="/progress"
              element={
                <RoleRoute role="STUDENT">
                  <StudentProgressPage />
                </RoleRoute>
              }
            />
            <Route
              path="/plan"
              element={
                <RoleRoute role="STUDENT">
                  <StudyPlanPage />
                </RoleRoute>
              }
            />
            <Route
              path="/quizzes/attempts/:attemptId/result"
              element={
                <RoleRoute role="STUDENT">
                  <AttemptResultPage />
                </RoleRoute>
              }
            />
            {/* The children are listed on Acasă now; old links to /parent land there. */}
            <Route path="/parent" element={<Navigate to="/" replace />} />
            <Route
              path="/parent/children/:childId"
              element={
                <RoleRoute role="PARENT">
                  <ParentChildPage />
                </RoleRoute>
              }
            />
            <Route
              path="/parent/children/:childId/saptamana"
              element={
                <RoleRoute role="PARENT">
                  <WeeklyDigestPage />
                </RoleRoute>
              }
            />
            <Route
              path="/anul-meu"
              element={
                <RoleRoute role="STUDENT">
                  <YearPage />
                </RoleRoute>
              }
            />
            <Route
              path="/parent/children/:childId/an"
              element={
                <RoleRoute role="PARENT">
                  <YearPage />
                </RoleRoute>
              }
            />
            <Route path="/anunturi" element={<AnnouncementsRoute />} />
            <Route
              path="/saptamana"
              element={
                <RoleRoute role="STUDENT">
                  <WeeklyDigestPage />
                </RoleRoute>
              }
            />
            <Route
              path="/parent/children/:childId/plan"
              element={
                <RoleRoute role="PARENT">
                  <ParentStudyPlanPage />
                </RoleRoute>
              }
            />
            <Route
              path="/parent/children/:childId/attempts/:attemptId"
              element={
                <RoleRoute role="PARENT">
                  <ParentAttemptResultPage />
                </RoleRoute>
              }
            />
            <Route
              path="/calcul-rapid"
              element={
                <RoleRoute role="STUDENT">
                  <MentalMathPage />
                </RoleRoute>
              }
            />
            <Route
              path="/dictionar"
              element={
                <ProtectedRoute>
                  <GlossaryPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/capitole"
              element={
                <ProtectedRoute>
                  <EnChaptersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/capitole/:id"
              element={
                <ProtectedRoute>
                  <EnChapterPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/capitole/:id/exersare"
              element={
                <RoleRoute role="STUDENT">
                  <ChapterPracticePage />
                </RoleRoute>
              }
            />
            <Route
              path="/admin/en-chapters"
              element={
                <AdminRoute adminOnly>
                  <AdminEnChaptersPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/en-chapters/legaturi"
              element={
                <AdminRoute adminOnly>
                  <AdminEnChapterSlotsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/en-chapters/desene"
              element={
                <AdminRoute adminOnly>
                  <AdminLessonDrawingsPage />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/en-chapters/:id"
              element={
                <AdminRoute adminOnly>
                  <AdminEnChapterPage />
                </AdminRoute>
              }
            />
            <Route
              path="/account"
              element={
                <ProtectedRoute>
                  <AccountPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            {/* Any other address: say so, instead of a blank screen. */}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
        </Suspense>
        {/* One place for the short notices of every page, the test screen included (toast() in lib/toast). */}
        <Toaster />
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
