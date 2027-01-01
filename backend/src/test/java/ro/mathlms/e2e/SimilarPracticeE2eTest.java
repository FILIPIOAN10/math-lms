package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Disabled;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.util.StringJoiner;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „Dă-mi una asemănătoare” under a question got wrong: a grilă answered on the spot, then a worked example with the
 * link to its lesson - and never a question of a test the student has not written yet, however close it is. No AI: the
 * nearest ones come from vectors the tutor computes at night, written here into the test database. Needs Mailpit too.
 */
@Disabled("The button is off the page for now: see frontend/src/lib/inWork.ts")
class SimilarPracticeE2eTest extends E2eBase {

    private static final String PASS = "TestAsemanator12!";
    private static final int SIZE = 1536;
    /** A direction of its own, so rows left by other tests are far from this one's. */
    private final int axis = (int) (System.nanoTime() / 100 % (SIZE / 5)) * 5;

    @BeforeEach
    void needsMailpitAndTheDatabase() {
        assumeMailpit();
        TestDatabase.assumeGiven();
    }

    @Test
    void afterAMistakeTheStudentPractisesTheNearestQuestionThenAnExampleOfTheLesson() {
        long stamp = System.nanoTime();
        String email = freshEmail("asemanator");
        long classId = newStudent("Elev Asemanator", email, PASS);
        ApiSeeder student = signedIn(email, PASS);
        student.finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);

        long takenQuiz = admin.createQuiz("E2E asemanator dat " + stamp, classId, null, false, 1);
        long wrong = admin.addChoice(takenQuiz, 0, "Cât face 3 · 3?", "9", "6", null);
        admin.publish(takenQuiz);
        long practiceQuiz = admin.createQuiz("E2E asemanator exersare " + stamp, classId, null, true, null);
        long near = admin.addChoice(practiceQuiz, 0, "Cât face 4 · 4?", "16", "8", null);
        admin.publish(practiceQuiz);
        long comingQuiz = admin.createQuiz("E2E asemanator urmeaza " + stamp, classId, null, false, 1);
        long secret = admin.addChoice(comingQuiz, 0, "Cât face 5 · 5?", "25", "10", null);
        admin.publish(comingQuiz);
        String code = "E2E" + (stamp % 10_000_000L);
        long chapterId = admin.createEnLesson(code, "Asemanator E2E");
        try {
            long example = admin.send("GET", "/api/en-chapters/" + chapterId, null).get("examples").get(0).get("id").asLong();
            TestDatabase.indexQuestion(wrong, vector(0, 0));
            TestDatabase.indexQuestion(secret, vector(1, 0.3)); // the nearest of all
            TestDatabase.indexQuestion(near, vector(2, 0.4));
            TestDatabase.indexExample(example, vector(3, 0.5));
            long attemptId = student.takeAndSubmit(takenQuiz, "6");

            login(email, PASS);
            open("/quizzes/attempts/" + attemptId + "/result");
            clickText("Dă-mi una asemănătoare");

            WebElement card = byTestId("similar-card");
            assertThat(card.getText()).contains("Întrebarea 1 din 2", "Cât face 4 · 4?");
            card.findElement(By.xpath(".//label[contains(normalize-space(.), '16')]")).click();
            clickText("Verifică");
            assertThat(byTestId("similar-feedback").getText()).contains("Corect!");
            clickText("Următoarea");

            WebElement worked = byTestId("similar-example");
            assertThat(worked.getText()).contains("Exemplul 2 din 2", "Calculează").doesNotContain("Numitorul comun");
            worked.findElement(By.tagName("input")).sendKeys("3/4");
            clickText("Verifică cu rezolvarea");
            wait.until(ExpectedConditions.textToBePresentInElement(worked, "Numitorul comun e 4"));
            assertThat(byTestId("similar-own-answer").getText()).contains("3/4");
            assertThat(worked.findElement(By.partialLinkText("Deschide lecția " + code)).getAttribute("href"))
                    .contains("/capitole/" + chapterId);
            clickText("Gata");
            assertThat(byTestId("similar-done").getText()).isEqualTo("Gata, ai trecut prin toate cele 2.");
            assertThat(bodyText()).doesNotContain("Cât face 5 · 5?");
        } finally {
            admin.deleteEnLesson(chapterId);
        }
    }

    /** 1 on this test's axis and {@code tilt} on its axis number {@code k}: the more tilt, the farther from vector(0, 0). */
    private String vector(int k, double tilt) {
        StringJoiner numbers = new StringJoiner(",", "[", "]");
        for (int i = 0; i < SIZE; i++) {
            numbers.add(i == axis ? "1" : k > 0 && i == axis + k ? String.valueOf(tilt) : "0");
        }
        return numbers.toString();
    }
}
