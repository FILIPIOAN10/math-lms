package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Chapter 6 of the manual test guide, homework (Teme): homework starts the attempts afresh, the teacher's Acasă says
 * who is missing and opens the hand-in list, a paper handed in after the deadline is "cu întârziere" for the teacher
 * and "Predată cu întârziere" for the parent, and the Teme filters and "Șterge tema". Then the exceptions and the
 * timing: "Scutește de temă", "+1 încercare" and extra time reach only the student they are for, "Trimite reminder"
 * only those who have not handed in, a scheduled homework appears (and rings the bell) at its time, and the homework's
 * menu moves its deadline and its release or gives it now. New students and teachers come from Mailpit; their classes
 * are "E2E invitatie …" and the tests "E2E teme …", which deploy/dev-cleanup-e2e.sql removes.
 * <p>
 * The server takes only a future deadline (also when it is moved), so an overdue homework is given a deadline a few
 * seconds away and the test waits for it to pass. A datetime-local field takes whole minutes and the release job runs
 * once a minute, so the scheduled homework takes up to two minutes: that test is tagged "slow".
 */
class AssignmentsE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestTeme1!";
    private static final String TEACHER_PASSWORD = "TestProf6!";
    private static final By ROWS = By.cssSelector("[data-testid='assignment-row']");
    /** What a datetime-local field holds: local date and time, whole minutes. */
    private static final DateTimeFormatter LOCAL_INPUT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm");

    private final ApiSeeder admin = new ApiSeeder(API_URL);

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
        admin.login(ADMIN, PASSWORD);
    }

    private static String quizTitle() {
        return "E2E teme " + System.nanoTime();
    }

    /** A published one-grilă test for this class ("patru" is right). */
    private long grilaQuiz(String title, long classId, Integer maxAttempts) {
        long quizId = admin.createQuiz(title, classId, null, false, maxAttempts);
        admin.addChoice(quizId, 0, "Cât face $2+2$?", "patru", "cinci", null);
        admin.publish(quizId);
        return quizId;
    }

    /** One more student in the class, signed up with its own invite link. */
    private void anotherStudent(long classId, String fullName, String email) {
        new ApiSeeder(API_URL).signUp(admin.classInvite(classId, 1), fullName, email, STUDENT_PASSWORD);
        new ApiSeeder(API_URL).confirmEmail(Mailbox.linkTo(email, "/verify-email"));
    }

    /** A new teacher (invite, sign-up, confirmation, approval) who is given this class. */
    private String teacherOf(long classId) {
        String email = freshEmail("prof");
        new ApiSeeder(API_URL).signUp(admin.teacherInvite(), "Profesor Teme", email, TEACHER_PASSWORD);
        new ApiSeeder(API_URL).confirmEmail(Mailbox.linkTo(email, "/verify-email"));
        admin.approve(email, "TEACHER");
        admin.giveClassTo(classId, email);
        as(email, TEACHER_PASSWORD).finishTour();
        return email;
    }

    private ApiSeeder as(String email, String password) {
        ApiSeeder client = new ApiSeeder(API_URL);
        client.login(email, password);
        return client;
    }

    /** A deadline a few seconds away, to wait out with {@link #waitPast}. */
    private static Instant inAFewSeconds() {
        return Instant.now().plusSeconds(4);
    }

    private static void waitPast(Instant due) throws InterruptedException {
        long ms = due.toEpochMilli() - System.currentTimeMillis() + 1500;
        if (ms > 0) {
            Thread.sleep(ms);
        }
    }

    private static String rowPath(String title) {
        return "//*[@data-testid='assignment-row'][.//p[contains(normalize-space(.), '" + title + "')]]";
    }

    private WebElement row(String title) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(rowPath(title))));
    }

    /** "Programată · apare …" on the homework's card. */
    private static By scheduledOf(String title) {
        return By.xpath(rowPath(title) + "//*[@data-testid='assignment-scheduled']");
    }

    /** The homework's line on the teacher's Acasă. */
    private static String deadlinePath(String title) {
        return "//*[@data-testid='deadline-row'][.//*[@data-testid='deadline-title' and normalize-space()='" + title + "']]";
    }

    private static By deadlineOf(String title) {
        return By.xpath(deadlinePath(title));
    }

    /** The ⋯ menu of one student in the open hand-in list ("Excepții pentru …"), then its item. */
    private void exceptionFor(String student, String item) {
        WebElement menu = wait.until(ExpectedConditions.elementToBeClickable(
                By.cssSelector("button[aria-label='Excepții pentru " + student + "']")));
        ((JavascriptExecutor) driver).executeScript("arguments[0].scrollIntoView({block: 'center'})", menu);
        menu.click();
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='menuitem' and normalize-space()='" + item + "']"))).click();
    }

    /** The "✓ …" line the homework page writes after a change. */
    private void confirmed(String text) {
        wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.xpath("//p[@role='status'][contains(normalize-space(.), '" + text + "')]")));
    }

    /** A date and time in a datetime-local field, set the way its picker sets it: React hears the input event. */
    private void setDateTime(WebElement input, LocalDateTime value) {
        ((JavascriptExecutor) driver).executeScript(
                "Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(arguments[0], arguments[1]);"
                        + "arguments[0].dispatchEvent(new Event('input', { bubbles: true }));",
                input, value.format(LOCAL_INPUT));
    }

    /** A moment the way the app writes it (formatDate in lib/format: "14 dec. 2026, 18:30"), from the browser itself. */
    private String shown(LocalDateTime value) {
        return (String) ((JavascriptExecutor) driver).executeScript(
                "return new Date(arguments[0]).toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' })",
                value.format(LOCAL_INPUT));
    }

    private static Instant instant(LocalDateTime value) {
        return value.atZone(ZoneId.systemDefault()).toInstant();
    }

    @Test
    void homeworkStartsTheAttemptsAgainEvenWithAnOldPaperWaitingForItsGrade() {
        String email = freshEmail("tema");
        long classId = newStudent("Elev Tema", email, STUDENT_PASSWORD);
        long quizId = admin.createQuiz(quizTitle(), classId, null, false, 1);
        admin.addChoice(quizId, 0, "Cât face $2+2$?", "patru", "cinci", null);
        admin.addOpen(quizId, 1, "Rezolvă ecuația $2x = 6$.", 5);
        admin.publish(quizId);
        ApiSeeder student = as(email, STUDENT_PASSWORD);
        student.takeAndSubmit(quizId, "patru"); // handed in before the homework: waits for the teacher

        login(email, STUDENT_PASSWORD);
        open("/quizzes/" + quizId + "/take");
        assertThat(byTestId("quiz-blocked").getText()).startsWith("Lucrarea ta se corectează.");

        admin.assign(quizId, classId, Instant.now().plus(2, ChronoUnit.DAYS));
        driver.navigate().refresh();
        assertThat(byTestId("quiz-homework-due").getText()).startsWith("Temă — termen:");
        assertThat(byTestId("quiz-attempt-rule").getText()).isEqualTo("Ai o singură încercare.");
        assertThat(driver.findElements(By.cssSelector("[data-testid='quiz-blocked']"))).isEmpty();

        TakeQuizPage take = new TakeQuizPage(driver, wait);
        take.start();
        take.choose("patru");
        take.submit();
        assertThat(student.myAttempts(quizId)).as("the old paper and the homework").hasSize(2);
    }

    @Test
    void theTeachersAcasaSaysWhoIsMissingAndOpensTheHandInList() {
        long stamp = System.nanoTime();
        String done = "Elev Predat " + stamp;
        String missing = "Elev Lipsa " + stamp;
        String email = freshEmail("predat");
        long classId = newStudent(done, email, STUDENT_PASSWORD);
        anotherStudent(classId, missing, freshEmail("lipsa"));
        String teacher = teacherOf(classId);
        String title = quizTitle();
        long quizId = grilaQuiz(title, classId, null);
        long homework = admin.assign(quizId, classId, Instant.now().plus(1, ChronoUnit.DAYS));
        as(email, STUDENT_PASSWORD).takeAndSubmit(quizId, "patru");

        login(teacher, TEACHER_PASSWORD);
        WebElement deadline = wait.until(ExpectedConditions.visibilityOfElementLocated(deadlineOf(title)));
        wait.until(ExpectedConditions.textToBePresentInElement(deadline, "Lipsește: " + missing));
        assertThat(deadline.getText()).contains("1 / 2 predate").doesNotContain(done);

        deadline.click();
        wait.until(ExpectedConditions.urlContains("/admin/assignments?open=" + homework));
        WebElement list = byTestId("assignment-status");
        assertThat(list.getText()).contains(done).contains(missing);
        assertThat(row(title).findElement(By.cssSelector("[data-testid='assignment-counts']")).getText())
                .contains("Predate 1/2").contains("neîncepute 1");
    }

    @Test
    void aPaperAfterTheDeadlineIsLateForTheTeacherAndTheParent() throws InterruptedException {
        String email = freshEmail("intarziat");
        long classId = newStudent("Elev Intarziat", email, STUDENT_PASSWORD);
        admin.linkParent(email, PARENT);
        String title = quizTitle();
        long quizId = grilaQuiz(title, classId, null);
        Instant due = inAFewSeconds();
        long homework = admin.assign(quizId, classId, due);

        // A deadline cannot be moved into the past: it is the student who hands in late
        assertThatThrownBy(() -> admin.reschedule(homework, Instant.now().minus(1, ChronoUnit.DAYS)))
                .hasMessageContaining("Termenul trebuie să fie în viitor");
        waitPast(due);
        as(email, STUDENT_PASSWORD).takeAndSubmit(quizId, "patru");

        login(ADMIN, PASSWORD);
        open("/admin/assignments?open=" + homework);
        WebElement row = row(title);
        assertThat(row.getText()).contains("termen depășit");
        assertThat(row.findElement(By.cssSelector("[data-testid='assignment-counts']")).getText())
                .contains("Predate 1/1").contains("cu întârziere 1");
        assertThat(row.findElement(By.cssSelector("[data-testid='assignment-status']")).getText()).contains("(cu întârziere)");
        logout();

        login(PARENT, PASSWORD);
        open("/parent/children/" + admin.getUserIdForTest("STUDENT", email));
        WebElement card = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='assignment-card'][contains(normalize-space(.), '" + title + "')]")));
        assertThat(card.getText()).contains("Predată cu întârziere");
    }

    @Test
    void temeFiltersOpenAndOverdueHomeworkAndDeletesOneFromItsMenu() throws InterruptedException {
        long classId = newStudent("Elev Filtre", freshEmail("filtre"), STUDENT_PASSWORD);
        String teacher = teacherOf(classId);
        List<String> open = new ArrayList<>();
        List<String> overdue = new ArrayList<>();
        Instant due = inAFewSeconds();
        for (int i = 0; i < 5; i++) {
            String title = quizTitle();
            long quizId = grilaQuiz(title, classId, null);
            if (i < 3) {
                open.add(title);
                admin.assign(quizId, classId, Instant.now().plus(3, ChronoUnit.DAYS));
            } else {
                overdue.add(title);
                admin.assign(quizId, classId, due);
            }
        }
        waitPast(due);

        // The teacher sees only the homework of their own class: exactly these 5, enough for the filters to show
        login(teacher, TEACHER_PASSWORD);
        open("/admin/assignments");
        wait.until(ExpectedConditions.numberOfElementsToBe(ROWS, 5));
        Select term = new Select(wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("select[aria-label='Termen']"))));

        term.selectByVisibleText("Deschise");
        wait.until(ExpectedConditions.numberOfElementsToBe(ROWS, 3));
        assertThat(driver.findElements(ROWS)).allSatisfy(r -> assertThat(r.getText()).doesNotContain("termen depășit"));
        open.forEach(this::row);

        term.selectByVisibleText("Cu termen depășit");
        wait.until(ExpectedConditions.numberOfElementsToBe(ROWS, 2));
        assertThat(driver.findElements(ROWS)).allSatisfy(r -> assertThat(r.getText()).contains("termen depășit"));
        overdue.forEach(this::row);

        term.selectByVisibleText("Toate");
        wait.until(ExpectedConditions.numberOfElementsToBe(ROWS, 5));

        String gone = open.get(0);
        chooseFromMenu(gone, "Șterge tema");
        WebElement confirm = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[role='alertdialog'], [role='dialog']")));
        wait.until(ExpectedConditions.textToBePresentInElement(confirm, "Ștergi tema „" + gone + "”?"));
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
        wait.until(ExpectedConditions.numberOfElementsToBe(ROWS, 4));
        assertThat(driver.findElements(By.xpath(rowPath(gone)))).isEmpty();
    }

    @Test
    void anExcusedStudentNoLongerHasTheHomeworkWhileTheRestOfTheClassStillDoes() {
        long stamp = System.nanoTime();
        String excused = "Elev Scutit " + stamp;
        String other = "Elev Nescutit " + stamp;
        String excusedEmail = freshEmail("scutit");
        String otherEmail = freshEmail("nescutit");
        long classId = newStudent(excused, excusedEmail, STUDENT_PASSWORD);
        anotherStudent(classId, other, otherEmail);
        String title = quizTitle();
        long quizId = grilaQuiz(title, classId, null);
        long homework = admin.assign(quizId, classId, Instant.now().plus(2, ChronoUnit.DAYS));

        login(ADMIN, PASSWORD);
        open("/admin/assignments?open=" + homework);
        wait.until(ExpectedConditions.textToBePresentInElement(byTestId("assignment-status"), excused));
        exceptionFor(excused, "Scutește de temă");
        confirmed(excused + " e scutit(ă) de tema „" + title + "”.");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.xpath(
                "//*[@data-testid='assignment-status']//tr[contains(normalize-space(.), '" + excused + "')]"), "Scutit"));
        By counts = By.xpath(rowPath(title) + "//*[@data-testid='assignment-counts']");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(counts, "scutiți 1"));
        assertThat(driver.findElement(counts).getText()).startsWith("Predate 0/1");
        logout();

        // The excused student still finds the test, but no longer as homework
        assertThat(as(excusedEmail, STUDENT_PASSWORD).myHomeworkQuizIds()).doesNotContain(quizId);
        login(excusedEmail, STUDENT_PASSWORD);
        open("/quizzes/" + quizId + "/take");
        byTestId("quiz-facts");
        assertThat(driver.findElements(By.cssSelector("[data-testid='quiz-homework-due']"))).isEmpty();
        logout();

        // The rest of the class still has it to do
        login(otherEmail, STUDENT_PASSWORD);
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='assignments']"), title));
        open("/quizzes/" + quizId + "/take");
        assertThat(byTestId("quiz-homework-due").getText()).startsWith("Temă — termen:");
    }

    @Test
    void oneMoreAttemptAndExtraTimeGoOnlyToTheStudentTheyAreFor() {
        long stamp = System.nanoTime();
        String chosen = "Elev Ales " + stamp;
        String rest = "Elev Restul " + stamp;
        String chosenEmail = freshEmail("ales");
        String restEmail = freshEmail("restul");
        long classId = newStudent(chosen, chosenEmail, STUDENT_PASSWORD);
        anotherStudent(classId, rest, restEmail);
        String title = quizTitle();
        long quizId = admin.createQuiz(title, classId, 10, false, 1); // 10 minutes, one attempt
        admin.addChoice(quizId, 0, "Cât face $2+2$?", "patru", "cinci", null);
        admin.publish(quizId);
        long homework = admin.assign(quizId, classId, Instant.now().plus(2, ChronoUnit.DAYS));
        as(chosenEmail, STUDENT_PASSWORD).takeAndSubmit(quizId, "cinci"); // both used their only attempt
        as(restEmail, STUDENT_PASSWORD).takeAndSubmit(quizId, "cinci");

        login(ADMIN, PASSWORD);
        open("/admin/assignments?open=" + homework);
        wait.until(ExpectedConditions.textToBePresentInElement(byTestId("assignment-status"), chosen));
        exceptionFor(chosen, "+1 încercare");
        confirmed(chosen + " poate da testul de 2 ori (doar el/ea; restul clasei păstrează limita).");

        open("/admin/students/" + admin.getUserIdForTest("STUDENT", chosenEmail));
        new Select(field("Timp suplimentar la testele cu cronometru:")).selectByVisibleText("+50 % (jumătate în plus)");
        wait.until(ExpectedConditions.textToBePresentInElement(byTestId("student-extra-time"),
                "Salvat. Contează de la următorul test început."));
        logout();

        // The rest of the class keeps the test's limits
        login(restEmail, STUDENT_PASSWORD);
        open("/quizzes/" + quizId + "/take");
        assertThat(byTestId("quiz-blocked").getText()).isEqualTo("Ai folosit toate încercările la acest test.");
        assertThat(byTestId("quiz-limit-note").getText()).startsWith("Testul are limită de timp: 10 minute.");
        logout();

        // The chosen student may try once more, with half as much time again
        login(chosenEmail, STUDENT_PASSWORD);
        open("/quizzes/" + quizId + "/take");
        assertThat(byTestId("quiz-attempt-rule").getText()).isEqualTo("Încercarea 2 din 2. Contează cea mai mare notă.");
        assertThat(byTestId("quiz-limit-note").getText())
                .startsWith("Testul are limită de timp: 15 minute, cu timpul tău suplimentar.");
        new TakeQuizPage(driver, wait).start();
        assertThat(byTestId("quiz-timer").getText()).containsPattern("Timp rămas: 1[45]:[0-5][0-9]");
    }

    @Test
    void trimiteReminderReachesOnlyTheStudentsWhoHaveNotHandedIn() {
        long stamp = System.nanoTime();
        String done = "Elev Gata " + stamp;
        String pending = "Elev Restant " + stamp;
        String excused = "Elev Scutit " + stamp;
        String doneEmail = freshEmail("gata");
        String pendingEmail = freshEmail("restant");
        String excusedEmail = freshEmail("scutit");
        long classId = newStudent(done, doneEmail, STUDENT_PASSWORD);
        anotherStudent(classId, pending, pendingEmail);
        anotherStudent(classId, excused, excusedEmail);
        admin.linkParent(pendingEmail, PARENT);
        String teacher = teacherOf(classId);
        String title = quizTitle();
        long quizId = grilaQuiz(title, classId, null);
        // Due in a few hours: Acasă offers "Trimite reminder" on the deadlines of today and tomorrow
        long homework = admin.assign(quizId, classId, Instant.now().plus(3, ChronoUnit.HOURS));
        as(doneEmail, STUDENT_PASSWORD).takeAndSubmit(quizId, "patru");
        admin.excuse(homework, excusedEmail);

        // Acasă counts and names only who still has it to do: not the one who handed in, not the excused one
        login(teacher, TEACHER_PASSWORD);
        wait.until(ExpectedConditions.textToBePresentInElementLocated(deadlineOf(title), "Lipsește: " + pending));
        assertThat(driver.findElement(deadlineOf(title)).getText())
                .contains("1 / 2 predate").doesNotContain(excused).doesNotContain(done);
        driver.findElement(deadlineOf(title)).findElement(By.cssSelector("[data-testid='send-reminder']")).click();
        WebElement confirm = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[role='alertdialog'], [role='dialog']")));
        wait.until(ExpectedConditions.textToBePresentInElement(confirm, "Trimiți un reminder pentru „" + title + "”?"));
        assertThat(confirm.getText()).contains("1 elev din ").contains(" nu a predat încă.");
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
        waitForText("Reminder trimis: 1 elev și 1 părinte.");
        wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.xpath(deadlinePath(title) + "//*[@data-testid='reminder-sent']")));
        logout();

        // An email for the student and one for their parent; neither email nor bell for the other two
        Mailbox.linkTo(pendingEmail, "/quizzes/" + quizId + "/take");
        Mailbox.linkTo(PARENT, "/parent/children/" + admin.getUserIdForTest("STUDENT", pendingEmail));
        assertThat(Mailbox.count(doneEmail, "/quizzes/" + quizId + "/take")).isZero();
        assertThat(Mailbox.count(excusedEmail, "/quizzes/" + quizId + "/take")).isZero();
        assertThat(as(doneEmail, STUDENT_PASSWORD).notificationTitles()).doesNotContain("Termen aproape: " + title);
        assertThat(as(excusedEmail, STUDENT_PASSWORD).notificationTitles()).doesNotContain("Termen aproape: " + title);

        login(pendingEmail, STUDENT_PASSWORD);
        openBell();
        assertThat(notice("Termen aproape: " + title).getText()).contains("Tema e de predat până");
    }

    @Test
    @Tag("slow")
    void aScheduledHomeworkAppearsOnlyAtItsTimeAndThenRingsTheBell() throws InterruptedException {
        String email = freshEmail("programat");
        long classId = newStudent("Elev Programat", email, STUDENT_PASSWORD);
        String title = quizTitle();
        long quizId = grilaQuiz(title, classId, null);
        // Whole minutes only: the first one far enough off for the student to look before it
        LocalDateTime release = LocalDateTime.now().plusSeconds(40).truncatedTo(ChronoUnit.MINUTES).plusMinutes(1);

        login(ADMIN, PASSWORD);
        open("/admin/assignments");
        byTestId("assignment-new").click();
        wait.until(ExpectedConditions.presenceOfElementLocated(
                By.xpath("//select[@id='aquiz']/option[normalize-space()='" + title + "']")));
        new Select(driver.findElement(By.id("aquiz"))).selectByVisibleText(title);
        // A test made for one class goes to that class, already ticked
        wait.until(d -> !d.findElements(By.cssSelector("[role='dialog'] fieldset input[type='checkbox']:checked")).isEmpty());
        setDateTime(driver.findElement(By.id("adue")), LocalDate.now().plusDays(2).atTime(20, 0));
        driver.findElement(By.xpath("//label[contains(normalize-space(.), 'Programează: apare elevilor mai târziu')]/input")).click();
        setDateTime(wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("arelease"))), release);
        clickText("Dă tema");
        confirmed("Elevii o văd de la " + shown(release) + ".");
        assertThat(row(title).findElement(By.cssSelector("[data-testid='assignment-scheduled']")).getText())
                .isEqualTo("Programată · apare " + shown(release));
        logout();

        // Before its time the student has the test, not the homework
        ApiSeeder student = as(email, STUDENT_PASSWORD);
        assertThat(student.myHomeworkQuizIds()).doesNotContain(quizId);
        login(email, STUDENT_PASSWORD);
        open("/quizzes/" + quizId + "/take");
        byTestId("quiz-facts");
        assertThat(driver.findElements(By.cssSelector("[data-testid='quiz-homework-due']"))).isEmpty();
        assertThat(Instant.now()).as("looked before the release").isBefore(instant(release));

        // From its time on it is homework, and the release job (once a minute) rings the bell
        waitPast(instant(release));
        driver.navigate().refresh();
        assertThat(byTestId("quiz-homework-due").getText()).startsWith("Temă — termen:");
        Instant giveUp = Instant.now().plusSeconds(90);
        while (!student.notificationTitles().contains("Temă nouă: " + title)) {
            assertThat(Instant.now()).as("the bell rang within 90 s of the release").isBefore(giveUp);
            Thread.sleep(2000);
        }
        open("/");
        openBell();
        assertThat(notice("Temă nouă: " + title).getText()).contains("Termen:");
    }

    @Test
    void theMenuMovesTheDeadlineAndTheReleaseAndDaOAcumGivesTheHomeworkAtOnce() {
        String email = freshEmail("mutat");
        long classId = newStudent("Elev Mutat", email, STUDENT_PASSWORD);
        String title = quizTitle();
        long quizId = grilaQuiz(title, classId, null);
        LocalDateTime tomorrowMorning = LocalDate.now().plusDays(1).atTime(8, 0);
        admin.assign(quizId, classId, instant(LocalDate.now().plusDays(3).atTime(20, 0)), instant(tomorrowMorning));

        login(ADMIN, PASSWORD);
        open("/admin/assignments");
        assertThat(row(title).findElement(By.cssSelector("[data-testid='assignment-scheduled']")).getText())
                .isEqualTo("Programată · apare " + shown(tomorrowMorning));

        LocalDateTime due = LocalDate.now().plusDays(5).atTime(18, 30);
        chooseFromMenu(title, "Schimbă termenul");
        setDateTime(wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("adue"))), due);
        clickText("Salvează");
        confirmed("Termenul temei „" + title + "” e acum " + shown(due) + ".");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.xpath(rowPath(title)), "Termen: " + shown(due)));

        // The release has to come before the deadline; an earlier one is kept
        chooseFromMenu(title, "Mută data apariției");
        WebElement releaseAt = wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("release-at")));
        setDateTime(releaseAt, due.plusDays(1));
        clickText("Salvează");
        waitForText("Tema trebuie să apară înainte de termen.");
        LocalDateTime release = LocalDate.now().plusDays(2).atTime(7, 30);
        setDateTime(releaseAt, release);
        clickText("Salvează");
        confirmed("Tema „" + title + "” apare elevilor la " + shown(release) + ".");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(scheduledOf(title), shown(release)));

        // "Dă-o acum": the students have it at once, with the new deadline, and hear of it
        chooseFromMenu(title, "Dă-o acum");
        confirmed("Tema „" + title + "” e acum vizibilă pentru ");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(scheduledOf(title)));
        logout();

        login(email, STUDENT_PASSWORD);
        By homework = By.cssSelector("[data-testid='assignments']");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(homework, title));
        assertThat(driver.findElement(homework).getText()).contains("Termen: " + shown(due));
        openBell();
        assertThat(notice("Temă nouă: " + title).getText()).contains("Termen:");
    }
}
