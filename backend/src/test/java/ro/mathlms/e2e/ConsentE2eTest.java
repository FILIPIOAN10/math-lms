package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The agreement a student's account needs (V127). Under 16 a parent answers from their email, with no account, and can
 * take the answer back from the same link; the teacher confirms that it was a parent, or notes an agreement on paper.
 * Until then, and after it is taken back - by the parent or by the student - the student sees only /acord. Each step is told
 * by email to whoever it concerns. From 16: {@link ClassSignUpE2eTest}. Needs Mailpit.
 */
class ConsentE2eTest extends E2eBase {

    private static final String PASS = "TestAcord1!";
    private static final String OPENED = "Contul tău Math LMS e deschis";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aStudentUnder16IsLetInByAParentWhoCanTakeItBack() {
        String name = "Elev Minor " + System.nanoTime();
        String student = freshEmail("minor");
        String parent = freshEmail("mama");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + System.nanoTime());
        signUpToClass(classId, name, student, PASS);
        String teacher = newTeacher(classId, "Prof Confirma", PASS);

        // The student: under 16, so a parent is asked; no other page opens meanwhile
        submitLogin(student, PASS);
        waitForText("Ai împlinit 16 ani?");
        clickLabel("Nu, am mai puțin de 16 ani");
        field("Emailul părintelui").sendKeys(parent);
        clickText("Trimite cererea");
        waitForText("Așteptăm acordul părintelui");
        open("/quizzes");
        waitForText("Așteptăm acordul părintelui");
        assertThat(driver.getCurrentUrl()).endsWith("/acord");

        // The parent, from the email: who the account belongs to, their name, the tick
        String answer = pathOf(Mailbox.linkTo(parent, "/acord-parinte"));
        open(answer);
        waitForText("Contul lui " + name);
        field("Numele tău").sendKeys("Maria Minor");
        clickText("Sunt de acord");
        waitForText("Bifează că ești părintele sau tutorele legal.");
        clickLabel("Sunt părintele sau tutorele legal");
        clickText("Sunt de acord");
        waitForText("se deschide după ce profesorul confirmă");

        // What was noted, by email, with the same link to change their mind
        Mailbox.Email noted = Mailbox.email(parent, "Am notat acordul tău pentru contul lui " + name,
                "Contul se deschide după ce profesorul confirmă că ai răspuns tu.");
        assertThat(noted.linkTo("/acord-parinte")).isEqualTo(answer);
        assertThat(Mailbox.emails(student)).extracting(Mailbox.Email::subject).doesNotContain(OPENED); // not yet

        // The student typed that address, so the account waits for a teacher, who sees who answered and from where
        open("/quizzes");
        waitForText("Așteptăm confirmarea profesorului");
        clickText("Deconectează-te");
        wait.until(ExpectedConditions.urlContains("/login"));
        login(teacher, PASS);
        open("/admin/students");
        assertThat(byTestId("consents-to-confirm").getText()).contains("De confirmat (1)", name, "Maria Minor", parent);
        clickText("Confirm");
        waitForText("Confirmat. Contul e deschis.");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='consents-to-confirm']")));
        logout();

        // The student is told by email that the account is open
        open(Mailbox.email(student, OPENED, "Salut, " + name + "!").linkTo("/"));
        login(student, PASS);
        assertThat(byTestId("welcome").getText()).contains(name);

        // The same link, later: the parent changes their mind and the account closes again
        open(answer);
        clickText("Retrag acordul");
        waitForText("Contul lui " + name + " se oprește");
        clickText("Nu sunt de acord");
        waitForText("Răspunsul e: nu sunt de acord");

        open("/quizzes");
        waitForText("Contul tău e oprit");
        assertThat(driver.getCurrentUrl()).endsWith("/acord");
    }

    @Test
    void theStudentTakesTheAgreementBackAndTheParentIsAskedAgainByEmail() {
        String name = "Elev Retrage " + System.nanoTime();
        String student = freshEmail("retrage");
        String parent = freshEmail("tata");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + System.nanoTime());
        signUpToClass(classId, name, student, PASS);
        signedIn(student, PASS).askParent(parent);
        String answer = pathOf(Mailbox.linkTo(parent, "/acord-parinte"));
        open(answer);
        agreeAsParent("Dan Retrage");
        waitForText("se deschide după ce profesorul confirmă");
        signedIn(ADMIN, PASSWORD).confirmConsent(student);
        signedIn(student, PASS).finishTour();

        // The student, in Contul meu: the account stops at once
        login(student, PASS);
        open("/account");
        waitForText("Părintele tău a fost de acord");
        clickText("Retrag acordul");
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
        waitForText("Ai retras acordul pentru cont.");
        open("/quizzes");
        waitForText("Contul tău e oprit");
        assertThat(driver.getCurrentUrl()).endsWith("/acord");

        // The parent is told by email; the link in it asks them again
        Mailbox.Email withdrawn = Mailbox.email(parent, name + " a retras acordul pentru cont", "așa că acum contul e oprit");
        assertThat(withdrawn.text()).contains("Testele și notele nu s-au șters.");
        open(withdrawn.linkTo("/acord-parinte"));
        waitForText(name + " a retras acordul, așa că acum contul e oprit.");
        agreeAsParent("Dan Retrage");
        waitForText("Acordul e dat"); // at once: the teacher confirmed this address the first time
        Mailbox.email(student, OPENED, "Salut, " + name + "!");

        open("/");
        assertThat(byTestId("welcome").getText()).contains(name);
    }

    /** On the page of the parent's link: their name, the tick, "Sunt de acord". */
    private void agreeAsParent(String parentName) {
        field("Numele tău").sendKeys(parentName);
        clickLabel("Sunt părintele sau tutorele legal");
        clickText("Sunt de acord");
    }

    @Test
    void theTeacherNotesAnAgreementBroughtOnPaper() {
        String name = "Elev Hartie " + System.nanoTime();
        String student = freshEmail("hartie");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + System.nanoTime());
        signUpToClass(classId, name, student, PASS);
        String teacher = newTeacher(classId, "Prof Hartie", PASS);

        login(teacher, PASS);
        open("/admin/students");
        assertThat(byTestId("missing-consents").getText()).contains("Acordul părinților (1)", name);
        chooseFromMenu(name, "Acordul pentru cont");
        clickText("Am acordul pe hârtie");
        waitForText("Acordul e notat.");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='missing-consents']")));
        logout();

        login(student, PASS);
        assertThat(byTestId("welcome").getText()).contains(name);
    }
}
