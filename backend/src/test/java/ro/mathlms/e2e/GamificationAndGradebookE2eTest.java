package ro.mathlms.e2e;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 9 of the automated-tests plan: the weekly leaderboard the teacher switches on for a class (each student sees
 * their own place, the colleagues without names), the „Test perfect” badge on Acasă and in „Progresul meu”, and
 * „Descarcă notele” as PDF and Excel. Every account is new (Mailpit); the classes are "E2E invitatie …" and the tests
 * "E2E urmarire …", which deploy/dev-cleanup-e2e.sql removes.
 */
class GamificationAndGradebookE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestPremii1!";
    private static final String TEACHER_PASSWORD = "TestPremii2!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    /** Two 5-point grilă questions: 1 + 2 (3 right, 4 wrong) and 5 · 2 (10 right, 12 wrong). */
    private static long twoQuestionQuiz(ApiSeeder author, String title, long classId) {
        long quizId = author.createQuiz(title, classId, null, false, null);
        author.addChoice(quizId, 0, "Cât face 1 + 2?", "3", "4", null);
        author.addChoice(quizId, 1, "Cât face 5 · 2?", "10", "12", null);
        author.publish(quizId);
        return quizId;
    }

    private static String quizTitle() {
        return "E2E urmarire " + System.nanoTime();
    }

    @Test
    void theTeachersLeaderboardShowsEachStudentTheirPlaceAndAPerfectTestEarnsABadge() {
        long stamp = System.nanoTime();
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        String first = "Ana Premiu " + stamp;
        String second = "Radu Locul " + stamp;
        String firstEmail = freshEmail("premiu1");
        String secondEmail = freshEmail("premiu2");
        newClassmate(classId, first, firstEmail, STUDENT_PASSWORD);
        newClassmate(classId, second, secondEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Premii " + stamp, TEACHER_PASSWORD);
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        String perfect = quizTitle();
        long perfectQuiz = twoQuestionQuiz(author, perfect, classId);
        long otherQuiz = twoQuestionQuiz(author, quizTitle(), classId);
        ApiSeeder ana = signedIn(firstEmail, STUDENT_PASSWORD);
        ana.finishTour();
        ana.takeAndSubmit(perfectQuiz, "3", "10");   // every point: „Test perfect”
        ana.takeAndSubmit(otherQuiz, "3", "12");     // two more questions answered, not perfect
        ApiSeeder radu = signedIn(secondEmail, STUDENT_PASSWORD);
        radu.finishTour();
        radu.takeAndSubmit(perfectQuiz, "4", "12");  // two questions, none right

        // Off by default: the student's progress page has no leaderboard
        login(firstEmail, STUDENT_PASSWORD);
        // Acasă: the new badge, once
        WebElement fresh = byTestId("new-badges");
        assertThat(fresh.getText()).contains("Insignă nouă: Test perfect");
        openMyBadges();
        WebElement earned = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='badge-grid']/li[@data-earned='true'][contains(normalize-space(.), 'Test perfect')]")));
        assertThat(earned.getText()).contains(perfect);
        assertThat(driver.findElements(By.cssSelector("[data-testid='leaderboard']"))).isEmpty();
        logout();

        // The teacher switches it on from the class page
        login(teacher, TEACHER_PASSWORD);
        open("/admin/content");
        openClass(className);
        WebElement toggle = byTestId("leaderboard-switch");
        assertThat(toggle.isSelected()).isFalse();
        toggle.click();
        wait.until(d -> d.findElement(By.cssSelector("[data-testid='leaderboard-switch']")).isSelected()
                && d.findElement(By.cssSelector("[data-testid='leaderboard-switch']")).isEnabled());
        driver.navigate().refresh();
        wait.until(d -> d.findElement(By.cssSelector("[data-testid='leaderboard-switch']")).isSelected());
        logout();

        // Ana: first, her own row named and marked; Radu only as „Elev 2”
        login(firstEmail, STUDENT_PASSWORD);
        assertThat(driver.findElements(By.cssSelector("[data-testid='new-badges']"))).as("seen once already").isEmpty();
        openMyBadges();
        List<WebElement> anaRows = leaderboardRows();
        assertThat(anaRows).hasSize(2);
        assertThat(anaRows.get(0).getText()).startsWith("1").contains(first, "(tu)", "4 întrebări");
        assertThat(anaRows.get(0).getAttribute("aria-current")).isEqualTo("true");
        assertThat(anaRows.get(1).getText()).startsWith("2").contains("Elev 2").doesNotContain(second);
        logout();

        // Radu: second, and Ana is not named for him either
        login(secondEmail, STUDENT_PASSWORD);
        openMyBadges();
        List<WebElement> raduRows = leaderboardRows();
        assertThat(raduRows.get(0).getText()).contains("Elev 1").doesNotContain(first);
        assertThat(raduRows.get(1).getText()).contains(second, "(tu)");
        assertThat(bodyText()).doesNotContain("Insignă nouă");
    }

    @Test
    void theGradesDownloadAsPdfAndAsExcelWithEveryStudentAndTest() throws IOException {
        long stamp = System.nanoTime();
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        String strong = "Ștefan " + (stamp % 100000);
        String weak = "Radu " + (stamp % 100000);
        String[] emails = {freshEmail("catalog1"), freshEmail("catalog2")};
        newClassmate(classId, strong, emails[0], STUDENT_PASSWORD);
        newClassmate(classId, weak, emails[1], STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Catalog " + stamp, TEACHER_PASSWORD);
        String title = quizTitle();
        long quizId = twoQuestionQuiz(signedIn(teacher, TEACHER_PASSWORD), title, classId);
        signedIn(emails[0], STUDENT_PASSWORD).takeAndSubmit(quizId, "3", "10"); // 10
        signedIn(emails[1], STUDENT_PASSWORD).takeAndSubmit(quizId, "4", "12"); // 1

        login(teacher, TEACHER_PASSWORD);
        open("/admin/content");
        openClass(className);
        byTestId("class-results").click();

        Path pdf = export(className, "pdf");
        byte[] pdfBytes = Files.readAllBytes(pdf);
        assertThat(new String(pdfBytes, 0, 5, StandardCharsets.US_ASCII)).isEqualTo("%PDF-");
        String text;
        try (PDDocument document = Loader.loadPDF(pdfBytes)) {
            text = new PDFTextStripper().getText(document);
        }
        assertThat(text).contains(strong, weak, className);

        Path xlsx = export(className, "xlsx");
        String sheets = zipText(Files.readAllBytes(xlsx));
        assertThat(sheets).contains("xl/worksheets/", strong, weak);
        assertThat(sheets).contains(title.substring(0, 12)); // the test's column (maybe cut to fit)
    }

    // --- helpers ---

    /** Progresul meu, with the folded part that holds the badges and the leaderboard opened. */
    private void openMyBadges() {
        open("/progress");
        byTestId("progress-badges").findElement(By.tagName("summary")).click();
    }

    private List<WebElement> leaderboardRows() {
        return wait.until(ExpectedConditions.numberOfElementsToBeMoreThan(
                By.cssSelector("[data-testid='leaderboard'] ol > li"), 1));
    }

    /** „Descarcă notele” → Toate notele → {@code format}; the saved file. */
    private Path export(String className, String format) {
        clickText("Descarcă notele");
        WebElement dialog = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[role='dialog']")));
        dialog.findElement(By.cssSelector("input[name='gradebook-period'][value='all']")).click();
        dialog.findElement(By.cssSelector("input[name='gradebook-format'][value='" + format + "']")).click();
        dialog.findElement(By.xpath(".//button[normalize-space()='Descarcă']")).click();
        Path file = downloaded("note-" + className + "." + format);
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[role='dialog']")));
        return file;
    }

    /** Every entry's name and text of a zip (an .xlsx), one after the other. */
    private static String zipText(byte[] zip) throws IOException {
        StringBuilder all = new StringBuilder();
        try (ZipInputStream entries = new ZipInputStream(new java.io.ByteArrayInputStream(zip))) {
            ZipEntry entry;
            while ((entry = entries.getNextEntry()) != null) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                entries.transferTo(out);
                all.append(entry.getName()).append('\n').append(out.toString(StandardCharsets.UTF_8)).append('\n');
            }
        }
        return all.toString();
    }
}
