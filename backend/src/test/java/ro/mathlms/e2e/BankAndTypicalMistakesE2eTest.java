package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * „Banca de întrebări” as its own page (find a question, copy it into a draft, delete it and take it back) and
 * „Greșeli tipice” from end to end: the catalogue, the tag on a wrong option, who makes it in the class, the homework
 * on it, and what the student reads. Every account is new (Mailpit); the mistake is taken out of the shared catalogue
 * at the end.
 */
class BankAndTypicalMistakesE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestCapcane1!";
    private static final String TEACHER_PASSWORD = "TestCapcane2!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aQuestionFromTheBankIsCopiedIntoADraftAndADeletedOneComesBack() {
        long stamp = System.nanoTime();
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        String teacher = newTeacher(classId, "Profesor Banca " + stamp, TEACHER_PASSWORD);
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        String question = "Cât face 6 + 1? (" + stamp + ")";
        long source = author.createQuiz("E2E unelte " + stamp + " · sursa", classId, null, false, null);
        author.addChoice(source, 0, question, "7", "8", null);
        author.addChoice(source, 1, "Cât face 9 - 4?", "5", "6", null);
        String draftTitle = "E2E unelte " + stamp + " · ciorna";
        long draft = author.createQuiz(draftTitle, classId, null, false, null);

        login(teacher, TEACHER_PASSWORD);
        open("/admin/question-bank");
        find(stamp);
        bankRow(question).findElement(By.cssSelector("input[type='checkbox']")).click();
        Select target = new Select(wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("bank-target"))));
        target.selectByVisibleText(draftTitle);
        clickText("Adaugă");
        waitForText("O întrebare adăugată în „" + draftTitle + "”.");
        clickText("Deschide testul");
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/admin/quizzes/" + draft));
        waitForText(question);
        assertThat(author.quiz(source).get("items")).hasSize(2); // a copy: the source keeps its own

        // Deleted from the bank after one question, back with „Anulează”
        open("/admin/question-bank");
        find(stamp);
        wait.until(d -> bankRows(question) == 2);
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector(
                "input[aria-label='Bifează întrebarea din „" + draftTitle + "”']"))).click();
        clickText("Șterge");
        WebElement yes = byTestId("confirm-yes");
        assertThat(bodyText()).contains("Ștergi 1 întrebare?");
        yes.click();
        waitForText("O întrebare ștearsă.");
        wait.until(d -> bankRows(question) == 1);
        assertThat(author.quiz(draft).get("items")).isEmpty();
        clickText("Anulează");
        wait.until(d -> bankRows(question) == 2);
        assertThat(author.quiz(draft).get("items")).hasSize(1);
    }

    @Test
    void aTypicalMistakeIsTaggedFollowedInTheClassGivenAsHomeworkAndReadByTheStudent() {
        long stamp = System.nanoTime();
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        String teacher = newTeacher(classId, "Profesor Capcane " + stamp, TEACHER_PASSWORD);
        String student = "Elev Capcana " + stamp;
        String email = freshEmail("capcana");
        newClassmate(classId, student, email, STUDENT_PASSWORD);
        ApiSeeder elev = signedIn(email, STUDENT_PASSWORD);
        elev.finishTour();
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = author.createQuiz("E2E unelte " + stamp, classId, null, false, 1);
        author.addChoice(quizId, 0, "Cât face 2 + 3 · 4?", "14", "20", null);
        author.publish(quizId);
        elev.takeAndSubmit(quizId, "20");

        // The catalogue: a mistake written, then reworded
        String mistake = "Adună înainte de înmulțire " + stamp;
        login(teacher, TEACHER_PASSWORD);
        open("/admin/greseli-tipice");
        clickText("Adaugă o greșeală");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("mname"))).sendKeys(mistake);
        clickText("Salvează");
        waitForText("Am salvat „" + mistake + "”.");
        menuOf(mistake, "Schimbă");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("mexplanation")))
                .sendKeys("Întâi înmulțirea, apoi adunarea.");
        clickText("Salvează");
        waitForText("Întâi înmulțirea, apoi adunarea.");
        assertThat(inCatalogue(mistake).getText()).contains("nicio variantă etichetată");

        // On the test's statistics: the wrong option the student chose hides it
        open("/admin/quizzes/" + quizId + "/stats?vezi=intrebari");
        Select tag = new Select(byTestId("misconception-tag"));
        tag.selectByVisibleText(mistake);
        open("/admin/greseli-tipice");
        waitForText(mistake);
        wait.until(d -> inCatalogue(mistake).getText().contains("la 1 variantă"));

        // The class: who makes it, and homework on it for them
        open("/admin/classes/" + classId + "/mastery");
        WebElement inClass = byTestId("class-misconceptions");
        assertThat(inClass.getText()).contains(mistake, student);
        clickText("Temă pe greșeala asta");
        waitForText("Temă pe o greșeală tipică");
        clickText("Dă tema (1 elev)");
        waitForText("Am dat tema pe „" + mistake + "”");
        assertThat(elev.myHomeworkQuizIds()).hasSize(1);
        logout();

        // The student: what to know instead, in the mistake notebook
        login(email, STUDENT_PASSWORD);
        open("/caiet-greseli");
        assertThat(byTestId("typical-mistakes").getText()).contains(mistake, "Întâi înmulțirea, apoi adunarea.");
        logout();

        // Out of the catalogue again: the question says the tag goes too
        login(teacher, TEACHER_PASSWORD);
        open("/admin/greseli-tipice");
        waitForText(mistake);
        menuOf(mistake, "Șterge");
        WebElement yes = byTestId("confirm-yes");
        assertThat(bodyText()).contains("Ștergi „" + mistake + "” din catalog?", "Explicațiile scrise la ele rămân.");
        yes.click();
        waitForText("Am șters „" + mistake + "”.");
        assertThat(author.send("GET", "/api/admin/misconceptions", null).toString()).doesNotContain(mistake);
    }

    private void find(long stamp) {
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("bank-q"))).sendKeys(String.valueOf(stamp));
    }

    private WebElement bankRow(String question) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(bankRowsWith(question)));
    }

    private int bankRows(String question) {
        return driver.findElements(bankRowsWith(question)).size();
    }

    private static By bankRowsWith(String question) {
        return By.xpath("//*[@data-testid='bank-items']/li[contains(normalize-space(.), '" + question + "')]");
    }

    private WebElement inCatalogue(String mistake) {
        return driver.findElement(By.xpath("//*[@data-testid='misconceptions']/div[contains(normalize-space(.), '" + mistake + "')]"));
    }

    private void menuOf(String mistake, String item) {
        wait.until(ExpectedConditions.elementToBeClickable(
                By.cssSelector("button[aria-label='Acțiuni pentru " + mistake + "']"))).click();
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='menuitem' and normalize-space()='" + item + "']"))).click();
    }
}
