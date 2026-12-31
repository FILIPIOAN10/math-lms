package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Phase 5: the admin links Ana to the parent account; Ana hands in a quiz; the parent logs in, opens
 * Acasă → Ana ("Vezi detalii") → the quiz → the result (worded for the parent).
 */
class ParentE2eTest extends E2eBase {

    @Test
    void aParentSeesTheirChildsQuizAndResult() {
        String quizTitle = "E2E parinte " + System.currentTimeMillis();

        ApiSeeder admin = new ApiSeeder(API_URL);
        admin.login(ADMIN, PASSWORD);
        admin.linkParent(STUDENT, PARENT);
        long quizId = admin.createDraftQuiz(quizTitle, null, false);
        admin.addChoice(quizId, 0, "Alege varianta B.", "Varianta B", "Varianta A", null);
        long openItem = admin.addOpen(quizId, 1, "Explică alegerea.", 10);
        admin.publish(quizId);

        ApiSeeder student = new ApiSeeder(API_URL);
        student.login(STUDENT, PASSWORD);
        long attemptId = student.takeAndSubmit(quizId, "Varianta B");

        login(PARENT, PASSWORD);
        // Acasă is the parent's only page: one card per child, "Vezi detalii" opens the child
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@data-testid='child-card'][contains(normalize-space(.), 'Ana Student')]//a[normalize-space()='Vezi detalii']"))).click();

        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@data-testid='child-attempt'][contains(normalize-space(.), '" + quizTitle + "')]//a"))).click();

        // Wait for text only the result page has: the child's page already lists the quiz title, and the result page
        // is lazy-loaded, so it can appear a moment after the click.
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.tagName("body"), "Răspunsul elevului"));
        assertThat(driver.findElement(By.tagName("body")).getText()).contains(quizTitle);

        // „Am văzut” is for the final grade: not there while the teacher still has a question to grade
        assertThat(bodyText()).doesNotContain("Am văzut");
        admin.gradeAndFinalize(attemptId, openItem, 8);
        driver.navigate().refresh();

        // Confirmed here, then the teacher reads it in the test's list of students
        clickText("Am văzut");
        assertThat(byTestId("parent-seen").getText()).startsWith("Ai confirmat că ai văzut");
        logout();
        login(ADMIN, PASSWORD);
        open("/admin/quizzes/" + quizId + "/stats");
        WebElement paper = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='student-focus'][contains(normalize-space(.), 'Ana Student')]")));
        assertThat(paper.getText()).contains("Văzut de părinte");
    }
}
