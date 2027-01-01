package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 4 of the chat test guide, Examen EN: „Data EN” set by the admin, the student's target, the plan with a chapter
 * the teacher put in it, the lesson step ticked on the plan and gone from the Calendar, the same plan read by the
 * parent; and a whole Simulare EN - started, handed in, the problems graded by the student, the grade on the report.
 * Every account is new (Mailpit); the classes are "E2E invitatie …", the tests "E2E examen …" (a simulation's own paper
 * „Simularea 1” sits in the E2E class), which deploy/dev-cleanup-e2e.sql removes. „Data EN” is set back to what it
 * was, and the EN chapter the plan test makes is removed, however the test ends.
 */
class EnExamE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestExamen1!";
    private static final String PARENT_PASSWORD = "TestExamen2!";
    private static final String TEACHER_PASSWORD = "TestExamen3!";
    /** Far enough for study weeks (the last three are mock papers only), near enough to stay this school year. */
    private static final int DAYS_TO_EXAM = 70;

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void theStudentsPlanFollowsTheExamDateTheTargetAndTheTeacherAndALessonReadLeavesTheCalendar() {
        long stamp = System.nanoTime();
        String student = "Elev Plan " + stamp;
        String studentEmail = freshEmail("enplan");
        String parentEmail = freshEmail("enparinte");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        newClassmate(classId, student, studentEmail, STUDENT_PASSWORD);
        newParent(studentEmail, "Parinte Plan " + stamp, parentEmail, PARENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Plan " + stamp, TEACHER_PASSWORD);
        signedIn(studentEmail, STUDENT_PASSWORD).finishTour();
        signedIn(parentEmail, PARENT_PASSWORD).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long studentId = admin.getUserIdForTest("STUDENT", studentEmail);
        String code = "E2E" + (stamp % 10_000_000L);
        String chapter = "Puteri plan " + stamp;
        long chapterId = admin.createEnLesson(code, chapter);
        LocalDate before = admin.examDate();
        LocalDate exam = LocalDate.now().plusDays(DAYS_TO_EXAM);
        try {
            // The admin: „Data EN” on the EN chapters page
            login(ADMIN, PASSWORD);
            open("/admin/en-chapters");
            WebElement date = field("Data EN");
            setValue(date, exam.toString());
            clickText("Salvează data");
            wait.until(ExpectedConditions.textToBePresentInElement(byTestId("en-exam-date"), "Salvat."));
            assertThat(byTestId("en-exam-date").getText()).contains("ultimele trei sunt simulări");
            logout();

            // The teacher puts the chapter in the student's plan, from the student's page
            login(teacher, TEACHER_PASSWORD);
            open("/admin/students/" + studentId);
            WebElement pins = byTestId("study-plan-pins");
            new Select(pins.findElement(By.tagName("select"))).selectByVisibleText(code + " · " + chapter);
            pins.findElement(By.xpath(".//button[normalize-space()='Pune în plan']")).click();
            wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("button[aria-label='Scoate " + code + " din plan']")));
            logout();

            // The student: the menu's „Progresul meu” → „Planul EN”, no target yet → 8,00; the plan counts down to the exam,
            // the teacher's chapter first
            login(studentEmail, STUDENT_PASSWORD);
            pageIn("my-progress", "my-plan").click();
            wait.until(ExpectedConditions.urlToBe(BASE_URL + "/plan"));
            wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                    "//*[@role='group' and @aria-label='Alege ținta']//button[normalize-space()='8,00']"))).click();
            String goal = "Ținta 8,00 · mai ai " + DAYS_TO_EXAM + " de zile";
            wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='study-plan-goal-line']"), goal));
            WebElement firstWeek = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("[data-testid='study-plan-week']")));
            assertThat(firstWeek.getText()).contains(code + " " + chapter, "pus de profesor", "Citește lecția",
                    "Recapitularea zilnică");
            assertThat(lessonChip().getDomProperty("textContent")).doesNotContain("(făcut)");

            // The lesson is tomorrow's step in the Calendar (the daily review is today's)
            String lessonEvent = "Plan EN: Lecție · " + chapter;
            assertThat(calendarDay(1)).contains(lessonEvent);

            // Read from the plan: „Am citit, înapoi la plan” ticks it, and the Calendar no longer asks for it
            open("/plan");
            lessonChip().click();
            wait.until(ExpectedConditions.urlContains("/capitole/" + chapterId));
            wait.until(ExpectedConditions.elementToBeClickable(
                    By.cssSelector("[data-testid='lesson-read-back-to-plan']"))).click();
            wait.until(ExpectedConditions.urlToBe(BASE_URL + "/plan"));
            wait.until(d -> lessonChip().getDomProperty("textContent").contains("(făcut)"));
            assertThat(calendarDay(1)).doesNotContain(lessonEvent);
            logout();

            // The parent: the child's card on Acasă → „Vezi planul”: the same plan, to read only
            login(parentEmail, PARENT_PASSWORD);
            wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                    "//*[@data-testid='en-prediction']//a[normalize-space()='Vezi planul']"))).click();
            wait.until(ExpectedConditions.urlMatches("/parent/children/\\d+/plan$"));
            wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='study-plan-goal-line']"), goal));
            assertThat(bodyText()).contains("Planul EN — " + student);
            WebElement week = byTestId("study-plan-week");
            assertThat(week.getText()).contains(code + " " + chapter, "pus de profesor", "Citește lecția");
            assertThat(week.findElements(By.tagName("a"))).as("the parent only reads the plan").isEmpty();
            WebElement readLesson = week.findElement(By.xpath(".//span[contains(normalize-space(.), 'Citește lecția')]"));
            assertThat(readLesson.getDomProperty("textContent")).contains("(făcut)");
            assertThat(driver.findElements(By.cssSelector("[data-testid='study-plan-today']"))).isEmpty();
        } finally {
            admin.setExamDate(before);
            admin.deleteEnLesson(chapterId);
        }
    }

    @Test
    void aSimulationIsDrawnFromTheTeachersBankHandedInSelfGradedAndGraded() {
        long stamp = System.nanoTime();
        String studentEmail = freshEmail("ensimulare");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        newClassmate(classId, "Elev Simulare " + stamp, studentEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Simulare " + stamp, TEACHER_PASSWORD);
        signedIn(studentEmail, STUDENT_PASSWORD).finishTour();
        bank(signedIn(teacher, TEACHER_PASSWORD), classId, stamp);

        // The rules, „Încep simularea”: a 120-minute paper of 18 questions from the teacher's bank
        login(studentEmail, STUDENT_PASSWORD);
        open("/simulare");
        waitForText("Îți mai rămân 2.");
        assertThat(bodyText()).contains("Încă nicio simulare.", "La final îți corectezi singur problemele după barem");
        byTestId("simulation-start").click();
        wait.until(ExpectedConditions.urlMatches("/quizzes/\\d+/take\\?simulare=1$"));
        byTestId("quiz-start").click();

        // Handed in blank: the grile are marked at once, the problems wait for the student
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='quiz-submit']"))).click();
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
        wait.until(ExpectedConditions.urlMatches("/simulare/\\d+/raport$"));
        wait.until(ExpectedConditions.textToBePresentInElement(byTestId("simulation-grade"),
                "Grilele sunt corectate; problemele așteaptă corectura."));
        clickText("Corectează-ți problemele");

        // Against the barem: 5 points for the first problem, 0 for the other five
        wait.until(ExpectedConditions.urlMatches("/simulare/\\d+/autoevaluare$"));
        List<WebElement> problems = wait.until(ExpectedConditions.numberOfElementsToBe(
                By.cssSelector("[data-testid='self-grade-item']"), 6));
        for (int i = 0; i < problems.size(); i++) {
            assertThat(problems.get(i).getText()).contains("Barem");
            problems.get(i).findElement(By.xpath(".//button[@role='radio' and normalize-space()='" + (i == 0 ? 5 : 0) + "']"))
                    .click();
        }
        byTestId("self-grade-save").click();

        // (5 + 10) / 10: the grade as at the exam
        wait.until(ExpectedConditions.urlMatches("/simulare/\\d+/raport$"));
        wait.until(ExpectedConditions.textToBePresentInElement(byTestId("simulation-grade"), "Nota 1,50"));
        assertThat(byTestId("simulation-grade").getText()).contains("5 din 90 puncte", "problemele corectate de tine");
        open("/simulare");
        waitForText("Îți mai rămân 1.");
        assertThat(bodyText()).doesNotContain("Încă nicio simulare.");
    }

    @Test
    void theTeacherWhoCorrectsTheSimulationsGetsThePaperAndTheWeeklyLimitHolds() {
        long stamp = System.nanoTime();
        String studentEmail = freshEmail("ensimprof");
        String studentName = "Elev Simulare Prof " + stamp;
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        newClassmate(classId, studentName, studentEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Simulare " + stamp, TEACHER_PASSWORD);
        ApiSeeder student = signedIn(studentEmail, STUDENT_PASSWORD);
        student.finishTour();
        ApiSeeder prof = signedIn(teacher, TEACHER_PASSWORD);
        bank(prof, classId, stamp);

        // Clase → ⋯ → „Simulări EN”: the teacher corrects, one a week
        login(teacher, TEACHER_PASSWORD);
        open("/admin/content");
        chooseFromMenu(className, "Simulări EN");
        clickLabel("Le corectez eu");
        WebElement perWeek = field("Simulări pe săptămână, de elev");
        perWeek.sendKeys(org.openqa.selenium.Keys.chord(org.openqa.selenium.Keys.CONTROL, "a"), "1");
        clickText("Salvează");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[role='dialog']")));
        logout();

        login(studentEmail, STUDENT_PASSWORD);
        open("/simulare");
        waitForText("Poți face 1 pe săptămână. Îți mai rămân 1.");
        assertThat(bodyText()).contains("La final, profesorul îți corectează problemele");
        byTestId("simulation-start").click();
        wait.until(ExpectedConditions.urlMatches("/quizzes/\\d+/take\\?simulare=1$"));
        byTestId("quiz-start").click();
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='quiz-submit']"))).click();
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
        wait.until(ExpectedConditions.urlMatches("/simulare/\\d+/raport$"));
        String report = driver.getCurrentUrl();
        assertThat(byTestId("simulation-grade").getText()).contains("problemele așteaptă corectura")
                .doesNotContain("Corectează-ți problemele");
        open("/simulare");
        waitForText("Ai terminat simulările de săptămâna asta. Revino luni.");
        assertThat(byTestId("simulation-start").isEnabled()).isFalse();
        logout();

        // The paper is in the teacher's queue, with its six problems; once graded, the student has the grade
        login(teacher, TEACHER_PASSWORD);
        open("/admin/grading");
        WebElement row = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='attempt-row'][contains(normalize-space(.), '" + studentName + "')]")));
        row.findElement(By.cssSelector("[data-testid='attempt-open']")).click();
        for (int i = 0; i < 6; i++) {
            List<WebElement> zeros = wait.until(ExpectedConditions.numberOfElementsToBe(
                    By.cssSelector("[data-testid='grade-zero']"), 6));
            zeros.get(i).click();
        }
        new GradingPage(driver, wait).finalizeGrade();
        logout();
        login(studentEmail, STUDENT_PASSWORD);
        driver.get(report);
        wait.until(ExpectedConditions.textToBePresentInElement(byTestId("simulation-grade"), "Nota 1"));
        assertThat(byTestId("simulation-grade").getText()).contains("0 din 90 puncte").doesNotContain("corectate de tine");
    }

    // --- data ---

    /**
     * The teacher's bank for a simulation: six grile (SUBIECTUL I), six questions answered with a number (II) and six
     * problems with a barem (III), each worth 5 points - 90 in all, as at the exam. Kept as a template, so the
     * student sees no such test: the bank is the class teacher's published tests and templates.
     */
    private static void bank(ApiSeeder teacher, long classId, long stamp) {
        long quizId = teacher.createQuiz("E2E examen " + stamp, classId, null, false, null);
        int position = 0;
        for (int k = 1; k <= 6; k++) {
            teacher.addChoice(quizId, position++, "Grila " + k + " din bancă " + stamp, "corect " + k, "greșit " + k, null);
        }
        for (int k = 1; k <= 6; k++) {
            Map<String, Object> numeric = new HashMap<>();
            numeric.put("type", "NUMERIC");
            numeric.put("position", position++);
            numeric.put("statement", "Calculul " + k + " din bancă " + stamp);
            numeric.put("points", 5);
            numeric.put("numericAnswer", String.valueOf(k + 10));
            teacher.addItem(quizId, numeric);
        }
        for (int k = 1; k <= 6; k++) {
            teacher.addOpen(quizId, position++, "Problema " + k + " din bancă " + stamp, 5);
        }
        teacher.send("POST", "/api/admin/quizzes/" + quizId + "/template", Map.of());
    }

    // --- the pages ---

    /** A page inside a link of the side menu: the link first, then the page's row or tab. */
    private WebElement pageIn(String menuTestId, String testId) {
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector(
                "nav[aria-label='Navigare principală'] [data-testid='" + menuTestId + "']"))).click();
        return wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='" + testId + "']")));
    }

    /** The plan's „Citește lecția” step of the test's chapter: a link to its page, with the way back to the plan. */
    private WebElement lessonChip() {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='study-plan-week']//a[contains(normalize-space(.), 'Citește lecția')]"
                        + "[starts-with(@href, '/capitole/') and not(contains(@href, '/exersare'))]")));
    }

    /**
     * The Calendar's list for the day {@code daysAhead} after today, as the page shows it once that day is picked in
     * the month (on the last day of a month whose grid ends there, the next month first).
     */
    private String calendarDay(int daysAhead) {
        open("/calendar");
        String label = (String) ((JavascriptExecutor) driver).executeScript(
                "const d = new Date(); d.setDate(d.getDate() + arguments[0]);"
                        + "return new Intl.DateTimeFormat('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' }).format(d)",
                daysAhead);
        By day = By.xpath("//*[@data-testid='calendar-view']//button[@aria-label='" + label
                + "' or starts-with(@aria-label, '" + label + ",')]");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[data-testid='calendar-view']")));
        if (driver.findElements(day).isEmpty()) {
            driver.findElement(By.cssSelector("button[aria-label='Perioada următoare']")).click();
        }
        wait.until(ExpectedConditions.elementToBeClickable(day)).click();
        wait.until(ExpectedConditions.attributeToBe(day, "aria-pressed", "true"));
        By list = By.xpath("//section[@aria-live='polite'][.//h3]");
        // the day's list once the events are in (it says „Se încarcă…” before)
        wait.until(d -> !d.findElement(list).getText().contains("Se încarcă"));
        return driver.findElement(list).getText();
    }

    /** A value in a date field, set the way its picker sets it: React hears the input event. */
    private void setValue(WebElement input, String value) {
        ((JavascriptExecutor) driver).executeScript(
                "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(arguments[0], arguments[1]);"
                        + "arguments[0].dispatchEvent(new Event('input', { bubbles: true }));",
                input, value);
    }
}
