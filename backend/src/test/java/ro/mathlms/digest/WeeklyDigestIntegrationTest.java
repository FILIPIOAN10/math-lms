package ro.mathlms.digest;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.auth.UnsubscribeLinks;
import ro.mathlms.notification.NotificationService;
import ro.mathlms.outbox.OutboxEventPublisher;
import ro.mathlms.quiz.AttemptMode;
import ro.mathlms.quiz.ItemResponse;
import ro.mathlms.quiz.ItemResponseRepository;
import ro.mathlms.quiz.Quiz;
import ro.mathlms.quiz.QuizAttempt;
import ro.mathlms.quiz.QuizAttemptRepository;
import ro.mathlms.quiz.QuizItem;
import ro.mathlms.quiz.QuizItemRepository;
import ro.mathlms.quiz.QuizItemType;
import ro.mathlms.quiz.QuizOption;
import ro.mathlms.quiz.QuizOptionRepository;
import ro.mathlms.quiz.QuizRepository;
import ro.mathlms.user.ConsentPolicy;
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * C on real Postgres: a week is summed up from that week's work only, kept once per student and week (a second run
 * rings nothing), rings the student and the parent (the gentle words for a quiet week), queues the emails only when
 * they are on and wanted; the newest summary is read by the student and their own parent; the email's link switches
 * the emails off without a session.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class WeeklyDigestIntegrationTest {

    private static final LocalDate WEEK = LocalDate.of(2026, 11, 23); // a Monday

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private WeeklyDigestService service;
    @Autowired private WeeklyDigestBuilder builder;
    @Autowired private NotificationService notifications;
    @Autowired private OutboxEventPublisher outbox;
    @Autowired private UnsubscribeLinks unsubscribeLinks;
    @Autowired private NamedParameterJdbcTemplate namedJdbc;
    @Autowired private TransactionTemplate tx;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ro.mathlms.content.SchoolClassRepository classRepository;
    @Autowired private ro.mathlms.content.EnrollmentRepository enrollmentRepository;
    @Autowired private ro.mathlms.content.ClassArchiveService classArchive;
    @Autowired private ro.mathlms.assignment.AssignmentRepository assignmentRepository;

    private String stamp;
    private User ana;
    private User parent;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        parent = userRepository.save(new User("parinte-" + stamp + "@scoala.ro", "Maria Pop", Role.PARENT));
        ana = new User("ana-" + stamp + "@scoala.ro", "Ana Pop", Role.STUDENT);
        ana.linkParent(parent);
        ana = userRepository.save(ana);
    }

    private RequestPostProcessor as(User user) {
        return user(user.getEmail()).authorities(() -> "ROLE_" + user.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private static Instant at(LocalDate day, int hour) {
        return LocalDateTime.of(day, java.time.LocalTime.of(hour, 0)).atZone(WeeklyDigestBuilder.ZONE).toInstant();
    }

    /** A two-question test handed in and graded `score` p at `when`. */
    private void graded(String title, Instant when, int score) {
        graded(title, when, score, 1200);
    }

    private void graded(String title, Instant when, int score, int secondsTaken) {
        tx.executeWithoutResult(s -> {
            Quiz quiz = new Quiz(title + " " + stamp, null);
            quiz.publish();
            Quiz saved = quizRepository.save(quiz);
            QuizAttempt attempt = attemptRepository.save(new QuizAttempt(saved, ana, when.minusSeconds(secondsTaken),
                    AttemptMode.TEST));
            for (int i = 0; i < 2; i++) {
                QuizItem item = itemRepository.save(new QuizItem(saved, i, QuizItemType.SINGLE_CHOICE, "Î" + i, 2, null));
                QuizOption right = optionRepository.save(new QuizOption(item, 0, "da", true));
                optionRepository.save(new QuizOption(item, 1, "nu", false));
                ItemResponse r = new ItemResponse(attempt, item);
                r.answerSingleChoice(right);
                r.gradeAuto(true, 2);
                responseRepository.save(r);
            }
            attempt.submit();
            ReflectionTestUtils.setField(attempt, "submittedAt", when);
            attempt.markGraded(score);
            attemptRepository.save(attempt);
        });
    }

    private int bells(User who, String title) {
        return jdbc.queryForObject("select count(*) from notifications where user_id = ? and type = 'WEEKLY_DIGEST'"
                + " and title like ?", Integer.class, who.getId(), title + "%");
    }

    @Test
    void theWeekCountsOnlyThatWeeksWorkAndIsKeptOnce() throws Exception {
        graded("Fracții", at(WEEK.plusDays(2), 10), 3);
        graded("Ecuații", at(WEEK.plusDays(4), 17), 4);
        graded("Săptămâna dinainte", at(WEEK.minusDays(1), 10), 4);

        mockMvc.perform(get("/api/student/digest/latest").with(as(ana))).andExpect(status().isNoContent());

        assertThat((Boolean) tx.execute(s -> service.publish(ana, WEEK))).isTrue();
        assertThat((Boolean) tx.execute(s -> service.publish(ana, WEEK))).isFalse(); // a second run rings nothing

        JsonNode d = objectMapper.readTree(mockMvc.perform(get("/api/student/digest/latest").with(as(ana)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
        assertThat(d.get("weekStart").asString()).isEqualTo("2026-11-23");
        assertThat(d.get("questions").asInt()).isEqualTo(4);
        assertThat(d.get("testsHandedIn").asInt()).isEqualTo(2);
        assertThat(d.get("activeDays").asInt()).isEqualTo(2);
        assertThat(d.get("minutes").asInt()).isEqualTo(40); // two 20-minute tests
        assertThat(d.get("grades")).hasSize(2);
        assertThat(d.get("quiet").asBoolean()).isFalse();

        assertThat(bells(ana, "Săptămâna ta")).isEqualTo(1);
        assertThat(bells(parent, "Săptămâna lui Ana Pop")).isEqualTo(1);
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/digest/latest").with(as(parent)))
                .andExpect(status().isOk());
    }

    @Test
    void homeworkHandedInAfterItsSundayDeadlineCountsAsMissed() {
        tx.executeWithoutResult(s -> {
            var schoolClass = classRepository.save(new ro.mathlms.content.SchoolClass("Clasa d" + stamp, null));
            enrollmentRepository.save(new ro.mathlms.content.Enrollment(ana, schoolClass));
            Quiz quiz = new Quiz("Tema " + stamp, null);
            quiz.publish();
            Quiz saved = quizRepository.save(quiz);
            itemRepository.save(new QuizItem(saved, 0, QuizItemType.OPEN, "Rezolvă", 4, null));
            assignmentRepository.save(new ro.mathlms.assignment.Assignment(saved, schoolClass,
                    at(WEEK.plusDays(6), 20), at(WEEK, 8))); // due Sunday evening
            QuizAttempt monday = new QuizAttempt(saved, ana, at(WEEK.plusDays(7), 7), AttemptMode.TEST);
            monday.submit();
            ReflectionTestUtils.setField(monday, "submittedAt", at(WEEK.plusDays(7), 8)); // Monday morning
            attemptRepository.save(monday);
        });

        assertThat(tx.execute(s -> builder.build(ana, WEEK)).homeworkMissed()).isEqualTo(1);
    }

    @Test
    void aProblemaZileiMakesItsDayAnActiveOne() {
        jdbc.update("""
                insert into recap_exercises (source_key, tema, number, statement, ai_status, review)
                values (?, 1, 1, 'Problemă', 'AGREE', 'APPROVED')""", "W" + stamp);
        jdbc.update("""
                insert into daily_problems (student_id, exercise_id, chapter_id, again, given_at, result, answered_at)
                select ?, e.id, (select min(id) from en_chapters), false, ?, 'CORRECT', ?
                  from recap_exercises e where e.source_key = ?""", ana.getId(),
                java.sql.Timestamp.from(at(WEEK.plusDays(3), 17)), java.sql.Timestamp.from(at(WEEK.plusDays(3), 18)),
                "W" + stamp);

        WeeklyDigestDto week = builder.build(ana, WEEK);

        assertThat(week.activeDays()).isEqualTo(1);
        assertThat(week.questions()).isEqualTo(1);
        assertThat(week.quiet()).isFalse();
    }

    @Test
    void aQuickTestStillCountsOneMinute() {
        graded("Rapid", at(WEEK.plusDays(1), 10), 4, 18);
        assertThat((Boolean) tx.execute(s -> service.publish(ana, WEEK))).isTrue();
        Integer minutes = jdbc.queryForObject("select (payload->>'minutes')::int from weekly_digests"
                + " where student_id = ? and week_start = ?", Integer.class, ana.getId(), WEEK);
        assertThat(minutes).isEqualTo(1);
    }

    @Test
    void aQuietWeekGetsTheGentleWords() {
        assertThat((Boolean) tx.execute(s -> service.publish(ana, WEEK))).isTrue();
        assertThat(bells(ana, "O săptămână nouă")).isEqualTo(1);
    }

    @Test
    void aStudentWhoseClassesAreAllInTheArchiveHearsOnlyOfTheWeeksTheyWork() {
        var schoolClass = classRepository.save(new ro.mathlms.content.SchoolClass("Clasa a" + stamp, null));
        enrollmentRepository.save(new ro.mathlms.content.Enrollment(ana, schoolClass));
        classArchive.archive(schoolClass.getId());

        assertThat((Boolean) tx.execute(s -> service.publish(ana, WEEK))).as("they left, and did nothing").isFalse();
        graded("Pe cont propriu", at(WEEK.plusDays(1), 10), 4);
        assertThat((Boolean) tx.execute(s -> service.publish(ana, WEEK))).isTrue();
    }

    @Test
    void emailsAreQueuedOnlyWhenOnAndWanted() {
        graded("Fracții", at(WEEK.plusDays(1), 10), 4);
        WeeklyDigestService withEmails = new WeeklyDigestService(namedJdbc, builder, notifications, outbox,
                objectMapper, Clock.systemUTC(), true, userRepository, enrollmentRepository, new ConsentPolicy(false));
        parent.setWeeklyDigestEnabled(false);
        userRepository.save(parent);
        tx.executeWithoutResult(s -> withEmails.publish(ana, WEEK));

        Integer events = jdbc.queryForObject("select count(*) from outbox_event where event_type = 'WEEKLY_DIGEST_EMAIL'"
                + " and payload like ?", Integer.class, "%\"studentId\":" + ana.getId() + ",%");
        assertThat(events).isEqualTo(1); // the student's; the parent switched theirs off
    }

    @Test
    void aParentCannotReadAnotherChildsWeek() throws Exception {
        User other = userRepository.save(new User("altul-" + stamp + "@scoala.ro", "Alt Elev", Role.STUDENT));
        mockMvc.perform(get("/api/parent/children/" + other.getId() + "/digest/latest").with(as(parent)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/student/digest/latest").with(as(parent))).andExpect(status().isForbidden());
    }

    @Test
    void theEmailsLinkSwitchesTheEmailsOffWithoutASession() throws Exception {
        String token = unsubscribeLinks.tokenFor(parent.getEmail());
        mockMvc.perform(post("/api/public/digest/unsubscribe").param("token", token)).andExpect(status().isNoContent());
        mockMvc.perform(post("/api/public/digest/unsubscribe").param("token", token)).andExpect(status().isNoContent());
        assertThat(userRepository.findById(parent.getId()).orElseThrow().isWeeklyDigestEnabled()).isFalse();
        assertThat(userRepository.findById(ana.getId()).orElseThrow().isWeeklyDigestEnabled()).isTrue();

        mockMvc.perform(post("/api/public/digest/unsubscribe").param("token", token + "x"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void theWordsUseRomanianPlurals() {
        assertThat(DigestText.count(1, "întrebare", "întrebări")).isEqualTo("1 întrebare");
        assertThat(DigestText.count(3, "întrebare", "întrebări")).isEqualTo("3 întrebări");
        assertThat(DigestText.count(20, "întrebare", "întrebări")).isEqualTo("20 de întrebări");
        assertThat(DigestText.count(0, "test predat", "teste predate")).isEqualTo("0 teste predate");
    }
}
