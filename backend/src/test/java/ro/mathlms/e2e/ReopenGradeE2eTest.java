package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * A grade given by mistake: the teacher opens the graded paper again („Redeschide lucrarea”), the student no longer sees
 * a grade nor the points given, the teacher changes the points and finalizes, and the student sees the new grade.
 */
class ReopenGradeE2eTest extends E2eBase {

    @Test
    void aReopenedPaperHidesTheGradeUntilTheTeacherGivesTheNewOne() {
        String quizTitle = "E2E redeschide " + System.currentTimeMillis();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createDraftQuiz(quizTitle, null, false);
        admin.addChoice(quizId, 0, "Cât face 2 + 2?", "4", "5", null); // 5 p, right
        long openItem = admin.addOpen(quizId, 1, "Arată că suma a două numere pare e pară.", 10);
        admin.publish(quizId);
        long attemptId = signedIn(STUDENT, PASSWORD).takeAndSubmit(quizId, "4");
        admin.gradeAndFinalize(attemptId, openItem, 4);
        String resultPath = "/quizzes/attempts/" + attemptId + "/result";
        ResultPage result = new ResultPage(driver, wait);

        login(STUDENT, PASSWORD);
        open(resultPath);
        assertThat(result.finalScore()).contains("9 / 15");
        logout();

        login(ADMIN, PASSWORD);
        GradingPage grading = new GradingPage(driver, wait);
        grading.openGradedAttempt(STUDENT_NAME, quizTitle);
        grading.reopenPaper();
        logout();

        // In between: waiting for the teacher again, no grade
        login(STUDENT, PASSWORD);
        open(resultPath);
        result.waitUntilAwaitingGrading(5); // the grilă's points only, not the teacher's 4
        waitForText("În corectare");
        assertThat(bodyText()).doesNotContain("4 / 10 p");
        assertThat(driver.findElements(By.cssSelector("[data-testid='result-score']"))).isEmpty();
        logout();

        // Back among the papers to grade, with the points it had
        login(ADMIN, PASSWORD);
        grading.openAttempt(STUDENT_NAME, quizTitle);
        assertThat(byTestId("grade-points-4").getAttribute("aria-checked")).isEqualTo("true");
        grading.givePoints(9);
        grading.finalizeGrade();
        logout();

        login(STUDENT, PASSWORD);
        open(resultPath);
        assertThat(result.finalScore()).contains("14 / 15");
    }
}
