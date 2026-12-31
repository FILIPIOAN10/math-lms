package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.TimeoutException;
import org.openqa.selenium.logging.LogEntry;
import org.openqa.selenium.logging.LogType;
import org.openqa.selenium.support.ui.WebDriverWait;
import ro.mathlms.e2e.CrawledRoutes.Viewer;
import tools.jackson.databind.JsonNode;

import java.io.IOException;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.logging.Level;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Opens every page of the app as someone who may see it, on a computer and on a phone, and presses nothing. A page
 * fails when it lands somewhere else, never finishes loading, shows an error instead of its content, writes an error in
 * the browser's console (a crash, a refused or failed request, something the Content-Security-Policy blocked) or, on
 * the phone, scrolls sideways. All the problems of a run are listed together. What the pages do is for the other
 * tests. The addresses are in {@link CrawledRoutes}; {@link CrawledRoutesTest} keeps that list complete.
 * Everything is made in an "E2E invitatie …" class (Mailpit), removed by deploy/dev-cleanup-e2e.sql.
 */
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PageCrawlE2eTest extends E2eBase {

    private static final String PASS = "TestPagini1!";

    /** Requests the server answers 404 on purpose, to say that something is switched off; the page then leaves it out. */
    private static final List<String> SWITCHED_OFF = List.of(
            "/api/push/public-key", // PUSH_ENABLED=false
            "/api/student/leaderboard"); // no class of the student has it on

    /** The address to open for each pattern with a parameter (":id"). */
    private final Map<String, String> addresses = new HashMap<>();
    private final Map<Viewer, String> emails = new HashMap<>();

    /** One of everything that has a page of its own. */
    @BeforeAll
    void makeOneOfEverything() throws IOException {
        assumeMailpit();
        long stamp = System.nanoTime();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long classId = admin.createClass("E2E invitatie " + stamp);
        String student = freshEmail("paginielev");
        String parent = freshEmail("paginiparinte");
        newClassmate(classId, "Elev Pagini " + stamp, student, PASS);
        newParent(student, "Parinte Pagini " + stamp, parent, PASS);
        String teacher = newTeacher(classId, "Profesor Pagini " + stamp, PASS);
        String principal = newTeacherAccount("Director Pagini " + stamp, PASS);
        admin.createSchool("E2E scoala " + stamp, new String[] {teacher, "TEACHER"}, new String[] {principal, "PRINCIPAL"});
        emails.putAll(Map.of(Viewer.ADMIN, ADMIN, Viewer.TEACHER, teacher, Viewer.STUDENT, student,
                Viewer.PARENT, parent, Viewer.PRINCIPAL, principal));

        ApiSeeder prof = signedIn(teacher, PASS);
        ApiSeeder elev = signedIn(student, PASS);
        ApiSeeder parinte = signedIn(parent, PASS);
        elev.finishTour();
        parinte.finishTour();
        long studentId = admin.getUserIdForTest("STUDENT", student);
        long lesson = admin.createEnLesson("E2E" + (stamp % 10_000_000L), "Capitol pagini " + stamp);

        // A graded paper with a wrong answer: the result, the mistake notebook, the statistics, the parent's view
        long quizId = prof.createQuiz("E2E unelte " + stamp, classId, null, false, 2);
        prof.addEnChoice(quizId, 0, "Calculează $\\frac{1}{2} + \\frac{1}{2}$.", "1", "2", lesson);
        long openItem = prof.addOpen(quizId, 1, "Rezolvă ecuația $2x + 1 = 7$.", 5);
        prof.attachImage(openItem, samplePng());
        prof.publish(quizId);
        long attemptId = elev.takeAndSubmit(quizId, "2");
        prof.gradeAndFinalize(attemptId, openItem, 3);

        // The bank a Simulare EN is drawn from (6 of each kind); its paper handed in, the problems waiting for a grade
        long bankId = prof.createQuiz("E2E examen " + stamp, classId, null, false, null);
        for (int k = 0; k < 6; k++) {
            prof.addChoice(bankId, k, "Grila " + k + " " + stamp, "corect", "greșit", null);
            prof.addItem(bankId, Map.of("type", "NUMERIC", "position", 6 + k, "statement", "Calculul " + k + " " + stamp,
                    "points", 5, "numericAnswer", "7"));
            prof.addOpen(bankId, 12 + k, "Problema " + k + " " + stamp, 5);
        }
        prof.publish(bankId);
        long simulation = elev.startSimulation();
        elev.submit(simulation);

        // The homework takes a question on the chapter that the student has not seen
        long unseenId = prof.createQuiz("E2E teme " + stamp, classId, null, false, null);
        prof.addEnChoice(unseenId, 0, "Calculează $3 \\cdot 4$.", "12", "7", lesson);
        prof.publish(unseenId);
        long homework = prof.differentiatedHomework("E2E urmarire " + stamp, classId, lesson,
                Instant.now().plus(3, ChronoUnit.DAYS));
        JsonNode print = prof.print(quizId, classId);
        prof.shareReports(classId, LocalDate.now().minusDays(30), LocalDate.now());
        JsonNode live = prof.startLive(bankId, classId);
        long session = elev.joinLive(live.get("code").asString());

        long conversation = elev.askAbout(attemptId, openItem);

        // A classmate whose account waits for a parent: the page their email leads to, and the card on „Elevi și părinți”
        String waiting = freshEmail("paginiacord");
        String asked = freshEmail("paginimama");
        signUpToClass(classId, "Elev Acord " + stamp, waiting, PASS);
        signedIn(waiting, PASS).askParent(asked);

        String child = "/parent/children/" + studentId;
        addresses.putAll(Map.ofEntries(
                Map.entry("/register", pathOf(admin.classInvite(classId, 1))),
                Map.entry("/acord-parinte", pathOf(Mailbox.linkTo(asked, "/acord-parinte"))),
                Map.entry("/admin/en-chapters/:id", "/admin/en-chapters/" + lesson),
                Map.entry("/admin/students/:studentId", "/admin/students/" + studentId),
                Map.entry("/admin/quizzes/:quizId", "/admin/quizzes/" + quizId),
                Map.entry("/admin/quizzes/:quizId/preview", "/admin/quizzes/" + quizId + "/preview"),
                Map.entry("/admin/quizzes/:quizId/stats", "/admin/quizzes/" + quizId + "/stats"),
                Map.entry("/admin/teme-diferentiate/:id", "/admin/teme-diferentiate/" + homework),
                Map.entry("/admin/classes/:classId", "/admin/classes/" + classId),
                Map.entry("/admin/classes/:classId/carti", "/admin/classes/" + classId + "/carti"),
                Map.entry("/admin/classes/:classId/mastery", "/admin/classes/" + classId + "/mastery"),
                Map.entry("/admin/classes/:classId/rapoarte", "/admin/classes/" + classId + "/rapoarte"),
                Map.entry("/admin/classes/:classId/rapoarte/tipar", "/admin/classes/" + classId + "/rapoarte/tipar?from="
                        + LocalDate.now().minusDays(30) + "&to=" + LocalDate.now()),
                Map.entry("/admin/tipar/:printId", "/admin/tipar/" + print.get("printId").asLong()),
                Map.entry("/admin/tipar/:printId/scanare", "/admin/tipar/" + print.get("printId").asLong() + "/scanare"),
                Map.entry("/admin/live/:sessionId", "/admin/live/" + session),
                Map.entry("/live/:sessionId", "/live/" + session),
                Map.entry("/quizzes/:id/take", "/quizzes/" + quizId + "/take"),
                Map.entry("/quizzes/attempts/:attemptId/result", "/quizzes/attempts/" + attemptId + "/result"),
                Map.entry("/simulare/:attemptId/raport", "/simulare/" + simulation + "/raport"),
                Map.entry("/simulare/:attemptId/autoevaluare", "/simulare/" + simulation + "/autoevaluare"),
                Map.entry("/capitole/:id", "/capitole/" + lesson),
                Map.entry("/capitole/:id/exersare", "/capitole/" + lesson + "/exersare"),
                Map.entry("/p/:token/:letter", "/p/" + print.get("token").asString() + "/A"),
                Map.entry("/mesaje/:id", "/mesaje/" + conversation),
                Map.entry("/parent/children/:childId", child),
                Map.entry("/parent/children/:childId/saptamana", child + "/saptamana"),
                Map.entry("/parent/children/:childId/an", child + "/an"),
                Map.entry("/parent/children/:childId/diploma", child + "/diploma"),
                Map.entry("/parent/children/:childId/plan", child + "/plan"),
                Map.entry("/parent/children/:childId/attempts/:attemptId", child + "/attempts/" + attemptId),
                Map.entry("/parent/children/:childId/rapoarte/:reportId",
                        child + "/rapoarte/" + parinte.newestReport(studentId)),
                Map.entry("/director/clase/:classId", "/director/clase/" + classId)));
        if (Boolean.getBoolean("e2e.aiImport")) { // only against the fake reader: a real one costs money
            addresses.put("/admin/quizzes/ai-import/:importId", "/admin/quizzes/ai-import/" + prof.startAiImport(samplePng()));
        }
    }

    @Test
    void aVisitorsPages() {
        crawl(Viewer.VISITOR);
    }

    @Test
    void theAdminsPages() {
        login(ADMIN, PASSWORD);
        crawl(Viewer.ADMIN);
    }

    @Test
    void theTeachersPages() {
        loginAndCrawl(Viewer.TEACHER);
    }

    @Test
    void theStudentsPages() {
        loginAndCrawl(Viewer.STUDENT);
    }

    @Test
    void theParentsPages() {
        loginAndCrawl(Viewer.PARENT);
    }

    @Test
    void thePrincipalsPages() {
        loginAndCrawl(Viewer.PRINCIPAL);
    }

    // --- the crawl ---

    private void loginAndCrawl(Viewer viewer) {
        login(emails.get(viewer), PASS);
        crawl(viewer);
    }

    private void crawl(Viewer viewer) {
        List<String> problems = new ArrayList<>();
        for (boolean phone : new boolean[] {false, true}) { // the browser opens at a computer's 1280 x 900
            if (phone) {
                usePhoneScreen();
            }
            for (String pattern : CrawledRoutes.BY_VIEWER.get(viewer)) {
                String address = addresses.getOrDefault(pattern, pattern);
                if (address.contains(":")) {
                    if (pattern.equals("/admin/quizzes/ai-import/:importId")) {
                        continue; // needs -De2e.aiImport=true
                    }
                    problems.add(pattern + ": no address for it in makeOneOfEverything()");
                    continue;
                }
                String where = viewer + (phone ? " phone " : " computer ") + address + ": ";
                visit(pattern, address, viewer, phone).forEach(problem -> problems.add(where + problem));
            }
        }
        assertThat(problems).as("pages with a problem").isEmpty();
    }

    private List<String> visit(String pattern, String address, Viewer viewer, boolean phone) {
        consoleErrors(viewer); // what the page before left behind
        List<String> problems = new ArrayList<>();
        open(address);
        try {
            waitUntilLoaded();
        } catch (TimeoutException e) {
            problems.add("still loading after 15 s");
        }
        String expected = CrawledRoutes.REDIRECTS.getOrDefault(pattern, URI.create(address).getPath());
        String landed = URI.create(driver.getCurrentUrl()).getPath();
        if (!landed.equals(expected)) {
            problems.add("landed on " + landed);
        }
        driver.findElements(By.cssSelector("[role='alert'], [data-testid='load-failed']")).stream()
                .map(alert -> alert.getText().strip()).filter(text -> !text.isEmpty()).distinct()
                .forEach(text -> problems.add("shows the error „" + text.replace('\n', ' ') + "”"));
        problems.addAll(consoleErrors(viewer));
        if (phone && !CrawledRoutes.PAPER.contains(pattern)) {
            Long extra = (Long) ((JavascriptExecutor) driver).executeScript(
                    "return document.documentElement.scrollWidth - document.documentElement.clientWidth");
            if (extra > 0) {
                problems.add("scrolls sideways by " + extra + " px");
            }
        }
        return problems;
    }

    /** Something is on the page, no grey skeleton is left, and the text has stopped changing. */
    private void waitUntilLoaded() {
        String[] before = {null};
        new WebDriverWait(driver, Duration.ofSeconds(15), Duration.ofMillis(250)).until(d -> {
            String now = (String) ((JavascriptExecutor) d).executeScript("""
                    const loading = document.readyState !== 'complete' || document.querySelector('[aria-busy="true"]')
                    return loading ? '' : document.getElementById('root').innerText.trim()""");
            boolean settled = !now.isEmpty() && now.equals(before[0]);
            before[0] = now;
            return settled;
        });
    }

    /**
     * The console's errors since the last call, without the refusals that are right: a visitor's „who is signed in?”
     * (401) and {@link #SWITCHED_OFF}.
     */
    private List<String> consoleErrors(Viewer viewer) {
        return driver.manage().logs().get(LogType.BROWSER).getAll().stream()
                .filter(entry -> entry.getLevel().intValue() >= Level.SEVERE.intValue()
                        || entry.getMessage().contains("Content Security Policy"))
                .map(LogEntry::getMessage)
                .filter(message -> !(viewer == Viewer.VISITOR && message.contains("/api/auth/") && message.contains("401")))
                .filter(message -> !(message.contains("status of 404")
                        && SWITCHED_OFF.stream().anyMatch(path -> message.contains(path + " "))))
                .distinct()
                .map(message -> "console: " + message)
                .toList();
    }
}
