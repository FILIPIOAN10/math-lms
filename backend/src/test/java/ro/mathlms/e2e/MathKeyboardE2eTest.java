package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.interactions.PointerInput;
import org.openqa.selenium.interactions.Sequence;
import org.openqa.selenium.remote.RemoteWebDriver;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The formula keyboard („fx”) on a phone's screen with touch: a fraction and a root written only from its keys, kept
 * after a reload, and a fraction graded as the number it is. How it feels under a thumb stays for a person. Needs Mailpit.
 */
class MathKeyboardE2eTest extends E2eBase {

    private static final String PASS = "TestFormule1!";

    /** The keys in the order they are on the screen (KEYBOARD_ROWS in MathAnswerInput.tsx). */
    private static final List<String> KEYS = List.of(
            "7", "8", "9", "fraction", "root", "square", "power",
            "4", "5", "6", "pi", "times", "(", ")",
            "1", "2", "3", "at most", "at least", "minus", "plus",
            "0", "comma", "left", "right", "backspace");

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aFractionAndARootAreWrittenFromThePhonesKeyboard() {
        long stamp = System.nanoTime();
        String email = freshEmail("elevformule");
        long classId = newStudent("Elev Formule " + stamp, email, PASS);
        signedIn(email, PASS).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz("E2E elev " + stamp, classId, null, false, 1);
        admin.addItem(quizId, numeric(0, "Cât face 1/4 + 1/2?", "0,75"));
        admin.addItem(quizId, numeric(1, "Cât face 2 + 2?", "4"));
        admin.publish(quizId);

        login(email, PASS);
        ((ChromeDriver) driver).executeCdpCommand("Emulation.setTouchEmulationEnabled", Map.of("enabled", true));
        usePhoneScreen();
        open("/quizzes/" + quizId + "/take");
        TakeQuizPage take = new TakeQuizPage(driver, wait);
        take.start();

        WebElement first = openFormulaBox(0);
        press("3");
        press("fraction");
        press("4");
        wait.until(d -> "\\frac{3}{4}".equals(value(first)) || "\\frac34".equals(value(first)));
        assertThat((Boolean) script("return document.documentElement.scrollWidth <= window.innerWidth"))
                .as("nothing wider than the phone").isTrue();
        waitForText("1 / 2");

        // Straight to the next question, with the keyboard still up: leaving the first box sends its answer, and that
        // must not move the page under the finger (the tap was lost)
        WebElement second = openFormulaBox(1);
        press("root");
        press("9");
        wait.until(d -> "\\sqrt{9}".equals(value(second)) || "\\sqrt9".equals(value(second)));
        // A root is not a number the server can grade: the student is told while writing
        waitForText("Nu pare un număr.");
        press("backspace");
        press("backspace");
        press("4");
        waitForText("2 / 2");

        // After a reload the fraction is still drawn, not shown as code
        driver.navigate().refresh();
        take.start();
        WebElement again = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[data-testid='math-answer']")));
        assertThat(value(again)).isIn("\\frac{3}{4}", "\\frac34");
        take.submit();
        assertThat(signedIn(email, PASS).myAttempts(quizId).getFirst().get("score").asInt()).isEqualTo(10);
    }

    /** „fx” of the question, then a tap in the box that replaced the plain one: the keyboard slides up. */
    private WebElement openFormulaBox(int index) {
        WebElement fx = wait.until(ExpectedConditions.numberOfElementsToBeMoreThan(
                By.xpath("//button[normalize-space()='fx']"), index)).get(index);
        script("arguments[0].scrollIntoView({block: 'center'})", fx);
        tap(fx);
        WebElement box = wait.until(d -> {
            var boxes = d.findElements(By.cssSelector("[data-testid='math-answer']"));
            return boxes.size() > index ? boxes.get(index) : null;
        });
        script("arguments[0].scrollIntoView({block: 'center'})", box);
        tap(box);
        wait.until(d -> (Boolean) script("return window.mathVirtualKeyboard.visible"));
        // "visible" comes first, then the keys slide up for about 200 ms: a tap at once, faster than any finger, misses.
        // Two looks half a second apart (the wait's own pause) must find them in the same place.
        Object[] last = {null};
        wait.until(d -> {
            Object top = script("return document.querySelector('.MLK__layer.is-visible .MLK__rows > * > *')"
                    + "?.getBoundingClientRect().top ?? null");
            boolean still = top != null && top.equals(last[0]);
            last[0] = top;
            return still;
        });
        return box;
    }

    /** Presses a key of the keyboard on the screen, by what it writes: found by its place among {@link #KEYS}. */
    private void press(String key) {
        List<WebElement> keys = driver.findElements(By.cssSelector(".MLK__layer.is-visible .MLK__rows > * > *"));
        assertThat(keys).as("the app's own keys, and no others").hasSameSizeAs(KEYS);
        tap(keys.get(KEYS.indexOf(key)));
    }

    /** A finger, not the mouse: MathLive opens its keyboard for one. */
    private void tap(WebElement element) {
        PointerInput finger = new PointerInput(PointerInput.Kind.TOUCH, "finger");
        ((RemoteWebDriver) driver).perform(List.of(new Sequence(finger, 0)
                .addAction(finger.createPointerMove(Duration.ZERO, PointerInput.Origin.fromElement(element), 0, 0))
                .addAction(finger.createPointerDown(PointerInput.MouseButton.LEFT.asArg()))
                .addAction(finger.createPointerUp(PointerInput.MouseButton.LEFT.asArg()))));
    }

    private String value(WebElement box) {
        return (String) script("return arguments[0].value", box);
    }

    private Object script(String code, Object... arguments) {
        return ((JavascriptExecutor) driver).executeScript(code, arguments);
    }

    private static Map<String, Object> numeric(int position, String statement, String answer) {
        return new HashMap<>(Map.of("type", "NUMERIC", "position", position, "statement", statement, "points", 5,
                "numericAnswer", answer));
    }
}
