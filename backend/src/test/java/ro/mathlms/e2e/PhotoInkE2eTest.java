package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.interactions.Actions;
import org.openqa.selenium.support.ui.ExpectedConditions;
import tools.jackson.databind.JsonNode;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;

/** „Scrie pe poză”: the teacher draws on a student's page while grading; the student sees it with the final grade. */
class PhotoInkE2eTest extends E2eBase {

    private static final By INK = By.cssSelector("[data-testid='photo-ink']");
    private static final By INK_STATUS = By.cssSelector("[data-testid='ink-status']");

    @Test
    void theTeachersLinesReachTheStudentWithTheGrade() throws IOException {
        String title = "E2E scris pe poză " + System.currentTimeMillis();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createDraftQuiz(title, null, false);
        long openItem = admin.addOpen(quizId, 0, "Rezolvă ecuația 2x + 3 = 11.", 10);
        admin.publish(quizId);
        ApiSeeder student = signedIn(STUDENT, PASSWORD);
        long attemptId = student.startAttempt(quizId);
        assertThat(student.uploadAnswerPhoto(attemptId, openItem, samplePng(), "image/png").statusCode()).isEqualTo(200);
        student.submit(attemptId);

        login(ADMIN, PASSWORD);
        GradingPage grading = new GradingPage(driver, wait);
        grading.openAttempt(STUDENT_NAME, title);
        press("⟳ 90°"); // a photo taken sideways: the line must still land where the pen was
        press("Scrie pe poză");
        WebElement photo = wait.until(ExpectedConditions.elementToBeClickable(INK));
        new Actions(driver).moveToElement(photo).clickAndHold().moveByOffset(40, 25).moveByOffset(20, -10).release().perform();
        wait.until(ExpectedConditions.textToBe(INK_STATUS, "Salvat ✓"));
        assertThat(lines(admin, attemptId, openItem)).isEqualTo(1);
        assertThat(painted()).as("the line is on the screen").isTrue();

        press("Înapoi");
        wait.until(d -> lines(admin, attemptId, openItem) == 0);
        new Actions(driver).moveToElement(driver.findElement(INK)).clickAndHold().moveByOffset(-40, 25).release().perform();
        wait.until(d -> lines(admin, attemptId, openItem) == 1);
        press("Gata");
        grading.givePoints(8);
        grading.finalizeGrade();
        logout();

        login(STUDENT, PASSWORD);
        open("/quizzes/attempts/" + attemptId + "/result");
        waitForText("Profesorul a scris pe poză.");
        wait.until(ExpectedConditions.visibilityOfElementLocated(INK));
        assertThat(painted()).as("the student sees the line").isTrue();
    }

    private void press(String label) {
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//button[normalize-space()='" + label + "']"))).click();
    }

    private static int lines(ApiSeeder admin, long attemptId, long itemId) {
        for (JsonNode item : admin.send("GET", "/api/admin/quiz/attempts/" + attemptId, null).get("items")) {
            if (item.get("itemId").asLong() == itemId) {
                int count = 0;
                for (JsonNode photo : item.get("photoInk")) {
                    count += photo.size();
                }
                return count;
            }
        }
        throw new AssertionError("no such question on the paper");
    }

    /** Whether the canvas over the photo has red on it. */
    private boolean painted() {
        return (Boolean) ((JavascriptExecutor) driver).executeScript("""
                const c = document.querySelector("[data-testid='photo-ink']");
                const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
                for (let i = 0; i < px.length; i += 4) if (px[i] > 180 && px[i + 1] < 90 && px[i + 3] > 200) return true;
                return false;""");
    }
}
