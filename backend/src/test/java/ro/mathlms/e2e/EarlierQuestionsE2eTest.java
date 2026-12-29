package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import tools.jackson.databind.JsonNode;

import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „Adaugă la final … întrebări din capitole mai vechi”, in the dialog that publishes a test as homework: offered from a
 * test the class handed in a month ago (not from one of this week), read first, one of them taken out, and copied at the
 * end of the student's test. Needs Mailpit, and the test database for the month that has passed.
 */
class EarlierQuestionsE2eTest extends E2eBase {

    private static final String PASS = "TestVechi12!";

    @BeforeEach
    void needsMailpitAndTheDatabase() {
        assumeMailpit();
        TestDatabase.assumeGiven();
    }

    @Test
    void aTestOfLastMonthLendsItsQuestionsToTodaysHomework() {
        long stamp = System.nanoTime();
        String email = freshEmail("elevvechi");
        long classId = newStudent("Elev Vechi " + stamp, email, PASS);
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long old = admin.createQuiz("E2E teme " + stamp, classId, null, false, 1);
        admin.addChoice(old, 0, "Vechea întrebare unu", "da", "nu", null);
        admin.addChoice(old, 1, "Vechea întrebare doi", "da", "nu", null);
        admin.addChoice(old, 2, "Vechea întrebare trei", "da", "nu", null);
        admin.publish(old);
        ApiSeeder student = signedIn(email, PASS);
        long attemptId = student.takeAndSubmit(old, "da");
        long quizId = admin.createDraftQuiz("E2E teme " + System.nanoTime(), classId, false);
        admin.addChoice(quizId, 0, "Întrebarea de azi", "unu", "doi", null);

        String offer = "/api/admin/classes/" + classId + "/earlier-questions?quizId=" + quizId;
        assertThat(admin.send("GET", offer, null).get("questions")).as("handed in today: nothing to remember yet").isEmpty();
        TestDatabase.handedInDaysAgo(attemptId, 30);

        login(ADMIN, PASSWORD);
        open("/admin/quizzes/" + quizId);
        clickText("Publică");
        WebElement earlier = byTestId("earlier-questions");
        assertThat(earlier.getText()).contains("Adaugă la final 3 întrebări din capitole mai vechi");
        assertThat(earlier.findElement(By.cssSelector("input[type=checkbox]")).isSelected())
                .as("proposed by itself on a test without a timer").isTrue();
        clickText("Vezi întrebările");
        List<WebElement> rows = wait.until(ExpectedConditions.numberOfElementsToBe(
                By.cssSelector("[data-testid='earlier-questions'] ol > li"), 3));
        assertThat(rows.getFirst().getText()).contains("a știut-o 1 din 1");
        earlier.findElement(By.xpath(".//li[contains(., 'Vechea întrebare doi')]//button[normalize-space()='Scoate']")).click();
        wait.until(ExpectedConditions.textToBePresentInElement(earlier, "Adaugă la final 2 întrebări"));
        clickText("Publică și dă tema");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='status']"),
                "La final are și 2 întrebări din capitole mai vechi."));

        // The student gets today's question, then the two old ones under their own heading
        JsonNode started = student.send("POST", "/api/quiz/quizzes/" + quizId + "/attempts", java.util.Map.of());
        List<String> asked = new ArrayList<>();
        started.get("quiz").get("items").forEach(item -> asked.add(item.get("statement").asString()));
        assertThat(asked).hasSize(3).startsWith("Întrebarea de azi")
                .contains("Vechea întrebare unu", "Vechea întrebare trei");
        logout();
        login(email, PASS);
        open("/quizzes/" + quizId + "/take");
        clickIfThere("quiz-start");
        waitForText("Întrebări din capitole mai vechi, ca să nu le uiți.");
    }

    /** A test already begun may ask to go on with it first. */
    private void clickIfThere(String testId) {
        wait.until(d -> !d.findElements(By.cssSelector("[data-testid='" + testId + "'], [data-testid='quiz-submit']")).isEmpty());
        driver.findElements(By.cssSelector("[data-testid='" + testId + "']")).forEach(WebElement::click);
    }
}
