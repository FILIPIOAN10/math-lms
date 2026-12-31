package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „Clasă de probă": a teacher with no class makes one from the home page, grades the paper that waits, sees the results
 * of the class, and deletes it: the home page offers it again.
 */
class DemoClassE2eTest extends E2eBase {

    private static final String TITLE = "Test de probă: procente și ecuații";

    @Test
    void aNewTeacherTriesTheAppOnMadeUpStudentsAndDeletesThem() {
        String email = newTeacherAccount("Prof Probă", PASSWORD);
        login(email, PASSWORD);

        clickText("Încearcă cu o clasă de probă");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[data-testid='demo-class-banner']")));
        waitForText("Ana Probă");
        waitForText("Florin Probă");
        assertThat(bodyText()).doesNotContain("Invită elevi");
        String classPath = driver.getCurrentUrl().substring(BASE_URL.length());

        GradingPage grading = new GradingPage(driver, wait);
        grading.openAttempt("Florin Probă", TITLE);
        grading.givePoints(2);
        grading.finalizeGrade();

        open(classPath + "/mastery");
        waitForText("Elena Probă");

        open(classPath);
        byTestId("demo-class-banner").findElement(By.tagName("button")).click();
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@role='dialog']//button[normalize-space()='Șterge clasa de probă']"))).click();
        waitForText("Vrei să vezi întâi cum arată?");
        assertThat(bodyText()).doesNotContain("Florin Probă");
    }
}
