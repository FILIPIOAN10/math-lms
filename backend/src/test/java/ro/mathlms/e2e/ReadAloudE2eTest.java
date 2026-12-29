package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „Ascultă enunțul” during a test: the statement and its options go to the device's Romanian voice with the formulas in
 * words. A browser without a screen has no voices, so the page gets a make-believe one that writes down what it is told
 * to say; how the voice sounds stays for a person to hear. Needs Mailpit.
 */
class ReadAloudE2eTest extends E2eBase {

    private static final String PASS = "TestAscult12!";

    private static final String VOICES = """
            window.spoken = []; window.voices = %s;
            window.SpeechSynthesisUtterance = function (text) { this.text = text; };
            Object.defineProperty(window, 'speechSynthesis', { value: {
              getVoices: () => window.voices,
              speak: (u) => window.spoken.push(u.lang + ' | ' + (u.voice ? u.voice.name : '-') + ' | ' + u.text),
              cancel: () => { window.stopped = (window.stopped || 0) + 1; },
              addEventListener: () => {}, removeEventListener: () => {} } });
            """;

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void theFormulasAreReadInRomanianWordsAndASecondPressStops() {
        long stamp = System.nanoTime();
        String email = freshEmail("elevasculta");
        long classId = newStudent("Elev Asculta " + stamp, email, PASS);
        signedIn(email, PASS).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz("E2E elev " + stamp, classId, null, false, 1);
        admin.addChoice(quizId, 0, "Cât face $\\frac{3}{4}+\\sqrt{9}$?", "$\\frac{15}{4}$", "$x^2$", null);
        admin.publish(quizId);

        voices("[{ name: 'Andrei', lang: 'ro-RO', voiceURI: 'andrei' }, { name: 'John', lang: 'en-US', voiceURI: 'john' }]");
        login(email, PASS);
        open("/quizzes/" + quizId + "/take");
        new TakeQuizPage(driver, wait).start();
        WebElement speak = byTestId("speak-button");
        assertThat(speak.getAttribute("aria-label")).isEqualTo("Ascultă enunțul");
        speak.click();
        assertThat(spoken()).containsExactly(
                "ro-RO | Andrei | Cât face trei pe patru plus radical din nouă?",
                "ro-RO | Andrei | Varianta A: cincisprezece pe patru.",
                "ro-RO | Andrei | Varianta B: x la pătrat.");

        wait.until(ExpectedConditions.attributeToBe(speak, "aria-label", "Oprește citirea"));
        script("window.stopped = 0");
        speak.click();
        wait.until(ExpectedConditions.attributeToBe(speak, "aria-label", "Ascultă enunțul"));
        assertThat((Long) script("return window.stopped")).isPositive();
        assertThat(spoken()).hasSize(3); // nothing read again
    }

    /** Every page opened from now on has these voices. */
    private void voices(String list) {
        ((ChromeDriver) driver).executeCdpCommand("Page.addScriptToEvaluateOnNewDocument",
                Map.of("source", VOICES.formatted(list)));
    }

    @SuppressWarnings("unchecked")
    private List<String> spoken() {
        return (List<String>) script("return window.spoken");
    }

    private Object script(String code) {
        return ((JavascriptExecutor) driver).executeScript(code);
    }
}
