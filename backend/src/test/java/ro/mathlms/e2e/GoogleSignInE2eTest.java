package ro.mathlms.e2e;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „Continuă cu Google”, from the button and back: a known email is signed in and linked to its account, everybody else
 * returns to the login page with the reason, and the code from the phone is still asked for. Google itself is a
 * make-believe one ({@link FakeGoogle}), so this needs a backend started with docker-compose.e2e.yml and runs only with
 * -De2e.google=true (docs/testing/e2e.md); that the real Google accepts the app's keys stays for a person. Needs Mailpit.
 */
class GoogleSignInE2eTest extends E2eBase {

    private static final String PASS = "TestGoogle12!";

    private FakeGoogle google;

    @BeforeEach
    void needsTheMakeBelieveGoogle() throws Exception {
        assumeMailpit();
        Assumptions.assumeTrue(Boolean.getBoolean("e2e.google"),
                "Cere un backend pornit cu docker-compose.e2e.yml și -De2e.google=true (docs/testing/e2e.md)");
        google = new FakeGoogle();
    }

    @AfterEach
    void stopGoogle() {
        if (google != null) {
            google.close();
        }
    }

    @Test
    void aKnownEmailSignsInAndTheAccountIsLinked() {
        String email = freshEmail("google");
        String name = "Elev Google " + System.nanoTime();
        newStudent(name, email, PASS);
        signedIn(email, PASS).finishTour();

        // Google may write the address with capitals: the same person, not a second account
        google.nextVisitor(new FakeGoogle.Visitor(email.toUpperCase(), "Alt Nume", true));
        continueWithGoogle();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/"));
        byTestId("welcome");
        open("/account");
        waitForText("Email și parolă, Google");
        assertThat(bodyText()).contains(name, email).doesNotContain("Alt Nume");
        logout();

        // The password still works, and so does Google the second time
        login(email, PASS);
        logout();
        continueWithGoogle();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/"));
        byTestId("welcome");
    }

    @Test
    void whoeverCannotComeInIsToldWhy() {
        // Nobody with this email, and no invitation
        String stranger = freshEmail("strain");
        google.nextVisitor(new FakeGoogle.Visitor(stranger, "Strain", true));
        continueWithGoogle();
        refusedWith("Nu există un cont pentru acest email Google.");
        assertThat(signedIn(ADMIN, PASSWORD).send("GET", "/api/admin/users/pending", null).toString()).doesNotContain(stranger);

        // „Cancel” on Google's page
        google.nextVisitorCancels();
        continueWithGoogle();
        refusedWith("Ai anulat conectarea cu Google. Poți încerca din nou.");

        // An address Google does not vouch for opens nobody's account, least of all the admin's
        google.nextVisitor(new FakeGoogle.Visitor(ADMIN, "Impostor", false));
        continueWithGoogle();
        refusedWith("Google nu a confirmat încă acest email.");
        open("/account");
        wait.until(ExpectedConditions.urlContains("/login"));
    }

    @Test
    void googleDoesNotReplaceTheCodeFromThePhone() {
        String email = newTeacherAccount("Profesor Google " + System.nanoTime(), PASS);
        login(email, PASS);
        open("/account");
        AccountPage account = new AccountPage(driver, wait);
        String secret = account.enableTwoFactorAndGetSecret();
        account.submitTwoFactorCode(TotpCodes.generate(secret));
        account.getRecoveryCodes();
        logout();

        google.nextVisitor(new FakeGoogle.Visitor(email, "Profesor", true));
        continueWithGoogle();
        WebElement code = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='two-factor-step'] input")));
        assertThat(driver.getCurrentUrl()).contains("/login");
        assertThat(driver.manage().getCookieNamed("MATHLMS_TOKEN")).as("no session before the code").isNull();
        code.sendKeys(TotpCodes.generateNext(secret));
        driver.findElement(By.cssSelector("button[type=submit]")).click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/"));
        byTestId("welcome");
    }

    private void continueWithGoogle() {
        open("/login");
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='tab' and normalize-space()='Google']"))).click();
        clickText("Continuă cu Google");
    }

    private void refusedWith(String reason) {
        wait.until(ExpectedConditions.urlContains("/login?error="));
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='alert']"), reason));
    }
}
