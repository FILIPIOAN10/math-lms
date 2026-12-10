package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 5 of the chat test guide, Exersez: the mistake notebook (the wrong answer, the solution, the student's note, the
 * source filter, „Reîncearcă” one right answer short of learned) and the review's „Încă 5 întrebări”; the formula sheet
 * (own formulas, a note, the order, „Scoate” undone, „Repetă”); the done tests of „Testele mele” filtered by name and
 * state, and „Progresul meu” listing only the graded ones. Every account is new (Mailpit); the classes are
 * "E2E invitatie …", the tests "E2E exersez …", which deploy/dev-cleanup-e2e.sql removes.
 */
class PracticeE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestExersez1!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aWrongAnswerLandsInTheNotebookWithTheStudentsNoteAndOneRetryAndTheTestFeedsTheReview() {
        long stamp = System.nanoTime();
        String email = freshEmail("exgreseli");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        newClassmate(classId, "Elev Greseli " + stamp, email, STUDENT_PASSWORD);
        ApiSeeder student = signedIn(email, STUDENT_PASSWORD);
        student.finishTour();
        // one attempt only: the solution is shown in the notebook at once
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz("E2E exersez " + stamp, classId, null, false, 1);
        admin.addChoice(quizId, 0, "Cât face 2 + 2?", "4", "5", null);
        admin.addChoice(quizId, 1, "Cât face 3 · 3?", "9", "6", null);
        admin.publish(quizId);
        student.takeAndSubmit(quizId, "4", "6");

        // Caietul de greșeli, from the menu's „Exersez”: only the wrong one, with the right answer beside the student's
        login(email, STUDENT_PASSWORD);
        menuLink("Exersez", "my-mistakes").click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/caiet-greseli"));
        WebElement card = onlyMistake();
        assertThat(card.getText()).contains("Cât face 3 · 3?", "răspunsul tău", "corect",
                "Rezolv-o corect de 2 ori, în zile diferite.");
        assertThat(bodyText()).doesNotContain("Cât face 2 + 2?").contains("De lucrat (1)");
        assertThat(card.findElements(By.cssSelector("[data-testid='key-hidden']"))).isEmpty();

