package ro.mathlms.calendar;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.assignment.Assignment;
import ro.mathlms.assignment.AssignmentRepository;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class CalendarIntegrationTest {
    private static final ZoneId ZONE = ZoneId.of("Europe/Bucharest");
    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper mapper;
    @Autowired private UserRepository users;
    @Autowired private SchoolClassRepository classes;
    @Autowired private EnrollmentRepository enrollments;
    @Autowired private QuizRepository quizzes;
    @Autowired private AssignmentRepository assignments;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private User teacher;
    private User student;
    private User parent;
    private SchoolClass klass;

    @BeforeEach
    void setUp() {
        stamp = Long.toString(System.nanoTime());
        teacher = users.save(new User("teacher-" + stamp + "@school.test", "Teacher", Role.TEACHER));
        parent = users.save(new User("parent-" + stamp + "@school.test", "Parent", Role.PARENT));
        student = new User("student-" + stamp + "@school.test", "Student", Role.STUDENT);
        student.linkParent(parent);
        student = users.save(student);
        klass = new SchoolClass("Calendar " + stamp, null);
        klass.assignTeacher(teacher.getId());
        klass = classes.save(klass);
        enrollments.save(new Enrollment(student, klass));
    }

    private RequestPostProcessor as(User u) {
        return user(u.getEmail()).authorities(() -> "ROLE_" + u.getRole().name(), () -> "STATUS_ACTIVE");
    }

    @Test
    void studentGetsOnlyTheirDatedClassEventsAndTeacherSeesSubmissionCounts() throws Exception {
        // Noon in Bucharest, so the announcement two hours later stays on the same calendar day whenever this runs.
        Instant due = LocalDate.now(ZONE).plusDays(5).atTime(12, 0).atZone(ZONE).toInstant();
        Quiz quiz = new Quiz("Ecuații " + stamp, null);
        quiz.assignToClass(klass);
        quiz.publish();
        quiz = quizzes.save(quiz);
        assignments.save(new Assignment(quiz, klass, due, Instant.now()));
        Instant announcementDate = due.plus(2, ChronoUnit.HOURS);
        jdbc.update("INSERT INTO class_announcements (school_class_id, author_id, body, event_at, expires_at) VALUES (?, ?, ?, ?, ?)",
                klass.getId(), teacher.getId(), "Test de ecuații", java.sql.Timestamp.from(announcementDate), java.sql.Timestamp.from(announcementDate));
        LocalDate day = due.atZone(ZONE).toLocalDate();

        JsonNode studentEvents = events("/api/calendar/events?from=" + day + "&to=" + day, student);
        assertThat(studentEvents.toString()).contains("ASSIGNMENT_DUE", "Ecuații " + stamp, "ANNOUNCEMENT", "Expiră anunțul");
        assertThat(studentEvents.toString()).doesNotContain("au predat");
        JsonNode teacherEvents = events("/api/calendar/events?from=" + day + "&to=" + day, teacher);
        assertThat(teacherEvents.toString()).contains("0/1 au predat");
        assertThat(events("/api/calendar/events?from=" + day + "&to=" + day, parent).toString()).contains("Student ·");
    }

    @Test
    void handedInHomeworkIsDoneForThatStudentAndTheParentSeesOnlyTheChildWhoStillOwesIt() throws Exception {
        User sibling = new User("sibling-" + stamp + "@school.test", "Sibling", Role.STUDENT);
        sibling.linkParent(parent);
        sibling = users.save(sibling);
        enrollments.save(new Enrollment(sibling, klass));
        User excused = users.save(new User("excused-" + stamp + "@school.test", "Excused", Role.STUDENT));
        enrollments.save(new Enrollment(excused, klass));
        Instant due = LocalDate.now(ZONE).plusDays(5).atTime(12, 0).atZone(ZONE).toInstant();
        Quiz quiz = new Quiz("Fracții " + stamp, null);
        quiz.assignToClass(klass);
        quiz.publish();
        quiz = quizzes.save(quiz);
        Assignment homework = assignments.save(new Assignment(quiz, klass, due, Instant.now().minus(1, ChronoUnit.HOURS)));
        jdbc.update("INSERT INTO quiz_attempts (quiz_id, student_id, status, started_at, submitted_at, mode) VALUES (?, ?, 'SUBMITTED', now(), now(), 'TEST')",
                quiz.getId(), student.getId());
        jdbc.update("INSERT INTO assignment_overrides (assignment_id, student_id, excused, created_at) VALUES (?, ?, TRUE, now())",
                homework.getId(), excused.getId());
        String range = "/api/calendar/events?from=" + due.atZone(ZONE).toLocalDate() + "&to=" + due.atZone(ZONE).toLocalDate();

        String own = events(range, student).toString();
        assertThat(own).contains("ASSIGNMENT_DONE", "Predat: Fracții " + stamp).doesNotContain("Predare: Fracții");
        assertThat(events(range, sibling).toString()).contains("ASSIGNMENT_DUE", "Predare: Fracții " + stamp);
        assertThat(events(range, excused).toString()).doesNotContain("Fracții " + stamp);
        String parentView = events(range, parent).toString();
        assertThat(parentView).contains("Sibling · Predare: Fracții " + stamp, "Student a predat")
                .doesNotContain("Student, Sibling · Predare");
        assertThat(events(range, teacher).toString()).contains("1/3 au predat");
    }

    @Test
    void aDeadlineMovedForOneStudentShowsOnTheirOwnDay() throws Exception {
        User sibling = new User("sibling-" + stamp + "@school.test", "Sibling", Role.STUDENT);
        sibling.linkParent(parent);
        sibling = users.save(sibling);
        enrollments.save(new Enrollment(sibling, klass));
        LocalDate classDay = LocalDate.now(ZONE).plusDays(5);
        LocalDate ownDay = classDay.plusDays(7);
        Quiz quiz = new Quiz("Rapoarte " + stamp, null);
        quiz.assignToClass(klass);
        quiz.publish();
        quiz = quizzes.save(quiz);
        Assignment homework = assignments.save(new Assignment(quiz, klass, classDay.atTime(12, 0).atZone(ZONE).toInstant(),
                Instant.now().minus(1, ChronoUnit.HOURS)));
        jdbc.update("INSERT INTO assignment_overrides (assignment_id, student_id, due_at, excused, created_at) VALUES (?, ?, ?, FALSE, now())",
                homework.getId(), student.getId(), java.sql.Timestamp.from(ownDay.atTime(18, 0).atZone(ZONE).toInstant()));
        String onClassDay = "/api/calendar/events?from=" + classDay + "&to=" + classDay;
        String onOwnDay = "/api/calendar/events?from=" + ownDay + "&to=" + ownDay;

        assertThat(events(onClassDay, student).toString()).doesNotContain("Rapoarte " + stamp);
        assertThat(events(onOwnDay, student).toString()).contains("ASSIGNMENT_DUE", "Predare: Rapoarte " + stamp,
                "\"assignment-" + homework.getId() + "-due\"");
        assertThat(events(onClassDay, sibling).toString()).contains("Predare: Rapoarte " + stamp);
        assertThat(events(onOwnDay, sibling).toString()).doesNotContain("Rapoarte " + stamp);
        // the parent of both: each child on their own day, as two events
        assertThat(events(onClassDay, parent).toString()).contains("Sibling · Predare: Rapoarte " + stamp).doesNotContain("Student ·");
        assertThat(events(onOwnDay, parent).toString()).contains("Student · Predare: Rapoarte " + stamp).doesNotContain("Sibling ·");
        JsonNode both = events("/api/calendar/events?from=" + classDay + "&to=" + ownDay, parent);
        assertThat(both.findValuesAsString("id").stream().filter(i -> i.startsWith("assignment-" + homework.getId()))).hasSize(2).doesNotHaveDuplicates();
        // the teacher sees the class's date
        assertThat(events(onClassDay, teacher).toString()).contains("0/2 au predat");

        String feed = mockMvc.perform(get(path(issueFeedUrl()))).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(feed).contains("DTSTART:" + java.time.format.DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'")
                        .withZone(java.time.ZoneOffset.UTC).format(ownDay.atTime(18, 0).atZone(ZONE)))
                .containsOnlyOnce("UID:assignment-" + homework.getId() + "-due@");
    }

    @Test
    void parentCannotSelectAnotherParentsChildAndRangeIsLimitedToNinetyTwoDays() throws Exception {
        User otherParent = users.save(new User("other-parent-" + stamp + "@school.test", "Other", Role.PARENT));
        User otherStudent = new User("other-student-" + stamp + "@school.test", "Other Child", Role.STUDENT);
        otherStudent.linkParent(otherParent);
        otherStudent = users.save(otherStudent);
        LocalDate today = LocalDate.now(ZONE);

        mockMvc.perform(get("/api/calendar/events?from=" + today + "&to=" + today + "&studentId=" + otherStudent.getId()).with(as(parent)))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/calendar/events?from=2026-12-01&to=2027-03-03").with(as(student)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void subscriptionCanBeRegeneratedAndRevokedAndFeedContainsNoGradeData() throws Exception {
        String first = issueFeedUrl();
        String second = issueFeedUrl();
        String firstPath = path(first);
        String secondPath = path(second);

        mockMvc.perform(get(firstPath)).andExpect(status().isNotFound());
        String feed = mockMvc.perform(get(secondPath)).andExpect(status().isOk())
                .andExpect(org.springframework.test.web.servlet.result.MockMvcResultMatchers.content()
                        .contentTypeCompatibleWith("text/calendar"))
                .andReturn().getResponse().getContentAsString();
        assertThat(feed).contains("BEGIN:VCALENDAR", "END:VCALENDAR").doesNotContain("nota", "grade", "score");

        mockMvc.perform(delete("/api/calendar/subscription").with(as(student)).with(csrf()))
                .andExpect(status().isNoContent());
        mockMvc.perform(get(secondPath)).andExpect(status().isNotFound());
    }

    private JsonNode events(String url, User user) throws Exception {
        return mapper.readTree(mockMvc.perform(get(url).with(as(user))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString());
    }

    private String issueFeedUrl() throws Exception {
        String body = mockMvc.perform(post("/api/calendar/subscription").with(as(student)).with(csrf())
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return mapper.readTree(body).get("feedUrl").asString();
    }

    private String path(String url) {
        String path = java.net.URI.create(url).getPath();
        return path.substring(path.indexOf("/api/"));
    }
}
