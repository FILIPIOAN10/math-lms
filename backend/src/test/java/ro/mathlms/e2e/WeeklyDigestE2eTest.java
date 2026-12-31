package ro.mathlms.e2e;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.WebDriverWait;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 9 of the automated-tests plan: Monday's „Săptămâna lui …” email reaches the parent in Mailpit, with the link to
 * the child's week, and a parent who switched „Rezumatul săptămânii pe email” off gets none (the bell still rings).
 * The job only runs on Mondays at 08:00, so this needs a backend started with NOTIFY_WEEKLY_DIGEST=true and
 * WEEKLY_DIGEST_CRON="0 * * * * *" (every minute) and runs only with -De2e.digest=true (docs/testing/e2e.md). In
 * CI it runs by itself after the others (e2e.yml): a digest every minute would add a bell to every other test's students.
 */
@Tag("slow")
class WeeklyDigestE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestRezumat1!";
    private static final String PARENT_PASSWORD = "TestRezumat2!";

    @BeforeEach
    void needsTheDigestEveryMinute() {
        assumeMailpit();
        Assumptions.assumeTrue(Boolean.getBoolean("e2e.digest"),
                "Digest test: start the backend with NOTIFY_WEEKLY_DIGEST=true WEEKLY_DIGEST_CRON='0 * * * * *', then -De2e.digest=true");
    }

    @Test
    void theParentGetsTheWeekByEmailUnlessTheySwitchedItOff() throws InterruptedException {
        // The job runs at second 0 of every minute and keeps a student's week once: everything below until the switch
        // is off must happen between two runs. It starts just after one; if the setup still crossed the next run (a
        // slow machine), that week was already sent with the email on, so it starts again with new accounts.
        Setup s = null;
        for (int tries = 0; tries < 3 && s == null; tries++) {
            Thread.sleep(((62 - java.time.LocalTime.now().getSecond()) % 60) * 1000L);
            long minute = java.time.Instant.now().getEpochSecond() / 60;
            Setup attempt = setUp();
            if (java.time.Instant.now().getEpochSecond() / 60 == minute) s = attempt;
        }
        assertThat(s).as("the setup never fit between two runs of the digest job").isNotNull();
        String parentEmail = s.parentEmail(), quietParentEmail = s.quietParentEmail(), quietChild = s.quietChild();

        // Within the next run of the job (every minute) + the outbox (5 s): the first parent's email
        waitLong(() -> Mailbox.count(parentEmail, "/saptamana") > 0);
        assertThat(Mailbox.linkTo(parentEmail, "/saptamana")).contains("/parent/children/");

        // The bell rang for both parents, the email went to one
        assertThat(signedIn(quietParentEmail, PARENT_PASSWORD).notificationTitles())
                .anyMatch(t -> t.startsWith("Săptămâna lui " + quietChild));
        assertThat(Mailbox.count(quietParentEmail, "/saptamana")).isZero();

        // „Nu mai vrei aceste emailuri?” in the email, without signing in: opening it asks, the button stops them
        driver.get(BASE_URL + pathOf(Mailbox.linkTo(parentEmail, "/dezabonare")));
        waitForText("Oprești emailul de luni?");
        clickText("Oprește emailul");
        waitForText("Gata, nu mai primești emailul");
        signedIn(parentEmail, PARENT_PASSWORD).finishTour();
        login(parentEmail, PARENT_PASSWORD);
        open("/account");
        assertThat(byTestId("digest-email-toggle").isSelected()).isFalse();
    }

    /** A teacher's Monday summary: the email with the numbers, and the class on their home page. */
    @Test
    void theTeacherGetsWhatWaitsAtTheirClasses() {
        String studentEmail = freshEmail("rezelev3");
        long classId = newStudent("Elev Lucrare " + System.nanoTime(), studentEmail, STUDENT_PASSWORD);
        long quizId = signedIn(ADMIN, PASSWORD).createPublishedQuiz("E2E rezumat " + System.nanoTime(), classId);
        signedIn(studentEmail, STUDENT_PASSWORD).takeAndSubmit(quizId, "Varianta B"); // its open question waits
        // The class comes last: a run of the job before this makes nothing for a teacher without one
        String teacherEmail = newTeacher(classId, "Prof Rezumat", PARENT_PASSWORD);

        waitLong(() -> Mailbox.count(teacherEmail, "/dezabonare") > 0);
        login(teacherEmail, PARENT_PASSWORD);
        assertThat(byTestId("teacher-week").getText()).contains("O lucrare aștepta corectare.");
    }

    private record Setup(String parentEmail, String quietParentEmail, String quietChild) {}

    /** Two children with a parent each; the second parent switches „Rezumatul săptămânii pe email” off in Contul meu. */
    private Setup setUp() {
        long stamp = System.nanoTime();
        String child = "Elev Rezumat " + stamp;
        String quietChild = "Elev Fara Email " + stamp;
        String childEmail = freshEmail("rezelev");
        String quietChildEmail = freshEmail("rezelev2");
        String parentEmail = freshEmail("rezparinte");
        String quietParentEmail = freshEmail("rezparinte2");
        long classId = newStudent(child, childEmail, STUDENT_PASSWORD);
        newClassmate(classId, quietChild, quietChildEmail, STUDENT_PASSWORD);
        newParent(childEmail, "Parinte Rezumat " + stamp, parentEmail, PARENT_PASSWORD);
        newParent(quietChildEmail, "Parinte Fara Email " + stamp, quietParentEmail, PARENT_PASSWORD);
        signedIn(quietParentEmail, PARENT_PASSWORD).finishTour();

        login(quietParentEmail, PARENT_PASSWORD);
        open("/account");
        byTestId("digest-email-toggle").click();
        wait.until(d -> !d.findElement(By.cssSelector("[data-testid='digest-email-toggle']")).isSelected());
        logout();
        return new Setup(parentEmail, quietParentEmail, quietChild);
    }

    /** Waits up to 2.5 minutes (two runs of the job) for {@code arrived}. */
    private void waitLong(java.util.function.BooleanSupplier arrived) {
        new WebDriverWait(driver, Duration.ofSeconds(150), Duration.ofSeconds(5)).until(d -> arrived.getAsBoolean());
    }
}
