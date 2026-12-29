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
 * class read-only, and gets nothing of another school's class nor of the staff pages. A test shared with the school is
 * copied by a colleague („Test nou” → „Ale școlii”). Needs Mailpit for the new accounts.
 */
class SchoolsE2eTest extends E2eBase {

    private static final String PASS = "TestScoala7!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    private void putInSchool(String email, String as) {
        org.openqa.selenium.WebElement input = field("Email (cont de profesor sau director)");
        input.clear();
        input.sendKeys(email);
        new Select(driver.findElement(By.xpath("//label[normalize-space()='Ca']/following-sibling::select")))
                .selectByVisibleText(as);
        // the toast of the step before sits over the button for a few seconds
        wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='toast']")));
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
        String principal = newTeacherAccount("Director Scoala", PASS);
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
                By.cssSelector("[data-testid='principal-class-numbers']"), "prea puține lucrări"));
        assertThat(byTestId("principal-class-numbers").getText()).contains("Elevi\n1");
        assertThat(bodyText()).doesNotContain("100%"); // one paper: an average would be that student's grade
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

    @Test
    void aTestSharedWithTheSchoolIsCopiedByAColleagueAndByNobodyElse() {
        long stamp = System.nanoTime();
        String title = "E2E scoala " + stamp;
        String author = newTeacherAccount("Profesor Autor", PASS);
        String colleague = newTeacherAccount("Profesor Coleg", PASS);
        String stranger = newTeacherAccount("Profesor Strain", PASS);
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        admin.createSchool("E2E scoala " + stamp, new String[] {author, "TEACHER"}, new String[] {colleague, "TEACHER"});
        admin.createSchool("E2E scoala " + System.nanoTime(), new String[][] {{stranger, "TEACHER"}});
        long classId = admin.createClass("E2E clasa " + stamp);
        admin.giveClassTo(classId, author);
        ApiSeeder prof = signedIn(author, PASS);
        long quizId = prof.createDraftQuiz(title, classId, false);
        prof.addChoice(quizId, 0, "Întrebare de împrumutat", "4", "5", null);
        prof.publish(quizId);
        assertThat(signedIn(colleague, PASS).send("GET", "/api/admin/quizzes/school", null)).as("not shared yet").isEmpty();

        login(author, PASS);
        open("/admin/quizzes");
        chooseFromMenu(title, "Partajează cu școala");
        waitForText("„" + title + "” e partajat cu școala.");
        logout();

        login(colleague, PASS);
        open("/admin/quizzes");
        clickText("Test nou");
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//button[starts-with(normalize-space(), 'Ale școlii')]")))
                .click();
        wait.until(ExpectedConditions.textToBePresentInElement(byTestId("school-quizzes"), title));
        assertThat(byTestId("school-quizzes").getText()).contains("de prof. Profesor Autor · 1 întrebare");
        driver.findElement(By.cssSelector("button[aria-label='Copiază „" + title + "” în testele mele']")).click();
        wait.until(ExpectedConditions.urlMatches("/admin/quizzes/\\d+$"));
        waitForText("Întrebare de împrumutat");
        assertThat(driver.getCurrentUrl()).doesNotEndWith("/" + quizId); // their own copy, still a draft
        assertThat(bodyText()).contains("Ciornă");

        assertThat(signedIn(stranger, PASS).send("GET", "/api/admin/quizzes/school", null)).as("another school").isEmpty();
    }
}
