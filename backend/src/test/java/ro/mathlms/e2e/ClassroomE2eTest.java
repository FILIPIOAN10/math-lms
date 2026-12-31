package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.MultiFormatReader;
import com.google.zxing.NotFoundException;
import com.google.zxing.client.j2se.BufferedImageLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import org.openqa.selenium.By;
import org.openqa.selenium.Keys;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chromium.ChromiumDriver;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;
import org.openqa.selenium.support.ui.WebDriverWait;

import javax.imageio.ImageIO;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.time.Duration;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 6 of the chat test guide, La clasă: a live session (the teacher's projector in one browser, a student's phone in
 * another, a second student through the API) from the code to the report; and a test on paper - two variants printed
 * with their QR codes and barem, one student handing in their sheet through the QR link, the teacher scanning in the
 * other's. Every account is new (Mailpit); the classes are "E2E invitatie …", the tests "E2E la clasa …", which
 * deploy/dev-cleanup-e2e.sql removes.
 */
class ClassroomE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestLaClasa1!";
    private static final String TEACHER_PASSWORD = "TestLaClasa2!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void aLiveSessionRunsFromTheCodeOnTheProjectorToTheReportWithAStudentsPhoneFollowingIt() {
        long stamp = System.nanoTime();
        String phone = "Elev Telefon " + stamp;
        String api = "Elev Api " + stamp;
        String phoneEmail = freshEmail("livetel");
        String apiEmail = freshEmail("liveapi");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        newClassmate(classId, phone, phoneEmail, STUDENT_PASSWORD);
        newClassmate(classId, api, apiEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Live " + stamp, TEACHER_PASSWORD);
        signedIn(phoneEmail, STUDENT_PASSWORD).finishTour();
        ApiSeeder other = signedIn(apiEmail, STUDENT_PASSWORD);
        other.finishTour();
        String title = "E2E la clasa " + stamp;
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = author.createQuiz(title, classId, null, false, null);
        author.addChoice(quizId, 0, "Cât face 7 + 8?", "15", "16", null);
        author.addItem(quizId, numeric(1, "Cât face 3 · 3?", "9"));
        author.publish(quizId);

        // The teacher: „Pornește la clasă” from the test's menu → the class, no countdown → the projector shows a code
        login(teacher, TEACHER_PASSWORD);
        open("/admin/quizzes");
        chooseFromMenu(title, "Pornește la clasă");
        new Select(wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("live-class"))))
                .selectByVisibleText("E2E invitatie " + stamp);
        clickText("Pornește");
        wait.until(ExpectedConditions.urlMatches("/admin/live/\\d+$"));
        String code = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='live-code']"))).getText().replaceAll("[^0-9]", "");
        assertThat(code).hasSize(6);
        assertThat(byTestId("live-joined").getText()).isEqualTo("Au intrat: 0");

        WebDriver phoneBrowser = createBrowser();
        try {
            // The phone: /live → the code → „Ai intrat”; the other student joins too; the projector names both
            onPhone(phoneBrowser, () -> {
                login(phoneEmail, STUDENT_PASSWORD);
                open("/live");
                wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("live-code"))).sendKeys(code);
                clickText("Intră");
                waitForText("Ai intrat. Așteaptă prima întrebare…");
            });
            long sessionId = other.joinLive(code);
            wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='live-joined']"), "Au intrat: 2"));
            assertThat(byTestId("live-presenter").getText()).contains(phone, api, title);

            // A grilă: the phone right, the other wrong; the projector counts, then shows how the answers split
            clickText("Prima întrebare (Space)");
            waitForText("Întrebarea 1 din 2");
            onPhone(phoneBrowser, () -> {
                WebElement right = wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                        "//*[@data-testid='live-player']//button[.//*[normalize-space()='15']]")));
                assertThat(bodyText()).contains("Cât face 7 + 8?");
                right.click();
                wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='live-feedback']"), "Răspuns trimis ✓"));
            });
            // everyone answered: the results go up by themselves, and the next question comes 5 s later
            other.answerLive(sessionId, "16");
            wait.until(ExpectedConditions.textToBePresentInElementLocated(
                    By.cssSelector("[data-testid='live-answered']"), "1 corecte"));
            assertThat(driver.findElements(By.cssSelector("[data-testid^='live-count-']")))
                    .extracting(WebElement::getText).containsExactlyInAnyOrder("1", "1");
            assertThat(byTestId("live-next").getText()).startsWith("Următoarea întrebare în");
            onPhone(phoneBrowser, () -> wait.until(ExpectedConditions.textToBe(
                    By.cssSelector("[data-testid='live-feedback']"), "Corect!")));

            // A number: the phone writes 9, the other 8; the reveal names the right value and the wrong one
            waitForText("Întrebarea 2 din 2");
            onPhone(phoneBrowser, () -> {
                WebElement answer = wait.until(ExpectedConditions.elementToBeClickable(
                        By.cssSelector("input[aria-label='Răspunsul tău']")));
                answer.sendKeys("9");
                clickText("Trimite");
                wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='live-feedback']"), "Răspuns trimis ✓"));
            });
            other.answerLive(sessionId, "8");
            WebElement reveal = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("[data-testid='live-numeric-reveal']")));
            assertThat(reveal.getText()).contains("Răspunsul corect: 9 (1 din 2)", "1 au scris 8");

            // „Încheie”: the report per question and per student; the phone is told it is over
            clickText("Încheie (Esc)");
            wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
            WebElement report = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("[data-testid='live-report']")));
            wait.until(ExpectedConditions.textToBePresentInElement(report, "Pe elevi"));
            assertThat(report.getText()).contains("Sesiunea s-a încheiat", "1/2 corecte");
            assertThat(row(report, phone)).endsWith("2/2");
            assertThat(row(report, api)).endsWith("0/2");
            onPhone(phoneBrowser, () -> waitForText("Sesiunea s-a încheiat. Mulțumim!"));

            // „Bilet de ieșire”: three questions of the chapter the class has not had, then who understood and who did not
            exitTicket(author, stamp, classId, phoneBrowser, other, phone, api);
        } finally {
            phoneBrowser.quit();
        }
    }

    private void exitTicket(ApiSeeder author, long stamp, long classId, WebDriver phoneBrowser, ApiSeeder other,
                            String phone, String api) {
        long chapterId = author.enChapterId("A1");
        long bank = author.createQuiz("E2E la clasa banca " + stamp, classId, null, false, null); // a draft: nobody had it
        for (int i = 0; i < 3; i++) {
            Map<String, Object> question = numeric(i, "Bilet " + stamp + ": cât face 5 + " + i + "?", String.valueOf(5 + i));
            question.put("enChapterId", chapterId);
            author.addItem(bank, question);
        }
        open("/admin/classes/" + classId);
        clickText("Bilet de ieșire");
        By option = By.cssSelector("#ticket-chapter option[value='" + chapterId + "']");
        wait.until(ExpectedConditions.presenceOfElementLocated(option));
        new Select(driver.findElement(By.id("ticket-chapter"))).selectByValue(String.valueOf(chapterId));
        clickText("Pornește");
        wait.until(ExpectedConditions.urlMatches("/admin/live/\\d+$"));
        String code = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='live-code']"))).getText().replaceAll("[^0-9]", "");
        onPhone(phoneBrowser, () -> {
            open("/live");
            wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("live-code"))).sendKeys(code);
            clickText("Intră");
            waitForText("Ai intrat. Așteaptă prima întrebare…");
        });
        long sessionId = other.joinLive(code);
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='live-joined']"), "Au intrat: 2"));
        clickText("Prima întrebare (Space)");
        for (int i = 1; i <= 3; i++) { // the next one comes by itself, five seconds after everyone answered
            waitForText("Întrebarea " + i + " din 3");
            String right = byTestId("live-statement").getAttribute("textContent").contains("5 + 0") ? "5"
                    : byTestId("live-statement").getAttribute("textContent").contains("5 + 1") ? "6" : "7";
            onPhone(phoneBrowser, () -> {
                waitForText("cât face 5 + " + (Integer.parseInt(right) - 5) + "?");
                wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("input[aria-label='Răspunsul tău']")))
                        .sendKeys(right);
                clickText("Trimite");
                wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='live-feedback']"), "Răspuns trimis ✓"));
            });
            other.answerLive(sessionId, "99");
            wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[data-testid='live-numeric-reveal']")));
        }
        clickText("Încheie (Esc)");
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
        assertThat(wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='ticket-understood']"))).getText()).contains("Au înțeles (1)", phone).doesNotContain(api);
        assertThat(byTestId("ticket-again").getText()).contains("De reluat (1)", api).doesNotContain(phone);
        clickText("Dă o temă de recuperare (1 elev)");
        waitForText("Temă de recuperare — A1");
        assertThat(driver.findElement(By.cssSelector("input[aria-label^='" + api + "']")).isSelected()).isTrue();
        assertThat(driver.findElement(By.cssSelector("input[aria-label^='" + phone + "']")).isSelected()).isFalse();
        open("/admin/quizzes");
        waitForText("E2E la clasa banca " + stamp);
        assertThat(bodyText()).doesNotContain("Bilet de ieșire ·");
    }

    @Test
    void aTestOnPaperIsPrintedInTwoVariantsHandedInThroughItsQrAndScannedInByTheTeacher() {
        long stamp = System.nanoTime();
        String byQr = "Elev Qr " + stamp;
        String scanned = "Elev Scanat " + stamp;
        String qrEmail = freshEmail("hartieqr");
        String scannedEmail = freshEmail("hartiescan");
        long classId = signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
        newClassmate(classId, byQr, qrEmail, STUDENT_PASSWORD);
        newClassmate(classId, scanned, scannedEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Hartie " + stamp, TEACHER_PASSWORD);
        signedIn(qrEmail, STUDENT_PASSWORD).finishTour();
        signedIn(scannedEmail, STUDENT_PASSWORD).finishTour();
        String title = "E2E la clasa " + stamp + " · hartie";
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = author.createQuiz(title, classId, null, false, null);
        author.addChoice(quizId, 0, "Cât face 6 + 6?", "12", "13", null);
        author.addChoice(quizId, 1, "Cât face 2 · 5?", "10", "7", null);
        author.publish(quizId);

        // „Tipărește” → the class, 2 variants, QR codes → the sheets, the barem and the scanning page
        login(teacher, TEACHER_PASSWORD);
        noPrintDialog(driver);
        open("/admin/quizzes");
        chooseFromMenu(title, "Tipărește");
        new Select(wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("print-class"))))
                .selectByVisibleText("E2E invitatie " + stamp);
        driver.findElement(By.xpath("//label[normalize-space()='2 (A/B)']/input")).click();
        clickText("Pregătește foile");
        String sheets = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.xpath("//a[normalize-space()='Deschide foile pentru tipar']"))).getAttribute("href");
        String barem = driver.findElement(By.xpath("//a[normalize-space()='Deschide baremul']")).getAttribute("href");
        String scanPage = driver.findElement(By.xpath("//a[normalize-space()='Scanez lucrările clasei']")).getAttribute("href");
        long printId = Long.parseLong(scanPage.replaceAll(".*/admin/tipar/(\\d+)/scanare$", "$1"));

        // The sheets: variant A and B, each with its QR code and both questions
        driver.get(sheets);
        for (String letter : List.of("A", "B")) {
            WebElement variant = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("[data-testid='variant-" + letter + "']")));
            assertThat(variant.getText()).contains(title, "Varianta " + letter, "Cât face 6 + 6?", "Cât face 2 · 5?");
            wait.until(d -> !variant.findElements(By.cssSelector("img[alt='Cod QR pentru varianta " + letter + "']")).isEmpty());
        }
        // The barem: each variant's right letters (the options are shuffled per variant)
        driver.get(barem);
        Map<String, List<String>> right = new HashMap<>();
        for (String letter : List.of("A", "B")) {
            WebElement variant = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("[data-testid='variant-" + letter + "']")));
            List<String> letters = variant.findElements(By.cssSelector("[data-testid='barem-letter'] b")).stream()
                    .map(b -> b.getText().replace(")", "").trim().toLowerCase()).toList();
            assertThat(letters).hasSize(2);
            right.put(letter, letters);
        }

        // The student, from the QR of variant A: both letters right → „Trimite lucrarea”
        String qrLink = BASE_URL + "/p/" + author.printToken(printId) + "/A";
        WebDriver phoneBrowser = createBrowser();
        try {
            onPhone(phoneBrowser, () -> {
                login(qrEmail, STUDENT_PASSWORD);
                driver.get(qrLink);
                wait.until(ExpectedConditions.textToBePresentInElementLocated(
                        By.cssSelector("[data-testid='paper-title']"), title));
                pickLetters(right.get("A"), true);
                clickText("Trimite lucrarea");
                wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='paper-done']"),
                        "Lucrarea a fost trimisă. Profesorul o corectează."));
            });
        } finally {
            phoneBrowser.quit();
        }

        // The teacher: one of two back; the other's sheet (variant B, first answer wrong) scanned in by hand
        driver.get(scanPage);
        waitForText("1 din 2 lucrări trimise");
        WebElement done = rosterRow(byQr);
        assertThat(done.getText()).startsWith("✓ ").contains("Varianta A");
        assertThat(done.findElement(By.xpath(".//a[normalize-space()='Corectează']")).getAttribute("href"))
                .matches(".*/admin/grading\\?attempt=\\d+$");
        rosterRow(scanned).findElement(By.xpath(".//button[normalize-space()='Scanez · B']")).click();
        waitForText(scanned + " · Varianta B");
        pickLetters(right.get("B"), false);
        clickText("Trimite lucrarea");
        waitForText("Lucrarea a intrat la corectare.");
        waitForText("2 din 2 lucrări trimise");
        assertThat(rosterRow(scanned).getText()).startsWith("✓ ").contains("Varianta B");

        // The grades: the QR sheet all right, the scanned one half
        var viaQr = signedIn(qrEmail, STUDENT_PASSWORD).myAttempts(quizId);
        var viaScan = signedIn(scannedEmail, STUDENT_PASSWORD).myAttempts(quizId);
        assertThat(viaQr).hasSize(1);
        assertThat(viaScan).hasSize(1);
        int max = viaQr.getFirst().get("maxScore").asInt();
        assertThat(viaQr.getFirst().get("score").asInt()).isEqualTo(max);
        assertThat(viaScan.getFirst().get("score").asInt() * 2).isEqualTo(max);
    }

    @Test
    void aLiveSessionSurvivesAReloadClosesWhenTheTimeIsUpReopensWithRAndEscCanBeTakenBack() {
        long stamp = System.nanoTime();
        String phone = "Elev Telefon " + stamp;
        String silent = "Elev Tacut " + stamp;
        String phoneEmail = freshEmail("livetel");
        String silentEmail = freshEmail("livetacut");
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        newClassmate(classId, phone, phoneEmail, STUDENT_PASSWORD);
        newClassmate(classId, silent, silentEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Live " + stamp, TEACHER_PASSWORD);
        signedIn(phoneEmail, STUDENT_PASSWORD).finishTour();
        ApiSeeder other = signedIn(silentEmail, STUDENT_PASSWORD);
        other.finishTour();
        String title = "E2E la clasa " + stamp + " · timp";
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = author.createQuiz(title, classId, null, false, null);
        author.addChoice(quizId, 0, "Cât face 4 + 4?", "8", "9", null);
        author.addChoice(quizId, 1, "Cât face 5 + 5?", "10", "11", null);
        author.publish(quizId);

        // „Pornește la clasă” with 30 s per question; the projector's QR code is the join page with the code filled in
        login(teacher, TEACHER_PASSWORD);
        open("/admin/quizzes");
        chooseFromMenu(title, "Pornește la clasă");
        new Select(wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("live-class")))).selectByVisibleText(className);
        driver.findElement(By.xpath("//label[normalize-space()='30 s']/input")).click();
        clickText("Pornește");
        String code = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='live-code']"))).getText().replaceAll("[^0-9]", "");
        String joinLink = readQr(wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("img[alt='Cod QR pentru intrare']"))));
        assertThat(joinLink).isEqualTo(BASE_URL + "/live?cod=" + code);

        WebDriver phoneBrowser = createBrowser();
        try {
            // The phone follows the QR link: the code is already in the box
            onPhone(phoneBrowser, () -> {
                login(phoneEmail, STUDENT_PASSWORD);
                driver.get(joinLink);
                assertThat(wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("live-code")))
                        .getAttribute("value")).isEqualTo(code);
                clickText("Intră");
                waitForText("Ai intrat. Așteaptă prima întrebare…");
            });
            other.joinLive(code);
            wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='live-joined']"), "Au intrat: 2"));

            // Space: the first question, with its countdown
            pressKey(Keys.SPACE);
            waitForText("Întrebarea 1 din 2");
            wait.until(ExpectedConditions.textMatches(By.cssSelector("[data-testid='live-answered']"), java.util.regex.Pattern.compile("0/2 au răspuns\\s*\\d+ s")));

            // The phone answers, then F5: still in the session, the answer kept, the buttons locked
            onPhone(phoneBrowser, () -> {
                wait.until(ExpectedConditions.elementToBeClickable(By.xpath(
                        "//*[@data-testid='live-player']//button[.//*[normalize-space()='8']]"))).click();
                wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='live-feedback']"), "Răspuns trimis ✓"));
                driver.navigate().refresh();
                wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='live-feedback']"), "Răspuns trimis ✓"));
                assertThat(bodyText()).contains("Cât face 4 + 4?", "întrebarea 1 din 2");
                assertThat(driver.findElements(By.cssSelector("[data-testid='live-player'] .grid button")))
                        .hasSize(2).allMatch(b -> !b.isEnabled());
                clickText("Nu am înțeles");
                waitForText("Profesorul vede.");
            });

            // The projector says how many did not understand, and the names only when asked
            WebElement help = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[data-testid='live-help']")));
            assertThat(help.getText()).contains("Un elev n-a înțeles").doesNotContain(phone);
            help.findElement(By.tagName("button")).click();
            wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='live-help']"), phone));

            // Only one of two answered: nothing moves until the 30 s are up, then the results go up by themselves
            wait.until(ExpectedConditions.textToBePresentInElementLocated(
                    By.cssSelector("[data-testid='live-answered']"), "1/2 au răspuns"));
            new WebDriverWait(driver, Duration.ofSeconds(45)).until(ExpectedConditions.textToBePresentInElementLocated(
                    By.cssSelector("[data-testid='live-answered']"), "1 corecte"));
            onPhone(phoneBrowser, () -> wait.until(ExpectedConditions.textToBe(
                    By.cssSelector("[data-testid='live-feedback']"), "Corect!")));

            // R before the next question comes (5 s): „Mai discutăm” opens the same question again, the answers stay
            pressKey("r");
            wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//button[normalize-space()='Arată rezultatele (Space)']")));
            assertThat(driver.findElements(By.cssSelector("[data-testid='live-next']"))).isEmpty();
            assertThat(bodyText()).contains("Întrebarea 1 din 2");
            assertThat(byTestId("live-answered").getText()).startsWith("1/2 au răspuns");
            onPhone(phoneBrowser, () -> wait.until(ExpectedConditions.textToBe(
                    By.cssSelector("[data-testid='live-feedback']"), "Răspuns trimis ✓")));

            // Esc asks first; „Anulează” leaves the session running, with the keys working again
            pressKey(Keys.ESCAPE);
            wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//button[normalize-space()='Anulează']"))).click();
            wait.until(ExpectedConditions.invisibilityOfElementLocated(By.cssSelector("[data-testid='confirm-yes']")));
            assertThat(driver.findElements(By.cssSelector("[data-testid='live-report']"))).isEmpty();
            pressKey(Keys.SPACE);
            wait.until(ExpectedConditions.textToBePresentInElementLocated(
                    By.cssSelector("[data-testid='live-answered']"), "1 corecte"));

            // Esc again, „Încheie” this time: the report, the silent student with nothing right
            pressKey(Keys.ESCAPE);
            wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
            WebElement report = wait.until(ExpectedConditions.visibilityOfElementLocated(
                    By.cssSelector("[data-testid='live-report']")));
            wait.until(ExpectedConditions.textToBePresentInElement(report, "Pe elevi"));
            assertThat(row(report, phone)).endsWith("1/2");
            onPhone(phoneBrowser, () -> waitForText("Sesiunea s-a încheiat. Mulțumim!"));
        } finally {
            phoneBrowser.quit();
        }
    }

    @Test
    void aPaperWithAnOpenProblemTakesAPhotoFromThePhoneIsGradedFromTheScanPageAndAnotherClassesQrIsRefused()
            throws IOException {
        long stamp = System.nanoTime();
        String student = "Elev Poza " + stamp;
        String outsider = "Elev Alta Clasa " + stamp;
        String studentEmail = freshEmail("hartiepoza");
        String outsiderEmail = freshEmail("hartiealta");
        String className = "E2E invitatie " + stamp;
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long classId = admin.createClass(className);
        long otherClassId = admin.createClass("E2E invitatie " + (stamp + 1));
        newClassmate(classId, student, studentEmail, STUDENT_PASSWORD);
        newClassmate(otherClassId, outsider, outsiderEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Poza " + stamp, TEACHER_PASSWORD);
        signedIn(studentEmail, STUDENT_PASSWORD).finishTour();
        signedIn(outsiderEmail, STUDENT_PASSWORD).finishTour();
        String title = "E2E la clasa " + stamp + " · problema";
        ApiSeeder author = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = author.createQuiz(title, classId, null, false, null);
        author.addChoice(quizId, 0, "Cât face 9 + 1?", "10", "11", null);
        author.addOpen(quizId, 1, "Rezolvă ecuația 2x = 8.", 5);
        author.publish(quizId);

        // One variant; the sheet's QR code is the hand-in link of this printing
        login(teacher, TEACHER_PASSWORD);
        noPrintDialog(driver);
        open("/admin/quizzes");
        chooseFromMenu(title, "Tipărește");
        new Select(wait.until(ExpectedConditions.visibilityOfElementLocated(By.id("print-class")))).selectByVisibleText(className);
        clickText("Pregătește foile");
        String sheets = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.xpath("//a[normalize-space()='Deschide foile pentru tipar']"))).getAttribute("href");
        String baremPage = driver.findElement(By.xpath("//a[normalize-space()='Deschide baremul']")).getAttribute("href");
        String scanPage = driver.findElement(By.xpath("//a[normalize-space()='Scanez lucrările clasei']")).getAttribute("href");
        long printId = Long.parseLong(scanPage.replaceAll(".*/admin/tipar/(\\d+)/scanare$", "$1"));
        driver.get(baremPage);
        String rightLetter = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector(
                "[data-testid='variant-A'] [data-testid='barem-letter'] b"))).getText().replace(")", "").trim();
        driver.get(sheets);
        WebElement qr = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='variant-A'] img[alt='Cod QR pentru varianta A']")));
        String qrLink = readQr(qr);
        assertThat(qrLink).isEqualTo(BASE_URL + "/p/" + author.printToken(printId) + "/A");

        WebDriver phoneBrowser = createBrowser();
        try {
            // A student of another class scans it: refused, nothing to fill in
            onPhone(phoneBrowser, () -> {
                login(outsiderEmail, STUDENT_PASSWORD);
                driver.get(qrLink);
                waitForText("Codul nu se potrivește cu un test al clasei tale.");
                assertThat(driver.findElements(By.cssSelector("[data-testid='paper-photo-input']"))).isEmpty();
                logout();
            });

            // The student: a photo of the page from the phone, the grilă letter, „Trimite lucrarea”
            onPhone(phoneBrowser, () -> {
                login(studentEmail, STUDENT_PASSWORD);
                driver.get(qrLink);
                wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='paper-title']"), title));
                WebElement hand = driver.findElement(By.xpath("//button[normalize-space()='Trimite lucrarea']"));
                assertThat(hand.isEnabled()).as("no page photographed yet").isFalse();
                try {
                    driver.findElement(By.cssSelector("[data-testid='paper-photo-input']"))
                            .sendKeys(samplePng().toAbsolutePath().toString());
                } catch (IOException e) {
                    throw new IllegalStateException(e);
                }
                // the phone checks the photo first; a drawing this plain may be held back as unreadable
                wait.until(d -> !d.findElements(By.cssSelector("[data-testid='paper-photo-problem']")).isEmpty()
                        || byTestId("paper-pages").getText().equals("O pagină încărcată."));
                if (!driver.findElements(By.cssSelector("[data-testid='paper-photo-problem']")).isEmpty()) {
                    clickText("Trimite-o oricum");
                }
                wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='paper-pages']"), "O pagină încărcată."));
                assertThat(driver.findElements(By.cssSelector("img[alt='Pagina 1']"))).hasSize(1);
                WebElement right = wait.until(ExpectedConditions.numberOfElementsToBe(
                        By.cssSelector("[data-testid='paper-choice'] [role='radio']"), 2)).stream()
                        .filter(b -> b.getText().trim().equalsIgnoreCase(rightLetter))
                        .findFirst().orElse(null);
                assertThat(right).isNotNull();
                right.click();
                wait.until(ExpectedConditions.attributeToBe(right, "aria-checked", "true"));
                clickText("Trimite lucrarea");
                wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='paper-done']"),
                        "Lucrarea a fost trimisă. Profesorul o corectează."));
            });
        } finally {
            phoneBrowser.quit();
        }

        // The teacher: „Corectează” from the scanning page opens that paper, with the photo next to the problem
        driver.get(scanPage);
        waitForText("1 din 1 lucrări trimise");
        driver.get(rosterRow(student).findElement(By.xpath(".//a[normalize-space()='Corectează']")).getAttribute("href"));
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector(
                "img[alt='Rezolvarea trimisă de elev, pagina 1 din 1']")));
        GradingPage grading = new GradingPage(driver, wait);
        grading.givePoints(3);
        grading.finalizeGrade();

        // The student's „Testele mele”: 5 + 3 of 10 p → nota 8,20
        logout();
        login(studentEmail, STUDENT_PASSWORD);
        open("/quizzes");
        WebElement grade = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='quiz-card'][contains(normalize-space(.), '" + title + "')]//*[@data-testid='quiz-grade']")));
        assertThat(grade.getText()).contains("8,20");
    }

    // --- data ---

    private static Map<String, Object> numeric(int position, String statement, String answer) {
        Map<String, Object> item = new HashMap<>();
        item.put("type", "NUMERIC");
        item.put("position", position);
        item.put("statement", statement);
        item.put("points", 5);
        item.put("numericAnswer", answer);
        return item;
    }

    // --- the pages ---

    /** Runs {@code steps} in the second browser (the student's phone): every helper of the base class then drives it. */
    private void onPhone(WebDriver phone, Runnable steps) {
        WebDriver projector = driver;
        WebDriverWait projectorWait = wait;
        driver = phone;
        wait = new WebDriverWait(phone, Duration.ofSeconds(10));
        try {
            steps.run();
        } finally {
            driver = projector;
            wait = projectorWait;
        }
    }

    /** Sends a key to the page, as the teacher's keyboard does (the projector listens on the window). */
    private void pressKey(CharSequence key) {
        driver.findElement(By.tagName("body")).sendKeys(key);
    }

    /** The text of a QR code the page drew (a data: image). */
    private static String readQr(WebElement image) {
        String src = image.getAttribute("src");
        assertThat(src).startsWith("data:image/png;base64,");
        try {
            var picture = ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(src.substring(src.indexOf(',') + 1))));
            // A drawn picture, not a photo: looked for as in a photo, about one good code in twenty is not found
            return new MultiFormatReader().decode(new BinaryBitmap(new HybridBinarizer(new BufferedImageLuminanceSource(picture))),
                    Map.of(DecodeHintType.PURE_BARCODE, true)).getText();
        } catch (IOException | NotFoundException e) {
            throw new AssertionError("not a readable QR code", e);
        }
    }

    /** The print page opens the browser's print dialog by itself: not in a test. */
    private static void noPrintDialog(WebDriver browser) {
        ((ChromiumDriver) browser).executeCdpCommand("Page.addScriptToEvaluateOnNewDocument",
                Map.of("source", "window.print = () => {};"));
    }

    /** One line of the report's „Pe elevi”. */
    private static String row(WebElement report, String name) {
        return report.findElement(By.xpath(".//li[.//span[normalize-space()='" + name + "']]")).getText()
                .replaceAll("\\s+", " ").trim();
    }

    /** The scanning page's line for a student. */
    private WebElement rosterRow(String name) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='scan-roster']/li[contains(normalize-space(.), '" + name + "')]")));
    }

    /** The grilă letters, as on the sheet: the right ones, or the first one wrong when {@code allRight} is false. */
    private void pickLetters(List<String> right, boolean allRight) {
        List<WebElement> groups = wait.until(ExpectedConditions.numberOfElementsToBe(
                By.cssSelector("[data-testid='paper-choice'] [role='radiogroup']"), right.size()));
        for (int i = 0; i < groups.size(); i++) {
            String wanted = right.get(i);
            boolean wrong = !allRight && i == 0;
            WebElement button = groups.get(i).findElements(By.cssSelector("[role='radio']")).stream()
                    .filter(b -> b.getText().trim().equalsIgnoreCase(wanted) != wrong)
                    .findFirst().orElseThrow();
            button.click();
            wait.until(ExpectedConditions.attributeToBe(button, "aria-checked", "true"));
        }
    }
}