        // The student's own note on where it went wrong
        card.findElement(By.xpath(".//button[normalize-space()='Adaugă o notă']")).click();
        card.findElement(By.cssSelector("textarea[aria-label='Unde am greșit']")).sendKeys("am adunat în loc să înmulțesc");
        card.findElement(By.xpath(".//button[normalize-space()='Salvează nota']")).click();
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='student-note']"),
                "Nota mea: am adunat în loc să înmulțesc"));

        // By source: it came from a test, none from the review
        Select source = new Select(driver.findElement(By.cssSelector("select[aria-label='Sursa']")));
        source.selectByVisibleText("Recapitulare");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[data-testid='mistakes-empty']")));
        source.selectByVisibleText("Teste");
        card = onlyMistake();

        // „Reîncearcă” right once: one of the two right answers on different days
        card.findElement(By.cssSelector("[data-testid='mistake-retry']")).click();
        WebElement retry = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='retry-panel']")));
        wait.until(d -> !retry.findElements(By.cssSelector("[role='radio']")).isEmpty());
        retry.findElement(By.xpath(".//button[@role='radio'][contains(normalize-space(.), '9')]")).click();
        retry.findElement(By.xpath(".//button[normalize-space()='Verifică']")).click();
        wait.until(ExpectedConditions.textToBePresentInElement(retry, "Corect! 1 din 2 — mai rezolv-o o dată, altă zi."));
        open("/caiet-greseli");
        wait.until(ExpectedConditions.textToBePresentInElement(onlyMistake(),
                "Încă o dată corect, altă zi, și e învățată."));
        assertThat(bodyText()).contains("De lucrat (1)");

        // Recapitulare: nothing due the day of the test, but „Încă 5 întrebări” drills the test's two questions now
        open("/review");
        WebElement more = wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@data-testid='review-extra']//button[normalize-space()='Încă 5 întrebări']")));
        assertThat(byTestId("review-stats").getText()).contains("din 2");
        more.click();
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[data-testid='review-extra-note']")));
        int answered = 0;
        while (driver.findElements(By.cssSelector("[data-testid='review-extra-done']")).isEmpty() && answered < 5) {
            WebElement question = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("[data-testid='review-card']")));
            String right = question.getText().contains("2 + 2") ? "4" : "9";
            question.findElement(By.xpath(".//label[.//*[normalize-space()='" + right + "']]//input")).click();
            question.findElement(By.xpath(".//button[normalize-space()='Verifică']")).click();
            WebElement next = wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                    "//*[@data-testid='review-card']//button[normalize-space()='Următoarea' or normalize-space()='Termină']")));
            assertThat(question.getText()).contains("Exersare în plus");
            next.click();
            answered++;
            wait.until(ExpectedConditions.stalenessOf(question));
        }
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='review-extra-done']"),
                "Ai mai exersat 2 întrebări în plus. Bravo!"));
    }

    @Test
    void theStudentWritesFormulasNotesAndOrdersThemTakesOneOutAndBackAndDrillsThem() {
        long stamp = System.nanoTime();
        String email = freshEmail("exformule");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        newClassmate(classId, "Elev Formule " + stamp, email, STUDENT_PASSWORD);
        signedIn(email, STUDENT_PASSWORD).finishTour();
        String circle = "Aria cercului " + stamp;
        String square = "Aria pătratului " + stamp;

        login(email, STUDENT_PASSWORD);
        menuLink("Exersez", "my-formulas").click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/fisa-formule"));
        waitForText("Fișa e goală.");

        // Two of the student's own
        writeFormula(circle, "A = \\pi r^2");
        writeFormula(square, "A = l^2");
        assertThat(formulaNames()).containsExactly(circle + " · a mea", square + " · a mea");

        // A note, saved when the field is left; still there after a reload
        WebElement note = driver.findElement(By.cssSelector("input[aria-label='Nota la " + circle + "']"));
        note.sendKeys("folosesc la arii", Keys.TAB);
        waitForText("Nota e salvată.");
        open("/fisa-formule");
        wait.until(ExpectedConditions.attributeToBe(
                By.cssSelector("input[aria-label='Nota la " + circle + "']"), "value", "folosesc la arii"));

        // The order: the square first, kept after a reload
        driver.findElement(By.cssSelector("button[aria-label='Mută mai sus: " + square + "']")).click();
        wait.until(d -> formulaNames().equals(List.of(square + " · a mea", circle + " · a mea")));
        open("/fisa-formule");
        wait.until(d -> formulaNames().equals(List.of(square + " · a mea", circle + " · a mea")));

        // „Scoate din fișă”, then „Anulează” on the toast: it is back
        driver.findElement(By.cssSelector("button[aria-label='Scoate din fișă: " + circle + "']")).click();
        waitForText("„" + circle + "” a ieșit din fișă.");
        wait.until(d -> formulaNames().equals(List.of(square + " · a mea")));
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//button[normalize-space()='Anulează']"))).click();
        wait.until(d -> formulaNames().size() == 2 && formulaNames().contains(circle + " · a mea"));

        // „Repetă (2)”: each card turned and answered, then nothing more today
        WebElement drill = byTestId("formula-drill-link");
        assertThat(drill.getText()).isEqualTo("Repetă (2)");
        drill.click();
        for (int i = 0; i < 2; i++) {
            WebElement card = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("[data-testid='formula-card-drill']")));
            String shown = card.getText().contains(circle) ? circle : square;
            assertThat(card.getText()).contains(shown);
            card.findElement(By.xpath(".//button[normalize-space()='Arată formula']")).click();
            wait.until(ExpectedConditions.elementToBeClickable(card.findElement(
                    By.xpath(".//button[normalize-space()='Știu']")))).click();
            if (i == 0) {
                // the same card shows the next formula
                wait.until(d -> d.findElements(By.cssSelector("[data-testid='formula-card-drill']")).stream()
                        .anyMatch(c -> !c.getText().contains(shown)));
            }
        }
        waitForText("Gata pe azi!");
        open("/fisa-formule");
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='formula-drill-link']"), "Repetă"));
    }

    @Test
    void theDoneTestsAreFilteredByNameAndStateAndProgressListsOnlyTheGradedOnes() {
        long stamp = System.nanoTime();
        String email = freshEmail("exteste");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        newClassmate(classId, "Elev Teste " + stamp, email, STUDENT_PASSWORD);
        ApiSeeder student = signedIn(email, STUDENT_PASSWORD);
        student.finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        // four marked at once (grile only), the fifth with a problem the teacher still has to grade
        String[] names = {"alfa", "beta", "gama", "delta"};
        for (String name : names) {
            long quizId = admin.createQuiz("E2E exersez " + stamp + " · " + name, classId, null, false, null);
            admin.addChoice(quizId, 0, "Cât face 1 + 1? (" + name + ")", "2", "3", null);
            admin.publish(quizId);
            student.takeAndSubmit(quizId, "2");
        }
        String waiting = "E2E exersez " + stamp + " · problema";
        long open = admin.createQuiz(waiting, classId, null, false, null);
        admin.addOpen(open, 0, "Demonstrează că 2 + 2 = 4.", 10);
        admin.publish(open);
        student.takeAndSubmit(open);

        login(email, STUDENT_PASSWORD);
        open("/quizzes");
        WebElement done = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='quizzes-done'] [data-testid='filter-bar']")));
        assertThat(doneTitles()).hasSize(5);

        // By name
        WebElement search = done.findElement(By.cssSelector("input[aria-label='Caută test']"));
        search.sendKeys("gama");
        wait.until(d -> doneTitles().size() == 1);
        assertThat(doneTitles().getFirst()).contains("gama");
        assertThat(done.getText()).contains("1 din 5");
        done.findElement(By.xpath(".//button[normalize-space()='Șterge filtrele']")).click();
        wait.until(d -> doneTitles().size() == 5);

        // By state: the one waiting for its grade, then none only practised
        Select state = new Select(done.findElement(By.cssSelector("select[aria-label='Stare']")));
        state.selectByVisibleText("Așteaptă nota");
        wait.until(d -> doneTitles().size() == 1);
        assertThat(doneTitles().getFirst()).contains(waiting);
        state.selectByVisibleText("Cu notă");
        wait.until(d -> doneTitles().size() == 4);
        assertThat(String.join("\n", doneTitles())).doesNotContain("problema");
        state.selectByVisibleText("Doar exersate");
        WebElement none = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[data-testid='no-matches']")));
        none.findElement(By.xpath(".//button[normalize-space()='Șterge filtrele']")).click();
        wait.until(d -> doneTitles().size() == 5);

        // Progresul meu: the four graded tests, not the one still waiting
        menuLink("Examen EN", "my-progress").click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/progress"));
        WebElement chart = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='progress-chart']")));
        wait.until(ExpectedConditions.textToBePresentInElement(chart, "delta"));
        assertThat(chart.getText()).contains("alfa", "beta", "gama", "delta").doesNotContain("problema");
    }

    // --- the pages ---

    /** A link of the side menu, its group opened first when it is folded. */
    private WebElement menuLink(String group, String testId) {
        By link = By.cssSelector("[data-testid='" + testId + "']");
        wait.until(ExpectedConditions.presenceOfElementLocated(link));
        if (driver.findElements(link).stream().noneMatch(WebElement::isDisplayed)) {
            wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                    "//*[@role='group' and @aria-label='" + group + "']/button[@aria-expanded='false']"))).click();
        }
        return wait.until(d -> d.findElements(link).stream().filter(WebElement::isDisplayed).findFirst().orElse(null));
    }

    /** The notebook's one mistake card. */
    private WebElement onlyMistake() {
        List<WebElement> cards = wait.until(ExpectedConditions.numberOfElementsToBe(
                By.cssSelector("[data-testid='mistake-card']"), 1));
        return cards.getFirst();
    }

    /** „Scrie o formulă” → name and LaTeX → „Salvează”. */
    private void writeFormula(String name, String latex) {
        clickText("Scrie o formulă");
        WebElement nameField = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("input[aria-label='Numele formulei']")));
        nameField.sendKeys(name);
        driver.findElement(By.cssSelector("textarea[aria-label='Formula']")).sendKeys(latex);
        driver.findElement(By.xpath("//button[normalize-space()='Salvează']")).click();
        waitForText("Formula e în fișă.");
        wait.until(d -> formulaNames().stream().anyMatch(n -> n.startsWith(name)));
    }

    /** The names on the formula sheet, top to bottom. */
    private List<String> formulaNames() {
        return driver.findElements(By.cssSelector("[data-testid='formula-entry'] p.font-medium")).stream()
                .map(WebElement::getText).toList();
    }

    /** The titles in „Teste date”, as shown. */
    private List<String> doneTitles() {
        return driver.findElements(By.cssSelector("[data-testid='quizzes-done'] [data-testid='quiz-card']")).stream()
                .map(WebElement::getText).toList();
    }
}
