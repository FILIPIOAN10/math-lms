package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The end of the school year, on Clase: „An școlar nou” moves the students of a 5th grade to a new 6th grade with an
 * empty gradebook and puts the old class in „Arhivă” with its grades; „Arhivează” hides one class from its students and
 * „Scoate din arhivă” gives it back whole. A teacher of its own, so nobody else's classes are touched. Needs Mailpit.
 */
class SchoolYearE2eTest extends E2eBase {

    private static final String PASS = "TestAnScolar1!";

    private final long stamp = System.nanoTime();
    private final String fifth = "E2E clasa 5A " + stamp;
    private final String student = freshEmail("elevan");
    private final String quizTitle = "E2E clasa " + stamp;
    private String teacher;
    private long classId;

    /** A 5th grade with one student, who has the grade 10 at its one test. */
    @BeforeEach
    void aClassWithAGrade() {
        assumeMailpit();
        classId = signedIn(ADMIN, PASSWORD).createClass(fifth);
        newClassmate(classId, "Elev An " + stamp, student, PASS);
        teacher = newTeacher(classId, "Profesor An " + stamp, PASS);
        signedIn(student, PASS).finishTour();
        ApiSeeder prof = signedIn(teacher, PASS);
        long quizId = prof.createQuiz(quizTitle, classId, null, false, null);
        prof.addChoice(quizId, 0, "Cât face 2 + 2?", "4", "5", null);
        prof.publish(quizId);
        signedIn(student, PASS).takeAndSubmit(quizId, "4");
        prof.assign(quizId, classId, Instant.now().plus(Duration.ofDays(3)));
    }

    @Test
    void theNewYearOpensTheNextClassWithTheSameStudentsAndNoGrades() {
        String sixth = "E2E clasa 6A " + stamp;
        login(teacher, PASS);
        open("/admin/content");
        assertThat(card(fifth).getText()).contains("1 elev", "1 test", "media 10");
        clickText("An școlar nou");
        WebElement row = byTestId("school-year-row"); // the one class of this teacher
        assertThat(row.getText()).contains(fifth + " · 1 elev");
        assertThat(new Select(row.findElement(By.tagName("select"))).getFirstSelectedOption().getText())
                .isEqualTo("trec în clasa…");
        assertThat(row.findElement(By.tagName("input")).getAttribute("value")).isEqualTo(sixth);
        waitForText("1 clasă intră în arhivă, 1 clasă nouă se deschide.");
        clickText("Începe anul nou");

        waitForText("Anul școlar nou a început: 1 clasă nouă, 1 clasă în arhivă.");
        assertThat(card(sixth).getText()).contains("1 elev", "0 teste", "fără note încă");
        assertThat(driver.findElements(By.cssSelector("[data-testid='class-card']"))).hasSize(1);
        openClass(sixth);
        waitForText("Elev An " + stamp);

        // The old one is under „Arhivă”, its gradebook still to be read
        open("/admin/content");
        WebElement old = archived(fifth);
        assertThat(old.getText()).contains("1 elev", "1 test", "media 10", "arhivată pe");
        old.findElement(By.xpath(".//button[normalize-space()='Deschide']")).click();
        WebElement book = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//table[@aria-label='Catalogul clasei' or .//th[normalize-space()='Media']]")));
        assertThat(book.getText()).contains("Elev An " + stamp, quizTitle, "10");
        assertThat(bodyText()).contains("se poate doar citi, iar elevii nu o mai văd");
        logout();

        login(student, PASS); // the student has the new class only
        open("/content");
        waitForText(sixth);
        assertThat(bodyText()).doesNotContain(fifth);
    }

    @Test
    void aClassTakenOutOfTheArchiveComesBackWithItsTestAndHomework() {
        login(teacher, PASS);
        open("/admin/content");
        chooseFromMenu(fifth, "Arhivează");
        waitForText("Muți clasa „" + fifth + "” în arhivă?");
        byTestId("confirm-yes").click();
        waitForText("Clasa „" + fifth + "” e în arhivă.");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='class-card']")));
        ApiSeeder child = signedIn(student, PASS);
        assertThat(child.send("GET", "/api/me/classes", null).toString()).doesNotContain(fifth);
        assertThat(child.myHomeworkQuizIds()).isEmpty();

        String inArchive = archived(fifth).findElement(By.cssSelector("p")).getText(); // with its school year after it
        assertThat(inArchive).matches(java.util.regex.Pattern.quote(fifth) + " \\(\\d{4}–\\d{4}\\)");
        chooseFromMenu(inArchive, "Scoate din arhivă");
        waitForText("„" + fifth + "” e din nou între clasele tale, iar elevii ei o văd.");
        assertThat(card(fifth).getText()).contains("1 elev", "1 test", "media 10");
        assertThat(driver.findElements(By.cssSelector("[data-testid='class-archive']"))).isEmpty();
        assertThat(child.send("GET", "/api/me/classes", null).toString()).contains(fifth);
        assertThat(child.myHomeworkQuizIds()).hasSize(1);
    }

    private WebElement card(String name) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='class-card'][.//p[normalize-space()='" + name + "']]")));
    }

    /** The class in „Arhivă”, unfolded first. */
    private WebElement archived(String name) {
        WebElement archive = wait.until(ExpectedConditions.presenceOfElementLocated(
                By.cssSelector("[data-testid='class-archive']")));
        if (archive.getDomAttribute("open") == null) {
            archive.findElement(By.tagName("summary")).click();
        }
        return wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='archived-class'][.//p[starts-with(normalize-space(), '" + name + "')]]")));
    }
}
