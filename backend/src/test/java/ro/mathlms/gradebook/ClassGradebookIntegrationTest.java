package ro.mathlms.gradebook;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentRepository;
import ro.mathlms.content.ContentNotFoundException;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.gradebook.ClassGradebookService.Gradebook;
import ro.mathlms.gradebook.ClassGradebookService.StudentRow;
import ro.mathlms.gradebook.ClassGradebookService.TestColumn;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * The class gradebook on a real Postgres: which tests are its columns, which grade counts for a student, and who may
 * download the file.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class ClassGradebookIntegrationTest {

    private static final Instant T0 = Instant.parse("2026-11-02T08:00:00Z");

    @Autowired private ClassGradebookService service;
    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private AssignmentRepository assignmentRepository;
    @Autowired private org.springframework.jdbc.core.JdbcTemplate jdbc;

    private User student(String name, String tag, SchoolClass schoolClass) {
        User user = userRepository.save(new User(name.toLowerCase() + "." + tag + "@scoala.ro", name + " " + tag, Role.STUDENT));
        enrollmentRepository.save(new Enrollment(user, schoolClass));
        return user;
    }

    /** A test worth 10 points, for one class or ({@code null}) open to everybody. */
    private Quiz quiz(String title, SchoolClass schoolClass) {
        Quiz quiz = new Quiz(title, null);
        quiz.assignToClass(schoolClass);
        quiz.publish();
        quiz = quizRepository.save(quiz);
        itemRepository.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Rezolvă.", 10, null));
        return quiz;
    }

    private void graded(Quiz quiz, User who, int score) {
        QuizAttempt attempt = new QuizAttempt(quiz, who, T0, AttemptMode.TEST);
        attempt.submit();
        attempt.markGraded(score);
        attemptRepository.save(attempt);
    }

    private static RequestPostProcessor as(String email, String role) {
        return user(email).authorities(new SimpleGrantedAuthority("ROLE_" + role), new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    @Test
    void studentsDownTestsAcrossAndTheHighestGradeCounts() {
        SchoolClass cls = classRepository.save(new SchoolClass("Clasa g1", null));
        SchoolClass other = classRepository.save(new SchoolClass("Alta g1", null));
        User ana = student("Ana", "g1", cls);
        User bob = student("Bob", "g1", cls);
        User dan = student("Dan", "g1", other);

        Quiz own = quiz("Fracții g1", cls);
        Quiz homework = quiz("Ecuații g1", null); // open to everybody, given to the class as homework
        assignmentRepository.save(new Assignment(homework, cls, T0.plus(7, ChronoUnit.DAYS), T0));
        Quiz notTaken = quiz("Netrecut g1", cls);
        Quiz elsewhere = quiz("Al altei clase g1", other);

        graded(own, ana, 4);
        graded(own, ana, 8);      // the retake is the one that counts
        graded(homework, bob, 10);
        graded(elsewhere, dan, 9);
        graded(own, dan, 7);      // not in this class: no row for him

        Gradebook book = service.forClass(cls.getId());

        assertThat(book.className()).isEqualTo("Clasa g1");
        assertThat(book.tests()).extracting(TestColumn::title).containsExactly("Fracții g1", "Ecuații g1");
        assertThat(book.tests()).extracting(TestColumn::quizId).doesNotContain(notTaken.getId(), elsewhere.getId());
        assertThat(book.students()).extracting(StudentRow::fullName).containsExactly("Ana G1", "Bob G1");
        assertThat(book.students().get(0).grades()).containsExactly(new BigDecimal("8.20"), null);
        assertThat(book.students().get(1).grades()).containsExactly(null, new BigDecimal("10.00"));

        assertThat(ClassGradebookService.toCsv(book)).isEqualTo(
                "﻿Elev;Fracții g1;Ecuații g1\r\nAna G1;8,20;\r\nBob G1;;10\r\n");
    }

    @Test
    void aClassWithNoGradesStillListsItsStudents() {
        SchoolClass cls = classRepository.save(new SchoolClass("Clasa g2", null));
        student("Ana", "g2", cls);

        Gradebook book = service.forClass(cls.getId());

        assertThat(book.tests()).isEmpty();
        assertThat(ClassGradebookService.toCsv(book)).isEqualTo("﻿Elev\r\nAna G2\r\n");
    }

    @Test
    void aMissingClassIsNotFound() {
        assertThatThrownBy(() -> service.forClass(-1L)).isInstanceOf(ContentNotFoundException.class);
    }

    @Test
    void theFileIsADownloadForTheClassOwnerOnly() throws Exception {
        User owner = userRepository.save(new User("prof.g3@scoala.ro", "Prof g3", Role.TEACHER));
        User stranger = userRepository.save(new User("alt.prof.g3@scoala.ro", "Alt prof g3", Role.TEACHER));
        SchoolClass cls = new SchoolClass("Clasa g3", null);
        cls.assignTeacher(owner.getId());
        cls = classRepository.save(cls);
        User ana = student("Ana", "g3", cls);
        graded(quiz("Fracții g3", cls), ana, 5);
        String url = "/api/admin/classes/" + cls.getId() + "/grades.csv";

        byte[] file = mockMvc.perform(get(url).with(as(owner.getEmail(), "TEACHER")))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "text/csv;charset=UTF-8"))
                .andExpect(header().string("Content-Disposition", containsString("attachment")))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andReturn().getResponse().getContentAsByteArray();
        assertThat(new String(file, StandardCharsets.UTF_8)).isEqualTo("﻿Elev;Fracții g3\r\nAna G3;5,50\r\n");

        // Another teacher's class looks exactly like a class that does not exist.
        mockMvc.perform(get(url).with(as(stranger.getEmail(), "TEACHER"))).andExpect(status().isNotFound());
        mockMvc.perform(get(url).with(as(ana.getEmail(), "STUDENT"))).andExpect(status().isForbidden());
        mockMvc.perform(get(url)).andExpect(status().isUnauthorized());
    }
    /** A test worth 9 points: score s gives the grade 1 + s, a whole number. */
    private Quiz nine(String title, SchoolClass schoolClass) {
        Quiz quiz = new Quiz(title, null);
        quiz.assignToClass(schoolClass);
        quiz.publish();
        quiz = quizRepository.save(quiz);
        itemRepository.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Rezolvă.", 9, null));
        return quiz;
    }

    /** A graded paper handed in at {@code at} (Bucharest wall time). */
    private void gradedOn(Quiz quiz, User who, int score, String at) {
        QuizAttempt attempt = new QuizAttempt(quiz, who, T0, AttemptMode.TEST);
        attempt.submit();
        attempt.markGraded(score);
        attempt = attemptRepository.save(attempt);
        jdbc.update("update quiz_attempts set submitted_at = ? where id = ?",
                java.sql.Timestamp.from(java.time.LocalDateTime.parse(at).atZone(ClassGradebookService.SCHOOL_ZONE).toInstant()),
                attempt.getId());
    }

    @Test
    void aPeriodKeepsOnlyThePapersHandedInOnItsDaysAndAveragesThem() {
        SchoolClass cls = classRepository.save(new SchoolClass("Clasa g4", null));
        User ana = student("Ana", "g4", cls);
        User bob = student("Bob", "g4", cls);
        Quiz first = nine("Fracții g4", cls);
        Quiz second = nine("Ecuații g4", cls);
        Quiz later = nine("Geometrie g4", cls);
        gradedOn(first, ana, 7, "2026-10-05T10:00");   // 8
        gradedOn(second, ana, 8, "2027-01-31T23:30");  // 9, the last evening of the semester (UTC: still the 31st)
        gradedOn(first, bob, 5, "2026-10-06T10:00");   // 6
        gradedOn(later, ana, 9, "2027-02-01T00:30");   // the second semester: not in the first

        ClassGradebookService.Period semester = ClassGradebookService.Period.of(
                java.time.LocalDate.of(2026, 9, 1), java.time.LocalDate.of(2027, 1, 31));
        Gradebook book = service.forClass(cls.getId(), semester);

        assertThat(semester.label()).isEqualTo("Semestrul I · 2026–2027");
        assertThat(book.tests()).extracting(TestColumn::title).containsExactly("Fracții g4", "Ecuații g4");
        assertThat(book.tests()).extracting(TestColumn::date)
                .containsExactly(java.time.LocalDate.of(2026, 10, 6), java.time.LocalDate.of(2027, 1, 31));
        assertThat(ClassGradebookService.studentAverage(book.students().get(0))).isEqualByComparingTo("8.50");
        assertThat(ClassGradebookService.studentAverage(book.students().get(1))).isEqualByComparingTo("6.00");
        assertThat(ClassGradebookService.testAverage(book, 0)).isEqualByComparingTo("7.00");
        assertThat(ClassGradebookService.testAverage(book, 1)).isEqualByComparingTo("9.00");
        assertThat(ClassGradebookService.Period.of(java.time.LocalDate.of(2027, 2, 1), java.time.LocalDate.of(2027, 8, 31)).label())
                .isEqualTo("Semestrul II · 2026–2027");
    }

    @Test
    void excelAndPdfDownloadsAreRealFilesAndJournalled() throws Exception {
        User owner = userRepository.save(new User("prof.g5@scoala.ro", "Prof g5", Role.TEACHER));
        SchoolClass cls = new SchoolClass("Clasa g5", null);
        cls.assignTeacher(owner.getId());
        cls = classRepository.save(cls);
        User ana = student("Ana", "g5", cls);
        User bob = student("Ștefan", "g5", cls);
        Quiz quiz = nine("Fracții g5", cls);
        gradedOn(quiz, ana, 7, "2026-10-05T10:00");
        gradedOn(quiz, bob, 8, "2026-10-05T11:00");
        gradedOn(nine("Vechi g5", cls), ana, 1, "2025-10-05T10:00"); // last year: outside the period
        String base = "/api/admin/classes/" + cls.getId() + "/grades.";
        String days = "?from=2026-09-01&to=2027-01-31";

        byte[] xlsx = mockMvc.perform(get(base + "xlsx" + days).with(as(owner.getEmail(), "TEACHER")))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", containsString("spreadsheetml")))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andReturn().getResponse().getContentAsByteArray();
        String sheet = null;
        try (var zip = new java.util.zip.ZipInputStream(new java.io.ByteArrayInputStream(xlsx))) {
            for (var entry = zip.getNextEntry(); entry != null; entry = zip.getNextEntry()) {
                if (entry.getName().equals("xl/worksheets/sheet1.xml")) {
                    sheet = new String(zip.readAllBytes(), StandardCharsets.UTF_8);
                }
            }
        }
        assertThat(sheet).isNotNull().contains("Fracții g5").contains("Ștefan G5").contains("Semestrul I · 2026–2027")
                .doesNotContain("Vechi g5");
        // title, period, header (row 4), 2 students, the averages row
        assertThat(sheet.split("<row ", -1)).hasSize(1 + 6);

        byte[] pdf = mockMvc.perform(get(base + "pdf" + days).with(as(owner.getEmail(), "TEACHER")))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"))
                .andReturn().getResponse().getContentAsByteArray();
        try (var doc = org.apache.pdfbox.Loader.loadPDF(pdf)) {
            String text = new org.apache.pdfbox.text.PDFTextStripper().getText(doc);
            assertThat(doc.getNumberOfPages()).isEqualTo(1);
            assertThat(text).contains("Clasa g5").contains("Ștefan G5").contains("8,50").doesNotContain("Vechi g5");
        }

        mockMvc.perform(get(base + "pdf?from=2027-01-31&to=2026-09-01").with(as(owner.getEmail(), "TEACHER")))
                .andExpect(status().isBadRequest());
        assertThat(jdbc.queryForObject("select count(*) from admin_audit_log where action = 'GRADEBOOK_EXPORTED' and entity_id = ?",
                Long.class, cls.getId())).isEqualTo(2L);
    }
}
