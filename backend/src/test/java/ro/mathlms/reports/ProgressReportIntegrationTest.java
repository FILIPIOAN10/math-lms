package ro.mathlms.reports;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.audit.AuditAction;
import ro.mathlms.audit.AuditEntryRepository;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.gradebook.ClassGradebookService;
import ro.mathlms.notification.NotificationRepository;
import ro.mathlms.notification.NotificationType;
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
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 7.4 on real Postgres over HTTP: the one-page report of a student for a period (grades against the class average,
 * homework, the teacher's comment), frozen when sent to the parents, and only ever shown to the child's own parent.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {"app.quiz.expiry-job.initial-delay-ms=3600000", "app.quiz.expiry-job.interval-ms=3600000"})
@AutoConfigureMockMvc
class ProgressReportIntegrationTest {

    private static final String FROM = "2026-09-01";
    private static final String TO = "2027-01-31";

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private AuditEntryRepository auditRepository;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ro.mathlms.assignment.AssignmentRepository assignmentRepository;

    private String stamp;
    private User prof;
    private User bogdan;
    private User ana;
    private User ion;
    private User mama;     // Ana's parent
    private User tata;     // Ion's parent
    private SchoolClass schoolClass;
    private QuizAttempt anaPaper;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        prof = active("prof", Role.TEACHER);
        bogdan = active("bogdan", Role.TEACHER);
        mama = active("mama", Role.PARENT);
        tata = active("tata", Role.PARENT);
        ana = active("ana", Role.STUDENT);
        ana.linkParent(mama);
        ana = userRepository.save(ana);
        ion = active("ion", Role.STUDENT);
        ion.linkParent(tata);
        ion = userRepository.save(ion);
        schoolClass = new SchoolClass("Clasa r" + stamp, null);
        schoolClass.assignTeacher(prof.getId());
        schoolClass = classRepository.save(schoolClass);
        enrollmentRepository.save(new Enrollment(ana, schoolClass));
        enrollmentRepository.save(new Enrollment(ion, schoolClass));

