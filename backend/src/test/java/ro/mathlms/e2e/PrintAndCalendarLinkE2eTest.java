package ro.mathlms.e2e;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.PrintsPage;
import org.openqa.selenium.print.PrintOptions;
import org.openqa.selenium.support.ui.ExpectedConditions;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * What a student takes out of the app: the mistake notebook and the formula sheet on paper (the PDF Chrome really
 * prints is read back), and the private calendar link a phone subscribes to. New accounts (Mailpit).
 */
class PrintAndCalendarLinkE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestTipar1!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void theNotebookAndTheFormulaSheetPrintWithoutTheMenus() throws IOException {
        long stamp = System.nanoTime();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String email = freshEmail("tipar");
        long classId = admin.createClass("E2E invitatie " + stamp);
        newClassmate(classId, "Elev Tipar " + stamp, email, STUDENT_PASSWORD);
        ApiSeeder student = signedIn(email, STUDENT_PASSWORD);
        student.finishTour();
        long quizId = admin.createQuiz("E2E exersez " + stamp, classId, null, false, 1);
        admin.addChoice(quizId, 0, "Cât face 2 + 2?", "4", "5", null);
        admin.addChoice(quizId, 1, "Cât face 3 ori 3?", "9", "6", null);
        admin.publish(quizId);
        student.takeAndSubmit(quizId, "4", "6");
        student.send("POST", "/api/student/formula-sheet",
                Map.of("name", "Aria cercului", "latex", "A = \\pi r^2", "note", "cu raza, nu diametrul"));

        login(email, STUDENT_PASSWORD);
        open("/caiet-greseli/tipar");
        waitForText("Cât face 3 ori 3?");
        assertThat(printed()).contains("Caietul meu de greșeli", "Cât face 3 ori 3?")
                .doesNotContain("Cât face 2 + 2?", "Înapoi la caiet", "Salvează ca PDF");

        open("/fisa-formule/tipar");
        waitForText("Aria cercului");
        assertThat(printed()).contains("Fișa de formule", "Aria cercului", "cu raza, nu diametrul")
                .doesNotContain("Repetă", "Acasă");
    }

    @Test
    void theCalendarLinkGivesTheHomeworkToAPhoneUntilItIsRevoked() throws Exception {
        long stamp = System.nanoTime();
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String email = freshEmail("calendar");
        long classId = admin.createClass("E2E invitatie " + stamp);
        newClassmate(classId, "Elev Calendar " + stamp, email, STUDENT_PASSWORD);
        signedIn(email, STUDENT_PASSWORD).finishTour();
        String title = "E2E exersez " + stamp;
        long quizId = admin.createQuiz(title, classId, null, false, null);
        admin.addChoice(quizId, 0, "Cât face 2 + 2?", "4", "5", null);
        admin.publish(quizId);
        admin.assign(quizId, classId, Instant.now().plus(3, ChronoUnit.DAYS));

        login(email, STUDENT_PASSWORD);
        open("/calendar");
        clickText("Generează linkul privat");
        String link = calendarLink();
        waitForText("Abonamentul este activ.");

        // As the phone asks for it: no sign-in, only the link
        HttpResponse<String> feed = fetch(link);
        assertThat(feed.statusCode()).isEqualTo(200);
        assertThat(feed.headers().firstValue("Content-Type").orElse("")).startsWith("text/calendar");
        String unfolded = feed.body().replace("\r\n ", ""); // the format folds long lines
        assertThat(unfolded).startsWith("BEGIN:VCALENDAR").contains("BEGIN:VEVENT", title);

        // A new link closes the old one, and „Revocă linkul” closes that too
        clickText("Generează link nou");
        wait.until(d -> !calendarLink().equals(link));
        String second = calendarLink();
        assertThat(fetch(link).statusCode()).isEqualTo(404);
        assertThat(fetch(second).statusCode()).isEqualTo(200);
        clickText("Revocă linkul");
        byTestId("confirm-yes").click();
        wait.until(ExpectedConditions.elementToBeClickable(By.xpath("//button[normalize-space()='Generează linkul privat']")));
        assertThat(fetch(second).statusCode()).isEqualTo(404);
    }

    private String calendarLink() {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("input[aria-label='Adresa calendarului']"))).getDomProperty("value");
    }

    private static HttpResponse<String> fetch(String link) throws IOException, InterruptedException {
        // The link carries the app's public address; the path is what counts here
        return HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(API_URL + URI.create(link).getRawPath())).build(),
                HttpResponse.BodyHandlers.ofString());
    }

    /** The text of the page as printed. */
    private String printed() throws IOException {
        byte[] pdf = Base64.getDecoder().decode(((PrintsPage) driver).print(new PrintOptions()).getContent());
        try (PDDocument document = Loader.loadPDF(pdf)) {
            return new PDFTextStripper().getText(document).replaceAll("\\s+", " ");
        }
    }
}
