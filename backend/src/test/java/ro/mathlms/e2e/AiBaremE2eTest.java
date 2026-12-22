package ro.mathlms.e2e;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;
import org.openqa.selenium.support.ui.WebDriverWait;
import tools.jackson.databind.JsonNode;

import java.io.IOException;
import java.time.Duration;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The barem read from photos, in both its places: „Barem din poze (AI)” for a whole test (the right letter of a grilă,
 * the barem of each requirement; the teacher corrects one, leaves one out, and nothing changes before „Aplică”), and
 * „Barem din poză (AI)” for one problem of an import still in review. Against the fake reader (always b), and two steps
 * that add up to the points); a real one costs money, so it runs only with -De2e.aiGrading=true, on a backend with
 * AI_GRADING_ENABLED=true AI_GRADING_PROVIDER=fake (docs/testing/e2e.md). A new teacher (Mailpit) with an
 * "E2E invitatie …" class and "E2E editor …" tests, removed by deploy/dev-cleanup-e2e.sql.
 */
class AiBaremE2eTest extends E2eBase {

    private static final String TEACHER_PASSWORD = "TestBarem1!";
    private static final String FIRST_STEP = "Scrierea relației corecte ... 1p\n";

    @BeforeEach
    void needsTheFakeReader() {
        assumeMailpit();
        Assumptions.assumeTrue(Boolean.getBoolean("e2e.aiGrading"),
                "AI barem test: start the backend with AI_GRADING_ENABLED=true AI_GRADING_PROVIDER=fake, then -De2e.aiGrading=true");
    }

    @Test
    void aTestsBaremIsReadCorrectedAndAppliedOnlyWhereTheTeacherKeepsIt() throws IOException {
        long stamp = System.nanoTime();
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        String teacher = newTeacher(classId, "Profesor Barem " + stamp, TEACHER_PASSWORD);
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = author.createQuiz("E2E editor " + stamp, classId, null, false, null);
        author.addChoiceWithoutAnswer(quizId, 0, "Cât este $1 + 1$?");
        author.addItem(quizId, Map.of("type", "OPEN", "position", 1, "statement", "Un dreptunghi are laturile 3 și 4.",
                "points", 5, "parts", List.of(
                        Map.of("statement", "Calculează aria.", "points", 2),
                        Map.of("statement", "Calculează diagonala.", "points", 3))));
        author.addOpen(quizId, 2, "Rezolvă ecuația $2x + 1 = 7$.", 5); // has a barem already
        JsonNode before = author.quiz(quizId).get("items");

        login(teacher, TEACHER_PASSWORD);
        open("/admin/quizzes/" + quizId);
        clickText("Barem din poze (AI)");
        field("Pozele cu baremul").sendKeys(samplePng().toString());
        clickText("Citește baremul");
        // Read in the background (the worker's first run is 20 s after the backend starts)
        List<WebElement> rows = new WebDriverWait(driver, Duration.ofSeconds(60)).until(
                ExpectedConditions.numberOfElementsToBe(By.cssSelector("[data-testid='barem-row']"), 3));

        // The grilă that had no answer gets b); requirement b) is corrected; the last question keeps the barem it has
        assertThat(rows.get(0).getText()).contains("nicio variantă bifată");
        assertThat(new Select(rows.get(0).findElement(By.tagName("select"))).getFirstSelectedOption().getText())
                .isEqualTo("b) doi");
        List<WebElement> requirements = rows.get(1).findElements(By.tagName("textarea"));
        assertThat(requirements).hasSize(2);
        assertThat(requirements.get(0).getAttribute("value")).isEqualTo(FIRST_STEP + "Finalizare: rezultatul corect ... 1p");
        String corrected = "Teorema lui Pitagora: d = 5 ... 3p";
        requirements.get(1).sendKeys(Keys.chord(Keys.CONTROL, "a"), corrected);
        click(rows.get(2).findElement(By.cssSelector("input[type='checkbox']")));

        // Read, not saved: the test is still as it was
        assertThat(author.quiz(quizId).get("items")).isEqualTo(before);

        clickText("Aplică baremul (2)");
        wait.until(ExpectedConditions.numberOfElementsToBe(By.cssSelector("[data-testid='barem-row']"), 0));
        List<JsonNode> items = author.quiz(quizId).get("items").valueStream().toList();
        assertThat(correctOptions(items.get(0))).containsExactly("doi");
        assertThat(items.get(1).get("parts").valueStream().map(p -> p.get("solution").asString()))
                .containsExactly(FIRST_STEP + "Finalizare: rezultatul corect ... 1p", corrected);
        assertThat(items.get(2)).isEqualTo(before.get(2));
    }

