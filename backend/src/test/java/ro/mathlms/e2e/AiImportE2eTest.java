package ro.mathlms.e2e;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;
import org.openqa.selenium.support.ui.WebDriverWait;
import tools.jackson.databind.JsonNode;

import java.io.IOException;
import java.time.Duration;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „Test din poze”: two photographed pages are read, the teacher checks what was read (marks a right answer, corrects a
 * statement, leaves a question out), the corrections survive a reload, and the kept questions become a draft test with
 * the drawing cut from its page. Against the fake reader, which „finds” the same two questions on every page (a grilă
 * and a problem with a drawing); a real one costs money, so it runs only with -De2e.aiImport=true, on a backend with
 * AI_IMPORT_ENABLED=true AI_PROVIDER=fake (docs/testing/e2e.md). A new teacher (Mailpit) with an "E2E invitatie …"
 * class and an "E2E editor …" test, removed by deploy/dev-cleanup-e2e.sql.
 */
class AiImportE2eTest extends E2eBase {

    private static final String TEACHER_PASSWORD = "TestPoze1!";

    @BeforeEach
    void needsTheFakeReader() {
        assumeMailpit();
        Assumptions.assumeTrue(Boolean.getBoolean("e2e.aiImport"),
                "AI import test: start the backend with AI_IMPORT_ENABLED=true AI_PROVIDER=fake, then -De2e.aiImport=true");
    }

    @Test
    void twoPhotographedPagesAreReadCorrectedAndMadeIntoADraftTest() throws IOException {
        long stamp = System.nanoTime();
        String title = "E2E editor " + stamp;
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        String teacher = newTeacher(classId, "Profesor Poze " + stamp, TEACHER_PASSWORD);
        login(teacher, TEACHER_PASSWORD);

        // Two pages; nothing is sent before the teacher says they hold no student's work
        open("/admin/quizzes/ai-import");
        WebElement gallery = wait.until(ExpectedConditions.presenceOfElementLocated(By.cssSelector("[data-testid='ai-gallery']")));
        gallery.sendKeys(samplePng().toString());
        gallery.sendKeys(samplePng().toString());
        By send = By.xpath("//button[normalize-space()='Citește 2 pagini']");
        assertThat(wait.until(ExpectedConditions.visibilityOfElementLocated(send)).isEnabled()).isFalse();
        driver.findElement(By.xpath("//label[contains(., 'fără lucrări ale elevilor')]//input")).click();
        wait.until(ExpectedConditions.elementToBeClickable(send)).click();

        // Read in the background (the worker's first run is 20 s after the backend starts)
        new WebDriverWait(driver, Duration.ofSeconds(60)).until(
                ExpectedConditions.textToBePresentInElementLocated(By.tagName("body"), "Am găsit 4 exerciții."));

        // Page 1: b) is right (1 + 2 · 3 = 7), and the problem's statement is corrected. Page 2: the grilă is left out
        String corrected = "Triunghiul echilateral are latura de 6 cm. Calculează perimetrul.";
        click(card(1, true).findElement(By.cssSelector("button[aria-label='Varianta b) e corectă']")));
        WebElement problem = card(1, false);
        click(problem.findElement(By.xpath(".//button[normalize-space()='Editează']")));
        WebElement statement = problem.findElement(By.cssSelector("textarea[id$='-statement']"));
        statement.sendKeys(Keys.chord(Keys.CONTROL, "a"), corrected);
        click(problem.findElement(By.xpath(".//button[normalize-space()='Gata']")));
        click(card(2, true).findElement(By.xpath(".//label[contains(., 'Îl includ')]//input")));

        // Reloaded half-way: the corrections are still there
        driver.navigate().refresh();
        byTestId("ai-restored");
        waitForText(corrected);

        WebElement titleInput = field("Titlul testului");
        titleInput.sendKeys(Keys.chord(Keys.CONTROL, "a"), title);
        new Select(field("Clasa")).selectByVisibleText(className);
        click(wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//button[normalize-space()='Creează testul (3 întrebări)']"))));
        wait.until(ExpectedConditions.urlMatches("/admin/quizzes/\\d+$"));
        waitForText(title);
        waitForText(corrected);

        // What was saved: the three kept questions, the answer the teacher marked, both drawings, still a draft
        String url = driver.getCurrentUrl();
        JsonNode quiz = signedIn(teacher, TEACHER_PASSWORD).quiz(Long.parseLong(url.substring(url.lastIndexOf('/') + 1)));
        assertThat(quiz.get("title").asString()).isEqualTo(title);
        assertThat(quiz.get("status").asString()).isEqualTo("DRAFT");
        List<JsonNode> items = quiz.get("items").valueStream().toList();
        assertThat(items).extracting(i -> i.get("type").asString()).containsExactly("SINGLE_CHOICE", "OPEN", "OPEN");
        assertThat(items.get(0).get("options").valueStream().filter(o -> o.get("correct").asBoolean())
                .map(o -> o.get("text").asString())).containsExactly("7");
        assertThat(items.get(1).get("statement").asString()).isEqualTo(corrected);
        assertThat(items.subList(1, 3)).allMatch(i -> !i.get("image").isNull(), "has its drawing");

        // The reading now leads to the test it became
        open("/admin/quizzes/ai-import");
        clickText("Testul creat");
        wait.until(ExpectedConditions.urlToBe(url));
    }

    /** The card of a page's grilă, or of its problem. */
    private WebElement card(int page, boolean choice) {
        return wait.until(d -> d.findElements(By.cssSelector("[data-testid='ai-draft']")).stream()
                .filter(c -> c.getText().contains("pagina " + page))
                .filter(c -> c.getText().contains("Grilă") == choice)
                .findFirst().orElse(null));
    }

    /** Centred first, so nothing fixed to an edge of the window covers it. */
    private void click(WebElement element) {
        ((org.openqa.selenium.JavascriptExecutor) driver).executeScript("arguments[0].scrollIntoView({block: 'center'})", element);
        element.click();
    }
}
