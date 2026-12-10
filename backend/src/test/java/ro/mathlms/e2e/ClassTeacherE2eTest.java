package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Chapter 3, the class's teacher: a new teacher starts at "Primii pași", "0 din 4 făcuți"; a class the admin hands them with
 * "Schimbă profesorul" becomes theirs (the first step is ticked) and stays out of another teacher's sight. Needs Mailpit
 * for the new teacher.
 */
class ClassTeacherE2eTest extends E2eBase {

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aClassHandedToANewTeacherIsTheirsAndNoOneElses() {
        String email = freshEmail("profclasa");
        ApiSeeder admin = new ApiSeeder(API_URL);
        admin.login(ADMIN, PASSWORD);
        String teacherName = "Profesor Clasa " + System.nanoTime(); // unique: earlier runs left their own
        new ApiSeeder(API_URL).signUp(admin.teacherInvite(), teacherName, email, "TestProf3!");
        new ApiSeeder(API_URL).confirmEmail(Mailbox.linkTo(email, "/verify-email"));
        admin.approve(email, "TEACHER");
        ApiSeeder teacher = new ApiSeeder(API_URL);
        teacher.login(email, "TestProf3!");
        teacher.finishTour();
        String className = "E2E clasa " + System.nanoTime();
        admin.createClass(className);

        login(email, "TestProf3!");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='first-run']"), "0 din 4 făcuți"));
        logout();

        login(ADMIN, PASSWORD);
        open("/admin/content");
        chooseFromMenu(className, "Schimbă profesorul");
        new Select(byTestId("class-teacher-select")).selectByVisibleText(teacherName);
        clickText("Salvează");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(
                By.xpath("//*[@data-testid='class-card'][.//p[normalize-space()='" + className + "']]"),
                "Profesor: " + teacherName));
        logout();

        login(email, "TestProf3!");
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='first-run']"), "1 din 4 făcuți"));
        open("/admin/content");
        waitForText(className);
        logout();

        login(TEACHER, PASSWORD);
        open("/admin/content");
        waitForText("Clase");
        assertThat(bodyText()).doesNotContain(className);
    }
}