    /** Needs the import's fake reader too, so -De2e.aiImport=true as well. */
    @Test
    void theBaremOfOneProblemIsReadDuringAnImportAndSavedWithTheTest() throws IOException {
        Assumptions.assumeTrue(Boolean.getBoolean("e2e.aiImport"), "needs AI_IMPORT_ENABLED=true AI_PROVIDER=fake too");
        long stamp = System.nanoTime();
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        String teacher = newTeacher(classId, "Profesor Barem " + stamp, TEACHER_PASSWORD);
        login(teacher, TEACHER_PASSWORD);

        open("/admin/quizzes/ai-import");
        wait.until(ExpectedConditions.presenceOfElementLocated(By.cssSelector("[data-testid='ai-gallery']")))
                .sendKeys(samplePng().toString());
        click(wait.until(ExpectedConditions.presenceOfElementLocated(
                By.xpath("//label[contains(., 'fără lucrări ale elevilor')]//input"))));
        clickText("Citește 1 pagină");
        new WebDriverWait(driver, Duration.ofSeconds(60)).until(
                ExpectedConditions.textToBePresentInElementLocated(By.tagName("body"), "Am găsit 2 exerciții."));

        click(driver.findElement(By.cssSelector("button[aria-label='Varianta b) e corectă']")));
        WebElement problem = driver.findElements(By.cssSelector("[data-testid='ai-draft']")).stream()
                .filter(c -> !c.getText().contains("Grilă")).findFirst().orElseThrow();
        click(problem.findElement(By.xpath(".//button[normalize-space()='Editează']")));
        clickText("Barem din poză (AI)");
        wait.until(ExpectedConditions.presenceOfElementLocated(By.cssSelector("input[aria-label='Poza cu baremul']")))
                .sendKeys(samplePng().toString());
        clickText("Citește baremul (AI)");
        String barem = FIRST_STEP + "Finalizare: rezultatul corect ... 9p";
        WebElement solution = problem.findElement(By.cssSelector("textarea[id$='-solution']"));
        new WebDriverWait(driver, Duration.ofSeconds(60)).until(d -> barem.equals(solution.getAttribute("value")));
        waitForText("Am pus baremul la cerințe. Verifică-l înainte să creezi testul.");
        click(problem.findElement(By.xpath(".//button[normalize-space()='Gata']")));

        field("Titlul testului").sendKeys(Keys.chord(Keys.CONTROL, "a"), "E2E editor " + stamp);
        new Select(field("Clasa")).selectByVisibleText(className);
        clickText("Creează testul (2 întrebări)");
        wait.until(ExpectedConditions.urlMatches("/admin/quizzes/\\d+$"));
        String url = driver.getCurrentUrl();
        JsonNode items = signedIn(teacher, TEACHER_PASSWORD)
                .quiz(Long.parseLong(url.substring(url.lastIndexOf('/') + 1))).get("items");
        assertThat(correctOptions(items.get(0))).containsExactly("7");
        assertThat(items.get(1).get("solution").asString()).isEqualTo(barem);
    }

    private static List<String> correctOptions(JsonNode item) {
        return item.get("options").valueStream().filter(o -> o.get("correct").asBoolean())
                .map(o -> o.get("text").asString()).toList();
    }

    /** Centred first, so nothing fixed to an edge of the window covers it. */
    private void click(WebElement element) {
        ((JavascriptExecutor) driver).executeScript("arguments[0].scrollIntoView({block: 'center'})", element);
        element.click();
    }
}
