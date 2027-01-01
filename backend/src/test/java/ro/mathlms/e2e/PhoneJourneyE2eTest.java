package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.io.IOException;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The whole way of a test on a phone, with a finger: found in the list, started, a grilă answered, a photo attached to
 * the open question, handed in, and the grade seen. On every screen, what is pressed can be reached by a finger (nothing
 * lies over it) and nothing is wider than the phone. Needs Mailpit.
 */
class PhoneJourneyE2eTest extends E2eBase {

    private static final String PASS = "TestTelefon1!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aStudentTakesATestAndSeesTheGradeOnAPhone() throws IOException {
        long stamp = System.nanoTime();
        String email = freshEmail("telefon");
        String title = "E2E telefon " + stamp;
        long classId = newStudent("Elev Telefon " + stamp, email, PASS);
        signedIn(email, PASS).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz(title, classId, 30, false, 1);
        admin.addChoice(quizId, 0, "Cât face 3 · 4?", "doisprezece", "șapte", "SUBIECTUL I");
        long openItem = admin.addOpen(quizId, 1, "Rezolvă ecuația 2x + 3 = 11.", 10);
        admin.publish(quizId);

        useTouchPhone();
        login(email, PASS);
        byTestId("welcome");
        fitsThePhone("Acasă");

        open("/quizzes");
        waitForText(title);
        fitsThePhone("the list of tests");
        // Other tests may leave one for every student: this one's own card
        press(wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//*[@data-testid='quiz-card'][.//*[contains(text(), '"
                + title + "')]]//*[@data-testid='quiz-open']"))));
        press(byTestId("quiz-start"));

        WebElement answer = wait.until(ExpectedConditions.presenceOfElementLocated(By.xpath(
                "//label[contains(normalize-space(.), 'doisprezece')]//input[@type='radio']")));
        press(answer.findElement(By.xpath("./ancestor::label")));
        wait.until(ExpectedConditions.elementSelectionStateToBe(answer, true));
        fitsThePhone("a grilă");

        // A phone starts with one question on the screen: "Înainte" goes to the one to solve on paper
        assertThat(driver.findElements(By.cssSelector("[data-testid='item-photo']"))).as("the second question").isEmpty();
        press(byTestId("one-per-screen-steps").findElement(By.xpath(".//button[normalize-space()='Înainte']")));

        // The phone's own camera or gallery cannot be driven from here: the file is handed to the field behind the button
        new TakeQuizPage(driver, wait).uploadPhoto(samplePng());
        fitsThePhone("the question with a photo");

        press(byTestId("quiz-submit"));
        press(byTestId("confirm-yes"));
        wait.until(ExpectedConditions.urlContains("/result"));
        ResultPage result = new ResultPage(driver, wait);
        result.waitUntilAwaitingGrading(5);
        fitsThePhone("the result before grading");

        long attemptId = Long.parseLong(driver.getCurrentUrl().replaceAll(".*/attempts/(\\d+)/result.*", "$1"));
        admin.gradeAndFinalize(attemptId, openItem, 8);
        driver.navigate().refresh();
        assertThat(result.finalScore()).contains("13").contains("15");
        fitsThePhone("the grade");
    }

    /** Scrolled to the middle like a reader would, then touched where it is: whatever lies over it would get the tap. */
    private void press(WebElement element) {
        wait.until(ExpectedConditions.elementToBeClickable(element));
        JavascriptExecutor js = (JavascriptExecutor) driver;
        js.executeScript("arguments[0].scrollIntoView({block: 'center'})", element);
        wait.until(d -> (Boolean) js.executeScript("""
                const r = arguments[0].getBoundingClientRect();
                const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
                return !!top && (arguments[0].contains(top) || top.contains(arguments[0]) && top.tagName === 'LABEL');
                """, element));
        tap(element);
    }

    private void fitsThePhone(String screen) {
        assertThat((Boolean) ((JavascriptExecutor) driver).executeScript(
                "return document.documentElement.scrollWidth <= window.innerWidth"))
                .as("nothing wider than the phone on: " + screen).isTrue();
    }
}
