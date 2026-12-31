package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;

import static org.assertj.core.api.Assertions.assertThat;

/** „Spune-ne ce nu merge”: from the account's menu on a computer, from the search on a phone, to the admin's list. */
class FeedbackE2eTest extends E2eBase {

    @Test
    void whatAStudentWritesReachesTheAdminWhoTicksItOff() {
        String fromMenu = "Nu merge poza " + System.nanoTime();
        String fromPhone = "Nu merge butonul " + System.nanoTime();
        login(STUDENT, PASSWORD);
        open("/progress");
        byTestId("account-menu").click();
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='menuitem' and normalize-space()='Spune-ne ce nu merge']"))).click();
        write(fromMenu);

        usePhoneScreen();
        open("/quizzes");
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='open-search']"))).click();
        WebElement search = wait.until(ExpectedConditions.elementToBeClickable(
                By.cssSelector("[data-testid='command-palette'] input")));
        search.sendKeys("problema", Keys.ENTER);
        write(fromPhone);
        logout();

        login(ADMIN, PASSWORD);
        open("/admin/feedback");
        assertThat(row(fromMenu).getText()).contains(STUDENT_NAME).contains("pagina /progress");
        assertThat(row(fromPhone).getText()).contains("pagina /quizzes");
        press(fromMenu, "Rezolvat");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(rowWith(fromMenu)));

        // „Răspunde”: the message is done with, and the student finds the answer in the bell
        press(fromPhone, "Răspunde");
        field("Răspunsul tău").sendKeys("Am reparat butonul.");
        press(fromPhone, "Trimite răspunsul");
        wait.until(ExpectedConditions.invisibilityOfElementLocated(rowWith(fromPhone)));
        logout();
        login(STUDENT, PASSWORD);
        openBell();
        waitForText("Am reparat butonul.");
    }

    private void write(String message) {
        field("Ce s-a întâmplat?").sendKeys(message);
        clickText("Trimite");
        waitForText("Mulțumim! Mesajul a ajuns la administrator.");
    }

    private void press(String message, String button) {
        row(message).findElement(By.xpath(".//button[normalize-space()='" + button + "']")).click();
    }

    private static By rowWith(String message) {
        return By.xpath("//li[@data-testid='feedback-row'][contains(., '" + message + "')]");
    }

    private WebElement row(String message) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(rowWith(message)));
    }
}
