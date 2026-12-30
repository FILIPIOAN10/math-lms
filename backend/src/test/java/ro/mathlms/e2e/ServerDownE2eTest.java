package ro.mathlms.e2e;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.WindowType;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The server stops in the middle of a test and comes back: the student is told, no answer is lost, and nobody has to
 * reload. It really stops the backend's container, so it needs its name, -De2e.backendContainer=…, and in CI it runs by
 * itself after the others (e2e.yml): every other test would fail meanwhile. Needs Mailpit.
 */
@Tag("slow")
class ServerDownE2eTest extends E2eBase {

    private static final String PASS = "TestOprit123!";
    private static final String BACKEND = System.getProperty("e2e.backendContainer", "");

    @BeforeEach
    void needsTheBackendsContainer() {
        assumeMailpit();
        Assumptions.assumeFalse(BACKEND.isBlank(), "Fără -De2e.backendContainer (docs/testing/e2e.md)");
    }

    /** With nobody behind it, nginx takes about 4 s to say so, and a page asks twice before it gives up. */
    @BeforeEach
    void beMorePatient() {
        wait = new WebDriverWait(driver, Duration.ofSeconds(45));
    }

    @AfterEach
    void backendIsUpAgain() {
        if (!BACKEND.isBlank()) {
            startBackend();
        }
    }

    @Test
    void anAnswerGivenWhileTheServerIsDownArrivesWhenItIsBack() {
        long stamp = System.nanoTime();
        String email = freshEmail("oprit");
        String title = "E2E elev " + stamp;
        long classId = newStudent("Elev Oprit " + stamp, email, PASS);
        signedIn(email, PASS).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz(title, classId, null, false, 1);
        admin.addChoice(quizId, 0, "Cât face 2 + 2?", "patru", "cinci", null);
        admin.addChoice(quizId, 1, "Cât face 3 + 3?", "șase", "șapte", null);
        admin.publish(quizId);

        login(email, PASS);
        open("/quizzes/" + quizId + "/take");
        TakeQuizPage take = new TakeQuizPage(driver, wait);
        take.start();
        take.choose("patru");
        waitForText("1 / 2");

        stopBackend();
        take.choose("șase");
        waitForText("Încă netrimis");

        // The app opened now, in another tab: what happened, in words, not the proxy's own error page
        String testTab = driver.getWindowHandle();
        String newTab = driver.switchTo().newWindow(WindowType.TAB).getWindowHandle();
        open("/");
        waitForText("Nu ne putem conecta la server");
        assertThat(bodyText()).contains("Nu te-am deconectat, iar ce ai salvat rămâne salvat.")
                .doesNotContain("502", "Bad Gateway", "nginx");
        driver.switchTo().window(testTab);

        // Back: the answer goes by itself, and the paper has both
        startBackend();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(
                By.xpath("//*[contains(text(), 'Încă netrimis')]")));
        take.submit();
        driver.switchTo().window(newTab);
        byTestId("welcome"); // it tried again by itself, still signed in
        assertThat(signedIn(email, PASS).myAttempts(quizId).getFirst().get("score").asInt()).isEqualTo(10);
    }

    @Test
    void aPageThatCouldNotLoadLoadsAfterTryAgain() {
        long stamp = System.nanoTime();
        String email = freshEmail("oprit");
        String title = "E2E elev " + stamp;
        long classId = newStudent("Elev Oprit " + stamp, email, PASS);
        signedIn(email, PASS).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz(title, classId, null, false, 1);
        admin.addChoice(quizId, 0, "Cât face 2 + 2?", "patru", "cinci", null);
        admin.publish(quizId);

        login(email, PASS);
        byTestId("welcome");
        stopBackend();
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("a[href='/quizzes']"))).click();
        WebElement error = byTestId("error-state");
        assertThat(error.getText()).contains("Nu ne putem conecta la server.");
        assertThat(driver.getCurrentUrl()).as("still signed in").endsWith("/quizzes");

        startBackend();
        clickText("Reîncearcă");
        waitForText(title);
        assertThat(driver.findElements(By.cssSelector("[data-testid='error-state']"))).isEmpty();
    }

    /**
     * Stops it and lets nginx forget its address (kept for 10 s, "resolver … valid=10s" in nginx.conf). Until then a
     * request waits out nginx's 60 s for a container that is gone; after that it is refused in about 4 s, as tested here.
     */
    private static void stopBackend() {
        docker("stop", BACKEND);
        LockSupport.parkNanos(TimeUnit.SECONDS.toNanos(12));
    }

    private static void startBackend() {
        docker("start", BACKEND);
        HttpRequest whoAmI = HttpRequest.newBuilder(URI.create(API_URL + "/api/auth/me")).timeout(Duration.ofSeconds(5)).build();
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(120);
        while (System.nanoTime() < deadline) {
            try (HttpClient client = HttpClient.newHttpClient()) {
                if (client.send(whoAmI, HttpResponse.BodyHandlers.discarding()).statusCode() == 401) {
                    return; // nobody signed in: the backend itself answered
                }
            } catch (IOException e) {
                // not yet
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(e);
            }
            LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(500));
        }
        throw new IllegalStateException("The backend did not come back");
    }

    private static void docker(String command, String container) {
        try {
            Process process = new ProcessBuilder("docker", command, container).redirectErrorStream(true).start();
            String output = new String(process.getInputStream().readAllBytes());
            if (process.waitFor() != 0) {
                throw new IllegalStateException("docker " + command + " " + container + ": " + output);
            }
        } catch (IOException e) {
            throw new IllegalStateException(e);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
