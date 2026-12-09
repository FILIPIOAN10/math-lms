package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.interactions.Actions;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import java.io.IOException;
import java.net.URI;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The manual test guide's whole path in one run, as a class starts: every account is made on the way, through its
 * invite link and the confirmation email (Mailpit).
 * <ol>
 *   <li>The teacher makes a class on Clase and its link ("Invită elevi").</li>
 *   <li>A student signs up with the link, confirms the email and meets the first-visit tour.</li>
 *   <li>The teacher invites the student's parent from Elevi.</li>
 *   <li>The parent signs up with that link and finds the child on Acasă.</li>
 *   <li>The teacher makes a test from scratch (a grilă, a numeric answer, a question solved on paper) and publishes
 *       it as homework for the class.</li>
 *   <li>The student finds it under "De făcut" and hands it in with a photo; what marks itself counts at once.</li>
 *   <li>The teacher goes from Acasă's "Lucrări de corectat" to the paper, gives its points and a comment, finalizes.</li>
 *   <li>The student's bell says the grade is ready and opens the result, comment included.</li>
 *   <li>The parent's bell and Acasă show the grade, and the child's page opens the paper, comment included.</li>
 *   <li>The student asks the teacher about a question of the paper, the teacher answers in Mesaje, and each one's
 *       message says "Văzut" once the other has read it.</li>
 * </ol>
 * Its class ("E2E clasa …"), test ("E2E traseu …") and accounts go with deploy/dev-cleanup-e2e.sql. Needs Mailpit.
 */
class TeacherStudentParentJourneyE2eTest extends E2eBase {

