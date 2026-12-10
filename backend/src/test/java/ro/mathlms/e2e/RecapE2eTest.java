package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * /admin/culegere: the admin loads a culegere zip (two exercises), loading the same zip again adds nothing and keeps
 * the approvals, an approved exercise becomes a draft test („Test din culegere” opens its editor), and the admin
 * deletes both exercises after the confirmation. Seed accounts only; exercise keys "E2E<digits>-<n>", the test
 * "E2E culegere <digits>" (both removed by deploy/dev-cleanup-e2e.sql if the test stops half-way).
 */
class RecapE2eTest extends E2eBase {

    /** The zip tutor/scripts/teme_bundle.py makes, with two exercises: one with two requirements, one plain. */
    private static Path culegere(String prefix) throws IOException {
        String json = """
                {"exercises": [
                  {"key": "%1$s-1", "tema": 3, "number": 1, "statement": "Un preț de 200 lei crește cu 10%%.",
                   "solution": "Calculăm procentul.", "aiStatus": "AGREE", "verified": true, "figureMissing": false,
                   "parts": [
                     {"label": "a", "statement": "Aflați creșterea.", "solution": "10%% din 200 = 20",
                      "answer": "20 lei", "result": "20", "verified": true},
                     {"label": "b", "statement": "Aflați prețul nou.", "solution": "200 + 20 = 220",
                      "answer": "220 lei", "result": "220", "verified": true}]},
                  {"key": "%1$s-2", "tema": 4, "number": 2, "statement": "Aflați $x$ din $2x + 3 = 11$.",
                   "solution": "2x = 8, x = 4", "answer": "x = 4", "result": "4", "verified": true,
                   "aiStatus": "AGREE", "parts": [], "figureMissing": false}
                ]}
                """.formatted(prefix);
        Path file = Files.createTempFile("teme-culegere", ".zip");
        try (OutputStream out = Files.newOutputStream(file); ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry("culegere.json"));
            zip.write(json.getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
        }
        file.toFile().deleteOnExit();
        return file;
    }

    private void load(Path zip) {
        driver.findElement(By.cssSelector("input[aria-label='Arhiva culegerii']")).sendKeys(zip.toAbsolutePath().toString());
    }

    private static By at(String key) {
        return By.cssSelector("[data-testid='recap-" + key + "']");
    }

    private void search(String words) {
        wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("input[aria-label='Caută în enunț sau după cod (ex. T8-19)']"))).sendKeys(words);
    }

    private void everyState() {
        new org.openqa.selenium.support.ui.Select(wait.until(ExpectedConditions.elementToBeClickable(
                By.cssSelector("select[aria-label='Stare']")))).selectByVisibleText("Toate");
    }

    private WebElement card(String key) {
        return byTestId("recap-" + key);
    }

    @Test
    void aLoadedCulegereIsApprovedTurnedIntoATestAndDeleted() throws IOException {
        long stamp = System.nanoTime();
        String prefix = "E2E" + stamp;
        Path zip = culegere(prefix);

        login(ADMIN, PASSWORD);
        open("/admin/culegere");
        waitForText("Culegere");
        load(zip);
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='status']"),
                "Am adăugat 2 exerciții noi."));
        search(prefix);
        assertThat(card(prefix + "-1").getText()).contains("Tema 3, nr. 1", "De verificat", "a)", "Aflați prețul nou.");
        assertThat(card(prefix + "-2").getText()).contains("Tema 4, nr. 2", "De verificat");

        card(prefix + "-1").findElement(By.xpath(".//button[normalize-space()='Aprobă']")).click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(at(prefix + "-1"))); // the list shows what is left to check
        everyState();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(at(prefix + "-1"), "Aprobat"));

        load(zip); // the same zip again: nothing new, the approval stays
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='status']"),
                "Am adăugat 0 exerciții noi."));
        assertThat(driver.findElement(By.cssSelector("[role='status']")).getText()).contains("existau deja");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(at(prefix + "-1"), "Aprobat"));

        // the plain one is still to be checked, so with it ticked no test can be made
        card(prefix + "-2").findElement(By.cssSelector("input[type=checkbox]")).click();
        waitForText("În test intră doar exerciții aprobate, cu desen.");
        clickText("Renunță");

        card(prefix + "-1").findElement(By.cssSelector("input[type=checkbox]")).click();
        clickText("Creează test");
        WebElement title = field("Titlu");
        title.clear();
        title.sendKeys("E2E culegere " + stamp);
        clickText("Creează ciorna");
        wait.until(ExpectedConditions.urlMatches(BASE_URL + "/admin/quizzes/[0-9]+$"));
        waitForText("E2E culegere " + stamp);
        waitForText("Aflați creșterea.");

        open("/admin/culegere");
        search(prefix);
        everyState();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(at(prefix + "-1"), "în 1 test"));
        driver.findElement(By.xpath("//label[normalize-space()='Selectează toate']")).click();
        driver.findElements(By.xpath("//button[normalize-space()='Șterge']")).getLast().click();
        WebElement yes = byTestId("confirm-yes");
        assertThat(driver.findElement(By.cssSelector("[role='dialog']")).getText()).contains(prefix + "-1", prefix + "-2");
        yes.click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='status']"),
                "Am șters 2 exerciții din culegere."));
        assertThat(driver.findElements(By.cssSelector("[data-testid^='recap-" + prefix + "']"))).isEmpty();
    }
}
