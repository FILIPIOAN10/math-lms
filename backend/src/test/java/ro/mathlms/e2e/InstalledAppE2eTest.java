package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.By;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The app on a phone's home screen: Chrome finds nothing that stops an installation, without internet a page of the app
 * says so (and nothing personal was kept for it to show), and a push message becomes a notification. The message is
 * handed to the service worker by Chrome itself: that Google's or Apple's service delivers it stays for a person, with
 * the real server. Only on the built app (nginx): `vite dev` has no service worker. Needs Mailpit.
 */
class InstalledAppE2eTest extends E2eBase {

    private static final String PASS = "TestInstalat1!";

    @BeforeEach
    void needsTheBuiltApp() {
        assumeMailpit();
        open("/login");
        org.junit.jupiter.api.Assumptions.assumeTrue(
                driver.findElements(By.cssSelector("script[src*='/@vite/']")).isEmpty(), "vite dev has no service worker");
    }

    @Test
    void theAppInstallsAndSaysWhenThereIsNoInternet() throws IOException {
        String email = freshEmail("instalat");
        newStudent("Elev Instalat " + System.nanoTime(), email, PASS);
        signedIn(email, PASS).finishTour();
        login(email, PASS);
        byTestId("welcome");
        workerReady();

        Map<String, Object> errors = ((ChromeDriver) driver).executeCdpCommand("Page.getInstallabilityErrors", Map.of());
        assertThat((List<?>) errors.get("installabilityErrors"))
                .allSatisfy(e -> assertThat(e.toString()).contains("in-incognito")); // the test's own window
        Map<String, Object> manifest = ((ChromeDriver) driver).executeCdpCommand("Page.getAppManifest", Map.of());
        assertThat((List<?>) manifest.get("errors")).isEmpty();
        assertThat(manifest.get("data").toString()).contains("\"short_name\": \"Math LMS\"");

        open("/quizzes"); // seen once with internet: still not kept
        wait.until(ExpectedConditions.presenceOfElementLocated(By.tagName("h1")));
        assertThat(cached()).as("only the app's own files are kept on the phone").isNotEmpty()
                .allSatisfy(path -> assertThat(path).matches("/assets/.*|/offline\\.html|/icon-192\\.png|/favicon-32\\.png"));

        // The same app through a connection that can drop (the session's cookies hold for every port of this machine)
        try (Connection connection = new Connection()) {
            driver.get(connection.url() + "/");
            workerReady();
            connection.cut();
            driver.get(connection.url() + "/quizzes");
            wait.until(ExpectedConditions.textToBe(By.tagName("h1"), "Ești offline"));
            assertThat(bodyText()).contains("Math LMS are nevoie de internet");
            connection.restore();
            clickText("Încearcă din nou");
            byTestId("welcome");
        }
    }

    @Test
    void aPushMessageBecomesANotification() {
        ((ChromeDriver) driver).executeCdpCommand("Browser.grantPermissions",
                Map.of("origin", BASE_URL, "permissions", List.of("notifications")));
        wait.until(d -> (Boolean) async("navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))"));
        try (ChromeEvents chrome = new ChromeEvents(driver)) {
            chrome.send("BackgroundService.startObserving", Map.of("service", "notifications"));
            chrome.send("BackgroundService.setRecording", Map.of("service", "notifications", "shouldRecord", true));
            chrome.send("ServiceWorker.enable", Map.of());
            String worker = wait.until(d -> chrome.of("ServiceWorker.workerRegistrationUpdated").stream()
                    .flatMap(e -> e.get("registrations").valueStream())
                    .filter(r -> r.get("scopeURL").asString().equals(BASE_URL + "/"))
                    .map(r -> r.get("registrationId").asString()).findFirst().orElse(null));
            chrome.send("ServiceWorker.deliverPushMessage", Map.of("origin", BASE_URL, "registrationId", worker,
                    "data", "{\"title\":\"Ai o notă nouă\",\"body\":\"Test la fracții\",\"link\":\"/quizzes\"}"));
            // A browser without a screen shows no notification, but writes down which one the app asked for
            String shown = wait.until(d -> chrome.of("BackgroundService.backgroundServiceEventReceived").stream()
                    .map(e -> e.get("backgroundServiceEvent").toString())
                    .filter(e -> e.contains("Notification displayed")).findFirst().orElse(null));
            assertThat(shown).contains("Ai o notă nouă", "Test la fracții");
        }
    }

    private void workerReady() {
        wait.until(d -> (Boolean) async("navigator.serviceWorker.getRegistration().then(r => !!(r && r.active))"));
        driver.navigate().refresh(); // the page opened before the worker took over
        byTestId("welcome");
    }

    @SuppressWarnings("unchecked")
    private List<String> cached() {
        return (List<String>) async("caches.keys().then(ks => Promise.all(ks.map(k => caches.open(k).then(c => c.keys()))))"
                + ".then(all => all.flat().map(r => new URL(r.url).pathname))");
    }

    private Object async(String promise) {
        return ((JavascriptExecutor) driver).executeAsyncScript(
                "const done = arguments[arguments.length - 1]; (" + promise + ").then(done, e => done('' + e));");
    }

}
