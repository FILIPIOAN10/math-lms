package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.io.IOException;
import java.nio.file.Path;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 2 of the chat test guide, Comunicare: the teacher writes to a student and to a parent with a picture attached;
 * „Primește mesaje de la părinți” decides whether a parent can write to the teacher; an announcement with a date
 * reaches the student and the parent („Am citit”, „citit de … din …”) and shows in their Calendar; „De ce am greșit?”
 * goes from the student to the teacher's Acasă and Statistici and the explanation comes back; a parent with two
 * children sees both, and no other child. Every account is new (Mailpit); the classes are "E2E invitatie …" and the
 * tests "E2E comunicare …", which deploy/dev-cleanup-e2e.sql removes with their messages and announcements.
 */
class CommunicationE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestMesaj1!";
    private static final String PARENT_PASSWORD = "TestMesaj2!";
    private static final String TEACHER_PASSWORD = "TestMesaj3!";
    /** What a datetime-local field holds: local date and time, whole minutes. */
    private static final DateTimeFormatter LOCAL_INPUT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm");
    private static final By MESSAGE_BOX = By.cssSelector("textarea[aria-label='Scrie un mesaj']");
    private static final By CONTACTS = By.cssSelector("[aria-label='Alege destinatarul']");

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void theTeacherWritesToAStudentAndToAParentWithAPictureThatEachOfThemSees() throws IOException {
        long stamp = System.nanoTime();
        String student = "Elev Mesaje " + stamp;
        String parent = "Parinte Mesaje " + stamp;
        String teacherName = "Profesor Mesaje " + stamp;
        String studentEmail = freshEmail("elevmesaje");
        String parentEmail = freshEmail("parintemesaje");
        long classId = newStudent(student, studentEmail, STUDENT_PASSWORD);
        newParent(studentEmail, parent, parentEmail, PARENT_PASSWORD);
        String teacher = newTeacher(classId, teacherName, TEACHER_PASSWORD);
        pastTheTour(studentEmail, STUDENT_PASSWORD);
        pastTheTour(parentEmail, PARENT_PASSWORD);
        Path picture = samplePng();
        String toStudent = "Ai lucrat frumos la fracții, " + stamp + ".";
        String toParent = "Vă trimit fișa de lucru, " + stamp + ".";

        // "Mesaj nou" offers the student and the parent; each message goes with the picture
        login(teacher, TEACHER_PASSWORD);
        open("/mesaje");
        newConversationWith(student, "Elev");
        sendWithPicture(toStudent, picture);
        newConversationWith(parent, "Părinte");
        sendWithPicture(toParent, picture);
        logout();

        // Each of them finds the conversation with the teacher, the text and the picture itself
        login(studentEmail, STUDENT_PASSWORD);
        openConversationWith(teacherName);
        assertPictureLoads(toStudent);
        logout();

        login(parentEmail, PARENT_PASSWORD);
        openConversationWith(teacherName);
        assertPictureLoads(toParent);
    }

    @Test
    void aParentReachesTheTeacherOnlyWhileTheTeacherTakesMessagesFromParents() {
        long stamp = System.nanoTime();
        String student = "Elev Setare " + stamp;
        String parent = "Parinte Setare " + stamp;
        String teacherName = "Profesor Setare " + stamp;
        String studentEmail = freshEmail("elevsetare");
        String parentEmail = freshEmail("parintesetare");
        long classId = newStudent(student, studentEmail, STUDENT_PASSWORD);
        newParent(studentEmail, parent, parentEmail, PARENT_PASSWORD);
        String teacher = newTeacher(classId, teacherName, TEACHER_PASSWORD);
        pastTheTour(parentEmail, PARENT_PASSWORD);
        String first = "Bună ziua, are temă de recuperat? " + stamp;
        String again = "Am înțeles, mulțumesc. " + stamp;

        // On by default: the parent writes to the teacher
        login(parentEmail, PARENT_PASSWORD);
        open("/mesaje");
        newConversationWith(teacherName, "Profesor");
        send(first);
        String conversation = driver.getCurrentUrl();
        logout();

        // The teacher turns it off in Contul meu: from then on "Mesaj nou" offers them no parent either
        login(teacher, TEACHER_PASSWORD);
        open("/account");
        WebElement fromParents = parentMessagesBox();
        assertThat(fromParents.isSelected()).as("on for a new teacher").isTrue();
        fromParents.click();
        saveMessagingSettings();
        open("/mesaje");
        clickText("Mesaj nou");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(CONTACTS, student));
        assertThat(driver.findElement(CONTACTS).getText()).doesNotContain(parent);
        logout();

        // The parent can no longer start a conversation, and is told why in the one they have
        login(parentEmail, PARENT_PASSWORD);
        open("/mesaje");
        clickText("Mesaj nou");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(CONTACTS, "Nu ai încă persoane disponibile pentru mesaje."));
        driver.get(conversation);
        wait.until(ExpectedConditions.visibilityOfElementLocated(message(first)));
        wait.until(ExpectedConditions.elementToBeClickable(MESSAGE_BOX)).sendKeys(again);
        clickText("Trimite");
        waitForText("Profesorul nu primește acum mesaje de la părinți.");
        assertThat(driver.findElements(message(again))).isEmpty();
        logout();

        // Back on: the parent's message goes through
        login(teacher, TEACHER_PASSWORD);
        open("/account");
        parentMessagesBox().click();
        saveMessagingSettings();
        logout();

        login(parentEmail, PARENT_PASSWORD);
        driver.get(conversation);
        wait.until(ExpectedConditions.visibilityOfElementLocated(message(first)));
        send(again);
    }

    @Test
    void anAnnouncementWithADateReachesTheStudentAndTheParentWhoMarkItReadAndItShowsInTheirCalendar() {
        long stamp = System.nanoTime();
        String student = "Elev Anunt " + stamp;
        String studentEmail = freshEmail("elevanunt");
        String parentEmail = freshEmail("parinteanunt");
        long classId = newStudent(student, studentEmail, STUDENT_PASSWORD);
        newParent(studentEmail, "Parinte Anunt " + stamp, parentEmail, PARENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Anunt " + stamp, TEACHER_PASSWORD);
        pastTheTour(studentEmail, STUDENT_PASSWORD);
        pastTheTour(parentEmail, PARENT_PASSWORD);
        String text = "Joi avem test din fracții " + stamp + ".";
        // Today, so the calendar opens on it: an announcement's date may be past or future
        LocalDateTime eventAt = LocalDate.now().atTime(12, 0);

        login(teacher, TEACHER_PASSWORD);
        open("/admin/classes/" + classId);
        WebElement board = byTestId("class-announcements");
        board.findElement(By.xpath(".//button[normalize-space()='Anunț nou']")).click();
        field("Textul anunțului").sendKeys(text);
        setDateTime(field("Data evenimentului (opțional)"), eventAt);
        clickText("Trimite anunțul");
        waitForText("Anunțul a fost trimis clasei.");
        WebElement sent = wait.until(ExpectedConditions.visibilityOfElementLocated(announcementOf("teacher-announcement", text)));
        assertThat(sent.getText()).contains("în calendar: " + shown(eventAt));
        assertThat(sent.findElement(By.cssSelector("[data-testid='read-count']")).getText()).isEqualTo("citit de 0 din 2");
        logout();

        // The student and the parent: on Acasă with its date, „Am citit”, and in the calendar on that day
        login(studentEmail, STUDENT_PASSWORD);
        readOnAcasa(text, eventAt);
        inTheCalendar("Anunț: " + text);
        logout();

        login(parentEmail, PARENT_PASSWORD);
        readOnAcasa(text, eventAt);
        inTheCalendar(student + " · Anunț: " + text);
        logout();

        login(teacher, TEACHER_PASSWORD);
        open("/admin/classes/" + classId);
        WebElement readBy = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                announcementPath("teacher-announcement", text) + "//*[@data-testid='read-count']")));
        assertThat(readBy.getText()).isEqualTo("citit de 2 din 2");
    }

    @Test
    void anAnnouncementGoesByEmailToTheStudentAndTheParentOnlyWhenTheTeacherTicksIt() {
        long stamp = System.nanoTime();
        String teacherName = "Profesor Email " + stamp;
        String studentEmail = freshEmail("elevemail");
        String parentEmail = freshEmail("parinteemail");
        long classId = newStudent("Elev Email " + stamp, studentEmail, STUDENT_PASSWORD);
        newParent(studentEmail, "Parinte Email " + stamp, parentEmail, PARENT_PASSWORD);
        String teacher = newTeacher(classId, teacherName, TEACHER_PASSWORD);
        pastTheTour(parentEmail, PARENT_PASSWORD);
        String onlyInTheApp = "Fișa e la clasă " + stamp + ".";
        String alsoByEmail = "Mâine începem la ora 9 " + stamp + ".";

        login(teacher, TEACHER_PASSWORD);
        announce(classId, onlyInTheApp, false);
        announce(classId, alsoByEmail, true);
        String className = wait.until(d -> d.findElement(By.tagName("h1")).getText());
        logout();

        for (String reader : List.of(studentEmail, parentEmail)) {
            Mailbox.Email email = Mailbox.email(reader, "Anunț nou · " + className, alsoByEmail);
            assertThat(email.text()).contains(teacherName + " a scris clasei " + className);
            assertThat(Mailbox.emails(reader)).extracting(Mailbox.Email::text).noneMatch(text -> text.contains(onlyInTheApp));
        }

        // Its link, opened signed out: the login, then the announcements, with both of them
        open(Mailbox.email(parentEmail, "Anunț nou · " + className, alsoByEmail).linkTo("/anunturi"));
        wait.until(ExpectedConditions.urlContains("/login"));
        submitLogin(parentEmail, PARENT_PASSWORD);
        wait.until(ExpectedConditions.urlContains("/anunturi"));
        wait.until(ExpectedConditions.visibilityOfElementLocated(announcementOf("announcement", alsoByEmail)));
        assertThat(driver.findElements(announcementOf("announcement", onlyInTheApp))).hasSize(1);
    }

    /** The teacher, on the class's page: a new announcement, by email too or only in the app. */
    private void announce(long classId, String text, boolean byEmail) {
        open("/admin/classes/" + classId);
        byTestId("class-announcements").findElement(By.xpath(".//button[normalize-space()='Anunț nou']")).click();
        field("Textul anunțului").sendKeys(text);
        if (byEmail) {
            clickLabel("Trimite și pe email");
        }
        clickText("Trimite anunțul");
        wait.until(ExpectedConditions.visibilityOfElementLocated(announcementOf("teacher-announcement", text)));
    }

    @Test
    void deCeAmGresitGoesFromTheStudentToTheTeacherAndTheExplanationComesBack() {
        long stamp = System.nanoTime();
        String studentEmail = freshEmail("elevdece");
        long classId = newStudent("Elev Intreaba " + stamp, studentEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Explica " + stamp, TEACHER_PASSWORD);
        String title = "E2E comunicare " + stamp;
        // The teacher's own test with one attempt: once it is handed in, the key (and the question) are open
        ApiSeeder teacherApi = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = teacherApi.createQuiz(title, classId, null, false, 1);
        teacherApi.addChoice(quizId, 0, "Cât face $2+2$?", "patru", "cinci", null);
        teacherApi.publish(quizId);
        ApiSeeder student = signedIn(studentEmail, STUDENT_PASSWORD);
        long attemptId = student.takeAndSubmit(quizId, "cinci");
        pastTheTour(studentEmail, STUDENT_PASSWORD);
        String explanation = "Ai adunat 2 cu 3 în loc de 2 cu 2. " + stamp;

        login(studentEmail, STUDENT_PASSWORD);
        open("/quizzes/attempts/" + attemptId + "/result");
        // The button is off the page for now (frontend lib/inWork), so the question goes through the API
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.tagName("body"), "Răspunsul tău:"));
        assertThat(bodyText()).doesNotContain("De ce am greșit?");
        long itemId = student.send("GET", "/api/quiz/attempts/" + attemptId + "/result", null)
                .get("items").get(0).get("itemId").asLong();
        student.send("POST", "/api/quiz/attempts/" + attemptId + "/items/" + itemId + "/why-wrong", null);
        logout();

        // The teacher: the test on Acasă, then Statistici, where the asked-about option says so
        login(teacher, TEACHER_PASSWORD);
        String stats = "/admin/quizzes/" + quizId + "/stats?vezi=intrebari"; // the options are on „Pe întrebări”
        WebElement asked = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//section[.//h2[normalize-space()='Elevii întreabă „De ce am greșit?”']]//a[@href='" + stats + "']")));
        assertThat(asked.getText()).contains(title).contains("1 elev, 1 variantă");
        asked.click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + stats));
        assertThat(byTestId("option-requests").getText()).isEqualTo("1 elev a întrebat „De ce am greșit?”");
        clickText("Ce greșeală ascunde?");
        wait.until(ExpectedConditions.elementToBeClickable(
                By.cssSelector("textarea[aria-label='Greșeala din spatele variantei b)']"))).sendKeys(explanation);
        byTestId("option-mistake-editor").findElement(By.xpath(".//button[normalize-space()='Salvează']")).click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='option-mistake']"), explanation));
        logout();

        // The student: the explanation under the question, no longer the request
        login(studentEmail, STUDENT_PASSWORD);
        open("/quizzes/attempts/" + attemptId + "/result");
        assertThat(byTestId("item-mistake").getText()).contains("De ce e greșit").contains(explanation);
        assertThat(driver.findElements(By.cssSelector("[data-testid='why-wrong-requested']"))).isEmpty();
    }

    @Test
    void aParentWithTwoChildrenSeesBothOnAcasaAndNoOtherChild() {
        long stamp = System.nanoTime();
        String first = "Primul Copil " + stamp;
        String second = "Al Doilea Copil " + stamp;
        String firstEmail = freshEmail("primulcopil");
        String secondEmail = freshEmail("aldoileacopil");
        String parentEmail = freshEmail("parintedoi");
        newStudent(first, firstEmail, STUDENT_PASSWORD);
        newStudent(second, secondEmail, STUDENT_PASSWORD);
        newParent(firstEmail, "Parinte Doi Copii " + stamp, parentEmail, PARENT_PASSWORD);
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        admin.linkParent(secondEmail, parentEmail);
        pastTheTour(parentEmail, PARENT_PASSWORD);
        long secondId = admin.getUserIdForTest("STUDENT", secondEmail);
        long stranger = admin.getUserIdForTest("STUDENT", STUDENT);

        login(parentEmail, PARENT_PASSWORD);
        wait.until(ExpectedConditions.numberOfElementsToBe(By.cssSelector("[data-testid='child-card']"), 2));
        wait.until(ExpectedConditions.visibilityOfElementLocated(childCard(first)));
        driver.findElement(childCard(second)).findElement(By.xpath(".//a[normalize-space()='Vezi detalii']")).click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/parent/children/" + secondId));
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.tagName("h1"), second));

        // Another child's id in the address: an error, none of that child's data
        open("/parent/children/" + stranger);
        byTestId("error-state");
        assertThat(driver.findElements(By.cssSelector("[data-testid='child-summary']"))).isEmpty();
    }

    // --- messages ---

    /** „Mesaj nou”, then the person (with their role under the name): opens the new conversation. */
    private void newConversationWith(String fullName, String role) {
        String before = driver.getCurrentUrl();
        clickText("Mesaj nou");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//*[@aria-label='Alege destinatarul']//button"
                + "[span[normalize-space()='" + fullName + "'] and span[normalize-space()='" + role + "']]"))).click();
        // Another conversation may be open already: wait for this one's address, not for any conversation's
        wait.until(d -> !before.equals(d.getCurrentUrl()) && d.getCurrentUrl().matches(".*/mesaje/\\d+$"));
        wait.until(ExpectedConditions.elementToBeClickable(MESSAGE_BOX));
    }

    /** Mesaje, then the conversation with this person. */
    private void openConversationWith(String fullName) {
        open("/mesaje");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//li//button[contains(normalize-space(.), '" + fullName + "')]"))).click();
        wait.until(ExpectedConditions.urlMatches("/mesaje/\\d+$"));
    }

    /** Writes in the open conversation and waits for the message to show in it. */
    private void send(String text) {
        wait.until(ExpectedConditions.elementToBeClickable(MESSAGE_BOX)).sendKeys(text);
        clickText("Trimite");
        wait.until(ExpectedConditions.visibilityOfElementLocated(message(text)));
    }

    /** The same, with a picture attached the way „Atașează imagini” attaches one. */
    private void sendWithPicture(String text, Path picture) {
        driver.findElement(By.cssSelector("form input[type='file']")).sendKeys(picture.toAbsolutePath().toString());
        wait.until(ExpectedConditions.presenceOfElementLocated(
                By.cssSelector("button[aria-label='Elimină " + picture.getFileName() + "']")));
        send(text);
        wait.until(ExpectedConditions.visibilityOfElementLocated(pictureIn(text)));
    }

    /** The message is there with its picture, and the picture really loads for this reader. */
    private void assertPictureLoads(String text) {
        wait.until(ExpectedConditions.visibilityOfElementLocated(message(text)));
        WebElement image = wait.until(ExpectedConditions.visibilityOfElementLocated(pictureIn(text)))
                .findElement(By.tagName("img"));
        wait.until(d -> (Boolean) ((JavascriptExecutor) d).executeScript(
                "return arguments[0].complete && arguments[0].naturalWidth > 0", image));
    }

    private static By message(String text) {
        return By.xpath("//article[contains(normalize-space(.), '" + text + "')]");
    }

    private static By pictureIn(String text) {
        return By.xpath("//article[contains(normalize-space(.), '" + text + "')]"
                + "//button[@aria-label='Deschide imaginea 1 atașată la mesaj']");
    }

    /** Contul meu → Mesaje de la părinți: the „Primește mesaje de la părinți” box. */
    private WebElement parentMessagesBox() {
        return wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                "//label[.//span[normalize-space()='Primește mesaje de la părinți']]//input[@type='checkbox']")));
    }

    private void saveMessagingSettings() {
        parentMessagesBox().findElement(By.xpath("ancestor::form//button[normalize-space()='Salvează']")).click();
        waitForText("Setările mesajelor au fost salvate.");
    }

    // --- announcements and calendar ---

    private static String announcementPath(String testId, String text) {
        return "//*[@data-testid='" + testId + "'][contains(normalize-space(.), '" + text + "')]";
    }

    private static By announcementOf(String testId, String text) {
        return By.xpath(announcementPath(testId, text));
    }

    /**
     * Acasă: the announcement with its date; „Am citit” takes it off Acasă (only unread or pinned ones stay there), and
     * the list of all announcements shows it „Citit ✓”.
     */
    private void readOnAcasa(String text, LocalDateTime eventAt) {
        WebElement card = wait.until(ExpectedConditions.visibilityOfElementLocated(announcementOf("announcement", text)));
        assertThat(card.getText()).contains("În calendar: " + shown(eventAt));
        card.findElement(By.xpath(".//button[normalize-space()='Am citit']")).click();
        wait.until(ExpectedConditions.invisibilityOfElementLocated(announcementOf("announcement", text)));
        open("/anunturi");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(announcementOf("announcement", text), "Citit ✓"));
    }

    /** Calendar, which opens on today: the event among the day's events. */
    private void inTheCalendar(String title) {
        open("/calendar");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//section[@aria-live='polite']//a[.//span[normalize-space()='" + title + "']]")));
    }

    /** A date and time in a datetime-local field, set the way its picker sets it: React hears the input event. */
    private void setDateTime(WebElement input, LocalDateTime value) {
        ((JavascriptExecutor) driver).executeScript(
                "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(arguments[0], arguments[1]);"
                        + "arguments[0].dispatchEvent(new Event('input', { bubbles: true }));",
                input, value.format(LOCAL_INPUT));
    }

    /** A moment the way the app writes it (formatDate in lib/format), from the browser itself. */
    private String shown(LocalDateTime value) {
        return (String) ((JavascriptExecutor) driver).executeScript(
                "return new Date(arguments[0]).toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' })",
                value.format(LOCAL_INPUT));
    }

    // --- parents ---

    private static By childCard(String fullName) {
        return By.xpath("//*[@data-testid='child-card'][.//p[normalize-space()='" + fullName + "']]");
    }

    /** Past the first visit's tour, so it does not stand over the pages this test opens. */
    private static void pastTheTour(String email, String password) {
        signedIn(email, password).finishTour();
    }
}
