package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The agreement a student's account needs (V127). Under 16 a parent answers from their email, with no account, and can
 * take the answer back from the same link; the teacher confirms that it was a parent, or notes an agreement on paper.
 * Until then, and after it is taken back, the student sees only /acord. From 16: {@link ClassSignUpE2eTest}. Needs Mailpit.
 */
class ConsentE2eTest extends E2eBase {

    private static final String PASS = "TestAcord1!";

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
