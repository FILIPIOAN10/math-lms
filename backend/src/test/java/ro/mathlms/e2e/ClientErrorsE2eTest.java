package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.chrome.ChromeDriver;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** An error nobody caught leaves the browser and the server takes it, signed in or not: through nginx, CSP and security. */
class ClientErrorsE2eTest extends E2eBase {

    @Test
    void anUncaughtErrorReachesTheServerFromTheSignInPageAndFromAStudentsPage() {
        open("/login");
        waitForText("Email și parolă");
        assertThat(statusOfTheReportAfterAnError()).isEqualTo(204);

        login(STUDENT, PASSWORD);
        open("/progress"); // a fresh page: each one tells an error once
        waitForText("Progres");
        assertThat(statusOfTheReportAfterAnError()).isEqualTo(204);
    }

    private long statusOfTheReportAfterAnError() {
        // As typed in the console: of a script that executeScript puts in, Chrome tells the page only "Script error."
        ((ChromeDriver) driver).executeCdpCommand("Runtime.evaluate",
                Map.of("expression", "setTimeout(() => { throw new Error('E2E proba') })"));
        return wait.until(d -> (Long) ((JavascriptExecutor) d).executeScript("""
                const sent = performance.getEntriesByType('resource').filter(r => r.name.endsWith('/api/public/client-errors'));
                return sent.length === 1 && sent[0].responseStatus ? sent[0].responseStatus : null"""));
    }
}
