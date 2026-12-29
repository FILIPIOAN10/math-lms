package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.io.IOException;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The final result a requirement asks for (V72): the student types „24,0” beside the photo, the teacher reads „✓ corect”
 * against the barem's 24, and the points are only proposed until the teacher gives them. Needs Mailpit.
 */
class FinalResultE2eTest extends E2eBase {

    private static final String PASS = "TestRezultat1!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aRightResultOnlyProposesThePoints() throws IOException {
        long stamp = System.nanoTime();
        String name = "Elev Rezultat " + stamp;
        String email = freshEmail("elevfinal");
        String title = "E2E elev " + stamp;
        long classId = newStudent(name, email, PASS);
        signedIn(email, PASS).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz(title, classId, null, false, 1);
        Map<String, Object> area = new HashMap<>(Map.of("statement", "Calculează aria.", "points", 4,
                "solution", "Aria este 24.", "finalAnswer", "24"));
        Map<String, Object> perimeter = new HashMap<>(Map.of("statement", "Calculează perimetrul.", "points", 2,
                "solution", "Perimetrul este 20.", "finalAnswer", "20"));
        admin.addItem(quizId, Map.of("type", "OPEN", "position", 0, "statement", "Un dreptunghi are laturile 4 și 6.",
                "points", 6, "parts", List.of(area, perimeter)));
        admin.publish(quizId);

        login(email, PASS);
        open("/quizzes/" + quizId + "/take");
        TakeQuizPage take = new TakeQuizPage(driver, wait);
        take.start();
        typeResult("a", "24,0");
        typeResult("b", "21");
        take.uploadPhoto(samplePng());
        take.submit();
        logout();

        login(ADMIN, PASSWORD);
        new GradingPage(driver, wait).openAttempt(name, title);
        List<WebElement> parts = wait.until(ExpectedConditions.numberOfElementsToBe(
                By.cssSelector("[data-testid='part-grade']"), 2));
        assertThat(parts.get(0).getText()).contains("Rezultat scris de elev: 24,0 ✓ corect · verifică rezolvarea din poză");
        assertThat(parts.get(1).getText()).contains("Rezultat scris de elev: 21 ✗ greșit · în barem: 20");

        // Proposed, not given: nothing is picked, there is no total and the grade cannot be final
        assertThat(driver.findElements(By.cssSelector("[data-testid='part-grade'] [role='radio'][aria-checked='true']")))
                .isEmpty();
        assertThat(points("a", 4).getDomAttribute("aria-description")).isEqualTo("rezultat final corect");
        assertThat(points("b", 2).getDomAttribute("aria-description")).isNull();
        assertThat(byTestId("part-total").getText()).isEqualTo("Total: — / 6 p");
        assertThat(driver.findElement(By.cssSelector("[data-testid='grade-finalize']")).isEnabled()).isFalse();

        points("a", 4).click();
        points("b", 0).click();
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='part-total']"), "Total: 4 / 6 p"));
        new GradingPage(driver, wait).finalizeGrade();
        assertThat(signedIn(email, PASS).myAttempts(quizId).getFirst().get("score").asInt()).isEqualTo(4);
    }

    private void typeResult(String requirement, String value) {
        WebElement input = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector(
                "input[aria-label^='Rezultatul final la cerința " + requirement + ")']")));
        input.sendKeys(value, Keys.TAB);
    }

    private WebElement points(String requirement, int points) {
        return wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector(
                "[data-testid='grade-part-" + requirement + "-" + points + "']")));
    }
}
