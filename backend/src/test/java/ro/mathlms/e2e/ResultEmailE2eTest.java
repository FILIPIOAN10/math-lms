package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.support.ui.ExpectedConditions;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * "Rezultatul ... este gata": once the teacher finalizes a paper, the student and their parent each get an email with the
 * grade, and its link opens the paper after the login. Not before: the points marked by themselves are no grade. Needs
 * Mailpit and a backend with NOTIFY_RESULT_READY=true. Tests "E2E elev ...", removed by deploy/dev-cleanup-e2e.sql.
 */
class ResultEmailE2eTest extends E2eBase {

    private static final String PASS = "TestRezultat1!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void theStudentAndTheParentGetTheGradeByEmailOnceThePaperIsFinalized() {
        long stamp = System.nanoTime();
        String name = "Elev Rezultat " + stamp;
        String student = freshEmail("elevrezultat");
        String parent = freshEmail("parinterezultat");
        String title = "E2E elev " + stamp;
        long classId = newStudent(name, student, PASS);
        newParent(student, "Parinte Rezultat " + stamp, parent, PASS);
        String teacher = newTeacher(classId, "Profesor Rezultat " + stamp, PASS);
        ApiSeeder teacherApi = signedIn(teacher, PASS);
        long quizId = teacherApi.createQuiz(title, classId, null, false, 1);
        teacherApi.addChoice(quizId, 0, "Cât face $2+2$?", "patru", "cinci", null); // 5 p, marked by itself
        teacherApi.addOpen(quizId, 1, "Demonstrează că suma este pară.", 10);
        teacherApi.publish(quizId);
        ApiSeeder studentApi = signedIn(student, PASS);
        studentApi.finishTour();
        long attemptId = studentApi.takeAndSubmit(quizId, "patru");
        signedIn(parent, PASS).finishTour();
        String toStudent = "Rezultatul testului „" + title + "” este gata";
        String toParent = "Rezultatul lui " + name + " la „" + title + "” este gata";

        login(teacher, PASS);
        GradingPage grading = new GradingPage(driver, wait);
        grading.openAttempt(name, title);
        grading.givePoints(7);
        assertThat(Mailbox.emails(student)).extracting(Mailbox.Email::subject).doesNotContain(toStudent);
        assertThat(Mailbox.emails(parent)).extracting(Mailbox.Email::subject).doesNotContain(toParent);
        grading.finalizeGrade();
        logout();

        // The student: 5 + 7 of 15, and the link leads to the paper
        Mailbox.Email mine = Mailbox.email(student, toStudent, "Salut, " + name + "!");
        assertThat(mine.text()).contains("Nota ta: 12 / 15 puncte (80%).");
        openSignedOut(mine.linkTo("/quizzes/attempts/" + attemptId + "/result"), student);
        assertThat(new ResultPage(driver, wait).finalScore()).contains("12").contains("15");
        logout();

        // The parent: the same grade, on the child's paper
        Mailbox.Email theirs = Mailbox.email(parent, toParent, "al lui " + name + " a fost corectat");
        assertThat(theirs.text()).contains("Nota: 12 / 15 puncte (80%).");
        openSignedOut(theirs.linkTo("/parent/children/"), parent);
        assertThat(driver.getCurrentUrl()).endsWith("/attempts/" + attemptId);
        waitForText("Răspunsul elevului");
        assertThat(bodyText()).contains(title);
    }

    /** A link from an email, on a browser where nobody is signed in: the login first, then the page it names. */
    private void openSignedOut(String path, String email) {
        open(path);
        wait.until(ExpectedConditions.urlContains("/login"));
        submitLogin(email, PASS);
        wait.until(ExpectedConditions.urlToBe(BASE_URL + path));
    }
}
