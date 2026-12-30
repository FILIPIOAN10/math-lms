package ro.mathlms.e2e;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.io.IOException;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The student's „Nu înțeleg…” box, with a make-believe tutor ({@link FakeTutor}) in place of the AI: an answer with the
 * link to its lesson, a question the lessons do not cover sent to the teacher without a name, the box closed during a
 * test, a tutor that is down, and no box without the agreement for AI. Runs only with {@code -De2e.tutor=true}: it needs
 * a backend started with TUTOR_ENABLED=true, TUTOR_STUDENT_ENABLED=true and TUTOR_BASE_URL on the fake's port.
 */
class StudentTutorE2eTest extends E2eBase {

    private static final String PASS = "TestAsistent12!";
    private static final By ANSWERS = By.cssSelector("[data-testid='tutor-answer']");

    @BeforeEach
    void needsMailpitAndTheTutor() {
        assumeMailpit();
        Assumptions.assumeTrue(Boolean.getBoolean("e2e.tutor"),
                "Fără -De2e.tutor=true și un backend cu tutorul pornit (docs/testing/e2e.md)");
    }

    @Test
    void anAnswerLinksToItsLessonAndWhatTheLessonsDoNotCoverReachesTheTeacherWithoutAName() throws IOException {
        String email = freshEmail("asistent");
        String name = "Elev Asistent";
        long classId = newStudent(name, email, PASS);
        signedIn(email, PASS).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String code = "E2E" + (System.nanoTime() % 10_000_000L);
        long chapterId = admin.createEnLesson(code, "Asistent E2E");
        try (FakeTutor tutor = new FakeTutor("factor comun", "Cauți numărul care se află în fiecare termen.", code, 21)) {
            login(email, PASS);
            openBox();
            assertThat(byTestId("tutor-ai-notice").getText()).contains("Asistent AI", "Poate greși");
            waitForText("Îți mai rămân 20 de întrebări azi.");

            ask("Cum scot factor comun?");
            WebElement first = answer(1);
            assertThat(first.getText()).contains("Răspuns AI", "Cauți numărul care se află în fiecare termen.",
                    "Deschide lecția " + code + ", pagina 21", "Exersează capitolul");
            waitForText("Îți mai rămân 19 întrebări azi.");

            String unknown = "Ce este un logaritm " + System.nanoTime() + "?";
            ask(unknown);
            assertThat(answer(2).getText()).contains("Nu am asta în manual.", "Am trimis întrebarea profesorului tău");

            // The follow-up went with what was said before it, and nothing says who asked
            assertThat(tutor.asked()).hasSize(2);
            assertThat(tutor.asked().get(1).get("history").valueStream().map(turn -> turn.get("role").asString()))
                    .containsExactly("user", "bot");
            assertThat(tutor.asked().toString()).doesNotContain(email).doesNotContain(name);

            answer(1).findElement(By.partialLinkText("Deschide lecția")).click();
            wait.until(ExpectedConditions.urlContains("/capitole/" + chapterId));
            wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='tutor-ai-notice']")));
            waitForText("Asistent E2E");
            logout();

            login(ADMIN, PASSWORD);
            open("/admin/classes/" + classId + "/mastery");
            WebElement list = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("ul[aria-label='Întrebări puse asistentului AI']")));
            assertThat(list.getText()).contains(unknown).doesNotContain("factor comun").doesNotContain(name);
        } finally {
            admin.deleteEnLesson(chapterId);
        }
    }

    @Test
    void theBoxIsClosedWhileATestIsOpenAndOpensAfterItIsHandedIn() throws IOException {
        String email = freshEmail("asistenttest");
        long classId = newStudent("Elev Asistent Test", email, PASS);
        ApiSeeder student = signedIn(email, PASS);
        student.finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String title = "E2E asistent " + System.nanoTime();
        long quizId = admin.createDraftQuiz(title, classId, false);
        admin.addChoice(quizId, 0, "Cât face 2 + 2?", "4", "5", null);
        admin.publish(quizId);
        long attemptId = student.startAttempt(quizId);

        try (FakeTutor tutor = new FakeTutor("2 + 2", "Nu trebuie să ajungă aici.", "X", 1)) {
            login(email, PASS);
            openBox();
            waitForText("Asistentul e oprit cât timp ai un test deschis: „" + title + "”.");
            assertThat(driver.findElements(By.xpath("//button[normalize-space()='Întreabă']"))).isEmpty();
            // Not only hidden: the server refuses it too, and the tutor hears nothing
            assertThat(student.raw("POST", "/api/quiz/tutor/explain", "application/json",
                    "{\"question\":\"Cât face 2 + 2?\",\"history\":[]}".getBytes(StandardCharsets.UTF_8)).statusCode()).isEqualTo(409);
            assertThat(tutor.asked()).isEmpty();
        }

        student.submit(attemptId);
        driver.switchTo().activeElement().sendKeys(Keys.ESCAPE);
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='tutor-ai-notice']")));
        openBox();
        field("Ce nu înțelegi?");
    }

    @Test
    void whileTheTutorIsDownTheQuestionStaysInTheBoxAndIsNotCounted() {
        String email = freshEmail("asistentoprit");
        newStudent("Elev Asistent Oprit", email, PASS);
        signedIn(email, PASS).finishTour();

        login(email, PASS); // no FakeTutor: nobody answers on its port
        openBox();
        ask("Cum scot factor comun?");

        waitForText("Tutorul nu răspunde acum. Încearcă din nou peste câteva minute.");
        assertThat(field("Ce nu înțelegi?").getAttribute("value")).isEqualTo("Cum scot factor comun?");
        waitForText("Îți mai rămân 20 de întrebări azi.");
        assertThat(driver.findElements(ANSWERS)).isEmpty();
    }

    @Test
    void withoutTheAgreementForAiThereIsNoBox() {
        String email = freshEmail("asistentfaraacord");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + System.nanoTime());
        signUpToClass(classId, "Elev Fara Acord", email, PASS);
        signedIn(ADMIN, PASSWORD).agreeOnPaper(email, false); // the account yes, the AI no
        ApiSeeder student = signedIn(email, PASS);
        student.finishTour();

        assertThat(student.send("GET", "/api/quiz/tutor", null).get("enabled").asBoolean()).isFalse();
        login(email, PASS);
        byTestId("welcome");
        open("/quizzes");
        waitForText("Testele mele");
        assertThat(driver.findElements(By.cssSelector("[data-testid='tutor-open']"))).isEmpty();
    }

    private void openBox() {
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='tutor-open']"))).click();
        byTestId("tutor-ai-notice");
    }

    private void ask(String question) {
        field("Ce nu înțelegi?").sendKeys(question);
        clickText("Întreabă");
    }

    /** The {@code n}-th answer in the box, once it is there. */
    private WebElement answer(int n) {
        wait.until(ExpectedConditions.numberOfElementsToBeMoreThan(ANSWERS, n - 1));
        return driver.findElements(ANSWERS).get(n - 1);
    }
}
