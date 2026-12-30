package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Font;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.awt.image.ConvolveOp;
import java.awt.image.Kernel;
import java.awt.image.RescaleOp;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The photos a phone really makes of a written page, at a camera's size (JPEG, 2250 x 3000): a clear one goes up without
 * a word, one with the phone moving and one in the dark are pointed out, and the student may take them again or leave
 * them. The pages are drawn here, so how a real camera behaves stays for a person. Needs Mailpit.
 */
class PhotoCheckE2eTest extends E2eBase {

    private static final String PASS = "TestPoze1234!";
    private static final By PROBLEM = By.cssSelector("[data-testid='item-photo-problem']");

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void onlyTheMovedAndTheDarkPhotoArePointedOut() throws IOException {
        long stamp = System.nanoTime();
        String email = freshEmail("elevpoze");
        long classId = newStudent("Elev Poze " + stamp, email, PASS);
        signedIn(email, PASS).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz("E2E elev " + stamp, classId, null, false, 1);
        admin.addOpen(quizId, 0, "Rezolvă ecuația 2x + 3 = 11.", 5);
        admin.publish(quizId);
        BufferedImage page = writtenPage();

        login(email, PASS);
        usePhoneScreen();
        open("/quizzes/" + quizId + "/take");
        TakeQuizPage take = new TakeQuizPage(driver, wait);
        take.start();

        take.uploadPhoto(jpeg(page));
        pages(1);
        assertThat(driver.findElements(PROBLEM)).as("a clear photo").isEmpty();

        take.uploadPhoto(jpeg(moved(page)));
        pages(2);
        assertThat(problem().getText()).contains("Verifică pagina 2.", "Pare neclară (mișcată sau nefocalizată).");

        // Handing in reminds of it, without stopping anybody
        byTestId("quiz-submit").click();
        waitForText("Poza de la întrebarea 1 pare greu de citit.");
        clickText("Mergi la întrebarea 1");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='confirm-yes']")));

        // Taken again, clear this time: the note is gone and there are still two pages
        driver.findElement(By.cssSelector("[data-testid='item-photo-retake']")).sendKeys(jpeg(page).toString());
        wait.until(ExpectedConditions.numberOfElementsToBe(PROBLEM, 0));
        pages(2);

        take.uploadPhoto(jpeg(dark(page)));
        pages(3);
        assertThat(problem().getText()).contains("Verifică pagina 3.", "Pare prea întunecată. Refă poza la lumină.");
        clickText("Las-o așa");
        wait.until(ExpectedConditions.numberOfElementsToBe(PROBLEM, 0));
        pages(3);
        take.submit();
    }

    private WebElement problem() {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(PROBLEM));
    }

    private void pages(int count) {
        wait.until(ExpectedConditions.numberOfElementsToBe(By.cssSelector("[data-testid='item-photo-page']"), count));
    }

    // --- the photos ---

    /** A sheet with squares and a solution in blue ink, on a desk. */
    private static BufferedImage writtenPage() {
        BufferedImage image = new BufferedImage(2250, 3000, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setColor(new Color(120, 90, 60));
        g.fillRect(0, 0, 2250, 3000);
        g.setColor(new Color(235, 235, 228));
        g.fillRect(120, 120, 2010, 2760);
        g.setColor(new Color(200, 210, 225));
        for (int at = 120; at < 2880; at += 75) {
            g.drawLine(120, at, 2130, at);
            g.drawLine(Math.min(at, 2130), 120, Math.min(at, 2130), 2880);
        }
        g.setColor(new Color(25, 35, 110));
        g.setFont(new Font(Font.SERIF, Font.ITALIC, 130));
        String[] lines = {"2x + 3 = 11", "2x = 11 - 3", "2x = 8", "x = 8 : 2", "x = 4", "Verificare: 2 · 4 + 3 = 11"};
        for (int i = 0; i < lines.length; i++) {
            g.drawString(lines[i], 260, 500 + i * 330);
        }
        g.dispose();
        return image;
    }

    /** The phone moved sideways while the picture was taken. */
    private static BufferedImage moved(BufferedImage page) {
        float[] line = new float[61];
        Arrays.fill(line, 1f / line.length);
        return new ConvolveOp(new Kernel(line.length, 1, line), ConvolveOp.EDGE_NO_OP, null).filter(page, null);
    }

    /** The same page with the light off. */
    private static BufferedImage dark(BufferedImage page) {
        return new RescaleOp(0.2f, 0, null).filter(page, null);
    }

    private static Path jpeg(BufferedImage image) throws IOException {
        Path file = Files.createTempFile("e2e-poza", ".jpg");
        file.toFile().deleteOnExit();
        assertThat(ImageIO.write(image, "jpg", file.toFile())).isTrue();
        return file.toAbsolutePath();
    }
}
