package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 9 of the automated-tests plan: Contul meu → Notificări. Which notifications come as push and the quiet hours
 * are kept by the server (they show the same after a reload and over the API) even on an installation without push,
 * and „Rezumatul săptămânii pe email” stays off once switched off. A fresh student (Mailpit), in an "E2E invitatie …"
 * class that deploy/dev-cleanup-e2e.sql removes.
 */
class NotificationSettingsE2eTest extends E2eBase {

    private static final String PASSWORD_STUDENT = "TestNotif1!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void pushPreferencesQuietHoursAndTheDigestSwitchAreKept() {
        String email = freshEmail("notif");
        newStudent("Elev Notificari " + System.nanoTime(), email, PASSWORD_STUDENT);
        ApiSeeder api = signedIn(email, PASSWORD_STUDENT);
        api.finishTour();
        assertThat(api.notificationPush().get("types").get("RESULT_READY").asBoolean()).isTrue(); // on by default

        login(email, PASSWORD_STUDENT);
        open("/account");
        WebElement results = pushType("Rezultate corectate");
        assertThat(results.isSelected()).isTrue();
        results.click();
        wait.until(d -> !pushType("Rezultate corectate").isSelected() && pushType("Rezultate corectate").isEnabled());

        setTime(quiet("Ore de liniște, de la"), "21:30");
        setTime(quiet("până la"), "06:45");
        clickText("Salvează");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='status']"),
                "Orele de liniște au fost salvate."));

        WebElement digest = byTestId("digest-email-toggle");
        assertThat(digest.isSelected()).isTrue();
        digest.click();
        wait.until(d -> !d.findElement(By.cssSelector("[data-testid='digest-email-toggle']")).isSelected());

        // After a reload, as the server keeps them
        driver.navigate().refresh();
        assertThat(pushType("Rezultate corectate").isSelected()).isFalse();
        assertThat(pushType("Teme noi").isSelected()).as("only the one unticked changed").isTrue();
        assertThat(quiet("Ore de liniște, de la").getAttribute("value")).isEqualTo("21:30");
        assertThat(quiet("până la").getAttribute("value")).isEqualTo("06:45");
        assertThat(byTestId("digest-email-toggle").isSelected()).isFalse();

        JsonNode saved = signedIn(email, PASSWORD_STUDENT).notificationPush();
        assertThat(saved.get("types").get("RESULT_READY").asBoolean()).isFalse();
        assertThat(saved.get("quietFrom").asString()).startsWith("21:30");
        assertThat(saved.get("quietTo").asString()).startsWith("06:45");
    }

    // --- helpers ---

    /** The box of one notification type under „Primește notificări push pentru”. */
    private WebElement pushType(String label) {
        return wait.until(ExpectedConditions.presenceOfElementLocated(By.xpath(
                "//fieldset[legend[normalize-space()='Primește notificări push pentru']]"
                        + "//label[normalize-space()='" + label + "']//input[@type='checkbox']")));
    }

    /** A time box of the quiet hours, found by the text of its label. */
    private WebElement quiet(String label) {
        return wait.until(ExpectedConditions.presenceOfElementLocated(By.xpath(
                "//label[starts-with(normalize-space(.), '" + label + "')]//input[@type='time']")));
    }

    /** A time input's value the way React sees typing (the native setter, then an input event). */
    private void setTime(WebElement input, String value) {
        ((JavascriptExecutor) driver).executeScript(
                "const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;"
                        + "set.call(arguments[0], arguments[1]);"
                        + "arguments[0].dispatchEvent(new Event('input', {bubbles: true}));", input, value);
    }
}
