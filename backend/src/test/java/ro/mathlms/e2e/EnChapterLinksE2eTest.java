package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * /admin/en-chapters/legaturi („Legături automate”): the admin points Subiectul I.6 and problem III.5 b) at a new EN
 * chapter; the button counts the changes, „Anulează modificările” drops them, „Salvează” keeps them after a reload.
 * The links apply to every test, so the test puts the original list back at the end, whatever happens. Seed admin only;
 * the chapter code is "E2E<up to 7 digits>" (removed at the end, or by deploy/dev-cleanup-e2e.sql).
 */
class EnChapterLinksE2eTest extends E2eBase {

    private Select slot(String label) {
        return new Select(wait.until(ExpectedConditions.elementToBeClickable(
                By.cssSelector("select[aria-label='" + label + "']"))));
    }

    private WebElement saveButton() {
        return driver.findElement(By.xpath("//button[starts-with(normalize-space(), 'Salvează')]"));
    }

    @Test
    void aChangedLinkIsCountedCanBeUndoneAndIsKeptOnceSaved() {
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        JsonNode original = admin.enChapterSlots();
        String code = "E2E" + (System.nanoTime() % 10_000_000L); // a code is at most 10 characters
        long chapterId = admin.createEnLesson(code, "Legatura E2E");
        String option = code + " Legatura E2E";
        try {
            login(ADMIN, PASSWORD);
            open("/admin/en-chapters/legaturi");
            slot("Capitolul pentru III.6"); // the paper is drawn (section titles are shown in capitals)
            String before = slot("Capitolul pentru I.6").getFirstSelectedOption().getText();
            String beforeB = slot("Capitolul pentru III.5 b)").getFirstSelectedOption().getText();
            String beforeA = slot("Capitolul pentru III.5 a)").getFirstSelectedOption().getText();
            assertThat(saveButton().getText()).isEqualTo("Salvează");
            assertThat(saveButton().isEnabled()).isFalse();

            slot("Capitolul pentru I.6").selectByVisibleText(option);
            slot("Capitolul pentru III.5 b)").selectByVisibleText(option);
            wait.until(d -> saveButton().getText().equals("Salvează (2)"));

            clickText("Anulează modificările");
            wait.until(d -> saveButton().getText().equals("Salvează"));
            assertThat(slot("Capitolul pentru I.6").getFirstSelectedOption().getText()).isEqualTo(before);
            assertThat(slot("Capitolul pentru III.5 b)").getFirstSelectedOption().getText()).isEqualTo(beforeB);

            slot("Capitolul pentru I.6").selectByVisibleText(option);
            slot("Capitolul pentru III.5 b)").selectByVisibleText(option);
            clickText("Salvează (2)");
            wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='status']"),
                    "Salvat. Întrebările fără capitol ales de tine urmează de acum aceste legături."));
            wait.until(d -> saveButton().getText().equals("Salvează"));

            driver.navigate().refresh();
            slot("Capitolul pentru III.6"); // the paper is drawn (section titles are shown in capitals)
            assertThat(slot("Capitolul pentru I.6").getFirstSelectedOption().getText()).isEqualTo(option);
            assertThat(slot("Capitolul pentru III.5 b)").getFirstSelectedOption().getText()).isEqualTo(option);
            assertThat(slot("Capitolul pentru III.5 a)").getFirstSelectedOption().getText()).isEqualTo(beforeA); // untouched
        } finally {
            admin.saveEnChapterSlots(original);
            admin.deleteEnLesson(chapterId);
        }
        assertThat(admin.enChapterSlots()).isEqualTo(original);
    }
}