        Quiz fractii = nine("Fracții " + stamp);
        Quiz vechi = nine("Vechi " + stamp);
        anaPaper = gradedOn(fractii, ana, 7, "2026-10-05T10:00"); // 8
        gradedOn(fractii, ion, 5, "2026-10-06T10:00");            // 6
        gradedOn(vechi, ana, 9, "2026-06-10T10:00");              // outside the period
    }

    private User active(String who, Role role) {
        User user = User.registerLocal(who + "." + stamp + "@scoala.ro", "Nume " + who, "HASH", role);
        user.verifyEmail();
        user.approve(role);
        return userRepository.save(user);
    }

    private Quiz nine(String title) {
        Quiz quiz = new Quiz(title, null);
        quiz.assignToClass(schoolClass);
        quiz.ownedBy(prof.getId());
        quiz.publish();
        quiz = quizRepository.save(quiz);
        itemRepository.save(new QuizItem(quiz, 0, QuizItemType.OPEN, "Rezolvă.", 9, null));
        return quiz;
    }

    private QuizAttempt gradedOn(Quiz quiz, User who, int score, String at) {
        QuizAttempt attempt = new QuizAttempt(quiz, who, Instant.parse("2026-01-01T08:00:00Z"), AttemptMode.TEST);
        attempt.submit();
        attempt.markGraded(score);
        attempt = attemptRepository.save(attempt);
        jdbc.update("update quiz_attempts set submitted_at = ? where id = ?",
                java.sql.Timestamp.from(LocalDateTime.parse(at).atZone(ClassGradebookService.SCHOOL_ZONE).toInstant()),
                attempt.getId());
        return attempt;
    }

    private static RequestPostProcessor as(User account, String role) {
        return user(account.getEmail()).authorities(new SimpleGrantedAuthority("ROLE_" + role),
                new SimpleGrantedAuthority("STATUS_ACTIVE"));
    }

    private JsonNode json(ResultActions result) throws Exception {
        return objectMapper.readTree(result.andReturn().getResponse().getContentAsString());
    }

    private ResultActions preview(User who, User student) throws Exception {
        return mockMvc.perform(get("/api/admin/reports/preview").with(as(who, "TEACHER"))
                .param("studentId", student.getId().toString()).param("classId", schoolClass.getId().toString())
                .param("from", FROM).param("to", TO));
    }

    private ResultActions comment(User who, User student, String text) throws Exception {
        Map<String, Object> body = Map.of("studentId", student.getId(), "classId", schoolClass.getId(),
                "from", FROM, "to", TO, "comment", text);
        return mockMvc.perform(put("/api/admin/reports/comment").with(as(who, "TEACHER")).with(csrf())
                .contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)));
    }

    private ResultActions share(User who) throws Exception {
        return mockMvc.perform(post("/api/admin/classes/" + schoolClass.getId() + "/reports/share")
                .with(as(who, "TEACHER")).with(csrf()).contentType(MediaType.APPLICATION_JSON)
                .content(objectMapper.writeValueAsString(Map.of("from", FROM, "to", TO))));
    }

    @Test
    void theReportKeepsThePeriodAndComparesWithTheClassAverageOnly() throws Exception {
        JsonNode report = json(preview(prof, ana).andExpect(status().isOk()));
        assertThat(report.get("grades")).hasSize(1);
        JsonNode grade = report.get("grades").get(0);
        assertThat(grade.get("title").asString()).startsWith("Fracții");
        assertThat(grade.get("grade").decimalValue()).isEqualByComparingTo("8");
        assertThat(grade.get("classAverage").decimalValue()).isEqualByComparingTo("7");
        assertThat(report.get("average").decimalValue()).isEqualByComparingTo("8");
        // The class appears only as an average: nobody else's name is in the report.
        assertThat(report.toString()).doesNotContain(ion.getFullName());
        assertThat(report.get("studentName").asString()).isEqualTo(ana.getFullName());
    }

    private Instant school(String at) {
        return LocalDateTime.parse(at).atZone(ClassGradebookService.SCHOOL_ZONE).toInstant();
    }

    private JsonNode homeworkOf(User student, String from, String to) throws Exception {
        return json(mockMvc.perform(get("/api/admin/reports/preview").with(as(prof, "TEACHER"))
                .param("studentId", student.getId().toString()).param("classId", schoolClass.getId().toString())
                .param("from", from).param("to", to)).andExpect(status().isOk())).get("homework");
    }

    @Test
    void aPaperHandedInBeforeTheHomeworkWasGivenIsNotItsHandIn() throws Exception {
        Quiz tema = nine("Tema " + stamp);
        // Monday: Ana takes the test on her own
        QuizAttempt monday = new QuizAttempt(tema, ana, school("2026-11-02T09:00"), AttemptMode.TEST);
        monday.submit();
        monday = attemptRepository.save(monday);
        jdbc.update("update quiz_attempts set submitted_at = ? where id = ?",
                java.sql.Timestamp.from(school("2026-11-02T09:30")), monday.getId());
        // Tuesday: the teacher gives the same test as homework, due the next week (passed by now)
        assignmentRepository.save(new ro.mathlms.assignment.Assignment(tema, schoolClass, school("2026-11-10T20:00"),
                school("2026-11-03T08:00")));

        JsonNode homework = homeworkOf(ana, "2026-11-01", "2026-11-30");
        assertThat(homework.get("total").asInt()).isEqualTo(1);
        assertThat(homework.get("onTime").asInt()).isZero();
        assertThat(homework.get("missing").asInt()).isEqualTo(1);
    }

    @Test
    void theStudentsOwnDeadlinePutsTheHomeworkInItsMonth() throws Exception {
        Quiz tema = nine("Tema " + stamp);
        var assignment = assignmentRepository.save(new ro.mathlms.assignment.Assignment(tema, schoolClass,
                school("2026-11-30T20:00"), school("2026-11-20T08:00")));
        jdbc.update("insert into assignment_overrides (assignment_id, student_id, due_at, created_at) values (?, ?, ?, now())",
                assignment.getId(), ana.getId(), java.sql.Timestamp.from(school("2026-12-03T20:00")));

        assertThat(homeworkOf(ana, "2026-11-01", "2026-11-30").get("total").asInt()).isZero();
        assertThat(homeworkOf(ana, "2026-12-01", "2026-12-31").get("total").asInt()).isEqualTo(1);
        // Ion keeps the class deadline: November
        assertThat(homeworkOf(ion, "2026-11-01", "2026-11-30").get("total").asInt()).isEqualTo(1);
    }

    @Test
    void theCommentIsKeptAndListedPerStudent() throws Exception {
        comment(prof, ana, "Lucrează constant.").andExpect(status().isNoContent());
        JsonNode list = json(mockMvc.perform(get("/api/admin/classes/" + schoolClass.getId() + "/reports")
                .with(as(prof, "TEACHER")).param("from", FROM).param("to", TO)).andExpect(status().isOk()));
        assertThat(list).anyMatch(row -> row.get("studentId").asLong() == ana.getId()
                && "Lucrează constant.".equals(row.get("comment").asString()));
        assertThat(json(preview(prof, ana)).get("teacherComment").asString()).isEqualTo("Lucrează constant.");
    }

    @Test
    void sharingFreezesTheReportAndOnlyTheOwnParentSeesIt() throws Exception {
        // Before sharing the parent sees nothing.
        JsonNode none = json(mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/reports")
                .with(as(mama, "PARENT"))).andExpect(status().isOk()));
        assertThat(none).isEmpty();

        comment(prof, ana, "Bravo!").andExpect(status().isNoContent());
        share(prof).andExpect(status().isOk());
        assertThat(notificationRepository.findAll()).anyMatch(n -> n.getType() == NotificationType.REPORT_READY
                && n.getUserId().equals(mama.getId()));
        assertThat(auditRepository.findAll()).anyMatch(e -> e.getAction() == AuditAction.REPORTS_SHARED
                && schoolClass.getId().equals(e.getEntityId()));

        JsonNode list = json(mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/reports")
                .with(as(mama, "PARENT"))).andExpect(status().isOk()));
        assertThat(list).hasSize(1);
        long reportId = list.get(0).get("id").asLong();

        // A re-grading after the meeting does not change what the parent got.
        jdbc.update("update quiz_attempts set score = 9 where id = ?", anaPaper.getId());
        JsonNode sent = json(mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/reports/" + reportId)
                .with(as(mama, "PARENT"))).andExpect(status().isOk()));
        assertThat(sent.get("grades").get(0).get("grade").decimalValue()).isEqualByComparingTo("8");
        assertThat(sent.get("teacherComment").asString()).isEqualTo("Bravo!");
        assertThat(json(preview(prof, ana)).get("grades").get(0).get("grade").decimalValue()).isEqualByComparingTo("10");

        // Another parent: not their child (the parent API's rule is 403), nor via their own child's id (404).
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/reports/" + reportId).with(as(tata, "PARENT")))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/parent/children/" + ion.getId() + "/reports/" + reportId).with(as(tata, "PARENT")))
                .andExpect(status().isNotFound());
    }

    private JsonNode anasRow() throws Exception {
        JsonNode rows = json(mockMvc.perform(get("/api/admin/classes/" + schoolClass.getId() + "/reports")
                .with(as(prof, "TEACHER")).param("from", FROM).param("to", TO)).andExpect(status().isOk()));
        for (JsonNode row : rows) {
            if (row.get("studentId").asLong() == ana.getId()) {
                return row;
            }
        }
        throw new AssertionError("no row for Ana");
    }

    @Test
    void theParentConfirmsTheReportOnceAndSendingItAgainAsksAgain() throws Exception {
        share(prof).andExpect(status().isOk());
        assertThat(anasRow().get("parentSeenAt").isNull()).isTrue();
        String report = "/api/parent/children/" + ana.getId() + "/reports/" + anasRow().get("reportId").asLong();

        mockMvc.perform(post(report + "/seen").with(as(tata, "PARENT")).with(csrf())).andExpect(status().isForbidden());
        mockMvc.perform(post(report.replace("/" + ana.getId() + "/", "/" + ion.getId() + "/") + "/seen")
                .with(as(tata, "PARENT")).with(csrf())).andExpect(status().isNotFound());
        assertThat(anasRow().get("parentSeenAt").isNull()).isTrue();

        mockMvc.perform(post(report + "/seen").with(as(mama, "PARENT")).with(csrf())).andExpect(status().isNoContent());
        String first = anasRow().get("parentSeenAt").asString();
        mockMvc.perform(post(report + "/seen").with(as(mama, "PARENT")).with(csrf())).andExpect(status().isNoContent());
        assertThat(anasRow().get("parentSeenAt").asString()).isEqualTo(first);
        assertThat(json(mockMvc.perform(get(report).with(as(mama, "PARENT")))).get("parentSeenAt").asString()).isEqualTo(first);

        share(prof).andExpect(status().isOk());
        assertThat(anasRow().get("parentSeenAt").isNull()).as("a new copy, not seen yet").isTrue();
    }

    @Test
    void anotherTeacherCannotSeeOrSendTheClassReports() throws Exception {
        preview(bogdan, ana).andExpect(status().isNotFound());
        comment(bogdan, ana, "x").andExpect(status().isNotFound());
        share(bogdan).andExpect(status().isNotFound());
        mockMvc.perform(get("/api/admin/classes/" + schoolClass.getId() + "/reports").with(as(bogdan, "TEACHER"))
                .param("from", FROM).param("to", TO)).andExpect(status().isNotFound());
    }
}
