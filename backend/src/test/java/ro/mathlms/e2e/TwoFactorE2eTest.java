package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Two-step sign-in on a staff account made for this run: switched on from Contul meu, then sign-in with an app code,
 * with a recovery code, and the same recovery code refused. A fresh account each time, since 2FA stays on afterwards
 * (the seed admin2fa account would make the next run fail until deploy/dev-cleanup-e2e.sql reset it).
 */
class TwoFactorE2eTest extends E2eBase {

    private static final String PASS = "TestDoiPasi1!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void twoFactorFlowAndRecoveryCodes() {
        String account = newTeacherAccount("Profesor DoiPasi " + System.nanoTime(), PASS);
        login(account, PASS);
        open("/account");

        AccountPage accountPage = new AccountPage(driver, wait);

        String secret = accountPage.enableTwoFactorAndGetSecret();
        accountPage.submitTwoFactorCode(TotpCodes.generate(secret));

        List<String> recoveryCodes = accountPage.getRecoveryCodes();
        assertThat(recoveryCodes).isNotEmpty();
        String firstRecoveryCode = recoveryCodes.get(0);
        logout();

        // 4. Test login cu TOTP corect (următorul pas ca să nu dea reject pe `step <= lastStep`)
        loginWithCode(account, PASS, TotpCodes.generateNext(secret));
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/"));
        logout();

        // 5. Test login cu Cod de Recuperare
        loginWithCode(account, PASS, firstRecoveryCode);
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/"));
        logout();

        // 6. Test login cu Același Cod de Recuperare (refuzat)
        loginWithCode(account, PASS, firstRecoveryCode);

        waitForText("Codul nu se potrivește. Încearcă codul nou din aplicație.");
    }
}