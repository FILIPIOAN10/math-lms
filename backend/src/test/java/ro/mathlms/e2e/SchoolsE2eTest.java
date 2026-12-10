package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 7.5 Școli: the admin creates a school on /admin/scoli and puts a teacher and a principal in it; the teacher's class
 * moves into the school. The principal sees only that school's classes, in numbers (never a student's name), opens one
 * class read-only, and gets nothing of another school's class nor of the staff pages. Needs Mailpit for the new accounts.
 */
class SchoolsE2eTest extends E2eBase {

    private static final String PASS = "TestScoala7!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    /** A teacher account (invite, sign-up, confirmation, approval), past the welcome tour. Returns its email. */
    private String staff(String fullName) {
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String email = freshEmail("scoala");
        new ApiSeeder(API_URL).signUp(admin.teacherInvite(), fullName, email, PASS);
        new ApiSeeder(API_URL).confirmEmail(Mailbox.linkTo(email, "/verify-email"));
        admin.approve(email, "TEACHER");
        signedIn(email, PASS).finishTour();
        return email;
    }

    private void putInSchool(String email, String as) {
        org.openqa.selenium.WebElement input = field("Email (cont de profesor sau director)");
        input.clear();
        input.sendKeys(email);
        new Select(driver.findElement(By.xpath("//label[normalize-space()='Ca']/following-sibling::select")))
                .selectByVisibleText(as);
        clickText("Pune în școală");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='schools']"), email));
    }

    @Test
    void thePrincipalSeesOnlyTheirSchoolsClassesInNumbersAndReadOnly() {
        long stamp = System.nanoTime();
        String school = "E2E scoala " + stamp;
        String studentEmail = freshEmail("elevscoala");
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        newClassmate(classId, "Elev Scolar Anonim", studentEmail, PASS);
        String teacher = newTeacher(classId, "Profesor Scoala", PASS);
        String principal = staff("Director Scoala");
        long otherClass = signedIn(ADMIN, PASSWORD).createClass("E2E clasa " + System.nanoTime());

        ApiSeeder prof = signedIn(teacher, PASS);
        long quizId = prof.createDraftQuiz("E2E scoala " + stamp, classId, false);
        prof.addChoice(quizId, 0, "2 + 2 =", "4", "5", null);
        prof.publish(quizId);
        signedIn(studentEmail, PASS).takeAndSubmit(quizId, "4"); // graded on the spot: 100%

        login(ADMIN, PASSWORD);
        open("/admin/scoli");
        field("Școală nouă").sendKeys(school);
        field("Localitatea").sendKeys("Cluj");
        clickText("Creează");
        waitForText(school + " · Cluj");
        driver.findElement(By.xpath("//*[@data-testid='schools']//div[.//h2[normalize-space()='" + school + " · Cluj']]"
                + "//button[normalize-space()='Oamenii școlii']")).click();
        waitForText("Nimeni încă.");
        putInSchool(teacher, "Profesor");
        putInSchool(principal, "Director");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='schools']"),
                "1 profesori · 1 directori · 1 clase"));
        logout();

        login(principal, PASS);
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='principal-home']"),
                className));
        String home = byTestId("principal-home").getText();
        assertThat(home).contains("Profesor Scoala").doesNotContain("E2E clasa").doesNotContain("Elev Scolar Anonim");

        byTestId("principal-home").findElement(By.xpath(".//a[.//h3[normalize-space()='" + className + "']]")).click();
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/director/clase/" + classId));
        wait.until(ExpectedConditions.textToBePresentInElementLocated(
                By.cssSelector("[data-testid='principal-class-numbers']"), "100%"));
        assertThat(byTestId("principal-class-numbers").getText()).contains("Elevi\n1");
        waitForText("E2E scoala " + stamp);
        assertThat(bodyText()).doesNotContain("Elev Scolar Anonim");
        // read-only: no button on the page beyond the menu and the way back
        assertThat(driver.findElements(By.xpath("//main//button"))).isEmpty();

        open("/director/clase/" + otherClass); // another school's class
        waitForText("Clasa nu există.");
        assertThat(driver.findElements(By.cssSelector("[data-testid='principal-class-numbers']"))).isEmpty();

        open("/admin/content"); // the staff pages are not the principal's
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/"));
        open("/admin/scoli");
        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/"));
    }
}
