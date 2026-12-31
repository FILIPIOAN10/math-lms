package ro.mathlms.e2e;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Who opens which page in {@link PageCrawlE2eTest}. The addresses are the {@code path="…"} values of
 * frontend/src/App.tsx, letter for letter: {@link CrawledRoutesTest} fails on every push when a page there is missing
 * here, so a new page cannot stay out of the crawl.
 */
final class CrawledRoutes {

    enum Viewer { VISITOR, ADMIN, TEACHER, STUDENT, PARENT, PRINCIPAL }

    static final Map<Viewer, List<String>> BY_VIEWER = Map.of(
            Viewer.VISITOR, List.of(
                    "/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/erase-account",
                    "/dezabonare", "/pending", "/acord", "/acord-parinte", "/confidentialitate"),
            Viewer.ADMIN, List.of(
                    "/", "/admin/students", "/admin/pending", "/admin/links", "/admin/content", "/admin/quizzes",
                    "/admin/culegere", "/admin/journal", "/admin/usage", "/admin/feedback", "/admin/scoli", "/admin/en-chapters",
                    "/admin/en-chapters/legaturi", "/admin/en-chapters/desene", "/admin/en-chapters/:id", "/account"),
            Viewer.TEACHER, List.of(
                    "/", "/admin/students", "/admin/students/:studentId", "/admin/content", "/admin/quizzes",
                    "/admin/quizzes/:quizId", "/admin/quizzes/:quizId/preview", "/admin/quizzes/:quizId/stats",
                    "/admin/quizzes/ai-import", "/admin/quizzes/ai-import/:importId", "/admin/question-bank",
                    "/admin/greseli-tipice", "/admin/assignments", "/admin/teme-diferentiate/:id", "/admin/grading",
                    "/admin/classes/:classId", "/admin/classes/:classId/mastery", "/admin/classes/:classId/carti",
                    "/admin/classes/:classId/rapoarte",
                    "/admin/classes/:classId/rapoarte/tipar", "/admin/tipar/:printId", "/admin/tipar/:printId/scanare",
                    "/admin/live/:sessionId", "/admin/acord/tipar", "/mesaje", "/calendar", "/capitole", "/account"),
            Viewer.STUDENT, List.of(
                    "/", "/quizzes", "/quizzes/:id/take", "/quizzes/attempts/:attemptId/result", "/review",
                    "/exersez", "/caiet-greseli", "/caiet-greseli/tipar", "/fisa-formule", "/fisa-formule/repeta",
                    "/fisa-formule/tipar", "/dictionar", "/calcul-rapid", "/simulare", "/simulare/:attemptId/raport",
                    "/simulare/:attemptId/autoevaluare", "/progress", "/plan", "/saptamana", "/anul-meu",
                    "/anul-meu/diploma", "/anunturi", "/content",
                    "/capitole", "/capitole/:id", "/capitole/:id/exersare", "/live", "/live/:sessionId",
                    "/p/:token/:letter", "/mesaje", "/mesaje/:id", "/calendar", "/account"),
            Viewer.PARENT, List.of(
                    "/", "/parent", "/parent/children/:childId", "/parent/children/:childId/saptamana",
                    "/parent/children/:childId/an", "/parent/children/:childId/diploma",
                    "/parent/children/:childId/plan", "/parent/children/:childId/attempts/:attemptId",
                    "/parent/children/:childId/rapoarte/:reportId", "/anunturi", "/mesaje", "/calendar", "/account"),
            Viewer.PRINCIPAL, List.of("/", "/director/clase/:classId", "/account"));

    /**
     * Old addresses App.tsx only forwards, and where they land. /pending too: only an account that signed in with Google
     * and still waits sees it (PendingPage.test.tsx), and no test can sign in with Google. /acord: only a student whose
     * account has no agreement yet sees it ({@link ConsentE2eTest}).
     */
    static final Map<String, String> REDIRECTS = Map.of("/pending", "/login", "/acord", "/login",
            "/admin/pending", "/admin/students", "/admin/links", "/admin/students", "/parent", "/");

    /** Paper pages are laid out for A4: a phone may scroll them sideways. */
    static final Set<String> PAPER = Set.of("/admin/tipar/:printId", "/admin/classes/:classId/rapoarte/tipar",
            "/caiet-greseli/tipar", "/fisa-formule/tipar", "/admin/acord/tipar",
            "/anul-meu/diploma", "/parent/children/:childId/diploma");

    static Set<String> all() {
        return BY_VIEWER.values().stream().flatMap(List::stream).collect(Collectors.toSet());
    }

    private CrawledRoutes() {
    }
}
