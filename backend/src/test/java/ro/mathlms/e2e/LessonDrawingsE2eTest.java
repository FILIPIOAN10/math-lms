package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „Desene de aprobat” (Capitole EN): each drawing of a lesson beside its page of the book, „E bun” or „Nu”. A student
 * sees the approved one; in place of the other the lesson says the figure is in the book. The drawings come from an
 * import script, so they are written into the test database. Needs Mailpit too.
 */
class LessonDrawingsE2eTest extends E2eBase {

    private static final String PASS = "TestDesene12!";

    @BeforeEach
    void needsMailpitAndTheDatabase() {
        assumeMailpit();
        TestDatabase.assumeGiven();
    }

    @Test
    void theStudentSeesOnlyTheDrawingTheTeacherApproved() throws IOException {
        String email = freshEmail("elevdesen");
        newStudent("Elev Desen", email, PASS);
        ApiSeeder student = signedIn(email, PASS);
        student.finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String code = "E2E" + (System.nanoTime() % 10_000_000L);
        long chapterId = admin.createEnLesson(code, "Desene E2E");
        Path png = samplePng();
        long photoId = admin.addChapterPhoto(chapterId, png);
        try {
            long good = TestDatabase.addDrawing(photoId, 1, "Triunghiul ABC", Files.readAllBytes(png));
            long bad = TestDatabase.addDrawing(photoId, 2, "Cercul strâmb", Files.readAllBytes(png));
            TestDatabase.writePage(photoId, "Fie figura:\n\n![Triunghiul ABC](desen:" + good + ")\n\nși apoi:\n\n"
                    + "![Cercul strâmb](desen:" + bad + ")\n");
            admin.send("PUT", "/api/admin/en-chapters/" + chapterId + "/lesson", java.util.Map.of("published", true));
            assertThat(drawing(student, chapterId, good)).as("nobody approved it yet").isEqualTo(404);

            login(ADMIN, PASSWORD);
            open("/admin/en-chapters/desene?capitol=" + chapterId);
            decide("Desenul 1 din 2", "Triunghiul ABC", "E bun", "Aprobat: Triunghiul ABC");
            decide("Desenul 2 din 2", "Cercul strâmb", "Nu", "Respins: Cercul strâmb");
            waitForText("1 desen aprobat, 1 desen respins.");
            logout();

            assertThat(drawing(student, chapterId, good)).isEqualTo(200);
            assertThat(drawing(student, chapterId, bad)).isEqualTo(404);
            login(email, PASS);
            open("/capitole/" + chapterId);
            wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                    "//button[starts-with(normalize-space(), 'Citește lecția completă')]"))).click();
            WebElement page = byTestId("lesson-page-" + photoId);
            WebElement figure = wait.until(d -> page.findElement(By.cssSelector("img[alt='Triunghiul ABC']")));
            wait.until(d -> (Boolean) ((org.openqa.selenium.JavascriptExecutor) d).executeScript(
                    "return arguments[0].complete && arguments[0].naturalWidth > 0", figure));
            assertThat(page.findElements(By.cssSelector("img[alt='Cercul strâmb']"))).isEmpty();
            assertThat(page.getText()).contains("(Cercul strâmb: o vezi pe pagina din carte.)");
        } finally {
            admin.send("DELETE", "/api/admin/en-chapters/" + chapterId + "/photos/" + photoId, null);
            admin.deleteEnLesson(chapterId);
        }
    }

    /** One drawing: its page of the book beside it, then the answer, which counts only once both were looked at. */
    private void decide(String place, String description, String answer, String said) {
        waitForText(place);
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("img[alt='" + description + "']")));
        byTestId("book-page");
        By button = By.xpath("//button[starts-with(normalize-space(), '" + answer + "') and not(@aria-disabled)]"
                + "[@aria-keyshortcuts]");
        wait.until(ExpectedConditions.elementToBeClickable(button)).click();
        // the last answer takes the drawing off the screen, and what was said about it with it
        wait.until(d -> bodyText().contains(said) || bodyText().contains("desen aprobat, "));
    }

    private static int drawing(ApiSeeder as, long chapterId, long drawingId) {
        return as.raw("GET", "/api/en-chapters/" + chapterId + "/drawings/" + drawingId, "application/json", new byte[0])
                .statusCode();
    }
}
