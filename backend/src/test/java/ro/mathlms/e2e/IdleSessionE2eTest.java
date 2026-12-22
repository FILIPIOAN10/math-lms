package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WindowType;
import org.openqa.selenium.support.ui.ExpectedConditions;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The hour without use, in the browser: „Mai ești aici?” in the last five minutes, „Rămân conectat” in one tab keeps
 * every tab, and after the hour the sign-in page says why. Nobody waits: each tab's own clock is moved forward, so it
 * runs on the normal stack. What the server does with a session left alone (and with one that is not) is in
 * SessionLifecycleIntegrationTest.
 */
class IdleSessionE2eTest extends E2eBase {

    private static final By STAY = By.cssSelector("[data-testid='idle-stay']");
    private static final String CLOSED_NOTICE = "Te-am deconectat pentru că nu ai folosit aplicația o oră";

    @Test
    void stayingInOneTabKeepsBothTabsSignedIn() {
        login(STUDENT, PASSWORD);
        String first = driver.getWindowHandle();
        driver.switchTo().newWindow(WindowType.TAB);
        String second = driver.getWindowHandle();
        open("/account");
        waitForText("Contul meu");

        minutesPass(56);
        waitForText("Mai ești aici?");
        assertThat(byTestId("idle-countdown").getText()).matches("[34]:[0-5]\\d");
        driver.switchTo().window(first);
        minutesPass(56);
        // The keyboard, not the mouse: moving the mouse already counts as being here and closes the question
        wait.until(ExpectedConditions.elementToBeClickable(STAY)).sendKeys(Keys.ENTER);
        wait.until(ExpectedConditions.invisibilityOfElementLocated(STAY));

        // The other tab heard it: the question is gone there too, without a click in it
        driver.switchTo().window(second);
        wait.until(ExpectedConditions.invisibilityOfElementLocated(STAY));

        // Ten minutes later (66 since the sign-in) nobody has been signed out
        minutesPass(10);
        driver.navigate().refresh();
        waitForText("Contul meu");
        assertThat(driver.getCurrentUrl()).endsWith("/account");
    }

    @Test
    void afterTheHourTheSignInPageSaysWhyAndTheSessionIsClosed() {
        login(STUDENT, PASSWORD);
        minutesPass(61);

        wait.until(ExpectedConditions.urlContains("/login"));
        waitForText(CLOSED_NOTICE);

        // Closed on the server too, not only hidden: opening a page asks for the password again
        open("/account");
        wait.until(ExpectedConditions.urlContains("/login"));

        // And after the password, back where they were
        submitLogin(STUDENT, PASSWORD);
        wait.until(ExpectedConditions.urlContains("/account"));
        waitForText("Contul meu");
    }

    /** This tab's clock moves on and the tab looks at it, as it does when the computer wakes up. */
    private void minutesPass(int minutes) {
        ((JavascriptExecutor) driver).executeScript("""
                const now = Date.now.bind(Date);
                Date.now = () => now() + arguments[0] * 60000;
                window.dispatchEvent(new Event('focus'));
                """, minutes);
    }
}
