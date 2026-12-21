package ro.mathlms.e2e;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;
import tools.jackson.databind.JsonNode;

import java.io.IOException;
import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 9 of the automated-tests plan: the AI's grade proposal on a photographed answer, against the fake grader (no
 * network, „points − 1” with a made-up reason). The proposal never grades by itself; „Acceptă propunerea AI” takes it,
 * and a teacher who gives other points simply overrules it. Needs a backend with AI_GRADING_ENABLED=true and
 * AI_GRADING_PROVIDER=fake, so it runs only with -De2e.aiGrading=true (docs/testing/e2e.md). Fresh accounts (Mailpit),
 * an "E2E invitatie …" class and "E2E urmarire …" tests, removed by deploy/dev-cleanup-e2e.sql.
 */
class AiGradingE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestAiNota1!";
    private static final String TEACHER_PASSWORD = "TestAiNota2!";

    @BeforeEach
    void needsTheFakeGrader() {
        assumeMailpit();
        Assumptions.assumeTrue(Boolean.getBoolean("e2e.aiGrading"),
                "AI grading test: start the backend with AI_GRADING_ENABLED=true AI_GRADING_PROVIDER=fake, then -De2e.aiGrading=true");
    }

    @Test
    void theTeacherAcceptsOneProposalAndOverrulesAnother() throws IOException {
        long stamp = System.nanoTime();
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        String accepted = "Ana Acceptat " + stamp;
        String overruled = "Radu Respins " + stamp;
        String[] emails = {freshEmail("ai1"), freshEmail("ai2")};
        newClassmate(classId, accepted, emails[0], STUDENT_PASSWORD);
        newClassmate(classId, overruled, emails[1], STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor AI " + stamp, TEACHER_PASSWORD);
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        String title = "E2E urmarire " + stamp;
        long quizId = author.createQuiz(title, classId, null, false, null);
        long itemId = author.addOpen(quizId, 0, "Rezolvă ecuația $2x + 1 = 7$.", 5); // with a barem
        author.publish(quizId);
        for (String email : emails) {
            ApiSeeder student = signedIn(email, STUDENT_PASSWORD);
            long attemptId = student.startAttempt(quizId);
            assertThat(student.uploadAnswerPhoto(attemptId, itemId, samplePng(), "image/png").statusCode()).isLessThan(300);
            student.submit(attemptId);
        }

        login(teacher, TEACHER_PASSWORD);
        GradingPage grading = new GradingPage(driver, wait);

        // Ana's paper: ask (if not queued at hand-in), wait for the proposal, accept it
        grading.openAttempt(accepted, title);
        WebElement proposal = proposal();
        assertThat(proposal.getText()).contains("Propunere AI: 4 / 5 p", "încredere medie", "propunere de probă");
        // Shown, not given: the paper still waits for the teacher
        assertThat(status(emails[0], quizId)).isEqualTo("SUBMITTED");
        clickText("Acceptă propunerea AI");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='grade-status']"), "Salvat"));
        grading.finalizeGrade();

        // Radu's paper: the teacher gives 2 points of their own
        grading.openAttempt(overruled, title);
        assertThat(proposal().getText()).contains("Propunere AI: 4 / 5 p");
        grading.givePoints(2);
        grading.finalizeGrade();

        JsonNode anaPaper = paper(emails[0], quizId);
        JsonNode raduPaper = paper(emails[1], quizId);
        assertThat(anaPaper.get("status").asString()).isEqualTo("GRADED");
        assertThat(anaPaper.get("score").asInt()).isEqualTo(4);
        assertThat(raduPaper.get("status").asString()).isEqualTo("GRADED");
        assertThat(raduPaper.get("score").asInt()).isEqualTo(2);
    }

    /** The proposal panel once the fake grader answered (asking first when the paper was not queued at hand-in). */
    private WebElement proposal() {
        // The paper loads first: either the ask button or an already queued proposal shows, then decide
        WebElement shown = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//button[normalize-space()='Cere propunere AI'] | //*[@data-testid='ai-proposal']")));
        if ("button".equals(shown.getTagName())) {
            shown.click();
        }
        return new WebDriverWait(driver, Duration.ofSeconds(40)).until(ExpectedConditions.visibilityOfElementLocated(
                By.xpath("//*[@data-testid='ai-proposal'][contains(normalize-space(.), 'Propunere AI:')]")));
    }

    private static JsonNode paper(String email, long quizId) {
        return signedIn(email, STUDENT_PASSWORD).myAttempts(quizId).getLast();
    }

    private static String status(String email, long quizId) {
        return paper(email, quizId).get("status").asString();
    }
}
