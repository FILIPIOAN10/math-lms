package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.WindowType;
import org.openqa.selenium.interactions.Actions;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Lot 7 of the chat test guide, the small things: a test from a template, from pasted text and from the bank, and one
 * deleted; questions shuffled per student and the exits from a test counted for the teacher; a grade kept after the
 * grading tab is closed; „Elevi” filtered by name and class, a student's page, Ctrl+K and „Șterge elevul”; „Aspect”
 * and „Scrie pe ecran”. Every account is new (Mailpit); the classes are "E2E invitatie …", the tests "E2E unelte …"
 * (a template keeps its test's title), which deploy/dev-cleanup-e2e.sql removes. A deleted student stays as the app
 * leaves them: an anonymised account that can never sign in.
 */
class SmallThingsE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestMarunte1!";
    private static final String TEACHER_PASSWORD = "TestMarunte2!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aTestIsMadeFromATemplateFromPastedTextAndFromTheBankAndOneIsDeleted() {
        long stamp = System.nanoTime();
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        String teacher = newTeacher(classId, "Profesor Unelte " + stamp, TEACHER_PASSWORD);
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        String source = "E2E unelte " + stamp + " · sursa";
        String bankQuestion = "Cât face 4 + 4? (" + stamp + ")";
        long sourceId = author.createQuiz(source, classId, null, false, null);
        author.addChoice(sourceId, 0, bankQuestion, "8", "9", null);
        long emptyId = author.createQuiz("E2E unelte " + stamp + " · import", classId, null, false, null);

        // „Salvează ca șablon”, then „Test nou” → „Din șablon”: a new test with the template's question
        login(teacher, TEACHER_PASSWORD);
        open("/admin/quizzes");
        chooseFromMenu(source, "Salvează ca șablon");
        waitForText("e salvat ca șablon");
        clickText("Test nou");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//button[.//span[normalize-space()='Din șablon']]"))).click();
        WebElement template = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='own-templates']/li[.//span[normalize-space()='" + source + "']]")));
        template.findElement(By.cssSelector("input[type='radio']")).click();
        String fromTemplate = "E2E unelte " + stamp + " · din sablon";
        WebElement title = driver.findElement(By.id("template-title"));
        title.sendKeys(Keys.chord(Keys.CONTROL, "a"), fromTemplate);
        // the teacher's own template keeps its class: only the app's built-in ones ask for one
        assertThat(driver.findElements(By.id("template-class"))).isEmpty();
        clickText("Creează testul");
        wait.until(ExpectedConditions.urlMatches("/admin/quizzes/\\d+$"));
        waitForText(bankQuestion);
        assertThat(bodyText()).contains(fromTemplate);

        // „Importă din text” on the empty test: the preview counts, then both questions are in
        open("/admin/quizzes/" + emptyId);
        clickText("Importă din text");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("import-text"))).sendKeys(String.join("\n",
                "1. Cât face 10 - 3? (2p)", "a) 6", "*b) 7", "c) 8", "",
                "2. Explică de ce 2 + 2 = 4. (5p)", "R: Numărăm 2 și încă 2."));
        WebElement preview = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='import-preview']")));
        assertThat(preview.getText()).contains("2 întrebări: 1 grilă, 1 cu rezolvare · Total: 7 p", "grilă, 3 variante");
        clickText("Adaugă 2 întrebări");
        waitForText("Explică de ce 2 + 2 = 4.");
        assertThat(bodyText()).contains("Cât face 10 - 3?");

        // „Din bancă”: the source test's question, found by its words, copied to the end
        clickText("Din bancă");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("bank-q"))).sendKeys(String.valueOf(stamp));
        WebElement found = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='bank-items']/li[contains(normalize-space(.), '" + bankQuestion + "')]"
                        + "[contains(normalize-space(.), '" + source + "')]")));
        found.findElement(By.cssSelector("input[type='checkbox']")).click();
        clickText("Adaugă întrebarea");
        waitForText("O întrebare adăugată din bancă.");
        waitForText(bankQuestion);

        // „Șterge” from the list: asked first, then gone
        open("/admin/quizzes");
        waitForText(fromTemplate);
        chooseFromMenu(fromTemplate, "Șterge");
        WebElement yes = wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']")));
        assertThat(bodyText()).contains("Ștergi testul „" + fromTemplate + "”?");
        yes.click();
        wait.until(d -> !bodyText().contains(fromTemplate));
        assertThat(bodyText()).contains(source, "E2E unelte " + stamp + " · import");
    }

    @Test
    void shuffledQuestionsComeInAnotherOrderAndTheExitsFromTheTestAreCountedForTheTeacher() {
        long stamp = System.nanoTime();
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        String studentEmail = freshEmail("ordinea");
        String otherEmail = freshEmail("ordineb");
        newClassmate(classId, "Elev Ordine " + stamp, studentEmail, STUDENT_PASSWORD);
        newClassmate(classId, "Coleg Ordine " + stamp, otherEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Ordine " + stamp, TEACHER_PASSWORD);
        ApiSeeder student = signedIn(studentEmail, STUDENT_PASSWORD);
        student.finishTour();
        ApiSeeder other = signedIn(otherEmail, STUDENT_PASSWORD);
        other.finishTour();
        String title = "E2E unelte " + stamp + " · ordine";
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = author.createQuiz(title, classId, null, false, null);
        List<String> written = new ArrayList<>();
        for (int k = 1; k <= 6; k++) {
            String statement = "Întrebarea " + k + " din ordine " + stamp;
            author.addChoice(quizId, k - 1, statement, "da " + k, "nu " + k, null);
            written.add(statement);
        }

        // The teacher: „Amestecă întrebările” in the editor, then „Publică” counting the exits
        login(teacher, TEACHER_PASSWORD);
        open("/admin/quizzes/" + quizId);
        WebElement shuffle = wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//label[contains(normalize-space(.), 'Amestecă întrebările')]/input")));
        shuffle.click();
        wait.until(ExpectedConditions.elementSelectionStateToBe(shuffle, true));
        open("/admin/quizzes/" + quizId);
        wait.until(ExpectedConditions.elementSelectionStateToBe(By.xpath(
                "//label[contains(normalize-space(.), 'Amestecă întrebările')]/input"), true));
        clickText("Publică");
        WebElement assign = wait.until(ExpectedConditions.presenceOfElementLocated(By.xpath(
                "//*[@role='dialog']//label[contains(normalize-space(.), 'temă')]/input[@type='checkbox']")));
        if (assign.isSelected()) {
            assign.click();
        }
        byTestId("publish-track-focus").click();
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@role='dialog']//button[@type='submit' and normalize-space()='Publică']"))).click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='publish-track-focus']")));
        logout();

        // Two students, two orders: each a reordering of the teacher's, not both the teacher's own
        List<String> others = other.startedOrder(quizId);
        login(studentEmail, STUDENT_PASSWORD);
        open("/quizzes/" + quizId + "/take");
        byTestId("quiz-start").click();
        waitForText(written.getFirst());
        List<String> mine = shownOrder(written);
        assertThat(mine).containsExactlyInAnyOrderElementsOf(written);
        assertThat(others).containsExactlyInAnyOrderElementsOf(written);
        assertThat(mine.equals(written) && others.equals(written)).as("shuffled for at least one of them").isFalse();

        // Away from the test twice: the student is told, plainly
        leaveTheTab();
        leaveTheTab();
        waitForText("Ai ieșit din test de 2 ori. Profesorul vede câte ieșiri au fost la acest test.");
        new TakeQuizPage(driver, wait).submit();
        long attemptId = student.myAttempts(quizId).getFirst().get("attemptId").asLong();
        logout();

        // ...and the teacher sees it on the paper
        login(teacher, TEACHER_PASSWORD);
        open("/admin/grading?attempt=" + attemptId);
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='focus-lost-count']"),
                "A ieșit din test de 2 ori cât a lucrat."));
    }

    @Test
    void theGradeAndCommentOfAPaperStayWhenTheGradingTabIsClosed() {
        long stamp = System.nanoTime();
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        String studentEmail = freshEmail("corectura");
        newClassmate(classId, "Elev Corectura " + stamp, studentEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Corectura " + stamp, TEACHER_PASSWORD);
        ApiSeeder student = signedIn(studentEmail, STUDENT_PASSWORD);
        student.finishTour();
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = author.createQuiz("E2E unelte " + stamp + " · corectura", classId, null, false, null);
        author.addOpen(quizId, 0, "Demonstrează că 3 + 3 = 6.", 10);
        author.publish(quizId);
        long attemptId = student.takeAndSubmit(quizId);

        // 7 points and a comment, each saved by itself; the paper is not finalized
        login(teacher, TEACHER_PASSWORD);
        String paper = "/admin/grading?attempt=" + attemptId;
        open(paper);
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='grade-points-7']"))).click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='grade-status']"), "Salvat"));
        String note = "Bine, dar lipsește verificarea.";
        WebElement comment = driver.findElement(By.cssSelector("textarea[data-grading-comment]"));
        comment.sendKeys(note);
        comment.sendKeys(Keys.TAB);
        waitForText("✓ Comentariu salvat");

        // The tab closed, the paper opened again in a new one: both still there
        String closed = driver.getWindowHandle();
        driver.switchTo().newWindow(WindowType.TAB);
        String fresh = driver.getWindowHandle();
        driver.switchTo().window(closed).close();
        driver.switchTo().window(fresh);
        open(paper);
        wait.until(ExpectedConditions.attributeToBe(By.cssSelector("[data-testid='grade-points-7']"), "aria-checked", "true"));
        wait.until(ExpectedConditions.attributeToBe(By.cssSelector("textarea[data-grading-comment]"), "value", note));
        assertThat(driver.findElements(By.cssSelector("[data-testid='grade-finalize']"))).isNotEmpty();
    }

    @Test
    void theStudentListIsFilteredByNameAndClassCtrlKFindsAStudentAndOneIsDeleted() {
        long stamp = System.nanoTime();
        String classA = "E2E invitatie " + stamp;
        String classB = "E2E invitatie " + (stamp + 1);
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long a = admin.createClass(classA);
        long b = admin.createClass(classB);
        String one = "Elev Lista " + stamp + " Unu";
        String two = "Elev Lista " + stamp + " Doi";
        String three = "Elev Lista " + stamp + " Trei";
        String threeEmail = freshEmail("listatrei");
        newClassmate(a, one, freshEmail("listaunu"), STUDENT_PASSWORD);
        newClassmate(a, two, freshEmail("listadoi"), STUDENT_PASSWORD);
        newClassmate(b, three, threeEmail, STUDENT_PASSWORD);
        long threeId = admin.getUserIdForTest("STUDENT", threeEmail);

        // „Elevi”: by name, then by class
        login(ADMIN, PASSWORD);
        open("/admin/students");
        WebElement search = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("input[aria-label='Caută elev, email sau părinte']")));
        search.sendKeys(String.valueOf(stamp));
        wait.until(d -> studentsShown(stamp).size() == 3);
        new Select(driver.findElement(By.cssSelector("[data-testid='filter-bar'] select[aria-label='Clasa']")))
                .selectByVisibleText(classA);
        wait.until(d -> studentsShown(stamp).size() == 2);
        assertThat(studentsShown(stamp)).containsExactlyInAnyOrder(one, two);

        // A student's page, from the list
        driver.findElement(By.xpath("//a[normalize-space()='" + one + "']")).click();
        wait.until(ExpectedConditions.urlMatches("/admin/students/\\d+$"));
        // The name is still on screen from the list until the page loads: wait for the page's own "Clase" box
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='student-about']"), classA));
        assertThat(bodyText()).contains(one);

        // Ctrl+K: the third student by name, Enter → their page
        driver.findElement(By.tagName("body")).sendKeys(Keys.chord(Keys.CONTROL, "k"));
        WebElement box = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='command-palette'] input[role='combobox']")));
        box.sendKeys(three);
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='command-palette']//*[@role='option'][contains(normalize-space(.), '" + three + "')]")));
        box.sendKeys(Keys.ENTER);
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/admin/students/" + threeId));
        waitForText(three);

        // „Șterge elevul”: asked first; gone from the list and can no longer sign in
        open("/admin/students");
        wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("input[aria-label='Caută elev, email sau părinte']"))).sendKeys(String.valueOf(stamp));
        wait.until(d -> studentsShown(stamp).size() == 3);
        chooseFromMenu(three, "Șterge elevul");
        WebElement yes = wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']")));
        assertThat(bodyText()).contains("Ștergi elevul " + three + "?", "Nu se poate anula.");
        yes.click();
        waitForText(three + " a fost șters.");
        wait.until(d -> studentsShown(stamp).size() == 2);
        assertThatThrownBy(() -> signedIn(threeEmail, STUDENT_PASSWORD)).isInstanceOf(RuntimeException.class);
    }

    @Test
    void theStudentChoosesTheLookOfTheAppAndWritesAnAnswerOnTheScreen() {
        long stamp = System.nanoTime();
        String email = freshEmail("scris");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        newClassmate(classId, "Elev Scris " + stamp, email, STUDENT_PASSWORD);
        signedIn(email, STUDENT_PASSWORD).finishTour();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long quizId = admin.createQuiz("E2E unelte " + stamp + " · scris", classId, null, false, null);
        admin.addOpen(quizId, 0, "Arată că 5 + 5 = 10.", 10);
        admin.publish(quizId);

        // „Aspect”: dark, large text; still so after a reload (this browser keeps it)
        login(email, STUDENT_PASSWORD);
        open("/account");
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("input[aria-label='Întunecat']"))).click();
        driver.findElement(By.cssSelector("input[aria-label='Text Mare']")).click();
        wait.until(d -> htmlClass().contains("dark"));
        assertThat(textSize()).isEqualTo("large");
        open("/account");
        wait.until(ExpectedConditions.elementSelectionStateToBe(By.cssSelector("input[aria-label='Întunecat']"), true));
        assertThat(htmlClass()).contains("dark");
        assertThat(textSize()).isEqualTo("large");

        // „Scrie pe ecran”: a line drawn with the pen → „Gata” → one page of the answer
        open("/quizzes/" + quizId + "/take");
        byTestId("quiz-start").click();
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='item-ink']"))).click();
        WebElement canvas = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='ink-editor'] canvas:not([aria-hidden='true'])")));
        new Actions(driver).moveToElement(canvas, -60, -40).clickAndHold()
                .moveByOffset(40, 20).moveByOffset(40, 20).moveByOffset(40, -10).release().perform();
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='ink-done']"))).click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='ink-editor']")));
        WebElement page = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='item-photo-page'] img")));
        assertThat(page.getAttribute("alt")).startsWith("Pagina 1 a rezolvării");
        assertThat(driver.findElements(By.cssSelector("[data-testid='item-photo-page']"))).hasSize(1);
    }

    // --- the pages ---

    /** The questions of the running test, top to bottom, as the page lays them out. */
    private List<String> shownOrder(List<String> statements) {
        String text = bodyText();
        return statements.stream().filter(text::contains)
                .sorted(Comparator.comparingInt(text::indexOf)).toList();
    }

    /** The tab hidden and shown again, the way switching to another app does it. */
    private void leaveTheTab() {
        ((JavascriptExecutor) driver).executeScript(
                "for (const state of ['hidden', 'visible']) {"
                        + "  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });"
                        + "  document.dispatchEvent(new Event('visibilitychange'));"
                        + "}");
    }

    /** The names in the „Elevi” list that carry this test's stamp. */
    private List<String> studentsShown(long stamp) {
        return driver.findElements(By.cssSelector("a[href^='/admin/students/']")).stream()
                .map(WebElement::getText).filter(t -> t.contains(String.valueOf(stamp))).toList();
    }

    private String htmlClass() {
        return String.valueOf(driver.findElement(By.tagName("html")).getAttribute("class"));
    }

    private String textSize() {
        return driver.findElement(By.tagName("html")).getAttribute("data-text-size");
    }
}