    private static final String NEW_STUDENT = "Elev Traseu";
    private static final String NEW_PARENT = "Parinte Traseu";
    private static final String STUDENT_PASSWORD = "TestElev1!";
    private static final String PARENT_PASSWORD = "TestParinte1!";
    /** The question solved on paper: its words find it on the result and over the conversation about it. */
    private static final String PAPER_QUESTION = "Un dreptunghi are laturile de 6 cm și 8 cm. Calculează-i diagonala.";
    private static final By DIALOG = By.cssSelector("[role='dialog']");

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aClassLinkLeadsToAGradeTheParentSeesAndAQuestionTheTeacherAnswers() throws IOException {
        long stamp = System.nanoTime();
        String className = "E2E clasa " + stamp;
        String quizTitle = "E2E traseu " + stamp;
        String studentEmail = freshEmail("traseuelev");
        String parentEmail = freshEmail("traseuparinte");
        String comment = "Rezolvare bună, lipsește unitatea de măsură.";

        // 1. Teacher: Clase -> "Adaugă clasă", then the class's "Invită elevi" -> a new link
        login(ADMIN, PASSWORD);
        open("/admin/content");
        clickText("Adaugă clasă");
        typeInto("name", className);
        clickText("Salvează");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//p[normalize-space()='" + className + "']/ancestor::*[contains(@class,'justify-between')][1]"
                        + "//button[normalize-space()='Invită elevi']"))).click();
        clickText("Generează link nou");
        WebElement links = byTestId("class-invites");
        wait.until(ExpectedConditions.textToBePresentInElement(links, "Folosit 0"));
        String classLink = links.findElement(By.cssSelector("input")).getDomProperty("value");
        String studentSignUp = "/register?" + URI.create(classLink).getQuery(); // the dev base URL may differ from BASE_URL
        logout();

        // 2. Student: the link -> the sign-up -> the confirmation email -> Acasă, where the first-visit tour starts
        open(studentSignUp);
        assertThat(byTestId("invite-headline").getText()).isEqualTo("Te alături clasei " + className);
        fillSignUp(NEW_STUDENT, studentEmail, STUDENT_PASSWORD, STUDENT_PASSWORD);
        confirmEmail(studentEmail);
        login(studentEmail, STUDENT_PASSWORD);
        assertThat(byTestId("welcome").getText()).contains(NEW_STUDENT);
        skipTheFirstVisitTour();
        logout();

        // 3. Teacher: Elevi -> the student's row -> "Invită părintele" -> a link for that child's parent
        ApiSeeder api = new ApiSeeder(API_URL);
        api.login(ADMIN, PASSWORD);
        long studentId = api.getUserIdForTest("STUDENT", studentEmail);
        login(ADMIN, PASSWORD);
        open("/admin/students");
        By search = By.cssSelector("input[type='search'][aria-label='Caută elev, email sau părinte']");
        By studentRow = By.xpath("//tr[.//a[normalize-space()='" + NEW_STUDENT + "']]");
        wait.until(d -> !d.findElements(search).isEmpty() || !d.findElements(studentRow).isEmpty());
        // From five students on, the list has a search: narrowed to this one by the address
        driver.findElements(search).forEach(box -> box.sendKeys(studentEmail));
        wait.until(ExpectedConditions.visibilityOfElementLocated(studentRow));
        // A row with no parent shows "Adaugă părinte", with "Invită părintele" behind it (while no parent account
        // exists at all, "Invită părintele" is the button itself)
        for (WebElement add : driver.findElements(By.cssSelector("button[aria-label='Adaugă un părinte pentru " + NEW_STUDENT + "']"))) {
            if (add.isDisplayed()) {
                add.click();
            }
        }
        byTestId("parent-invite-" + studentId).click();
        String parentSignUp = pathOf(field("Link pentru părintele lui " + NEW_STUDENT).getDomProperty("value"));
        logout();

        // 4. Parent: the link -> the sign-up -> the confirmation email -> Acasă shows the child
        open(parentSignUp);
        assertThat(byTestId("invite-headline").getText()).isEqualTo("Cont de părinte");
        fillSignUp(NEW_PARENT, parentEmail, PARENT_PASSWORD, PARENT_PASSWORD);
        confirmEmail(parentEmail);
        login(parentEmail, PARENT_PASSWORD);
        skipTheFirstVisitTour();
        wait.until(ExpectedConditions.visibilityOfElementLocated(childCard()));
        assertThat(driver.findElements(By.cssSelector("[data-testid='child-card']"))).hasSize(1);
        logout();

        // 5. Teacher: Teste -> "Test nou" -> "Test gol" for the class; a grilă (2 p), a numeric answer (3 p) and a
        // question solved on paper (5 p); then "Publică" gives it as homework too
        login(ADMIN, PASSWORD);
        open("/admin/quizzes");
        clickText("Test nou");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//button[span[normalize-space()='Test gol']]"))).click();
        typeInto("qtitle", quizTitle);
        wait.until(ExpectedConditions.presenceOfElementLocated(
                By.xpath("//select[@id='qclass']/option[normalize-space()='" + className + "']")));
        new Select(driver.findElement(By.id("qclass"))).selectByVisibleText(className);
        clickText("Salvează");
        wait.until(ExpectedConditions.urlMatches("/admin/quizzes/\\d+$"));
        byTestId("quiz-total");

        clickText("Adaugă întrebare");
        typeInto("istatement", "Cât face 2 + 3?");
        typeInto("ioption-0", "patru");
        typeInto("ioption-1", "cinci");
        typeInto("ioption-2", "șase");
        typeInto("ioption-3", "șapte");
        driver.findElement(By.cssSelector("[aria-label='Varianta b) corectă']")).click();
        typeInto("ipoints", "2");
        saveQuestion();

        clickText("Adaugă întrebare");
        new Select(driver.findElement(By.id("itype"))).selectByValue("NUMERIC");
        typeInto("istatement", "Cât face 0,5 + 0,25? Scrie rezultatul ca fracție.");
        typeInto("inumeric", "3/4");
        typeInto("ipoints", "3");
        saveQuestion();

        clickText("Adaugă întrebare");
        new Select(driver.findElement(By.id("itype"))).selectByValue("OPEN");
        typeInto("istatement", PAPER_QUESTION);
        // Leaving the statement typesets it and drops its live preview, which moves the dialog: let it settle first
        driver.findElement(By.id("istatement")).sendKeys(Keys.TAB);
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("button#istatement")));
        typeInto("ipoints", "5");
        saveQuestion();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='quiz-total']"), "Total: 10 p"));
        assertThat(byTestId("quiz-total").getText()).contains("3 întrebări");

        clickText("Publică");
        clickText("Publică și dă tema");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[role='status']"), "✓"));
        logout();

        // 6. Student: the homework under "De făcut" on Acasă, then from "Testele mele": the grilă, the number, the photo
        login(studentEmail, STUDENT_PASSWORD);
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='assignments']"), quizTitle));
        assertThat(driver.findElement(By.xpath(
                "//*[@data-testid='assignment-card'][contains(normalize-space(.), '" + quizTitle + "')]")).getText())
                .contains(className).contains("Începe");
        new StudentQuizzesPage(driver, wait).openQuiz(quizTitle);
        TakeQuizPage take = new TakeQuizPage(driver, wait);
        take.start();
        take.choose("cinci");
        byTestId("item-number").sendKeys("3/4");
        take.uploadPhoto(samplePng());
        take.submit();
        ResultPage result = new ResultPage(driver, wait);
        result.waitUntilAwaitingGrading(5); // 2 + 3 marked at once; the 5 p on paper wait for the teacher
        String resultPath = URI.create(driver.getCurrentUrl()).getPath();
        logout();

        // 7. Teacher: Acasă's "Lucrări de corectat" -> Corectură -> the paper: 4 of 5 p and a comment -> finalized
        login(ADMIN, PASSWORD);
        WebElement toGrade = byTestId("tile-grading");
        assertThat(toGrade.getText()).contains("Lucrări de corectat");
        assertThat(toGrade.getDomAttribute("data-pressing")).as("papers are waiting").isEqualTo("true");
        toGrade.click();
        wait.until(ExpectedConditions.urlContains("/admin/grading"));
        GradingPage grading = new GradingPage(driver, wait);
        grading.openAttempt(NEW_STUDENT, quizTitle);
        grading.givePoints(4);
        field("Comentariu pentru toată lucrarea (opțional)").sendKeys(comment, Keys.TAB);
        waitForText("✓ Comentariu salvat");
        grading.finalizeGrade();
        // Out of "De corectat", under "Notate"
        By paperRow = By.xpath("//*[@data-testid='attempt-row'][contains(normalize-space(.), '" + quizTitle + "')]");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(paperRow));
        new Select(wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("select[aria-label='Ce lucrări arăți']")))).selectByValue("GRADED");
        waitForText(quizTitle);
        logout();

        // 8. Student: a count next to "Testele mele" and the bell; its notice opens the result: 9 of 10 p, the comment
        login(studentEmail, STUDENT_PASSWORD);
        wait.until(ExpectedConditions.textMatches(By.cssSelector("nav a[href='/quizzes']"), Pattern.compile("\\d")));
        openBell();
        WebElement gradeReady = notice("Nota e gata: " + quizTitle);
        assertThat(gradeReady.getText()).contains("Ai primit 9 p din 10.");
        gradeReady.click();
        wait.until(ExpectedConditions.urlContains(resultPath));
        assertThat(result.finalScore()).contains("9").contains("10");
        assertThat(byTestId("teacher-comment").getText()).contains(comment);
        logout();

        // 9. Parent: the bell, "Ultima notă" on Acasă, then "Vezi detalii" -> the test -> the paper with the comment
        login(parentEmail, PARENT_PASSWORD);
        openBell();
        assertThat(notice(NEW_STUDENT + " are nota la " + quizTitle).getText()).contains("9 p din 10.");
        new Actions(driver).sendKeys(Keys.ESCAPE).perform();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[role='menuitem']")));
        WebElement child = wait.until(ExpectedConditions.visibilityOfElementLocated(childCard()));
        wait.until(ExpectedConditions.textToBePresentInElement(child, quizTitle));
        assertThat(child.getText()).contains("Ultima notă");
        child.findElement(By.xpath(".//a[normalize-space()='Vezi detalii']")).click();
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@data-testid='child-attempt'][contains(normalize-space(.), '" + quizTitle + "')]//a"))).click();
        waitForText("Răspunsul elevului");
        assertThat(byTestId("teacher-comment").getText()).contains(comment);
        logout();

        // 10. Student: "Întreabă profesorul despre această întrebare" on the paper question -> a conversation about it
        String question = "De ce am primit 4 puncte din 5 la problema cu diagonala?";
        String answer = "Ai calculat corect, dar ai uitat unitatea de măsură: 10 cm.";
        login(studentEmail, STUDENT_PASSWORD);
        open(resultPath);
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@data-verdict][contains(normalize-space(.), '" + PAPER_QUESTION + "')]"
                        + "//button[normalize-space()='Întreabă profesorul despre această întrebare']"))).click();
        wait.until(ExpectedConditions.urlMatches("/mesaje/\\d+$"));
        String conversation = URI.create(driver.getCurrentUrl()).getPath();
        send(question);
        logout();

        // Teacher: Mesaje -> the newest conversation is about the paper; answered there
        login(ADMIN, PASSWORD);
        open("/mesaje");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "(//li//button[contains(normalize-space(.), '" + NEW_STUDENT + "') and contains(normalize-space(.), 'Despre lucrare')])[1]")))
                .click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + conversation));
        wait.until(ExpectedConditions.visibilityOfElementLocated(message(question)));
        assertThat(bodyText()).contains("Întrebarea din lucrare").contains(PAPER_QUESTION);
        send(answer);
        logout();

        // Student: an unread count next to "Mesaje", the answer, and "Văzut" under the question the teacher read
        login(studentEmail, STUDENT_PASSWORD);
        wait.until(ExpectedConditions.textMatches(By.cssSelector("nav a[href='/mesaje']"), Pattern.compile("\\d")));
        open("/mesaje");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//li//button[contains(normalize-space(.), 'Despre lucrare')]"))).click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + conversation));
        wait.until(ExpectedConditions.visibilityOfElementLocated(message(answer)));
        assertThat(driver.findElement(message(question)).getText()).contains("Văzut");
        logout();

        // Teacher: "Văzut" under the answer, now that the student has read it
        login(ADMIN, PASSWORD);
        open(conversation);
        wait.until(ExpectedConditions.textToBePresentInElementLocated(message(answer), "Văzut"));
    }

    // --- helpers ---

    private void typeInto(String id, String text) {
        WebElement input = wait.until(ExpectedConditions.visibilityOfElementLocated(By.id(id)));
        input.sendKeys(Keys.chord(Keys.CONTROL, "a"), Keys.DELETE);
        input.sendKeys(text);
    }

    /** After the sign-up: the link in the confirmation email makes the account active. */
    private void confirmEmail(String email) {
        waitForText("Deschide-l și contul tău e gata — te poți conecta imediat.");
        open(pathOf(Mailbox.linkTo(email, "/verify-email")));
        waitForText("Emailul tău a fost confirmat și contul e activ. Te poți conecta.");
    }

    /** A new account's first visit starts the tour by itself; "Sari peste" puts it away for good. */
    private void skipTheFirstVisitTour() {
        byTestId("guided-tour").findElement(By.xpath(".//button[normalize-space()='Sari peste']")).click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='guided-tour']")));
    }

    /** The question dialog's own "Salvează", then the dialog is gone. */
    private void saveQuestion() {
        driver.findElement(DIALOG).findElement(By.xpath(".//button[@type='submit' and normalize-space()='Salvează']")).click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(DIALOG));
    }

    /** The parent's card of the child on Acasă. */
    private static By childCard() {
        return By.xpath("//*[@data-testid='child-card'][contains(normalize-space(.), '" + NEW_STUDENT + "')]");
    }

    /** The bell of the visible menu (the phone's top bar has its own), once it counts something unread. */
    private void openBell() {
        WebElement bell = wait.until(d -> d.findElements(By.cssSelector("[data-testid='notification-bell']")).stream()
                .filter(WebElement::isDisplayed)
                .filter(b -> String.valueOf(b.getDomAttribute("aria-label")).startsWith("Notificări, "))
                .findFirst()
                .orElse(null));
        bell.click();
    }

    /** A notice in the open bell, by its title. */
    private WebElement notice(String title) {
        return wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//*[@role='menuitem'][contains(normalize-space(.), '" + title + "')]")));
    }

    /** Writes in the open conversation and waits for the message to show in it. */
    private void send(String text) {
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("textarea[aria-label='Scrie un mesaj']"))).sendKeys(text);
        clickText("Trimite");
        wait.until(ExpectedConditions.visibilityOfElementLocated(message(text)));
    }

    private static By message(String text) {
        return By.xpath("//article[contains(normalize-space(.), '" + text + "')]");
    }
}
