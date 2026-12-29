package ro.mathlms.e2e;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.By;
import org.openqa.selenium.JavascriptExecutor;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.Select;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Lot 3 of the chat test guide, Urmărire: a test's Statistici on figures known in advance (and „Schimbă răspunsul
 * corect” grading every paper again); „Pe capitole” with „Temă de recuperare” for the weak students only and „Descarcă
 * notele” with its diacritics; „Rapoarte pentru ședință” sent to the parent; „Test asemănător” for one student and the
 * comparison once it is done; a differentiated homework, one test per student at their level. Every account is new
 * (Mailpit); the classes are "E2E invitatie …", the books "E2E carte …" and the tests "E2E urmarire …", which
 * deploy/dev-cleanup-e2e.sql removes.
 */
class TrackingE2eTest extends E2eBase {

    private static final String STUDENT_PASSWORD = "TestUrmar1!";
    private static final String PARENT_PASSWORD = "TestUrmar2!";
    private static final String TEACHER_PASSWORD = "TestUrmar3!";

    @BeforeEach
    void needsMailpit() {
        assumeMailpit();
    }

    @Test
    void statisticsShowTheFiguresOfThreePapersAndChangingTheAnswerKeyGradesThemAgain() {
        long stamp = System.nanoTime();
        String all = "Elev Tot " + stamp;
        String half = "Elev Jumatate " + stamp;
        String none = "Elev Nimic " + stamp;
        long classId = newClass(stamp);
        String[] emails = {freshEmail("urmtot"), freshEmail("urmjum"), freshEmail("urmnimic")};
        newClassmate(classId, all, emails[0], STUDENT_PASSWORD);
        newClassmate(classId, half, emails[1], STUDENT_PASSWORD);
        newClassmate(classId, none, emails[2], STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Statistici " + stamp, TEACHER_PASSWORD);
        String title = quizTitle();
        long quizId = twoQuestionQuiz(signedIn(teacher, TEACHER_PASSWORD), title, classId, null);
        // 10, 5 and 0 of 10 points: the grades 10, 5,50 and 1
        signedIn(emails[0], STUDENT_PASSWORD).takeAndSubmit(quizId, "3", "10");
        signedIn(emails[1], STUDENT_PASSWORD).takeAndSubmit(quizId, "3", "12");
        signedIn(emails[2], STUDENT_PASSWORD).takeAndSubmit(quizId, "4", "12");

        login(teacher, TEACHER_PASSWORD);
        open("/admin/quizzes/" + quizId + "/stats");
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='stats-graded']"), "3"));
        assertThat(byTestId("stats-average").getText()).isEqualTo("nota 5,50");
        assertThat(byTestId("stats-average-points").getText()).isEqualTo("5 / 10 p · 50%");
        assertThat(bucket("sub 5")).isEqualTo("1");
        assertThat(bucket("5 – 6,99")).isEqualTo("1");
        assertThat(bucket("7 – 8,99")).isEqualTo("0");
        assertThat(bucket("9 – 10")).isEqualTo("1");

        // „Pe elevi”, the default tab: the weakest first, with the questions each one lost
        List<WebElement> students = wait.until(ExpectedConditions.numberOfElementsToBe(
                By.cssSelector("[data-testid='student-focus']"), 3));
        assertThat(students.get(0).getText()).contains(none, "nota 1", "0 / 10 p", "Greșite: 1, 2");
        assertThat(students.get(1).getText()).contains(half, "nota 5,50", "5 / 10 p", "Greșite: 2");
        assertThat(students.get(2).getText()).contains(all, "nota 10", "10 / 10 p", "Totul corect ✓");

        // „Pe întrebări”: how many got each question right, the hardest one marked
        clickTab("Pe întrebări");
        WebElement first = statsItem(1);
        WebElement second = statsItem(2);
        assertThat(first.getText()).contains("67%").doesNotContain("cel mai greu");
        assertThat(second.getText()).contains("33%", "cel mai greu");

        // „Schimbă răspunsul corect” on question 2: b) becomes right and the three papers are graded again
        second.findElement(By.xpath(".//button[contains(normalize-space(.), 'Schimbă răspunsul corect')]")).click();
        wait.until(d -> statsItem(2).findElement(By.xpath(".//button[normalize-space()='Asta e varianta corectă']")))
                .click();
        WebElement confirm = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[role='alertdialog'], [role='dialog']")));
        wait.until(ExpectedConditions.textToBePresentInElement(confirm, "Schimbi răspunsul corect la întrebarea 2?"));
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.cssSelector("[data-testid='stats-notice']"),
                "Răspunsul corect e acum b). S-au schimbat 3 note."));
        // now 5, 10 and 5 points: 6,67 on average, the grade 7
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='stats-average']"), "nota 7"));
        assertThat(statsItem(2).getText()).contains("67%");
    }

    @Test
    void theChapterMapGivesCatchUpHomeworkOnlyToTheWeakStudentAndTheGradesFileKeepsTheDiacritics() throws IOException {
        long stamp = System.nanoTime();
        String strong = "Ștefan Țurcanu " + stamp;
        String middle = "Ana Mijloc " + stamp;
        String weak = "Radu Slab " + stamp;
        String className = "E2E invitatie " + stamp;
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        String[] emails = {freshEmail("urmtare"), freshEmail("urmmijloc"), freshEmail("urmslab")};
        newClassmate(classId, strong, emails[0], STUDENT_PASSWORD);
        newClassmate(classId, middle, emails[1], STUDENT_PASSWORD);
        newClassmate(classId, weak, emails[2], STUDENT_PASSWORD);
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String chapter = "Fracții " + stamp;
        long chapterId = admin.createChapter(admin.createBook(classId, "E2E carte " + stamp), chapter);
        String teacher = newTeacher(classId, "Profesor Capitole " + stamp, TEACHER_PASSWORD);
        String title = quizTitle();
        long quizId = twoQuestionQuiz(signedIn(teacher, TEACHER_PASSWORD), title, classId, chapterId);
        signedIn(emails[0], STUDENT_PASSWORD).takeAndSubmit(quizId, "3", "10");
        signedIn(emails[1], STUDENT_PASSWORD).takeAndSubmit(quizId, "3", "12");
        signedIn(emails[2], STUDENT_PASSWORD).takeAndSubmit(quizId, "4", "12");

        // Clase → the class → Rezultate: each student's share of the chapter, and „Temă (1)” for the one under 50%
        login(teacher, TEACHER_PASSWORD);
        open("/admin/content");
        openClass(className);
        byTestId("class-results").click();
        wait.until(ExpectedConditions.urlContains("/admin/classes/" + classId + "/mastery"));
        assertThat(cell(strong, chapter)).isEqualTo("100%");
        assertThat(cell(middle, chapter)).isEqualTo("50%");
        assertThat(cell(weak, chapter)).isEqualTo("0%");
        WebElement catchUp = wait.until(ExpectedConditions.elementToBeClickable(
                By.cssSelector("button[aria-label='Temă de recuperare la " + chapter + "']")));
        assertThat(catchUp.getText()).isEqualTo("Temă (1)");
        catchUp.click();

        // Only the weak student is ticked; the chapter's own test is chosen
        WebElement dialog = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[role='dialog']")));
        wait.until(ExpectedConditions.textToBePresentInElement(dialog, "Temă de recuperare — " + chapter));
        assertThat(tick(weak).isSelected()).isTrue();
        assertThat(tick(middle).isSelected()).as("50% is not under 50%").isFalse();
        assertThat(tick(strong).isSelected()).isFalse();
        assertThat(new Select(driver.findElement(By.id("cquiz"))).getFirstSelectedOption().getText()).isEqualTo(title);
        clickText("Dă tema (1 elev)");
        wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//p[@role='status'][contains(normalize-space(.), 'Tema „" + title + "” a fost dată la 1 elev')]")));
        assertThat(signedIn(emails[2], STUDENT_PASSWORD).myHomeworkQuizIds()).containsExactly(quizId);
        assertThat(signedIn(emails[1], STUDENT_PASSWORD).myHomeworkQuizIds()).isEmpty();
        assertThat(signedIn(emails[0], STUDENT_PASSWORD).myHomeworkQuizIds()).isEmpty();

        // „Descarcă notele” → Toate notele → CSV: UTF-8 with a BOM, ";" between cells, decimal commas, ș and ț whole
        clickText("Descarcă notele");
        WebElement export = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[role='dialog']")));
        export.findElement(By.cssSelector("input[name='gradebook-period'][value='all']")).click();
        export.findElement(By.cssSelector("input[name='gradebook-format'][value='csv']")).click();
        export.findElement(By.xpath(".//button[normalize-space()='Descarcă']")).click();
        byte[] bytes = Files.readAllBytes(downloaded("note-" + className + ".csv"));
        assertThat(bytes).startsWith((byte) 0xEF, (byte) 0xBB, (byte) 0xBF);
        List<String> lines = List.of(new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8).split("\r\n"));
        assertThat(lines.get(0)).isEqualTo("Elev;" + title);
        assertThat(lines).contains(strong + ";10", middle + ";5,50", weak + ";1");
    }

    @Test
    void theMeetingReportWithTheTeachersCommentReachesTheParent() {
        long stamp = System.nanoTime();
        String student = "Elev Raport " + stamp;
        String className = "E2E invitatie " + stamp;
        String studentEmail = freshEmail("urmraport");
        String parentEmail = freshEmail("urmparinte");
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        newClassmate(classId, student, studentEmail, STUDENT_PASSWORD);
        newParent(studentEmail, "Parinte Raport " + stamp, parentEmail, PARENT_PASSWORD);
        signedIn(parentEmail, PARENT_PASSWORD).finishTour();
        String teacher = newTeacher(classId, "Profesor Raport " + stamp, TEACHER_PASSWORD);
        String title = quizTitle();
        long quizId = twoQuestionQuiz(signedIn(teacher, TEACHER_PASSWORD), title, classId, null);
        signedIn(studentEmail, STUDENT_PASSWORD).takeAndSubmit(quizId, "3", "12");
        String comment = "Lucrează constant; să repete înmulțirea. " + stamp;

        // Clase → the class → Rapoarte: the comment saves itself, the preview shows the grade and the comment
        login(teacher, TEACHER_PASSWORD);
        open("/admin/content");
        openClass(className);
        byTestId("class-reports").click();
        WebElement row = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='report-rows']/li[contains(normalize-space(.), '" + student + "')]")));
        assertThat(row.getText()).contains("Netrimis");
        row.findElement(By.tagName("textarea")).sendKeys(comment);
        wait.until(ExpectedConditions.textToBePresentInElement(
                row.findElement(By.cssSelector("[aria-live='polite']")), "Salvat"));
        row.findElement(By.xpath(".//button[normalize-space()='Previzualizează']")).click();
        WebElement preview = wait.until(d -> row.findElement(By.cssSelector("[data-testid='progress-report']")));
        assertThat(preview.findElement(By.cssSelector("[data-testid='report-grades']")).getText()).contains(title, "5,50");
        assertThat(preview.findElement(By.cssSelector("[data-testid='report-comment']")).getText()).isEqualTo(comment);

        // „Trimite părinților”, confirmed: the row says it went
        clickText("Trimite părinților");
        WebElement confirm = wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[role='alertdialog'], [role='dialog']")));
        wait.until(ExpectedConditions.textToBePresentInElement(confirm, "Trimiți rapoartele părinților?"));
        wait.until(ExpectedConditions.elementToBeClickable(By.cssSelector("[data-testid='confirm-yes']"))).click();
        wait.until(ExpectedConditions.textToBePresentInElementLocated(By.xpath(
                "//*[@data-testid='report-rows']/li[contains(normalize-space(.), '" + student + "')]"), "Trimis "));
        logout();

        // The parent: the bell, the report as it was sent
        login(parentEmail, PARENT_PASSWORD);
        openBell();
        notice("Raport pentru ședința cu părinții").click();
        wait.until(ExpectedConditions.urlMatches("/parent/children/\\d+/rapoarte/\\d+$"));
        wait.until(ExpectedConditions.textToBe(By.cssSelector("[data-testid='report-comment']"), comment));
        assertThat(byTestId("progress-report").getText()).contains(student, className);
        assertThat(byTestId("report-grades").getText()).contains(title, "5,50");
    }

    @Test
    void aSimilarTestGoesToTheOneStudentAndThePaperThenShowsWhetherItStuck() {
        long stamp = System.nanoTime();
        String student = "Elev Asemanator " + stamp;
        String classmate = "Coleg Asemanator " + stamp;
        String studentEmail = freshEmail("urmasem");
        String classmateEmail = freshEmail("urmcoleg");
        long classId = newClass(stamp);
        newClassmate(classId, student, studentEmail, STUDENT_PASSWORD);
        newClassmate(classId, classmate, classmateEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Asemanator " + stamp, TEACHER_PASSWORD);
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        long lesson = admin.createEnLesson("E2E" + (stamp % 10_000_000L), "Înmulțirea " + stamp);
        try {
            ApiSeeder teaching = signedIn(teacher, TEACHER_PASSWORD);
            String title = quizTitle();
            long quizId = teaching.createQuiz(title, classId, null, false, null);
            teaching.addEnChoice(quizId, 0, "Cât face 1 + 2?", "3", "4", lesson);
            teaching.addEnChoice(quizId, 1, "Cât face 5 · 2?", "10", "12", lesson);
            teaching.publish(quizId);
            // the teacher's other test on the same EN chapter, which the student has never seen
            String bankTitle = quizTitle();
            long bank = teaching.createQuiz(bankTitle, classId, null, false, null);
            teaching.addEnChoice(bank, 0, "Cât face 6 · 2? " + stamp, "12", "11", lesson);
            teaching.publish(bank);
            long attemptId = signedIn(studentEmail, STUDENT_PASSWORD).takeAndSubmit(quizId, "3", "12");

            // The graded paper → „Test asemănător”: question 2 was lost, the bank's question stands in for it
            login(teacher, TEACHER_PASSWORD);
            open("/admin/grading?attempt=" + attemptId);
            clickText("Test asemănător");
            WebElement dialog = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[role='dialog']")));
            wait.until(ExpectedConditions.textToBePresentInElement(dialog, "din testul „" + bankTitle + "”"));
            assertThat(dialog.getText()).contains("Test asemănător pentru " + student, "Întrebarea 2", "0 / 5 p",
                    "Cât face 6 · 2? " + stamp).doesNotContain("Întrebarea 1");
            String followUp = quizTitle();
            WebElement name = driver.findElement(By.id("fu-title"));
            name.sendKeys(org.openqa.selenium.Keys.chord(org.openqa.selenium.Keys.CONTROL, "a"), followUp);
            clickText("Creează testul și dă-i-l (1 întrebare)");
            waitForText("Am dat testul „" + followUp + "” (1 întrebare) doar lui " + student + ".");

            // Only this student has it as homework; they get it right this time
            ApiSeeder studentApi = signedIn(studentEmail, STUDENT_PASSWORD);
            List<Long> homework = studentApi.myHomeworkQuizIds();
            assertThat(homework).hasSize(1);
            assertThat(signedIn(classmateEmail, STUDENT_PASSWORD).myHomeworkQuizIds()).isEmpty();
            studentApi.takeAndSubmit(homework.get(0), "12");

            // The old paper lists the similar test and how it went; its own paper compares question by question
            open("/admin/grading?attempt=" + attemptId);
            WebElement followUps = byTestId("follow-ups");
            wait.until(ExpectedConditions.textToBePresentInElement(followUps,
                    "„" + followUp + "”: s-a prins la 1 din 1 întrebare"));
            followUps.findElement(By.xpath(".//button[normalize-space()='Deschide lucrarea']")).click();
            WebElement comparison = byTestId("follow-up-comparison");
            wait.until(ExpectedConditions.textToBePresentInElement(comparison, "Comparat cu „" + title + "”"));
            assertThat(comparison.getText()).contains("S-a prins la 1 din 1 întrebare.", "2 → 1", "0 / 5 p",
                    "5 / 5 p ✓ s-a prins");
        } finally {
            admin.deleteEnLesson(lesson);
        }
    }

    @Test
    void aDifferentiatedHomeworkPutsEachStudentOnTheirLevelAndGivesEachTheirOwnTest() {
        long stamp = System.nanoTime();
        String strong = "Elev Avansat " + stamp;
        String weak = "Elev Incepator " + stamp;
        String className = "E2E invitatie " + stamp;
        String strongEmail = freshEmail("urmavansat");
        String weakEmail = freshEmail("urmincepator");
        long classId = signedIn(ADMIN, PASSWORD).createClass(className);
        newClassmate(classId, strong, strongEmail, STUDENT_PASSWORD);
        newClassmate(classId, weak, weakEmail, STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Niveluri " + stamp, TEACHER_PASSWORD);
        ApiSeeder admin = signedIn(ADMIN, PASSWORD);
        String code = "E2E" + (stamp % 10_000_000L);
        long lesson = admin.createEnLesson(code, "Puteri " + stamp);
        try {
            // Five answered questions on the chapter tell the level: all right = level 3, all wrong = level 1
            ApiSeeder teaching = signedIn(teacher, TEACHER_PASSWORD);
            long past = teaching.createQuiz(quizTitle(), classId, null, false, null);
            String[] right = new String[5];
            String[] wrong = new String[5];
            for (int k = 0; k < 5; k++) {
                right[k] = "corect " + (k + 1);
                wrong[k] = "greșit " + (k + 1);
                teaching.addEnChoice(past, k, "Întrebarea de nivel " + (k + 1) + " " + stamp, right[k], wrong[k], lesson);
            }
            teaching.publish(past);
            signedIn(strongEmail, STUDENT_PASSWORD).takeAndSubmit(past, right);
            signedIn(weakEmail, STUDENT_PASSWORD).takeAndSubmit(past, wrong);
            // the bank the new tests are drawn from: four questions neither student has seen
            long bank = teaching.createQuiz(quizTitle(), classId, null, false, null);
            for (int k = 0; k < 4; k++) {
                teaching.addEnChoice(bank, k, "Exercițiu nou " + (k + 1) + " " + stamp, "da " + k, "nu " + k, lesson);
            }
            teaching.publish(bank);
            String title = quizTitle();

            // Teme → „Temă diferențiată”: the chapter, 2 questions each, the levels before anything is given
            login(teacher, TEACHER_PASSWORD);
            open("/admin/assignments");
            clickText("Temă diferențiată");
            WebElement dialog = wait.until(ExpectedConditions.visibilityOfElementLocated(By.cssSelector("[role='dialog']")));
            WebElement count = dialog.findElement(By.id("diff-count"));
            count.sendKeys(org.openqa.selenium.Keys.chord(org.openqa.selenium.Keys.CONTROL, "a"), "2");
            WebElement chapter = wait.until(d -> dialog.findElement(By.xpath(
                    ".//label[contains(normalize-space(.), '" + code + " ')]//input[@type='checkbox']")));
            ((JavascriptExecutor) driver).executeScript("arguments[0].scrollIntoView({block: 'center'})", chapter);
            chapter.click();
            dialog.findElement(By.id("diff-title")).sendKeys(title);
            clickText("Vezi nivelurile");
            assertThat(level("Nivel 3 (avansat)").getText()).contains(strong, "100% din 5 întrebări");
            assertThat(level("Nivel 1 (de bază)").getText()).contains(weak, "0% din 5 întrebări");

            // The teacher moves the weak student one level up; the preview says so
            new Select(driver.findElement(By.cssSelector("select[aria-label='Mută pe " + weak + " la nivelul…']")))
                    .selectByValue("2");
            // on screen even beside a long name, which the narrow column cuts with "…"
            wait.until(d -> level("Nivel 2").getDomProperty("textContent").contains(weak));
            assertThat(level("Nivel 2").getText()).contains("(mutat)");
            assertThat(level("Nivel 1 (de bază)").getText()).contains("Niciun elev.");

            clickText("Dă tema");
            wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath("//p[@role='status'][contains(normalize-space(.), "
                    + "'Tema diferențiată „" + title + "” a fost dată clasei " + className + ": câte un test pentru 2 elevi.')]")));
            wait.until(ExpectedConditions.textToBePresentInElementLocated(By.xpath(
                    "//*[@data-testid='differentiated-row'][contains(normalize-space(.), '" + title + "')]"), "Diferențiată · 2 elevi"));

            // Each student has one test of their own, never the classmate's
            List<Long> strongHomework = signedIn(strongEmail, STUDENT_PASSWORD).myHomeworkQuizIds();
            List<Long> weakHomework = signedIn(weakEmail, STUDENT_PASSWORD).myHomeworkQuizIds();
            assertThat(strongHomework).hasSize(1);
            assertThat(weakHomework).hasSize(1).doesNotContainAnyElementsOf(strongHomework);

            // After it was given: the moved student does their level-2 test, all right; the other has not handed in
            signedIn(weakEmail, STUDENT_PASSWORD).takeAndSubmit(weakHomework.getFirst(), "da 0", "da 1", "da 2", "da 3");
            driver.navigate().refresh();
            WebElement row = wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                    "//*[@data-testid='differentiated-row'][contains(normalize-space(.), '" + title + "')]")));
            assertThat(row.getText()).contains("Predate 1/2");
            row.findElement(By.linkText("Rezultate pe niveluri")).click();
            wait.until(ExpectedConditions.urlMatches(BASE_URL + "/admin/teme-diferentiate/[0-9]+$"));
            waitForText(className + " · 2 întrebări de elev");
            WebElement second = byTestId("level-2");
            assertThat(second.getText()).contains("media 100%", weak, "(mutat de tine)", "100%",
                    "Data viitoare: nivelul 3");
            assertThat(byTestId("level-3").getText()).contains(strong, "nepredată", "încă nicio lucrare notată")
                    .doesNotContain("Data viitoare");
            assertThat(driver.findElements(By.cssSelector("[data-testid='level-1']"))).isEmpty(); // nobody left on it
        } finally {
            admin.deleteEnLesson(lesson);
        }
    }

    @Test
    void anAnswerKeyTheBestStudentsDisagreeWithAsksToBeChecked() {
        long stamp = System.nanoTime();
        long classId = newClass(stamp);
        String[] emails = new String[6];
        for (int i = 0; i < emails.length; i++) {
            emails[i] = freshEmail("urmcheie" + i);
            newClassmate(classId, "Elev Cheie " + i, emails[i], STUDENT_PASSWORD);
        }
        String teacher = newTeacher(classId, "Profesor Cheie " + stamp, TEACHER_PASSWORD);
        ApiSeeder prof = signedIn(teacher, TEACHER_PASSWORD);
        String title = quizTitle();
        long quizId = prof.createQuiz(title, classId, null, false, null);
        prof.addChoice(quizId, 0, "Cât face 7 · 8?", "54", "56", null); // the teacher's slip: 56 is right
        prof.addChoice(quizId, 1, "Cât face 1 + 2?", "3", "4", null);
        prof.addChoice(quizId, 2, "Cât face 5 · 2?", "10", "12", null);
        prof.publish(quizId);
        for (int i = 0; i < 5; i++) { // three who know everything, two who know little
            signedIn(emails[i], STUDENT_PASSWORD).takeAndSubmit(quizId, i < 3 ? new String[] {"56", "3", "10"}
                    : new String[] {"54", "4", "12"});
        }

        login(teacher, TEACHER_PASSWORD);
        waitForText("Acasă");
        assertThat(driver.findElements(By.cssSelector("[data-testid='key-to-check']"))).as("five papers prove nothing").isEmpty();
        signedIn(emails[5], STUDENT_PASSWORD).takeAndSubmit(quizId, "54", "4", "12");
        open("/");
        WebElement warning = byTestId("key-to-check");
        assertThat(warning.getText()).contains(title, "1 întrebare cu răspunsul marcat de verificat");
        warning.click();

        wait.until(ExpectedConditions.urlToBe(BASE_URL + "/admin/quizzes/" + quizId + "/stats"));
        WebElement suspects = byTestId("stats-suspects");
        assertThat(suspects.getText()).startsWith("De verificat întrebarea 1");
        suspects.findElement(By.tagName("button")).click();
        wait.until(ExpectedConditions.textToBePresentInElement(byTestId("stats-suspect"),
                "Verifică răspunsul marcat: 3 din 3 elevi buni au ales varianta b)."));
    }

    @Test
    void aProblemsRequirementsHaveARowEachInTheStatistics() {
        long stamp = System.nanoTime();
        long classId = newClass(stamp);
        String[] emails = {freshEmail("urmcer1"), freshEmail("urmcer2")};
        newClassmate(classId, "Elev Cerinte Unu", emails[0], STUDENT_PASSWORD);
        newClassmate(classId, "Elev Cerinte Doi", emails[1], STUDENT_PASSWORD);
        String teacher = newTeacher(classId, "Profesor Cerinte " + stamp, TEACHER_PASSWORD);
        ApiSeeder prof = signedIn(teacher, TEACHER_PASSWORD);
        long quizId = prof.createQuiz(quizTitle(), classId, null, false, null);
        long problem = prof.addItem(quizId, java.util.Map.of("type", "OPEN", "position", 0, "statement", "Un triunghi dreptunghic.",
                "points", 6, "parts", List.of(
                        java.util.Map.of("statement", "Arată că e dreptunghic.", "points", 2, "solution", "Pitagora."),
                        java.util.Map.of("statement", "Calculează aria.", "points", 4, "solution", "24."))));
        prof.publish(quizId);
        prof.gradePartsAndFinalize(signedIn(emails[0], STUDENT_PASSWORD).takeAndSubmit(quizId), quizId, problem, 2, 0);
        prof.gradePartsAndFinalize(signedIn(emails[1], STUDENT_PASSWORD).takeAndSubmit(quizId), quizId, problem, 2, 1);

        login(teacher, TEACHER_PASSWORD);
        open("/admin/quizzes/" + quizId + "/stats");
        clickTab("Pe întrebări");
        List<WebElement> rows = wait.until(ExpectedConditions.numberOfElementsToBe(
                By.cssSelector("[data-testid='stats-part']"), 2));
        assertThat(rows.get(0).getText()).contains("a)", "Arată că e dreptunghic.", "în medie 2 / 2 p",
                "2 din 2 cu punctaj maxim").doesNotContain("cel mai greu");
        assertThat(rows.get(1).getText()).contains("b)", "Calculează aria.", "în medie 0,5 / 4 p",
                "0 din 2 cu punctaj maxim · 1 cu 0 puncte", "cel mai greu");
    }

    // --- data ---

    /** An E2E class with no student yet (made by the admin). Returns its id. */
    private static long newClass(long stamp) {
        return signedIn(ADMIN, PASSWORD).createClass("E2E invitatie " + stamp);
    }

    private static String quizTitle() {
        return "E2E urmarire " + System.nanoTime();
    }

    /**
     * Two 5-point grilă questions, published by whoever {@code author} is signed in as: 1 + 2 (3 right, 4 wrong) and
     * 5 · 2 (10 right, 12 wrong). {@code chapterId} is a chapter of the class's books, or null.
     */
    private static long twoQuestionQuiz(ApiSeeder author, String title, long classId, Long chapterId) {
        long quizId = chapterId == null ? author.createQuiz(title, classId, null, false, null)
                : author.createQuizOnChapter(title, classId, chapterId);
        author.addChoice(quizId, 0, "Cât face 1 + 2?", "3", "4", null);
        author.addChoice(quizId, 1, "Cât face 5 · 2?", "10", "12", null);
        author.publish(quizId);
        return quizId;
    }

    // --- the pages ---

    private void clickTab(String name) {
        wait.until(ExpectedConditions.elementToBeClickable(
                By.xpath("//*[@role='tab' and normalize-space()='" + name + "']"))).click();
    }

    /** The count beside one group of „Distribuția notelor”. */
    private String bucket(String label) {
        return driver.findElement(By.xpath("//div[span[1][normalize-space()='" + label + "']]/span[last()]")).getText();
    }

    /** The card of question {@code number} on „Pe întrebări”. */
    private WebElement statsItem(int number) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//*[@data-testid='stats-item'][.//span[starts-with(normalize-space(.), 'Întrebarea " + number + " ·')]]")));
    }

    /** A cell of „Pe capitolele clasei”: the student's share of the chapter. */
    private String cell(String student, String chapter) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(By.xpath(
                "//td[starts-with(@aria-label, '" + student + ", " + chapter + ":')]"))).getText();
    }

    /** A student's box in the catch-up dialog. */
    private WebElement tick(String student) {
        return driver.findElement(By.xpath("//*[@role='dialog']//input[@type='checkbox'][starts-with(@aria-label, '" + student + " (')]"));
    }

    /** One level of the differentiated homework's preview. */
    private WebElement level(String name) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(
                By.cssSelector("[data-testid='differentiation-preview'] section[aria-label='" + name + "']")));
    }
}
