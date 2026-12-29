package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The student practises alone: „Problema zilei” at the end of the Recapitulare, „Am ghicit” keeping a question in its
 * box, and the second try of „Exersează capitolul”. Every test has its own student and class. Needs Mailpit; the review
 * of an older test needs the test database too.
 */
class DailyReviewE2eTest extends E2eBase {

    private static final String PASS = "TestRecap123!";

    private final long stamp = System.nanoTime();
    private final String email = freshEmail("exrecap");
    private long classId;
    private ApiSeeder admin;
    private ApiSeeder student;

    @BeforeEach
    void aNewStudent() {
        assumeMailpit();
        classId = newStudent("Elev Recap " + stamp, email, PASS);
        student = signedIn(email, PASS);
        student.finishTour();
        admin = signedIn(ADMIN, PASSWORD);
    }

    @Test
    void theProblemOfTheDayIsComparedWithItsBaremAndIsGoneForToday() {
        long chapterId = newChapter();
        long exerciseId = admin.approvedRecapExercise("E2E" + stamp + "-1", "Problema " + stamp + ": aflați $x$.",
                List.of("Mutăm termenii.", "Împărțim la doi.", "Verificăm."), "x = 4", chapterId);
        try {
            student.takeAndSubmit(chapterTest(chapterId), "greșit"); // a chapter they have worked on, and not well

            login(email, PASS);
            open("/review");
            WebElement problem = byTestId("daily-problem");
            assertThat(problem.getText()).contains("Problema " + stamp).doesNotContain("Mutăm termenii.", "x = 4");
            waitForText("Mai ai problema de mai sus.");
            clickText("Arată baremul");
            List<WebElement> steps = wait.until(ExpectedConditions.numberOfElementsToBe(
                    By.cssSelector("[data-testid='daily-problem'] input[type=checkbox]"), 4)); // three steps and the answer
            assertThat(problem.getText()).contains("Mutăm termenii.", "Împărțim la doi.", "Verificăm.", "x = 4");
            steps.get(0).click();
            steps.get(1).click();
            clickText("Gata, am 2 din 4 pași");
            wait.until(ExpectedConditions.textToBePresentInElement(byTestId("daily-problem-result"),
                    "Ai 2 din 4 pași. Problema revine peste o săptămână."));

            open("/review"); // one a day
            waitForText("Gata pe azi!");
            assertThat(driver.findElements(By.cssSelector("[data-testid='daily-problem']"))).isEmpty();
        } finally {
            admin.deleteRecapExercise(exerciseId);
        }
    }

    @Test
    void aGuessedRightAnswerStaysInItsBoxAndASureOneMovesUp() {
        TestDatabase.assumeGiven();
        long quizId = admin.createQuiz("E2E exersez " + stamp, classId, null, false, 1);
        admin.addChoice(quizId, 0, "Cât face 2 + 2?", "4", "5", null);
        admin.addChoice(quizId, 1, "Cât face 3 · 3?", "9", "6", null);
        admin.publish(quizId);
        // Both right four days ago: box 2, so both have come back after its three days
        TestDatabase.handedInDaysAgo(student.takeAndSubmit(quizId, "4", "9"), 4);

        login(email, PASS);
        open("/review");
        for (int i = 0; i < 2; i++) {
            WebElement card = byTestId("review-card");
            boolean guess = card.getText().contains("2 + 2");
            card.findElement(By.xpath(".//label[.//*[normalize-space()='" + (guess ? "4" : "9") + "']]//input")).click();
            card.findElement(By.xpath(".//button[normalize-space()='" + (guess ? "Am ghicit" : "Știu sigur") + "']")).click();
            card.findElement(By.xpath(".//button[normalize-space()='Verifică']")).click();
            wait.until(ExpectedConditions.textToBePresentInElement(card, "Corect!"));
            assertThat(card.getText()).contains("Revine pe " + dayAfter(guess ? 3 : 7));
            if (guess) {
                assertThat(card.getText()).contains("întrebarea rămâne în aceeași cutie și mai vine o dată");
            } else {
                assertThat(card.getText()).doesNotContain("Ai zis că ai ghicit");
            }
            card.findElement(By.xpath(".//button[normalize-space()='Următoarea' or normalize-space()='Termină']")).click();
            wait.until(ExpectedConditions.stalenessOf(card));
        }
        waitForText("Gata pe azi!");
    }

    @Test
    void aWrongAnswerInTheChapterGetsASecondTryBeforeTheRightOneIsShown() {
        long chapterId = newChapter();
        student.takeAndSubmit(chapterTest(chapterId), "greșit");

        login(email, PASS);
        open("/capitole/" + chapterId);
        byTestId("chapter-practice").click();
        WebElement card = byTestId("practice-card");
        pick(card, "greșit");
        card.findElement(By.xpath(".//button[normalize-space()='Verifică']")).click();
        assertThat(byTestId("practice-retry").getText()).contains("Nu e corect. Mai încearcă o dată");
        assertThat(card.getText()).doesNotContain("Rezolvarea ascunsă");
        assertThat(card.findElements(By.cssSelector("[data-testid='practice-feedback']"))).isEmpty();
        assertThat(option(card, "greșit").isEnabled()).as("the wrong one cannot be picked again").isFalse();

        pick(card, "corect");
        card.findElement(By.xpath(".//button[normalize-space()='Verifică din nou']")).click();
        assertThat(byTestId("practice-feedback").getText()).contains("Corect, din a doua încercare!");
        assertThat(card.getText()).contains("Rezolvarea ascunsă");
        clickText("Vezi cum ai mers");
        waitForText("Ai răspuns corect la 0 din 1."); // only the first try counts
    }

    // --- data ---

    private long newChapter() {
        return admin.createEnLesson("E2E" + (stamp % 10_000_000L), "Recapitulare E2E");
    }

    /** A published test, one attempt, with one grilă on the chapter: „corect”, „greșit” or „altul”. */
    private long chapterTest(long chapterId) {
        long quizId = admin.createQuiz("E2E exersez " + stamp, classId, null, false, 1);
        admin.addItem(quizId, Map.of("type", "SINGLE_CHOICE", "position", 0, "statement", "O grilă din capitol", "points", 5,
                "enChapterId", chapterId, "solution", "Rezolvarea ascunsă", "options", List.of(
                        Map.of("position", 0, "text", "corect", "correct", true),
                        Map.of("position", 1, "text", "greșit", "correct", false),
                        Map.of("position", 2, "text", "altul", "correct", false))));
        admin.publish(quizId);
        return quizId;
    }

    // --- the pages ---

    private static WebElement option(WebElement card, String text) {
        return card.findElement(By.xpath(".//label[.//*[normalize-space()='" + text + "']]//input"));
    }

    private static void pick(WebElement card, String text) {
        option(card, text).click();
    }

    /** The day {@code days} from the school's today (Bucharest, wherever this runs) as the review writes it: "2 ian.". */
    private String dayAfter(int days) {
        LocalDate day = LocalDate.now(ZoneId.of("Europe/Bucharest")).plusDays(days);
        return (String) ((JavascriptExecutor) driver).executeScript("return new Date(arguments[0], arguments[1], arguments[2])"
                        + ".toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' })",
                day.getYear(), day.getMonthValue() - 1, day.getDayOfMonth());
    }
}
