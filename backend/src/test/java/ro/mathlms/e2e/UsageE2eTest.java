package ro.mathlms.e2e;

import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import tools.jackson.databind.JsonNode;

import static org.assertj.core.api.Assertions.assertThat;

/** Pages opened and tests handed in are counted, by role, and the admin reads the numbers on "Folosire". */
class UsageE2eTest extends E2eBase {

    @Test
    void aStudentsPagesAndTestShowInTheAdminsNumbers() {
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String title = "E2E folosire " + System.nanoTime();
        long quizId = admin.createDraftQuiz(title, null, false);
        admin.addChoice(quizId, 0, "Cât face $1+1$?", "doi", "trei", null);
        admin.publish(quizId);
        JsonNode before = admin.usage(1);

        login(STUDENT, PASSWORD);
        open("/quizzes/" + quizId + "/take");
        TakeQuizPage take = new TakeQuizPage(driver, wait);
        take.start();
        take.choose("doi");
        take.submit();
        logout(); // sends what is still waiting to be counted
        waitUntilCounted(admin, before);

        JsonNode after = admin.usage(1);
        assertThat(after.get("testsStarted").asLong()).isGreaterThan(before.get("testsStarted").asLong());
        assertThat(opened(after, "/quizzes/attempts/:id/result", "STUDENT"))
                .isGreaterThan(opened(before, "/quizzes/attempts/:id/result", "STUDENT"));

        login(ADMIN, PASSWORD);
        open("/admin/journal");
        clickText("Folosire");
        waitForText("Teste începute / predate");
        waitForText("/quizzes/attempts/:id/result");
        assertThat(driver.findElement(By.cssSelector("table[aria-label='Paginile cele mai deschise']")).getText())
                .contains("Elev").doesNotContain(STUDENT_NAME).doesNotContain(STUDENT);
        assertThat((Boolean) ((JavascriptExecutor) driver).executeScript(
                "return document.documentElement.scrollWidth <= window.innerWidth")).isTrue();
    }

    private void waitUntilCounted(ApiSeeder admin, JsonNode before) {
        wait.until(d -> admin.usage(1).get("testsSubmitted").asLong() > before.get("testsSubmitted").asLong());
    }

    private static long opened(JsonNode usage, String page, String role) {
        for (JsonNode row : usage.get("pages")) {
            if (row.get("page").asString().equals(page) && row.get("role").asString().equals(role)) {
                return row.get("count").asLong();
            }
        }
        return 0;
    }
}
