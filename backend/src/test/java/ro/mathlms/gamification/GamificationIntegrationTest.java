package ro.mathlms.gamification;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.transaction.support.TransactionTemplate;
import ro.mathlms.TestcontainersConfiguration;
import ro.mathlms.content.Enrollment;
import ro.mathlms.content.EnrollmentRepository;
import ro.mathlms.content.SchoolClass;
import ro.mathlms.content.SchoolClassRepository;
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
import ro.mathlms.user.Role;
import ro.mathlms.user.User;
import ro.mathlms.user.UserRepository;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.Instant;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.user;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * B on real Postgres: the daily goal (its limits and today's count), a badge given once however often it is awarded
 * (one bell), the grade badges (perfect test, first mock, comeback), the leaderboard (off = 404, on = anonymous
 * except oneself) and the parent's read-only view of their own child's badges.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@AutoConfigureMockMvc
class GamificationIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private UserRepository userRepository;
    @Autowired private SchoolClassRepository classRepository;
    @Autowired private EnrollmentRepository enrollmentRepository;
    @Autowired private QuizRepository quizRepository;
    @Autowired private QuizItemRepository itemRepository;
    @Autowired private QuizOptionRepository optionRepository;
    @Autowired private QuizAttemptRepository attemptRepository;
    @Autowired private ItemResponseRepository responseRepository;
    @Autowired private BadgeService badgeService;
    @Autowired private GradeBadges gradeBadges;
    @Autowired private TransactionTemplate tx;
    @Autowired private JdbcTemplate jdbc;

    private String stamp;
    private User ana;

    @BeforeEach
    void setUp() {
        stamp = String.valueOf(System.nanoTime());
        ana = student("ana");
    }

    private User student(String name) {
        return userRepository.save(new User(name + "-" + stamp + "@scoala.ro", name + " Elev", Role.STUDENT));
    }

    private RequestPostProcessor as(User user) {
        return user(user.getEmail()).authorities(() -> "ROLE_" + user.getRole().name(), () -> "STATUS_ACTIVE");
    }

    private JsonNode getJson(String url, User who) throws Exception {
        return objectMapper.readTree(mockMvc.perform(get(url).with(as(who)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private Quiz quiz(String title) {
        Quiz quiz = new Quiz(title + " " + stamp, null);
        quiz.publish();
        return quizRepository.save(quiz);
    }

    private QuizItem grila(Quiz quiz, int position, String section) {
        QuizItem item = new QuizItem(quiz, position, QuizItemType.SINGLE_CHOICE, "Întrebarea " + position, 2, null);
        if (section != null) {
            item.placeInSection(section);
        }
        item = itemRepository.save(item);
        optionRepository.save(new QuizOption(item, 0, "corect", true));
        optionRepository.save(new QuizOption(item, 1, "greșit", false));
        return item;
    }

    /** A test handed in now, graded with `score` points, one answer per item. */
    private QuizAttempt gradedNow(Quiz quiz, User who, List<QuizItem> items, int score) {
        QuizAttempt attempt = attemptRepository.save(new QuizAttempt(quiz, who, Instant.now().minusSeconds(600),
                AttemptMode.TEST));
        for (QuizItem item : items) {
            QuizOption right = optionRepository.findByItemIdOrderByPosition(item.getId()).get(0);
            ItemResponse response = new ItemResponse(attempt, item);
            response.answerSingleChoice(right);
            response.gradeAuto(true, item.getPoints());
            responseRepository.save(response);
        }
        attempt.submit();
        attempt.markGraded(score);
        return attemptRepository.save(attempt);
    }

    private List<String> badges(User who) {
        return jdbc.queryForList("select code from student_badges where student_id = ? order by code", String.class,
                who.getId());
    }

    /** „Anul tău în cifre": zeros and no chapter without activity, then what was handed in since September. */
    @Test
    void theYearCountsWhatWasDoneSinceSeptember() throws Exception {
        JsonNode empty = getJson("/api/student/year", ana);
        assertThat(empty.get("questions").asInt() + empty.get("minutes").asInt() + empty.get("tests").asInt()
                + empty.get("badges").asInt() + empty.get("mistakesLearned").asInt()).isZero();
        assertThat(empty.get("best").isNull()).isTrue();
        assertThat(empty.get("grown").isNull()).isTrue();

        Quiz quiz = quiz("Anul");
        List<QuizItem> items = List.of(grila(quiz, 0, null), grila(quiz, 1, null));
        QuizAttempt old = tx.execute(s -> gradedNow(quiz, ana, items, 4));
        jdbc.update("update quiz_attempts set submitted_at = submitted_at - interval '400 days' where id = ?", old.getId());
        Quiz second = quiz("Anul doi");
        List<QuizItem> three = List.of(grila(second, 0, null), grila(second, 1, null), grila(second, 2, null));
        tx.executeWithoutResult(s -> gradedNow(second, ana, three, 6));

        JsonNode year = getJson("/api/student/year", ana);
        assertThat(year.get("questions").asInt()).isEqualTo(3);
        assertThat(year.get("tests").asInt()).isEqualTo(1);
        assertThat(year.get("minutes").asInt()).isBetween(10, 11);

        User parent = userRepository.save(new User("parinte-" + stamp + "@scoala.ro", "Parinte Pop", Role.PARENT));
        mockMvc.perform(get("/api/parent/children/" + ana.getId() + "/year").with(as(parent))).andExpect(status().isForbidden());
        ana.linkParent(parent);
        userRepository.save(ana);
        assertThat(getJson("/api/parent/children/" + ana.getId() + "/year", parent)).isEqualTo(year);
    }

    @Test
    void theDailyGoalHasLimitsAndCountsTodaysAnswers() throws Exception {
        assertThat(getJson("/api/student/gamification", ana).get("dailyGoal").isNull()).isTrue();

        for (String bad : List.of("{\"kind\":\"QUESTIONS\",\"target\":4}", "{\"kind\":\"QUESTIONS\",\"target\":51}",
                "{\"kind\":\"MINUTES\",\"target\":61}", "{\"kind\":\"PAGES\",\"target\":10}", "{}")) {
            mockMvc.perform(put("/api/student/gamification/daily-goal").with(as(ana)).with(csrf())
                    .contentType("application/json").content(bad)).andExpect(status().isBadRequest());
        }
        mockMvc.perform(put("/api/student/gamification/daily-goal").with(as(ana)).with(csrf())
                .contentType("application/json").content("{\"kind\":\"QUESTIONS\",\"target\":5}"))
                .andExpect(status().isOk());

        Quiz quiz = quiz("Obiectiv");
        List<QuizItem> items = List.of(grila(quiz, 0, null), grila(quiz, 1, null), grila(quiz, 2, null));
        tx.executeWithoutResult(s -> gradedNow(quiz, ana, items, 6));

        JsonNode goal = getJson("/api/student/gamification", ana).get("dailyGoal");
        assertThat(goal.get("kind").asString()).isEqualTo("QUESTIONS");
        assertThat(goal.get("target").asInt()).isEqualTo(5);
        assertThat(goal.get("done").asInt()).isEqualTo(3);
        assertThat(goal.get("reached").asBoolean()).isFalse();
    }

    @Test
    void aBadgeIsGivenOnceWithOneBellAndCanBeMarkedSeen() throws Exception {
        assertThat((Boolean) tx.execute(s -> badgeService.award(ana, BadgeCode.PERFECT_TEST, null, "Test 1"))).isTrue();
        assertThat((Boolean) tx.execute(s -> badgeService.award(ana, BadgeCode.PERFECT_TEST, null, "Test 2"))).isFalse();
        assertThat(jdbc.queryForObject("select count(*) from notifications where user_id = ? and type = 'BADGE_EARNED'",
                Integer.class, ana.getId())).isEqualTo(1);

        JsonNode list = getJson("/api/student/gamification", ana).get("badges");
        assertThat(list).hasSize(1);
        assertThat(list.get(0).get("title").asString()).isEqualTo("Test perfect");
        assertThat(list.get(0).get("detail").asString()).isEqualTo("Test 1");
        assertThat(list.get(0).get("seen").asBoolean()).isFalse();

        mockMvc.perform(post("/api/student/gamification/badges/seen").with(as(ana)).with(csrf()))
                .andExpect(status().isNoContent());
        assertThat(getJson("/api/student/gamification", ana).get("badges").get(0).get("seen").asBoolean()).isTrue();
    }

    @Test
    void aPerfectMockEarnsPerfectTestAndFirstMockAndAWeakerOneNothing() {
        Quiz mock = quiz("Simulare");
        List<QuizItem> items = List.of(grila(mock, 0, "SUBIECTUL I"), grila(mock, 1, "SUBIECTUL al II-lea"),
                grila(mock, 2, "SUBIECTUL al III-lea"));
        User bogdan = student("bogdan");
        tx.executeWithoutResult(s -> gradeBadges.attemptGraded(gradedNow(mock, ana, items, 6)));
        tx.executeWithoutResult(s -> gradeBadges.attemptGraded(gradedNow(quiz("Altul"), bogdan,
                List.of(grila(quiz("Fără secțiuni"), 0, null)), 1)));

        assertThat(badges(ana)).containsExactly("FIRST_MOCK", "PERFECT_TEST");
        assertThat(badges(bogdan)).isEmpty();
    }

    @Test
    void aSimilarTestDoneBetterThanItsSourceIsAComeback() {
        Quiz source = quiz("Sursa");
        List<QuizItem> sourceItems = List.of(grila(source, 0, null), grila(source, 1, null));
        QuizAttempt first = tx.execute(s -> gradedNow(source, ana, sourceItems, 1)); // 25%
        Quiz similar = quiz("Asemănător");
        ReflectionTestUtils.setField(similar, "followUpOfAttemptId", first.getId());
        Quiz saved = quizRepository.save(similar);
        List<QuizItem> items = List.of(grila(saved, 0, null), grila(saved, 1, null));

        tx.executeWithoutResult(s -> gradeBadges.attemptGraded(gradedNow(saved, ana, items, 1))); // 25%: same
        assertThat(badges(ana)).isEmpty();
        tx.executeWithoutResult(s -> gradeBadges.attemptGraded(gradedNow(saved, ana, items, 3))); // 75%
        assertThat(badges(ana)).containsExactly("COMEBACK");
    }

    @Test
    void theLeaderboardIsOffUntilTheTeacherTurnsItOnAndHidesTheOthers() throws Exception {
        SchoolClass klass = classRepository.save(new SchoolClass("Clasa " + stamp, null));
        User bogdan = student("bogdan");
        enrollmentRepository.save(new Enrollment(ana, klass));
        enrollmentRepository.save(new Enrollment(bogdan, klass));
        Quiz quiz = quiz("Clasament");
        List<QuizItem> items = List.of(grila(quiz, 0, null), grila(quiz, 1, null));
        tx.executeWithoutResult(s -> gradedNow(quiz, bogdan, items, 4));

        mockMvc.perform(get("/api/student/leaderboard").with(as(ana))).andExpect(status().isNotFound());

        User admin = userRepository.save(new User("admin-" + stamp + "@scoala.ro", "Admin", Role.ADMIN));
        mockMvc.perform(put("/api/admin/classes/" + klass.getId() + "/leaderboard").with(as(admin)).with(csrf())
                .contentType("application/json").content("{\"enabled\":true}")).andExpect(status().isOk());
        mockMvc.perform(put("/api/admin/classes/" + klass.getId() + "/leaderboard").with(as(ana)).with(csrf())
                .contentType("application/json").content("{\"enabled\":false}")).andExpect(status().isForbidden());

        JsonNode board = getJson("/api/student/leaderboard", ana);
        JsonNode rows = board.get("rows");
        assertThat(rows).hasSize(2);
        assertThat(rows.get(0).get("name").asString()).isEqualTo("Elev 1"); // Bogdan, 2 answers, unnamed
        assertThat(rows.get(0).get("questions").asInt()).isEqualTo(2);
        assertThat(rows.get(1).get("name").asString()).isEqualTo(ana.getFullName());
        assertThat(rows.get(1).get("me").asBoolean()).isTrue();
        assertThat(board.toString()).doesNotContain(bogdan.getFullName());
    }

    @Test
    void aParentSeesOnlyTheirOwnChildsBadges() throws Exception {
        User parent = userRepository.save(new User("parinte-" + stamp + "@scoala.ro", "Părinte", Role.PARENT));
        ana.linkParent(parent);
        userRepository.save(ana);
        User other = student("altul");
        tx.executeWithoutResult(s -> badgeService.award(ana, BadgeCode.FIRST_MOCK, null, "Simulare 1"));

        JsonNode list = getJson("/api/parent/children/" + ana.getId() + "/badges", parent);
        assertThat(list).hasSize(1);
        mockMvc.perform(get("/api/parent/children/" + other.getId() + "/badges").with(as(parent)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/student/gamification").with(as(parent))).andExpect(status().isForbidden());
    }
}
